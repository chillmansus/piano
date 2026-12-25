import { PianoDetector } from './detector.js';
import { SONGS } from './songs.js';
import { openFiles, openPages, isPage, isPhoto, inOrder } from './import.js';
import { findChords, symbol, said as chordWords, write, hold } from './chords.js';
import { BACKGROUNDS } from './scenes.js';
import { SKINS } from './skins.js';
import { SWATCHES, PLAIN, recolor, readable, mixer, mixed } from './colors.js';
import { createGfx } from './gfx.js';
import { createParticles } from './particles.js';
import { engrave, drawStaff } from './staff.js';
import { forDate } from './season.js';
import { LESSONS, ABOUT, PATH } from './lessons.js';
import { study } from './technique.js';
import { addFingers } from './fingers.js';
import { createJudge, beats, OVERTONES } from './timing.js';
import { createDiary } from './diary.js';
import { createEditor } from './editor.js';
import { putSheet, getSheet, dropSheet, sheetIds, holdOn } from './store.js';
import { write as writeBackup, read as readBackup, looksRight, compare, mergeDiary, settingsOut, settingsIn, fileName } from './backup.js';
import { loadPiano, strike, master } from './piano.js';
import { addTouch, PLAIN as EVEN } from './touch.js';

const $ = (id) => document.getElementById(id), all = (q) => document.querySelectorAll(q);
const phone = matchMedia('(max-width:700px),(max-height:480px)'), low = matchMedia('(max-height:480px)');
const GOOD = '#7fe3a2', NEARLY = '#ffd27a', BAD = '#ff7a6b', WHITE = '#f6f4ee', INK = '#14171f';

// ---------- Settings, kept between visits ----------
const cfg = { v: 2, input: 'mic', device: '', sens: 50, a4: 440, names: 'en', lenient: true, full: false, speed: 80, hand: 'LR', mode: 'practice', view: 'fall', paper: 'light',
  only: true, hints: true, tuned: 0, auto: true, bg: 'silent-night', skin: 'glass', dim: 85, moving: !matchMedia('(prefers-reduced-motion:reduce)').matches, burst: true, best: {}, fingers: true, touch: true, click: true, chord: false, lag: { mic: 90, midi: 10, none: 0 }, shelf: 'path', paint: { ...PLAIN } };
try {
  const old = JSON.parse(localStorage.getItem('piano') || '{}');
  if (!old.v) { delete old.names; delete old.song; if (old.mode === 'free') delete old.mode; } // saved by the first version
  Object.assign(cfg, old, { v: 2, paint: { ...PLAIN, ...old.paint } });
} catch { /* a damaged save falls back to the defaults */ }
const save = () => { try { localStorage.setItem('piano', JSON.stringify(cfg)); } catch { /* private browsing */ } };

const NAMES = { vi: ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'], en: ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] };
const nameOf = (m, always) => (cfg.names === 'off' ? (always ? NAMES.en[m % 12] : '') : NAMES[cfg.names][m % 12]);
const isBlack = (m) => [1, 3, 6, 8, 10].includes(m % 12);

// ---------- Themes ----------
const gfx = createGfx($('fx')), bits = createParticles();
let theme, ink, mix, own, C = { R: '#f5b642', L: '#79bdf0' };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), light = (c) => (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
function lift(hex, min = 0.5) { // dark colours are brightened so they still show on dark glass
  let c = rgb(hex); for (let i = 0; i < 12 && light(c) < min; i++) c = c.map((v) => v + (255 - v) * 0.12);
  return `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}
function applyTheme() {
  const today = forDate(), bg = cfg.auto ? today.bg : cfg.bg, skin = cfg.auto ? today.skin : cfg.skin;
  theme = { today, bg: BACKGROUNDS.find((b) => b.id === bg) || BACKGROUNDS[0], skin: SKINS.find((s) => s.id === skin) || SKINS[0] };
  const p = cfg.paint, had = theme.skin, bare = (a) => a.map((c) => c.slice(1)), paper = cfg.paper === 'dark' ? '#0b0f16' : '#faf6ec';
  ink = { R: recolor(had.R.map((c) => `#${c}`), p.R), L: recolor(had.L.map((c) => `#${c}`), p.L) }; C = { R: lift(ink.R[0]), L: lift(ink.L[0]) };
  theme.plain = had; theme.skin = { ...had, R: bare(ink.R), L: bare(ink.L) }; mix = mixer(p);
  own = {}; for (const h of ['R', 'L']) if (p[h]) own[h] = readable(p[h], paper);
  const main = p.ui ? lift(p.ui, 0.4) : C.R;
  document.documentElement.style.setProperty('--accent', main);
  document.documentElement.style.setProperty('--on-accent', light(rgb(main)) > 0.45 ? '#15120c' : '#ffffff');
  const h = new Date().getHours();
  $('greet').textContent = today.holiday ? today.name : h < 5 ? 'Playing late tonight' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  $('autoNote').textContent = `Today: ${today.name}`;
}
setInterval(() => cfg.auto && applyTheme(), 60000);

// ---------- State ----------
let screen = 'home', mode = cfg.mode, song, sheet, steps = [], stepIdx = 0, hits = new Set(), songT = 0, playing = false, catchTo = -1;
let wrong = 0, whole = true, prevStep = { missing: new Set(), at: 0 }, demoIdx = 0, loop = null, ended = false, onGo = null, onAlt = null;
let flow = null; // how loud the song is over time
let notesOf = null, tip = null; // what the song teaches, and the technique under the fingers now
let mine = []; // songs the person added
const flashes = new Map(); // key -> { color, until }
const down = new Set();    // keys held by cable or finger
let micActive = [], rising = [], pulse = 0, touched = 0;
const gaps = []; let lastListen = 0;
const wrongLog = [];
const LEAD = 1.5;
let judge = null, runSpeed = 100, clickTo = -Infinity, counting = false, said = null; // playing in time
let hitAt = 0, byEar = false, slips = new Set(), lastNote = 0, unsaved = 0; // for the diary
let chords = null, spot = null, tapAt = null, pxps = 0, linePx = 0, chordShown = '', boxed = null, pin = null; // the chord box, and the chord held on the keys
const tags = []; // short words next to a key, such as Late
let diary; { let old = {}; try { old = JSON.parse(localStorage.getItem('piano-diary') || '{}'); } catch { /* start a new one */ } diary = createDiary(old, (log) => { try { localStorage.setItem('piano-diary', JSON.stringify(log)); } catch { /* private browsing */ } }); }

// ---------- Sound ----------
let loudAt = 0, ac, analyser, stream, detector, buf, micTimer, muteMicUntil = 0, level = 0, inputError = '', micPending = false;
const audio = () => {
  if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); route(); }
  if (ac.state !== 'running') ac.resume().catch(() => {}); return ac;
};
// iPhone: play through the main speaker even when the ring switch is off
function route() { try { if (navigator.audioSession) navigator.audioSession.type = stream || micPending ? 'play-and-record' : 'playback'; } catch { /* older iOS */ } }
const voices = new Set(); let out;
function tone(midi, dur = 0.8, vol = 0.22, force = EVEN) {
  const a = audio(), v = strike(a, out ||= master(a), midi, dur, vol, force);
  voices.add(v); v.done = () => voices.delete(v);
}
function tock(at, strong) { // metronome: too short and too high to be taken for a piano
  const o = ac.createOscillator(), g = ac.createGain(), t = Math.max(ac.currentTime, at); o.type = 'triangle'; o.frequency.value = strong ? 3100 : 2300;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(strong ? 0.4 : 0.22, t + 0.001); g.gain.exponentialRampToValueAtTime(0.001, t + 0.03); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.04); o.onended = () => g.disconnect();
}
loadPiano(); addEventListener('online', loadPiano);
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
    detector.expected = !playing ? null : mode === 'practice' ? steps[stepIdx]?.notes : mode === 'time' && judge ? judge.wanted(songT, 0.5) : null;
    const end = buf.length - Math.round(late * 0.02 * ac.sampleRate);
    const r = detector.process(buf.subarray(end - 8192, end), now - late * 20);
    level = Math.max(r.level, level * 0.85);
    // Ignore the microphone while the app itself is making sound.
    if (now < muteMicUntil || mode === 'demo' || screen === 'home') { micActive = []; continue; }
    micActive = r.active; if (detector.tooLoud && now > loudAt) { loudAt = now + 25000; said = { text: 'Too loud for the microphone: move the phone away', until: now + 4500 }; }
    for (const o of r.onsets) noteOn(o.midi, 'mic', o.sure, now - late * 20);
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
  const s = steps[stepIdx], b = barAt(s.t); if (!steps[stepIdx + 1] || barAt(steps[stepIdx + 1].t) !== b) { diary.bar(song.id, b, slips.has(b)); slips.delete(b); }
  prevStep = { missing: new Set([...s.notes].filter((m) => !hits.has(m))), at: performance.now() };
  catchTo = s.t; stepIdx++; hits.clear();
}
const loopStart = () => { seek(top0()); stepIdx = steps.findIndex((s) => s.t >= loop.a - 0.01); if (stepIdx < 0) stepIdx = steps.length; };

// The microphone can mistake overtones (octaves, fifths), notes that still ring and low room hum for new notes.
function doubtful(m, near, ringing, sure) {
  if (!sure || ringing(m)) return true; // could be a voice or a bump, only blame clear piano notes
  if (m < 36 && Math.min(...near) > m + 12) return true;
  return near.some((x) => [0, 7, 12, 19, 24, 28, 31, 36].includes(Math.abs(m - x)));
}
function noteInTime(m, from, sure, at) {
  const v = cfg.speed / 100, t = songT + Math.max(-0.2, Math.min(1, (at - last) / 1000)) * v + (from === 'mouse' ? (judge.lag / 1000) * v : 0), x = judge.hit(m, t, v);
  if (x) { const good = x.state === 'good'; flash(m, good ? GOOD : NEARLY); burst(m, x.n.t); if (!good) tag(m, x.dev < 0 ? 'Early' : 'Late', NEARLY); return; }
  const next = judge.list.find((y) => !y.state); if (!next || t < next.n.t - 1) return flash(m, WHITE); // counting in
  if (!cfg.hand.includes(x0(m, t)?.hand ?? cfg.hand)) return flash(m, WHITE); // the other hand, played along
  if (from === 'mic') { const near = song.notes.filter((n) => Math.abs(n.t - t) < 1.2 * Math.max(0.6, v)).map((n) => n.midi); if (!near.length || doubtful(m, near, (k) => song.notes.some((n) => n.midi === k && n.t < t && n.t > t - 3), sure)) return; }
  wrong++; flash(m, BAD); wrongLog.push({ heard: m, t });
}
const x0 = (m, t) => song.notes.find((n) => n.midi === m && Math.abs(n.t - t) < 0.4);
const tag = (m, text, color) => { tags.push({ m, text, color, until: performance.now() + 700 }); if (tags.length > 12) tags.shift(); };

