import { PianoDetector } from './detector.js';
import { SONGS } from './songs.js';
import { openFiles } from './import.js';
import { BACKGROUNDS } from './scenes.js';
import { SKINS } from './skins.js';
import { createGfx } from './gfx.js';
import { createParticles } from './particles.js';
import { engrave, drawStaff } from './staff.js';
import { forDate } from './season.js';
import { LESSONS, ABOUT } from './lessons.js';
import { study } from './technique.js';

const $ = (id) => document.getElementById(id), all = (q) => document.querySelectorAll(q);
const phone = matchMedia('(max-width:700px),(max-height:480px)'), low = matchMedia('(max-height:480px)');
const GOOD = '#7fe3a2', BAD = '#ff7a6b', WHITE = '#f6f4ee', INK = '#14171f';

// ---------- Settings, kept between visits ----------
const cfg = { v: 2, input: 'mic', device: '', sens: 50, a4: 440, names: 'en', lenient: true, full: false, speed: 80, hand: 'LR', mode: 'practice', view: 'fall', paper: 'light',
  only: true, hints: true, tuned: 0, auto: true, bg: 'silent-night', skin: 'glass', dim: 85, moving: !matchMedia('(prefers-reduced-motion:reduce)').matches, burst: true, best: {} };
try {
  const old = JSON.parse(localStorage.getItem('piano') || '{}');
  if (!old.v) { delete old.names; delete old.song; if (old.mode === 'free') delete old.mode; } // saved by the first version
  Object.assign(cfg, old, { v: 2 });
} catch { /* a damaged save falls back to the defaults */ }
const save = () => { try { localStorage.setItem('piano', JSON.stringify(cfg)); } catch { /* private browsing */ } };

