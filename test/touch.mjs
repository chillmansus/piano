// Loud and soft playing, and damaged files that must not freeze the reader. node test/touch.mjs
import assert from 'node:assert/strict';
import { addTouch, fromVelocity, LEVELS } from '../js/touch.js';
import { engrave } from '../js/staff.js';
import { SONGS } from '../js/songs.js';
import { LESSONS } from '../js/lessons.js';
import { parseMusicXml } from '../js/musicxml.js';
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, touch = (s) => { const e = engrave(s); return addTouch(s.notes, e.bars, e.per); };
for (const s of [...SONGS, ...LESSONS]) {
  touch(s); assert(s.notes.every((n) => n.p >= 0.16 && n.p <= 0.98), s.title);
for (const r of s.notes) if (r.hand === 'R') for (const l of s.notes) if (l.hand === 'L' && Math.abs(l.t - r.t) < 0.01 && !s.notes.some((o) => o.hand === 'R' && Math.abs(o.t - r.t) < 0.01 && o.midi > r.midi)) assert(r.p > l.p, `${s.title}: the tune must stand out at ${r.t}`);
}
const w = LESSONS.find((l) => l.tech === 'waltz').notes.filter((n) => n.hand === 'L'); assert(mean(w.filter((n) => n.q % 3 === 0).map((n) => n.p)) > mean(w.filter((n) => n.q % 3).map((n) => n.p)) + 0.08, 'waltz: strong, light, light');
const chord = LESSONS.find((l) => l.tech === 'chords').notes.filter((n) => n.hand === 'R' && n.t < 0.01); assert(chord.at(-1).p > chord[0].p, 'the top of a chord sings');
const n = (extra = '') => `<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration>${extra}</note>`, dir = (x) => `<direction><direction-type>${x}</direction-type></direction>`, x = (b) => parseMusicXml(`<score-partwise><part id="P1">${b}</part></score-partwise>`);
const a = x(`<measure>${dir('<dynamics><p/></dynamics>')}${n()}${n()}${n()}${n()}</measure><measure>${dir('<wedge type="crescendo"/>')}${n()}${n()}${n()}${n()}${dir('<wedge type="stop"/>')}</measure><measure>${dir('<dynamics><f/></dynamics>')}${n('<notations><articulations><accent/></articulations></notations>')}${n()}${n()}${n()}</measure>`);
assert.deepEqual(a.notes.map((q) => q.v), [0.4, 0.4, 0.4, 0.4, 0.4, 0.49, 0.58, 0.67, 0.76, 0.76, 0.76, 0.76]); assert.deepEqual(a.signs, [{ q: 0, s: 'p' }, { q: 8, s: 'f' }]); assert.equal(a.notes[8].m, '>');
touch(a); assert(a.notes[8].p > a.notes[9].p + 0.1 && a.notes[9].p > a.notes[1].p + 0.2); assert(x(`<measure>${n()}</measure>`).notes[0].v === undefined); assert(LEVELS.p < LEVELS.f);
assert.equal(fromVelocity([{ v: 80 }, { v: 80 }])[0].v, undefined); const m = fromVelocity([40, 80, 120].map((v) => ({ v }))); assert(m[0].v < 0.3 && m[1].v === 0.6 && m[2].v > 0.9);
for (const bad of ['<!--'.repeat(2e5), '<![CDATA['.repeat(1e5), '<a '.repeat(2e5), `<a ${'b'.repeat(5e5)}`, '<!DOCTYPE ['.repeat(1e5), '&'.repeat(5e5), `<a ${'x="'.repeat(2e5)}`, '<?'.repeat(2e5)]) { const t = performance.now(); assert.throws(() => parseMusicXml(`<score-partwise>${bad}`)); assert(performance.now() - t < 1500, `slow: ${bad.slice(0, 10)}`); }
console.log('Touch: pass');