// When every note still missing hides inside the overtones of one that was heard, believe the player.
function trust() {
  const s = steps[stepIdx]; if (!byEar || !hits.size || !s) return; const rest = [...s.notes].filter((m) => !hits.has(m));
  if (rest.every((m) => [...hits].some((h) => OVERTONES.includes(m - h)))) { rest.forEach((m) => flash(m, GOOD)); advance(); }
}
function noteOn(m, from, sure = true, at = performance.now()) {
  const now = performance.now(); lastNote = now;
  if (mode === 'free') { rising.push({ midi: m, on: now, off: 0, from }); if (rising.length > 400) rising.shift(); flash(m, isLeft(m) ? C.L : C.R); burst(m); return; }
  if (mode === 'time' && playing && judge && screen !== 'home') return noteInTime(m, from, sure, at);
  if (mode !== 'practice' || !playing || screen === 'home') { flash(m, WHITE); return; }
  if (from === 'mic' && !steps[stepIdx]?.notes.has(m) && steps[stepIdx + 1]?.notes.has(m)) trust(); // already playing the next one
  const s = steps[stepIdx];
  if (!s) return;
  if (s.notes.has(m) && !(prevStep.missing.has(m) && now - prevStep.at < 350)) {
    hits.add(m); hitAt = now; byEar = from === 'mic'; flash(m, GOOD); burst(m, s.t);
    // An octave struck again while the top note still rings cannot be told apart by ear, so trust it.
    if (from === 'mic' && s.notes.has(m + 12) && micActive.includes(m + 12)) { hits.add(m + 12); flash(m + 12, GOOD); }
    if (hits.size >= need(s)) advance();
    return;
  }
  if (now - prevStep.at < 350 && prevStep.missing.has(m)) { flash(m, GOOD); return; }
  if (from === 'mic' && doubtful(m, [...s.notes, ...(steps[stepIdx - 1]?.notes || [])], (k) => steps.slice(Math.max(0, stepIdx - 4), stepIdx).some((x) => x.notes.has(k)), sure)) return;
  slips.add(barAt(s.t)); wrong++; flash(m, BAD); wrongLog.push({ heard: m, want: [...s.notes], step: stepIdx });
}
const flash = (m, color) => flashes.set(m, { color, until: performance.now() + 320 });
const isLeft = (m) => (mode === 'free' || !song ? m < 60 : song.notes.find((n) => n.midi === m && Math.abs(n.t - (steps[stepIdx]?.t ?? songT)) < 0.1)?.hand === 'L');
function burst(m, at) {
  pulse = 1; if (!cfg.burst || document.hidden) return;
  const k = keys.get(m); if (!k) return; const [main, accent] = ink[isLeft(m) ? 'L' : 'R'];
  const spot = cfg.view === 'staff' && mode !== 'free' && !previewing() && spots.find((s) => s.n.midi === m && Math.abs(s.n.t - (at ?? songT)) < 0.06);
  if (spot) bits.burst(theme.skin.hit, spot.x + inset.l, spot.y + staffTop, 18, main, accent); else bits.burst(theme.skin.hit, k.x + k.w / 2, lineY, Math.max(14, k.w), main, accent);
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
const score = () => (sheet ??= engrave(song)), barAt = (t) => { const b = score().bars; let i = 0; while (i < b.length - 2 && b[i + 1] <= t + 0.03) i++; return i; };
const bar1 = () => { const b = score().bars; return Math.max(1.2, b[1] - b[0] || 2); };
const lead = () => (mode === 'time' ? bar1() : LEAD), top0 = () => (loop ? loop.a - (mode === 'time' ? bar1() : 0.8) : -lead()); // where a run starts
function newJudge(from) { return createJudge(song.notes.filter((n) => cfg.hand.includes(n.hand) && !n.free && n.t >= (loop ? loop.a - 0.02 : from - 0.02) && (!loop || n.t < loop.b)), { lag: cfg.lag[cfg.input] ?? 0, lenient: cfg.lenient, ear: cfg.input === 'mic' }); }
function loadSong(s) {
  endPeek();
  song = s; sheet = null; chords = null; spot = pin = null; chordShown = ''; slips = new Set(); if (!s.notes[0].f) addFingers(s); notesOf = null; tip = null; song.len = Math.max(...song.notes.map((n) => n.t + n.d)); loop = null; wrong = 0;
  $('songTitle').textContent = song.title; $('songBy').textContent = song.by || ''; $('fix').hidden = !song.mine;
  flow = addTouch(s.notes, score().bars, sheet.per); buildSteps(); seek(-LEAD); showLoop();
}
function seek(t) {
  endPeek();
  songT = Math.max(-lead(), Math.min(song.len, t)); clickTo = -Infinity; runSpeed = cfg.speed; tags.length = 0; judge = mode === 'time' ? newJudge(songT) : null;
  stepIdx = steps.findIndex((s) => s.t >= songT - 0.01); if (stepIdx < 0) stepIdx = steps.length;
  demoIdx = song.notes.findIndex((n) => n.t >= songT - 0.01); if (demoIdx < 0) demoIdx = song.notes.length;
  hits.clear(); catchTo = -1; ended = false; prevStep = { missing: new Set(), at: 0 };
  if (ac) hush();
  if (songT < 0.01) { wrong = 0; whole = true; } else whole = false;
}

// ---------- Hearing one bar in the middle of practice ----------
let peek = null; // where the player was, while the app plays the bar
const canHear = () => screen === 'player' && !!song && (!!peek || ((mode === 'practice' || mode === 'time') && !reading && ($('card').hidden || (!low.matches && !$('options').hidden))));
function hearBar() {
  if (peek) return endPeek(); if (!canHear()) return;
  const b = score().bars, i = barAt(mode === 'practice' && steps[stepIdx] ? steps[stepIdx].t : Math.max(0, songT)), whole = loop && loop.b < song.len + 1, from = whole ? loop.a : b[i], to = whole ? loop.b : Math.min(b[i + 1] ?? Infinity, song.len + 0.1);
  peek = { mode, songT, stepIdx, demoIdx, judge, playing, card: !$('card').hidden, to }; audio(); hush(); hideCard(); stayAwake();
  mode = 'demo'; judge = null; tags.length = 0; clickTo = -Infinity; songT = from - 0.15; demoIdx = song.notes.findIndex((n) => n.t >= from - 0.02); if (demoIdx < 0) demoIdx = song.notes.length; playing = true; showHear();
}
function endPeek() { // back to the very same spot, with the notes already played still counted
  const p = peek; if (!p) return; peek = null; hush(); ({ mode, songT, stepIdx, demoIdx, judge, playing } = p); clickTo = -Infinity; lastNote = performance.now(); muteMicUntil = lastNote + 500; // until the room is quiet again
  if (p.card) $('card').hidden = false; if (playing) countIn(); showHear();
}
function countIn() { // carry on in time after a pause: one bar to get ready
  if (mode !== 'time') return; const next = judge.list.find((x) => !x.state), b = score().bars; if (next && next.n.t - songT < bar1() * 0.9) { const i = barAt(next.n.t); songT = i ? b[i - 1] : b[0] - bar1(); }
}
function showHear() { const many = loop && loop.b < song.len + 1; $('hearText').textContent = peek ? 'Stop' : 'Hear it'; $('hear').querySelector('use').setAttribute('href', peek ? '#i-stop' : '#i-ear'); $('hear').setAttribute('aria-label', peek ? 'Stop and go back to playing' : many ? 'Hear the loop' : 'Hear this bar'); $('hear').title = $('hear').getAttribute('aria-label'); }
$('hear').onclick = hearBar;
$('top').addEventListener('click', endPeek, true); // any other button first brings the player back

function setPlaying(on) {
  endPeek(); playing = on; touched = performance.now();
  if (on) {
    audio(); hideCard(); stayAwake();
    if (mode !== 'demo' && !stream) startInput();
    if (ended || songT >= song.len) seek(top0()); clickTo = -Infinity; lastNote = performance.now();
    countIn();
  } else { if (ac) hush(); keepTime(true); }
  $('play').setAttribute('aria-label', on ? 'Pause' : 'Play'); $('play').querySelector('use').setAttribute('href', on ? '#i-pause' : '#i-play');
}
let awake; // keep the phone from locking, nobody touches it while playing
async function stayAwake() {
  if (awake && !awake.released) return;
  try { awake = await navigator.wakeLock.request('screen'); } catch { /* not supported */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { endPeek(); if (playing && mode === 'time') setPlaying(false); keepTime(true); return; }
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
  const fresh = songT < 0.01; $('clickRow').hidden = mode === 'practice';
  card(song.title, song.lesson ? `${song.what} ${song.how}` : mode === 'demo' ? 'The app plays the song and you watch.' : mode === 'time' ? 'The song keeps going and you play along. You get one bar to count in, then a score for your timing.' : cfg.view === 'staff' ? 'The sheet stops at the line and waits for the right note.' : 'Notes stop at the keys and wait for the right note.', mode === 'demo' ? 'Listen' : fresh ? 'Start' : 'Continue', begin, { options: true, alt: song.lesson ? '' : 'About this song', onalt: openNotes });
}
function finish() {
  const full = whole && !loop && cfg.hand === 'LR' && mode === 'practice';
  ended = true; setPlaying(false);
  if (mode === 'time') return finishTimed();
  if (mode === 'demo') return card('Your turn', 'Now try playing it yourself.', 'Practice', () => { setMode('practice'); seek(-lead()); showIntro(); }, { alt: 'Listen again', onalt: begin });
  const had = diary.stars(song.id); if (full) { const b = cfg.best[song.id]; cfg.best[song.id] = b === undefined ? wrong : Math.min(b, wrong); save(); diary.finish(song.id, { wrong, notes: steps.length }); } else diary.save();
  party(); const text = wrong ? `About ${wrong} wrong ${wrong === 1 ? 'note' : 'notes'}.` : 'No wrong notes heard.', won = diary.stars(song.id) > had, ready = full && wrong <= steps.length * 0.12;
  card('Song finished', won ? `${text} You earned a star.` : full || !whole || loop ? text : `${text} Play both hands to earn a star.`, ready ? 'Play it in time' : 'Play again', ready ? () => { setMode('time'); seek(-lead()); showIntro(); } : begin, { alt: ready ? 'Play again' : 'More songs', onalt: ready ? begin : goHome });
}
const party = () => { for (let i = 0; i < 5; i++) setTimeout(() => cfg.burst && bits.burst(theme.skin.hit, W * (0.15 + i * 0.175), lineY * (0.45 + 0.2 * Math.random()), 40, ...ink[i % 2 ? 'L' : 'R']), i * 130); };
function markBars(r) { // which bars went wrong, worst first
  const by = new Map(); for (const x of judge.list) { if (!x.state) continue; const b = barAt(x.n.t), v = by.get(b) || [0, 0]; v[1]++; if (r.bad.has(x.n)) v[0]++; by.set(b, v); }
  for (const [b, [bad, all]] of by) diary.bar(song.id, b, bad / all > 0.2);
  return [...by].filter(([, [bad, all]]) => bad / all > 0.2).sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1] || a[0] - b[0]).map(([b]) => b);
}
function learnLag(r) { if (r.notes - r.missed >= 8 && cfg.input !== 'none') { cfg.lag[cfg.input] = Math.round(r.lag); save(); } }
function finishTimed() {
  const r = judge.result(), weak = markBars(r), full = whole && !loop && cfg.hand === 'LR', had = diary.stars(song.id), count = (n, w) => `${n} ${w}`; learnLag(r);
  if (full) diary.finish(song.id, { score: r.score, speed: runSpeed }); else diary.save(); if (r.score >= 80) party();
  const list = [r.missed && count(r.missed, 'missed'), r.early && count(r.early, 'early'), r.late && count(r.late, 'late'), wrong && count(wrong, 'wrong')].filter(Boolean), words = [list.length ? `${list.join(', ')}.` : 'Every note was on time.'];
  if (r.early > 3 && r.early > r.late * 2) words.push('You tend to rush.'); if (r.late > 3 && r.late > r.early * 2) words.push('You tend to drag.');
  if (weak.length) words.push(`Look at bar ${weak.slice(0, 3).map((b) => b + 1).sort((a, b) => a - b).join(', ')}.`); if (diary.stars(song.id) > had) words.push('You earned a star.'); else if (whole && !full && r.score >= 80) words.push('Play both hands to earn a star.');
  const faster = r.score >= 90 && runSpeed < 100, spd = Math.min(100, runSpeed + 10);
  card(`Timing ${r.score} of 100`, words.join(' '), faster ? `Try ${spd}% speed` : 'Play again', () => { if (faster) { cfg.speed = spd; showSpeed(); save(); } begin(); }, weak.length ? { alt: `Practise bar ${weak[0] + 1}`, onalt: () => practiseBar(weak[0]) } : { alt: 'More songs', onalt: goHome });
}
function practiseBar(b) { const t = score().bars, i = Math.min(b, t.length - 2); setMode('practice'); loop = { a: t[i], b: t[i + 1] + 0.02 }; showLoop(); loopStart(); begin(); }
function keepTime(flush) { if (unsaved && (flush || unsaved > 5)) { diary.add(unsaved); unsaved = 0; } }

