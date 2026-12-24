// Studies a song and says which techniques it uses, where, and how to play them.
import { LESSONS } from './lessons.js';
import { guessKey } from './staff.js';

const INFO = Object.fromEntries(LESSONS.map((l) => [l.tech, { name: l.title, term: l.by, what: l.what, how: l.how, lesson: l.id }]));
Object.assign(INFO, {
  repeat: { name: 'Repeated notes', term: '', what: 'The same key several times in a row.', how: 'Let the key come up only as far as it needs to. For fast ones change fingers: 3 2 1.' },
  pairs: { name: 'Two notes in one hand', term: 'Double notes', what: 'One hand plays two keys together.', how: 'Both keys go down at exactly the same time. Practise them slowly with a firm hand.' },
  upbeat: { name: 'Starts before the bar', term: 'Upbeat', what: 'The first notes lead into the first full bar.', how: 'Play them lightly and land on the first beat.' },
});
const KEYS = { 0: ['C', 'A'], 1: ['G', 'E'], 2: ['D', 'B'], 3: ['A', 'F♯'], 4: ['E', 'C♯'], 5: ['B', 'G♯'], 6: ['F♯', 'D♯'], 7: ['C♯', 'A♯'], '-1': ['F', 'D'], '-2': ['B♭', 'G'], '-3': ['E♭', 'C'], '-4': ['A♭', 'F'], '-5': ['D♭', 'B♭'], '-6': ['G♭', 'E♭'], '-7': ['C♭', 'A♭'] };
const TONIC = (k) => (((k * 7) % 12) + 12) % 12;

