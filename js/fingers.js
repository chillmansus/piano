// Suggests a finger (1 thumb .. 5 little finger) for every note, by finding the cheapest way through the song for each hand.
// The comfortable reach between two fingers follows Parncutt et al. (1997), in half steps for the right hand.
const SPAN = { 12: [-5, -3, 1, 5, 8, 10], 13: [-4, -2, 3, 7, 10, 12], 14: [-3, -1, 5, 9, 12, 14], 15: [-1, 1, 7, 10, 13, 15], 23: [1, 1, 1, 2, 3, 5], 24: [1, 1, 3, 4, 5, 7], 25: [2, 2, 5, 6, 8, 10], 34: [1, 1, 1, 2, 2, 4], 35: [1, 1, 3, 4, 5, 7], 45: [1, 1, 1, 2, 3, 5] };
const REST = [0, 0, 2, 4, 5, 7], black = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
const SETS = [null, [], [], [], [], []].map((_, k) => { const out = []; for (let b = 0; b < 32; b++) { const s = [1, 2, 3, 4, 5].filter((f) => b & (1 << (f - 1))); if (s.length === k) out.push(s); } return out; });

function reach(f, g, d) { // d: how far finger g lies above finger f
  if (f > g) return reach(g, f, -d);
  const [a, b, c, x, y, z] = SPAN[f * 10 + g];
  return Math.max(0, c - d) + Math.max(0, d - x) + 2 * (Math.max(0, b - d) + Math.max(0, d - y)) + 8 * (Math.max(0, a - d) + Math.max(0, d - z));
}
const place = (ps, fs) => ps.reduce((v, p, i) => v + p - REST[fs[i]], 0) / ps.length;

export function fingerHand(events, left) { // events: [{ t, notes: [midi] }] in order; gives a list of fingers per event, matching its notes
  const E = events.map((e) => { const order = e.notes.map((m, i) => i).sort((a, b) => (left ? e.notes[b] - e.notes[a] : e.notes[a] - e.notes[b])); return { t: e.t, order, real: order.map((i) => e.notes[i]), ps: order.map((i) => (left ? -e.notes[i] : e.notes[i])) }; });
  const own = (e, fs) => { // cost of the hand shape itself
    let c = 0; e.real.forEach((m, i) => { const f = fs[i]; if (black(m)) c += f === 1 ? 2.2 : f === 5 ? 1.2 : 0; if (f === 4) c += 0.45; if (f === 5 && fs.length === 1) c += 0.35; });
    for (let i = 1; i < fs.length; i++) c += 1.2 * reach(fs[i - 1], fs[i], e.ps[i] - e.ps[i - 1]); if (fs.length > 2) c += 0.6 * reach(fs[0], fs[fs.length - 1], e.ps[fs.length - 1] - e.ps[0]); return c;
  };
  const move = (a, fa, b, fb) => {
    const ease = Math.min(1, 0.45 / Math.max(0.1, b.t - a.t)); let c = 0; // with time to spare the hand can simply be lifted
    if (fa.length === 1 && fb.length === 1) {
      const d = b.ps[0] - a.ps[0], f = fa[0], g = fb[0];
      if (d === 0) return f === g ? 0 : 1.6;
      if (f === g) c = 5 + Math.abs(d) * 0.4;
      else {
        c = reach(f, g, d); const cross = (f < g) !== (d > 0); // passing under or over the thumb
        if (cross) c = Math.min(f, g) === 1 && Math.abs(d) <= 5 ? 1.6 + (Math.max(f, g) === 5 ? 6 : Math.max(f, g) === 2 ? 0.5 : 0) + (black(f === 1 ? a.real[0] : b.real[0]) ? 3 : 0) + (Math.abs(d) - 1) * 0.3 + Math.max(0, Math.abs(d) - 2) * 0.3 : c + 8;
        else if ((f === 3 && g === 4) || (f === 4 && g === 3)) c += 0.3;
      }
    } else for (let i = 0; i < b.ps.length; i++) { const j = a.ps.indexOf(b.ps[i]); if (j >= 0) c += fa[j] === fb[i] ? -0.4 : 1.2; }
    return Math.min(14, c + 0.32 * Math.abs(place(b.ps, fb) - place(a.ps, fa))) * (0.35 + 0.65 * ease);
  };
  let best = []; const back = [];
  E.forEach((e, i) => {
    const want = events[i].fix, sets = e.ps.length === 1 && want ? [[want]] : SETS[Math.min(5, e.ps.length)], ev = e.ps.length > 5 ? { ...e, ps: e.ps.slice(0, 5), real: e.real.slice(0, 5) } : e; e.use = ev; e.sets = sets;
    const next = [], from = [];
    sets.forEach((fs, k) => { const c0 = own(ev, fs); if (!i) { next[k] = c0; return; } let lo = Infinity, at = 0; E[i - 1].sets.forEach((fp, j) => { const c = best[j] + move(E[i - 1].use, fp, ev, fs); if (c < lo) { lo = c; at = j; } }); next[k] = lo + c0; from[k] = at; });
    best = next; back.push(from);
  });
  let k = best.indexOf(Math.min(...best)); const out = [];
  for (let i = E.length - 1; i >= 0; i--) { const fs = E[i].sets[k], row = []; E[i].order.forEach((n, j) => { row[n] = fs[j] || 0; }); out[i] = row; k = back[i][k]; }
  // low, high, middle: when the thumb has just played, the middle note feels best with the finger that fits the low one
  for (let i = 2; i < E.length; i++) { const [a, b, c] = [E[i - 2], E[i - 1], E[i]]; if (events[i].fix || a.ps.length + b.ps.length + c.ps.length !== 3) continue; const f = out[i - 2][0], d = Math.abs(c.ps[0] - a.ps[0]); if (out[i - 1][0] === 1 && f === 5 && out[i][0] === 2 && d && reach(3, 5, d) < reach(2, 5, d) && reach(1, 3, Math.abs(c.ps[0] - b.ps[0])) < 1) out[i][0] = 3; }
  return out;
}
// Writes note.f. Numbers printed in the file (note.fp) win over the suggestion.
export function addFingers(song) {
  for (const hand of ['R', 'L']) {
    const ev = []; for (const n of song.notes) { if (n.hand !== hand) continue; const e = ev[ev.length - 1]; if (e && n.t - e.t < 0.03) { e.notes.push(n.midi); e.own.push(n); } else ev.push({ t: n.t, notes: [n.midi], own: [n] }); }
    if (!ev.length) continue; for (const e of ev) if (e.own.length === 1) e.fix = e.own[0].fp; const f = fingerHand(ev, hand === 'L'); ev.forEach((e, i) => e.own.forEach((n, j) => { n.f = n.fp || f[i][j]; }));
  }
  return song;
}