const NAMES = { vi: ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'], en: ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] };
const nameOf = (m, always) => (cfg.names === 'off' ? (always ? NAMES.en[m % 12] : '') : NAMES[cfg.names][m % 12]);
const isBlack = (m) => [1, 3, 6, 8, 10].includes(m % 12);

// ---------- Themes ----------
const gfx = createGfx($('fx')), bits = createParticles();
let theme, ink, C = { R: '#f5b642', L: '#79bdf0' };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), light = (c) => (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
function lift(hex, min = 0.5) { // dark colours are brightened so they still show on dark glass
  let c = rgb(hex); for (let i = 0; i < 12 && light(c) < min; i++) c = c.map((v) => v + (255 - v) * 0.12);
  return `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}
function applyTheme() {
  const today = forDate(), bg = cfg.auto ? today.bg : cfg.bg, skin = cfg.auto ? today.skin : cfg.skin;
  theme = { today, bg: BACKGROUNDS.find((b) => b.id === bg) || BACKGROUNDS[0], skin: SKINS.find((s) => s.id === skin) || SKINS[0] };
  ink = { R: theme.skin.R.map((c) => `#${c}`), L: theme.skin.L.map((c) => `#${c}`) }; C = { R: lift(ink.R[0]), L: lift(ink.L[0]) };
  document.documentElement.style.setProperty('--accent', C.R);
  document.documentElement.style.setProperty('--on-accent', light(rgb(C.R)) > 0.45 ? '#15120c' : '#ffffff');
  const h = new Date().getHours();
  $('greet').textContent = today.holiday ? today.name : h < 5 ? 'Playing late tonight' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  $('autoNote').textContent = `Today: ${today.name}`;
}
setInterval(() => cfg.auto && applyTheme(), 60000);

// ---------- State ----------
let screen = 'home', mode = cfg.mode, song, sheet, steps = [], stepIdx = 0, hits = new Set(), songT = 0, playing = false, catchTo = -1;
let wrong = 0, whole = true, prevStep = { missing: new Set(), at: 0 }, demoIdx = 0, loop = null, ended = false, onGo = null, onAlt = null;
let notesOf = null, tip = null; // what the song teaches, and the technique under the fingers now
let mine = []; // songs the person added
const flashes = new Map(); // key -> { color, until }
const down = new Set();    // keys held by cable or finger
let micActive = [], rising = [], pulse = 0, touched = 0;
const gaps = []; let lastListen = 0;
const wrongLog = [];
const LEAD = 1.5;

// ---------- Sound ----------
let ac, analyser, stream, detector, buf, micTimer, muteMicUntil = 0, level = 0, inputError = '', micPending = false;
const audio = () => {
  if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); route(); }
  if (ac.state !== 'running') ac.resume().catch(() => {}); return ac;
};
// iPhone: play through the main speaker even when the ring switch is off
function route() { try { if (navigator.audioSession) navigator.audioSession.type = stream || micPending ? 'play-and-record' : 'playback'; } catch { /* older iOS */ } }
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
  stream = analyser = detector = null; level = 0; micActive = []; route();
}
async function startMic() {
  if (stream || micPending) return;
  micPending = true; route(); showSource();
  try {
    const a = audio();
    // These filters are made for speech and would cut off a ringing piano.
    const s = await navigator.mediaDevices.getUserMedia({ audio: {
      deviceId: cfg.device ? { ideal: cfg.device } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    if (cfg.input !== 'mic') { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s;
    s.getAudioTracks()[0].onended = () => { stopMic(); inputError = 'Microphone lost, tap to reconnect'; showSource(); };
    analyser = a.createAnalyser();
    analyser.fftSize = 16384; // twice the analysis window, so late frames can be caught up
    a.createMediaStreamSource(s).connect(analyser);
    buf = new Float32Array(16384); lastListen = 0;
    detector = new PianoDetector({ sampleRate: a.sampleRate, a4: cfg.a4, sensitivity: cfg.sens / 100, pianoOnly: cfg.only });
    if (cfg.tuned) detector.retune = cfg.tuned; // what was learned about this piano last time
    micTimer = setInterval(listen, 20);
    inputError = '';
    listDevices();
  } catch (e) {
    if (e.name === 'NotAllowedError' && window.top !== window) {
      if (playing) setPlaying(false);
      blocked();
    }
    inputError = e.name === 'NotAllowedError' ? BLOCKED : e.name === 'NotFoundError' ? 'No microphone found' : 'Microphone will not open';
  } finally { micPending = false; showSource(); }
}
function listen() {
  if (!analyser) return;
  analyser.getFloatTimeDomainData(buf);
  const now = performance.now(), gap = lastListen ? now - lastListen : 20;
  if (lastListen) gaps.push(gap);
  if (gaps.length > 5000) gaps.splice(0, 2500);
  lastListen = now;
  // When the device was busy, go back over the frames that were missed (up to about 160 ms).
  for (let late = Math.min(7, Math.max(0, Math.round(gap / 20) - 1)); late >= 0; late--) {
    detector.expected = mode === 'practice' && playing ? steps[stepIdx]?.notes : null;
    const end = buf.length - Math.round(late * 0.02 * ac.sampleRate);
    const r = detector.process(buf.subarray(end - 8192, end), now - late * 20);
    level = Math.max(r.level, level * 0.85);
    // Ignore the microphone while the app itself is making sound.
    if (now < muteMicUntil || mode === 'demo' || screen === 'home') { micActive = []; continue; }
    micActive = r.active;
    for (const o of r.onsets) noteOn(o.midi, 'mic', o.sure);
    if (detector.a4 !== detector.base && Math.abs(detector.a4 - cfg.tuned) > 0.2) { cfg.tuned = detector.a4; save(); }
  }
}
async function listDevices() {
  const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  $('device').replaceChildren(...list.map((d, i) => new Option(d.label || `Microphone ${i + 1}`, d.deviceId)));
  if (list.some((d) => d.deviceId === cfg.device)) $('device').value = cfg.device;
}

let midi;
async function startMidi() {
  if (!navigator.requestMIDIAccess) { inputError = 'No MIDI here, use Chrome or Edge'; return showSource(); }
  try {
    midi ??= await navigator.requestMIDIAccess();
    const hook = () => {
      const ins = [...midi.inputs.values()];
      for (const i of ins) i.onmidimessage = cfg.input === 'midi' ? onMidi : null;
      if (cfg.input === 'midi') inputError = ins.length ? '' : 'No piano found, check the cable';
      showSource();
    };
    midi.onstatechange = hook; hook();
  } catch { inputError = 'MIDI is blocked by the browser'; showSource(); }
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
const BLOCKED = 'Microphone blocked';
function showSource() {
  const ok = cfg.input === 'mic' ? (stream ? 'Listening' : micPending ? 'Allow the microphone' : 'Microphone off') : cfg.input === 'midi' ? (midi ? 'Piano connected' : 'Connect piano') : 'Touch only';
  $('sourceText').textContent = inputError || ok; $('source').setAttribute('aria-label', inputError || ok); $('source').title = inputError || ok; $('source').classList.toggle('bad', !!inputError);
}
const blocked = () => card(BLOCKED, 'Allow the microphone for this page in your browser or phone settings, then try again.', 'Try again', () => { hideCard(); startMic(); });

const need = (s) => (cfg.lenient && s.notes.size >= 3 ? s.notes.size - 1 : s.notes.size);

function advance() {
  const s = steps[stepIdx];
  prevStep = { missing: new Set([...s.notes].filter((m) => !hits.has(m))), at: performance.now() };
  catchTo = s.t; stepIdx++; hits.clear();
}
const loopStart = () => { seek(loop.a - Math.min(LEAD, 0.8)); stepIdx = steps.findIndex((s) => s.t >= loop.a - 0.01); if (stepIdx < 0) stepIdx = steps.length; };

function noteOn(m, from, sure = true) {
  const now = performance.now();
  if (mode === 'free') { rising.push({ midi: m, on: now, off: 0, from }); if (rising.length > 400) rising.shift(); flash(m, isLeft(m) ? C.L : C.R); burst(m); return; }
  if (mode !== 'practice' || !playing || screen === 'home') { flash(m, WHITE); return; }
  const s = steps[stepIdx];
  if (!s) return;
  if (s.notes.has(m) && !(prevStep.missing.has(m) && now - prevStep.at < 350)) {
    hits.add(m); flash(m, GOOD); burst(m, s.t);
    // An octave struck again while the top note still rings cannot be told apart by ear, so trust it.
    if (from === 'mic' && s.notes.has(m + 12) && micActive.includes(m + 12)) { hits.add(m + 12); flash(m + 12, GOOD); }
    if (hits.size >= need(s)) advance();
    return;
  }
  if (now - prevStep.at < 350 && prevStep.missing.has(m)) { flash(m, GOOD); return; }
  // The microphone can mistake overtones (octaves, fifths) for notes, so do not count those as wrong.
  if (from === 'mic') {
    if (!sure) return; // could be a voice or a bump, only blame clear piano notes
    // The same goes for notes from earlier steps that still ring.
    if (steps.slice(Math.max(0, stepIdx - 4), stepIdx).some((x) => x.notes.has(m))) return;
    if (m < 36 && Math.min(...s.notes) > m + 12) return; // low room hum
    const near = [...s.notes, ...(steps[stepIdx - 1]?.notes || [])];
    if (near.some((x) => [0, 7, 12, 19, 24, 28, 31, 36].includes(Math.abs(m - x)))) return;
  }
  wrong++; flash(m, BAD); wrongLog.push({ heard: m, want: [...s.notes], step: stepIdx });
}
const flash = (m, color) => flashes.set(m, { color, until: performance.now() + 320 });
const isLeft = (m) => (mode === 'free' || !song ? m < 60 : song.notes.find((n) => n.midi === m && Math.abs(n.t - (steps[stepIdx]?.t ?? songT)) < 0.1)?.hand === 'L');
function burst(m, at) {
  pulse = 1; if (!cfg.burst || document.hidden) return;
  const k = keys.get(m); if (!k) return; const [main, accent] = ink[isLeft(m) ? 'L' : 'R'];
  const spot = cfg.view === 'staff' && mode !== 'free' && !previewing() && spots.find((s) => s.n.midi === m && Math.abs(s.n.t - (at ?? songT)) < 0.06);
  if (spot) bits.burst(theme.skin.hit, spot.x + inset.l, spot.y + topH, 18, main, accent); else bits.burst(theme.skin.hit, k.x + k.w / 2, lineY, Math.max(14, k.w), main, accent);
}

// ---------- The song and its steps ----------
function buildSteps() {
  steps = [];
  for (const n of song.notes) {
    if (!cfg.hand.includes(n.hand) || n.free) continue; // the middle of a slide is not waited for
    const last = steps.at(-1);
    if (last && n.t - last.t < 0.04) last.notes.add(n.midi); else steps.push({ t: n.t, notes: new Set([n.midi]) });
  }
}
function loadSong(s) {
  song = s; sheet = null; notesOf = null; tip = null; song.len = Math.max(...song.notes.map((n) => n.t + n.d)); loop = null; wrong = 0;
  $('songTitle').textContent = song.title; $('songBy').textContent = song.by || '';
  buildSteps(); seek(-LEAD); showLoop();
}
function seek(t) {
  songT = Math.max(-LEAD, Math.min(song.len, t));
  stepIdx = steps.findIndex((s) => s.t >= songT - 0.01); if (stepIdx < 0) stepIdx = steps.length;
  demoIdx = song.notes.findIndex((n) => n.t >= songT - 0.01); if (demoIdx < 0) demoIdx = song.notes.length;
  hits.clear(); catchTo = -1; ended = false; prevStep = { missing: new Set(), at: 0 };
  if (ac) hush();
  if (songT < 0.01) { wrong = 0; whole = true; } else whole = false;
}

function setPlaying(on) {
  playing = on; touched = performance.now();
  if (on) {
    audio(); hideCard(); stayAwake();
    if (mode === 'practice' && !stream) startInput();
    if (ended || songT >= song.len) seek(loop ? loop.a - 0.8 : -LEAD);
  } else if (ac) hush();
  $('play').setAttribute('aria-label', on ? 'Pause' : 'Play'); $('play').querySelector('use').setAttribute('href', on ? '#i-pause' : '#i-play');
}
let awake; // keep the phone from locking, nobody touches it while playing
async function stayAwake() {
  if (awake && !awake.released) return;
  try { awake = await navigator.wakeLock.request('screen'); } catch { /* not supported */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (cfg.auto) applyTheme();
  if (ac && ac.state !== 'running') ac.resume().catch(() => {});
  if (playing || stream) stayAwake();
});

// ---------- Cards ----------
function card(title, text, go, onclick, { options = false, alt = '', onalt = null, work = false, name = null } = {}) {
  if (screen === 'home') enter();
  $('cardTitle').textContent = title; $('cardText').textContent = text; $('cardGo').textContent = go; $('cardGo').hidden = !go; onGo = onclick; onAlt = onalt;
  $('cardAlt').hidden = !alt; $('cardAlt').textContent = alt; $('options').hidden = !options; $('work').hidden = !work;
  $('nameRow').hidden = name === null; if (name !== null) $('name').value = name; $('card').hidden = false;
}
const hideCard = () => { $('card').hidden = true; };
const begin = () => setPlaying(true);
function showIntro() {
  if (mode === 'free') return card('Free play', 'Play anything and see each note by name. Keep the device close to the piano, in a quiet room.', 'Start listening', () => { hideCard(); audio(); stayAwake(); startInput(); });
  const fresh = songT < 0.01;
  card(song.title, song.lesson ? `${song.what} ${song.how}` : mode === 'demo' ? 'The app plays the song and you watch.' : cfg.view === 'staff' ? 'The sheet stops at the line and waits for the right note.' : 'Notes stop at the keys and wait for the right note.', mode === 'demo' ? 'Listen' : fresh ? 'Start' : 'Continue', begin, { options: true, alt: song.lesson ? '' : 'About this song', onalt: openNotes });
}
function finish() {
  const full = whole && !loop && cfg.hand === 'LR' && mode === 'practice';
  ended = true; setPlaying(false);
  if (mode === 'demo') return card('Your turn', 'Now try playing it yourself.', 'Practice', () => { setMode('practice'); seek(-LEAD); showIntro(); }, { alt: 'Listen again', onalt: begin });
  if (full) { const b = cfg.best[song.id]; cfg.best[song.id] = b === undefined ? wrong : Math.min(b, wrong); save(); }
  for (let i = 0; i < 5; i++) setTimeout(() => cfg.burst && bits.burst(theme.skin.hit, W * (0.15 + i * 0.175), lineY * (0.45 + 0.2 * Math.random()), 40, ...ink[i % 2 ? 'L' : 'R']), i * 130);
  card('Song finished', wrong ? `About ${wrong} wrong ${wrong === 1 ? 'note' : 'notes'}.` : 'No wrong notes heard.', 'Play again', begin, { alt: 'More songs', onalt: goHome });
}

function tick(dt) {
  pulse *= Math.exp(-dt * 4);
  if (screen === 'home' || mode === 'free' || !playing) return;
  const v = cfg.speed / 100;
  if (mode === 'demo') {
    songT += dt * v;
    while (demoIdx < song.notes.length && song.notes[demoIdx].t <= songT) {
      const n = song.notes[demoIdx++];
      if (cfg.hand.includes(n.hand)) { tone(n.midi, n.d / v, 0.16); flash(n.midi, C[n.hand]); burstNote(n); }
    }
    if (loop && songT >= loop.b) return loopStart();
    if (songT >= song.len + 0.3) finish();
    return;
  }
  const s = steps[stepIdx];
  if (loop && (!s || s.t >= loop.b)) { if (songT >= loop.b - 0.02 || !s || performance.now() - prevStep.at > 500) loopStart(); else songT += dt * v; return; }
  if (songT < catchTo) songT = Math.min(catchTo, songT + dt * Math.max(4, v * 6)); // played early: the notes hurry along
  else songT += dt * v;
  if (s) songT = Math.min(songT, s.t); else if (songT >= song.len) finish();
}
function burstNote(n) {
  pulse = 1; const k = keys.get(n.midi); if (!cfg.burst || !k) return;
  const spot = cfg.view === 'staff' && !previewing() && spots.find((s) => s.n === n);
  if (spot) bits.burst(theme.skin.hit, spot.x + inset.l, spot.y + topH, 18, ...ink[n.hand]); else bits.burst(theme.skin.hit, k.x + k.w / 2, lineY, Math.max(14, k.w), ...ink[n.hand]);
}

// ---------- Drawing ----------
const cv = $('stage'), g = cv.getContext('2d'), rr = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
let W = 0, H = 0, keyH = 0, lineY = 0, topH = 0, keys = new Map(), lo = 21, hi = 108, inset = { t: 0, r: 0, b: 0, l: 0 }, spots = [], pvT = 0, pvAt = 0;
const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'; document.body.append(probe);
const previewing = () => screen === 'home' && $('themes').open; // the theme picker shows falling notes behind it
function layout() {
  const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), p = getComputedStyle(probe);
  if (!r.width || !r.height) return;
  W = r.width; H = r.height; inset = { t: parseFloat(p.paddingTop) || 0, r: parseFloat(p.paddingRight) || 0, b: parseFloat(p.paddingBottom) || 0, l: parseFloat(p.paddingLeft) || 0 };
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  lo = 21; hi = 108;
  if (mode === 'free' && !previewing()) { if (!cfg.full && phone.matches) { lo = 36; hi = 84; } } // C2 to C6, notes outside still show by name
  else if (!cfg.full && song) {
    lo = 108; hi = 21;
    for (const n of song.notes) if (!phone.matches || cfg.hand.includes(n.hand)) { lo = Math.min(lo, n.midi); hi = Math.max(hi, n.midi); }
    lo -= 2; hi += 2; const span = phone.matches ? 23 : 35; while (hi - lo < span) { lo--; hi++; }
    lo = Math.max(21, lo - (lo % 12 > 4 ? (lo % 12) - 5 : lo % 12)); hi = Math.min(108, hi); // start on C or F, easier to find
    if (isBlack(hi)) hi++; if (isBlack(lo)) lo--;
  }
  let whites = 0; for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites++;
  const w = (W - inset.l - inset.r) / whites; keyH = Math.min(190, Math.max(86, H * (cfg.view === 'staff' && mode !== 'free' ? 0.22 : 0.26))) + inset.b * 0.7; lineY = H - keyH;
  topH = low.matches ? inset.t : $('top').getBoundingClientRect().height || 0;
  keys = new Map(); let x = inset.l;
  for (let m = lo; m <= hi; m++) { if (isBlack(m)) keys.set(m, { x: x - w * 0.3, w: w * 0.6, black: true }); else { keys.set(m, { x, w, black: false }); x += w; } }
  if (gfx.ok) gfx.resize(W, H, Math.min(dpr, W * H > 1.6e6 ? 1.25 : 2), screen === 'home' && !previewing() ? H : lineY);
}
const FONT = 'ui-rounded,system-ui,"Segoe UI",sans-serif';
function label(text, x, y, w, color, max = 16, edge = '') {
  if (!text) return;
  let size = max; g.font = `700 ${size}px ${FONT}`; const tw = g.measureText(text).width;
  if (tw > w - 2) size = Math.floor((size * (w - 2)) / tw);
  if (size < 8) return;
  g.font = `700 ${size}px ${FONT}`; g.textAlign = 'center';
  if (edge) { g.strokeStyle = edge; g.lineWidth = Math.max(2.5, size * 0.24); g.lineJoin = 'round'; g.strokeText(text, x, y); }
  g.fillStyle = color; g.fillText(text, x, y);
}
const SHADE = 'rgba(8,8,12,.72)';
const seedOf = (n) => ((n.midi * 7.31 + n.t * 3.17) % 1 + 1) % 1;
function drawFalling(t, wait, atLine, out, labels) {
  const pps = Math.max(60, (lineY - (previewing() ? 0 : topH)) / 3.2);
  let i = 0, j = song.notes.length; while (i < j) { const m = (i + j) >> 1; if (song.notes[m].t < t - 12) i = m + 1; else j = m; } // skip what is long gone
  for (; i < song.notes.length; i++) {
    const n = song.notes[i], bot = lineY - (n.t - t) * pps; if (bot < -30) break;
    const h = Math.max(16, n.d * pps - 3), k = keys.get(n.midi); if (bot - h > lineY + 4 || !k) continue;
    const own = previewing() || cfg.hand.includes(n.hand), now = atLine && own && Math.abs(n.t - wait.t) < 0.04, hit = now && hits.has(n.midi);
    const past = own && (previewing() || mode === 'demo' ? n.t <= t : wait ? n.t < wait.t - 0.04 : n.t <= t);
    out.push({ x: k.x + 1.5, y: bot - h, w: k.w - 3, h, seed: seedOf(n), left: n.hand === 'L', state: hit || past ? 2 : now ? 1 : 0, shade: k.black ? 0.82 : 1, alpha: own ? 1 : 0.28 });
    if (own && !past) labels.push([nameOf(n.midi), k.x + k.w / 2, Math.min(bot, lineY) - 7, k.w + (k.black ? 6 : -2)]);
  }
}
function drawFree(now, out, labels) {
  const pps = 110;
  for (const n of rising) {
    const k = keys.get(n.midi);
    if (!n.off && !(n.from === 'mic' ? micActive.includes(n.midi) : down.has(n.midi)) && now - n.on > 120) n.off = now;
    if (n.off && rising.some((o) => o !== n && o.midi === n.midi && o.on > n.on && o.on < n.off)) n.off = n.on + 1;
    const top = lineY - ((now - n.on) / 1000) * pps, bot = n.off ? lineY - ((now - n.off) / 1000) * pps : lineY; if (!k || bot < -30) continue;
    const h = Math.max(20, bot - top); out.push({ x: k.x + 1, y: top, w: k.w - 2, h, seed: (n.on % 997) / 997, left: n.midi < 60, state: n.off ? 0 : 2, alpha: 1 });
    labels.push([nameOf(n.midi), k.x + k.w / 2, k.w >= 30 ? top + 18 : top - 6, Math.max(k.w, 40)]);
  }
  rising = rising.filter((n) => !n.off || now - n.off < 12000);
}
function drawKeys(now, wait, atLine) {
  const lit = new Map();
  for (const m of micActive) lit.set(m, '#cdd3dc'); for (const m of down) lit.set(m, '#cdd3dc');
  if (atLine) for (const n of song.notes) { if (n.t > wait.t + 0.04) break; if (Math.abs(n.t - wait.t) < 0.04 && cfg.hand.includes(n.hand)) lit.set(n.midi, hits.has(n.midi) ? GOOD : C[n.hand]); }
  for (const [m, f] of flashes) if (f.until > now) lit.set(m, f.color); else flashes.delete(m);
  g.fillStyle = '#0c0e13'; g.fillRect(0, lineY, W, keyH);
  for (const [m, k] of keys) {
    if (k.black) continue;
    const c = lit.get(m), gr = g.createLinearGradient(0, lineY, 0, H); gr.addColorStop(0, c || '#d9d5cb'); gr.addColorStop(0.12, c || '#f3f0e8'); gr.addColorStop(1, c || '#fdfcf8');
    g.fillStyle = gr; rr(k.x + 0.6, lineY, k.w - 1.2, keyH - 2, [0, 0, 5, 5]); g.fill();
    label(nameOf(m) + (m % 12 === 0 && cfg.names !== 'off' ? m / 12 - 1 : ''), k.x + k.w / 2, H - 11 - inset.b * 0.7, k.w, c ? INK : '#6a6b70', 14);
  }
  for (const [m, k] of keys) {
    if (!k.black) continue;
    const c = lit.get(m), h = (keyH - inset.b * 0.7) * 0.62, gr = g.createLinearGradient(k.x, 0, k.x + k.w, 0); gr.addColorStop(0, c || '#0d0e12'); gr.addColorStop(0.5, c || '#34363e'); gr.addColorStop(1, c || '#0d0e12');
    g.fillStyle = '#050608'; rr(k.x - 0.8, lineY, k.w + 1.6, h + 1.5, [0, 0, 4, 4]); g.fill();
    g.fillStyle = gr; rr(k.x, lineY, k.w, h, [0, 0, 4, 4]); g.fill();
    if (!c) { g.fillStyle = 'rgba(255,255,255,.09)'; rr(k.x + k.w * 0.16, lineY, k.w * 0.68, h - 7, [0, 0, 3, 3]); g.fill(); } else label(nameOf(m), k.x + k.w / 2, lineY + h - 8, Math.max(k.w, 26), INK, 12);
  }
  const sh = g.createLinearGradient(0, lineY, 0, lineY + 9); sh.addColorStop(0, 'rgba(0,0,0,.55)'); sh.addColorStop(1, 'transparent'); g.fillStyle = sh; g.fillRect(0, lineY, W, 9);
  g.fillStyle = C.R; g.fillRect(0, lineY - 1.5, W, 2.5);
}
function draw(now, dt) {
  g.clearRect(0, 0, W, H);
  const pv = previewing(), home = screen === 'home' && !pv, out = [], labels = [], staff = !home && !pv && mode !== 'free' && cfg.view === 'staff';
  const wait = !home && !pv && mode === 'practice' ? steps[stepIdx] : null, atLine = wait && playing && songT >= wait.t - 0.001;
  if (pv) { pvT += dt; if (pvT > song.len) { pvT = -1; pvAt = 0; } while (pvAt < song.notes.length && song.notes[pvAt].t <= pvT) { const n = song.notes[pvAt++]; flash(n.midi, C[n.hand]); burstNote(n); } }
  if (!home) { if (mode === 'free' && !pv) drawFree(now, out, labels); else if (!staff) drawFalling(pv ? pvT : songT, wait, atLine, out, labels); }
  const ground = home ? H : lineY;
  if (gfx.ok) gfx.render({ bg: theme.bg, skin: theme.skin, notes: out, t: now / 1000, hit: cfg.moving ? pulse : 0, dim: home ? Math.min(1, cfg.dim / 100 + 0.1) : cfg.dim / 100, moving: cfg.moving });
  else { // no 3D drawing on this device: plain colours
    const c = theme.bg.colors, gr = g.createLinearGradient(0, 0, 0, ground); gr.addColorStop(0, `#${c[0]}`); gr.addColorStop(1, `#${c[1]}`); g.globalAlpha = cfg.dim / 100; g.fillStyle = gr; g.fillRect(0, 0, W, ground); g.globalAlpha = 1;
    for (const n of out) { g.globalAlpha = n.alpha; g.fillStyle = n.state === 2 ? WHITE : n.left ? C.L : C.R; rr(n.x, n.y, n.w, n.h, Math.min(7, n.w / 3)); g.fill(); } g.globalAlpha = 1;
  }
  if (home) return;
  if (staff) {
    sheet ??= engrave(song); g.save(); g.beginPath(); g.rect(0, 0, W, lineY); g.clip(); g.translate(inset.l, topH);
    ({ spots } = drawStaff(g, sheet, { W: W - inset.l, H: lineY - topH, bleed: inset.l, songT, paper: cfg.paper, glowR: C.R, state: (n) => (!cfg.hand.includes(n.hand) ? 'off' : wait ? (n.t < wait.t - 0.04 ? 'past' : Math.abs(n.t - wait.t) < 0.04 ? (hits.has(n.midi) ? 'hit' : 'next') : '') : mode === 'demo' ? (n.t + n.d <= songT ? 'past' : n.t <= songT ? 'next' : '') : 'past'),
      name: (heads) => (cfg.names === 'off' ? '' : heads.map((h) => nameOf(h.n.midi)).join(' ')) }));
    g.restore();
  } else {
    g.save(); g.beginPath(); g.rect(0, 0, W, lineY); g.clip();
    for (const [m, k] of keys) if (m % 12 === 0) { g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(Math.round(k.x), 0, 1, lineY); }
    for (const [text, x, y, w] of labels) label(text, x, y, w, '#fff', 16, SHADE);
    g.restore();
  }
  drawKeys(now, wait, atLine); bits.draw(g, dt);
}

let last = performance.now(), heardText = '';
function frame(now) {
  requestAnimationFrame(frame); // first, so one bad picture cannot freeze the app
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
  tick(dt); draw(performance.now(), dt);
  if (screen !== 'home') {
    $('meter').style.transform = `scaleX(${Math.min(1, Math.sqrt(level) * 2.2)})`;
    document.body.classList.toggle('quiet', low.matches && playing && now - touched > 2500);
    if (mode === 'free') {
      const cur = [...new Set([...micActive, ...down])].sort((a, b) => a - b).map((m) => nameOf(m, true) + (Math.floor(m / 12) - 1)).join('  ');
      if (cur && cur !== heardText) $('heard').textContent = heardText = cur;
    } else { const f = Math.max(0, Math.min(1, songT / song.len)); $('fill').style.width = `${f * 100}%`; $('bar').setAttribute('aria-valuenow', Math.round(f * 100)); showTip(); }
  }
}

// ---------- Moving between the shelf and the player ----------
function enter() { screen = 'player'; document.body.className = ''; if (!history.state?.piano) history.pushState({ piano: 1 }, ''); layout(); }
function showHome() {
  reading?.abort(); screen = 'home'; setPlaying(false); hideCard(); mode = cfg.mode; $('heard').textContent = heardText = ''; micActive = []; rising = [];
  document.body.className = 'home'; shelf(); layout();
}
const goHome = () => { if (history.state?.piano) history.back(); else showHome(); };
addEventListener('popstate', () => { if (screen !== 'home') showHome(); });
$('goHome').onclick = goHome;
function openSong(s) { loadSong(s); setMode(cfg.mode); enter(); showIntro(); }

function setMode(m) {
  mode = m; if (m !== 'free') { cfg.mode = m; save(); press('mode', m); }
  all('.songonly').forEach((e) => (e.hidden = m === 'free')); $('back').hidden = $('skip').hidden = m !== 'practice';
  if (m === 'free') { $('songTitle').textContent = 'Free play'; $('songBy').textContent = ''; }
  $('heard').textContent = heardText = ''; rising = []; setPlaying(false);
}
function press(id, v) { for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.v === v); }
function showLoop() {
  $('loopText').textContent = !loop ? '' : loop.b === Infinity ? 'A' : 'AB'; $('loop').setAttribute('aria-pressed', !!loop);
  $('loop').setAttribute('aria-label', !loop ? 'Loop from here' : loop.b === Infinity ? 'End the loop here' : 'Stop looping'); $('loop').title = $('loop').getAttribute('aria-label');
  const m = $('loopMark').style; m.display = loop ? '' : 'none';
  if (loop) { m.left = `${(100 * loop.a) / song.len}%`; m.width = `${(100 * (Math.min(loop.b, song.len) - loop.a)) / song.len}%`; }
}
function showView() { $('view').querySelector('use').setAttribute('href', cfg.view === 'staff' ? '#i-fall' : '#i-sheet'); $('view').setAttribute('aria-label', cfg.view === 'staff' ? 'Show falling notes' : 'Show sheet music'); $('view').title = $('view').getAttribute('aria-label'); }
$('view').onclick = () => { cfg.view = cfg.view === 'staff' ? 'fall' : 'staff'; save(); showView(); layout(); if (!$('card').hidden && !$('options').hidden) showIntro(); };

// ---------- Song shelf ----------
const LEVELS = ['', 'Easy', 'Medium', 'Harder'];
function pack(s) { const r = (v) => Math.round(v * 1000) / 1000; return { id: s.id, title: s.title, by: s.by, from: s.from, key: s.key, spq: s.spq, bar: s.bar, bars: s.bars?.map(r), n: s.notes.map((n) => [n.midi, r(n.t), r(n.d), n.hand === 'L' ? 1 : 0, r(n.q ?? 0), r(n.l ?? 0), ...(n.m ? [n.m] : [])]) }; }
const unpack = (s) => ({ ...s, n: undefined, mine: true, notes: s.n.map(([midi, t, d, h, q, l, m]) => ({ midi, t, d, hand: h ? 'L' : 'R', ...(l ? { q, l } : {}), ...(m ? { m } : {}) })) });
try { mine = JSON.parse(localStorage.getItem('piano-songs') || '[]').map(unpack); } catch { mine = []; }
function keep() { try { localStorage.setItem('piano-songs', JSON.stringify(mine.map(pack))); return true; } catch { return false; } }
function sketch(c, s) { // tiny picture of the tune
  const x = c.getContext('2d'), end = Math.min(12, Math.max(...s.notes.map((n) => n.t + n.d))), part = s.notes.filter((n) => n.t < end), a = Math.min(...part.map((n) => n.midi)), b = Math.max(...part.map((n) => n.midi));
  c.width = 168; c.height = 92; for (const n of part) { x.fillStyle = C[n.hand]; const y = 80 - ((n.midi - a) / Math.max(12, b - a)) * 68; x.beginPath(); if (x.roundRect) x.roundRect(8 + (n.t / end) * 152, y - 3, Math.max(5, (n.d / end) * 152 - 2), 6, 3); else x.rect(8 + (n.t / end) * 152, y - 3, Math.max(5, (n.d / end) * 152 - 2), 6); x.fill(); }
}
function row(s) {
  const el = document.createElement('div'), b = document.createElement('button'), c = document.createElement('canvas'), txt = document.createElement('span'), t = document.createElement('b'), sub = document.createElement('span');
  el.className = 'song'; b.className = 'open'; txt.className = 'txt'; t.textContent = s.title; const len = Math.max(...s.notes.map((n) => n.t + n.d)), time = `${Math.floor(len / 60)}:${String(Math.round(len % 60)).padStart(2, '0')}`;
  sub.textContent = s.lesson ? s.by : [s.by || (s.from === 'sheet' ? 'From your sheet' : s.mine ? 'Your file' : ''), LEVELS[s.level || 0], time].filter(Boolean).join(', '); txt.append(t, sub); b.append(c, txt); sketch(c, s);
  if (cfg.best[s.id] !== undefined) { const d = document.createElement('span'); d.className = 'best'; d.textContent = cfg.best[s.id] ? `${cfg.best[s.id]} wrong` : 'Perfect'; b.append(d); }
  b.onclick = () => openSong(s); el.append(b);
  if (s.mine) { const x = document.createElement('button'); x.className = 'icon'; x.setAttribute('aria-label', `Delete ${s.title}`); x.innerHTML = '<svg><use href="#i-bin"/></svg>'; x.onclick = () => { if (confirm(`Delete "${s.title}" from this device?`)) { mine = mine.filter((v) => v !== s); delete cfg.best[s.id]; save(); keep(); shelf(); } }; el.append(x); }
  return el;
}
function shelf() {
  const xmas = theme.today.name === 'Merry Christmas', list = [...SONGS]; if (xmas) { const f = (s) => /Bells|Silent|Christmas/.test(s.title); list.sort((a, b) => f(b) - f(a)); }
  $('songs').replaceChildren(...list.map(row)); $('mine').replaceChildren(...mine.map(row)); $('mineHead').hidden = !mine.length; $('lessons').replaceChildren(...LESSONS.map(row));
}
$('free').onclick = () => { if (!song) loadSong(SONGS[0]); setMode('free'); enter(); showIntro(); };

// ---------- What the song teaches ----------
const lookUp = () => (notesOf ??= study(song, ABOUT[song.id]?.[3]));
function showTip() {
  const now = cfg.hints && $('card').hidden && !song.lesson && playing ? lookUp().at(songT, cfg.hand) : null, text = now ? `${now.f.name}${now.s.hand === 'L' ? ', left hand' : ''}` : '';
  if (text !== tip) { tip = text; $('hint').hidden = !text; $('hint').textContent = text; }
}
function openNotes() {
  setPlaying(false); const r = lookUp(), about = ABOUT[song.id], el = (tag, text, cls) => { const x = document.createElement(tag); x.textContent = text; if (cls) x.className = cls; return x; };
  $('aboutTitle').textContent = song.title; $('aboutText').textContent = song.lesson ? `${song.what} ${song.how}` : about ? `${about[1]} ${about[2]}` : 'The app studied the notes of this song to find what to practise.';
  const facts = [['Style', about?.[0] || (r.waltz ? 'Waltz feel' : '')], ['Key', `${r.key}, ${r.signs}`], ['Time', r.time], ['Length', `${r.bars} bars`], ['Busiest bar', song.lesson ? '' : `${r.hard + 1}`]];
  $('facts').replaceChildren(...facts.filter((f) => f[1]).flatMap(([a, b]) => [el('dt', a), el('dd', b)]));
  const list = song.lesson ? [] : r.list; $('techHead').hidden = !list.length;
  $('techs').replaceChildren(...list.map((f) => {
    const d = document.createElement('div'), h = el('b', f.name), acts = el('div', '', 'acts'); d.append(h); if (f.term && f.term !== f.name) d.append(' ', el('i', f.term)); d.append(el('p', `${f.what} ${f.how}`));
    if (f.spots.length) {
      const seen = [...new Set(f.spots.map((s) => (s.b0 === s.b1 ? `${s.b0 + 1}` : `${s.b0 + 1} to ${s.b1 + 1}`)))]; d.append(el('p', `Bar ${seen.slice(0, 5).join(', ')}${seen.length > 5 ? ' and more' : ''}`, 'where'));
      const go = el('button', 'Practise it here'); go.onclick = () => { const s = f.spots[0]; $('about').close(); setMode('practice'); loop = r.span(Math.min(s.b0, Math.max(0, r.bars - 2)), Math.max(s.b0 + 1, Math.min(s.b1, s.b0 + 3))); showLoop(); loopStart(); begin(); }; acts.append(go);
    }
    if (f.lesson && LESSONS.some((l) => l.id === f.lesson)) { const b = el('button', 'Exercise'); b.onclick = () => { $('about').close(); openSong(LESSONS.find((l) => l.id === f.lesson)); }; acts.append(b); }
    if (acts.children.length) d.append(acts); return d;
  }));
  $('about').showModal(); $('about').querySelector('.body').scrollTop = 0;
}
$('notes').onclick = openNotes; $('hint').onclick = openNotes;

// ---------- Adding songs ----------
let reading = null;
$('import').onclick = () => $('file').click();
async function addFiles(files) {
  if (!files.length || reading) return;
  if (!song) loadSong(SONGS[0]);
  const stop = reading = new AbortController(), pic = files.length > 1 || /\.(png|jpe?g|webp|heic|heif|gif|bmp|avif|pdf)$/i.test(files[0].name) || /^image/.test(files[0].type);
  setPlaying(false); $('songTitle').textContent = 'New song'; $('songBy').textContent = '';
  card('Reading your music', 'Opening the file', '', null, { alt: 'Cancel', onalt: goHome, work: true }); $('work').firstElementChild.style.width = '4%';
  try {
    const s = await openFiles(files, (text, part) => { if (stop.signal.aborted) return; $('cardText').textContent = text; $('work').firstElementChild.style.width = `${Math.round(part * 100)}%`; }, stop.signal);
    if (stop.signal.aborted) return;
    s.id = `m${Date.now().toString(36)}`; s.mine = true; mine.unshift(s); const kept = keep(); loadSong(s); setMode('practice'); enter();
    const bars = s.measures || s.bars?.length, odd = s.odd ? ` ${s.odd} ${s.odd === 1 ? 'bar does' : 'bars do'} not add up, so check ${s.odd === 1 ? 'it' : 'them'} first.` : '';
    card(pic ? 'Your sheet is ready' : 'Your song is ready', `${s.notes.length} notes${bars ? ` in ${bars} bars` : ''}.${odd}${pic ? ' Reading a picture is not perfect. Listen once and compare it with your sheet.' : ''}${kept ? '' : ' There is no space left on this device, so the song will be gone when you close the app.'}`, pic ? 'Listen first' : 'Start',
      () => { nameIt(s); if (pic) setMode('demo'); begin(); }, { alt: pic ? 'Practice' : '', onalt: () => { nameIt(s); showIntro(); }, name: s.title });
  } catch (e) {
    if (stop.signal.aborted) return;
    card('This file did not work', e.message || 'The file could not be read.', 'Choose another', () => $('file').click(), { alt: 'Back to songs', onalt: goHome });
  } finally { if (reading === stop) reading = null; }
}
function nameIt(s) { const v = $('name').value.trim(); if (v && v !== s.title) { s.title = v.slice(0, 80); $('songTitle').textContent = s.title; keep(); } }
$('file').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; addFiles(f); };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); addFiles([...e.dataTransfer.files]); });

