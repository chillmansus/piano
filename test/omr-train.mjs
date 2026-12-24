// Learns what clefs, accidentals, rests and time digits look like, from sheets 41-50, and writes js/omr-glyphs.js
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readPage, features } from '../js/omr.js';
import { degrade } from './degrade.mjs';
const dir = process.argv[2], NAME = { E050: 'G', E062: 'F', E262: '#', E260: 'b', E261: 'n', E4E5: 'r4', E4E6: 'r8', E4E7: 'r16' };
const seen = new Map();
for (let s = 41; s <= 50; s++) for (const variant of [0, 2]) {
  const d = JSON.parse(readFileSync(`${dir}/s${s}.json`));
  for (const p of d.pages) {
    const g = gunzipSync(Buffer.from(p.gz, 'base64')), deg = variant ? degrade(g, p.w, p.h, { blur: 1, noise: 8, seed: s }) : { g, w: p.w, h: p.h };
    readPage(deg.g, deg.w, deg.h, { collect: ({ comps, at, S, k }) => {
      for (const [c, code, x, y, w, h] of p.boxes) {
        const kind = c === 'meterSig' ? 'd' : NAME[code]; if (!kind || !['clef', 'keyAccid', 'accid', 'rest', 'meterSig'].includes(c)) continue;
        for (const o of comps) {
          const ox = Math.max(0, Math.min(o.x1, (x + w) * k) - Math.max(o.x0, x * k)), oy = Math.max(0, Math.min(o.y1, (y + h) * k) - Math.max(o.y0, y * k));
          const cover = (ox * oy) / ((o.x1 - o.x0 + 1) * (o.y1 - o.y0 + 1)), of = (ox * oy) / (w * k * h * k);
          if (cover < 0.8 || of < (kind === 'd' ? 0.3 : 0.75)) continue;
          const f = features((a, b) => at(a, b) === o.id, o, S), key = kind + '|' + d.font; (seen.has(key) ? seen : seen.set(key, [])).get(key).push(f);
        }
      }
    } });
  }
}
const out = [];
for (const [key, list] of seen) {
  const kind = key.split('|')[0], n = Math.min(kind === 'd' ? 4 : 3, list.length); let cen = Array.from({ length: n }, (_, i) => list[Math.floor((i * list.length) / n)]);
  for (let it = 0; it < 12; it++) { const sum = cen.map(() => [0, new Float64Array(114)]); for (const f of list) { let b = 0, bd = 1e9; cen.forEach((c, i) => { let d = 0; for (let j = 0; j < 114; j++) d += (c[j] - f[j]) ** 2; if (d < bd) { bd = d; b = i; } }); sum[b][0]++; f.forEach((v, j) => (sum[b][1][j] += v)); } cen = cen.map((c, i) => (sum[i][0] ? Float32Array.from(sum[i][1], (v) => v / sum[i][0]) : c)); }
  for (const c of cen) out.push([kind, +c[112].toFixed(2), +c[113].toFixed(2), Array.from(c.slice(0, 112), (v) => Math.round(v * 9)).join('')]);
  console.log(key, list.length);
}
writeFileSync(new URL('../js/omr-glyphs.js', import.meta.url), `// Average shapes of music symbols, 8x14 cells, ink 0-9. Made by test/omr-train.mjs.\n// [kind, width, height in staff spaces, cells]\nexport const GLYPHS = [\n${out.map((g) => '  ' + JSON.stringify(g)).join(',\n')},\n].map(([c, w, h, f]) => ({ c, w, h, f: Uint8Array.from(f, Number) }));\n`);
