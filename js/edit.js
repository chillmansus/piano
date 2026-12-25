// Changes to the notes of a song: pitch, length, place, adding and deleting. No screen code here.
// Times are counted in quarters (q, l) from the start; seconds (t, d) follow the song's own tempo.
import { spell, pitchAt } from './staff.js';
const NEAR = 0.02, near = (a, b) => Math.abs(a - b) < NEAR;
export const LENGTHS = [4, 2, 1, 0.5, 0.25, 0.125];

// Every note gets a place and length in quarters, and the song gets bar lines, exactly as the sheet view draws them.
export function prepare(song) {
  const spq = song.spq || 0.6; for (const n of song.notes) if (!n.l) { n.q = n.t / spq; n.l = Math.max(0.05, n.d / spq); }
  if (!song.bars?.length) { const end = Math.max(1, ...song.notes.map((n) => n.q + n.l)); song.bars = []; for (let q = 0; q < end - 0.05; q += song.bar || 4) song.bars.push(q); }
  return song;
}
const endOf = (song, i) => song.bars[i + 1] ?? Math.max(song.bars[i] + (song.end || (i ? song.bars[i] - song.bars[i - 1] : song.bar || 4)), ...song.notes.filter((n) => n.q >= song.bars[i] - NEAR).map((n) => n.q + 0.01));
export const span = (song, i) => [song.bars[i], endOf(song, i)];
export const barOf = (song, q) => { let i = song.bars.length - 1; while (i > 0 && song.bars[i] > q + NEAR) i--; return i; };
export const inBar = (song, i) => { const [a, b] = span(song, i); return song.notes.filter((n) => n.q > a - NEAR && n.q < b - NEAR); };
export const chordOf = (song, n) => song.notes.filter((o) => o.hand === n.hand && near(o.q, n.q) && near(o.l, n.l));

function clock(song) { // quarters to seconds, following the notes that are already there
  const spq = song.spq || 0.6, p = []; for (const n of [...song.notes].sort((a, b) => a.q - b.q)) if (!p.length || n.q > p.at(-1)[0] + 1e-4) p.push([n.q, n.t]);
  const pace = (i) => { const [a, b] = [p[i], p[i + 1]], v = a && b ? (b[1] - a[1]) / (b[0] - a[0]) : spq; return v > 0.02 ? v : spq; };
  const at = (q) => { if (!p.length) return q * spq; if (q <= p[0][0]) return p[0][1] - (p[0][0] - q) * pace(0); let i = 0; while (i < p.length - 1 && p[i + 1][0] <= q) i++; return p[i][1] + (q - p[i][0]) * pace(Math.min(i, Math.max(0, p.length - 2))); };
  return { at, pace: (q) => at(q + 0.01) / 0.01 - at(q) / 0.01 };
}
function tidy(song) {
  const first = Math.min(...song.notes.map((n) => n.t)); if (first < 0) for (const n of song.notes) n.t -= first;
  song.notes.sort((a, b) => a.t - b.t || a.midi - b.midi); for (const n of song.notes) delete n.f; // finger numbers are worked out again
}
const no = (why) => ({ ok: false, why }), yes = (song, note, more) => { tidy(song); return { ok: true, note, ...more }; };
const FULL = 'There is no room left in this bar. Make another note shorter first, or give the bar more beats.', TWICE = 'That note is already there.';
const taken = (song, n, q, midi, hand, but = []) => song.notes.some((o) => o !== n && !but.includes(o) && o.hand === hand && o.midi === midi && near(o.q, q));
const later = (song, n, but) => { const [, end] = span(song, barOf(song, n.q)); return song.notes.filter((o) => o.hand === n.hand && o.q > n.q + NEAR && o.q < end - NEAR && !but.includes(o)).sort((a, b) => a.q - b.q); };
const shift = (list, by, time) => { for (const o of list) { o.q += by; o.t = time.at(o.q); } };

export function setPitch(song, n, midi) {
  if (midi < 21 || midi > 108) return no('A piano has no such key.'); if (taken(song, n, n.q, midi, n.hand)) return no(TWICE);
  n.midi = midi; return yes(song, n);
}
export function setHand(song, n) { const hand = n.hand === 'L' ? 'R' : 'L'; if (taken(song, n, n.q, n.midi, hand)) return no(TWICE); n.hand = hand; return yes(song, n); }

