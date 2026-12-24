// Chords held in bad places: a fan, an echoing room, a phone microphone, playing so loud it crackles. Counts notes that were never played.
// node rough.mjs [wait] [show]   wait: the app is waiting for the chord, otherwise free play
import { PianoDetector, RISE } from '../js/detector.js';
import { loadProgram } from './piano-samples.mjs';
if (process.env.RISE) Object.assign(RISE, JSON.parse(process.env.RISE));
const SR = 48000, HOP = 960, SIZE = 8192, wait = process.argv.includes('wait'), show = process.argv.includes('show'), only = process.argv.find((a) => a.startsWith('only='))?.slice(5);
let seed = 21; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff), TAU = 2 * Math.PI;
const biquad = (x, type, f, q = 0.707, db = 0) => { const w = (TAU * f) / SR, c = Math.cos(w), a = Math.sin(w) / (2 * q), A = 10 ** (db / 40); let b0, b1, b2, a0, a1, a2; if (type === 'hp') [b0, b1, b2, a0, a1, a2] = [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + a, -2 * c, 1 - a]; else if (type === 'lp') [b0, b1, b2, a0, a1, a2] = [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + a, -2 * c, 1 - a]; else [b0, b1, b2, a0, a1, a2] = [1 + a * A, -2 * c, 1 - a * A, 1 + a / A, -2 * c, 1 - a / A]; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return x.map((v) => { const y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = v; y2 = y1; y1 = y; return y; }); };
const add = (x, f) => x.map((v, i) => v + f(i / SR, i));
const fan = (x, k = 1) => { let a = 0, b = 0; const f0 = 47 + rnd() * 6; return add(x, (t) => { a = a * 0.985 + (rnd() - 0.5) * 0.02; b = b * 0.7 + (rnd() - 0.5) * 0.006; return k * (a + b + 0.0035 * Math.sin(TAU * f0 * 2 * t) + 0.0025 * Math.sin(TAU * f0 * 4 * t) + 0.0015 * Math.sin(TAU * f0 * 6 * t + 1)) * (1 + 0.25 * Math.sin(TAU * 11 * t)); }); };
const chop = (x, d = 0.3) => x.map((v, i) => v * (1 - d / 2 + (d / 2) * Math.sin((TAU * 13 * i) / SR))); // the air of a fan makes the sound flutter
const echo = (x, time = 0.9) => { const out = Float32Array.from(x); for (const [d, g] of [[0.0297, 1], [0.0371, 1], [0.0411, 1], [0.0437, 1], [0.0531, 1], [0.0617, 1]]) { const n = Math.round(d * SR), k = 10 ** ((-3 * d) / time), l = new Float32Array(n); for (let i = 0; i < x.length; i++) { const v = l[i % n]; out[i] += v * 0.16 * g; l[i % n] = x[i] + v * k; } } return out; };
const phone = (x) => biquad(biquad(biquad(biquad(x, 'hp', 170), 'hp', 120), 'pk', 1100, 2, 5), 'pk', 2900, 1.5, 8);
const clip = (x, g = 5) => x.map((v) => Math.tanh(v * g * 1.6) / 1.6);
const squeeze = (x) => { let e = 0; return x.map((v) => { e = Math.max(Math.abs(v), e * 0.99996); return (v * 0.12) / Math.max(0.02, e); }); }; // automatic volume
const hiss = (x, k = 0.0015) => add(x, () => (rnd() - 0.5) * 2 * k);
const PLACES = { quiet: (x) => hiss(x), 'fan near': (x) => fan(hiss(x)), 'fan close': (x) => fan(hiss(x), 3), 'fan flutter': (x) => fan(hiss(chop(x))), echo: (x) => hiss(echo(x)), 'phone mic': (x) => hiss(phone(x)), crackle: (x) => hiss(clip(x)), 'crackle, one-sided': (x) => hiss(clip(x.map((v) => v + 0.06), 4).map((v) => v - 0.06)), overload: (x) => hiss(x.map((v) => Math.max(-0.35, Math.min(0.35, v * 5)))), 'auto volume': (x) => squeeze(hiss(fan(x))), 'all at once': (x) => clip(phone(fan(echo(chop(x, 0.2)))), 3) };
const CH = [[0, 4, 7], [0, 3, 7], [0, 4, 7, 10], [0, 4, 7, 12], [0, 5, 9], [0, 3, 8], [0, 7, 16], [0, 12, 16, 19], [0, 24, 28, 31], [0, 19, 24, 28], [0, 12]], out = [];
for (const [name, place] of Object.entries(PLACES)) {
  if (only && !only.split(',').includes(name)) continue; const why = {}, when = []; let extra = 0, got = 0, tot = 0, n = 0, dirty = 0, blamed = 0;
  for (const prog of [0, 1]) {
    seed = (+process.env.SEED || 21) + prog; const play = loadProgram(prog), ev = []; for (let i = 0; i < 26; i++) { const r = 38 + Math.floor(rnd() * 28); ev.push({ t: 0.4 + i * 1.5, notes: CH[i % CH.length].map((d) => r + d) }); }
    let x = new Float32Array((26 * 1.5 + 1) * SR); for (const e of ev) for (const m of e.notes) { const s = play(m, SR, 1.25, 0.16 * (0.6 + 0.6 * rnd())), o = Math.floor((e.t + rnd() * 0.02) * SR); for (let i = 0; i < s.length && o + i < x.length; i++) x[o + i] += s[i]; }
    x = Float32Array.from(place(x)); const det = new PianoDetector({ sampleRate: SR, size: SIZE });
    const bad = new Set(); const seen = new Set(); for (let p = SIZE; p < x.length; p += HOP) { const t = p / SR, i = Math.floor((t - 0.4) / 1.5), e = ev[Math.max(0, Math.min(25, i))]; det.expected = wait ? new Set(e.notes) : null;
      for (const o of det.process(x.subarray(p - SIZE, p), t * 1000).onsets) { const k = `${i}:${o.midi}`; if (e.notes.includes(o.midi) && !seen.has(k)) { seen.add(k); got++; continue; } extra++; if (o.sure) blamed++; bad.add(i); const d = e.notes.includes(o.midi) ? 'again' : o.midi - e.notes[0]; why[d] = (why[d] || 0) + 1; when.push(t - e.t); if (show) console.log(name, prog, `${(t - e.t).toFixed(2)}s`, e.notes.join(','), '->', o.midi, d, o.strength.toFixed(1), o.why || ''); } }
    tot += ev.reduce((a, e) => a + e.notes.length, 0); n += ev.length; dirty += bad.size;
  }
  when.sort((a, b) => a - b); out.push([name, n, dirty, extra, got, tot]); console.log(`${name.padEnd(18)} chords with extra notes ${String(Math.round((100 * dirty) / n)).padStart(3)}%  extra ${String(extra).padStart(3)} (sure ${blamed})  heard ${Math.round((100 * got) / tot)}%  after ${(when[when.length >> 1] ?? 0).toFixed(2)} s  above the lowest note: ${Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, v]) => `${k}×${v}`).join(' ')}`);
}

const sum = (i) => out.reduce((a, o) => a + o[i], 0); console.log(`all places: chords with extra notes ${((100 * sum(2)) / sum(1)).toFixed(1)}%, extra ${sum(3)}, heard ${((100 * sum(4)) / sum(5)).toFixed(1)}%`);
