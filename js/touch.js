// How hard each note is played. n.p runs from 0 (a whisper) to 1 (as loud as it goes); PLAIN is an ordinary, middle touch.
// Files that carry the real strength (n.v) are followed. Other songs get the touch a musician would add on their own.
export const PLAIN = 0.6;
export const LEVELS = { pppp: 0.16, ppp: 0.2, pp: 0.28, p: 0.4, mp: 0.51, mf: 0.62, f: 0.76, ff: 0.88, fff: 0.96, ffff: 1 };
const clamp = (v) => Math.min(0.98, Math.max(0.16, v));

// bars: song times of the bar lines, per: counts in each bar
export function addTouch(notes, bars, per) {
  const kinds = new Set(notes.map((n) => n.v)), told = notes.every((n) => n.v > 0), marks = notes.some((n) => n.m?.includes('>'));
  // a recorded performance has many strengths and needs little help, written p and f only set the level
  const real = told && kinds.size > 8 && !marks, k = real ? 0.15 : told && kinds.size > 1 ? 0.75 : 1, level = told && kinds.size > 1;
  const at = new Map(); for (const n of notes) { const key = `${Math.round(n.t * 25)}${n.hand}`; (at.get(key) || at.set(key, []).get(key)).push(n); }
  const right = notes.filter((n) => n.hand === 'R'), tune = right.length ? right : notes, mean = tune.reduce((a, n) => a + n.midi, 0) / tune.length, last = Math.max(...notes.map((n) => n.t));
  let b = 0;
  for (const n of [...notes].sort((x, y) => x.t - y.t)) {
    while (b < bars.length - 2 && bars[b + 1] <= n.t + 0.03) b++;
    const len = bars[b + 1] - bars[b] || 1, count = per[b] || 4, pos = Math.max(0, ((n.t - bars[b]) / len) * count), i = Math.round(pos), on = Math.abs(pos - i) < 0.13;
    const mates = at.get(`${Math.round(n.t * 25)}${n.hand}`), top = mates.every((o) => o.midi <= n.midi), low = mates.every((o) => o.midi >= n.midi), left = n.hand === 'L' && right.length > 0;
    let v = !on ? -0.07 : i % count === 0 ? 0.08 : count % 2 === 0 && i === count / 2 ? 0.02 : -0.03; // the beat: strong, weak, in between
    if (left) v = v * 1.2 - (low ? 0.07 : 0.13); else v += top ? 0.04 : -0.07; // the tune sings, the rest stays under it
    if (!left) v += Math.max(-0.05, Math.min(0.05, (n.midi - mean) * 0.006)); // tunes grow as they climb
    const x = ((b % 4) + pos / count) / 4; v += (x < 0.62 ? x / 0.62 : (1 - x) / 0.38) * 0.1 - 0.05; // four bars swell and settle
    if (n.m?.includes('e')) v -= 0.05; // the end of a slur is lifted off
    if (n.t > last - 0.05 && notes.length > 12) v -= 0.06;
    n.p = clamp((level ? n.v : PLAIN) + v * k + (n.m?.includes('>') ? 0.12 : 0));
  }
  // loudness over time, for the band on the sheet
  const flow = []; for (const n of [...notes].sort((x, y) => x.t - y.t)) { const f = flow.at(-1); if (f && n.t - f.t < 0.04) f.p = Math.max(f.p, n.p); else flow.push({ t: n.t, p: n.p }); }
  return flow;
}
// Velocities from a MIDI file, moved so that the usual strength of the piece is the plain touch.
export function fromVelocity(notes) {
  const sorted = notes.map((n) => n.v).sort((a, b) => a - b), mid = sorted[sorted.length >> 1];
  if (sorted.at(-1) - sorted[0] < 4) { for (const n of notes) delete n.v; return notes; } // everything the same: nobody played this
  for (const n of notes) n.v = Math.round(clamp(PLAIN + (n.v - mid) / 110) * 100) / 100;
  return notes;
}