// push: notes that follow in the same hand make room, or close the gap
export function setLength(song, n, l, push = true) {
  const time = clock(song), chord = chordOf(song, n), old = n.l, next = later(song, n, chord), [, end] = span(song, barOf(song, n.q)), first = next[0]?.q; let by = 0;
  if (push && next.length && first > n.q + old - NEAR) by = l > old ? Math.max(0, n.q + l - first) : near(first, n.q + old) ? l - old : 0;
  if (by > 0 && next.at(-1).q + by > end - NEAR) return no(FULL);
  for (const o of chord) { o.d *= l / o.l; o.l = l; } if (by) shift(next, by, time); return yes(song, n);
}
// to the next place where something starts, in either hand, or to the next half or quarter beat
export function move(song, n, dir, push = true) {
  const time = clock(song), chord = chordOf(song, n), [a, end] = span(song, barOf(song, n.q)), next = push ? later(song, n, chord) : [], mine = [...chord, ...next], others = inBar(song, barOf(song, n.q)).filter((o) => !mine.includes(o));
  const step = [...others, ...chord].some((o) => o.l < 0.24) ? 0.125 : 0.25, grid = []; for (let q = a; q < end - NEAR; q += step) grid.push(q); for (const o of others) grid.push(o.q, o.q + o.l);
  const to = grid.filter((q) => q > a - NEAR && q < end - NEAR && (dir > 0 ? q > n.q + NEAR : q < n.q - NEAR)).sort((x, y) => dir * (x - y))[0]; if (to === undefined) return no(dir > 0 ? 'This is the end of the bar.' : 'This is the start of the bar.');
  const by = to - n.q; if (next.length && next.at(-1).q + by > end - NEAR) return no(FULL); if (chord.some((o) => taken(song, o, o.q + by, o.midi, o.hand, mine))) return no(TWICE);
  shift(mine, by, time); return yes(song, n);
}
export function remove(song, n, push = true) {
  if (song.notes.length < 2) return no('A song needs at least one note.');
  const time = clock(song), alone = !song.notes.some((o) => o !== n && o.hand === n.hand && near(o.q, n.q)), next = push && alone ? later(song, n, [n]) : [], by = next.length && near(next[0].q, n.q + n.l) ? -n.l : 0;
  song.notes.splice(song.notes.indexOf(n), 1); if (by) shift(next, by, time); return yes(song, null);
}
// A new note. Notes that would sound over it move later when there is room; loose: add it even when there is none.
// apart: it does not join a note that starts at the same moment, that one moves on too
export function insert(song, { q, l, midi, hand, at, apart }, push = true, loose = false) {
  const time = clock(song), [a, end] = span(song, barOf(song, q)); if (q > end - NEAR || q < a - NEAR) return no(FULL);
  while (!apart && taken(song, null, q, midi, hand)) { if (++midi > 108) return no(TWICE); }
  const here = song.notes.filter((o) => o.hand === hand && near(o.q, q)), joins = here.length && !apart, n = { midi, hand, q, l, t: time.at(q), d: l * time.pace(q) * 0.95, ...(at && { at }) }, next = push && !joins ? [...here, ...later(song, n, here)] : [], by = next.length ? Math.max(0, q + l - next[0].q) : 0; let tight = false;
  if (by > NEAR && next.at(-1).q + by > end - NEAR) { if (!loose) return no(FULL); tight = true; } else if (by > NEAR) shift(next, by, time);
  const like = song.notes.filter((o) => o.v).sort((a, b) => Math.abs(a.q - q) - Math.abs(b.q - q))[0]; if (like) n.v = like.v; // as loud as the notes around it
  song.notes.push(n); return yes(song, n, { tight });
}
export function addBeside(song, n, where, push = true) {
  if (where === 'same') return insert(song, { q: n.q, l: n.l, midi: n.midi + 3, hand: n.hand }, push);
  if (where === 'after') { if (n.q + n.l > span(song, barOf(song, n.q))[1] - NEAR) return no(FULL); if (!push && song.notes.some((o) => o.hand === n.hand && near(o.q, n.q + n.l))) return no('Another note starts there. Turn on "Later notes move too" to make room.'); return insert(song, { q: n.q + n.l, l: n.l, midi: n.midi, hand: n.hand, apart: push }, push); }
  const [a, end] = span(song, barOf(song, n.q)), before = Math.max(a, ...song.notes.filter((o) => o.hand === n.hand && o.q > a - NEAR && o.q < n.q - NEAR).map((o) => o.q + o.l)); if (n.q - before > n.l - NEAR) return insert(song, { q: n.q - n.l, l: n.l, midi: n.midi, hand: n.hand }, push);
  const time = clock(song), here = song.notes.filter((o) => o.hand === n.hand && near(o.q, n.q)), rest = [...here, ...later(song, n, here)], q = n.q; if (Math.max(...rest.map((o) => o.q)) + n.l > end - NEAR) return no(FULL);
  shift(rest, n.l, time); return insert(song, { q, l: n.l, midi: n.midi, hand: n.hand }, false);
}
export function addToBar(song, i, key = 0) { // nothing is chosen: the first empty hand, else after the last note
  const [a, end] = span(song, i), list = inBar(song, i); for (const hand of ['R', 'L']) if (!list.some((n) => n.hand === hand && near(n.q, a))) { const first = Math.min(end, ...list.filter((n) => n.hand === hand).map((n) => n.q)); return insert(song, { q: a, l: LENGTHS.find((v) => v <= Math.min(1, first - a) + NEAR) || 0.125, midi: hand === 'R' ? 72 : 48, hand }, false); }
  const last = list.filter((n) => n.hand === 'R').sort((x, y) => y.q - x.q)[0]; return last.q + last.l > end - NEAR ? no(FULL) : insert(song, { q: last.q + last.l, l: last.l, midi: last.midi, hand: 'R' }, false);
}
export function setBeats(song, i, len) { // a longer or shorter bar moves everything after it
  const [a, end] = span(song, i), by = len - (end - a), time = clock(song); if (len < 0.5 || len > 16) return no('A bar has between half a beat and 16 beats.');
  if (inBar(song, i).some((n) => n.q > a + len - NEAR)) return no('A note starts in that last beat. Move or delete it first.');
  if (i === song.bars.length - 1) { song.end = len; return yes(song, null); } const dt = by * time.pace(end - 0.02);
  for (const n of song.notes) if (n.q > end - NEAR) { n.q += by; n.t += dt; } for (let j = i + 1; j < song.bars.length; j++) song.bars[j] += by; for (const s of song.signs || []) if (s.q > end - NEAR) s.q += by; return yes(song, null);
}