function tick(dt, real) {
  pulse *= Math.exp(-dt * 4);
  if (screen !== 'home' && mode !== 'demo' && (playing || mode === 'free') && performance.now() - lastNote < 15000) { unsaved += dt; keepTime(); }
  if (screen === 'home' || mode === 'free' || !playing) return;
  const v = cfg.speed / 100; if (mode === 'time' && micPending) return; // wait for the permission question
  metronome(v);
  if (mode === 'time') {
    songT += real * v; runSpeed = Math.min(runSpeed, cfg.speed); while (stepIdx < steps.length - 1 && steps[stepIdx + 1].t <= songT) stepIdx++;
    for (const x of judge.pass(songT, v)) tag(x.n.midi, 'Missed', BAD);
    if (loop && songT >= loop.b + 0.45 * v) { const r = judge.result(); markBars(r); learnLag(r); said = { text: `Timing ${r.score} of 100`, until: performance.now() + 2600 }; return loopStart(); }
    if (songT >= song.len + 0.45 * v) finish(); return;
  }
  if (mode === 'demo') {
    songT += dt * v;
    while (demoIdx < song.notes.length && song.notes[demoIdx].t <= songT && !(peek && song.notes[demoIdx].t >= peek.to - 0.02)) {
      const n = song.notes[demoIdx++];
      if (cfg.hand.includes(n.hand)) { tone(n.midi, (peek ? Math.min(n.d, peek.to - n.t) : n.d) / v, 0.16, cfg.touch ? n.p : EVEN); flash(n.midi, C[n.hand]); burstNote(n); }
    }
    if (peek) { if (songT >= peek.to) endPeek(); return; }
    if (loop && songT >= loop.b) return loopStart();
    if (songT >= song.len + 0.3) finish();
    return;
  }
  if (performance.now() - hitAt > 600) trust();
  const s = steps[stepIdx];
  if (loop && (!s || s.t >= loop.b)) { if (songT >= loop.b - 0.02 || !s || performance.now() - prevStep.at > 500) loopStart(); else songT += dt * v; return; }
  if (songT < catchTo) songT = Math.min(catchTo, songT + dt * Math.max(4, v * 6)); // played early: the notes hurry along
  else songT += dt * v;
  if (s) songT = Math.min(songT, s.t); else if (songT >= song.len) finish();
}
function metronome(v) {
  const bars = score().bars, per = sheet.per, next = mode === 'time' && judge.list.find((x) => !x.state); counting = !!next && songT < (loop ? loop.a : bars[barAt(next.n.t)]) - 0.01;
  if (mode === 'practice' || !(cfg.click || counting)) return;
  const from = Math.max(clickTo, songT), to = songT + 0.25 * v; for (const b of beats(bars, per, from, to)) tock(ac.currentTime + (b.t - songT) / v, b.strong); clickTo = Math.max(clickTo, to);
}
function countText() { // the beat to say aloud before the first note
  if (!counting || !playing) return ''; const b = score().bars, i = songT < b[0] ? -1 : barAt(songT), a = i < 0 ? b[0] - (b[1] - b[0]) : b[i], n = sheet.per[Math.max(0, i)], len = i < 0 ? b[1] - b[0] : b[i + 1] - b[i]; return songT < a ? '' : String(Math.min(n, Math.floor(((songT - a) / len) * n + 0.02) + 1));
}
function burstNote(n) {
  pulse = 1; const k = keys.get(n.midi); if (!cfg.burst || !k) return;
  const spot = cfg.view === 'staff' && !previewing() && spots.find((s) => s.n === n);
  if (spot) bits.burst(theme.skin.hit, spot.x + inset.l, spot.y + staffTop, 18, ...ink[n.hand]); else bits.burst(theme.skin.hit, k.x + k.w / 2, lineY, Math.max(14, k.w), ...ink[n.hand]);
}

