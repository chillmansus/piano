// The piano you hear: 30 notes of a real concert grand, one for every three keys. See sounds/README.md.
import { PLAIN } from './touch.js';
const FIRST = 21, STEP = 3, LAST = 108;
// How far each recording was from equal temperament, in cents, and where a well tuned piano has that key.
// Strings are a little stiff, so real pianos are tuned slightly low in the bass and slightly high in the treble.
const FOUND = [-23.9, -24.7, -15.5, -12.2, -6.8, -8.6, -4.5, -3.8, -1.7, -4.3, -1.8, -5.2, 0.7, -0.7, -0.4, -3, 1.5, 2.9, 3.3, 4.7, 6.8, 8.3, 10.8, 14.1, 10.8, 23, 18.8, 26.5, 38.8, 97];
const CURVE = [-11.7, -9.9, -8.1, -6.5, -5.3, -4.3, -3.5, -2.9, -2.5, -2.1, -1.8, -1.6, -1.3, -1.1, -0.8, -0.4, 0, 0.5, 1.1, 1.9, 2.7, 3.6, 4.6, 5.9, 7.6, 9.7, 12.2, 15.4, 19.1, 23.6];
const clamp = (m) => Math.min(LAST, Math.max(FIRST, m));
export function stretch(midi) { const x = (clamp(midi) - FIRST) / STEP, i = Math.min(CURVE.length - 2, Math.floor(x)); return CURVE[i] + (CURVE[i + 1] - CURVE[i]) * (x - i); }
export const pitchOf = (midi) => 440 * 2 ** ((midi - 69 + stretch(midi) / 100) / 12);
export function sampleFor(midi) {
  const i = Math.round((clamp(midi) - FIRST) / STEP), root = FIRST + i * STEP;
  return { i, root, rate: 2 ** ((midi - root + (stretch(midi) - FOUND[i]) / 100) / 12) };
}
// MP3 adds a short silence in front, and not every browser takes it away again.
function startOf(b) { const d = b.getChannelData(0); let top = 0; for (const v of d) top = Math.max(top, Math.abs(v)); let i = 0; while (i < d.length && Math.abs(d[i]) < top * 0.05) i++; return Math.max(0, i / b.sampleRate - 0.003); }

const bank = [];
let loading = null;
export function loadPiano() {
  const Off = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Off) return Promise.resolve();
  const dec = new Off(1, 1, 44100), order = FOUND.map((_, i) => i).sort((a, b) => Math.abs(a - 14) - Math.abs(b - 14)); // the middle of the keyboard first
  const one = async () => {
    for (let i; (i = order.shift()) !== undefined;) {
      if (bank[i]) continue;
      try {
        const res = await fetch(`sounds/${FIRST + i * STEP}.mp3`); if (!res.ok) continue;
        const data = await res.arrayBuffer(), b = await new Promise((ok, no) => { dec.decodeAudioData(data, ok, no)?.catch?.(no); });
        bank[i] = { b, at: startOf(b) };
      } catch { /* the simple sound below is used for these keys */ }
    }
  };
  return (loading ||= Promise.all([one(), one(), one(), one()]).then(() => { loading = null; }));
}

// A harder touch is louder and also brighter. Measured on the same piano played from very soft to very loud.
export function colour(midi, force) {
  const db = 20 * (force - PLAIN), at = midi < 66 ? 6 : midi > 84 ? 2.5 : 6 - ((midi - 66) / 18) * 3.5;
  return { gain: 10 ** (db / 20), from: Math.min(9000, Math.max(600, pitchOf(midi) * at)), bright: Math.max(-7, Math.min(midi > 72 ? 3 : 4.5, db * 0.75)) };
}
// Plays on ac into out. force: 0 to 1, see touch.js. Returns { g, done } so the sound can be faded early.
export function strike(ac, out, midi, dur, vol, force = PLAIN, t = ac.currentTime) {
  const c = colour(midi, force); vol *= c.gain;
  const g = ac.createGain(), s = sampleFor(midi), got = bank[s.i], off = t + dur;
  if (Math.abs(c.bright) < 0.4) g.connect(out); else { const s = ac.createBiquadFilter(); s.type = 'highshelf'; s.frequency.value = c.from; s.gain.value = c.bright; g.connect(s).connect(out); }
  let last;
  if (got) {
    last = ac.createBufferSource(); last.buffer = got.b; last.playbackRate.value = s.rate; last.connect(g);
    g.gain.setValueAtTime(vol * 5, t); g.gain.setTargetAtTime(0, off, 0.09); // the damper falls back on the string
    last.start(t, got.at);
  } else { // not loaded yet: plain tones that fade faster the higher they are, as strings do
    const f = pitchOf(midi), ring = 1.1 * 2 ** ((60 - midi) / 16);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * Math.min(1, 2 ** ((72 - midi) / 18)), t + 0.004); g.gain.setTargetAtTime(0, t + 0.01, ring); g.gain.setTargetAtTime(0, off, 0.09);
    for (const [h, amp] of [[4, 0.06], [3, 0.12], [2, 0.28], [1, 0.7]]) {
      if (f * h > 6000 && h > 1) continue;
      const o = ac.createOscillator(), og = ac.createGain(); o.frequency.value = f * h; og.gain.value = amp; o.connect(og).connect(g); o.start(t); o.stop(off + 0.6); last = o;
    }
  }
  last.stop(off + 0.6);
  const v = { g, done: null }; last.onended = () => { g.disconnect(); v.done?.(); };
  return v;
}
// Many notes at once must not crackle.
export function master(ac) { const c = ac.createDynamicsCompressor(); c.threshold.value = -9; c.knee.value = 6; c.ratio.value = 12; c.attack.value = 0.002; c.release.value = 0.18; c.connect(ac.destination); return c; }
