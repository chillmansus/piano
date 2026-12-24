// Prints which staves are found on degraded pages. node omr-staves.mjs <dir> <level> <sheets> [picture.ppm]
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readPage } from '../js/omr.js';
import { degrade, LEVELS } from './degrade.mjs';
const [dir, level, list, pic] = process.argv.slice(2);
for (const s of list.split(',')) {
  const d = JSON.parse(readFileSync(`${dir}/s${s}.json`)), p = d.pages[0], g = gunzipSync(Buffer.from(p.gz, 'base64')), q = degrade(g, p.w, p.h, { ...LEVELS[level], seed: +s });
  const r = readPage(q.g, p.w, p.h, { debug: true }), D = r.debug, want = p.boxes.filter((b) => b[0] === 'clef' && b[2] < p.w * 0.15).length;
  if (!D) { console.log(s, 'nothing', r); continue; }
  console.log(s, `want ${want} staves, got ${D.staves.length}`, 'S', D.S.toFixed(2), 'T', D.T, 'tan', D.tan.toFixed(4), D.w + 'x' + D.h, D.staves.map((t) => `${t.y | 0}:${t.x0 | 0}-${t.x1 | 0}`).join(' '), 'groups', r.systems.map((z) => z.staves).join(''));
  if (pic) { const im = Buffer.alloc(D.w * D.h * 3); for (let i = 0; i < D.w * D.h; i++) im.fill(D.r[i] ? 0 : D.b[i] ? 150 : 255, i * 3, i * 3 + 3); for (const t of D.staves) for (let x = t.x0 | 0; x < t.x1; x++) for (let k2 = 0; k2 < 5; k2++) { const o = (Math.round(t.top(x) + k2 * D.S) * D.w + x) * 3; if (o < im.length) im.set([255, 0, 0], o); } writeFileSync(pic, Buffer.concat([Buffer.from(`P6 ${D.w} ${D.h} 255\n`), im])); }
}
