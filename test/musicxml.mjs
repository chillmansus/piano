import assert from 'node:assert/strict';
import { makeScore } from './score.mjs';
import { parseMusicXml } from '../js/musicxml.js';
for (let s = 1; s <= 200; s++) {
  const sc = makeScore(s), got = parseMusicXml(sc.xml).notes, want = sc.truth.filter((n) => !n.tied);
  assert.deepEqual(got.map((n) => [n.midi, +(n.t / 0.6).toFixed(3)]), want.map((n) => [n.midi, +n.q.toFixed(3)]), `score ${s}`);
}
const n = (p, extra = '') => `<note><pitch><step>${p}</step><octave>4</octave></pitch><duration>1</duration>${extra}</note>`;
const x = (b) => `<score-partwise><part id="P1">${b}</part></score-partwise>`;
const order = (b) => parseMusicXml(x(b)).notes.map((q) => q.midi).join();
assert.equal(order(`<measure><barline><repeat direction="forward"/></barline>${n('C')}</measure><measure><barline><ending number="1" type="start"/></barline>${n('D')}<barline><ending number="1" type="stop"/><repeat direction="backward"/></barline></measure><measure><barline><ending number="2" type="start"/></barline>${n('E')}<barline><ending number="2" type="stop"/></barline></measure><measure>${n('F')}</measure>`), '60,62,60,64,65');
console.log('MusicXML: 200 random scores, ties and repeats all match');
