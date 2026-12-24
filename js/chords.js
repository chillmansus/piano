// Finds the chord behind each part of a song, so the learner can see what the notes add up to.
import { spell } from './staff.js';
const KINDS = [ // half steps above the root, how the chord is written, how it is said, and how unlikely it is
  [[0, 4, 7], '', 'major', 0], [[0, 3, 7], 'm', 'minor', 0], [[0, 4, 7, 10], '7', 'seventh', 0.12], [[0, 3, 7, 10], 'm7', 'minor seventh', 0.22],
  [[0, 4, 7, 11], 'maj7', 'major seventh', 0.36], [[0, 3, 6], 'dim', 'diminished', 0.16], [[0, 5, 7], 'sus4', 'suspended fourth', 0.42]];
const PART = [1.15, 1, 0.85, 0.75];
const ALL = []; for (let r = 0; r < 12; r++) KINDS.forEach(([steps, sign, word, rare], k) => ALL.push({ root: r, k, steps, sign, word, rare, pcs: steps.map((s) => (r + s) % 12) }));

// bars: song times of the bar lines, per: counts in each bar. Gives [{ t0, t1, bar, ...chord, sure }] without gaps.
export function findChords(notes, bars, per, key = 0) {
  const cells = []; for (let b = 0; b < bars.length - 1; b++) for (let i = 0; i < per[b]; i++) { const len = (bars[b + 1] - bars[b]) / per[b]; cells.push({ bar: b, i, n: per[b], t0: bars[b] + i * len, t1: bars[b] + (i + 1) * len }); }
  if (!cells.length) return []; let from = 0;
  const scale = new Set([0, 2, 4, 5, 7, 9, 11].map((s) => (((key * 7 + s) % 12) + 12) % 12)), sorted = [...notes].sort((a, b) => a.t - b.t), longest = Math.max(...notes.map((n) => n.d));
  for (const c of cells) {
    while (from < sorted.length && sorted[from].t < c.t0 - longest) from++;
    const len = c.t1 - c.t0, on = []; for (let i = from; i < sorted.length && sorted[i].t < c.t1 - 0.02; i++) { const n = sorted[i], o = Math.min(c.t1, n.t + n.d) - Math.max(c.t0, n.t); if (o > len * 0.12) on.push([n, o / len]); }
    const low = on.length ? Math.min(...on.map(([n]) => n.midi)) : 0; c.w = Array(12).fill(0); c.bass = on.length ? low % 12 : -1; c.under = on.some(([n]) => n.midi === low && n.hand === 'L');
    for (const [n, o] of on) c.w[n.midi % 12] += Math.sqrt(o) * (n.midi === low && n.hand === 'L' ? 1.7 : n.hand === 'L' ? 1.25 : n.t < c.t0 + 0.05 && c.i === 0 ? 1 : 0.8);
    const sum = c.w.reduce((a, b) => a + b, 0) || 1;
    c.fit = ALL.map((x) => { if (!on.length) return 0; let v = 0; for (let p = 0; p < 12; p++) if (c.w[p]) { const j = x.pcs.indexOf(p); v += (c.w[p] / sum) * (j >= 0 ? PART[j] : -0.95); } if (c.bass === x.root) v += 0.22; else if (c.bass === x.pcs[2]) v += 0.03; if (x.pcs.length > 3 && x.sign !== '7' && x.pcs.some((p, j) => j < 2 && !c.w[p])) v -= 0.22; return v - x.rare - (x.pcs.slice(0, 3).filter((p) => !scale.has(p)).length * 0.12); });
  }
  // the best path: chords like to change on bar lines, less in the middle of a bar, hardly ever elsewhere
  let best = cells[0].fit.slice(); const back = [];
  for (let i = 1; i < cells.length; i++) {
    const c = cells[i], half = c.n % 2 === 0 ? c.n / 2 : 0, cost = c.i === 0 ? 0.12 : c.i === half ? 0.62 : 1.35; let top = 0; for (let k = 1; k < best.length; k++) if (best[k] > best[top]) top = k;
    const next = [], prev = []; for (let k = 0; k < best.length; k++) { const stay = best[k] >= best[top] - cost; prev[k] = stay ? k : top; next[k] = (stay ? best[k] : best[top] - cost) + c.fit[k]; } best = next; back.push(prev);
  }
  let k = best.indexOf(Math.max(...best)); const pick = []; for (let i = cells.length - 1; i >= 0; i--) { pick[i] = k; if (i) k = back[i - 1][k]; }
  const out = []; cells.forEach((c, i) => { const last = out.at(-1); if (last && last.k === pick[i] && last.bar === c.bar) { last.t1 = c.t1; last.cells.push(c); } else out.push({ k: pick[i], bar: c.bar, t0: c.t0, t1: c.t1, cells: [c] }); });
  return out.map((s) => {
    const x = ALL[s.k], w = Array(12).fill(0); for (const c of s.cells) c.w.forEach((v, p) => (w[p] += v)); const got = x.pcs.filter((p) => w[p] > 0).length, total = w.reduce((a, b) => a + b, 0), inside = x.pcs.reduce((a, p) => a + w[p], 0);
    const base = 48 + x.root, midis = x.steps.map((d) => base + d), first = spell(base, key), bass = s.cells.find((c) => c.bass >= 0 && c.under)?.bass ?? -1;
    return { t0: s.t0, t1: s.t1, bar: s.bar, root: x.root, sign: x.sign, word: x.word, pcs: x.pcs, midis, names: x.steps.map((d, j) => tone(first, base + d, j)), over: bass >= 0 && bass !== x.root && x.pcs.includes(bass) ? x.pcs.indexOf(bass) : -1, sure: got >= Math.min(3, x.pcs.length) && inside > total * 0.62, empty: !total };
  });
}
const PLAIN = [0, 2, 4, 5, 7, 9, 11];
// Every second letter above the root, so B flat major reads B♭ D F and never B♭ D E♯
function tone(first, midi, j) { const letter = (((first.step + j * 2) % 7) + 7) % 7; let alter = (((midi % 12) - PLAIN[letter]) % 12 + 12) % 12; if (alter > 6) alter -= 12; return { letter, alter }; }
export const LETTERS = { en: ['C', 'D', 'E', 'F', 'G', 'A', 'B'], vi: ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'] };
export const write = (n, lang = 'en') => LETTERS[lang][n.letter] + (n.alter > 0 ? '♯'.repeat(n.alter) : '♭'.repeat(-n.alter));
export const symbol = (c, lang) => write(c.names[0], lang) + c.sign + (c.over > 0 ? `/${write(c.names[c.over], lang)}` : '');
export const said = (c, lang) => `${write(c.names[0], lang)} ${c.word}`;
// Fingers for the chord on its own, lowest note first
export const hold = (c, hand) => (c.midis.length === 4 ? (hand === 'L' ? [5, 3, 2, 1] : [1, 2, 3, 5]) : hand === 'L' ? [5, 3, 1] : [1, 3, 5]);