// ---------- Drawing ----------
const cv = $('stage'), g = cv.getContext('2d'), rr = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
let W = 0, H = 0, keyH = 0, lineY = 0, topH = 0, keys = new Map(), lo = 21, hi = 108, inset = { t: 0, r: 0, b: 0, l: 0 }, spots = [], pvT = 0, pvAt = 0;
let staffTop = 0, headH = 0, inkBox = null; // the sheet makes room for the buttons while they show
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
  const w = (W - inset.l - inset.r) / whites; keyH = Math.min(190, Math.max(low.matches && cfg.view === 'staff' && mode !== 'free' ? 72 : 86, H * (cfg.view === 'staff' && mode !== 'free' ? 0.22 : 0.26))) + inset.b * 0.7; lineY = H - keyH;
  headH = $('top').offsetHeight || 0; topH = low.matches ? inset.t : headH; staffTop = low.matches && !document.body.classList.contains('quiet') ? headH : topH;
  document.documentElement.style.setProperty('--keys', `${keyH}px`);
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
function badge(f, x, y, r) { // finger number in a small disc
  g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = INK; g.textAlign = 'center'; g.font = `800 ${Math.round(r * 1.45)}px ${FONT}`; g.fillText(f, x, y + r * 0.52);
}
const seedOf = (n) => ((n.midi * 7.31 + n.t * 3.17) % 1 + 1) % 1;
function drawFalling(t, wait, atLine, out, labels) {
  const pps = pxps = Math.max(60, (lineY - (previewing() ? 0 : topH)) / 3.2);
  let i = 0, j = song.notes.length; while (i < j) { const m = (i + j) >> 1; if (song.notes[m].t < t - 12) i = m + 1; else j = m; } // skip what is long gone
  for (; i < song.notes.length; i++) {
    const n = song.notes[i], bot = lineY - (n.t - t) * pps; if (bot < -30) break;
    const h = Math.max(16, n.d * pps - 3), k = keys.get(n.midi); if (bot - h > lineY + 4 || !k) continue; const cx = k.x + k.w / 2;
    const own = previewing() || cfg.hand.includes(n.hand), now = atLine && own && Math.abs(n.t - wait.t) < 0.04, hit = now && hits.has(n.midi);
    const x = judge && !previewing() ? judge.of.get(n) : null, past = x ? !!x.state && x.state !== 'missed' : own && (previewing() || mode === 'demo' ? n.t <= t : wait ? n.t < wait.t - 0.04 : n.t <= t);
    const s = cfg.touch ? Math.max(0, Math.min(1, (n.p - 0.36) / 0.42)) : 1, w = (k.w - 3) * (0.68 + 0.32 * s); // strong notes are wide and bright
    out.push({ x: cx - w / 2, y: bot - h, w, h, seed: seedOf(n), left: n.hand === 'L', state: hit || past ? 2 : now ? 1 : 0, shade: (k.black ? 0.82 : 1) * (0.8 + 0.2 * s), alpha: own ? (x?.state === 'missed' ? 0.4 : 1) : 0.28 });
    if (!own || past) continue; const y = Math.min(bot, lineY), r = Math.max(7, Math.min(10, k.w * 0.48)), num = cfg.fingers && n.f, both = num && nameOf(n.midi) && h >= 46;
    if (num) labels.push([n.f, cx, both ? y - 25 - r * 0.6 : y - Math.min(h / 2, r + 5), r, true]); if (!num || both) labels.push([nameOf(n.midi), cx, y - 7, k.w + (k.black ? 6 : -2)]);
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
const pale = (hex) => `rgb(${rgb(hex).map((v) => Math.round(v + (255 - v) * 0.38))})`; // a chord on show is lighter than the note to play now
function drawKeys(now, wait, atLine) {
  const lit = new Map(), nums = new Map();
  if (pin) for (const [m, n] of pin.keys) { lit.set(m, pale(C[n.hand])); nums.set(m, n.f); }
  for (const m of micActive) lit.set(m, '#cdd3dc'); for (const m of down) lit.set(m, '#cdd3dc');
  if (atLine) for (const n of song.notes) { if (n.t > wait.t + 0.04) break; if (Math.abs(n.t - wait.t) < 0.04 && cfg.hand.includes(n.hand)) { lit.set(n.midi, hits.has(n.midi) ? GOOD : C[n.hand]); nums.set(n.midi, n.f); } }
  if (judge && playing) for (const x of judge.list) { if (x.n.t > songT + 0.03) break; if (!x.state && x.n.t > songT - 0.4) { lit.set(x.n.midi, C[x.n.hand]); nums.set(x.n.midi, x.n.f); } }
  for (const [m, f] of flashes) if (f.until > now) lit.set(m, f.color); else flashes.delete(m);
  g.fillStyle = '#0c0e13'; g.fillRect(0, lineY, W, keyH);
  for (const [m, k] of keys) {
    if (k.black) continue;
    const c = lit.get(m), gr = g.createLinearGradient(0, lineY, 0, H); gr.addColorStop(0, c || '#d9d5cb'); gr.addColorStop(0.12, c || '#f3f0e8'); gr.addColorStop(1, c || '#fdfcf8');
    g.fillStyle = gr; rr(k.x + 0.6, lineY, k.w - 1.2, keyH - 2, [0, 0, 5, 5]); g.fill();
    label(nameOf(m) + (m % 12 === 0 && cfg.names !== 'off' ? m / 12 - 1 : ''), k.x + k.w / 2, H - 11 - inset.b * 0.7, k.w, c ? INK : '#6a6b70', 14);
    if (cfg.fingers && nums.get(m)) { const r = keyH - inset.b * 0.7 < 110 ? 7 : Math.min(12, Math.max(8, k.w * 0.4)); badge(nums.get(m), k.x + k.w / 2, H - 23 - r * 1.15 - inset.b * 0.7, r); };
  }
  for (const [m, k] of keys) {
    if (!k.black) continue;
    const c = lit.get(m), h = (keyH - inset.b * 0.7) * 0.62, gr = g.createLinearGradient(k.x, 0, k.x + k.w, 0); gr.addColorStop(0, c || '#0d0e12'); gr.addColorStop(0.5, c || '#34363e'); gr.addColorStop(1, c || '#0d0e12');
    g.fillStyle = '#050608'; rr(k.x - 0.8, lineY, k.w + 1.6, h + 1.5, [0, 0, 4, 4]); g.fill();
    g.fillStyle = gr; rr(k.x, lineY, k.w, h, [0, 0, 4, 4]); g.fill();
    if (!c) { g.fillStyle = 'rgba(255,255,255,.09)'; rr(k.x + k.w * 0.16, lineY, k.w * 0.68, h - 7, [0, 0, 3, 3]); g.fill(); } else { label(nameOf(m), k.x + k.w / 2, lineY + h - 8, Math.max(k.w, 26), INK, 12); if (cfg.fingers && nums.get(m)) badge(nums.get(m), k.x + k.w / 2, lineY + h - 30, Math.min(11, Math.max(8, k.w * 0.45))); }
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
  if (gfx.ok) gfx.render({ bg: theme.bg, skin: theme.skin, notes: out, t: now / 1000, hit: cfg.moving ? pulse : 0, dim: home ? Math.min(1, cfg.dim / 100 + 0.1) : cfg.dim / 100, moving: cfg.moving, mix });
  else { // no 3D drawing on this device: plain colours
    const c = theme.bg.colors.map((x) => mixed(`#${x}`, mix)), gr = g.createLinearGradient(0, 0, 0, ground); gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]); g.globalAlpha = cfg.dim / 100; g.fillStyle = gr; g.fillRect(0, 0, W, ground); g.globalAlpha = 1;
    for (const n of out) { g.globalAlpha = n.alpha; g.fillStyle = n.state === 2 ? WHITE : n.left ? C.L : C.R; rr(n.x, n.y, n.w, n.h, Math.min(7, n.w / 3)); g.fill(); } g.globalAlpha = 1;
  }
  if (home) return;
  if (staff) {
    const goal = low.matches && !document.body.classList.contains('quiet') ? headH : topH + (cfg.chord && W < 700 && mode !== 'free' ? Math.min(90, (lineY - topH) * 0.17) : 0); staffTop += (goal - staffTop) * Math.min(1, dt * 9); if (Math.abs(goal - staffTop) < 0.5) staffTop = goal;
    score(); g.save(); g.beginPath(); g.rect(0, 0, W, lineY); g.clip(); g.translate(inset.l, staffTop);
    const dock = dockW();
    if (dock) { g.save(); g.beginPath(); g.rect(-inset.l, -staffTop, W - dock, H); g.clip(); }
    ({ spots, ink: inkBox, pps: pxps, px: linePx } = drawStaff(g, sheet, { W: W - inset.l - dock, band: spot && [spot.t0, spot.t1], H: lineY - staffTop, bleed: inset.l, rows: (cfg.names !== 'off') + cfg.fingers, songT, paper: cfg.paper, own, flow: cfg.touch ? flow : null, glowR: C.R, state: (n) => (!cfg.hand.includes(n.hand) ? 'off' : judge?.of.has(n) ? ((s) => (s === 'missed' ? 'miss' : s === 'unsure' ? 'past' : s ? 'hit' : Math.abs(n.t - songT) < 0.12 ? 'next' : ''))(judge.of.get(n).state) : wait ? (n.t < wait.t - 0.04 ? 'past' : Math.abs(n.t - wait.t) < 0.04 ? (hits.has(n.midi) ? 'hit' : 'next') : '') : mode === 'demo' ? (n.t + n.d <= songT ? 'past' : n.t <= songT ? 'next' : '') : 'past'),
      finger: (heads) => (cfg.fingers ? heads.filter((h) => !h.tiedFrom && h.n.f).map((h) => h.n.f).join(' ') : ''), name: (heads) => (cfg.names === 'off' ? '' : heads.map((h) => nameOf(h.n.midi)).join(' ')) }));
    if (dock) g.restore();
    g.restore();
  } else {
    g.save(); g.beginPath(); g.rect(0, 0, W, lineY); g.clip();
    if (spot && !pv && mode !== 'free') { const a = lineY - (spot.t1 - songT) * pxps, b = lineY - (spot.t0 - songT) * pxps; g.globalAlpha = 0.16; g.fillStyle = C.R; g.fillRect(0, a, W, b - a); g.globalAlpha = 1; }
    for (const [m, k] of keys) if (m % 12 === 0) { g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(Math.round(k.x), 0, 1, lineY); }
    for (const [text, x, y, w, num] of labels) if (num) badge(text, x, y, w); else label(text, x, y, w, '#fff', 16, SHADE);
    g.restore();
  }
  for (const t of tags) { const k = keys.get(t.m), left = (t.until - now) / 700; if (left <= 0 || !k) continue; g.globalAlpha = Math.min(1, left * 2.5); const x = Math.max(34, Math.min(W - 34, k.x + k.w / 2)); label(t.text, x, lineY - 14 - (1 - left) * 18, 70, t.color, 16, SHADE); g.globalAlpha = 1; }
  drawKeys(now, wait, atLine); bits.draw(g, dt);
}

let last = performance.now(), heardText = '';
function frame(now) {
  requestAnimationFrame(frame); // first, so one bad picture cannot freeze the app
  const real = Math.max(0, (now - last) / 1000), dt = Math.min(0.1, real); last = now;
  tick(dt, Math.min(1, real)); // in time, a slow picture must not slow the song down
  draw(performance.now(), dt);
  if (screen !== 'home') {
    if ($('hear').hidden === canHear()) { $('hear').hidden = !$('hear').hidden; showHear(); }
    $('meter').style.transform = `scaleX(${Math.min(1, Math.sqrt(level) * 2.2)})`;
    document.body.classList.toggle('staff', cfg.view === 'staff' && mode !== 'free');
    document.body.classList.toggle('quiet', low.matches && playing && now - touched > 2500);
    if (mode === 'free') {
      $('heard').className = '';
      const cur = [...new Set([...micActive, ...down])].sort((a, b) => a - b).map((m) => nameOf(m, true) + (Math.floor(m / 12) - 1)).join('  ');
      if (cur && cur !== heardText) $('heard').textContent = heardText = cur;
    } else { const f = Math.max(0, Math.min(1, songT / song.len)); $('fill').style.width = `${f * 100}%`; $('bar').setAttribute('aria-valuenow', Math.round(f * 100)); showTip(); showChord(); const c = countText(); if (c !== heardText) $('heard').textContent = heardText = c; $('heard').className = 'count'; }
  }
}

// ---------- Moving between the shelf and the player ----------
function enter() { screen = 'player'; document.body.className = ''; if (!history.state?.piano) history.pushState({ piano: 1 }, ''); layout(); }
function showHome() {
  reading?.abort(); keepTime(true); screen = 'home'; setPlaying(false); hideCard(); mode = cfg.mode; $('heard').textContent = heardText = ''; micActive = []; rising = [];
  document.body.className = 'home'; shelf(); layout();
}
const goHome = () => { if (history.state?.piano) history.back(); else showHome(); };
addEventListener('popstate', () => { if (screen !== 'home') { showHome(); $('editor').close(); } });
$('goHome').onclick = goHome;
function openSong(s, how = {}) {
  loadSong(s); setMode(how.mode || cfg.mode); if (how.speed) { cfg.speed = how.speed; showSpeed(); save(); } seek(-lead()); enter(); if (how.bar !== undefined) { audio(); practiseBar(how.bar); } else showIntro();
}

function setMode(m) {
  endPeek();
  mode = m; if (m !== 'free') { cfg.mode = m; save(); press('mode', m); }
  all('.songonly').forEach((e) => (e.hidden = m === 'free')); $('back').hidden = $('skip').hidden = m !== 'practice'; $('fix').hidden = m === 'free' || !song?.mine;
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
function pack(s) { const r = (v) => Math.round(v * 1000) / 1000; return { id: s.id, title: s.title, by: s.by, from: s.from, key: s.key, spq: s.spq, bar: s.bar, bars: s.bars?.map(r), signs: s.signs, boxes: s.boxes, check: s.check?.length ? s.check : undefined, end: s.end, edited: s.edited, n: s.notes.map((n) => [n.midi, r(n.t), r(n.d), n.hand === 'L' ? 1 : 0, r(n.q ?? 0), r(n.l ?? 0), ...(n.m || n.fp || n.v || n.at ? [n.m || ''] : []), ...(n.fp || n.v || n.at ? [n.fp || 0] : []), ...(n.v || n.at ? [n.v || 0] : []), ...(n.at ? [n.at] : [])]) }; }
const unpack = (s) => ({ ...s, n: undefined, mine: true, notes: s.n.map(([midi, t, d, h, q, l, m, fp, v, at]) => ({ midi, t, d, hand: h ? 'L' : 'R', ...(l ? { q, l } : {}), ...(m ? { m } : {}), ...(fp ? { fp } : {}), ...(v ? { v } : {}), ...(at ? { at } : {}) })) });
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
  const n = diary.stars(s.id); if (n) b.append(stars(n));
  b.onclick = () => openSong(s); el.append(b);
  if (s.mine) { const x = document.createElement('button'); x.className = 'icon'; x.setAttribute('aria-label', `Delete ${s.title}`); x.innerHTML = '<svg><use href="#i-bin"/></svg>'; x.onclick = () => { if (confirm(`Delete "${s.title}" from this device?`)) { mine = mine.filter((v) => v !== s); delete cfg.best[s.id]; diary.forget(s.id); dropSheet(s.id); save(); keep(); shelf(); } }; el.append(x); }
  return el;
}
function stars(n) { const d = document.createElement('span'); d.className = 'stars'; d.setAttribute('role', 'img'); d.setAttribute('aria-label', `${n} of 3 stars`); for (let i = 0; i < 3; i++) { const s = document.createElement('i'); s.textContent = '★'; if (i >= n) s.className = 'no'; d.append(s); } return d; }
const find = (id) => SONGS.find((s) => s.id === id) || LESSONS.find((s) => s.id === id) || mine.find((s) => s.id === id), known = () => new Set([...SONGS, ...LESSONS, ...mine].map((s) => s.id));
const make = (tag, text, cls) => { const x = document.createElement(tag); if (text) x.textContent = text; if (cls) x.className = cls; return x; };
function weekBars(big) { // minutes on each of the last seven days
  const w = diary.week(), goal = diary.log.goal, most = Math.max(goal, ...w.map((d) => d.min)), box = make('span', '', big ? 'bars big' : 'bars'); box.setAttribute('role', 'img'); box.setAttribute('aria-label', w.map((d) => `${d.d.toLocaleDateString('en', { weekday: 'long' })} ${Math.round(d.min)} minutes`).join(', '));
  w.forEach((d, i) => { const c = make('span', '', i === 6 ? 'now' : ''), t = make('span', '', 'track'), f = make('i'); f.style.height = d.min ? `${Math.max(9, (100 * d.min) / most)}%` : '0'; if (d.min >= goal) f.className = 'full'; t.append(f); if (big) c.append(make('b', d.min ? String(Math.round(d.min)) : '')); c.append(t, make('small', d.d.toLocaleDateString('en', { weekday: big ? 'short' : 'narrow' }))); box.append(c); });
  return box;
}
function showToday() {
  const min = Math.floor(diary.minutes()), run = diary.streak(), txt = make('span', '', 'txt'); txt.append(make('b', `${min} of ${diary.log.goal} minutes today`), make('small', run > 1 ? `${run} days in a row` : min >= diary.log.goal ? 'Goal reached' : run ? 'Come back tomorrow to start a streak' : 'Play a little every day')); $('diaryOpen').replaceChildren(weekBars(), txt);
  $('plan').replaceChildren(...diary.today(known()).map((t) => { const s = find(t.id), b = make('button', '', 'task'), it = diary.log.items[t.id]; b.append(make('small', t.why), make('b', s.title)); b.onclick = () => openSong(s, t.bar !== undefined ? { bar: t.bar } : t.why === 'Now in time' ? { mode: 'time' } : t.why === 'Now at full speed' ? { mode: 'time', speed: Math.min(100, Math.max(80, (it.speed || 70) + 10)) } : { mode: 'practice' }); return b; }));
}
function showPath() {
  const next = PATH.flatMap((p) => p[1]).find((id) => !diary.stars(id));
  $('path').replaceChildren(...PATH.map(([name, list], i) => { const sec = make('section', '', 'stage'), h = make('h3', name), done = list.filter((id) => diary.stars(id)).length, box = make('div', '', 'songs'); h.prepend(make('i', String(i + 1), done === list.length ? 'done' : '')); h.append(make('small', `${done} of ${list.length}`)); box.append(...list.map((id) => { const r = row(find(id)); if (id === next) { r.classList.add('next'); r.querySelector('.txt').append(make('span', 'Next', 'tagnext')); } return r; })); sec.append(h, box); return sec; }));
}
function showShelf() { press('shelf', cfg.shelf); for (const id of ['path', 'songs', 'lessons']) $(`${id}Tab`).hidden = cfg.shelf !== id; }
function openDiary() {
  const log = diary.log, w = diary.week(), sum = Math.round(w.reduce((a, d) => a + d.min, 0)), ids = known(), total = Object.values(log.days).reduce((a, b) => a + b, 0) / 60, got = [...ids].reduce((a, id) => a + diary.stars(id), 0), run = diary.streak(); $('weekBig').replaceChildren(weekBars(true));
  $('diaryFacts').replaceChildren(...[['This week', `${sum} ${sum === 1 ? 'minute' : 'minutes'}`], ['In a row', `${run} ${run === 1 ? 'day' : 'days'}`], ['All time', total >= 90 ? `${(total / 60).toFixed(1)} hours` : `${Math.round(total)} ${Math.round(total) === 1 ? 'minute' : 'minutes'}`], ['Stars', String(got)]].flatMap(([a, b]) => [make('dt', a), make('dd', b)])); $('goal').value = log.goal;
  const weak = diary.weak(ids).slice(0, 6); $('weakNote').textContent = weak.length ? 'You slipped here more than once or not long ago. Tap one to loop it.' : 'Nothing yet. Bars where you slip will show up here.';
  $('weak').replaceChildren(...weak.map((x) => { const b = make('button'); b.append(make('b', `Bar ${x.bar + 1}`), ' ', find(x.id).title); b.onclick = () => { $('diary').close(); openSong(find(x.id), { bar: x.bar }); }; return b; }));
  if (!$('diary').open) $('diary').showModal();
}
$('diaryOpen').onclick = openDiary; $('goal').onchange = (e) => { diary.log.goal = +e.target.value; diary.save(); openDiary(); showToday(); };
$('shelf').onclick = (e) => { const v = e.target.dataset.v; if (!v) return; cfg.shelf = v; save(); showShelf(); };
function shelf() {
  showToday(); showPath(); showShelf();
  const xmas = theme.today.name === 'Merry Christmas', list = [...SONGS]; if (xmas) { const f = (s) => /Bells|Silent|Christmas/.test(s.title); list.sort((a, b) => f(b) - f(a)); }
  $('songs').replaceChildren(...list.map(row)); $('mine').replaceChildren(...mine.map(row)); $('mineHead').hidden = !mine.length; $('lessons').replaceChildren(...LESSONS.map(row));
}
$('free').onclick = () => { if (!song) loadSong(SONGS[0]); setMode('free'); enter(); showIntro(); };

// ---------- What the song teaches ----------
const lookUp = () => (notesOf ??= study(song, ABOUT[song.id]?.[3]));
function showTip() {
  if (said && performance.now() > said.until) said = null; const now = cfg.hints && $('card').hidden && !song.lesson && playing && !counting ? lookUp().at(songT, cfg.hand) : null, text = said ? said.text : now ? `${now.f.name}${now.s.hand === 'L' ? ', left hand' : ''}` : '';
  if (text !== tip) { tip = text; $('hint').hidden = !text; $('hint').textContent = text; }
}
function openNotes() {
  setPlaying(false); const r = lookUp(), about = ABOUT[song.id], el = (tag, text, cls) => { const x = document.createElement(tag); x.textContent = text; if (cls) x.className = cls; return x; };
  $('aboutTitle').textContent = song.title; $('aboutText').textContent = song.lesson ? `${song.what} ${song.how}` : about ? `${about[1]} ${about[2]}` : 'The app studied the notes of this song to find what to practise.';
  const facts = [['Style', about?.[0] || (r.waltz ? 'Waltz feel' : '')], ['Key', `${r.key}, ${r.signs}`], ['Time', r.time], ['Chords', [...new Set(chordList().filter((c) => !c.empty).map((c) => write(c.names[0], langOf()) + c.sign))].slice(0, 10).join('  ')], ['Length', `${r.bars} bars`], ['Busiest bar', song.lesson ? '' : `${r.hard + 1}`]];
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
  $('ownActs').hidden = !song.mine; if (song.mine) { outFile = null; $('aboutSend').disabled = true; const turn = ++outTurn; backupFile([song]).then((r) => { if (turn === outTurn) { outFile = r.file; $('aboutSend').disabled = false; } }); }
  $('about').showModal(); $('about').querySelector('.body').scrollTop = 0;
}
$('notes').onclick = openNotes; $('hint').onclick = openNotes;

// ---------- The chord under the music ----------
const chordList = () => (chords ??= findChords(song.notes, score().bars, sheet.per, sheet.key)), langOf = () => (cfg.names === 'vi' ? 'vi' : 'en');
const chordAt = (t) => { const l = chordList(); return l.find((c) => t < c.t1 - 0.01) || l.at(-1); };
const dockW = () => (!low.matches || cfg.view !== 'staff' ? 0 : cfg.chord ? 148 + inset.r : canHear() ? 62 + inset.r : 0); // on a phone held sideways the sheet makes room
function showChord() {
  const on = cfg.chord && screen === 'player' && mode !== 'free' && $('card').hidden; if (spot && Math.abs(songT - spot.at) > 0.06) spot = null; // the song moved on: follow it
  const c = on ? spot?.c || chordAt(Math.max(0, mode === 'practice' && steps[stepIdx] && playing ? Math.max(songT, steps[stepIdx].t - 0.02) : songT)) : null, id = c ? `${c.t0}${cfg.names}${low.matches}${C.R}` : ''; boxed = c; if (pin && pin.c !== c) pin = null; if (id === chordShown) return; chordShown = id; $('chord').hidden = !c; document.body.classList.toggle('chording', !!c); if (!c) return;
  const lang = langOf(); $('chordTop').textContent = c.empty ? `Bar ${c.bar + 1}` : `Bar ${c.bar + 1}, ${c.sure ? 'chord' : 'fits with'}`; $('chordName').textContent = c.empty ? 'Rest' : symbol(c, lang); $('chordNotes').textContent = c.empty ? '' : c.names.map((n) => write(n, lang)).join('  '); $('chordPlay').title = c.empty ? '' : chordWords(c, lang); chordKeys(c);
}
function chordKeys(c) { // a small keyboard with the chord on it, right-hand fingers
  const k = $('chordKeys'), x = k.getContext('2d'), w = 132, h = 44, from = c.midis[0] % 12 < 5 ? 48 : 53, whites = []; k.hidden = c.empty; k.width = w * 2; k.height = h * 2; x.setTransform(2, 0, 0, 2, 0, 0); for (let m = from; whites.length < 11; m++) if (!isBlack(m)) whites.push(m);
  const kw = w / 11, f = hold(c, 'R'), lit = new Map(c.midis.map((m, i) => [m, f[i]])), num = (m, cx, y) => { x.fillStyle = light(rgb(C.R)) > 0.45 ? '#15120c' : '#fff'; x.font = `800 10px ${FONT}`; x.textAlign = 'center'; x.fillText(lit.get(m), cx, y); };
  whites.forEach((m, i) => { x.fillStyle = lit.has(m) ? C.R : '#f3f0e8'; x.fillRect(i * kw + 0.5, 0, kw - 1, h); if (lit.has(m)) num(m, i * kw + kw / 2, h - 5); });
  whites.forEach((m, i) => { if (!isBlack(m + 1) || i === 10) return; const X = (i + 1) * kw - 4.500; x.fillStyle = '#0d0e12'; x.fillRect(X, 0, 9, 27); if (lit.has(m + 1)) { x.fillStyle = C.R; x.fillRect(X + 1, 0, 7, 26); num(m + 1, X + 4.500, 22); } });
}
function tapMusic(x, y) { // which part of the music was touched
  const t = cfg.view === 'staff' ? songT + (x - inset.l - linePx) / pxps : songT + (lineY - y) / pxps; if (!pxps || t < -0.4 || t > song.len + 0.5) return;
  const c = chordAt(Math.max(0, t + (cfg.view === 'staff' ? 0.06 : 0))); spot = { c, t0: c.t0, t1: c.t1, at: songT }; if (pin) pin = c.empty ? null : { c, keys: chordKeysUsed(c) }; chordShown = ''; if (!cfg.chord) { cfg.chord = true; save(); }
}
$('chordClose').onclick = () => { cfg.chord = false; spot = pin = null; save(); };
// The keys this part of the song uses for the chord, with hand and finger. Passing notes are left out.
function chordKeysUsed(c) {
  const all = song.notes.filter((n) => n.t < c.t1 - 0.02 && n.t + n.d > c.t0 + 0.05 && c.pcs.includes(n.midi % 12)), own = all.filter((n) => cfg.hand.includes(n.hand)), used = new Map();
  for (const n of own.length ? own : all) if (keys.has(n.midi) && !used.has(n.midi)) used.set(n.midi, n);
  if (!used.size) c.midis.forEach((m, i) => used.set(m + 12, { hand: 'R', f: hold(c, 'R')[i] }));
  return used;
}
$('chordPlay').onclick = () => { const c = boxed; if (!c || c.empty) return; muteMicUntil = performance.now() + 1700;
  pin = { c, keys: chordKeysUsed(c) }; spot = { c, t0: c.t0, t1: c.t1, at: songT };
  const list = [...pin.keys.keys()].sort((a, b) => a - b); list.forEach((m, i) => { tone(m, 1.1, 0.13, !cfg.touch ? EVEN : i === list.length - 1 ? 0.68 : i ? 0.54 : 0.6); }); };

// ---------- Adding songs ----------
let reading = null;
$('import').onclick = () => showTray();
// Pages wait in a tray, so a long piece can be put together from many photos
let tray = [];
const drop = (p) => p.url && URL.revokeObjectURL(p.url), emptyTray = () => { tray.forEach(drop); tray = []; };
function addPages(files) { for (const file of inOrder(files).filter(isPage)) tray.push({ file, turn: 0, url: isPhoto(file) ? URL.createObjectURL(file) : '' }); showTray(); }
function showTray() {
  const none = !tray.length; $('pages').classList.toggle('none', none); $('pagesTitle').textContent = none ? 'Add sheet music' : 'Your pages'; $('readPages').hidden = none;
  $('pagesNote').textContent = none ? 'A long piece can have as many pages as you like.' : tray.length > 1 ? 'Put them in the order you play them.' : 'Is the piece longer? Add the other pages too, then read them as one song.'; $('readPages').textContent = tray.length > 1 ? `Read ${tray.length} pages` : 'Read this page';
  $('tray').replaceChildren(...tray.map((p, i) => {
    const li = make('li'), box = make('div', '', 'sheet'), acts = make('div', '', 'tools2'), b = (icon, name, go, off) => { const x = make('button', '', 'icon'); x.innerHTML = `<svg><use href="#${icon}"/></svg>`; x.setAttribute('aria-label', `${name} page ${i + 1}`); x.disabled = !!off; x.onclick = () => { go(); showTray(); }; return x; };
    if (p.url) { const im = make('img'); im.src = p.url; im.alt = `Page ${i + 1}`; im.style.transform = `rotate(${p.turn * 90}deg)${p.turn % 2 ? ' scale(.74)' : ''}`; im.onerror = () => { im.remove(); box.prepend(make('span', 'No preview')); }; box.append(im); } else box.append(make('span', p.file.name));
    box.append(make('i', String(i + 1))); const swap = (j) => () => { [tray[i], tray[j]] = [tray[j], tray[i]]; };
    acts.append(b('i-back', 'Move earlier:', swap(i - 1), !i), ...(p.url ? [b('i-turn', 'Turn', () => { p.turn = (p.turn + 1) % 4; })] : []), b('i-bin', 'Remove', () => { drop(p); tray.splice(i, 1); }), b('i-back', 'Move later:', swap(i + 1), i === tray.length - 1)); acts.lastChild.classList.add('flip'); li.append(box, acts); return li;
  })); if (!$('pages').open) $('pages').showModal();
}
$('morePages').onclick = () => $('moreFiles').click(); $('otherFile').onclick = () => $('file').click(); $('camera').onclick = () => $('shot').click(); $('camera').hidden = !matchMedia('(pointer:coarse)').matches;
for (const id of ['moreFiles', 'shot']) $(id).onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; const n = tray.length; addPages(f); if (n) $('tray').lastElementChild?.scrollIntoView({ block: 'nearest' }); };
$('readPages').onclick = () => { const p = [...tray]; $('pages').close(); addFiles(p.map((x) => x.file), p); };
async function addFiles(files, pages) {
  if (!files.length || reading) return; if (files.length === 1 && !isPage(files[0]) && looksRight(await files[0].slice(0, 60).text().catch(() => ''))) { $('pages').close(); showBackup(); return takeBackup(files[0]); }
  if (!pages && files.every(isPage) && (files.length > 1 || isPhoto(files[0]) || ($('pages').open && tray.length))) { if (!$('pages').open) emptyTray(); return addPages(files); }
  $('pages').close();
  if (!song) loadSong(SONGS[0]);
  const stop = reading = new AbortController(), pic = files.length > 1 || /\.(png|jpe?g|webp|heic|heif|gif|bmp|avif|pdf)$/i.test(files[0].name) || /^image/.test(files[0].type);
  setPlaying(false); $('songTitle').textContent = 'New song'; $('songBy').textContent = '';
  card('Reading your music', 'Opening the file', '', null, { alt: 'Cancel', onalt: goHome, work: true }); $('work').firstElementChild.style.width = '4%';
  try {
    const s = await (pages ? (go, stop) => openPages(pages, go, stop) : (go, stop) => openFiles(files, go, stop))((text, part) => { if (stop.signal.aborted) return; $('cardText').textContent = text; $('work').firstElementChild.style.width = `${Math.round(part * 100)}%`; }, stop.signal);
    if (stop.signal.aborted) return;
    s.id = `m${Date.now().toString(36)}`; s.mine = true; emptyTray(); const { empty = [], read = 1, pics } = s; delete s.pics; mine.unshift(s); const kept = keep(); holdOn(); if (kept && pics?.some(Boolean)) putSheet(s.id, pics); loadSong(s); setMode('practice'); enter();
    const bars = s.measures || s.bars?.length, doubt = s.check?.length || 0, odd = doubt ? ` ${doubt} ${doubt === 1 ? 'bar' : 'bars'} may be wrong, so check ${doubt === 1 ? 'it' : 'them'} first.` : '';
    card(pic ? 'Your sheet is ready' : 'Your song is ready', `${s.notes.length} notes${bars ? ` in ${bars} bars` : ''}${read > 1 ? ` from ${read} pages` : ''}.${empty.length ? ` No music was found on page ${empty.join(', ')}, so check that photo.` : ''}${odd}${pic ? ' Reading a picture is not perfect. Listen once, and tap the pencil to fix a wrong note.' : ''}${kept ? '' : ' There is no space left on this device, so the song will be gone when you close the app.'}`, doubt ? 'Check the notes' : pic ? 'Listen first' : 'Start',
      () => { nameIt(s); if (doubt) return fixNotes(s.check[0]); if (pic) setMode('demo'); begin(); }, { alt: pic ? 'Practice' : '', onalt: () => { nameIt(s); showIntro(); }, name: s.title });
  } catch (e) {
    if (stop.signal.aborted) return;
    card('This file did not work', e.message || 'The file could not be read.', pages ? 'Back to the pages' : 'Choose another', () => { goHome(); setTimeout(showTray, 60); }, { alt: 'Back to songs', onalt: goHome });
  } finally { if (reading === stop) reading = null; }
}
function nameIt(s) { const v = $('name').value.trim(); if (v && v !== s.title) { s.title = v.slice(0, 80); $('songTitle').textContent = s.title; keep(); } }
$('file').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; addFiles(f); };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); addFiles([...e.dataTransfer.files]); });

