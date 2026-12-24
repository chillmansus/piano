// The timing judge, the metronome and the diary, checked with players whose mistakes are known.
import assert from 'node:assert/strict';
import { createJudge, beats } from '../js/timing.js';
import { createDiary } from '../js/diary.js';
import { SONGS } from '../js/songs.js';
import { LESSONS, PATH } from '../js/lessons.js';
let seed = 3; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const play = (song, off, { lag = 0, v = 1, skip = 0 } = {}) => { const j = createJudge(song.notes, { lag }), ev = song.notes.filter(() => rnd() >= skip).map((n) => ({ m: n.midi, t: n.t + (off(n) / 1000) * v })).sort((a, b) => a.t - b.t); for (let t = -1, i = 0; t < 60; t += 0.016) { while (ev[i] && ev[i].t <= t) { j.hit(ev[i].m, ev[i].t, v); i++; } j.pass(t, v); } return j.result(); };
const song = SONGS[2], line = [];
for (const [name, r, ok] of [['exact', play(song, () => 0), (r) => r.score === 100], ['20 ms loose', play(song, () => (rnd() - 0.5) * 80), (r) => r.score > 98], ['steady 120 ms device delay', play(song, () => 120 + (rnd() - 0.5) * 60), (r) => r.score > 98 && Math.abs(r.lag - 120) < 25],
  ['at 60% speed', play(song, () => 100, { v: 0.6, lag: 100 }), (r) => r.score === 100], ['sloppy', play(song, () => (rnd() - 0.5) * 600), (r) => r.score < 80 && r.score > 30], ['every fifth note missing', play(song, () => 0, { skip: 0.2 }), (r) => r.score < 92 && r.missed > 3], ['silent', play(song, () => 0, { skip: 1 }), (r) => r.score === 0]]) { line.push(`${name} ${r.score}`); assert(ok(r), `${name} ${JSON.stringify({ ...r, bad: r.bad.size })}`); }
console.log('timing scores:', line.join(', '));
assert.deepEqual(beats([0, 3, 6], [3, 3], -3, 6).map((b) => `${b.t}${b.strong ? '!' : ''}`), ['-3!', '-2', '-1', '0!', '1', '2', '3!', '4', '5']);
const ids = new Set([...SONGS, ...LESSONS].map((s) => s.id)); for (const [, l] of PATH) for (const id of l) assert(ids.has(id), id); assert.equal(new Set(PATH.flatMap((p) => p[1])).size, ids.size, 'every song and lesson is on the path once');
const at = (d, h = 18) => new Date(2026, 11, d, h), D = createDiary({}); for (const d of [20, 21, 22, 23]) D.add(600, at(d)); assert.equal(D.streak(at(24)), 4); D.add(130, at(24)); assert.equal(D.streak(at(24)), 5); assert.equal(D.streak(at(27)), 0); assert.equal(D.week(at(24))[6].min.toFixed(1), '2.2');
assert.equal(D.today(ids)[0].id, 'Hot Cross Buns'); D.finish('Hot Cross Buns', { wrong: 1, notes: 21 }); assert.equal(D.stars('Hot Cross Buns'), 1); assert.deepEqual(D.today(ids).map((t) => t.why), ['Something new', 'Now in time']); D.finish('Hot Cross Buns', { score: 85, speed: 80 }); assert.equal(D.stars('Hot Cross Buns'), 2); D.finish('Hot Cross Buns', { score: 95, speed: 100 }); assert.equal(D.stars('Hot Cross Buns'), 3);
D.bar('Ode to Joy', 3, true); D.bar('Ode to Joy', 3, true); assert.equal(D.today(ids).at(-1).why, 'Fix bar 4'); for (let i = 0; i < 4; i++) D.bar('Ode to Joy', 3, false); assert.equal(D.weak(ids).length, 0);
console.log('metronome, path of', ids.size, 'and diary: pass');