// Where a tap on the picture belongs. box: the bar on the page [page, x0, y0, x1, y1, space, top line, bottom line]; w and h: size of the page
export function placeFor(song, i, box, x, y, w, h, key) {
  const S = (box[5] * h) / 1e4, X = (v) => (v * w) / 1e4, Y = (v) => (v * h) / 1e4, top = Y(box[6]), low = Y(box[7]) - 4 * S, two = low - top > 3 * S, hand = two && y > (top + 4 * S + low) / 2 ? 'L' : 'R';
  const seen = inBar(song, i).filter((n) => n.at?.[0] === box[0]).map((n) => ({ n, x: X(n.at[1]), y: Y(n.at[2]) })), own = seen.filter((s) => s.n.hand === hand), half = S / 2;
  // the notes around it say which line is which; most of them must agree, because one with a sharp or flat may be written on another line
  const around = own.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x)), plain = around.filter((s) => pitchAt(spell(s.n.midi, key).step, key) === s.n.midi), votes = (plain.length ? plain : around).slice(0, 5).map((s) => spell(s.n.midi, key).step + Math.round((s.y - y) / half)), count = (v) => votes.filter((o) => o === v).length;
  const step = votes.length ? votes.reduce((a, b) => (count(b) > count(a) ? b : a)) : (hand === 'L' ? 26 : 38) - Math.round((y - (hand === 'L' ? low : top)) / half);
  const col = seen.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0], at = [box[0], Math.round((x / w) * 1e4), Math.round((y / h) * 1e4)], [a, end] = span(song, i);
  const gap = (q) => { const next = Math.min(end, ...inBar(song, i).filter((n) => n.hand === hand && n.q > q + NEAR).map((n) => n.q)); return LENGTHS.find((v) => v <= Math.min(1, next - q) + NEAR) || 0.125; };
  const twin = own.filter((s) => Math.abs(s.y - y) < 0.3 * S && s.x < x).sort((a, b) => b.x - a.x)[0], said = twin && { midi: twin.n.midi }; // a sharp or flat lasts until the end of the bar
  if (col && Math.abs(col.x - x) < 0.9 * S) { const same = own.find((s) => near(s.n.q, col.n.q)); return { q: col.n.q, l: same ? same.n.l : gap(col.n.q), hand, step, at, ...said }; }
  const prev = own.filter((s) => s.x < x).sort((p, q) => q.x - p.x || q.n.q - p.n.q)[0]; if (prev) { const q = prev.n.q + prev.n.l, free = gap(q); return q > end - NEAR ? { q: (prev.n.q + end) / 2, l: gap((prev.n.q + end) / 2), hand, step, at, ...said } : { q, l: inBar(song, i).some((n) => n.hand === hand && near(n.q, q)) ? prev.n.l : Math.min(free, 1), hand, step, at, ...said }; }
  return { q: a, l: own.length ? gap(a) : 1, hand, step, at, ...said };
}
export const beatWords = (v) => { const n = Math.floor(v + 0.01), r = v - n, f = [[0.25, '¼'], [0.5, '½'], [0.75, '¾'], [1 / 3, '⅓'], [2 / 3, '⅔']].find(([x]) => near(x, r))?.[1] || (r > NEAR ? ` ${r.toFixed(2).slice(1)}` : ''); return `${n || !f ? n : ''}${f}`; };