// ---------- Controls ----------
$('mode').onclick = (e) => { const v = e.target.dataset.v; if (!v) return; setMode(v); seek(songT < song.len ? songT : -LEAD); showIntro(); };
$('hand').onclick = (e) => { const v = e.target.dataset.v; if (!v) return; cfg.hand = v; save(); press('hand', v); buildSteps(); seek(songT); layout(); };
const showSpeed = () => { $('speed').value = cfg.speed; $('speedOut').textContent = `${cfg.speed}%`; };
$('speed').oninput = (e) => { cfg.speed = +e.target.value; showSpeed(); save(); };
$('play').onclick = () => setPlaying(!playing);
$('cardGo').onclick = () => onGo?.(); $('cardAlt').onclick = () => onAlt?.();
$('tune').onclick = () => { if (!$('card').hidden && !$('options').hidden && songT > 0.01) return hideCard(); setPlaying(false); if (ended) seek(-LEAD); showIntro(); };
$('restart').onclick = () => { seek(loop ? loop.a - 0.8 : -LEAD); if (!playing && !$('card').hidden) showIntro(); };
const skip = () => { if (mode === 'practice' && steps[stepIdx]) { const m = steps[stepIdx].notes; whole = false; advance(); prevStep.missing = m; } };
const back = () => { if (mode === 'practice' && stepIdx > 0) { const i = stepIdx - 1; seek(steps[i].t); stepIdx = i; whole = false; } };
$('skip').onclick = skip; $('back').onclick = back;
$('loop').onclick = () => {
  const t = mode === 'practice' && steps[stepIdx] ? steps[stepIdx].t : Math.max(0, songT);
  if (!loop) loop = { a: t, b: Infinity }; else if (loop.b === Infinity && t > loop.a + 0.05) loop.b = t + 0.05; else loop = null;
  showLoop();
};
const seekTo = (e) => { const r = $('bar').getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * song.len); };
$('bar').onpointerdown = (e) => { $('bar').setPointerCapture(e.pointerId); seekTo(e); };
$('bar').onpointermove = (e) => { if (e.buttons) seekTo(e); };
addEventListener('pointerdown', () => { touched = performance.now(); }, true);