// ---------- Fixing notes ----------
let saving = 0; const keepSoon = () => { clearTimeout(saving); saving = setTimeout(() => { saving = 0; if (!keep()) alert('There is no space left on this device, so the last changes are not saved.'); }, 300); };
addEventListener('pagehide', () => { if (saving) { clearTimeout(saving); saving = 0; keep(); } });
const editor = createEditor({ play: (m, s) => { muteMicUntil = performance.now() + 1300; tone(m, s, 0.2); }, quiet: () => { if (ac) hush(); }, name: (m) => nameOf(m), names: () => cfg.names !== 'off', paper: () => cfg.paper, pages: getSheet, changed: keepSoon,
  closed: (s, bar, changed) => { if (changed) { loop = null; loadSong(s); } if (screen === 'home') return changed && shelf(); layout(); seek(bar ? score().bars[bar] : -lead()); showIntro(); } });
function fixNotes(bar) { if (!song?.mine) return; setPlaying(false); hideCard(); editor.open(song, bar ?? (songT < 0 ? 0 : barAt(mode === 'practice' && steps[stepIdx] ? steps[stepIdx].t : songT))); }
$('fix').onclick = () => fixNotes(); $('aboutFix').onclick = () => { $('about').close(); fixNotes(); };

// ---------- Keeping songs safe and sending them ----------
let outFile = null, inFile = null, outTurn = 0;
const canSend = (f) => { try { return !!navigator.canShare?.({ files: [f] }); } catch { return false; } }, plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
async function backupFile(list, all) { // made before the button is tapped: phones only allow sending right after a tap
  const songs = await Promise.all(list.map(async (s) => ({ ...pack(s), pages: (await getSheet(s.id)) || undefined }))), json = writeBackup({ songs, ...(all && { diary: diary.log, settings: settingsOut(cfg) }) });
  return { file: new File([json], fileName(all ? null : list), { type: 'text/plain' }), pages: songs.reduce((n, s) => n + (s.pages?.filter(Boolean).length || 0), 0) };
}
function download(file) { const a = make('a'), url = URL.createObjectURL(file); a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
async function send(file) { if (!canSend(file)) return download(file); try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') download(file); } }
const backSay = (text) => { $('backSay').hidden = !text; $('backSay').textContent = text; };
async function showBackup(text = '') {
  all('dialog[open]').forEach((d) => d.close()); backSay(text); $('backAsk').hidden = true; $('backMain').hidden = false; outFile = null; $('backSend').disabled = $('backSave').disabled = true; $('backWhat').textContent = 'Getting your songs ready'; $('backup').showModal();
  const turn = ++outTurn, { file, pages } = await backupFile(mine, true); if (turn !== outTurn) return; outFile = file; const share = canSend(file);
  $('backWhat').textContent = `${mine.length ? `${plural(mine.length, 'song')}${pages ? `, ${plural(pages, 'sheet page')}` : ''}` : 'No songs of your own yet'}, your stars and your practice diary. The file is ${file.size > 1e6 ? `${(file.size / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1000))} KB`}.`;
  $('backSend').hidden = !share; $('backSave').hidden = share && !!navigator.standalone; $('backSave').classList.toggle('primary', !share); $('backSend').disabled = $('backSave').disabled = false;
}
$('toBackup').onclick = () => showBackup(); $('backSend').onclick = () => outFile && send(outFile); $('backSave').onclick = () => { if (outFile) { download(outFile); backSay('Saved with your downloads.'); } };
$('backOpen').onclick = () => $('backFile').click(); $('backFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) takeBackup(f); };
async function takeBackup(file) {
  try { inFile = readBackup(await file.text()); } catch (e) { return backSay(e.message); }
  if (!inFile.diary && !inFile.settings) return bringBack(false);
  $('askText').textContent = `This backup${inFile.date ? ` from ${inFile.date.toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''} has ${plural(inFile.songs.length, 'song')}, a practice diary and settings. If it is yours, take everything. If someone sent it to you, take only the songs.`; backSay(''); $('backAsk').hidden = false; $('backMain').hidden = true;
}
$('askSongs').onclick = () => bringBack(false); $('askAll').onclick = () => bringBack(true);
async function bringBack(all) {
  const d = inFile; inFile = null; if (!d) return; const own = new Set([...SONGS, ...LESSONS].map((s) => s.id)), { fresh, newer, same } = compare(mine, d.songs.filter((s) => !own.has(s.id))), was = mine, add = (s) => { const { pages, ...o } = s; return unpack(o); }; mine = [...fresh.map(add), ...mine.map((m) => { const s = newer.find((x) => x.id === m.id); return s ? add(s) : m; })];
  if (!keep()) { mine = was; keep(); $('backAsk').hidden = true; $('backMain').hidden = false; return backSay('There is not enough space on this device for these songs. Nothing was changed.'); }
  let lost = 0; for (const s of [...fresh, ...newer]) if (s.pages && !(await putSheet(s.id, s.pages))) lost++; holdOn();
  const words = [fresh.length && `${plural(fresh.length, 'song')} added.`, newer.length && `${plural(newer.length, 'song')} updated.`, same.length && `${plural(same.length, 'song was', 'songs were')} already here.`, d.lost && `${plural(d.lost, 'song')} could not be read.`, lost && 'There was no space for some sheet pictures.', all && 'Your diary and settings are back.'].filter(Boolean).join(' ') || 'Nothing new in this file.';
  if (all) { if (d.diary) { Object.assign(diary.log, mergeDiary(diary.log, d.diary)); diary.save(); } if (d.settings) { settingsIn(cfg, d.settings); save(); } sessionStorage.setItem('piano-said', words); return location.reload(); }
  if (song?.mine) loadSong(find(song.id) || SONGS[0]); shelf(); showBackup(words);
}
$('aboutSend').onclick = () => outFile && send(outFile);

// ---------- Controls ----------
$('mode').onclick = (e) => { const v = e.target.dataset.v; if (!v) return; setMode(v); seek(songT < song.len && songT > 0.01 ? songT : -lead()); showIntro(); };
$('hand').onclick = (e) => { const v = e.target.dataset.v; if (!v) return; cfg.hand = v; save(); press('hand', v); buildSteps(); seek(songT); layout(); };
const showSpeed = () => { $('speed').value = cfg.speed; $('speedOut').textContent = `${cfg.speed}%`; };
$('speed').oninput = (e) => { cfg.speed = +e.target.value; showSpeed(); save(); };
$('play').onclick = () => setPlaying(!playing);
$('cardGo').onclick = () => onGo?.(); $('cardAlt').onclick = () => onAlt?.();
$('tune').onclick = () => { if (!$('card').hidden && !$('options').hidden && songT > 0.01) return hideCard(); setPlaying(false); if (ended) seek(-lead()); showIntro(); };
$('restart').onclick = () => { seek(top0()); if (!playing && !$('card').hidden) showIntro(); };
const skip = () => { if (mode === 'practice' && steps[stepIdx]) { const m = steps[stepIdx].notes; whole = false; slips.add(barAt(steps[stepIdx].t)); advance(); prevStep.missing = m; } };
const back = () => { if (mode === 'practice' && stepIdx > 0) { const i = stepIdx - 1; seek(steps[i].t); stepIdx = i; whole = false; } };
$('skip').onclick = skip; $('back').onclick = back;
$('loop').onclick = () => {
  const t = mode === 'practice' && steps[stepIdx] ? steps[stepIdx].t : Math.max(0, songT);
  if (!loop) loop = { a: t, b: Infinity }; else if (loop.b === Infinity && t > loop.a + 0.05) loop.b = t + 0.05; else loop = null;
  showLoop(); if (judge) judge = newJudge(songT);
};
const seekTo = (e) => { const r = $('bar').getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * song.len); };
$('bar').onpointerdown = (e) => { $('bar').setPointerCapture(e.pointerId); seekTo(e); };
$('bar').onpointermove = (e) => { if (e.buttons) seekTo(e); };
addEventListener('pointerdown', (e) => { if (!e.target.closest?.('#hear')) touched = performance.now(); }, true);

const keyAt = (e) => {
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (y < lineY) return null; let hit = null;
  for (const [m, k] of keys) if (x >= k.x && x < k.x + k.w && (!k.black || y < lineY + (keyH - inset.b * 0.7) * 0.62)) if (hit === null || k.black) hit = m;
  return hit;
};
const mouse = new Map();
cv.onpointerdown = (e) => {
  const m = keyAt(e); if (m === null) { if (screen === 'player' && mode !== 'free') tapAt = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() }; return; }
  try { cv.setPointerCapture(e.pointerId); } catch { /* already lifted */ } mouse.set(e.pointerId, m); down.add(m);
  muteMicUntil = performance.now() + 1300; tone(m); noteOn(m, 'mouse');
};
cv.onpointerup = cv.onpointercancel = (e) => { if (tapAt?.id === e.pointerId) { if (e.type === 'pointerup' && Math.hypot(e.clientX - tapAt.x, e.clientY - tapAt.y) < 12 && performance.now() - tapAt.t < 600) tapMusic(tapAt.x, tapAt.y); tapAt = null; } const m = mouse.get(e.pointerId); mouse.delete(e.pointerId); if (![...mouse.values()].includes(m)) down.delete(m); };

addEventListener('keydown', (e) => {
  if (screen === 'home' || document.querySelector('dialog[open]') || mode === 'free' || e.ctrlKey || e.altKey || e.metaKey) return;
  const el = e.target; touched = performance.now(); if (el.matches?.('input,select')) return;
  if (e.code === 'Space' && el.tagName !== 'BUTTON') { e.preventDefault(); if (!reading) setPlaying(!playing); }
  if (el.id === 'bar' && e.code.startsWith('Arrow')) { e.preventDefault(); return seek(songT + (e.code === 'ArrowRight' || e.code === 'ArrowUp' ? 2 : -2)); }
  if (e.code === 'KeyH' && !e.repeat) hearBar(); if (e.code === 'ArrowRight') skip(); if (e.code === 'ArrowLeft') back();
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
const painted = () => Object.keys(PLAIN).some((k) => cfg.paint[k] !== PLAIN[k]);
function showThemes() {
  applyTheme(); $('auto').checked = cfg.auto; press('kind', kind); all('.bgonly').forEach((e) => (e.hidden = kind !== 'bg')); all('.skinonly').forEach((e) => (e.hidden = kind !== 'skin')); all('.pics').forEach((e) => (e.hidden = kind === 'color'));
  $('paint').hidden = kind !== 'color'; $('ownNote').hidden = kind === 'color' || !painted(); $('plain').disabled = !painted(); $('hue').value = cfg.paint.hue; $('sat').value = cfg.paint.sat;
  for (const box of all('.swatches')) {
    const k = box.dataset.k, v = cfg.paint[k], listed = SWATCHES.some((s) => s[1] === v);
    for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.c === v);
    const mine = box.querySelector('label'), base = k === 'ui' ? C.R : `#${theme.plain[k][0]}`; mine.classList.toggle('on', !!v && !listed); mine.style.setProperty('--c', v && !listed ? v : 'transparent'); mine.firstElementChild.value = v || base; box.firstElementChild.style.setProperty('--c', base);
  }
 for (const b of $('grid').children) b.setAttribute('aria-pressed', b.dataset.id === chosen());
}
function paintWith(pick) { Object.assign(cfg.paint, pick); save(); showThemes(); shelf(); }
for (const box of all('.swatches')) { // the colour of the note style first, then ready colours, then any colour
  const k = box.dataset.k, any = document.createElement('label'), pickAny = document.createElement('input');
  const one = (name, c) => { const b = document.createElement('button'); b.dataset.c = c; b.title = name; b.setAttribute('aria-label', name); if (c) b.style.setProperty('--c', c); b.onclick = () => paintWith({ [k]: c }); return b; };
  pickAny.type = 'color'; pickAny.setAttribute('aria-label', 'Any color'); pickAny.oninput = () => paintWith({ [k]: pickAny.value }); any.className = 'any'; any.title = 'Any color'; any.append(pickAny);
  const first = one('Original', ''); first.className = 'orig'; box.append(first, ...SWATCHES.map(([n, c]) => one(n, c)), any);
}
$('hue').oninput = (e) => { cfg.paint.hue = +e.target.value; save(); showThemes(); }; $('sat').oninput = (e) => { cfg.paint.sat = +e.target.value; save(); showThemes(); };
for (const id of ['plain', 'plain2']) $(id).onclick = () => paintWith({ ...PLAIN });
all('.themes').forEach((b) => (b.onclick = () => { setPlaying(false); if (!song) loadSong(SONGS[0]); pvT = -0.5; pvAt = 0; all('dialog[open]').forEach((d) => d.close()); $('themes').showModal(); document.body.classList.add('picking'); showThemes(); if (kind !== 'color') fillGrid(); if (phone.matches) $('themes').scrollTop = 0; else $('grid').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'center' }); layout(); }));
$('themes').onclose = () => { document.body.classList.remove('picking'); layout(); };
$('kind').onclick = (e) => { const v = e.target.dataset.v; if (!v) return; kind = v; group = 'All'; showThemes(); if (v !== 'color') { fillGrid(); $('grid').scrollTop = 0; } };
$('auto').onchange = (e) => { if (!e.target.checked) Object.assign(cfg, { bg: theme.bg.id, skin: theme.skin.id }); cfg.auto = e.target.checked; save(); showThemes(); shelf(); };
$('random').onclick = () => {
  if (kind === 'color') { const r = Math.floor(Math.random() * 10), l = (r + 3 + Math.floor(Math.random() * 5)) % 10; return paintWith({ R: SWATCHES[r][1], L: SWATCHES[l][1], hue: Math.round(Math.random() * 35) * 10 - 170 }); }
  const any = (a) => a[Math.floor(Math.random() * a.length)].id; choose({ bg: any(BACKGROUNDS), skin: any(SKINS) }); if (!phone.matches) $('grid').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }); };
