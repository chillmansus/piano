// Songs whose chords are known, and random chords played in different ways.
import { findChords, symbol } from '../js/chords.js';
import { engrave } from '../js/staff.js';
import { SONGS, song } from '../js/songs.js';
const run = (s) => { const e = engrave(s); return findChords(s.notes, e.bars, e.per, e.key); };
const text = (s) => { const c = run(s); let bar = -1, o = ''; for (const x of c) { o += x.bar !== bar ? `${bar < 0 ? '' : ' | '}` : ' '; bar = x.bar; o += symbol(x) + (x.sure ? '' : '?'); } return o; };
for (const s of SONGS) console.log(s.title.padEnd(28), text(s));
const P = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], n = (m) => P[m % 12] + (Math.floor(m / 12) - 1); let seed = 9; const rnd = (k) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % k; let good = 0, all = 0; const miss = [];
const FAM = [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [9, 'm'], [7, '7']];
for (let r = 0; r < 60; r++) { // a key, eight chords, an accompaniment pattern and a tune made of chord notes and passing notes
  const key = rnd(9) - 4, ton = (((key * 7) % 12) + 12) % 12, seq = [...Array(8)].map(() => FAM[rnd(7)]), pat = rnd(4); let R = '', L = '';
  for (const [d, k] of seq) { const root = 48 + ((ton + d) % 12), c = [0, k === 'm' ? 3 : 4, 7, ...(k === '7' ? [10] : [])].map((x) => root + x), u = c.map((x) => n(x + 12 + (rnd(3) ? 0 : 12)));
    L += [`${c.map(n).join('+')}:4`, `${n(c[0])} ${n(c[2])} ${n(c[1] + 12)} ${n(c[2])}`, `${n(c[0])}:.5 ${n(c[2])}:.5 ${n(c[1])}:.5 ${n(c[2])}:.5 ${n(c[0])}:.5 ${n(c[2])}:.5 ${n(c[1])}:.5 ${n(c.at(-1))}:.5`, `${n(c[0])} ${c.slice(1).map(n).join('+')} ${n(c[0])} ${c.slice(1).map(n).join('+')}`][pat] + ' | ';
    R += `${u[rnd(u.length)]} ${u[rnd(u.length)]}:.5 ${n(root + 12 + [2, 5, 9][rnd(3)])}:.5 ${u[rnd(u.length)]}:2 | `; }
  const s = song('x', 90, R, L, { key }), c = run(s); seq.forEach(([d, k], b) => { all++; const at = c.filter((x) => x.bar === b).sort((x, y) => y.t1 - y.t0 - x.t1 + x.t0)[0], ok = at.root === (ton + d) % 12 && (at.sign === k || at.sign === k + '7' || (k === '7' && at.sign === '')); if (ok) good++; else if (miss.length < 5) miss.push(`${P[(ton + d) % 12]}${k} heard as ${symbol(at)}`); });
}
console.log(`random songs: ${good} of ${all} bars right`, miss.join(', ')); if (good / all < 0.93) process.exitCode = 1;