const keyAt = (e) => {
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (y < lineY) return null; let hit = null;
  for (const [m, k] of keys) if (x >= k.x && x < k.x + k.w && (!k.black || y < lineY + (keyH - inset.b * 0.7) * 0.62)) if (hit === null || k.black) hit = m;
  return hit;
};
const mouse = new Map();
cv.onpointerdown = (e) => {
  const m = keyAt(e); if (m === null) return;
  try { cv.setPointerCapture(e.pointerId); } catch { /* already lifted */ } mouse.set(e.pointerId, m); down.add(m);
  muteMicUntil = performance.now() + 1300; tone(m); noteOn(m, 'mouse');
};
cv.onpointerup = cv.onpointercancel = (e) => { const m = mouse.get(e.pointerId); mouse.delete(e.pointerId); if (![...mouse.values()].includes(m)) down.delete(m); };

addEventListener('keydown', (e) => {
  if (screen === 'home' || document.querySelector('dialog[open]') || mode === 'free' || e.ctrlKey || e.altKey || e.metaKey) return;
  const el = e.target; touched = performance.now(); if (el.matches?.('input,select')) return;
  if (e.code === 'Space' && el.tagName !== 'BUTTON') { e.preventDefault(); if (!reading) setPlaying(!playing); }
  if (el.id === 'bar' && e.code.startsWith('Arrow')) { e.preventDefault(); return seek(songT + (e.code === 'ArrowRight' || e.code === 'ArrowUp' ? 2 : -2)); }
  if (e.code === 'ArrowRight') skip(); if (e.code === 'ArrowLeft') back();
});

