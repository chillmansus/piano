// Checks the note editor's rules, first by hand and then with thousands of random changes. node edit.mjs
import assert from 'node:assert/strict';
import { prepare, setPitch, setHand, setLength, move, remove, insert, addBeside, addToBar, setBeats, inBar, span, barOf, placeFor, beatWords } from '../js/edit.js';
import { spell, pitchAt, engrave } from '../js/staff.js';
const ok = (s) => console.log('ok', s), N = (midi, q, l, hand = 'R') => ({ midi, q, l, t: q * 0.5, d: l * 0.5 * 0.95, hand });
const song = () => ({ spq: 0.5, bar: 4, key: 0, bars: [0, 4, 8], notes: [N(60, 0, 1), N(64, 0, 1), N(62, 1, 1), N(64, 2, 1), N(65, 3, 1), N(48, 0, 4, 'L'), N(67, 4, 4), N(43, 4, 4, 'L'), N(72, 8, 4)] });
const qs = (s, hand = 'R', i = 0) => inBar(s, i).filter((n) => n.hand === hand).map((n) => `${n.midi}@${+n.q.toFixed(3)}:${+n.l.toFixed(3)}`).join(' ');
let s = song(), n = s.notes[0];
assert(setPitch(s, n, 61).ok && n.midi === 61); assert(!setPitch(s, n, 64).ok); ok('pitch, and never the same note twice');
s = song(); n = s.notes.find((x) => x.midi === 62); assert(setLength(s, n, 0.5).ok); assert.equal(qs(s), '60@0:1 64@0:1 62@1:0.5 64@1.5:1 65@2.5:1'); assert(setLength(s, n, 1).ok); assert.equal(qs(s), '60@0:1 64@0:1 62@1:1 64@2:1 65@3:1'); assert.equal(inBar(s, 1)[0].q, 4); assert.equal(+n.t.toFixed(3), 0.5); assert(!setLength(s, n, 2).ok); ok('length: later notes follow, back again, and a full bar says so');
s = song(); n = s.notes.find((x) => x.midi === 60); setLength(s, n, 0.5); assert.equal(qs(s), '60@0:0.5 64@0:0.5 62@0.5:1 64@1.5:1 65@2.5:1'); ok('a chord keeps one length');
s = song(); n = s.notes.find((x) => x.midi === 62); setLength(s, n, 0.5, false); assert.equal(qs(s), '60@0:1 64@0:1 62@1:0.5 64@2:1 65@3:1'); ok('later notes can stay');
s = song(); n = s.notes.find((x) => x.midi === 62); assert(remove(s, n).ok); assert.equal(qs(s), '60@0:1 64@0:1 64@1:1 65@2:1'); s = song(); remove(s, s.notes.find((x) => x.midi === 60)); assert.equal(qs(s), '64@0:1 62@1:1 64@2:1 65@3:1'); ok('delete closes the gap, but not for one note of a chord');
s = song(); n = s.notes.find((x) => x.midi === 65); remove(s, n); n = s.notes.find((x) => x.midi === 62); assert(addBeside(s, n, 'after').ok); assert.equal(qs(s), '60@0:1 64@0:1 62@1:1 62@2:1 64@3:1'); remove(s, s.notes.find((x) => x.q === 3 && x.hand === 'R')); n = s.notes.find((x) => x.midi === 60); assert(addBeside(s, n, 'before').ok); assert.equal(qs(s), '60@0:1 60@1:1 64@1:1 62@2:1 62@3:1'); ok('add after and before');
s = song(); n = s.notes.find((x) => x.midi === 60); let r = addBeside(s, n, 'same'); assert(r.ok && r.note.midi === 63 && r.note.q === 0); ok('add at the same time');
s = song(); n = s.notes.find((x) => x.midi === 62); assert(move(s, n, 1, false).ok); assert.equal(n.q, 1.25); assert(move(s, n, -1, false).ok); assert.equal(n.q, 1); ok('earlier and later');
s = song(); assert(setBeats(s, 0, 5).ok); assert.deepEqual(s.bars, [0, 5, 9]); assert.equal(inBar(s, 1)[0].q, 5); assert.equal(+inBar(s, 1)[0].t.toFixed(3), 2.5); assert(!setBeats(s, 0, 3).ok); ok('beats in a bar');
s = song(); s.notes = s.notes.filter((x) => barOf(s, x.q) !== 1); r = addToBar(s, 1); assert(r.ok && r.note.q === 4 && r.note.hand === 'R'); r = addToBar(s, 1); assert.equal(r.note.hand, 'L'); ok('add to an empty bar');
s = { spq: 0.5, notes: [N(60, 2, 1), N(62, 3, 1)], bars: [0, 4] }; for (const x of s.notes) x.t -= 1; r = insert(s, { q: 0, l: 1, midi: 60, hand: 'R' }); assert.equal(r.note.t, 0); assert.equal(s.notes[1].t, 1); ok('a note before the first one: the song starts there');
for (const k of [-6, -3, 0, 2, 5]) for (let m = 21; m < 109; m++) { const p = spell(m, k), plain = pitchAt(p.step, k); assert(Math.abs(plain - m) < 3); if (pitchAt(spell(plain, k).step, k) !== plain) throw Error('pitch ' + m); } ok('lines and spaces to keys and back');
// tapping a missed note on the picture: a page 1000 by 1000, staff space 10, top lines at 100 and 200
{ const box = [0, 1000, 600, 6000, 2800, 100, 1000, 2400], y = (step, top, first) => top + ((first - step) * 10) / 2, at = (x, yy) => [0, x * 10, yy * 10]; s = song(); s.notes.forEach((x) => { const st = spell(x.midi, 0).step; if (x.q < 4) x.at = at(150 + x.q * 100, x.hand === 'L' ? y(st, 200, 26) : y(st, 100, 38)); });
  const miss = s.notes.find((x) => x.midi === 64 && x.q === 0); s.notes.splice(s.notes.indexOf(miss), 1); let p = placeFor(s, 0, box, 152, y(37, 100, 38) + 1, 1000, 1000, 0); assert.equal(p.q, 0); assert.equal(pitchAt(p.step, 0), 76); assert.equal(p.hand, 'R'); assert.equal(p.l, 1);
  const gone = s.notes.find((x) => x.midi === 64); remove(s, gone, false); p = placeFor(s, 0, box, 350, y(30, 100, 38), 1000, 1000, 0); assert.equal(p.q, 2); assert.equal(pitchAt(p.step, 0), 64); p = placeFor(s, 0, box, 350, y(21, 200, 26), 1000, 1000, 0); assert.equal(p.hand, 'L'); assert.equal(pitchAt(p.step, 0), 48); ok('a tap on the picture finds the pitch, the beat and the hand'); }
