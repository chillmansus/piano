// How often other sounds are taken for piano notes. node noise.mjs <folder with speech wavs> [tune|held]
import { readFileSync } from 'node:fs';
import { PianoDetector, LIMIT } from '../js/detector.js';
if (process.env.LIMIT) { const [any, want, talk] = process.env.LIMIT.split(',').map(Number); Object.assign(LIMIT, { any, want, talk }); }
import { loadProgram } from './piano-samples.mjs';
const [dir, set = 'all', verbose] = process.argv.slice(2), SR = 48000, HOP = 960, SIZE = 8192;
let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const wav = (f) => { const b = readFileSync(`${dir}/${f}.wav`), o = b.indexOf('data') + 8, x = new Float32Array((b.length - o) >> 1); for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(o + i * 2) / 32768; return x; };
const level = (x, rms) => { let e = 0, n = 0; for (const v of x) if (Math.abs(v) > 0.003) { e += v * v; n++; } const k = rms / Math.sqrt(e / Math.max(1, n)); return x.map((v) => v * k); };
const room = (x) => { for (const [d, g] of [[0.023, 0.25], [0.041, 0.18], [0.067, 0.12]]) { const k = Math.floor(d * SR); for (let i = x.length - 1; i >= k; i--) x[i] += g * x[i - k]; } for (let i = 0; i < x.length; i++) x[i] += (rnd() - 0.5) * 0.003; return x; };
const made = (sec, f) => { const x = new Float32Array(sec * SR); f(x); return x; };
const SOUNDS = {
  claps: () => made(20, (x) => { for (let t = 0.5; t < 19; t += 0.45 + rnd() * 0.3) { const o = Math.floor(t * SR); for (let i = 0; i < 0.06 * SR; i++) x[o + i] += (rnd() - 0.5) * Math.exp(-i / 500); } }),
  knocks: () => made(20, (x) => { for (let t = 0.5; t < 19; t += 0.4 + rnd() * 0.4) { const o = Math.floor(t * SR), f = 90 + rnd() * 260; for (let i = 0; i < 0.12 * SR; i++) x[o + i] += (Math.sin((6.283 * f * i) / SR) * Math.exp(-i / 700) + (rnd() - 0.5) * 0.5 * Math.exp(-i / 150)) * 0.5; } }),
  humming: () => made(25, (x) => { let ph = 0, p = 200; for (let i = 0; i < x.length; i++) { const t = i / SR, n = Math.floor(t / 0.8), goal = 150 * 2 ** (((n * 7) % 13) / 12 + 0.02 * Math.sin(n * 5)); p += (goal - p) * 0.00012; ph += (6.283 * p * (1 + 0.007 * Math.sin(6.283 * 5.2 * t))) / SR; const env = Math.min(1, ((t % 0.8) / 0.09)) * Math.min(1, (0.8 - (t % 0.8)) / 0.08); for (let h = 1; h < 9; h++) x[i] += (env * Math.sin(ph * h)) / h ** 1.3 / 3; } }),
  fan: () => made(20, (x) => { let a = 0; for (let i = 0; i < x.length; i++) { a = a * 0.96 + (rnd() - 0.5) * 0.3; x[i] = a + 0.05 * Math.sin((6.283 * 100 * i) / SR); } }),
};
const voices = set === 'tune' ? ['david1', 'zira2'] : set === 'held' ? ['david2', 'david3', 'zira1', 'zira3'] : ['david1', 'david2', 'david3', 'zira1', 'zira2', 'zira3'];
const run = (x, expected, opt) => { const det = new PianoDetector({ sampleRate: SR, size: SIZE, ...opt }), on = []; for (let p = SIZE; p < x.length; p += HOP) { const t = p / SR; if (expected) det.expected = expected(t); for (const o of det.process(x.subarray(p - SIZE, p), t * 1000).onsets) on.push({ t, midi: o.midi }); } return on; };
const line = [], names = [...voices, ...(set === 'tune' ? ['claps', 'humming'] : ['claps', 'knocks', 'humming', 'fan'])];
let all = 0, mins = 0;
for (const n of names) {
  const x = room(level(SOUNDS[n] ? SOUNDS[n]() : wav(n), 0.06)), min = x.length / SR / 60, free = run(x).length;
  // practice: the song waits for one note and moves on when it hears it
  let want = 60, moved = 0, blamed = 0; const det = new PianoDetector({ sampleRate: SR, size: SIZE });
  for (let p = SIZE; p < x.length; p += HOP) { det.expected = new Set([want]); for (const o of det.process(x.subarray(p - SIZE, p), (p / SR) * 1000).onsets) { if (o.sure && o.midi !== want) blamed++; if (o.midi === want) { moved++; want = 48 + Math.floor(rnd() * 30); break; } } }
  line.push(`${n} ${(free / min).toFixed(0)}/${(blamed / min).toFixed(0)}/${(moved / min).toFixed(1)}`); if (!SOUNDS[n]) { all += free + moved; mins += min; }
}
console.log(set, 'wrong notes per minute (free play / marked wrong / song moved on):', line.join('  '));
// playing while somebody talks: the piano must still get through
for (const prog of [0, 1]) {
  const play = loadProgram(prog), out = [];
  for (const [label, voice] of [['quiet room', 0], ['talking', 0.03], ['loud talking', 0.06], ['piano 23 cents sharp', 0], ['piano 35 cents flat', 0]]) {
    let ok = 0, tot = 0, lat = []; const v = room(level(wav(voices[prog]), voice || 0.001)), len = Math.min(24, v.length / SR), x = voice ? v.slice(0, len * SR) : new Float32Array(len * SR).map(() => (rnd() - 0.5) * 0.003), ev = [];
    for (let t = 0.5; t < len - 1; t += 0.6) { const c = rnd() < 0.35 ? [0, 4, 7] : [0], r = 45 + Math.floor(rnd() * 34), notes = c.map((d) => r + d); ev.push({ t, notes }); for (const m of notes) { const s = play(m, SR, 0.5, 0.14 + rnd() * 0.1), o = Math.floor(t * SR); for (let i = 0; i < s.length && o + i < x.length; i++) x[o + i] += s[i]; } }
    const on = run(x, (t) => new Set(ev.findLast((e) => e.t <= t)?.notes), label.includes('sharp') ? { a4: 434.2 } : label.includes('flat') ? { a4: 449 } : {});
    for (const e of ev) for (const m of e.notes) { tot++; const h = on.find((o) => o.midi === m && o.t > e.t && o.t < e.t + 0.4); if (h) { ok++; lat.push(h.t - e.t); } }
    lat.sort((a, b) => a - b); out.push(`${label} ${((100 * ok) / tot).toFixed(0)}% in ${(1000 * lat[lat.length >> 1]).toFixed(0)} ms (95%: ${(1000 * lat[Math.floor(lat.length * 0.95)]).toFixed(0)})`);
  }
  console.log(`piano ${prog} heard:`, out.join(', '));
}