// ---------- Theme picker ----------
let kind = 'bg', group = 'All', queue = []; const pics = new Map();
const listOf = () => (kind === 'bg' ? BACKGROUNDS : SKINS), chosen = () => (kind === 'bg' ? theme.bg.id : theme.skin.id);
const seen = new IntersectionObserver((es) => { for (const e of es) { const c = e.target; if (e.isIntersecting && !c.dataset.done) queue.push(c); else queue = queue.filter((q) => q !== c); } if (queue.length) paint(); }, { root: $('themes'), rootMargin: '120px' });
let painting = false;
function paint() { // a few pictures at a time so scrolling stays smooth
  if (painting) return; painting = true;
  const step = () => {
    const t0 = performance.now(); while (queue.length && performance.now() - t0 < 14) {
      const c = queue.shift(), item = (c.dataset.kind === 'bg' ? BACKGROUNDS : SKINS).find((x) => x.id === c.dataset.id); c.dataset.done = 1; seen.unobserve(c);
      if (!(gfx.ok && gfx.thumb(c, { [c.dataset.kind]: item }))) { const x = c.getContext('2d'), col = item.colors || [item.R[0], item.L[0]], gr = x.createLinearGradient(0, 0, c.width, c.height); gr.addColorStop(0, `#${col[0]}`); gr.addColorStop(1, `#${col[1]}`); x.fillStyle = gr; x.fillRect(0, 0, c.width, c.height); }
    }
    if (queue.length && $('themes').open) requestAnimationFrame(step); else painting = false;
  }; requestAnimationFrame(step);
}
function fillGrid() {
  seen.disconnect(); queue = [];
  const names = ['All', ...new Set(listOf().map((x) => x.group))]; if (!names.includes(group)) group = 'All';
  $('groups').replaceChildren(...names.map((n) => { const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', n === group); b.onclick = () => { group = n; fillGrid(); $('grid').scrollTop = 0; }; return b; }));
  $('grid').replaceChildren(...listOf().filter((x) => group === 'All' || x.group === group).map((x) => {
    const b = document.createElement('button'), key = `${kind}:${x.id}`; let c = pics.get(key);
    if (!c) { c = document.createElement('canvas'); c.width = 208; c.height = 130; c.dataset.id = x.id; c.dataset.kind = kind; pics.set(key, c); }
    b.append(c, x.name); b.dataset.id = x.id; b.setAttribute('aria-pressed', x.id === chosen()); b.onclick = () => choose({ [kind]: x.id }); if (!c.dataset.done) seen.observe(c); return b;
  }));
  $('groups').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
function choose(pick) {
  if (cfg.auto) Object.assign(cfg, { bg: theme.bg.id, skin: theme.skin.id }); Object.assign(cfg, { auto: false }, pick); save(); showThemes(); shelf();
}
function showThemes() { applyTheme(); $('auto').checked = cfg.auto; press('kind', kind); all('.bgonly').forEach((e) => (e.hidden = kind !== 'bg')); all('.skinonly').forEach((e) => (e.hidden = kind !== 'skin')); for (const b of $('grid').children) b.setAttribute('aria-pressed', b.dataset.id === chosen()); }
all('.themes').forEach((b) => (b.onclick = () => { setPlaying(false); if (!song) loadSong(SONGS[0]); pvT = -0.5; pvAt = 0; $('themes').showModal(); document.body.classList.add('picking'); showThemes(); fillGrid(); if (phone.matches) $('themes').scrollTop = 0; else $('grid').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'center' }); layout(); }));
$('themes').onclose = () => { document.body.classList.remove('picking'); layout(); };
$('kind').onclick = (e) => { const v = e.target.dataset.v; if (!v) return; kind = v; group = 'All'; showThemes(); fillGrid(); $('grid').scrollTop = 0; };
$('auto').onchange = (e) => { if (!e.target.checked) Object.assign(cfg, { bg: theme.bg.id, skin: theme.skin.id }); cfg.auto = e.target.checked; save(); showThemes(); shelf(); };
$('random').onclick = () => { const any = (a) => a[Math.floor(Math.random() * a.length)].id; choose({ bg: any(BACKGROUNDS), skin: any(SKINS) }); if (!phone.matches) $('grid').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }); };
$('dim').value = cfg.dim; $('dim').oninput = (e) => { cfg.dim = +e.target.value; save(); };
$('moving').checked = cfg.moving; $('moving').onchange = (e) => { cfg.moving = e.target.checked; save(); };
$('burst').checked = cfg.burst; $('burst').onchange = (e) => { cfg.burst = e.target.checked; save(); };
all('dialog').forEach((d) => { d.querySelector('.close').onclick = () => d.close(); d.onclick = (e) => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientY < r.top) d.close(); } }; });

