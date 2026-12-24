// Learns what clefs, accidentals, rests and time digits look like, and writes js/omr-glyphs.js.
// node omr-train.mjs collect <file> <dir>:<from>-<to> ... (sheets made by render-sheets.mjs that are not used for testing; run a few at once)
// node omr-train.mjs learn <file> <file> ...
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readPage, features, resize, shapeIn } from '../js/omr.js';
import { degrade } from './degrade.mjs';
const NAME = { E050: 'G', E062: 'F', E262: '#', E260: 'b', E261: 'n', E263: 'x', E264: 'bb', E4E5: 'r4', E4E6: 'r8', E4E7: 'r16' }; for (let i = 0; i < 10; i++) NAME['E08' + i] = 'd' + i; NAME.E510 = 'o'; // the 8 of an octave line
const seen = new Map(), [job, ...rest] = process.argv.slice(2);
if (job === 'learn') for (const f of rest) for (const [k, l] of JSON.parse(readFileSync(f))) seen.set(k, [...(seen.get(k) || []), ...l]);
for (const part of job === 'collect' ? rest.slice(1) : []) { const [, dir, from, to] = part.match(/^(.*):(\d+)-(\d+)$/);
  for (let s = +from; s <= +to; s++) for (const variant of [0, 1, 2]) { // as it is, a small screenshot, a photo
    if (!existsSync(`${dir}/s${s}.json`)) continue; const d = JSON.parse(readFileSync(`${dir}/s${s}.json`));
    for (const p of d.pages.slice(0, 1)) {
      const g = gunzipSync(Buffer.from(p.gz, 'base64')), z = variant === 1 ? 1080 / p.w : 1, W = Math.round(p.w * z), H = Math.round(p.h * z), deg = variant === 2 ? degrade(g, p.w, p.h, { blur: 1, noise: 8, seed: s }) : { g: z === 1 ? g : resize(g, p.w, p.h, W, H), w: W, h: H };
      readPage(deg.g, deg.w, deg.h, { collect: ({ comps, at, S, k, sym }) => {
        for (const [c, code, X, Y, WW, HH] of p.boxes) {
          const kind = NAME[code]; if (!kind || !['clef', 'keyAccid', 'accid', 'rest', 'meterSig', 'octave'].includes(c)) continue; const x = X * z, y = Y * z, w = WW * z, h = HH * z;
          if (kind[0] === 'd') { const f = shapeIn(sym, Math.floor(x * k) - 1, Math.ceil((x + w) * k) + 1, Math.round(y * k), Math.round((y + h) * k), S), key = kind + '|' + d.font; if (f) (seen.has(key) ? seen : seen.set(key, [])).get(key).push(f.f); continue; }
          for (const o of comps) {
            if (kind === 'o') { if (Math.abs(o.x0 - x * k) > 0.4 * S || o.w < 0.6 || o.w > 2.2 || o.h < 1 || o.h > 2.6 || (o.y0 + o.y1) / 2 < y * k - 0.6 * S || (o.y0 + o.y1) / 2 > (y + h) * k + 0.6 * S) continue; const key = 'o|' + d.font; (seen.has(key) ? seen : seen.set(key, [])).get(key).push(features((a, b) => at(a, b) === o.id, o, S)); continue; }
            const ox = Math.max(0, Math.min(o.x1, (x + w) * k) - Math.max(o.x0, x * k)), oy = Math.max(0, Math.min(o.y1, (y + h) * k) - Math.max(o.y0, y * k));
            const cover = (ox * oy) / ((o.x1 - o.x0 + 1) * (o.y1 - o.y0 + 1)), of = (ox * oy) / (w * k * h * k);
            if (cover < 0.8 || of < 0.75) continue;
            const f = features((a, b) => at(a, b) === o.id, o, S), key = kind + '|' + d.font; (seen.has(key) ? seen : seen.set(key, [])).get(key).push(f);
          }
        }
      } });
    }
  }
}
if (job === 'collect') { writeFileSync(rest[0], JSON.stringify([...seen].map(([k, l]) => [k, l.map((f) => Array.from(f, (v) => +v.toFixed(3)))]))); process.exit(); }
const out = [];
for (const [key, list] of [...seen].sort()) {
  const kind = key.split('|')[0], n = Math.min(kind[0] === 'd' ? 2 : 3, list.length); let cen = Array.from({ length: n }, (_, i) => list[Math.floor((i * list.length) / n)]);
  for (let it = 0; it < 12; it++) { const sum = cen.map(() => [0, new Float64Array(114)]); for (const f of list) { let b = 0, bd = 1e9; cen.forEach((c, i) => { let d = 0; for (let j = 0; j < 114; j++) d += (c[j] - f[j]) ** 2; if (d < bd) { bd = d; b = i; } }); sum[b][0]++; f.forEach((v, j) => (sum[b][1][j] += v)); } cen = cen.map((c, i) => (sum[i][0] ? Float32Array.from(sum[i][1], (v) => v / sum[i][0]) : c)); }
  for (const c of cen) out.push([kind, +c[112].toFixed(2), +c[113].toFixed(2), Array.from(c.slice(0, 112), (v) => Math.round(v * 9)).join('')]);
  console.log(key, list.length);
}
writeFileSync(new URL('../js/omr-glyphs.js', import.meta.url), `// Average shapes of music symbols, 8x14 cells, ink 0-9. Made by test/omr-train.mjs.\n// [kind, width, height in staff spaces, cells]\nexport const GLYPHS = [\n${out.map((g) => '  ' + JSON.stringify(g)).join(',\n')},\n].map(([c, w, h, f]) => ({ c: c[0] === 'd' ? 'd' : c, v: c[0] === 'd' ? +c[1] : 0, w, h, f: Uint8Array.from(f, Number) }));\n`);
