// Every lesson must be recognised as the technique it teaches; prints what is found in the songs.
import assert from 'node:assert/strict';
import { LESSONS, ABOUT } from '../js/lessons.js';
import { SONGS } from '../js/songs.js';
import { study } from '../js/technique.js';
import { engrave } from '../js/staff.js';
const show = (s) => { const r = study(s); return `${s.title}: ${r.key}, ${r.time}, ${r.bars} bars | ${r.list.map((f) => `${f.id}[${f.spots.map((x) => `${x.hand}${x.b0 + 1}-${x.b1 + 1}`).join(' ')}]`).join(' ')}`; };
let bad = 0;
for (const s of LESSONS) { const ids = study(s).list.map((f) => f.id); if (ids[0] !== s.tech) { bad++; console.log('NOT FOUND', s.tech, ids.join()); } const end = (h) => Math.max(0, ...s.notes.filter((n) => n.hand === h).map((n) => n.q + n.l)); if (Math.abs(end('R') - end('L')) > 0.02) { bad++; console.log('hands differ', s.tech, end('R'), end('L')); } if ((end('R') / s.bar) % 1 > 0.01 && (end('R') / s.bar) % 1 < 0.99) { bad++; console.log('bars do not fill', s.tech, end('R')); } engrave(s); }
for (const s of SONGS) { assert(ABOUT[s.id], s.id); console.log(show(s)); }
console.log(LESSONS.length, 'lessons,', bad, 'problems'); process.exit(bad ? 1 : 0);
