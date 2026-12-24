import { PianoDetector } from './detector.js';
import { SONGS } from './songs.js';
import { parseMidi } from './midi.js';

const small = matchMedia('(max-width:700px),(max-height:480px)'); // điện thoại
const $ = (id) => document.getElementById(id);
const C = { bg: '#14211f', lane: '#192a27', line: '#31463f', text: '#eef3ea', R: '#f5b642', L: '#79bdf0', good: '#7fe3a2', bad: '#ff7a6b' };

// ---------- Cài đặt, nhớ giữa các lần mở ----------
const cfg = { input: 'mic', device: '', sens: 50, a4: 440, names: 'vi', lenient: true, full: false, speed: 80, hand: 'LR', mode: 'practice', song: 0 };
try { Object.assign(cfg, JSON.parse(localStorage.getItem('piano') || '{}')); } catch { /* bản lưu hỏng thì dùng mặc định */ }
const save = () => { try { localStorage.setItem('piano', JSON.stringify(cfg)); } catch { /* không lưu được thì thôi */ } };

const NAMES = {
  vi: ['Đô', 'Đô♯', 'Rê', 'Rê♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'],
  en: ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
};
const nameOf = (m, always) => (cfg.names === 'off' ? (always ? NAMES.vi[m % 12] : '') : NAMES[cfg.names][m % 12]);
const isBlack = (m) => [1, 3, 6, 8, 10].includes(m % 12);

// ---------- Trạng thái ----------
let song, steps = [], stepIdx = 0, hits = new Set(), songT = 0, playing = false, catchTo = -1;
let wrong = 0, prevStep = { missing: new Set(), at: 0 }, demoIdx = 0, loop = null, ended = false;
const songs = [...SONGS];
const flashes = new Map(); // phím -> { color, until }
const down = new Set();    // phím đang giữ (MIDI, chuột)
let micActive = [];
const gaps = []; let lastListen = 0; // nhịp nghe có đều không
const wrongLog = [];       // để soi khi app bắt lỗi oan
let rising = [];           // vệt nốt ở chế độ đánh tự do
const LEAD = 1.5;

// ---------- Âm thanh ----------
let ac, analyser, stream, detector, buf, micTimer, muteMicUntil = 0, level = 0, inputError = '', micPending = false;
const audio = () => { ac ??= new AudioContext({ latencyHint: 'interactive' }); if (ac.state === 'suspended') ac.resume(); return ac; };
const voices = new Set();
function tone(midi, dur = 0.8, vol = 0.22) {
  const a = audio(), t = a.currentTime, f = 440 * 2 ** ((midi - 69) / 12), end = t + dur + 0.35;
  const g = a.createGain(), lp = a.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(9000, f * 8 + 900), t);
  lp.frequency.exponentialRampToValueAtTime(Math.min(4000, f * 3 + 300), t + 0.7);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.004);
  g.gain.setTargetAtTime(vol * 0.25, t + 0.01, 0.5);
  g.gain.setTargetAtTime(0, t + dur, 0.07);
  lp.connect(g).connect(a.destination);
  const oscs = [[1, 0.7], [2, 0.32], [3, 0.16], [4, 0.09], [5, 0.05], [6, 0.03]].filter(([h]) => f * h < 10000).map(([h, amp]) => {
    const o = a.createOscillator(), og = a.createGain();
    o.frequency.value = f * h * Math.sqrt(1 + 0.0003 * h * h);
    og.gain.value = amp;
    o.connect(og).connect(lp); o.start(t); o.stop(end);
    return o;
  });
  const v = { g, oscs };
  voices.add(v);
  oscs[0].onended = () => { voices.delete(v); g.disconnect(); };
}
function hush() {
  for (const v of voices) { v.g.gain.cancelScheduledValues(0); v.g.gain.setTargetAtTime(0, ac.currentTime, 0.03); }
}

