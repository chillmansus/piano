import { PianoDetector, LIMIT } from '../js/detector.js';
if (process.env.LIMIT) { const [any, want, talk] = process.env.LIMIT.split(',').map(Number); Object.assign(LIMIT, { any, want, talk }); }
import { loadProgram } from './piano-samples.mjs';
const SR = 48000, HOP = 960, SIZE = 8192;
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const CH = [[0,4,7],[0,3,7],[0,4,7,12],[0,5,9],[0,4],[0,7],[0,12]];
function events(kind, n) {
  const ev = []; let t = 0.4;
  for (let i = 0; i < n; i++) {
    let notes;
    if (kind === 'melody') notes = [55 + Math.floor(rnd() * 30)];
    else if (kind === 'bass') notes = [33 + Math.floor(rnd() * 18)];
    else if (kind === 'chord') { const r = 48 + Math.floor(rnd() * 24); notes = pick(CH).map((x) => r + x); }
    else if (kind === 'repeat') notes = [60 + (i >> 2) % 12];
    else { const r = 40 + Math.floor(rnd() * 12); notes = [r, r + 7, 64 + Math.floor(rnd() * 18)]; }
    ev.push({ t, notes, dur: 0.45 }); t += kind === 'melody' ? 0.3 : 0.5;
  }
  return { ev, len: t + 1 };
}
function render(play, { ev, len }, noise = 0.0015, gain = 0.25) {
  const x = new Float32Array(Math.ceil(len * SR));
  for (const e of ev) for (const m of e.notes) {
    const s = play(m, SR, e.dur, gain * (0.5 + 0.5 * rnd())), o = Math.floor((e.t + rnd() * 0.015) * SR);
    for (let i = 0; i < s.length && o + i < x.length; i++) x[o + i] += s[i];
  }
  for (const [d, g] of [[0.023, 0.25], [0.041, 0.18], [0.067, 0.12]]) { // vang phòng
    const k = Math.floor(d * SR); for (let i = x.length - 1; i >= k; i--) x[i] += g * x[i - k];
  }
  for (let i = 0; i < x.length; i++) x[i] += (rnd() - 0.5) * 2 * noise;
  return x;
}
let cost = 0, frames = 0;
for (const prog of process.argv.slice(2).map(Number)) {
  const play = loadProgram(prog);
  for (const kind of ['melody', 'bass', 'chord', 'repeat', 'hands']) {
    const sc = events(kind, 60), x = render(play, sc), det = new PianoDetector({ sampleRate: SR, size: SIZE });
    const on = [];
    for (let p = SIZE; p < x.length; p += HOP) {
      const t0 = performance.now(); const r = det.process(x.subarray(p - SIZE, p), (p / SR) * 1000); cost += performance.now() - t0; frames++;
      for (const o of r.onsets) on.push({ t: p / SR, midi: o.midi, used: false });
    }
    let hit = 0, tot = 0, lat = []; const missBy = {}; let full = 0;
    for (const e of sc.ev) { let ok = 0; for (const m of e.notes) { tot++;
      const o = on.find((q) => !q.used && q.midi === m && q.t > e.t - 0.01 && q.t < e.t + 0.29);
      if (o) { o.used = true; hit++; ok++; lat.push(o.t - e.t); } } if (ok === e.notes.length) full++; }
    const fp = on.filter((q) => !q.used); const kinds = {};
    for (const q of fp) { const e = sc.ev.filter((e) => e.t <= q.t).pop(); const d = e ? q.midi - e.notes[0] : 'x'; kinds[d] = (kinds[d] || 0) + 1; }
    lat.sort((a, b) => a - b);
    console.log(prog, kind.padEnd(7), 'bắt đúng', (100 * hit / tot).toFixed(0) + '%', '| đủ cả cụm', (100 * full / sc.ev.length).toFixed(0) + '%', '| báo thừa', (100 * fp.length / tot).toFixed(0) + '%', '| trễ', (1000 * lat[lat.length >> 1]).toFixed(0), '/', (1000 * lat[Math.floor(lat.length * .95)]).toFixed(0), 'ms', Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 5).map((k) => k.join(':')).join(' '));
  }
}
// Giả lập chế độ chờ: đánh một cụm nốt, hỏi app có nhận là đúng không
const verdict = (play, played, want) => {
  const x = render(play, { ev: [{ t: 0.3, notes: played, dur: 0.6 }], len: 0.9 });
  const det = new PianoDetector({ sampleRate: SR, size: SIZE }), got = new Set();
  det.expected = new Set(want);
  for (let p = SIZE; p < x.length; p += HOP) for (const o of det.process(x.subarray(p - SIZE, p), (p / SR) * 1000).onsets) got.add(o.midi);
  return want.every((m) => got.has(m));
};
for (const prog of process.argv.slice(2).map(Number)) {
  const play = loadProgram(prog), N = 50, r = {};
  const tally = (k, v) => { r[k] = (r[k] || 0) + v; };
  for (let i = 0; i < N; i++) {
    const m = 45 + Math.floor(rnd() * 36), c = pick(CH.slice(0, 4)).map((d) => 48 + (i % 20) + d);
    tally('đúng nốt đơn', verdict(play, [m], [m]));
    tally('đúng hợp âm', verdict(play, c, c));
    tally('SAI nửa cung', verdict(play, [m + (i % 2 ? 1 : -1)], [m]));
    tally('SAI quãng 8 thấp', verdict(play, [m - 12], [m]));
    tally('SAI quãng 8 cao', verdict(play, [m + 12], [m]));
    tally('SAI thiếu 1 nốt hợp âm', verdict(play, c.filter((_, j) => j !== i % c.length), c));
  }
  console.log('chờ', prog, Object.entries(r).map(([k, v]) => `${k}: ${(100 * v / N).toFixed(0)}%`).join(' | '));
}
console.log('mỗi khung', (cost / frames).toFixed(2), 'ms');
