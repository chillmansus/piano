// Every holiday lands on the right days, and every style named by the calendar exists.
import assert from 'node:assert/strict';
import { forDate, HOLIDAYS, lunar } from '../js/season.js';
import { BACKGROUNDS } from '../js/scenes.js';
import { SKINS } from '../js/skins.js';
const bg = new Set(BACKGROUNDS.map((b) => b.id)), sk = new Set(SKINS.map((s) => s.id)), at = (y, m, d, h = 12) => forDate(new Date(y, m - 1, d, h));
for (const h of HOLIDAYS) { for (const b of h.bg) assert(bg.has(b), b); for (const s of h.skin) assert(sk.has(s), s); }
for (let i = 0; i < 366 * 3; i++) for (const h of [3, 12, 18, 22]) { const r = forDate(new Date(2027, 0, 1 + i, h)); assert(bg.has(r.bg) && sk.has(r.skin), JSON.stringify(r)); }
for (const [y, m, d, n] of [[2026, 12, 24, 'Merry Christmas'], [2027, 1, 1, 'Happy New Year'], [2027, 2, 6, 'Happy Tết'], [2027, 2, 1, 'Happy Tết'], [2028, 1, 26, 'Happy Tết'], [2029, 2, 13, "Happy Tết"], [2027, 9, 15, 'Happy Mid-Autumn'], [2027, 10, 31, 'Happy Halloween'], [2028, 2, 14, "Happy Valentine's Day"]]) assert.equal(at(y, m, d).name, n, `${y}-${m}-${d}`);
assert.equal(at(2027, 7, 10).holiday, false); for (const [y, m, d, lm, ld] of [[2024, 2, 10, 1, 1], [2025, 1, 29, 1, 1], [2025, 10, 6, 8, 15], [2026, 2, 17, 1, 1], [2026, 9, 25, 8, 15], [2027, 2, 6, 1, 1], [2028, 1, 26, 1, 1], [2029, 2, 13, 1, 1], [2030, 2, 2, 1, 1]]) assert.deepEqual(lunar(new Date(y, m - 1, d, 12)), { m: lm, d: ld, leap: false }, `${y}-${m}-${d}`);
console.log('calendar: pass. Today:', JSON.stringify(forDate(new Date(2026, 11, 24, 21))));