function stopMic() {
  clearInterval(micTimer);
  stream?.getTracks().forEach((t) => t.stop());
  stream = analyser = detector = null; level = 0; micActive = [];
}
async function startMic() {
  if (stream || micPending) return;
  micPending = true; showSource();
  try {
    const a = audio();
    // Mấy bộ lọc này làm cho tiếng nói, sẽ cắt mất tiếng đàn ngân nên phải tắt.
    const s = await navigator.mediaDevices.getUserMedia({ audio: {
      deviceId: cfg.device ? { ideal: cfg.device } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    if (cfg.input !== 'mic') { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s;
    s.getAudioTracks()[0].onended = () => { stopMic(); inputError = 'Micro bị ngắt, bấm để nối lại'; showSource(); };
    analyser = a.createAnalyser();
    analyser.fftSize = 16384; // dài gấp đôi khung phân tích để còn nghe bù
    a.createMediaStreamSource(s).connect(analyser);
    buf = new Float32Array(16384); lastListen = 0;
    detector = new PianoDetector({ sampleRate: a.sampleRate, a4: cfg.a4, sensitivity: cfg.sens / 100 });
    micTimer = setInterval(listen, 20);
    inputError = '';
    listDevices();
  } catch (e) {
    // Trong khung của claude.ai: lần đầu cho phép xong trang tự tải lại, còn app Claude thì chặn hẳn micro.
    if (e.name === 'NotAllowedError' && window.top !== window) {
      if (playing) setPlaying(false);
      card('Chưa dùng được micro', 'Nếu đang mở trong app Claude, hãy mở link này bằng Safari hoặc Chrome. Nếu lỡ bấm chặn, cho phép micro trong cài đặt trang web rồi thử lại.', 'Thử lại');
    }
    inputError = e.name === 'NotAllowedError' ? 'Micro đang bị chặn' : e.name === 'NotFoundError' ? 'Không thấy micro nào' : 'Không mở được micro';
  } finally { micPending = false; showSource(); }
}
function listen() {
  if (!analyser) return;
  analyser.getFloatTimeDomainData(buf);
  const now = performance.now(), gap = lastListen ? now - lastListen : 20;
  if (lastListen) gaps.push(gap);
  if (gaps.length > 5000) gaps.splice(0, 2500);
  lastListen = now;
  // Máy bận làm lỡ nhịp thì phân tích bù các khung đã qua (tối đa khoảng 160 ms).
  for (let late = Math.min(7, Math.max(0, Math.round(gap / 20) - 1)); late >= 0; late--) {
    detector.expected = cfg.mode === 'practice' && playing ? steps[stepIdx]?.notes : null;
    const end = buf.length - Math.round(late * 0.02 * ac.sampleRate);
    const r = detector.process(buf.subarray(end - 8192, end), now - late * 20);
    level = Math.max(r.level, level * 0.85);
    // Lúc app tự phát tiếng thì bỏ qua micro, kẻo nó nghe chính nó.
    if (now < muteMicUntil || cfg.mode === 'demo') { micActive = []; continue; }
    micActive = r.active;
    for (const o of r.onsets) noteOn(o.midi, 'mic');
  }
}
async function listDevices() {
  const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  $('device').replaceChildren(...list.map((d, i) => new Option(d.label || `Micro ${i + 1}`, d.deviceId)));
  if (list.some((d) => d.deviceId === cfg.device)) $('device').value = cfg.device;
}

let midi;
async function startMidi() {
  if (!navigator.requestMIDIAccess) { inputError = 'Trình duyệt này không hỗ trợ MIDI, dùng Chrome hoặc Edge'; return showSource(); }
  try {
    midi ??= await navigator.requestMIDIAccess();
    const hook = () => {
      const ins = [...midi.inputs.values()];
      for (const i of ins) i.onmidimessage = cfg.input === 'midi' ? onMidi : null;
      if (cfg.input === 'midi') inputError = ins.length ? '' : 'Chưa thấy đàn, kiểm tra cáp';
      showSource();
    };
    midi.onstatechange = hook; hook();
  } catch { inputError = 'Trình duyệt chưa cho dùng MIDI'; showSource(); }
}
function onMidi({ data: [st, note, vel] }) {
  const kind = st >> 4;
  if (note < 21 || note > 108) return;
  if (kind === 9 && vel) { down.add(note); noteOn(note, 'midi'); } else if (kind === 8 || kind === 9) down.delete(note);
}
function startInput() {
  if (cfg.input === 'mic') return startMic();
  stopMic();
  if (cfg.input === 'midi') return startMidi();
  inputError = ''; showSource();
}
function showSource() {
  const ok = cfg.input === 'mic' ? (stream ? 'Micro đang nghe' : micPending ? 'Bấm cho phép micro' : 'Bật micro') : cfg.input === 'midi' ? (midi ? 'Đàn điện đã nối' : 'Nối đàn điện') : 'Chỉ bấm chuột';
  $('sourceText').textContent = inputError || ok;
}

// ---------- Bài và các bước ----------
function buildSteps() {
  steps = [];
  for (const n of song.notes) {
    if (!cfg.hand.includes(n.hand)) continue;
    const last = steps.at(-1);
    if (last && n.t - last.t < 0.04) last.notes.add(n.midi); else steps.push({ t: n.t, notes: new Set([n.midi]) });
  }
}
function loadSong(i) {
  song = songs[i] || songs[0];
  cfg.song = Math.max(0, songs.indexOf(song));
  song.len = Math.max(...song.notes.map((n) => n.t + n.d));
  loop = null;
  buildSteps(); seek(-LEAD); setPlaying(false); layout(); showIntro();
}
function seek(t) {
  songT = Math.max(-LEAD, Math.min(song.len, t));
  stepIdx = steps.findIndex((s) => s.t >= songT - 0.01);
  if (stepIdx < 0) stepIdx = steps.length;
  demoIdx = song.notes.findIndex((n) => n.t >= songT - 0.01);
  if (demoIdx < 0) demoIdx = song.notes.length;
  hits.clear(); catchTo = -1; ended = false; prevStep = { missing: new Set(), at: 0 };
  if (ac) hush();
  if (songT < 0.01) wrong = 0;
}
const need = (s) => (cfg.lenient && s.notes.size >= 3 ? s.notes.size - 1 : s.notes.size);

function advance() {
  const s = steps[stepIdx];
  prevStep = { missing: new Set([...s.notes].filter((m) => !hits.has(m))), at: performance.now() };
  catchTo = s.t; stepIdx++; hits.clear();
}
const loopStart = () => { seek(loop.a - Math.min(LEAD, 0.8)); stepIdx = steps.findIndex((s) => s.t >= loop.a - 0.01); if (stepIdx < 0) stepIdx = steps.length; };

function noteOn(m, from) {
  const now = performance.now();
  if (cfg.mode === 'free') { rising.push({ midi: m, on: now, off: 0, from }); if (rising.length > 400) rising.shift(); flash(m, C.R); return; }
  if (cfg.mode !== 'practice' || !playing) { flash(m, C.text); return; }
  const s = steps[stepIdx];
  if (!s) return;
  if (s.notes.has(m) && !(prevStep.missing.has(m) && now - prevStep.at < 350)) {
    hits.add(m); flash(m, C.good);
    // Quãng tám đánh lại khi nốt trên còn ngân: micro không tách được, tin là đã đánh.
    if (from === 'mic' && s.notes.has(m + 12) && micActive.includes(m + 12)) { hits.add(m + 12); flash(m + 12, C.good); }
    if (hits.size >= need(s)) advance();
    return;
  }
  if (now - prevStep.at < 350 && prevStep.missing.has(m)) { flash(m, C.good); return; }
  // Micro hay nhầm bồi âm (cách quãng 8, quãng 5) thành nốt, đừng bắt lỗi oan.
  if (from === 'mic') {
    // Nốt của mấy bước trước còn ngân cũng vậy.
    if (steps.slice(Math.max(0, stepIdx - 4), stepIdx).some((x) => x.notes.has(m))) return;
    if (m < 36 && Math.min(...s.notes) > m + 12) return; // tiếng ù trầm trong phòng
    const near = [...s.notes, ...(steps[stepIdx - 1]?.notes || [])];
    if (near.some((x) => [0, 7, 12, 19, 24, 28, 31, 36].includes(Math.abs(m - x)))) return;
  }
  wrong++; flash(m, C.bad); wrongLog.push({ heard: m, want: [...s.notes], step: stepIdx });
}
const flash = (m, color) => flashes.set(m, { color, until: performance.now() + 320 });

function setPlaying(on) {
  playing = on;
  if (on) {
    audio(); $('card').hidden = true; stayAwake();
    if (cfg.mode === 'practice' && !stream) startInput();
    if (ended || songT >= song.len) seek(loop ? loop.a - 0.8 : -LEAD);
  } else if (ac) hush();
  $('play').textContent = on ? 'Tạm dừng' : 'Bắt đầu';
}
// Lúc luyện không chạm màn hình, đừng để điện thoại tự tắt.
let awake;
async function stayAwake() {
  if (awake && !awake.released) return;
  try { awake = await navigator.wakeLock.request('screen'); } catch { /* máy không hỗ trợ thì thôi */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (ac && ac.state !== 'running') ac.resume().catch(() => {});
  if (playing || stream) stayAwake();
});
function card(title, text, go) {
  $('cardTitle').textContent = title; $('cardText').textContent = text; $('cardGo').textContent = go; $('card').hidden = false;
}
function showIntro() {
  if (cfg.mode === 'free') return card('Đánh gì cũng được', 'App nghe và hiện tên từng nốt. Đặt micro gần đàn, trong phòng yên tĩnh.', 'Bắt đầu nghe');
  if (cfg.mode === 'demo') return card(song.title, 'App tự đánh cho m nghe trước. Kéo tốc độ xuống nếu muốn nhìn kỹ ngón.', 'Nghe');
  card(song.title, 'Nốt rơi tới bàn phím sẽ đứng chờ. Đánh đúng nốt đó thì bài mới chạy tiếp.', 'Bắt đầu');
}
function finish() {
  ended = true; setPlaying(false);
  if (cfg.mode === 'demo') card('Hết bài', 'Giờ thử tự đánh xem.', 'Chuyển sang luyện');
  else card('Xong bài', wrong ? `App nghe thấy khoảng ${wrong} nốt sai.` : 'App không nghe thấy nốt sai nào.', 'Đánh lại');
}

function tick(dt) {
  if (cfg.mode === 'free' || !playing) return;
  const v = cfg.speed / 100;
  if (cfg.mode === 'demo') {
    songT += dt * v;
    while (demoIdx < song.notes.length && song.notes[demoIdx].t <= songT) {
      const n = song.notes[demoIdx++];
      if (cfg.hand.includes(n.hand)) { tone(n.midi, n.d / v, 0.16); flash(n.midi, C[n.hand]); }
    }
    if (loop && songT >= loop.b) return loopStart();
    if (songT >= song.len + 0.3) finish();
    return;
  }
  const s = steps[stepIdx];
  if (loop && (!s || s.t >= loop.b)) { if (songT >= loop.b - 0.02 || !s || performance.now() - prevStep.at > 500) loopStart(); else songT += dt * v; return; }
  if (songT < catchTo) songT = Math.min(catchTo, songT + dt * Math.max(4, v * 6)); // m đánh sớm thì nốt chạy theo
  else songT += dt * v;
  if (s) songT = Math.min(songT, s.t);
  else if (songT >= song.len) finish();
}

// ---------- Vẽ ----------
const cv = $('stage'), g = cv.getContext('2d');
let W = 0, H = 0, keyH = 0, lineY = 0, keys = new Map(), lo = 21, hi = 108;
function layout() {
  const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  W = r.width; H = r.height;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  lo = 21; hi = 108;
  if (!cfg.full && cfg.mode !== 'free') {
    lo = 108; hi = 21;
    for (const n of song.notes) if (!small.matches || cfg.hand.includes(n.hand)) { lo = Math.min(lo, n.midi); hi = Math.max(hi, n.midi); }
    lo -= 2; hi += 2;
    while (hi - lo < (small.matches ? 23 : 35)) { lo--; hi++; }
    lo = Math.max(21, lo - (lo % 12 > 4 ? (lo % 12) - 5 : lo % 12)); // bắt đầu ở Đô hoặc Fa cho dễ nhìn
    hi = Math.min(108, hi);
    if (isBlack(hi)) hi++;
    if (isBlack(lo)) lo--;
  }
  if (cfg.mode === 'free' && !cfg.full && small.matches) { lo = 36; hi = 84; } // Đô2 tới Đô6, nốt ngoài khoảng vẫn hiện tên
  let whites = 0;
  for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites++;
  const w = W / whites;
  keyH = Math.min(190, Math.max(90, H * 0.27)); lineY = H - keyH;
  keys = new Map(); let x = 0;
  for (let m = lo; m <= hi; m++) {
    if (isBlack(m)) keys.set(m, { x: x - w * 0.3, w: w * 0.6, black: true });
    else { keys.set(m, { x, w, black: false }); x += w; }
  }
}
function pill(x, y, w, h, color, alpha = 1) {
  g.globalAlpha = alpha; g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, Math.min(6, w / 3, h / 2)); g.fill(); g.globalAlpha = 1;
}
function label(text, x, y, w, color, max = 16) {
  if (!text) return;
  let size = max;
  g.font = `600 ${size}px "Segoe UI",system-ui,sans-serif`;
  const tw = g.measureText(text).width;
  if (tw > w - 2) size = Math.floor((size * (w - 2)) / tw);
  if (size < 8) return;
  g.font = `600 ${size}px "Segoe UI",system-ui,sans-serif`; g.fillStyle = color; g.textAlign = 'center'; g.fillText(text, x, y);
}
function draw(now) {
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
  for (const [m, k] of keys) {
    if (k.black) { g.fillStyle = C.lane; g.fillRect(k.x, 0, k.w, lineY); }
    if (m % 12 === 0) { g.fillStyle = C.line; g.fillRect(Math.round(k.x), 0, 1, lineY); }
  }
  const wait = cfg.mode === 'practice' ? steps[stepIdx] : null;
  const atLine = wait && playing && songT >= wait.t - 0.001;
  g.save(); g.beginPath(); g.rect(0, 0, W, lineY); g.clip();
  if (cfg.mode === 'free') {
    const pps = 110;
    for (const n of rising) {
      const k = keys.get(n.midi);
      if (!n.off && !(n.from === 'mic' ? micActive.includes(n.midi) : down.has(n.midi)) && now - n.on > 120) n.off = now;
      if (n.off && rising.some((o) => o !== n && o.midi === n.midi && o.on > n.on && o.on < n.off)) n.off = n.on + 1;
      const top = lineY - ((now - n.on) / 1000) * pps, bot = n.off ? lineY - ((now - n.off) / 1000) * pps : lineY;
      if (!k || bot < -30) continue;
      const h = Math.max(20, bot - top);
      pill(k.x + 1, top, k.w - 2, h, n.midi >= 60 ? C.R : C.L);
      if (k.w >= 30) label(nameOf(n.midi), k.x + k.w / 2, top + 15, k.w, '#14211f', 13);
      else label(nameOf(n.midi), k.x + k.w / 2, top - 5, 40, C.text, 13); // phím hẹp: để tên phía trên
    }
    rising = rising.filter((n) => !n.off || now - n.off < 12000);
  } else {
    const pps = lineY / 3.4;
    for (const n of song.notes) {
      const bot = lineY - (n.t - songT) * pps, h = Math.max(14, n.d * pps - 3);
      if (bot < 0) break;
      if (bot - h > lineY) continue;
      const k = keys.get(n.midi);
      if (!k) continue;
      const mine = cfg.hand.includes(n.hand), now1 = atLine && mine && Math.abs(n.t - wait.t) < 0.04;
      const hit = now1 && hits.has(n.midi), past = cfg.mode === 'practice' && mine && wait && n.t < wait.t - 0.04;
      pill(k.x + 1.5, bot - h, k.w - 3, h, hit || past ? C.good : C[n.hand], mine ? (past ? 0.55 : 1) : 0.22);
      if (now1 && !hit) { g.strokeStyle = C.text; g.lineWidth = 2; g.stroke(); }
      if (mine && h >= 14) label(nameOf(n.midi), k.x + k.w / 2, bot - 5, k.w - 4, '#14211f');
    }
  }
  g.restore();
  // bàn phím
  const lit = new Map();
  for (const m of micActive) lit.set(m, '#cfd9d2');
  for (const m of down) lit.set(m, '#cfd9d2');
  if (atLine) for (const n of song.notes) if (Math.abs(n.t - wait.t) < 0.04 && cfg.hand.includes(n.hand)) lit.set(n.midi, hits.has(n.midi) ? C.good : C[n.hand]);
  for (const [m, f] of flashes) if (f.until > now) lit.set(m, f.color); else flashes.delete(m);
  for (const black of [false, true]) for (const [m, k] of keys) {
    if (k.black !== black) continue;
    const h = black ? keyH * 0.62 : keyH;
    g.fillStyle = lit.get(m) || (black ? '#1a1d1c' : '#f3f1e8');
    g.beginPath(); g.roundRect(k.x + (black ? 0 : 0.75), lineY, k.w - (black ? 0 : 1.5), h, [0, 0, 4, 4]); g.fill();
    if (black) { g.strokeStyle = '#0c1312'; g.lineWidth = 1; g.stroke(); }
    if (!black) label(nameOf(m) + (m % 12 === 0 ? m / 12 - 1 : ''), k.x + k.w / 2, H - 10, k.w, '#3a4642', 14);
    else if (lit.has(m)) label(nameOf(m), k.x + k.w / 2, lineY + h - 8, Math.max(k.w, 24), '#14211f', 12);
  }
}

let last = performance.now(), heardText = '';
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  tick(dt); draw(performance.now());
  $('meter').style.transform = `scaleX(${Math.min(1, Math.sqrt(level) * 2.2)})`;
  if (cfg.mode === 'free') {
    const cur = [...new Set([...micActive, ...down])].sort((a, b) => a - b).map((m) => nameOf(m, true) + (Math.floor(m / 12) - 1)).join('  ');
    if (cur && cur !== heardText) $('heard').textContent = heardText = cur;
  } else {
    $('fill').style.width = `${Math.max(0, Math.min(1, songT / song.len)) * 100}%`;
    $('bar').setAttribute('aria-valuenow', Math.round(Math.max(0, Math.min(1, songT / song.len)) * 100));
  }
  requestAnimationFrame(frame);
}

// ---------- Điều khiển ----------
function setMode(m) {
  cfg.mode = m; save();
  document.querySelectorAll('.songonly').forEach((e) => (e.hidden = m === 'free'));
  $('song').disabled = m === 'free';
  $('back').hidden = $('skip').hidden = m !== 'practice';
  $('heard').textContent = heardText = ''; rising = [];
  press('mode', m); seek(songT < song.len ? songT : -LEAD); setPlaying(false); layout(); showIntro();
}
function press(id, v) { for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.v === v); }
function showLoop() {
  $('loop').textContent = !loop ? 'Lặp từ đây' : loop.b === Infinity ? 'Lặp tới đây' : 'Bỏ lặp';
  const m = $('loopMark').style;
  m.display = loop ? '' : 'none';
  if (loop) { m.left = `${(100 * loop.a) / song.len}%`; m.width = `${(100 * (Math.min(loop.b, song.len) - loop.a)) / song.len}%`; }
}
function fillSongs() {
  $('song').replaceChildren(...songs.map((s, i) => new Option(s.title, i)));
  $('song').value = cfg.song;
}
$('song').onchange = (e) => { loadSong(+e.target.value); showLoop(); save(); };
$('import').onclick = () => $('file').click();
async function openMidi(f) {
  try {
    $('settings').close();
    const notes = parseMidi(await f.arrayBuffer());
    songs.push({ title: f.name.replace(/\.midi?$/i, ''), notes });
    cfg.song = songs.length - 1; fillSongs();
    if (cfg.mode === 'free') setMode('practice');
    loadSong(songs.length - 1); showLoop();
  } catch (e) {
    setPlaying(false);
    card('Không mở được file', e instanceof RangeError ? 'File MIDI bị hỏng hoặc thiếu dữ liệu.' : e.message, 'Quay lại');
  }
}
$('file').onchange = (e) => { const f = e.target.files[0]; if (f) openMidi(f); e.target.value = ''; };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) openMidi(f); });
$('mode').onclick = (e) => e.target.dataset.v && setMode(e.target.dataset.v);
$('hand').onclick = (e) => { const v = e.target.dataset.v; if (!v) return; cfg.hand = v; save(); press('hand', v); buildSteps(); seek(songT); layout(); };
const showSpeed = () => { $('speed').value = cfg.speed; $('speedOut').textContent = `${cfg.speed}%`; };
$('speed').oninput = (e) => { cfg.speed = +e.target.value; showSpeed(); save(); };
$('play').onclick = () => setPlaying(!playing);
$('cardGo').onclick = () => {
  if (cfg.mode === 'free') { $('card').hidden = true; audio(); stayAwake(); startInput(); return; }
  if (cfg.mode === 'demo' && ended) { setMode('practice'); seek(-LEAD); return; }
  setPlaying(true);
};
$('restart').onclick = () => { wrong = 0; seek(loop ? loop.a - 0.8 : -LEAD); };
const skip = () => { if (cfg.mode === 'practice' && steps[stepIdx]) { const m = steps[stepIdx].notes; advance(); prevStep.missing = m; } };
const back = () => { if (cfg.mode === 'practice' && stepIdx > 0) { const i = stepIdx - 1; seek(steps[i].t); stepIdx = i; } };
$('skip').onclick = skip; $('back').onclick = back;
$('loop').onclick = () => {
  const t = cfg.mode === 'practice' && steps[stepIdx] ? steps[stepIdx].t : Math.max(0, songT);
  if (!loop) loop = { a: t, b: Infinity }; else if (loop.b === Infinity && t > loop.a + 0.05) loop.b = t + 0.05; else loop = null;
  showLoop();
};
const seekTo = (e) => { const r = $('bar').getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * song.len); };
$('bar').onpointerdown = (e) => { $('bar').setPointerCapture(e.pointerId); seekTo(e); };
$('bar').onpointermove = (e) => { if (e.buttons) seekTo(e); };