export function study(song, extra = []) {
  const spq = song.spq || 0.6, notes = song.notes, key = song.key ?? guessKey(notes), spots = [];
  const last = notes[notes.length - 1], end = notes.filter((n) => n.t > last.t - 0.05).reduce((a, n) => (n.midi < a.midi ? n : a), last), minor = end.midi % 12 === (TONIC(key) + 9) % 12;
  const len = Math.max(...notes.map((n) => n.t + n.d)); let bars = song.bars?.length ? [...song.bars] : null;
  if (!bars) { bars = []; const qs = Math.max(...notes.map((n) => (n.q ?? n.t / spq) + 0.01)); for (let q = 0; q < qs; q += song.bar || 4) bars.push(q); }
  const steps = bars.slice(1).map((b, i) => b - bars[i]), usual = song.bar || steps.sort((a, b) => a - b)[steps.length >> 1] || 4;
  const barOf = (n) => { const q = (n.q ?? n.t / spq) + 0.02; let i = bars.findIndex((b) => b > q); return (i < 0 ? bars.length : i) - 1; };
  const add = (id, a, b, hand) => { const same = spots.find((s) => s.id === id && s.hand === hand && a.t <= s.t1 + 0.9 * usual * spq); if (same) { same.t1 = Math.max(same.t1, b.t + b.d); same.b1 = Math.max(same.b1, barOf(b)); same.n++; } else spots.push({ id, hand, t0: a.t, t1: b.t + b.d, b0: barOf(a), b1: barOf(b), n: 1 }); };

  for (const hand of ['R', 'L']) {
    const ev = []; for (const n of notes) { if (n.hand !== hand) continue; const e = ev[ev.length - 1]; if (e && n.t - e.t < 0.03) e.notes.push(n); else ev.push({ t: n.t, notes: [n] }); }
    const one = (e) => e && e.notes.length === 1 && e.notes[0], gap = (i) => (ev[i + 1] ? ev[i + 1].t - ev[i].t : 9);
    // a stretch of single notes for which every neighbouring pair passes the test
    const runs = (id, min, ok) => { for (let i = 0; i < ev.length;) { let j = i; while (one(ev[j]) && one(ev[j + 1]) && ok(one(ev[j + 1]).midi - one(ev[j]).midi, gap(j), j, i)) j++; if (j - i + 1 >= min) add(id, one(ev[i]), one(ev[j]), hand); i = Math.max(i + 1, j); } };
    const way = (j, i) => Math.sign(one(ev[i + 1]).midi - one(ev[i]).midi), even = (j, i) => Math.abs(gap(j) - gap(i)) < 0.04 + gap(i) * 0.12;
    if (song.tech !== 'roll') runs('gliss', 9, (d, g, j, i) => Math.abs(d) <= 2 && d && Math.sign(d) === way(j, i) && g < 0.2 && one(ev[j + 1]).free | one(ev[j]).free);
    runs('scale', 6, (d, g, j, i) => Math.abs(d) <= 2 && d && Math.sign(d) === way(j, i) && even(j, i) && g < 1.2);
    runs('repeat', 3, (d, g) => d === 0 && g < 0.9);
    runs('roll', 3, (d, g) => d >= 3 && g < 0.12);
    runs('broken', 3, (d, g, j, i) => Math.abs(d) >= 3 && Math.abs(d) <= 9 && Math.sign(d) === way(j, i) && even(j, i) && g < 1.1 && g >= 0.12);
    runs('trill', 6, (d, g, j, i) => d && Math.abs(d) <= 2 && g < 0.28 && one(ev[j]).midi === one(ev[i + ((j - i) % 2)]).midi && one(ev[j + 1]).midi === one(ev[i + ((j + 1 - i) % 2)]).midi);
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i], [a, b, c, d] = [0, 1, 2, 3].map((k) => one(ev[i + k])), n0 = e.notes[0], sorted = e.notes.map((n) => n.midi).sort((x, y) => x - y);
      if (hand === 'L' && a && b && c && d && b.midi === d.midi && a.midi < c.midi && c.midi < b.midi && even(i + 1, i) && even(i + 2, i)) add('alberti', a, d, hand);
      if (e.notes.length >= 3) add('chords', n0, n0, hand);
      else if (e.notes.length === 2) add(sorted[1] - sorted[0] === 12 ? 'octaves' : 'pairs', n0, n0, hand);
      if (a && b && gap(i) < 0.16 && a.d < 0.18 && Math.abs(a.midi - b.midi) <= 2 && gap(i + 1) > gap(i) * 2.5) { const p = one(ev[i - 1]); if (p && p.midi === b.midi && gap(i - 1) < 0.2) add('mordent', p, b, hand); else if (!(c && c.midi === a.midi && gap(i + 1) < 0.2)) add('grace', a, b, hand); }
      if (i && hand === 'L' && gap(i - 1) < 1.1) { const from = Math.min(...ev[i - 1].notes.map((n) => n.midi)); if (sorted[0] - from >= 12 || from - sorted[0] >= 12) add('jumps', ev[i - 1].notes[0], n0, hand); }
      if (hand === 'L' && Math.abs(usual - 3) < 0.05 && one(e) && ev[i + 2] && ev[i + 1].notes.length > 1 && ev[i + 2].notes.length > 1 && sorted[0] < ev[i + 1].notes[0].midi && Math.abs(gap(i) - spq) < 0.1) add('waltz', n0, ev[i + 2].notes[0], hand);
      if (n0.l !== undefined && ev[i + 1]) {
        const r = gap(i) / spq, r2 = gap(i + 1) / spq, off = ((n0.q % 1) + 1) % 1;
        if (Math.abs(n0.l - r) < 0.06 && Math.abs(r - 1.5) < 0.06 && Math.abs(r2 - 0.5) < 0.06) add('dotted', n0, ev[i + 1].notes[0], hand);
        if (Math.abs(n0.l - r) < 0.04 && Math.abs(r - 0.75) < 0.04 && Math.abs(r2 - 0.25) < 0.04) add('dotted', n0, ev[i + 1].notes[0], hand);
        if (Math.abs(r - 1 / 3) < 0.02 && Math.abs(r2 - 1 / 3) < 0.02 && off < 0.05) add('triplets', n0, (ev[i + 2] || ev[i + 1]).notes[0], hand);
        if (hand === 'R' && usual !== 1.5 && Math.abs(off - 0.5) < 0.05 && r >= 0.95) add('syncopation', n0, n0, hand);
      }
      for (const n of e.notes) if (n.m) { const mark = { '.': 'staccato', t: 'trill', m: 'mordent', a: 'roll', g: 'gliss' }; for (const ch of n.m) if (mark[ch]) add(mark[ch], n, n, hand); }
    }
    let open = null; for (const n of notes) { if (n.hand !== hand || !n.m) continue; if (n.m.includes('e') && open) { add(ev.filter((e) => e.t >= open.t - 0.01 && e.t <= n.t + 0.01).length <= 2 ? 'slur' : 'legato', open, n, hand); open = null; } if (n.m.includes('s')) open = n; }
  }
  const first = notes.find((n) => n.hand === 'R'), q0 = first && (first.q ?? first.t / spq); if (first && q0 > bars[barOf(first)] + usual * 0.4) add('upbeat', first, first, 'R');

  const NEED = { chords: 2, pairs: 2, octaves: 2, dotted: 2, repeat: 1, syncopation: 2, jumps: 2, waltz: 2, staccato: 2, triplets: 1 }, found = new Map();
  for (const s of spots.sort((a, b) => a.t0 - b.t0)) { const f = found.get(s.id) || { id: s.id, ...INFO[s.id], spots: [], n: 0 }; f.spots.push(s); f.n += s.n; found.set(s.id, f); }
  const list = [...found.values()].filter((f) => f.n >= (NEED[f.id] || 1) && !(f.id === 'pairs' && found.get('waltz')?.n >= 2)), top = Math.min(...[song.tech].map((t) => list.findIndex((f) => f.id === t)).filter((i) => i >= 0), 99);
  if (top < 99) list.unshift(...list.splice(top, 1));
  for (const id of extra) if (!found.has(id)) list.push({ id, ...INFO[id], spots: [], n: 0 });
  const time = { 4: '4/4', 3: '3/4', 2: '2/4', 1.5: '3/8', 6: '3/2', 2.5: '5/8', 5: '5/4', 3.5: '7/8' }[Math.round(usual * 2) / 2] || `${+usual.toFixed(2)} beats`;
  // the bar with the most notes per second is usually the hardest
  const load = bars.map((_, b) => notes.filter((n) => barOf(n) === b).length), hard = load.indexOf(Math.max(...load));
  return { key: `${KEYS[key]?.[minor ? 1 : 0] || 'C'} ${minor ? 'minor' : 'major'}`, signs: key ? `${Math.abs(key)} ${key > 0 ? 'sharp' : 'flat'}${Math.abs(key) > 1 ? 's' : ''}` : 'no sharps or flats', time, bars: bars.length, hard, waltz: (found.get('waltz')?.n || 0) >= 2, len, list,
    span: (b0, b1) => { const inside = notes.filter((n) => barOf(n) >= b0 && barOf(n) <= b1); return { a: inside[0].t, b: inside[inside.length - 1].t + 0.05 }; },
    at: (t, hands) => { let best = null; for (const f of list) for (const s of f.spots) if (hands.includes(s.hand) && t >= s.t0 - 0.6 && t <= s.t1 && (!best || s.t0 > best.s.t0)) best = { f, s }; return best; } };
}