assert.deepEqual([4, 3.5, 0.75, 1 / 3, 2.125].map(beatWords), ['4', '3½', '¾', '⅓', '2 .13']); ok('beats in words');
// random changes: times stay in order, bars stay apart, nothing gets lost
let seed = 7; const rnd = (k) => { seed = (seed * 16807) % 2147483647; return seed % k; }; let did = 0, refused = 0;
for (let round = 0; round < 60; round++) {
  s = song(); if (round % 3 === 0) { delete s.bars; for (const x of s.notes) { delete x.q; delete x.l; } } if (round % 3 === 1) for (const x of s.notes) { x.t = x.q < 4 ? x.q * 0.5 : 2 + (x.q - 4) * 0.8; } prepare(s); s.notes.sort((a, b) => a.t - b.t);
  for (let k = 0; k < 80; k++) {
    const x = s.notes[rnd(s.notes.length)], i = barOf(s, x.q), other = s.bars.map((_, j) => (j === i ? '' : qs(s, 'R', j) + qs(s, 'L', j))), count = s.notes.length, push = rnd(3) > 0, what = rnd(8);
    const r = [() => setPitch(s, x, 40 + rnd(50)), () => setHand(s, x), () => setLength(s, x, [4, 2, 1.5, 1, 0.5, 1 / 3, 0.25, 0.125][rnd(8)], push), () => move(s, x, rnd(2) ? 1 : -1, push), () => remove(s, x, push), () => addBeside(s, x, ['same', 'after', 'before'][rnd(3)], push), () => addToBar(s, i), () => insert(s, { q: s.bars[i] + rnd(16) / 4, l: 0.5, midi: 60 + rnd(12), hand: 'R' }, push, true)][what]();
    r.ok ? did++ : refused++; if (!r.ok) assert(r.why && s.notes.length === count, `${what} ${r.why}`); else if (what < 4) assert.equal(s.notes.length, count);
    assert(s.notes.every((o) => o.t >= 0 && o.d > 0 && o.l > 0 && isFinite(o.q + o.t + o.d) && o.midi > 20 && o.midi < 109), `bad note after ${what}`); assert(s.notes.every((o, j, l) => !j || l[j - 1].t <= o.t));
    const byQ = [...s.notes].sort((a, b) => a.q - b.q || a.t - b.t); assert(byQ.every((o, j, l) => !j || o.t - l[j - 1].t > -1e-6), `time runs backwards after ${what}`);
    if (i < s.bars.length - 1) assert.deepEqual(s.bars.map((_, j) => (j === i ? '' : qs(s, 'R', j) + qs(s, 'L', j))), other, `another bar changed after ${what}`);
    const e = engrave(s); assert(e.bars.every(isFinite) && e.chords.every((c) => isFinite(c.t)));
  }
}
ok(`random changes: ${did} made, ${refused} politely refused`); console.log('ALL PASS');