const keyAt = (e) => {
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (y < lineY) return null;
  let hit = null;
  for (const [m, k] of keys) if (x >= k.x && x < k.x + k.w && (!k.black || y < lineY + keyH * 0.62)) if (hit === null || k.black) hit = m;
  return hit;
};
const mouse = new Map();
cv.onpointerdown = (e) => {
  const m = keyAt(e);
  if (m === null) return;
  cv.setPointerCapture(e.pointerId); mouse.set(e.pointerId, m); down.add(m);
  muteMicUntil = performance.now() + 1300; tone(m); noteOn(m, 'mouse');
};
cv.onpointerup = cv.onpointercancel = (e) => { down.delete(mouse.get(e.pointerId)); mouse.delete(e.pointerId); };

addEventListener('keydown', (e) => {
  if ($('settings').open || cfg.mode === 'free' || e.ctrlKey || e.altKey || e.metaKey) return;
  const el = e.target;
  if (el.matches?.('input,select')) return;
  if (e.code === 'Space' && el.tagName !== 'BUTTON') { e.preventDefault(); setPlaying(!playing); }
  if (el.id === 'bar' && e.code.startsWith('Arrow')) { e.preventDefault(); return seek(songT + (e.code === 'ArrowRight' || e.code === 'ArrowUp' ? 2 : -2)); }
  if (e.code === 'ArrowRight') skip();
  if (e.code === 'ArrowLeft') back();
});