$('dim').value = cfg.dim; $('dim').oninput = (e) => { cfg.dim = +e.target.value; save(); };
$('moving').checked = cfg.moving; $('moving').onchange = (e) => { cfg.moving = e.target.checked; save(); };
$('burst').checked = cfg.burst; $('burst').onchange = (e) => { cfg.burst = e.target.checked; save(); };
all('dialog').forEach((d) => { d.querySelector('.close').onclick = () => d.close(); d.onclick = (e) => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientY < r.top) d.close(); } }; });

// ---------- Settings ----------
const showInputRows = () => all('.mic').forEach((e) => (e.hidden = cfg.input !== 'mic'));
all('.settings').forEach((b) => (b.onclick = () => { $('chordOn').checked = cfg.chord; $('settings').showModal(); }));
$('source').onclick = async () => {
  if (cfg.input === 'none') return $('settings').showModal();
  await startInput(); if (cfg.input === 'mic' && inputError === BLOCKED && $('card').hidden) { if (playing) setPlaying(false); blocked(); }
};
$('device').add(new Option('Turn the microphone on first', '')); $('input').value = cfg.input; $('names').value = cfg.names; $('sens').value = cfg.sens; $('a4').value = cfg.a4; $('paper').value = cfg.paper;
$('only').checked = cfg.only; $('hints').checked = cfg.hints; $('fingers').checked = cfg.fingers; $('touch').checked = cfg.touch; $('click').checked = cfg.click; $('lenient').checked = cfg.lenient; $('full').checked = cfg.full;
$('input').onchange = (e) => { cfg.input = e.target.value; inputError = ''; save(); showInputRows(); if (midi) startMidi(); startInput(); };
$('device').onchange = (e) => { cfg.device = e.target.value; save(); stopMic(); startMic(); };
$('sens').oninput = (e) => { cfg.sens = +e.target.value; if (detector) detector.sensitivity = cfg.sens / 100; save(); };
$('a4').onchange = (e) => { cfg.a4 = Math.min(466, Math.max(415, +e.target.value || 440)); e.target.value = cfg.a4; cfg.tuned = 0; detector?.setTuning(cfg.a4); save(); };
$('names').onchange = (e) => { cfg.names = e.target.value; save(); };
$('chordOn').onchange = (e) => { cfg.chord = e.target.checked; save(); };
$('paper').onchange = (e) => { cfg.paper = e.target.value; save(); applyTheme(); };
$('only').onchange = (e) => { cfg.only = e.target.checked; if (detector) detector.pianoOnly = cfg.only; save(); };
$('hints').onchange = (e) => { cfg.hints = e.target.checked; save(); };
$('fingers').onchange = (e) => { cfg.fingers = e.target.checked; save(); };
$('touch').onchange = (e) => { cfg.touch = e.target.checked; save(); };
$('click').onchange = (e) => { cfg.click = e.target.checked; save(); };
$('lenient').onchange = (e) => { cfg.lenient = e.target.checked; save(); };
$('full').onchange = (e) => { cfg.full = e.target.checked; save(); layout(); };
if (!navigator.requestMIDIAccess) { $('input').querySelector('[value=midi]').remove(); if (cfg.input === 'midi') cfg.input = 'mic'; $('input').value = cfg.input; }

