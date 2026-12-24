// Keeps score when the song does not wait: which notes came, and how early or late.
// How far above a note its own overtones lie. By ear, a key played there at the same moment cannot be told apart.
export const OVERTONES = [12, 19, 24, 28, 31, 34, 36];
export const EVEN = 110, NEAR = 220; // milliseconds that still count as on time, and as nearly on time

export function createJudge(notes, { lag = 0, lenient = false, ear = false } = {}) { // lag: how long this device takes to notice a note
  const list = notes.map((n) => ({ n, at: null, state: '' })), devs = []; let from = 0;
  const near = (t, reach) => list.slice(from).filter((x) => !x.state && Math.abs(x.n.t - t) <= reach);
  return {
    list, devs, of: new Map(list.map((x) => [x.n, x])), get lag() { return lag; },
    wanted: (t, reach) => new Set(near(t, reach).map((x) => x.n.midi)),
    // t: song time when the note was heard, v: speed. Gives { x, dev } or null when no such note was near.
    hit(midi, t, v) {
      const best = near(t - (lag / 1000) * v, 0.42 * Math.max(0.6, v)).filter((x) => x.n.midi === midi).sort((a, b) => Math.abs(a.n.t - t) - Math.abs(b.n.t - t))[0]; if (!best) return null;
      const raw = ((t - best.n.t) / v) * 1000, dev = raw - lag, a = Math.abs(dev); devs.push(raw); best.dev = dev; best.raw = raw; best.state = a <= EVEN ? 'good' : a <= NEAR ? (dev < 0 ? 'early' : 'late') : dev < 0 ? 'very early' : 'very late'; return best;
    },
    // Notes whose time is over. Call it every frame; gives the ones just missed.
    pass(t, v) { const gone = []; while (from < list.length && list[from].n.t < t - (0.42 + lag / 1000) * Math.max(0.6, v)) { const x = list[from++]; if (x.state) continue; if (ear && list.some((y) => y.dev !== undefined && Math.abs(y.n.t - x.n.t) < 0.03 && OVERTONES.includes(x.n.midi - y.n.midi))) { x.state = 'unsure'; continue; } x.state = 'missed'; gone.push(x); } return gone; },
    result(done = Infinity) {
      const seen = list.filter((x) => x.state && x.state !== 'unsure' && x.n.t <= done), hit = seen.filter((x) => x.state !== 'missed'), raws = hit.map((x) => x.raw).sort((a, b) => a - b), mid = raws.length ? raws[raws.length >> 1] : 0;
      // microphones and speakers add a steady delay, so timing is judged around the player's own middle, within reason
      const learned = raws.length >= 8 ? Math.max(-40, Math.min(260, lag + Math.max(-120, Math.min(120, mid - lag)))) : lag; let pts = 0, early = 0, late = 0, off = 0; const bad = new Set();
      for (const x of seen) { if (x.state === 'missed') { bad.add(x.n); continue; } const d = x.raw - learned, a = Math.abs(d); off += a; if (a <= EVEN) pts += 1; else { if (a <= NEAR) pts += 0.6; else { pts += 0.2; bad.add(x.n); } if (d < 0) early++; else late++; } }
      let chordSlack = 0; if (lenient) { const by = new Map(); for (const x of seen) { const k = x.n.t.toFixed(2); (by.get(k) || by.set(k, []).get(k)).push(x); } for (const g of by.values()) if (g.length >= 3) { const m = g.filter((x) => x.state === 'missed'); if (m.length) { chordSlack++; bad.delete(m[0].n); } } }
      const n = seen.length || 1; return { score: Math.round((100 * Math.min(n, pts + chordSlack)) / n), notes: seen.length, missed: Math.max(0, seen.length - hit.length - chordSlack), early, late, spread: hit.length ? Math.round(off / hit.length) : 0, lag: learned, bad };
    },
  };
}
// Clicks of the metronome between two song times: [{ t, strong }]. bars: song times of the bar lines, per: beats in each bar.
export function beats(bars, per, from, to) {
  const out = [], first = bars[1] - bars[0] || 2, before = Math.ceil(Math.max(0, bars[0] - from) / first) + 1;
  for (let b = -before; b < bars.length - 1; b++) { const a = b < 0 ? bars[0] + b * first : bars[b], len = b < 0 ? first : bars[b + 1] - bars[b], n = b < 0 ? per[0] : per[b]; if (a > to) break; for (let i = 0; i < n; i++) { const t = a + (len * i) / n; if (t >= from && t < to) out.push({ t, strong: i === 0 }); } }
  return out;
}