// Hộp cài đặt
const showInputRows = () => document.querySelectorAll('.mic').forEach((e) => (e.hidden = cfg.input !== 'mic'));
$('openSettings').onclick = () => { $('settings').showModal(); };
$('source').onclick = async () => {
  if (cfg.input === 'none') return $('settings').showModal();
  await startInput();
  if (cfg.input === 'mic' && inputError === 'Micro đang bị chặn' && $('card').hidden) {
    if (playing) setPlaying(false);
    card('Micro đang bị chặn', 'Vào cài đặt của trình duyệt hoặc của điện thoại, cho phép trang này dùng micro, rồi mở lại app.', 'Thử lại');
  }
};
$('device').add(new Option('Bật micro rồi mới chọn được', '')); $('input').value = cfg.input; $('names').value = cfg.names; $('sens').value = cfg.sens; $('a4').value = cfg.a4;
$('lenient').checked = cfg.lenient; $('full').checked = cfg.full;
$('input').onchange = (e) => { cfg.input = e.target.value; inputError = ''; save(); showInputRows(); if (midi) startMidi(); startInput(); };
$('device').onchange = (e) => { cfg.device = e.target.value; save(); stopMic(); startMic(); };
$('sens').oninput = (e) => { cfg.sens = +e.target.value; if (detector) detector.sensitivity = cfg.sens / 100; save(); };
$('a4').onchange = (e) => { cfg.a4 = Math.min(466, Math.max(415, +e.target.value || 440)); e.target.value = cfg.a4; detector?.setTuning(cfg.a4); save(); };
$('names').onchange = (e) => { cfg.names = e.target.value; save(); };
$('lenient').onchange = (e) => { cfg.lenient = e.target.checked; save(); };
$('full').onchange = (e) => { cfg.full = e.target.checked; save(); layout(); };

