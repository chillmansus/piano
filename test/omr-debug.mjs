// Compares found note heads with their true places. node omr-debug.mjs <dir> <sheet> [picture.ppm]
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readPage } from '../js/omr.js';
const [dir, list, pic] = process.argv.slice(2), miss = {}, tot = {}; const rt = [], rf = []; let extra = 0, beats = {};
const reasons = {};
function why(t, r, S) {
  const near = (z, a, b) => Math.abs(z.x - t.x) < a * S && Math.abs(z.y - t.y) < b * S, all = (n) => r.systems.flatMap((q) => q[n] || []);
  const h = all('raw').filter((z) => near(z, 0.7, 0.5))[0], c = all('cand').filter((z) => near(z, 0.5, 0.4))[0], k = all('kinds').find((q) => t.x > q.x0 && t.x < q.x1 && t.y > q.y0 && t.y < q.y1);
  const m = t.c + ' ' + (h ? `raw fill=${h.fill} ledger=${h.led} stem=${!!h.stem}` : c ? 'candidate dropped' : 'no candidate') + (k ? ' inside ' + k.k.c : '') + (!h && !c ? where() : '');
  function where() {
    const st = r.debug.staves.filter((q) => Math.abs(q.y + 2 * S - t.y) < 9 * S), i = st.filter((q) => t.x > q.x0 && t.x < q.x1);
    if (!st.length) return ' NO STAFF'; if (!i.length) return ' OUTSIDE STAFF X';
    return ' nothing';
  }
  reasons[m] = (reasons[m] || 0) + 1;
}
for (const s of list.split(',')) {
  const d = JSON.parse(readFileSync(`${dir}/s${s}.json`));
  d.pages.forEach((p, pi) => {
    const r = readPage(gunzipSync(Buffer.from(p.gz, 'base64')), p.w, p.h, { debug: true }), { w, h, b, k, S } = r.debug;
    const im = Buffer.alloc(w * h * 3); for (let i = 0; i < w * h; i++) im.fill(b[i] ? 90 : 255, i * 3, i * 3 + 3);
    const box = (x, y, a, z, c) => { for (let i = Math.round(x - a); i <= x + a; i++) for (const j of [y - z, y + z]) { const q = (Math.round(j) * w + i) * 3; if (q >= 0 && q < im.length) im.set(c, q); } for (let j = Math.round(y - z); j <= y + z; j++) for (const i of [x - a, x + a]) { const q = (j * w + Math.round(i)) * 3; if (q >= 0 && q < im.length) im.set(c, q); } };
    const heads = r.systems.flatMap((q) => q.items.flatMap((i) => i.heads.map((z) => ({ ...z, d: i.d }))));
    const truth = p.boxes.filter((q) => q[0] === 'notehead').map((q) => ({ c: q[1], x: (q[2] + q[4] / 2) * k, y: (q[3] + q[5] / 2) * k }));
    for (const t of truth) { tot[t.c] = (tot[t.c] || 0) + 1; const f = heads.find((z) => !z.used && Math.abs(z.x - t.x) < 0.6 * S && Math.abs(z.y - t.y) < 0.4 * S); if (f) { f.used = true; f.code = t.c; } else { miss[t.c] = (miss[t.c] || 0) + 1; box(t.x, t.y, S, S * 0.8, [255, 0, 0]); why(t, r, S); if (t.c !== 'E0A4') console.log('miss', s, pi, t.x | 0, t.y | 0); } }
    for (const z of heads) if (!z.used) { extra++; box(z.x, z.y, S * 1.1, S * 0.9, [0, 0, 255]); if (extra < 40) console.log('extra', s, pi, z.x | 0, z.y | 0); const kk = r.systems.flatMap((q) => q.kinds).find((q) => z.x > q.x0 && z.x < q.x1 && z.y > q.y0 && z.y < q.y1), n = 'EXTRA p=' + z.p + ' d=' + z.d + ' in ' + (kk?.k.c || '-') + (truth.some((t) => Math.abs(t.x - z.x) < S * 1.2 && Math.abs(t.y - z.y) < S * 1.2) ? ' next to a real head' : ''); reasons[n] = (reasons[n] || 0) + 1; box(z.x, z.y, S * 0.8, S * 0.6, [0, 0, 255]); } else box(z.x, z.y, S * 0.75, S * 0.5, [0, 170, 0]);
    for (const q of r.systems) for (const x of q.bars) for (let y = -20; y < 20; y++) box(x, q.items[0]?.heads[0]?.y ?? 100, 3, 40, [255, 0, 255]);
    for (const z of r.systems.flatMap((q) => q.rims || [])) (truth.some((t) => t.c !== 'E0A4' && Math.abs(t.x - z.x) < 0.6 * S && Math.abs(t.y - z.y) < 0.4 * S) ? rt : rf).push(z.rim);
    // rests: compare with the true ones
    const rests = r.systems.flatMap((q) => q.items.filter((i) => i.rest)), R = { E4E3: 4, E4E4: 2, E4E5: 1, E4E6: 0.5, E4E7: 0.25 };
    for (const q of p.boxes.filter((q) => q[0] === 'rest')) { const x = (q[2] + q[4] / 2) * k, y = (q[3] + q[5] / 2) * k, f = rests.find((z) => !z.used && Math.abs(z.x - x) < S * 0.8 && Math.abs((z.y ?? y) - y) < 2 * S); if (f) f.used = true; const n = 'REST ' + q[1] + ' ' + (f ? (R[q[1]] === f.d || R[q[1]] * 1.5 === f.d ? 'ok' : 'read as ' + f.d) : 'missed'); if (!n.endsWith('ok')) reasons[n] = (reasons[n] || 0) + 1; }
    for (const z of rests) if (!z.used) { const n = 'REST invented ' + z.d; reasons[n] = (reasons[n] || 0) + 1; }
    if (pic && !pi) writeFileSync(pic, Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), im]));
  });
}
console.log(list, 'missed', JSON.stringify(miss), 'of', JSON.stringify(tot), 'extra', extra);
for (const [k, v] of Object.entries(reasons).sort((a, b) => b[1] - a[1])) console.log('  ', v, k);
const q = (a) => a.sort((x, y) => x - y).filter((_, i, l) => i % Math.ceil(l.length / 10) === 0).map((v) => v.toFixed(2)).join(' '); console.log('   rim real', q(rt), '| false', q(rf));
