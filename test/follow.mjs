// Mô phỏng nhanh chế độ chờ, không cần trình duyệt: báo nốt nào app nghe sót ở từng bài.
import { PianoDetector } from '../js/detector.js';
import { SONGS } from '../js/songs.js';
import { loadProgram } from './piano-samples.mjs';
const SR = 48000, prog = Number(process.argv[2] || 0), play = loadProgram(prog);
for (const s of SONGS) {
  const slow = 1.15, x = new Float32Array(Math.ceil((s.notes.at(-1).t * slow + 3) * SR));
  for (const n of s.notes) { const w = play(n.midi, SR, n.d * slow, 0.2), o = Math.floor((n.t * slow + 0.5) * SR); for (let i = 0; i < w.length && o + i < x.length; i++) x[o + i] += w[i]; }
  for (let i = 0; i < x.length; i++) x[i] += (Math.random() - 0.5) * 0.002;
  const steps = [];
  for (const n of s.notes) { const l = steps.at(-1); if (l && n.t - l.t < 0.04) l.notes.push(n.midi); else steps.push({ t: n.t, notes: [n.midi] }); }
  const det = new PianoDetector({ sampleRate: SR }), on = [];
  for (let p = 8192; p < x.length; p += 960) {
    det.expected = new Set(steps.findLast((q) => q.t * slow + 0.5 <= p / SR)?.notes);
    for (const o of det.process(x.subarray(p - 8192, p), (p / SR) * 1000).onsets) on.push({ m: o.midi, t: p / SR });
  }
  const missed = [];
  steps.forEach((st, i) => { const a = st.t * slow + 0.5; for (const m of st.notes) if (!on.some((o) => o.m === m && o.t > a && o.t < a + 0.35)) missed.push(`#${i}:${m}[${st.notes}]`); });
  console.log(prog, s.title.padEnd(34), 'sót', missed.length, '/', s.notes.length, missed.join(' '));
}