// Màn hình nhỏ: chọn tay, tốc độ, mở file dời vào Cài đặt cho rộng chỗ nốt rơi.
function arrange() {
  const s = small.matches;
  if (s) $('moved').append($('tune'), $('import')); else { $('mode').after($('tune')); $('song').after($('import')); }
  if (song) layout();
}
small.onchange = arrange; arrange();
if (!navigator.requestMIDIAccess) { $('input').querySelector('[value=midi]').remove(); if (cfg.input === 'midi') cfg.input = 'mic'; $('input').value = cfg.input; }
new ResizeObserver(() => song && layout()).observe(cv);
if (!(cfg.song < songs.length)) cfg.song = 0; // bài từ file MIDI không lưu lại giữa các lần mở
fillSongs(); loadSong(cfg.song); showSpeed(); press('hand', cfg.hand); showInputRows(); showSource(); showLoop(); setMode(cfg.mode);
requestAnimationFrame(frame);

// ---------- Cài như app ----------
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (window.top === window) {
  navigator.serviceWorker?.register('sw.js').catch(() => { /* không có thì app vẫn chạy khi có mạng */ });
  let ask;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; $('install').hidden = false; });
  addEventListener('appinstalled', () => { $('install').hidden = true; });
  $('install').onclick = () => { ask?.prompt(); ask = null; $('install').hidden = true; };
  $('installHint').hidden = standalone || !/iPhone|iPad/.test(navigator.userAgent);
}

// Cho bài kiểm tra đọc trạng thái
window.__piano = () => ({ stepIdx, steps: steps.length, songT, playing, wrong, ended, listening: !!stream, inputError, mode: cfg.mode, active: micActive, loop, wrongLog, gaps: (() => { const g = [...gaps].sort((a, b) => a - b); return { giữa: g[g.length >> 1], p95: g[Math.floor(g.length * 0.95)], max: g.at(-1) }; })() });