// ---------- Start ----------
if (history.state?.piano) history.replaceState(null, '');
cfg.lag = { mic: 90, midi: 10, none: 0, ...cfg.lag };
for (const [id, n] of Object.entries(cfg.best)) if (!diary.log.items[id] && find(id)) diary.finish(id, { wrong: n, notes: find(id).notes.length }, 1); // results from before the diary
applyTheme(); loadSong(SONGS[0]); showSpeed(); press('hand', cfg.hand); press('mode', cfg.mode); showInputRows(); showSource(); showView(); shelf();
new ResizeObserver(layout).observe(cv); new ResizeObserver(layout).observe($('top')); new ResizeObserver(layout).observe(probe, { box: 'border-box' }); layout();
// phones report the new size and the notch a little after they are turned
for (const [who, what] of [[window, 'resize'], [window, 'orientationchange'], [window.screen.orientation, 'change'], [window.visualViewport, 'resize']]) who?.addEventListener(what, () => { layout(); for (const ms of [120, 400, 900]) setTimeout(layout, ms); });
requestAnimationFrame(frame);
if (mine.length) sheetIds().then((ids) => ids.filter((id) => !mine.some((s) => s.id === id)).forEach(dropSheet)); // pictures of songs that are gone
{ const said = sessionStorage.getItem('piano-said'); if (said) { sessionStorage.removeItem('piano-said'); showBackup(said); } }

