// How well are sheets read? node omr.mjs <dir> <clean|scan|photo> <from> <to> [v]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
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
// lines up the bars, then counts notes with the right pitch at the right place in their bar
export function inBars(d, want, got) {
  const up = d.up || 0, start = (q) => (d.starts ? d.starts.findLast((b) => b < q + 0.01) : q < up - 0.01 ? 0 : up + Math.floor((q - up + 0.01) / d.beats) * d.beats), A = [], bs = [...new Set(want.map((n) => start(n.q)))].sort((a, b) => a - b); for (const b of bs) A.push(want.filter((n) => start(n.q) === b).map((n) => [n.midi, n.q - b, n]));
  const B = got.bars.map((b, i) => got.notes.filter((n) => n.q > b - 0.01 && n.q < (got.bars[i + 1] ?? 1e9) - 0.01).map((n) => [n.midi, n.q - b, n])), same = (a, b) => a.filter((x) => b.some((y) => x[0] === y[0] && Math.abs(x[1] - y[1]) < 0.04)).length;
  const D = Array.from({ length: A.length + 1 }, () => new Float32Array(B.length + 1)); for (let i = 1; i <= A.length; i++) for (let j = 1; j <= B.length; j++) D[i][j] = Math.max(D[i - 1][j], D[i][j - 1], D[i - 1][j - 1] + same(A[i - 1], B[j - 1]) + 0.01);
  const pairs = []; for (let i = A.length, j = B.length; i && j;) { if (D[i][j] === D[i - 1][j]) i--; else if (D[i][j] === D[i][j - 1]) j--; else pairs.unshift([--i, --j]); } return { ok: Math.floor(D[A.length][B.length]), pairs, A, B };
}
const durs = {}, pit = {}, tags = {}; let E = 0, T = 0, G = 0, O = 0, R = 0, RR = 0, ms = 0; const bad = [];
for (let s = +from; s <= +to; s++) {
  const d = JSON.parse(readFileSync(`${dir}/s${s}.json`)), t0 = performance.now();
  const keep = process.env.KEEP && `${process.env.KEEP}/${level}${s}.json`, pages = keep && existsSync(keep) ? JSON.parse(readFileSync(keep)) : d.pages.map((p) => { const g = gunzipSync(Buffer.from(p.gz, 'base64')), q = degrade(g, p.w, p.h, { ...LEVELS[level], seed: s }); return readPage(level === 'clean' ? g : q.g, p.w, p.h); });
  if (keep && !existsSync(keep)) writeFileSync(keep, JSON.stringify(pages)); const got = toNotes(pages); ms += performance.now() - t0;
  got.notes = got.notes.filter((n, i, l) => !l.some((o, j) => j < i && o.q === n.q && o.midi === n.midi)); // both hands on one key count once, as in the truth
  const want = d.truth.filter((n) => !n.tied && n.midi > 20 && n.midi < 109), c = compare(want, got.notes), inb = inBars(d, want, got);
  if (d.truth[0].tags) for (const [i, j] of inb.pairs) for (const x of inb.A[i]) for (const t of x[2].tags) { // which signs go wrong?
    const o = (tags[t] ||= { n: 0, ok: 0, half: 0, late: 0, len: 0 }), hit = inb.B[j].find((y) => y[0] === x[0] && Math.abs(x[1] - y[1]) < 0.04); o.n++;
    if (hit) { o.ok++; if (Math.abs(hit[2].d - x[2].d) > 0.03) o.len++; } else if (inb.B[j].some((y) => Math.abs(x[1] - y[1]) < 0.04 && Math.abs(y[0] - x[0]) < 3 && !inb.A[i].some((z) => z[0] === y[0] && Math.abs(z[1] - y[1]) < 0.04))) o.half++; else if (inb.B[j].some((y) => y[0] === x[0])) o.late++; }
  if (verbose === 'bars') for (const [i, j] of inb.pairs) { const a = inb.A[i], b = inb.B[j], f = (l) => [0, 1].map((s) => { const m = new Map(); for (const [midi, q, n] of l) if (n.staff === s) { const k = q.toFixed(2).replace('.00', ''); m.set(k, [...(m.get(k) || []), midi + '/' + n.d.toFixed(2).replace(/0$/, '').replace('.0', '')]); } return [...m].map(([k, v]) => k + ':' + v.join('+')).join(' '); }).join(' || '); const bad = a.filter((x) => !b.some((y) => x[0] === y[0] && Math.abs(x[1] - y[1]) < 0.04)).length; if (bad) console.log(`  ${s} bar ${i} wrong ${bad}\n    is  ${f(a)}\n    got ${f(b)}`); }
  if (verbose) for (const t of want) if (!got.notes.some((n) => n.midi === t.midi && Math.abs(n.q - t.q) < 0.02)) { const near = got.notes.filter((n) => n.staff === t.staff && Math.abs(n.q - t.q) < 0.02 && !want.some((w) => w.midi === n.midi && Math.abs(w.q - n.q) < 0.02)).map((n) => n.midi - t.midi).sort((a, b) => Math.abs(a) - Math.abs(b))[0]; const n = d.font + ' ' + (near === undefined ? 'absent' : Math.abs(near) < 3 ? 'off by ' + near : 'far off'); pit[n] = (pit[n] || 0) + 1; }
  if (verbose) { // durations of the first notes of each matched bar
    const bar = d.beats; for (const g of got.notes) { const t = want.find((n) => n.midi === g.midi && Math.abs(n.q - g.q) < 0.02); if (t && t.d !== g.d) { const n = t.d + '->' + g.d; durs[n] = (durs[n] || 0) + 1; } }
  }
  const exact = want.filter((t) => got.notes.some((n) => n.midi === t.midi && Math.abs(n.q - t.q) < 0.04)).length; E += inb.ok; T += want.length; G += got.notes.length; O += c.ok; R += c.gaps; RR += c.right; bad.push([s, d.font, c.ok / want.length, got.notes.length - c.ok, c.right / c.gaps]);
  if (verbose) console.log(s, d.font, 'key', d.key, '->', pages.flatMap((p) => p.systems.map((q) => q.keys.join('/'))).join(' '), '| staves', pages.map((p) => p.systems.map((q) => q.staves).join('')).join(), '| notes', want.length, 'found', c.ok, 'extra', got.notes.length - c.ok, '| timing', (100 * c.right / c.gaps).toFixed(0) + '%', '| in their bar', inb.ok, '| exact', exact, '| measures', got.measures, 'odd', got.odd, d.has ? Object.keys(d.has).filter((k) => d.has[k]).join(' ') : '');
}
console.log(level.padEnd(6), `notes found ${(100 * O / T).toFixed(1)}%  extra ${(100 * (G - O) / T).toFixed(1)}%  timing right ${(100 * RR / R).toFixed(1)}%  right pitch and beat within the bar ${(100 * E / T).toFixed(1)}%  ${(ms / (to - from + 1)).toFixed(0)} ms each`);
if (verbose === 'json') console.log('TAGS ' + JSON.stringify(tags));
if (verbose) console.log('durations wrong', JSON.stringify(durs));
if (verbose) console.log('pitch', JSON.stringify(pit));