// ---------- Settings ----------
const showInputRows = () => all('.mic').forEach((e) => (e.hidden = cfg.input !== 'mic'));
all('.settings').forEach((b) => (b.onclick = () => $('settings').showModal()));
$('source').onclick = async () => {
  if (cfg.input === 'none') return $('settings').showModal();
  await startInput(); if (cfg.input === 'mic' && inputError === BLOCKED && $('card').hidden) { if (playing) setPlaying(false); blocked(); }
};
$('device').add(new Option('Turn the microphone on first', '')); $('input').value = cfg.input; $('names').value = cfg.names; $('sens').value = cfg.sens; $('a4').value = cfg.a4; $('paper').value = cfg.paper;
$('only').checked = cfg.only; $('hints').checked = cfg.hints; $('lenient').checked = cfg.lenient; $('full').checked = cfg.full;
$('input').onchange = (e) => { cfg.input = e.target.value; inputError = ''; save(); showInputRows(); if (midi) startMidi(); startInput(); };
$('device').onchange = (e) => { cfg.device = e.target.value; save(); stopMic(); startMic(); };
$('sens').oninput = (e) => { cfg.sens = +e.target.value; if (detector) detector.sensitivity = cfg.sens / 100; save(); };
$('a4').onchange = (e) => { cfg.a4 = Math.min(466, Math.max(415, +e.target.value || 440)); e.target.value = cfg.a4; cfg.tuned = 0; detector?.setTuning(cfg.a4); save(); };
$('names').onchange = (e) => { cfg.names = e.target.value; save(); };
$('paper').onchange = (e) => { cfg.paper = e.target.value; save(); };
$('only').onchange = (e) => { cfg.only = e.target.checked; if (detector) detector.pianoOnly = cfg.only; save(); };
$('hints').onchange = (e) => { cfg.hints = e.target.checked; save(); };
$('lenient').onchange = (e) => { cfg.lenient = e.target.checked; save(); };
$('full').onchange = (e) => { cfg.full = e.target.checked; save(); layout(); };
if (!navigator.requestMIDIAccess) { $('input').querySelector('[value=midi]').remove(); if (cfg.input === 'midi') cfg.input = 'mic'; $('input').value = cfg.input; }

