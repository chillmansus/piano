// How well are sheets read? node omr.mjs <dir> <clean|scan|photo> <from> <to> [v]
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readPage, toNotes } from '../js/omr.js';
import { degrade, LEVELS } from './degrade.mjs';
const [dir, level, from, to, verbose] = process.argv.slice(2);
const cols = (ns) => { const m = new Map(); for (const n of ns) { const k = n.q.toFixed(2); (m.get(k) || m.set(k, []).get(k)).push(n); } return [...m.values()]; };
export function compare(truth, got) { // best alignment of note columns
  const A = cols(truth), B = cols(got), D = Array.from({ length: A.length + 1 }, () => new Float32Array(B.length + 1));
  const same = (a, b) => a.filter((n) => b.some((q) => q.midi === n.midi)).length;
  for (let i = 1; i <= A.length; i++) for (let j = 1; j <= B.length; j++) D[i][j] = Math.max(D[i - 1][j], D[i][j - 1], D[i - 1][j - 1] + same(A[i - 1], B[j - 1]));
  let gaps = 0, right = 0, p = null;
  for (let i = A.length, j = B.length; i && j;) { if (D[i][j] === D[i - 1][j]) i--; else if (D[i][j] === D[i][j - 1]) j--; else { if (p) { gaps++; if (Math.abs(p[0] - A[i - 1][0].q - (p[1] - B[j - 1][0].q)) < 0.02) right++; } p = [A[i - 1][0].q, B[j - 1][0].q]; i--; j--; } }
  return { ok: D[A.length][B.length], gaps, right };
}
const durs = {}, pit = {}; let T = 0, G = 0, O = 0, R = 0, RR = 0, ms = 0; const bad = [];
for (let s = +from; s <= +to; s++) {
  const d = JSON.parse(readFileSync(`${dir}/s${s}.json`)), t0 = performance.now();
  const pages = d.pages.map((p) => { const g = gunzipSync(Buffer.from(p.gz, 'base64')), q = degrade(g, p.w, p.h, { ...LEVELS[level], seed: s }); return readPage(level === 'clean' ? g : q.g, p.w, p.h); });
  const got = toNotes(pages); ms += performance.now() - t0;
  const want = d.truth.filter((n) => !n.tied), c = compare(want, got.notes);
  if (verbose) for (const t of want) if (!got.notes.some((n) => n.midi === t.midi && Math.abs(n.q - t.q) < 0.02)) { const near = got.notes.filter((n) => n.staff === t.staff && Math.abs(n.q - t.q) < 0.02 && !want.some((w) => w.midi === n.midi && Math.abs(w.q - n.q) < 0.02)).map((n) => n.midi - t.midi).sort((a, b) => Math.abs(a) - Math.abs(b))[0]; const n = d.font + ' ' + (near === undefined ? 'absent' : Math.abs(near) < 3 ? 'off by ' + near : 'far off'); pit[n] = (pit[n] || 0) + 1; }
  if (verbose) { // durations of the first notes of each matched bar
    const bar = d.beats; for (const g of got.notes) { const t = want.find((n) => n.midi === g.midi && Math.abs(n.q - g.q) < 0.02); if (t && t.d !== g.d) { const n = t.d + '->' + g.d; durs[n] = (durs[n] || 0) + 1; } }
  }
  T += want.length; G += got.notes.length; O += c.ok; R += c.gaps; RR += c.right; bad.push([s, d.font, c.ok / want.length, got.notes.length - c.ok, c.right / c.gaps]);
  if (verbose) console.log(s, d.font, 'key', d.key, '->', pages.flatMap((p) => p.systems.map((q) => q.keys.join('/'))).join(' '), '| staves', pages.map((p) => p.systems.map((q) => q.staves).join('')).join(), '| notes', want.length, 'found', c.ok, 'extra', got.notes.length - c.ok, '| timing', (100 * c.right / c.gaps).toFixed(0) + '%', '| measures', got.measures, 'odd', got.odd);
}
console.log(level.padEnd(6), `notes found ${(100 * O / T).toFixed(1)}%  extra ${(100 * (G - O) / T).toFixed(1)}%  timing right ${(100 * RR / R).toFixed(1)}%  ${(ms / (to - from + 1)).toFixed(0)} ms each`);
if (verbose) console.log('durations wrong', JSON.stringify(durs));
if (verbose) console.log('pitch', JSON.stringify(pit));