const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (window.top === window) {
  const sw = navigator.serviceWorker, had = sw?.controller; let fresh = false;
  sw?.register('sw.js').then((r) => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => { /* the app still works online */ });
  // A new version arrived: show it at once, but never in the middle of a song or while pages are being added
  const swap = () => { if (fresh && screen === 'home' && !reading && !tray.length && !document.querySelector('dialog[open]')) { fresh = false; location.reload(); } };
  sw?.addEventListener('controllerchange', () => { if (had) { fresh = true; swap(); } }); setInterval(swap, 3000);
  let ask;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; $('install').hidden = false; });
  addEventListener('appinstalled', () => { $('install').hidden = true; });
  $('install').onclick = () => { ask?.prompt(); ask = null; $('install').hidden = true; };
  // recent iPads call themselves Macs
  $('installHint').hidden = standalone || !(/iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
}

// For the tests
window.__piano = () => ({ screen, peek: peek && { to: peek.to, from: peek.songT }, hits: [...hits], editor: editor.state(), out: outFile && [outFile.name, outFile.size], chord: $('chord').hidden ? null : [$('chordTop').textContent, $('chordName').textContent, $('chordNotes').textContent], pin: pin && [...pin.keys].map(([m, n]) => [m, n.hand, n.f]), tray: tray.map((p) => p.file.name), box: cfg.view === 'staff' && inkBox && isFinite(inkBox[0]) ? { ink: inkBox.map((y) => y + staffTop), top: staffTop, line: lineY, cut: low.matches && !document.body.classList.contains('quiet') && staffTop < headH - 1 } : null, songNow: songT + ((performance.now() - last) / 1000) * (cfg.speed / 100), judge: judge && { lag: judge.lag, states: judge.list.map((x) => x.state), devs: judge.devs.map(Math.round), result: { ...judge.result(), bad: judge.result().bad.size } }, count: countText(), diary: diary.log, fingers: song.notes.map((n) => n.f), stepIdx, steps: steps.length, songT, playing, wrong, ended, listening: !!stream, inputError, mode, view: cfg.view, active: micActive, loop, wrongLog, theme: [theme.bg.id, theme.skin.id], gl: gfx.ok, shaderErrors: gfx.errors, title: song.title, notes: song.notes.length, waiting: [...(steps[stepIdx]?.notes || [])], keys: [...keys].map(([m, k]) => [m, k.x + k.w / 2, lineY + (k.black ? keyH * 0.3 : keyH * 0.8)]),
  gaps: (() => { const s = [...gaps].sort((a, b) => a - b); return { mid: s[s.length >> 1], p95: s[Math.floor(s.length * 0.95)], max: s.at(-1) }; })() });
