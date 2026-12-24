import { SONGS } from '../js/songs.js';
import { parseMidi } from '../js/midi.js';
import assert from 'node:assert/strict';
for (const s of SONGS) {
  const end = (h) => Math.max(...s.notes.filter((n) => n.hand === h).map((n) => n.t + n.d / 0.94));
  console.log(s.title.padEnd(34), s.notes.length, 'notes, right/left hand end:', end('R').toFixed(2), end('L').toFixed(2));
  assert(Math.abs(end('R') - end('L')) < 0.01, 'hands do not end together');
}
// small MIDI file: 2 tracks, a tempo change, running status
const trk = (b) => [0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, b.length, ...b];
const bytes = [0x4d,0x54,0x68,0x64,0,0,0,6,0,1,0,2,0,96,
  ...trk([0,0xff,0x51,3,0x07,0xa1,0x20, 0,0x90,72,80, 96,72,0, 0,0xff,0x51,3,0x0f,0x42,0x40, 0,0x90,74,80, 96,74,0, 0,0xff,0x2f,0]),
  ...trk([0,0x91,48,80, 0x81,0x40,48,0, 0,0xff,0x2f,0])];
const m = parseMidi(Uint8Array.from(bytes).buffer), n = m.notes.map((x) => [x.midi, x.t, x.d, x.hand]);
assert.deepEqual(n, [[48,0,1.5,'L'],[72,0,.5,'R'],[74,.5,1,'R']]);
assert.deepEqual(m.notes.map((x) => [x.q, x.l]), [[0, 2], [0, 1], [1, 1]]);
assert.throws(() => parseMidi(new ArrayBuffer(20)), /not a MIDI file/);
console.log('MIDI reader: pass');