// ---------- Start ----------
if (history.state?.piano) history.replaceState(null, '');
applyTheme(); loadSong(SONGS[0]); showSpeed(); press('hand', cfg.hand); press('mode', cfg.mode); showInputRows(); showSource(); showView(); shelf();
new ResizeObserver(layout).observe(cv); new ResizeObserver(layout).observe($('top')); layout();
requestAnimationFrame(frame);

const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (window.top === window) {
  navigator.serviceWorker?.register('sw.js').catch(() => { /* the app still works online */ });
  let ask;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; $('install').hidden = false; });
  addEventListener('appinstalled', () => { $('install').hidden = true; });
  $('install').onclick = () => { ask?.prompt(); ask = null; $('install').hidden = true; };
  // recent iPads call themselves Macs
  $('installHint').hidden = standalone || !(/iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
}

// For the tests
window.__piano = () => ({ screen, stepIdx, steps: steps.length, songT, playing, wrong, ended, listening: !!stream, inputError, mode, view: cfg.view, active: micActive, loop, wrongLog, theme: [theme.bg.id, theme.skin.id], gl: gfx.ok, shaderErrors: gfx.errors, title: song.title, notes: song.notes.length, waiting: [...(steps[stepIdx]?.notes || [])], keys: [...keys].map(([m, k]) => [m, k.x + k.w / 2, lineY + (k.black ? keyH * 0.3 : keyH * 0.8)]),
  gaps: (() => { const s = [...gaps].sort((a, b) => a - b); return { mid: s[s.length >> 1], p95: s[Math.floor(s.length * 0.95)], max: s.at(-1) }; })() });
