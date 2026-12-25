// Reads printed piano sheet music from an image (optical music recognition).
// Steps: clean up and straighten the picture, find the staves, take the staff lines away, find note heads,
// stems, beams, flags, dots, rests and accidentals, then turn positions into pitches and times.
// Plain JavaScript with no browser APIs, so it runs in a worker and in Node tests.
import { GLYPHS } from './omr-glyphs.js';

const SP = 18; // every page is rescaled so that one staff space is this many pixels

// ---------- picture helpers ----------
export function resize(src, w, h, W, H) {
  const out = new Uint8Array(W * H), sx = w / W, sy = h / H;
  if (sx > 1.4) { // shrinking: average the area
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.min(w, Math.max(x0 + 1, Math.floor((x + 1) * sx))), y0 = Math.floor(y * sy), y1 = Math.min(h, Math.max(y0 + 1, Math.floor((y + 1) * sy)));
      let s = 0; for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) s += src[j * w + i];
      out[y * W + x] = s / ((x1 - x0) * (y1 - y0));
    }
    return out;
  }
  for (let y = 0; y < H; y++) {
    const fy = Math.min(h - 1, Math.max(0, (y + 0.5) * sy - 0.5)), y0 = Math.floor(fy), y1 = Math.min(h - 1, y0 + 1), b = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(w - 1, Math.max(0, (x + 0.5) * sx - 0.5)), x0 = Math.floor(fx), x1 = Math.min(w - 1, x0 + 1), a = fx - x0;
      out[y * W + x] = (src[y0 * w + x0] * (1 - a) + src[y0 * w + x1] * a) * (1 - b) + (src[y1 * w + x0] * (1 - a) + src[y1 * w + x1] * a) * b;
    }
  }
  return out;
}
function rotate(src, w, h, tan) { // small angles: shear both ways
  const out = new Uint8Array(w * h).fill(255), cx = w / 2, cy = h / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x - (y - cy) * tan, Y = y + (x - cx) * tan, x0 = Math.floor(X), y0 = Math.floor(Y);
    if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) continue;
    const a = X - x0, b = Y - y0, i = y0 * w + x0;
    out[y * w + x] = (src[i] * (1 - a) + src[i + 1] * a) * (1 - b) + (src[i + w] * (1 - a) + src[i + w + 1] * a) * b;
  }
  return out;
}
// Ink is what is clearly darker than its surroundings, so shadows on photos do not matter.
function binarize(g, w, h, r) {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const m = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0));
      if (g[y * w + x] < m * 0.82 - 4) out[y * w + x] = 1;
    }
  }
  return out;
}
// Same idea, more careful: how dark is each pixel between paper (0) and ink (1)? Thin faint lines count
// as ink when they stay dark along their length, which keeps staff lines and stems on blurry photos.
function inkOf(g, w, h, r) {
  const W = w + 1, sum = new Float64Array(W * (h + 1)), cnt = new Int32Array(W * (h + 1)), dark = binarize(g, w, h, r), D = new Float32Array(w * h), hist = new Uint32Array(256);
  for (let y = 0; y < h; y++) { let s = 0, c = 0; for (let x = 0; x < w; x++) { const i = y * w + x; if (!dark[i]) { s += g[i]; c++; } sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + s; cnt[(y + 1) * W + x + 1] = cnt[y * W + x + 1] + c; } }
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r) * W, y1 = Math.min(h, y + r + 1) * W;
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), n = cnt[y1 + x1] - cnt[y0 + x1] - cnt[y1 + x0] + cnt[y0 + x0], i = y * w + x;
      const bg = n > 20 ? (sum[y1 + x1] - sum[y0 + x1] - sum[y1 + x0] + sum[y0 + x0]) / n : 255, d = Math.max(0, 1 - g[i] / Math.max(bg, 1));
      D[i] = d; if (dark[i]) hist[Math.min(255, Math.round(d * 255))]++;
    }
  }
  let total = 0, k = 255, c = 0; for (const v of hist) total += v; while (k > 60 && (c += hist[k]) < total * 0.25) k--;
  const full = k / 255, out = new Uint8Array(w * h), firm = new Uint8Array(w * h), L = 6, H = new Float32Array(w * h), V = new Float32Array(w * h), n = 2 * L + 1;
  for (let i = 0; i < D.length; i++) D[i] = Math.min(1, D[i] / full);
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w + L; x++) { if (x < w) s += D[y * w + x]; if (x >= n) s -= D[y * w + x - n]; if (x >= L) H[y * w + x - L] = s / n; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = 0; y < h + L; y++) { if (y < h) s += D[y * w + x]; if (y >= n) s -= D[(y - n) * w + x]; if (y >= L) V[(y - L) * w + x] = s / n; } }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (D[i] > 0.74 || (D[i] > 0.4 && (H[i] > 0.55 || V[i] > 0.55) && D[i] >= Math.min(D[i - 1], D[i + 1], D[i - w], D[i + w]) + 0.12)) firm[i] = 1;
    if (D[i] > 0.5 || (H[i] > 0.26 && D[i] > 0.14 && H[i] >= H[i - w] && H[i] >= H[i + w]) || (V[i] > 0.26 && D[i] > 0.14 && V[i] >= V[i - 1] && V[i] >= V[i + 1])) out[i] = 1;
  }
  return { ink: out, firm };
}
// Staff line thickness and spacing, from how often each "black run + white run" height occurs.
function measureStaff(b, w, h) {
  const sum = new Float64Array(200), black = new Float64Array(60);
  for (let x = 0; x < w; x += 2) {
    let run = 0, prev = 0, on = 0;
    for (let y = 0; y < h; y++) {
      const v = b[y * w + x];
      if (v === on) run++;
      else { if (on) prev = run; else if (prev && prev < 20 && prev + run < 200 && run > prev) { sum[prev + run]++; if (prev < 60) black[prev]++; } on = v; run = 1; }
    }
  }
  let best = 0, at = 0;
  for (let i = 5; i < 199; i++) { const v = sum[i - 1] + sum[i] + sum[i + 1]; if (v > best) { best = v; at = i; } }
  const c = (sum[at - 1] * (at - 1) + sum[at] * at + sum[at + 1] * (at + 1)) / best;
  let t = 1; for (let i = 1; i < 20; i++) if (black[i] > black[t]) t = i;
  return { space: c, line: t, votes: best };
}
function skew(b, w, h) {
  const pts = [];
  for (let y = 1; y < h - 1; y += 1) for (let x = (y * 7) % 5; x < w; x += 5) if (b[y * w + x] && !(b[(y - 1) * w + x] && b[(y + 1) * w + x])) pts.push(x - w / 2, y);
  const score = (t) => { const p = new Float32Array(h * 2 + 2); for (let i = 0; i < pts.length; i += 2) p[Math.round(pts[i + 1] - pts[i] * t + h / 2)]++; let s = 0; for (const v of p) s += v * v; return s; };
  let best = 0, bs = -1;
  for (let t = -0.14; t <= 0.1401; t += 0.004) { const s = score(t); if (s > bs) { bs = s; best = t; } }
  const c = best;
  for (let t = c - 0.004; t <= c + 0.004; t += 0.0005) { const s = score(t); if (s > bs) { bs = s; best = t; } }
  return best;
}

// ---------- staves ----------
function findStaves(b, w, h, S, T) {
  const step = Math.round(S), strips = Math.floor(w / step), thin = new Uint8Array(w * h), maxT = Math.max(T + 2, S * 0.3);
  for (let x = 0; x < w; x++) for (let y = 0; y < h;) {
    if (!b[y * w + x]) { y++; continue; }
    let e = y; while (e < h && b[e * w + x]) e++;
    if (e - y <= maxT) thin[((y + e - 1) >> 1) * w + x] = 1; // centre of a thin run
    y = e;
  }
  // rows[s][y]: how much of strip s (2 spaces wide) has a thin line at y, +-1 px
  const rows = [], full = [];
  for (let s = 0; s < strips; s++) {
    const r = new Float32Array(h), x0 = s * step, x1 = Math.min(w, x0 + 2 * step);
    for (let y = 0; y < h; y++) { let n = 0; for (let x = x0; x < x1; x++) n += thin[y * w + x]; r[y] = n / (x1 - x0); }
    const q = new Float32Array(h); for (let y = 1; y < h - 1; y++) q[y] = Math.min(1, r[y - 1] + r[y] + r[y + 1]);
    rows.push(q);
    const u = new Float32Array(h); for (let y = 0; y < h; y++) { let n = 0; for (let x = x0; x < x1; x++) n += b[y * w + x]; u[y] = n / (x1 - x0); } full.push(u);
  }
  // five lines at the right distances; up to two of them may be hidden under beams
  const comb = (s, y, sp) => { const q = rows[s], u = full[s]; let n = 0, lo = 9, seen = 0; for (let k = 0; k < 5; k++) if ((q[Math.round(y + k * sp)] || 0) > 0.6) seen++;
    for (let k = 0; k < 5; k++) { const i = Math.round(y + k * sp), v = Math.max(q[i] || 0, seen > 2 ? 0.75 * (u[i] || 0) : 0); n += v; if (v < lo) lo = v; } return n / 5 - (lo < 0.2 ? 0.1 : 0); };
  // Look for staves in several upright zones of the page, so tilted or curved lines are fine
  const Z = 7, zw = Math.floor(strips / Z), tot = [];
  for (let z = 0; z < Z; z++) { const v = new Float32Array(h); for (let y = 2; y < h - 4 * S - 3; y++) { let n = 0; for (let s = z * zw; s < (z + 1) * zw; s++) { let m = 0; for (let d = -2; d <= 2; d++) { const c = comb(s, y + d, S); if (c > m) m = c; } if (m > 0.5) n += m; } v[y] = n / zw; } tot.push(v); }
  const staves = [];
  for (;;) {
    let y = -1, zone = 0, bv = 0.45; for (let z = 0; z < Z; z++) for (let i = 0; i < h; i++) if (tot[z][i] > bv) { bv = tot[z][i]; y = i; zone = z; }
    if (y < 0) break;
    // follow the staff left and right, strip by strip
    const ys = new Float32Array(strips), ok = new Float32Array(strips); let s0 = 0, bs = -1;
    for (let s = zone * zw; s < (zone + 1) * zw; s++) for (let d = -2; d <= 2; d++) { const c = comb(s, y + d, S); if (c > bs + 0.02) { bs = c; s0 = s; ys[s0] = y + d; } }
    for (const dir of [1, -1]) {
      let cur = ys[s0], slope = 0;
      for (let s = s0; s >= 0 && s < strips; s += dir) {
        const at0 = s === s0 ? cur : cur + slope; let bd = 0, bc = -1; for (let d = -2; d <= 2; d++) { const c = comb(s, at0 + d, S) - Math.abs(d) * 0.03; if (c > bc) { bc = c; bd = d; } }
        const was = cur; cur = at0 + (bc > 0.55 ? bd : 0); if (bc > 0.55 && s !== s0) slope = slope * 0.85 + (cur - was) * 0.15; ys[s] = cur; ok[s] = bc;
      }
    }
    let a = strips, z = -1, gap = 0;
    for (let s = s0; s < strips && gap < 30; s++) if (ok[s] > 0.42) { z = s; gap = 0; } else gap++;
    gap = 0; for (let s = s0; s >= 0 && gap < 30; s--) if (ok[s] > 0.42) { a = s; gap = 0; } else gap++;
    for (let q = 0; q < Z; q++) { const c = ys[Math.min(strips - 1, Math.round((q + 0.5) * zw))]; for (let i = Math.max(0, Math.round(c - 5 * step)); i < Math.min(h, c + 5 * step); i++) tot[q][i] = 0; }
    for (let i = Math.max(0, y - step); i < Math.min(h, y + step); i++) tot[zone][i] = 0;
    if ((z - a) * step > 12 * S) {
      const sm = ys.map((_, s) => { let n = 0, v = 0; for (let k = -2; k <= 2; k++) if (s + k >= a && s + k <= z) { v += ys[s + k]; n++; } return n ? v / n : ys[s]; });
      const top = (x) => { const f = Math.max(a, Math.min(z, (x - S) / step)), i = Math.floor(f), j = Math.min(z, i + 1); return sm[i] + (sm[j] - sm[i]) * (f - i); };
      staves.push({ top, x0: a * step, x1: Math.min(w - 1, z * step + 2 * S), y: sm[s0] });
    }
  }
  // most lines of music end at the same right margin
  const ends = staves.map((s) => s.x1).sort((p, q) => p - q), usual = ends[ends.length >> 1];
  for (const s of staves) if (s.x1 < usual && s.x1 > usual * 0.45) { let n = 0, t = 0; for (let x = Math.round(s.x1); x < usual; x += 2) for (let k = 0; k < 5; k++) { t++; const y = Math.round(s.top(x) + k * S); if (b[y * w + x] || b[(y - 1) * w + x] || b[(y + 1) * w + x]) n++; } if (n > t * 0.6) s.x1 = usual; }
  return staves.sort((p, q) => p.y - q.y);
}
function removeLines(b, w, h, S, T, staves) {
  const r = Uint8Array.from(b), lim = T + Math.max(1, Math.round(S * 0.09));
  for (const st of staves) for (let k = 0; k < 5; k++) { let kept = -9, cut = []; for (let x = Math.max(0, st.x0 - 2 * S | 0); x < Math.min(w, st.x1 + S); x++) {
    const c = Math.round(st.top(x) + k * S); let y = -1;
    for (const d of [0, -1, 1, -2, 2]) if (b[(c + d) * w + x]) { y = c + d; break; }
    if (y < 0) { kept = -9; continue; }
    let p = y, q = y; while (p > 0 && b[(p - 1) * w + x]) p--; while (q < h - 1 && b[(q + 1) * w + x]) q++;
    // a symbol's edge tapers off along the line: leave 2 px of line next to it so round heads stay closed
    if (q - p + 1 <= lim) { cut.push([x, p, q]); if (x - kept > 2) for (let i = p; i <= q; i++) r[i * w + x] = 0; }
    else { for (const [a, e, f] of cut.slice(-2)) if (x - a <= 2) for (let i = e; i <= f; i++) r[i * w + a] = 1; cut = []; kept = x; }
  } }
  return r;
}

// ---------- symbols ----------
function components(r, w, h, y0, y1, x0, x1) {
  const W = x1 - x0, H = y1 - y0, lab = new Int32Array(W * H), out = [], st = [];
  for (let i = 0; i < W * H; i++) {
    const X = i % W, Y = (i / W) | 0;
    if (lab[i] || !r[(Y + y0) * w + X + x0]) continue;
    const id = out.length + 1, c = { id, x0: X, x1: X, y0: Y, y1: Y, n: 0 };
    lab[i] = id; st.push(i);
    while (st.length) {
      const j = st.pop(), x = j % W, y = (j / W) | 0; c.n++;
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      // reach 2 px up and down, so symbols cut by a removed staff line stay in one piece
      for (let dy = -2; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) {
        const a = x + dx, e = y + dy; if (a < 0 || e < 0 || a >= W || e >= H) continue;
        const k = e * W + a; if (!lab[k] && r[(e + y0) * w + a + x0]) { lab[k] = id; st.push(k); }
      }
    }
    c.x0 += x0; c.x1 += x0; c.y0 += y0; c.y1 += y0; out.push(c);
  }
  return { comps: out, at: (x, y) => (x < x0 || x >= x1 || y < y0 || y >= y1 ? 0 : lab[(y - y0) * W + x - x0]) };
}
const FW = 8, FH = 14;
// A symbol squeezed to 8x14 plus its real size; compared against known glyphs.
export function features(isInk, c, S) {
  const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, f = new Float32Array(FW * FH + 2);
  for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
    const xa = c.x0 + (i * w) / FW, xb = c.x0 + ((i + 1) * w) / FW, ya = c.y0 + (j * h) / FH, yb = c.y0 + ((j + 1) * h) / FH; let n = 0, t = 0;
    for (let y = Math.floor(ya); y < Math.max(yb, Math.floor(ya) + 1); y++) for (let x = Math.floor(xa); x < Math.max(xb, Math.floor(xa) + 1); x++) { t++; n += isInk(x, y) ? 1 : 0; }
    f[j * FW + i] = n / t;
  }
  f[FW * FH] = w / S; f[FW * FH + 1] = h / S;
  return f;
}
// the ink in a box as one shape, whatever it is connected to
export function shapeIn(sym, xa, xb, ya, yb, S) {
  const o = { x0: 1e9, x1: -1, y0: 1e9, y1: -1, n: 0 };
  for (let y = ya; y < yb; y++) for (let x = xa; x <= xb; x++) if (sym(x, y)) { o.n++; if (x < o.x0) o.x0 = x; if (x > o.x1) o.x1 = x; if (y < o.y0) o.y0 = y; if (y > o.y1) o.y1 = y; }
  return o.n < 0.15 * S * S ? null : { ...o, w: (o.x1 - o.x0 + 1) / S, h: (o.y1 - o.y0 + 1) / S, f: features((x, y) => sym(x, y) && y >= ya && y < yb, o, S) };
}
// the same shape in 2x7 blocks
function rough(g) { if (!g.r) { g.r = new Float32Array(14); for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) g.r[(j >> 1) * 2 + (i >> 2)] += g.f[j * FW + i] / 72; } return g.r; }
// A small clef in the middle of a line that touches a note or a bar line: slide the clef shapes over every big lump,
// cut out what fits (so its ink does not become notes) and return the clefs
function gluedClefs(r, w, { comps, at }, s, S) {
  const found = [];
  for (const c of comps) {
    const cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1; if (cw < 2.5 * S || cw > 16 * S || ch < 2.7 * S || c.x0 < s.x0 + 4 * S) continue;
    const I = new Int32Array((cw + 1) * (ch + 1)), sum = (xa, ya, xb, yb) => I[yb * (cw + 1) + xb] - I[ya * (cw + 1) + xb] - I[yb * (cw + 1) + xa] + I[ya * (cw + 1) + xa];
    for (let y = 0; y < ch; y++) { let n = 0; for (let x = 0; x < cw; x++) { if (at(c.x0 + x, c.y0 + y) === c.id) n++; I[(y + 1) * (cw + 1) + x + 1] = I[y * (cw + 1) + x + 1] + n; } }
    let best = null, top = 6.5; GLYPHS.forEach((g, gi) => { if ((g.c !== 'G' && g.c !== 'F') || gi % 3) return;
      for (const z of [0.67, 0.73, 0.79]) { const gw = g.w * z * S, gh = g.h * z * S; if (gw > cw + 1 || gh > ch + 0.3 * S) continue;
        for (let x = 0; x + gw <= cw + 1; x += 2) for (let dy = -0.24 * S; dy <= 0.25 * S; dy += 0.16 * S) {
          const ya = s.top(c.x0 + x) + (g.c === 'G' ? 2.45 : 1.65) * S + dy - gh / 2 - c.y0, cell = (i, j, ni, nj) => { const p = Math.max(0, Math.round(x + (i * gw) / ni)), q = Math.min(cw, Math.max(p + 1, Math.round(x + ((i + 1) * gw) / ni))), u = Math.min(ch, Math.max(0, Math.round(ya + (j * gh) / nj))), v = Math.min(ch, Math.max(0, Math.round(ya + ((j + 1) * gh) / nj))); return q > p && v > u ? sum(p, u, q, v) / ((q - p) * (v - u)) : 0; };
          let d = 0; for (let j = 0; j < 7 && d < top * 1.3; j++) for (let i = 0; i < 2; i++) d += 8 * (cell(i, j, 2, 7) - rough(g)[j * 2 + i]) ** 2; if (d >= top * 1.3) continue;
          d = 0; for (let j = 0; j < FH && d < top; j++) for (let i = 0; i < FW; i++) d += (cell(i, j, FW, FH) - g.f[j * FW + i] / 9) ** 2;
          if (d < top) { top = d; best = { c: g.c, x0: Math.round(c.x0 + x), x1: Math.round(c.x0 + x + gw), y0: Math.round(c.y0 + ya), y1: Math.round(c.y0 + ya + gh), d }; } } } });

    if (!best) continue; for (let y = best.y0; y <= best.y1; y++) for (let x = best.x0; x <= best.x1; x++) if (at(x, y) === c.id) r[y * w + x] = 0;
    found.push({ x: best.x1, c: best.c, comp: { ...best, id: -1, cx: (best.x0 + best.x1) / 2, cy: (best.y0 + best.y1) / 2, w: (best.x1 - best.x0) / S, h: (best.y1 - best.y0) / S, k: { c: best.c, d: best.d, small: true } } });
  }
  return found;
}
export function classify(f, digit = false) {
  let best = null, bd = 1e9;
  for (const g of GLYPHS) {
    if ((g.c === 'd' ? true : g.c === 'o' ? 'o' : false) !== digit) continue;
    const dw = Math.abs(Math.log(f[FW * FH] / g.w)), dh = Math.abs(Math.log(f[FW * FH + 1] / g.h));
    if (dw > 0.45 || dh > 0.35) continue;
    let d = dw * 22 + dh * 30; for (let i = 0; i < FW * FH; i++) { const e = f[i] - g.f[i] / 9; d += e * e; }
    if (d < bd) { bd = d; best = g; }
  }
  return best && bd < (best.c === 'G' || best.c === 'F' ? 11 : 22) ? { c: best.c, d: bd, v: best.v } : null;
}

// a natural has nothing at its top right and bottom left, a sharp has ink in all four corners
function openCorners(f) {
  let tr = 0, bl = 0, tl = 0, br = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) { tl += f[j * 8 + i]; tr += f[j * 8 + i + 4]; bl += f[(13 - j) * 8 + i]; br += f[(13 - j) * 8 + i + 4]; }
  return tr < 0.6 && bl < 0.6 && tl > 0.6 && br > 0.6;
}
const HA = 0.62, HB = 0.44, TILT = 0.38;
function headMask(S) {
  const pts = [], R = Math.ceil(S);
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const u = x * Math.cos(TILT) - y * Math.sin(TILT), v = x * Math.sin(TILT) + y * Math.cos(TILT); if ((u / (HA * S)) ** 2 + (v / (HB * S)) ** 2 <= 1) pts.push([x, y]); }
  return pts;
}

// ---------- one page ----------
export function readPage(gray, w0, h0, opt = {}) {
  let g = gray, w = w0, h = h0;
  if (Math.max(w, h) > 4200) { const k = 4200 / Math.max(w, h); g = resize(g, w, h, Math.round(w * k), Math.round(h * k)); w = Math.round(w * k); h = Math.round(h * k); }
  let b = binarize(g, w, h, Math.max(12, Math.round(w / 45)));
  const tan = skew(b, w, h);
  if (Math.abs(tan) > 0.0012) { g = rotate(g, w, h, tan); b = binarize(g, w, h, Math.max(12, Math.round(w / 45))); }
  let m = measureStaff(b, w, h);
  if (m.space < 5.5 || m.votes < 200) return { systems: [], space: m.space };
  const k = SP / m.space, W = Math.round(w * k), H = Math.round(h * k);
  g = resize(g, w, h, W, H); w = W; h = H;
  const both = inkOf(g, w, h, SP * 3), firm = both.firm; b = both.ink;
  m = measureStaff(b, w, h);
  const S = Math.abs(m.space - SP) < 1.5 ? m.space : SP, T = Math.min(m.line, 5);
  const staves = findStaves(b, w, h, S, T);
  const r = removeLines(b, w, h, S, T, staves);
  const ink = (x, y) => x >= 0 && y >= 0 && x < w && y < h && b[y * w + x] === 1;
  const sym = (x, y) => x >= 0 && y >= 0 && x < w && y < h && r[y * w + x] === 1;

  // share of ink along a vertical line that may lean slightly
  const lean = (x, y0, y1) => {
    let X = x, n = 0, miss = 0;
    for (let y = y0; y <= y1; y++) { if (ink(X, y)) n++; else if (ink(X + 1, y)) { X++; n++; } else if (ink(X - 1, y)) { X--; n++; } else if (++miss > (y1 - y0) * 0.09 + 1) return 0; }
    return Math.abs(X - x) > (y1 - y0) * 0.05 + 2 ? 0 : n / (y1 - y0 + 1);
  };
  // Staves joined by a vertical line on the left belong together
  const joined = (p, q) => {
    const a = Math.max(p.x0, q.x0);
    if (q.top(a) - p.top(a) > 22 * S) return false;
    let hits = 0, last = -99; // the bracket line or any two bar lines
    for (let x = Math.max(0, Math.round(a - 2.5 * S)); x < Math.min(p.x1, q.x1) + S; x++) if (lean(x, Math.round(p.top(x) + 4 * S), Math.round(q.top(x))) > 0.93) { if (x < a + 3 * S) return true; if (x - last > 2 * S && ++hits > 1) return true; last = x; }
    return false;
  };
  const groups = [];
  for (const s of staves) { const g0 = groups.at(-1); if (g0 && joined(g0.at(-1), s)) g0.push(s); else groups.push([s]); }
  const systems = groups.map((gr) => readSystem(gr.slice(-2), gr.length));
  // an octave line between two lines of music belongs to the nearer one
  for (let i = 1; i < systems.length; i++) { const p = systems[i - 1], q = systems[i], low = p.octaves?.[p.staves - 1] || [], high = q.octaves?.[0] || [], twin = (a, l) => l.find((e) => Math.abs(e.y - a.y) < 1.8 * S && Math.min(a.x1, e.x1) > Math.max(a.x0, e.x0));
    for (const a of [...low]) { const e = !a.up && twin(a, high); if (e) { if (a.far <= e.far) high.splice(high.indexOf(e), 1); else low.splice(low.indexOf(a), 1); } } }
  return { systems, w, h, pic: opt.pic ? g : null, space: S / k, staves: staves.length, debug: opt.debug ? { w, h, b, r, S, T, staves, tan, k } : null };

  function readSystem(st) {
    const spread = (a) => { const o = Int32Array.from(a, ([i, j]) => j * w + i); for (let i = o.length - 1; i > 0; i--) { const j = (i * 7919 + 13) % (i + 1), t = o[i]; o[i] = o[j]; o[j] = t; } return o; }, edge = Math.ceil(S * 1.4);
    const mask = headMask(S), ring = headMask(S * 1.36).filter(([i, j]) => !mask.some(([a, c]) => a === i && c === j) && Math.abs(j) > 0.2 * S), items = [], sys = { staves: st.length, items, bars: [], clefs: [], keys: [] };
    const x0 = Math.max(...st.map((s) => s.x0)), x1 = Math.min(...st.map((s) => s.x1));
    // bar lines
    const full = lean;
    const barAt = (x) => {
      for (const s of st) { const t = Math.round(s.top(x)), e = Math.round(t + 4 * S); if (full(x, t, e) < 0.93) return false; }
      if (st.length === 2) return full(x, Math.round(st[0].top(x) + 4 * S), Math.round(st[1].top(x))) > 0.93;
      const t = st[0].top(x); // alone: must stop at the outer lines
      return full(x, Math.round(t - 1.3 * S), Math.round(t - 0.4 * S)) < 0.4 && full(x, Math.round(t + 4.4 * S), Math.round(t + 5.3 * S)) < 0.4;
    };
    for (let x = Math.round(x0); x < Math.min(w, x1 + S); x++) if (barAt(x)) { const l = sys.bars.at(-1); if (l !== undefined && x - l < 1.6 * S) { if (x - l < 3) sys.bars[sys.bars.length - 1] = x; } else sys.bars.push(x); }

    if (st.length === 2) for (const x of sys.bars) for (let y = Math.round(st[0].top(x) - S); y < st[1].top(x) + 5 * S; y++) {
      if (y < 1 || y >= h) continue; let a = x, e = x; while (x - a < S && r[y * w + a - 1]) a--; while (e - x < S && r[y * w + e + 1]) e++; if (e - a < 0.35 * S) for (let i = a; i <= e; i++) r[y * w + i] = 0;
    }
    st.forEach((s, si) => {
      const above = si ? (st[0].y + 4 * S + s.y) / 2 : s.y - 9.3 * S, below = si === 0 && st[1] ? (s.y + 4 * S + st[1].y) / 2 : s.y + 13.3 * S;
      const Y0 = Math.max(0, Math.round(si ? Math.min(above, st[0].y + 4.1 * S) : above)), Y1 = Math.min(h, Math.round(si === 0 && st[1] ? Math.max(below, st[1].y - 0.6 * S) : below));
      const X0 = Math.max(0, Math.round(s.x0 - S)), X1 = Math.min(w, Math.round(s.x1 + S));
      const stuck = gluedClefs(r, w, components(r, w, h, Y0, Y1, X0, X1), s, S);
      const { comps, at } = components(r, w, h, Y0, Y1, X0, X1);
      const pos = (x, y) => (y - s.top(x)) / (S / 2); // 0 = top line, 8 = bottom line
      for (const c of comps) {
        c.w = (c.x1 - c.x0 + 1) / S; c.h = (c.y1 - c.y0 + 1) / S; c.cx = (c.x0 + c.x1) / 2; c.cy = (c.y0 + c.y1) / 2;
        if (c.w > 0.25 && c.w < 3.4 && c.h > 0.3 && c.h < 9) {
          const f = features((x, y) => at(x, y) === c.id, c, S); c.f = f; c.k = classify(f);
          if (c.k && (c.k.c === 'bb' && (c.k.d > 13 || c.h > 2.95) || c.k.c === '#' && c.w > 1.5 && c.k.d > 8)) c.k = null; // two signs that overlap, or a grace note
          if (c.k && (c.k.c === 'b' || c.k.c === 'n')) { // a flat ends at the bottom left, a natural at the bottom right
            let m = 0, n = 0; for (let j = 12; j < 14; j++) for (let i = 0; i < 8; i++) { n += f[j * 8 + i]; m += f[j * 8 + i] * (i + 0.5); }
            c.k.c = m / (n || 1) > 4.6 ? 'n' : 'b';
          }
          if (c.w < 1.15 && c.h > 2.3 && c.h < 3.3 && (!c.k || c.k.c === '#')) {
            if (openCorners(f)) c.k = { c: 'n', d: Math.min(9, c.k?.d ?? 9) };
          }
          if (c.x0 > s.x0 + 5 * S && c.w > 1.4 && c.w < 2.6 && c.h > 1.7 && c.h < 6) { // a clef change in the middle of a line is printed smaller
            let d = Math.min(7.5, c.k ? c.k.d : 99), found = null; const forms = [f]; if (c.w > 1.85 && c.h < 3.2) for (const cut of [0.84, 0.78]) { const body = { ...c, x1: c.x0 + Math.round(cut * (c.x1 - c.x0)) }; forms.push(features((x, y) => at(x, y) === c.id, body, S)); } // (its two dots may be stuck to an F clef)
            for (const form of forms) for (const z of [0.67, 0.73, 0.79]) { const q = Float32Array.from(form); q[FW * FH] /= z; q[FW * FH + 1] /= z; const v = classify(q); if (v && (v.c === 'G' || v.c === 'F') && v.d < d) { d = v.d; found = v; } }
            if (found && Math.abs(pos(c.cx, c.cy) - (found.c === 'G' ? 4 : 2.5)) < 2) c.k = { ...found, small: true };
          }
        }
      }
      if (opt.collect) opt.collect({ comps, at, S, sym, k, tan, w0, h0, w, h });
      const is = (c, ...n) => c?.k && n.includes(c.k.c);

      // clefs: known shapes, or by size at the start of the line
      const start = sys.bars.find((x) => x < s.x0 + 3 * S) ?? s.x0;
      const clefs = comps.filter((c) => is(c, 'G', 'F') && c.cy > s.top(c.cx) - S && c.cy < s.top(c.cx) + 5 * S).map((c) => ({ x: c.x1, c: c.k.c, comp: c })).concat(stuck);
      let first = clefs.find((c) => c.comp.x0 < start + 3.5 * S);
      if (!first) {
        const big = comps.filter((c) => c.x0 > start - S * 0.3 && c.x0 < start + 3 * S && c.h > 2 && c.w > 1.2 && c.w < 4 && c.h < 9).sort((p, q) => q.n - p.n)[0];
        if (big) { first = { x: big.x1, c: big.h > 5 ? 'G' : 'F', comp: big }; clefs.unshift(first); }
      }
      clefs.sort((p, q) => p.x - q.x);
      const skip = new Set(clefs.map((c) => c.comp.id));

      // key signature: a row of sharps or flats right after the clef
      let kx = first ? first.x : start + 3 * S, key = 0;
      const accY = (c) => (c.k.c === 'b' || c.k.c === 'bb' ? c.y1 - 0.7 * S : c.cy);
      const row = comps.filter((c) => is(c, '#', 'b') && c.x0 > kx - S * 0.3).sort((p, q) => p.cx - q.cx);
      const order = { '#': [0, 3, -1, 2, 5, 1, 4], b: [4, 1, 5, 2, 6, 3, 7] };
      const shift = first?.c === 'F' ? 2 : 0;
      // the part of a shape between two columns, as a shape of its own
      const part = (c, xa, xb) => { const o = { x0: 1e9, x1: -1, y0: 1e9, y1: -1, n: 0 }; for (let y = c.y0; y <= c.y1; y++) for (let x = xa; x <= xb; x++) if (at(x, y) === c.id) { o.n++; if (x < o.x0) o.x0 = x; if (x > o.x1) o.x1 = x; if (y < o.y0) o.y0 = y; if (y > o.y1) o.y1 = y; }
        if (o.n < 0.3 * S * S) return null; o.cx = (o.x0 + o.x1) / 2; o.cy = (o.y0 + o.y1) / 2; o.w = (o.x1 - o.x0 + 1) / S; o.h = (o.y1 - o.y0 + 1) / S; o.k = classify(features((x, y) => at(x, y) === c.id && x <= xb && x >= xa, o, S)); return o; };
      const fits = (o, sign) => o && Math.abs(key) < 7 && (!key || Math.sign(key) === (sign === '#' ? 1 : -1)) && Math.abs(pos(o.cx, sign === 'b' ? o.y1 - 0.7 * S : o.cy) - order[sign][Math.abs(key)] - shift) < 0.8;
      const near = comps.filter((c) => c.x1 > kx + 0.2 * S && c.x0 < kx + 11 * S && c.h > 1.9 && c.w > 0.55 && !skip.has(c.id) && c.cy > s.top(c.cx) - 1.5 * S && c.cy < s.top(c.cx) + 5.5 * S).sort((p, q) => p.x0 - q.x0); let torn = false;
      for (const c of near) {
        if (c.x0 - kx > (key ? 0.9 : 2.2) * S) break;
        if (is(c, '#', 'b') && (c.w < 1.5 || c.k.d < 6)) { if (!fits(c, c.k.c)) break; key += c.k.c === '#' ? 1 : -1; kx = c.x1; skip.add(c.id); continue; }
        if (c.w < 1.4 || c.w > 8 || c.h > 6.5) { if (c.w < 1.5 && c.h < 3.4 && c.x0 - kx < 0.6 * S && key && !is(c, 'n')) torn = true; break; }
        let from = c.x0, got = 0;
        while (c.x1 - from > 0.6 * S && Math.abs(key) < 7) { // several signs that touch: cut off one after the other
          let best = null; for (const sign of key ? [key > 0 ? '#' : 'b'] : ['b', '#']) for (let e = 0.75; e <= 1.5; e += 1 / S) { const o = part(c, from, Math.min(c.x1, Math.round(from + e * S))); if (!o || !o.k || o.k.c !== sign || o.h > 3.4 || !fits(o, sign)) continue; if (!best || o.k.d < best.o.k.d) best = { o, sign }; if (from + e * S > c.x1) break; }
          if (!best) break; key += best.sign === '#' ? 1 : -1; got++; from = best.o.x1 + 1; kx = best.o.x1;
        }
        if (got && c.x1 - from < 0.6 * S) { skip.add(c.id); continue; } torn = got > 0 || !!key; if (got) skip.add(c.id); break;
      }
      // time signature: the first shape after x, one number in the upper half of the staff and one in the lower half
      const m1 = (from, to) => m3(from, to, 0.25) || m3(from, to, 1.2) || m3(from, to, 1.45, 2.1); // (handwritten styles use taller numbers, a 4 even hangs out below)
      const m3 = (from, to, more, down = more) => {
        const t0 = s.top(from), cut = [Math.round(t0 - more * S), Math.round(t0 + 2 * S), Math.round(t0 + (4 + down) * S)], col = (x, k) => { for (let y = cut[k]; y < cut[k + 1]; y++) if (sym(x, y)) return true; return false; };
        let a = Math.round(from); let e = a, gap = 0; for (let x = a; x < a + 0.35 * S; x++) if (!col(x, 0) && !col(x, 1)) { a = x; break; } // (what is left of a bar line)
        for (;;) { while (a < to && !col(a, 0) && !col(a, 1)) a++; if (a >= to) return null;
          e = a; gap = 0; for (let x = a; x < a + (more > 1 ? 4.3 : 3.4) * S && gap < 0.4 * S; x++) if (col(x, 0) || col(x, 1)) { e = x; gap = 0; } else gap++;
          if (e - a > 0.35 * S) break; a = e + 1; } // (skip specks and the clef's dots)
        if (e - a > (more > 1 ? 4.1 : 3.2) * S || e - a < 0.7 * S) return null;
        const inner = (x, k) => { for (let y = cut[k] + Math.round(0.35 * S); y < cut[k + 1] - Math.round((k ? 0.35 : 0.1) * S); y++) if (sym(x, y)) return true; return false; };
        const number = (k) => { const runs = []; for (let x = a; x <= e; x++) if (inner(x, k)) { if (runs.length && x - runs.at(-1)[1] < 2) runs.at(-1)[1] = x; else runs.push([x, x]); }
          let v = 0, d = 0; const one = (p, q) => { const o = shapeIn(sym, p, q, cut[k] + (k ? Math.round(0.1 * S) : 0), cut[k + 1], S), c = o && o.h > 1.5 && classify(o.f, true); if (opt.debug) (sys.digits ||= []).push([Math.round(from), p, q, k, o && +o.w.toFixed(2), o && +o.h.toFixed(2), c && c.v, c && +c.d.toFixed(1)]); if (c) { v = v * 10 + c.v; d = Math.max(d, c.d); } return !!c; };
          while (runs.length > 2) { let g = 1e9, at0 = 0; for (let i = 1; i < runs.length; i++) if (runs[i][0] - runs[i - 1][1] < g) { g = runs[i][0] - runs[i - 1][1]; at0 = i; } if (g > 0.25 * S) return null; runs[at0 - 1][1] = runs[at0][1]; runs.splice(at0, 1); }
          if (runs.length === 2 && runs[1][1] - runs[0][0] < 1.9 * S) runs.splice(0, 2, [runs[0][0], runs[1][1]]); // one open number, like a 6
          if (!runs.length) return null; // the serifs reach a little further than the middle of a number
          const mid = runs.length > 1 ? (runs[0][1] + runs[1][0]) >> 1 : 0; runs[0][0] = Math.max(a, runs[0][0] - Math.round(0.45 * S)); runs.at(-1)[1] = Math.min(e, runs.at(-1)[1] + Math.round(0.45 * S)); if (mid) { runs[0][1] = mid; runs[1][0] = mid + 1; }
          for (const [p, q] of runs) if (!one(p, q)) { if (q - p < 1.8 * S) return null; let cutAt = p, low = 1e9; for (let x = Math.round(p + 0.3 * S); x < q - 0.5 * S; x++) { let n = 0; for (let y = cut[k]; y < cut[k + 1]; y++) if (sym(x, y)) n++; if (n < low) { low = n; cutAt = x; } } if (!one(p, cutAt) || !one(cutAt + 1, q)) return null; }
          return { v, d }; };
        const top = number(0), low = number(1); if (!top || !low || ![2, 4, 8, 16].includes(low.v) || !top.v || top.v > 24 || top.d > 17 || low.d > 17) return null;
        return { len: (top.v * 4) / low.v, num: top.v, den: low.v, d: Math.max(top.d, low.d), x0: a, x1: e };
      };
      const m0 = m1(kx + 1, kx + 4 * S); if (m0) for (const c of comps) if (c.x0 >= m0.x0 - 3 && c.x1 <= m0.x1 + 3 && c.cy > s.top(c.cx) - S && c.cy < s.top(c.cx) + 5 * S) skip.add(c.id);
      // any two shapes stacked in the upper and lower half of the staff right after the key are the time signature too
      const half = (c, k) => c.x0 > kx - S * 0.2 && c.x0 < kx + 4.5 * S && c.h > 1.5 && c.h < 2.45 && c.w > 0.6 && c.w < 2.6 && Math.abs(c.cy - (s.top(c.cx) + (1 + 2 * k) * S)) < 0.4 * S; let timeEnd = m0 ? m0.x1 : kx;
      for (const a of comps) if (half(a, 0)) for (const c of comps) if (half(c, 1) && Math.abs(a.cx - c.cx) < 0.5 * S) { skip.add(a.id); skip.add(c.id); timeEnd = Math.max(timeEnd, a.x1, c.x1); }
      for (const c of comps) if (c.x0 > kx && c.x0 < kx + 4.5 * S && c.w > 0.6 && c.w < 2.6 && c.h > 3.5 && c.h < 4.7 && Math.abs(c.cy - s.top(c.cx) - 2 * S) < 0.3 * S && m0 && c.x0 < m0.x1) { skip.add(c.id); timeEnd = Math.max(timeEnd, c.x1); }
      const headFrom = timeEnd + 0.3 * S;
      const meter = m1;
      (sys.keyEnd ||= [])[si] = kx; (sys.meters ||= [[], []])[si] = m0 ? [{ x: X0, ...m0 }] : [];
      // a new key or a new time in the middle of a line stands right after a bar line
      (sys.turns ||= [[], []])[si] = []; const quiet = [];
      for (const bar of sys.bars) { if (bar < headFrom + S) continue;
        let at0 = bar, k2 = 0, any = 0, naturals = 0; const used = [];
        const small = clefs.find((c) => c.comp.x0 > bar && c.comp.x0 < bar + 2 * S); if (small) at0 = small.x;
        const cl = [...clefs].reverse().find((c) => c.x < at0 + 1)?.c ?? first?.c, sh = cl === 'F' ? 2 : 0, limit = at0 + 14 * S;
        const next = comps.filter((c) => c.x0 > at0 - 0.1 * S && c.x0 < limit && c.h > 1.8 && c.h < 3.6 && c.w > 0.5 && !skip.has(c.id) && c.cy > s.top(c.cx) - 1.6 * S && c.cy < s.top(c.cx) + 5.6 * S).sort((p, q) => p.x0 - q.x0);
        for (const c of next) { if (!is(c, '#', 'b', 'n') || (c.w > 1.5 && c.k.d > 6) || c.x0 - at0 > (any ? 0.95 : 1.9) * S) break;
          if (is(c, 'n')) { if (k2) break; naturals++; } else { const sign = c.k.c === '#' ? 1 : -1; if (k2 && Math.sign(k2) !== sign) break; if (Math.abs(k2) > 6 || Math.abs(pos(c.cx, accY(c)) - order[c.k.c][Math.abs(k2)] - sh) > 0.8) break; k2 += sign; }
          any++; used.push(c); at0 = c.x1; }
        const m2 = meter(at0 + 1, at0 + 2.6 * S); let okKey = any > 0;
        if (any && !m2) { const l = used.at(-1), nx = next.find((c) => c.x0 > l.x1); // an ordinary sign stands close to its own note
          const y = Math.round(l.k.c === 'b' ? l.y1 - 0.7 * S : l.cy); let near = false; for (let x = Math.round(l.x1 + 0.1 * S); x < l.x1 + 1.5 * S && any < 3; x++) { let n = 0; for (let d = -2; d <= 2; d++) if (sym(x, y + d)) n++; if (n > 4) { near = true; break; } } if (near) okKey = false; }
        if (okKey) { quiet.push([used[0].x0, used.at(-1).x1]); sys.turns[si].push({ x: bar, key: k2 }); for (const c of used) skip.add(c.id); }
        if (m2) { quiet.push([m2.x0 - 2, m2.x1 + 2]); sys.meters[si].push({ x: bar, ...m2 }); for (const c of comps) if (c.x0 >= m2.x0 - 2 && c.x1 <= m2.x1 + 2 && c.cy > s.top(c.cx) - S && c.cy < s.top(c.cx) + 5 * S) skip.add(c.id); }
      }
      sys.clefs[si] = clefs.map((c) => ({ x: c.x, c: c.c })); sys.keys[si] = key; (sys.torn ||= [])[si] = torn;

      // note heads
      const heads = [];
      const ledger = (x, p, open) => { // heads outside the staff need short ledger lines
        if (p >= -1.5 && p <= 9.5) return true;
        for (let l = p < 0 ? -2 : 10; p < 0 ? l > p - 0.6 : l < p + 0.6; l += p < 0 ? -2 : 2) { // every one between staff and head
          const y = Math.round(s.top(x) + (l * S) / 2); let ok = false;
          for (let d = -3; d <= 3 && !ok; d++) { let n = 0; for (let i = -1.25 * S; i <= 1.25 * S; i++) if (ink(Math.round(x + i), y + d)) n++; ok = n > (open && Math.abs(l - p) < 0.6 ? 0.75 : 1.2) * S; }
          if (!ok) return false;
        }
        return true;
      };
      const cand = [], inside = spread(mask), around = spread(ring), most = Math.floor(mask.length * 0.13);
      for (let p = -14; p <= 22; p++) for (let x = Math.round(headFrom); x < X1 - 2; x++) {
        const yc = s.top(x) + (p * S) / 2;
        if (yc < Y0 + 2 || yc > Y1 - 2) continue;
        if (!sym(x, Math.round(yc))) continue;
        for (let d = -2; d <= 2; d++) {
          const y = Math.round(yc) + d, i0 = y * w + x; if (y < edge || y >= h - edge || x < edge || x >= w - edge) continue;
          let miss = 0; for (let i = 0; i < inside.length; i++) if (!r[i0 + inside[i]] && ++miss > most) break;
          if (miss > most) continue; const n = inside.length - miss;
          let o = 0; for (let i = 0; i < around.length; i++) o += r[i0 + around[i]];
          cand.push({ x, y, p, v: n / mask.length - Math.abs(d) * 0.015 - 0.2 * (o / ring.length) });
        }
      }
      cand.sort((p, q) => q.v - p.v);
      for (const c of cand) {
        if (heads.some((q) => Math.abs(q.x - c.x) < 0.95 * S && Math.abs(q.y - c.y) < 0.42 * S) || heads.some((q) => Math.abs(q.x - c.x) < 0.55 * S && Math.abs(q.y - c.y) < 0.8 * S)) continue;
        if (skip.has(at(c.x, c.y)) || quiet.some(([a, e]) => c.x > a && c.x < e)) continue;
        // use the middle of equally good places
        const same = cand.filter((q) => Math.abs(q.x - c.x) < 0.4 * S && Math.abs(q.y - c.y) < 0.3 * S && q.v > c.v - 0.03);
        const x = same.reduce((a, q) => a + q.x, 0) / same.length, y = same.reduce((a, q) => a + q.y, 0) / same.length;
        let a = Math.round(x), z = a; const yy = Math.round(y); // a beam is long and thick all the way; neighbouring heads may be joined by a thin bit of line
        const thick = (x) => { let n = 1; for (let k = 1; k < 0.32 * S && sym(x, yy - k); k++) n++; for (let k = 1; k < 0.32 * S && sym(x, yy + k); k++) n++; return n >= 0.3 * S; };
        while (z - a < 4 * S && sym(a - 1, yy) && thick(a - 1)) a--; while (z - a < 4 * S && sym(z + 1, yy) && thick(z + 1)) z++;
        // a head that rests on a beam still sticks out on one side
        const pokes = [-1, 1].some((m) => { const Y = Math.round(y + m * 0.3 * S), X = Math.round(x); if (!sym(X, Y)) return false; let l = X, e = X; while (X - l < 1.5 * S && sym(l - 1, Y)) l--; while (e - X < 1.5 * S && sym(e + 1, Y)) e++; const wd = (e - l + 1) / S; if (wd < 0.55 || wd > 1.35) return false; const far = Math.round(y + m * 0.72 * S); let k = 0; for (const o of [-0.5, -0.25, 0.25, 0.5]) if (sym(Math.round(x + o * S), far)) k++; return k < 2; });
        if (z - a > 2.9 * S && !pokes) continue;
        const beam = [-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3].some((m) => [-0.2, 0, 0.2].some((o) => { let n = 0; for (const dir of [-1, 1]) for (let t = dir > 0 ? 0 : 1, miss = 0; t < 3.4 * S && miss < 2; t++) { const X = Math.round(x + dir * t), Y0 = Math.round(y + o * S + m * dir * t); let k = 0; for (let e = -0.17 * S; e <= 0.17 * S; e++) if (sym(X, Math.round(Y0 + e))) k++; if (k >= 0.3 * S) { n++; miss = 0; } else miss++; } return n > 3.3 * S; }));
        if (beam && !pokes) continue; // a slanted beam, or two that touch
        heads.push({ x, y, fill: true });
      }
      // hollow heads: small closed holes, looked for with the staff lines still there. A line through
      // the head cuts its hole in two, so pieces right above each other are joined first.
      const WW = X1 - X0, stack = [], big = 1.5 * S * S; let holes = [], ink = null;
      const white = (dark) => { ink = dark; const hs = new Uint8Array(WW * (Y1 - Y0)), holes = [];
      for (let y = Y0 + 1; y < Y1 - 1; y++) for (let x = Math.round(headFrom); x < X1 - 1; x++) {
        const i = (y - Y0) * WW + x - X0; if (hs[i] || ink(x, y)) continue;
        stack.length = 0; stack.push(i); hs[i] = 1; const o = { n: 0, x0: x, x1: x, y0: y, y1: y, sx: 0, sy: 0 };
        while (stack.length) {
          const j = stack.pop(), a = (j % WW) + X0, e = ((j / WW) | 0) + Y0; o.n++; o.sx += a; o.sy += e;
          if (a < o.x0) o.x0 = a; if (a > o.x1) o.x1 = a; if (e < o.y0) o.y0 = e; if (e > o.y1) o.y1 = e;
          if (a > X0 && !hs[j - 1] && !ink(a - 1, e)) { hs[j - 1] = 1; stack.push(j - 1); }
          if (a < X1 - 1 && !hs[j + 1] && !ink(a + 1, e)) { hs[j + 1] = 1; stack.push(j + 1); }
          if (e > Y0 && !hs[j - WW] && !ink(a, e - 1)) { hs[j - WW] = 1; stack.push(j - WW); }
          if (e < Y1 - 1 && !hs[j + WW] && !ink(a, e + 1)) { hs[j + WW] = 1; stack.push(j + WW); }
        }
        if (o.n < big && o.n > 0.012 * S * S && o.x1 - o.x0 < 1.35 * S && o.y1 - o.y0 < 1.05 * S) holes.push(o);
      }
      holes.sort((p, q) => p.y0 - q.y0);
      for (let i = 0; i < holes.length; i++) for (let j = i + 1; j < holes.length; j++) {
        const p = holes[i], q = holes[j]; if (!p || !q || p.dead || q.dead) continue;
        const over = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0), gap = q.y0 - p.y1;
        const cutAt = pos((p.x0 + q.x1) / 2, (p.y1 + q.y0) / 2); if (q.sx / q.n > p.sx / p.n - 0.35 * S && Math.abs(cutAt - Math.round(cutAt / 2) * 2) > 0.6) continue; // (only a line cuts a hole, not the walls of two heads on top of each other)
        if (over < -0.35 * S || gap < 0 || gap > T + 0.22 * S || q.y1 - p.y0 > 1.02 * S || Math.max(p.x1, q.x1) - Math.min(p.x0, q.x0) > 1.35 * S) continue;
        if (q.sx / q.n > p.sx / p.n + 0.12 * S && Math.min(p.n, q.n) < 0.4 * Math.max(p.n, q.n) || Math.min(p.n, q.n) < 0.03 * S * S) continue; // just the gap between the head and its stem
        Object.assign(p, { n: p.n + q.n, sx: p.sx + q.sx, sy: p.sy + q.sy, x0: Math.min(p.x0, q.x0), x1: Math.max(p.x1, q.x1), y1: q.y1, cut: true }); q.dead = true;
      }
      return holes.filter((o) => !o.dead); };
      holes = white((x, y) => b[y * w + x] === 1); holes.push(...white((x, y) => firm[y * w + x] === 1).filter((q) => !holes.some((o) => o.n > 0.07 * S * S && Math.abs(o.sx / o.n - q.sx / q.n) < 0.5 * S && Math.abs(o.sy / o.n - q.sy / q.n) < 0.4 * S)));
      ink = (x, y) => b[y * w + x] === 1;
      const stemAt = (lo, hi, y0) => { for (const edge of [lo + 1, hi - 1]) for (let d = -2; d <= 3; d++) for (const dir of [-1, 1]) { let x = edge + (edge < (lo + hi) / 2 ? d : -d), n = 0, miss = 0; for (let y = Math.round(y0); miss < 2 && y > Y0 && y < Y1; y += dir) { if (ink(x, y) || ink(x - 1, y) || ink(x + 1, y)) { n++; miss = 0; } else miss++; } if (n > 2.3 * S) return true; } return false; }; // (signs are not that tall)
      for (const o of holes) {
        const bw = (o.x1 - o.x0 + 1) / S, bh = (o.y1 - o.y0 + 1) / S, cx = o.sx / o.n, cy = o.sy / o.n;
        if (o.dead || o.n < 0.07 * S * S || bw < 0.3 || bh < 0.25 || o.n / (bw * bh * S * S) > (o.cut ? 0.8 : 0.88)) continue;
        let l = 0, e = 0, width = 9, lo = 1e9, hi = 0; // outer width, a little above and below the middle
        for (const d of [-0.14, 0.14]) {
          const yy = Math.round(cy + d * S), reach = 0.75 * S; let a = Math.round(cx), z = a;
          while (cx - a < 1.3 * S && !sym(a, yy)) a--; let u = a; while (a - u < reach && sym(u, yy)) u--;
          while (z - cx < 1.3 * S && !sym(z, yy)) z++; let v = z; while (v - z < reach && sym(v, yy)) v++;
          lo = Math.min(lo, u); hi = Math.max(hi, v); if ((v - u - 1) / S < width) { width = (v - u - 1) / S; l = u; e = v; }
        }
        if ((o.cut || (o.n / (bw * bh * S * S) < 0.55 && !sys.bars.some((x) => Math.abs(x - lo) < 0.5 * S || Math.abs(x - hi) < 0.5 * S))) && width < 1.02 && (hi - lo - 1) / S > 1.1 && (hi - lo - 1) / S < 1.6 && stemAt(lo, hi, cy)) { width = (hi - lo - 1) / S; l = lo; e = hi; } // a line runs through the hole and hides part of the rim
        if (width < 1.02 || width > 2.4 || quiet.some(([a, e]) => cx > a && cx < e)) continue;
        const X = width < 1.9 ? (l + e) / 2 : cx, mid = (o.y0 + o.y1) / 2, far = (y) => Math.abs(pos(X, y) - Math.round(pos(X, y))), Y = o.cut && far(mid) > 0.3 && far(cy) < far(mid) ? cy : mid, off = far(Y);
        if (off > 0.42) continue;
        // the rim must be ink of its own, not just staff lines closing a gap
        let rim = 0; const RAYS = 28;
        for (let i = 0; i < RAYS; i++) {
          const A = (i * 2 * Math.PI) / RAYS, ux = Math.cos(A), uy = Math.sin(A); let inside = false;
          for (let t = 0.1 * S; t < 1.05 * S; t++) { const x = Math.round(cx + ux * t), y = Math.round(cy + uy * t); if (o.cut && !inside && Math.abs(uy) > 0.3 && t < 0.25 * S) continue; if (ink(x, y)) { if (sym(x, y) || sym(x, y - 1) || sym(x, y + 1)) { rim++; break; } if (!o.cut || t > 0.3 * S) break; } }
        }
        if (opt.debug) (sys.rims ||= []).push({ x: X, y: Y, rim: rim / RAYS });
        if (rim < RAYS * (width > 1.4 && !o.cut ? 0.74 : 0.8)) continue;
        const c = comps[at(Math.round(X), Math.round(o.y0 - 1)) - 1] || comps[at(l + 1, Math.round(cy)) - 1]; if (is(c, '#', 'b', 'n', 'd', 'G', 'F') && c.k.d < 14) continue;
        const i0 = heads.findIndex((q) => Math.abs(q.x - X) < 0.9 * S && Math.abs(q.y - Y) < 0.62 * S);
        if (i0 >= 0) { if (heads[i0].fill && o.n > 0.14 * S * S && Math.abs(heads[i0].x - cx) < 0.4 * S && Math.abs(heads[i0].y - cy) < 0.35 * S) heads.splice(i0, 1); else continue; }
        heads.push({ x: X, y: Y, fill: false, width });
      }

      // stems
      for (const q of heads) {
        q.p = Math.round(pos(q.x, q.y));
        let best = null, rest = null; const both = {};
        for (const side of [1, -1]) for (let o = 0.35; o <= 0.9; o += 1 / S) {
          const x = Math.round(q.x + side * o * S);
          for (const dir of [-1, 1]) {
            let y = Math.round(q.y), X = x, miss = 0, n = 0, last = y; const slim = () => !(sym(X - 4, last) && sym(X + 4, last));
            while (miss <= (Math.abs(y - q.y) < 1.2 * S ? 3 : 2) && y > Y0 && y < Y1 - 1) { y += dir; if (sym(X, y)) { miss = 0; n++; last = y; } else if (sym(X + 1, y)) { X++; miss = 0; n++; last = y; } else if (sym(X - 1, y)) { X--; miss = 0; n++; last = y; } else if (sym(X + 2, y) && slim()) { X += 2; miss = 0; n++; last = y; } else if (sym(X - 2, y) && slim()) { X -= 2; miss = 0; n++; last = y; } else miss++; } // (a thin stem in a small picture zigzags)
            const len = Math.abs(last - q.y) / S;
            // up stems sit on the right, down stems on the left (the other way round only inside clusters)
            const good = len + ((side === 1) === (dir === -1) ? 0.6 : 0);
            if (len > 1.9 && Math.abs(X - x) < 0.35 * S && (!best || good > best.good + 0.12)) {
              let wide = 0; for (let t = 0.8; t < 1.8; t += 0.2) { const yy = Math.round(q.y + dir * t * S); if (sym(Math.round(X - 0.3 * S), yy) && sym(Math.round(X + 0.3 * S), yy)) wide++; }
              if (wide < 4) best = { x: X, y: last, dir, side, len, good }; else if ((side === 1) === (dir === -1) && !(rest?.len > len)) rest = { x: X, y: last, dir, side, len, good };
            }
            if (len > 2.2 && (side === 1) === (dir === -1) && Math.abs(X - x) < 0.35 * S && !(both[dir]?.len > len - 0.12)) { let wide = 0; for (let t = 0.8; t < 1.8; t += 0.2) { const yy = Math.round(q.y + dir * t * S); if (sym(Math.round(X - 0.3 * S), yy) || sym(Math.round(X + 0.3 * S), yy)) wide++; }
              if (wide < 3) both[dir] = { x: X, y: last, dir, side, len, good };
            }
          }
        }
        q.stem = best; q.stems = both; q.close = !best && q.fill && rest;
      }
      for (const q of heads) if (q.close && heads.some((o) => o !== q && o.stem && o.stem.dir === q.close.dir && Math.abs(o.x - q.x) < 4.5 * S && Math.abs(o.stem.y - q.close.y) < 1.1 * S)) q.stem = q.close; // a head that rests on the beams of its group
      if (opt.debug) (sys.raw ||= []).push(...heads.map((q) => ({ ...q, led: ledger(q.x, q.p, !q.fill), si })));
      if (opt.debug) (sys.cand ||= []).push(...cand);
      if (opt.debug) (sys.kinds ||= []).push(...comps.filter((c) => c.k));
      // the gap between two flags looks like a hollow head, but it sits on a black note's stem
      const onStem = (q) => heads.some((f) => f.fill && f.stem && Math.abs(Math.abs(f.stem.x - q.x) - 0.6 * S) < 0.45 * S && (f.stem.dir < 0 ? q.y < f.y - 0.8 * S && q.y > f.stem.y - 0.3 * S : q.y > f.y + 0.8 * S && q.y < f.stem.y + 0.3 * S));
      let ok = heads.filter((q) => {
        if (!q.fill && onStem(q)) return false;
        if (!ledger(q.x, q.p, !q.fill)) return false;
        if (q.fill) return !!q.stem;
        if (q.stem && (q.stem.side === 1) !== (q.stem.dir === -1) && q.width < 1.25 && !heads.some((o) => o !== q && Math.abs(o.x - q.x) < 1.5 * S && Math.abs(o.y - q.y) < 0.8 * S) && !heads.some((o) => o !== q && !o.fill && o.stem && Math.abs(o.x - q.x) < 0.4 * S && Math.abs(o.stem.x - q.stem.x) < 0.4 * S && (o.stem.side === 1) === (o.stem.dir === -1) && (o.stem.y - q.y) * o.stem.dir > 1.2 * S)) return false; // a hole between a flag and a rest
        return q.stem ? true : !q.fill && comps.some((c) => is(c, 'r4', 'r8', 'r16') && c.k.d < 6 && q.x > c.x0 - 0.5 * S && q.x < c.x1 + 0.5 * S && q.y > c.y0 && q.y < c.y1) ? false : (q.width > 1.25 && q.p >= -9 && q.p <= 17 && !sys.bars.some((x) => Math.abs(x - q.x) < 1.1 * S)); // (two ties that cross a bar line look like a whole note)
      });

      for (const q of [...ok]) if (q.fill && q.stem && q.stems[1] && q.stems[-1]) { const other = q.stems[-q.stem.dir]; if (Math.abs(other.x - q.stem.x) > 0.7 * S) { const t = { ...q, stem: other, twin: q }; q.twin = t; ok.push(t); } }
      // heads on one stem form a chord
      const chords = [];
      for (const q of ok.sort((p, z) => p.x - z.x)) {
        const c = q.stem && chords.find((c) => c.stem && c.stem.dir === q.stem.dir && Math.abs(c.stem.x - q.stem.x) < 0.3 * S && Math.min(c.lo, q.stem.dir < 0 ? q.stem.y : q.y) <= Math.max(c.hi, q.y) && Math.abs(c.stem.y - q.stem.y) < 0.8 * S)
          || (!q.stem && chords.find((c) => !c.stem && Math.abs(c.x - q.x) < 1.5 * S));
        if (c) { c.heads.push(q); c.lo = Math.min(c.lo, q.y); c.hi = Math.max(c.hi, q.y); } else chords.push({ heads: [q], stem: q.stem, x: q.x, lo: Math.min(q.y, q.stem?.y ?? q.y), hi: Math.max(q.y, q.stem?.y ?? q.y) });
      }
      // two heads a step apart sit on both sides of one stem: put them back together
      for (let i = 0; i < chords.length; i++) for (let j = i + 1; j < chords.length; j++) {
        const a = chords[i], c = chords[j]; if (!a.stem || !c.stem || a.heads[0].fill !== c.heads[0].fill || Math.abs(a.stem.x - c.stem.x) > 0.4 * S || Math.min(a.hi, c.hi) - Math.max(a.lo, c.lo) < 0.3 * S) continue;
        if (!a.heads.some((u) => c.heads.some((v) => Math.abs(u.p - v.p) <= 1))) continue;
        const all = [...a.heads, ...c.heads], free = (st) => Math.min(...all.map((z) => Math.abs(z.y - st.y))), st = free(a.stem) > free(c.stem) ? a.stem : c.stem;
        Object.assign(a, { heads: all, stem: st, lo: Math.min(a.lo, c.lo), hi: Math.max(a.hi, c.hi) }); chords.splice(j--, 1);
      }
      // the head next to the beam may seem to hang on a stem that runs the other way, through the rest of its own chord
      const odd = (c) => c.stem && c.heads.every((z) => z.stem && !z.twin && (z.stem.side === 1) !== (z.stem.dir === -1));
      for (let i = chords.length; i--;) { const c = chords[i]; if (!odd(c)) continue;
        const a = chords.find((a) => a !== c && a.stem && a.stem.dir !== c.stem.dir && !odd(a) && a.heads[0].fill === c.heads[0].fill && Math.abs(a.stem.x - c.stem.x) < 0.75 * S && a.heads.some((z) => Math.abs(z.x - c.heads[0].x) < 0.4 * S) && c.heads.every((z) => (a.stem.y - z.y) * a.stem.dir > 1.2 * S));
        if (a) { a.heads.push(...c.heads); a.lo = Math.min(a.lo, c.lo); a.hi = Math.max(a.hi, c.hi); chords.splice(i, 1); } }
      for (let i = chords.length; i--;) { const c = chords[i], q = c.heads[0]; if (c.heads.length === 1 && q.fill && c.stem && c.stem.len < 2.45 && !q.twin && chords.some((o) => o !== c && o.stem && o.heads.some((z) => z.x - q.x > 1.3 * S && z.x - q.x < 2.3 * S && Math.abs(z.p - q.p) <= 1) && Math.abs(o.stem.y - c.stem.y) > S)) chords.splice(i, 1); } // a bold sharp in front of its note
      for (const c of chords) {
        const q = c.heads[0]; let d = 4;
        if (c.stem) {
          d = c.heads.filter((z) => z.fill).length * 2 >= c.heads.length ? 1 : 2;
          if (d === 1) for (let pass = 0, was = c.stem; pass < 2; pass++) {
            const { x, y, dir } = c.stem, near = dir < 0 ? c.heads.reduce((a, z) => Math.min(a, z.y), 1e9) : c.heads.reduce((a, z) => Math.max(a, z.y), -1);
            const stop = near + dir * 1.15 * S;
            const wide = (comps[at(Math.round(x), Math.round(y - dir * 2)) - 1]?.w || 0) > 2.4;
            const count = (o) => { // beams or flags beside the stem: the first starts at its tip, the others follow closely
              const X = Math.round(x + o * S); let n = 0, run = 0, last = y;
              for (let q2 = y + dir * Math.round(0.35 * S); ; q2 -= dir) {
                const inside = dir < 0 ? q2 <= stop : q2 >= stop, on = inside && sym(X, q2);
                if (on) run++;
                else {
                  if (run >= 0.26 * S && run < (wide ? 2.3 : 1.6) * S) { const at0 = Math.abs(q2 + dir * run - last) / S; if (at0 > (n ? 1.25 : 1.35)) break; n += wide && run > 1.02 * S ? (run > 1.75 * S ? 3 : 2) : 1; last = wide && run > 1.02 * S ? q2 + dir * 0.5 * S : q2 + dir * run; } // (beams can melt together next to the stem)
                  run = 0;
                }
                if (!inside) break;
              }
              return n;
            };
            const nb = Math.max(Math.min(count(0.4), count(0.55)), Math.min(count(-0.4), count(-0.55)));
            d = 1 / 2 ** Math.min(4, nb); if (nb || pass) { if (!nb) c.stem = was; break; }
            let X = x, last = y, miss = 0; for (let yy = y + dir; miss < 0.42 * S && yy > Y0 && yy < Y1 - 1; yy += dir) { const o = [0, 1, -1, 2, -2].find((o) => sym(X + o, yy)); if (o === undefined) miss++; else { X += o; miss = 0; last = yy; } } // a thin stem may be broken before it reaches its beam
            if (Math.abs(last - y) < 0.5 * S || Math.abs(X - x) > 0.3 * S) break; c.stem = { ...was, x: X, y: last };
          }
          c.x = c.heads.filter((z) => (z.x < c.stem.x) === (c.stem.dir < 0)).reduce((a, z, _, l) => a + z.x / l.length, 0) || c.x;
        }
        // augmentation dot
        const right = Math.max(...c.heads.map((z) => z.x));
        const dot = comps.some((o) => o.w > 0.18 && o.w < 0.65 && o.h > 0.18 && o.h < 0.65 && o.n > 0.45 * o.w * o.h * S * S && o.cx > right + 0.75 * S && o.cx < right + 2 * S && !(() => { let n = 0; for (let x = o.x1 + 2; x < o.x1 + 0.4 * S; x++) for (let y = Math.round(o.cy - 0.42 * S); y < o.cy + 0.42 * S; y++) { const q = comps[at(x, y) - 1]; if (q && q !== o && !q.k && q.h < 0.6 && q.w > 0.2 && q.y1 - q.y0 > 0.13 * S) n++; } return n > 2; })() && c.heads.some((z) => Math.abs(o.cy - z.y) < 0.68 * S));
        if (dot) d *= 1.5;
        if (c.heads.some((z) => z.twin)) c.twins = c.heads.filter((z) => z.twin).map((z) => z.twin);
        items.push({ dot, twins: c.twins, own: c.heads, x: c.x, staff: si, d, heads: c.heads.map((z) => ({ x: z.x, y: z.y, p: z.p })), stem: c.stem, g: c.stem && d < 1 ? si * 1e5 + (at(Math.round(c.stem.x), Math.round(c.stem.y)) || at(Math.round(c.stem.x), Math.round(c.stem.y - c.stem.dir * 2))) : 0 });
      }
      for (const it of items) if (it.twins && it.dot && it.d < 1) { // a dot next to a shared head belongs to the slower voice
        const o = items.find((q) => q !== it && q.staff === si && q.own?.some((z) => it.twins.includes(z))); if (o && o.d > it.d) { it.d /= 1.5; it.dot = false; }
      }
      for (const it of items) if (it.staff === si) { delete it.twins; delete it.own; }
      const line1 = items.filter((it) => it.staff === si && !it.rest).sort((a, b) => a.x - b.x); for (let i = 1; i < line1.length - 1; i++) { const [a, m, c] = [line1[i - 1], line1[i], line1[i + 1]]; // a digit on the beam steals a note from its group
        if (a.g % 1e5 && a.g === c.g && m.stem && m.g !== a.g && a.stem.dir === m.stem.dir && c.stem.dir === m.stem.dir) { const y = a.stem.y + ((c.stem.y - a.stem.y) * (m.stem.x - a.stem.x)) / (c.stem.x - a.stem.x || 1); const over = (m.stem.y - y) * m.stem.dir; if (over > -0.6 * S && over < 2.8 * S) { if (!(m.g % 1e5)) m.d = a.d; m.g = a.g; m.digit = true; } } }
      const beams = new Map(); for (const it of items) if (it.staff === si && it.g % 1e5) (beams.get(it.g) || beams.set(it.g, []).get(it.g)).push(it);
      for (const [g, l] of [...beams]) { // neighbouring groups that touch somewhere (a sharp, a ledger line) are still two groups
        l.sort((a, b) => a.stem.x - b.stem.x); let part = l, n = 0;
        for (let i = 1; i < l.length; i++) { const a = l[i - 1], c = l[i], wide = c.stem.x - a.stem.x; if (a.digit || c.digit || a.stem.dir !== c.stem.dir || wide < 0.8 * S) { if (part !== l) { part.push(c); c.g = part.g; } continue; }
          let on = 0, all = 0; for (let x = a.stem.x + 0.3 * S; x < c.stem.x - 0.3 * S; x++) { all++; const y = a.stem.y + ((c.stem.y - a.stem.y) * (x - a.stem.x)) / wide; for (let o = -0.6 * S; o < 0.6 * S; o++) if (sym(Math.round(x), Math.round(y + o))) { on++; break; } }
          if (on < 0.55 * all) { part = []; part.g = g + ++n / 1000; } if (part !== l) { part.push(c); c.g = part.g; } if (part.length === 1) beams.set(part.g, part); }
        if (n) { const own = l.filter((i) => i.g === g); beams.set(g, own); }
      }
      for (const [g, l] of beams) { // a digit that touches the beam is not a note
        const ups = l.filter((i) => i.stem.dir < 0), main = ups.length * 2 > l.length ? ups : l.filter((i) => i.stem.dir > 0); if (main.length < 2) continue;
        const line = (x) => { const a = main[0], b = main.at(-1); return a.stem.y + ((b.stem.y - a.stem.y) * (x - a.x)) / (b.x - a.x || 1); };
        if (l.length > 3) for (const i of l.slice(1, -1)) if (i.heads.length === 1 && main.includes(i) && (() => { const a = l[0], b = l.at(-1), y = a.stem.y + ((b.stem.y - a.stem.y) * (i.heads[0].x - a.stem.x)) / (b.stem.x - a.stem.x || 1); return (i.heads[0].y - y) * a.stem.dir > -0.6 * S; })()) { items.splice(items.indexOf(i), 1); const rest = l.filter((o) => o !== i); beams.set(g, rest); rest[0].digit = true; break; }
        if (main.length === l.length) continue;
        for (const i of l) if (!main.includes(i) && i.heads.length === 1 && Math.abs(i.heads[0].y - line(i.x)) < 2.2 * S) { items.splice(items.indexOf(i), 1); beams.set(g, main); main[0].digit = true; }
      }
      for (const l of beams.values()) if (l.length === 3 || l.length === 6) { // is there a small digit at the middle of the group?
        const mid = (l[0].x + l.at(-1).x) / 2, dir = l[0].stem.dir, tip = l.reduce((a, i) => a + i.stem.y / l.length, 0), low = dir < 0 ? Math.max(...l.flatMap((i) => i.heads.map((z) => z.y))) : Math.min(...l.flatMap((i) => i.heads.map((z) => z.y)));
        const digit = (y, sign) => comps.some((c) => c.w > 0.45 && c.w < 1.3 && c.h > 0.8 && c.h < 1.9 && Math.abs(c.cx - mid) < 0.9 * S && (c.cy - y) * sign > 0.2 * S && (c.cy - y) * sign < 2.6 * S);
        const out = (x) => { let n = 0; for (let y = 0.45; y < 1.9; y += 1 / S) if (sym(Math.round(x), Math.round(tip + dir * y * S + ((l.at(-1).stem.y - l[0].stem.y) * (x - (l[0].stem.x + l.at(-1).stem.x) / 2)) / (l.at(-1).stem.x - l[0].stem.x || 1)))) n++; return n; };
        const melted = () => { let n = 0, free = 0; for (let x = -1.7 * S; x < 1.7 * S; x++) { const o = out(mid + x); if (Math.abs(x) < 0.85 * S) { if (o > 0.1 * S) n++; } else if (Math.abs(x) > 1.2 * S && !o) free++; } return n > 0.5 * S && n < 1.4 * S && free > 0.85 * S; }; // the digit sits right on the beam
        const mids = l.filter((o) => o !== l[0] && o !== l.at(-1)), odd = mids.length && l.filter((o) => o.d !== l[0].d).length === 1 && mids.some((o) => o.d < l[0].d && Math.abs(o.stem.x - mid) < 2 * S);
        if (l.length === 6 && (digit(tip, dir) || digit(low, -dir) || melted())) for (const [i, o] of l.entries()) if (o.dot && l.every((q) => q === o || q.d === o.d / 1.5)) { o.d /= 1.5; o.dot = false; } // a tie that starts there is no dot
        if (l.some((i) => i.digit) || odd || melted() || digit(tip, dir) || digit(low, -dir)) { for (const i of l) i.three = true; // (the digit itself may have counted as one more beam)
          for (let i = 1; i < l.length - 1; i++) if (l[i - 1].d === l[i + 1].d && l[i].d !== l[i - 1].d && !l[i].dot && Math.abs(l[i].stem.x - mid) < 2.5 * S && l.every((o, j) => j === i || o.d === l[0].d)) l[i].d = l[0].d; }
      }
      // accidentals belong to the nearest head to their right at the same height
      const accs = comps.filter((c) => is(c, '#', 'b', 'n', 'x', 'bb') && !skip.has(c.id));
      for (const a of accs) {
        const p = pos(a.cx, accY(a)); let best = null;
        for (const it of items) if (it.staff === si) for (const z of it.heads) { const dx = (z.x - a.cx) / S; if (dx > 0.6 && dx < 5 && Math.abs(z.p - p) < 0.95) { const far = dx + 4 * Math.abs(z.p - p); if (!best || far < best.far) best = { z, dx, far }; } }
        if (best) { const twin = a.k.c === 'b' && (best.z.accX !== undefined && Math.abs(best.z.accX - a.cx) < 1.3 * S && best.z.acc === 'b' && Math.abs(best.z.accY - accY(a)) < 0.4 * S); best.z.acc = twin ? 'bb' : a.k.c; best.z.accX = a.cx; best.z.accY = accY(a); }
      }
      for (const it of items) if (it.staff === si) for (const z of it.heads) { // an accidental that touches its note
        if (z.acc) continue; const id = at(Math.round(z.x), Math.round(z.y)), x1 = Math.round(z.x - 0.7 * S), x0 = Math.round(z.x - 2.3 * S), y0 = Math.round(z.y - 1.9 * S), WX = x1 - x0, HY = Math.round(3.8 * S), c0 = comps[id - 1]; if (!c0 || c0.x0 > z.x - 1.15 * S) continue;
        const seen = new Uint8Array(WX * HY); for (let i = 0; i < WX * HY; i++) { if (seen[i] || at(x0 + (i % WX), y0 + ((i / WX) | 0)) !== id) continue; const st2 = [i], c = { x0: 1e9, x1: 0, y0: 1e9, y1: 0 }, own = new Set([i]); seen[i] = 1;
          while (st2.length) { const j = st2.pop(), x = j % WX, y = (j / WX) | 0; c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); for (let dy = -2; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) { const a = x + dx, e = y + dy, k = e * WX + a; if (a >= 0 && e >= 0 && a < WX && e < HY && !seen[k] && at(x0 + a, y0 + e) === id) { seen[k] = 1; own.add(k); st2.push(k); } } }
          const cw = (c.x1 - c.x0 + 1) / S, ch = (c.y1 - c.y0 + 1) / S; if (cw < 0.5 || cw > 1.4 || ch < 2.1 || ch > 3.5) continue; const f = features((x, y) => own.has(y * WX + x), c, S), k = classify(f); if (k && k.c === '#' && (cw < 0.82 || openCorners(f) || [5, 6, 7, 13, 14, 15, 96, 97, 98, 104, 105, 106].every((i) => f[i] < 0.05))) k.c = 'n'; if (opt.debug) (sys.touch ||= []).push([z.x | 0, z.p, k?.c, k?.d, cw, ch]); if (k && '#bn'.includes(k.c) && k.d < (k.c === 'n' && openCorners(f) ? 23 : 16)) { const p = pos(z.x, y0 + (k.c === 'b' ? c.y1 - 0.7 * S : (c.y0 + c.y1) / 2)); if (Math.abs(p - z.p) < 0.95) z.acc = k.c; }
        }
      }
      // a sign that touches something else (another sign, a stem, a bar line): slide the known shapes along the note's height
      const loose = new Set(accs.map((c) => c.id));
      for (const it of items) if (it.staff === si) for (const z of it.heads) { if (z.acc) continue;
        let left = z.x - 4.6 * S; for (const o of items) if (o.staff === si) for (const q of o.heads) if (q !== z && q.x < z.x - 1.3 * S && Math.abs(q.p - z.p) < 3 && q.x + 0.7 * S > left) left = q.x + 0.7 * S; left = Math.max(left, headFrom - 0.4 * S);
        const right = z.x - 0.62 * S; if (right - left < 0.8 * S) continue;
        let glued = false, cross = false; for (let x = Math.round(z.x - 2.3 * S); x < z.x - 1.1 * S && !cross; x += 2) for (const d of [-0.2, 0, 0.2]) { const c = comps[at(x, Math.round(z.y + d * S)) - 1]; if (c && !loose.has(c.id) && c.h < 1.5 && c.w < 1.7 && x >= left) { cross = true; break; } }
        for (let x = Math.round(left); x < right && !glued; x += 2) for (const d of [-0.45, 0.45]) { const c = comps[at(x, Math.round(z.y + d * S)) - 1]; if (c && !loose.has(c.id) && c.h > 1.4 && c.w > 0.9 && !is(c, 'r4', 'r8', 'r16', 'G', 'F')) { glued = true; break; } } if (!glued && !cross) continue;
        let best = null; const X0a = Math.round(left - 0.2 * S), WI = Math.round(right - X0a + 2), YA = Math.round(z.y - 2.2 * S), HI = Math.round(4.4 * S), I = new Int32Array((WI + 1) * (HI + 1)); // sums, so every window is quick to measure
        for (let y = 0; y < HI; y++) { let n = 0; for (let x = 0; x < WI; x++) { if (sym(X0a + x, YA + y)) { const c = comps[at(X0a + x, YA + y) - 1]; if (!(c && !c.k && c.w > 1 && c.h < 0.8 && c.n < 0.45 * c.w * c.h * S * S)) n++; } /* (not the ties) */ I[(y + 1) * (WI + 1) + x + 1] = I[y * (WI + 1) + x + 1] + n; } }
        const sum = (xa, ya, xb, yb) => I[yb * (WI + 1) + xb] - I[ya * (WI + 1) + xb] - I[yb * (WI + 1) + xa] + I[ya * (WI + 1) + xa];
        const onLedger = z.p % 2 === 0 && (z.p < -1 || z.p > 9), lineY = z.y - YA; // (its ledger line may run into the sign)
        for (const g of GLYPHS) { if (!['#', 'b', 'n', 'x', 'bb'].includes(g.c) || (!glued && g.c !== 'x')) continue; const most = g.c === 'b' ? 4.5 : g.c === 'x' ? (cross ? 16 : 9.5) : g.c === 'n' && onLedger ? 6.5 : 7.5; let top = best ? Math.min(most, best.d) : most; const gw = g.w * S, gh = g.h * S, drop = g.c === 'b' || g.c === 'bb' ? gh - 0.7 * S : gh / 2;
          for (let e = right; e - gw > left - 0.2 * S; e -= 1.5) for (const dy of [-2, 0, 2]) { const xa = e - gw - X0a, ya = z.y - drop + dy - YA; if (xa < 0 || ya < 0 || ya + gh > HI) continue; let d = 0;
            if (!(onLedger && g.c === 'n')) { let low = 0; for (let j = 0; j < 7 && low < top * 1.3; j++) for (let i = 0; i < 2; i++) { const p = Math.round(xa + (i * gw) / 2), q = Math.min(WI, Math.round(xa + ((i + 1) * gw) / 2)), u = Math.round(ya + (j * gh) / 7), v = Math.min(HI, Math.round(ya + ((j + 1) * gh) / 7)), f = sum(p, u, q, v) / ((q - p) * (v - u)) - rough(g)[j * 2 + i]; low += 8 * f * f; } if (low >= top * 1.3) continue; } // far off already in big blocks
            for (let j = 0; j < FH && d < top; j++) { if (onLedger && g.c === 'n' && ya + (j * gh) / FH < lineY + 2 && ya + ((j + 1) * gh) / FH > lineY - 2) continue; for (let i = 0; i < FW; i++) { const p = Math.round(xa + (i * gw) / FW), q = Math.max(p + 1, Math.round(xa + ((i + 1) * gw) / FW)), u = Math.round(ya + (j * gh) / FH), v = Math.max(u + 1, Math.round(ya + ((j + 1) * gh) / FH)), f = sum(p, u, Math.min(WI, q), Math.min(HI, v)) / ((q - p) * (v - u)) - g.f[j * FW + i] / 9; d += f * f; } }
            if (d < top) { best = { d, c: g.c, e, g }; top = d; } } }
        if (opt.debug) (sys.slid ||= []).push([z.x | 0, z.y | 0, best && best.c, best && +best.d.toFixed(1), best && best.e | 0]); if (best) z.acc = best.c;
        if (best?.c === 'b') { const g = best.g, gw = g.w * S, gh = g.h * S, ya = z.y - (gh - 0.7 * S); for (let e = best.e - 0.5 * S; e > best.e - 1.15 * S; e -= 1.5) for (const dy of [-2, 0, 2]) { const o = shapeIn(sym, Math.round(e - gw), Math.round(e), Math.round(ya + dy), Math.round(ya + dy + gh), S), v = o && classify(o.f); if (v && v.c === 'b' && v.d < 7) { z.acc = 'bb'; break; } } } // a second flat right before it
      }
      // rests
      for (const c of comps) {
        if (skip.has(c.id) || c.x0 < headFrom) continue;
        const p = pos(c.cx, c.cy); if (p < -1 || p > 9) continue;
        if (items.some((it) => it.staff === si && it.heads.some((z) => z.x > c.x0 - 0.3 * S && z.x < c.x1 + 0.3 * S && z.y > c.y0 - 0.3 * S && z.y < c.y1 + 0.3 * S))) continue;
        let d = 0;
        if (c.k && c.k.d > 8 && is(c, 'r4', 'r8', 'r16') && (c.k.d > 17 || items.some((i) => i.staff === si && !i.rest && i.g % 1e5 && i.x < c.x0 && items.some((o) => o.staff === si && o.g === i.g && !o.rest && o.x > c.x1)))) continue; // a grace note looks a bit like a rest
        if (is(c, 'r4')) d = 1; else if (is(c, 'r8')) d = 0.5; else if (is(c, 'r16')) d = 0.25;
        else if (c.h > 0.3 && c.h < 0.85 && c.w > 0.9 && c.w < (c.h > 0.6 ? 2.5 : 1.8) && c.n > 0.62 * c.w * c.h * S * S && p > 1.5 && p < 5) d = Math.abs(p - 2.5) < Math.abs(p - 3.5) ? 4 : 2;
        if (d) {
          if (comps.some((o) => o.w > 0.18 && o.w < 0.65 && o.h > 0.18 && o.h < 0.65 && o.x0 > c.x1 && o.x0 < c.x1 + S && Math.abs(pos(o.cx, o.cy) - 3) < 1.2)) d *= 1.5;
          items.push({ x: c.cx, y: c.cy, staff: si, d, rest: true, heads: [] });
        }
      }
      // octave lines: an 8 outside the staff with a dashed line after it. The dashes can be very faint, so look at the grey picture
      (sys.octaves ||= [[], []])[si] = [];
      const twoHoles = (c) => { let n = 0; for (const part of [0, 1]) { const ya = c.y0 + (part * (c.y1 - c.y0)) / 2, X = Math.min(c.x1, c.x0 + 1.4 * S); let hit = false; for (let y = Math.round(ya + 2); y < ya + (c.y1 - c.y0) / 2 - 1 && !hit; y++) { let was = 0, runs = 0; for (let x = c.x0; x <= X; x++) { const on = sym(x, y) ? 1 : 0; if (on && !was) runs++; was = on; } hit = runs > 1; } if (hit) n++; } return n === 2; };
      const inkAt = (y, x) => Math.min(g[(y - 5) * w + x], g[(y + 5) * w + x]) - Math.min(g[(y - 1) * w + x], g[y * w + x], g[(y + 1) * w + x]) > 22;
      const line = (y, x) => { let hit = 0, off = 0; for (let i = 0; i < 1.3 * S; i++) { const X = Math.round(x + i); if (X >= w - 1) break; if (inkAt(y, X)) hit++; else off++; } return hit > 0.3 * S && off > 0.12 * S; };
      const put = (c, end, up, y) => { for (let i = items.length; i--;) if (items[i].heads.length && items[i].heads.every((z) => z.x > c.x0 - 2 && z.x < c.x1 + 2 && z.y > c.y0 - 2 && z.y < c.y1 + 2)) items.splice(i, 1); /* the 8 itself is not a note */ if (!sys.octaves[si].some((o) => Math.abs(o.y - y) < 0.8 * S && o.x1 > c.x0 + 0.8 * S && o.x0 < c.x0)) sys.octaves[si].push({ x0: c.x0 - 0.6 * S, x1: end + 0.6 * S, up, y, far: up ? s.top(c.cx) - y : y - s.top(c.cx) - 4 * S }); };
      for (const c of comps) {
        if (!c.f || c.h < 0.9 || c.h > 2.8 || c.w < 0.45 || c.w > 4.8 || (pos(c.cx, c.cy) > -1.2 && pos(c.cx, c.cy) < 9.2) || c.y0 < 7 || c.y1 > h - 8 || c.y0 < s.top(c.cx) - 8 * S || c.y1 > s.top(c.cx) + 12 * S) continue; // (names and titles stand further away)
        const o8 = classify(c.f, 'o'), eight = !!o8 && o8.d < 12; if (!eight && (c.k || !twoHoles(c) || (pos(c.cx, c.cy) > (o8?.d < 18 ? -1.6 : -2.5) && pos(c.cx, c.cy) < (o8?.d < 18 ? 9.6 : 10.5)))) continue; const up = pos(c.cx, c.cy) < 0; let best = null;
        for (let y = Math.round(c.y0 - 0.2 * S); y <= c.y1 + 0.2 * S; y++) for (const gap of c.w < 1.7 && !eight ? [0.2, 2.6] : [0.2]) { let x = c.x1 + gap * S, bad = 0, n = 0, end = 0; while (x < X1 && bad < 2) { if (line(y, x)) { n++; bad = 0; end = x + 1.3 * S; } else bad++; x += 1.3 * S; } if (n > 1 && (!best || n > best.n)) best = { y, n, end }; }
        let steps = [], mid = 0, even = 0, end = c.x1, dots = 0, len = 0;
        if (best) {
          const starts = []; let was = 0; for (let x = c.x1 + Math.round(0.2 * S); x < Math.min(w - 1, best.end + 0.5 * S); x++) { const on = inkAt(best.y, x) ? 1 : 0; if (on && !was) starts.push(x); was = on; }
          const gaps = starts.slice(1).map((x, i) => x - starts[i]); steps = [...gaps].sort((p, q) => p - q); mid = steps[steps.length >> 1] || 0;
          let last = starts.at(-1) ?? c.x1; for (let i = 0; i < gaps.length; i++) if (gaps[i] > 2.2 * mid && gaps[i] > S) { last = starts[i]; steps = gaps.slice(0, i); break; } // the line stops and another one starts
          even = steps.length ? steps.filter((v) => Math.abs(v - mid) <= Math.max(1.5, 0.2 * mid)).length / steps.length : 0;
          for (let x = last; x < Math.min(w - 1, last + 1.2 * mid + 3); x++) if (inkAt(best.y, x)) end = x;
          for (let x = c.x1 + Math.round(0.2 * S); x < end; x++) { dots += inkAt(best.y, x) ? 1 : 0; len++; }
        }
        // the hook at the end points at the staff it belongs to; without one, look which side of the line the 8 is on
        const long = steps.length > (eight ? 3 : 7) && mid < 2.6 * S && even > (eight ? 0.6 : 0.8) && /* (lyrics can look like a short row of dashes) */ steps.length > 0.3 * (len / S) && dots < 0.93 * len && len > 3 * S;
        if (opt.debug) (sys.eights ||= []).push([c.x0, end | 0, best && best.y, o8 && +o8.d.toFixed(1), +c.w.toFixed(2), steps.length, +even.toFixed(2), long]);
        if (long) { let down = 0, over = 0; for (let x = end - 0.5 * S; x < end + 1.2 * S; x++) for (let t = 0.25 * S; t < 0.8 * S; t++) { if (sym(Math.round(x), Math.round(best.y + t))) down++; if (sym(Math.round(x), Math.round(best.y - t))) over++; }
          const side = down > 0.3 * S && over < 3 ? 1 : over > 0.3 * S && down < 3 ? -1 : Math.abs(c.cy - best.y) > 0.3 * S ? Math.sign(c.cy - best.y) : 0; if (side && (side > 0) !== up) continue; put(c, end, up, best.y); continue; }
        // over a single note there is only the 8 and a small hook
        if (!eight || o8.d > 8) continue; let hook = null; for (const q of comps) if (q !== c && q.x0 > c.x1 - 0.3 * S && q.x1 > c.x1 + 0.25 * S && q.x0 < c.x1 + 3.2 * S && q.w < 1.25 && q.h > 0.45 && q.h < 1.6 && !q.k && Math.abs(q.cy - c.cy) < 1.5 * S && (up ? q.y0 < c.cy + 0.3 * S : q.y1 > c.cy - 0.3 * S) && (!hook || q.x0 < hook.x0)) hook = q;
        if (hook) { const y = up ? hook.y0 : hook.y1; if (up ? y < c.cy + 0.3 * S : y > c.cy - 0.3 * S) put(c, hook.x1, up, Math.round(y)); }
      }
      // arcs, to recognise ties later
      (sys.arcs ||= [])[si] = comps.filter((c) => c.w > 0.9 && c.h < 1.9 && c.y1 - c.y0 >= 0.13 * S && c.n < 0.45 * c.w * c.h * S * S + 0.3 * S * S && c.w / c.h > 1.4).map((c) => ({ x0: c.x0, x1: c.x1, cy: c.cy, y0: c.y0, y1: c.y1 }));
      // an arc cut to pieces by staff lines: try thin curves between two heads at the same height
      const curve = (xa, xb, y, z0) => { if (xb - xa < 1.05 * S) return null;
        const near = heads.filter((h) => h.x > xa - S && h.x < xb + S && Math.abs(h.y - y) < 4 * S), ox = Math.floor(xa) - 1, oy = Math.floor(y - 3.2 * S), cw = Math.ceil(xb) - ox + 3, seen = new Uint8Array(cw * Math.ceil(6.4 * S + 3));
        const look = (X, Y) => { // 1 under a head, 2 line, 3 line without ink, 4 a sign, 5 ink, 6 nothing; +8 when free above and below
          if (near.some((h) => Math.abs(h.x - X) < 0.75 * S && Math.abs(h.y - Y) < 0.6 * S)) return 1; const q = pos(X, Y), l = Math.round(q / 2) * 2;
          if ((l >= 0 && l <= 8 || (l < 0 ? l >= z0 - 1 : l <= z0 + 1)) && Math.abs(q - l) * S / 2 < T / 2 + 2) return !ink(X, Y) && !ink(X, Y - 1) && !ink(X, Y + 1) ? 3 : 2;
          return (comps[(at(X, Y) || at(X, Y - 1) || at(X, Y + 1)) - 1]?.k ? 4 : sym(X, Y) || sym(X, Y - 1) || sym(X, Y + 1) ? 5 : 6) + ([0.3, 0.46].every((e) => !sym(X, Math.round(Y - e * S)) && !sym(X, Math.round(Y + e * S))) ? 8 : 0); };
        for (const side of [-1, 1]) for (let e = 0.3 * S; e < 1.15 * S; e += 2) for (let deep = 0.12 * S; deep < Math.min(1.5 * S, 0.15 * S + 0.3 * (xb - xa)); deep += 2) for (const a of [0, 0.4, 0.8, 1.2]) for (const z of [0, 0.4, 0.8]) {
        const u0 = xa + a * S, u1 = xb - z * S, n = Math.max(10, Math.round((u1 - u0) / 2)); if (u1 - u0 < 1.05 * S) continue; let on = 0, all = 0, clear = 0, miss = 0, hop = Math.round(0.382 * n); while (hop > 1) { let a = n, b = hop; while (b) [a, b] = [b, a % b]; if (a === 1) break; hop--; }
        for (let c = 1, i = hop % n; c < n && miss <= 0.12 * n; c++, i = (i + hop) % n) { const u = i / n, // jumps about, to give up early
          X = Math.round(u0 + (u1 - u0) * u), Y = y + side * (e + deep * (1 - Math.abs(2 * u - 1) ** 2.4)), yy = Math.round(Y), at0 = (yy - oy) * cw + X - ox, v = (seen[at0] ||= look(X, yy)), t = v & 7;
          if (t === 1 || t === 2) continue; if (t === 3) { miss++; continue; } all++; if (t === 4) miss += 2; /* a sign is no arc */ else if (t === 5) on++; else miss++; if (v & 8) clear++; }
        if (miss <= 0.12 * n && all > 0.45 * n && all > 6 && on > 0.9 * all && clear > 0.8 * all) return { x0: u0, x1: u1, cy: y + side * (e + deep / 2), y0: y, y1: y, seen: true }; } };
      const mine = items.filter((it) => it.staff === si && !it.rest), arcs = sys.arcs[si];
      for (const it of mine) for (const z of it.heads) { let to = null, by, z0 = z.p; const outer = (l) => { for (const q of l) z0 = z.p < 4 ? Math.min(z0, q.p) : Math.max(z0, q.p); }; for (const o of mine) for (const q of o.heads) if (q.p === z.p && q.x > z.x + 1.2 * S && (!to || q.x < to.x)) { to = q; by = o; } if (to && to.x - z.x < 3.5 * S) { outer(it.heads); outer(by.heads); }
        if (!to && x1 - z.x > 14 * S) continue; const xb = to ? to.x : x1 + 0.5 * S; if (arcs.some((a) => a.x0 > z.x - 0.3 * S && a.x0 < z.x + 1.6 * S && a.x1 < xb + 0.3 * S && a.x1 > xb - (to ? 1.6 : 3) * S && Math.abs(a.cy - z.y) < 1.5 * S)) continue;
        if (to && (to.acc || to.x - z.x > 40 * S)) continue; const c = curve(z.x + 0.1 * S, xb - 0.1 * S, z.y, z0); if (c) arcs.push(c); }
    });
    for (const a of items) if (a.staff === 0) a.heads = a.heads.filter((z) => {
      for (const c of items) if (c.staff === 1) { const i = c.heads.findIndex((q) => Math.abs(q.x - z.x) < 0.6 * S && Math.abs(q.y - z.y) < 0.4 * S); if (i >= 0) { if (z.p - 8 > -c.heads[i].p || (c.g % 1e5 && !(a.g % 1e5))) return false; c.heads.splice(i, 1); } }
      return true;
    });
    if (st.length === 2) for (const f of [0, 1]) for (const m of sys.meters[f]) if (!sys.meters[1 - f].some((o) => Math.abs(o.x0 - m.x0) < 2 * S)) for (let i = items.length; i--;) if (items[i].staff !== f && items[i].x > m.x0 - 0.3 * S && items[i].x < m.x1 + 0.2 * S) items.splice(i, 1); // the same time stands on both staves
    for (let i = items.length; i--;) if (!items[i].rest && !items[i].heads.length) items.splice(i, 1);
    if (st.length === 1) sys.bars = sys.bars.filter((x) => !items.some((i) => i.stem && Math.abs(i.stem.x - x) < 0.35 * S));
    sys.S = S; sys.x0 = x0; sys.x1 = x1; const mid = (x0 + x1) / 2; sys.y0 = st[0].top(mid); sys.y1 = st.at(-1).top(mid) + 4 * S;
    return sys;
  }
}

// ---------- music ----------
const STEPS = [0, 2, 4, 5, 7, 9, 11], SHARP = [3, 0, 4, 1, 5, 2, 6], FLAT = [6, 2, 5, 1, 4, 0, 3];
// Columns of notes follow each other when the shortest sounding note ends.
function clock(cols) {
  let t = 0; const ends = [];
  cols.forEach((c, i) => {
    if (i) { let n = Infinity; for (const e of ends) if (e > t + 0.01 && e < n) n = e; t = n < Infinity ? n : t + 0.25; }
    c.t = t; for (const it of c.items) if (!(it.rest && it.d >= 4)) ends.push(t + it.d);
  });
  return { len: Math.max(...ends, 0), last: t };
}
// How badly a bar adds up: wrong total length, and notes that end where nothing starts.
function misfit(m, usual) {
  let c = Math.min(6, Math.abs(m.len - usual) * 2) + (Math.abs(m.len - usual) > 0.01 ? 1 : 0); const starts = [0, 1].map((s) => m.cols.filter((q) => q.items.some((i) => i.staff === s)).map((q) => q.t));
  for (const q of m.cols) for (const i of q.items) { const e = q.t + i.d; if (i.rest && i.d >= 4) continue; if (Math.abs(e - usual) > 0.01 && !starts[i.staff].some((t) => Math.abs(t - e) < 0.01)) c += 1; }
  return c;
}
// A bar that does not add up: weigh all its notes together. Lengths may have been misread and three notes may
// share the time of two; the reading that needs the fewest corrections wins.
function balance(m, usual, look = 0) {
  const E = 0.012, same = (a, b) => Math.abs(a - b) < E, groups = new Map(), all = m.cols.flatMap((c) => c.items); for (const it of all) if (it.g % 1e5) (groups.get(it.g) || groups.set(it.g, []).get(it.g)).push(it);
  const three = new Map(); for (const [g, l] of groups) if ((l.length === 3 || l.length === 6) && l.every((i) => i.d === l[0].d)) three.set(g, l[0].three ? 0.1 : 0.9);
  const options = (it) => { const d = it.d, dotted = Math.abs(Math.log2(d) % 1) > 0.01, o = [[d, 0]]; for (const [f, c] of [[0.5, 1], [2, 1], [1.5, 0.9], [2 / 3, 0.9], [0.25, 1.5]]) if (!(f === 1.5 && dotted) && !(f === 2 / 3 && !dotted) && d * f >= (d < 0.2 ? 0.12 : 0.24) && d * f <= 6) o.push([d * f, c]); if (it.rest) o.push([0, 1.2]); return o; };
  let beam = [{ t: 0, dt: 0, ends: [], cost: 0, pick: [], trip: {} }];
  const add = (states, it) => { const out = []; for (const s of states) { const put = (d, c, trip = s.trip) => out.push({ ...s, cost: s.cost + c, pick: [...s.pick, d], trip, ends: d && !(it.rest && d >= 4) ? [...s.ends, [s.t + d, it.staff]] : s.ends });
    const k = three.get(it.g); if (k !== undefined && s.trip[it.g] === 1) { put((it.d * 2) / 3, 0); continue; } for (const [d, c] of options(it)) put(d, c, k !== undefined ? { ...s.trip, [it.g]: 0 } : s.trip); if (k !== undefined && s.trip[it.g] === undefined) put((it.d * 2) / 3, k, { ...s.trip, [it.g]: 1 }); } return out; };
  const trim = (states) => { const best = new Map(); for (const s of states) { const k = s.t.toFixed(2) + '|' + s.dt.toFixed(2) + '|' + s.ends.map(([e, f]) => e.toFixed(2) + f).sort().join() + JSON.stringify(s.trip), b = best.get(k); if (!b || s.cost < b.cost) best.set(k, s); } return [...best.values()].sort((a, b) => a.cost - b.cost).slice(0, look || 400); };
  m.cols.forEach((col, ci) => {
    if (ci) { const out = [], has = [0, 1].map((f) => col.items.some((i) => i.staff === f)), dx = col.x - m.cols[ci - 1].x, was = ci > 1 ? m.cols[ci - 1].x - m.cols[ci - 2].x : 0;
      for (const s of beam) { const later = [...new Set(s.ends.map((e) => +e[0].toFixed(3)))].filter((e) => e > s.t + E).sort((a, b) => a - b).slice(0, 2); if (!later.length) later.push(s.t + 0.25);
        later.forEach((t, n) => { let c = n * 1.2 + (s.ends.length ? 0 : 1.5) + (t > usual - E ? 3 : 0); for (const f of [0, 1]) { const mine = s.ends.filter((e) => e[1] === f), here = mine.some((e) => same(e[0], t)); if (here && !has[f]) c += 0.9; if (!here && has[f] && mine.length) c += 0.5; }
          const dt = t - s.t; if (was && s.dt) c += Math.min(1.5, 0.5 * Math.abs(Math.log2(dx / was) - 0.6 * Math.log2(dt / s.dt))); // longer notes take more room
          out.push({ ...s, t, dt, cost: s.cost + c, ends: s.ends.filter((e) => e[0] > t + E) }); }); }
      beam = trim(out); }
    for (const it of col.items) beam = trim(add(beam, it));
  });
  let best = null; for (const s of beam) { const end = Math.max(s.t, ...s.ends.map((e) => e[0])), short = new Set(s.ends.filter((e) => !same(e[0], end)).map((e) => e[0].toFixed(2) + e[1])); const c = s.cost + (same(end, usual) ? 0 : 1 + Math.min(5, 2 * Math.abs(end - usual))) + 0.9 * short.size; if (!best || c < best.c) best = { c, s }; }
  if (look) return best ? best.c : 9; if (!best) return; const before = misfit(m, usual), was = all.map((i) => i.d), drop = new Set(); all.forEach((it, i) => { if (best.s.pick[i]) it.d = best.s.pick[i]; else drop.add(it); });
  const cols = m.cols; if (drop.size) m.cols = m.cols.map((c) => ({ ...c, items: c.items.filter((i) => !drop.has(i)) })).filter((c) => c.items.length); Object.assign(m, clock(m.cols));
  if (misfit(m, usual) > before) { all.forEach((it, i) => { it.d = was[i]; }); m.cols = cols; Object.assign(m, clock(m.cols)); } else m.fixed = true;
}
// Counts each hand on its own: the notes and rests of one staff have to fill the bar. Returns the best few ways.
const near = (a, b) => Math.abs(a - b) < 0.012;
function lane(m, f, usual) {
  const cols = m.cols.map((c, i) => ({ i, x: c.x, items: c.items.filter((it) => it.staff === f) })).filter((c) => c.items.length), all = cols.flatMap((c) => c.items);
  if (!cols.length || all.every((it) => it.rest && it.d >= 4)) return [{ cost: 0, at: new Map(), pick: new Map(all.map((it) => [it, it.d])) }];
  const groups = new Map(); for (const it of all) if (it.g % 1e5) (groups.get(it.g) || groups.set(it.g, []).get(it.g)).push(it);
  const three = new Map(); for (const [g, l] of groups) if ((l.length === 3 || l.length === 6) && l.every((i) => i.d === l[0].d)) three.set(g, l[0].three ? -0.3 : 0.9);
  const options = (it) => { const d = it.d, dotted = Math.abs(Math.log2(d) % 1) > 0.01, o = [[d, 0]]; for (const [k, c] of [[0.5, 1], [2, 1], [1.5, 0.9], [2 / 3, 0.9], [0.25, 1.6]]) if (!(k === 1.5 && dotted) && !(k === 2 / 3 && !dotted) && d * k >= (d < 0.2 ? 0.12 : 0.24) && d * k <= 6) o.push([d * k, c]); if (it.rest) o.push([0, 1.2]); return o; };
  let beam = [{ t: 0, dt: 0, ends: [], cost: 0, pick: [], times: [], trip: {} }];
  const trim = (l, n) => { const best = new Map(); for (const s of l) { const k = s.t.toFixed(2) + '|' + s.dt.toFixed(2) + '|' + s.ends.map((e) => e.toFixed(2)).sort().join() + JSON.stringify(s.trip), b = best.get(k); if (!b || s.cost < b.cost) best.set(k, s); } return [...best.values()].sort((a, b) => a.cost - b.cost).slice(0, n); };
  cols.forEach((col, ci) => {
    const out = [], dx = ci && col.x - cols[ci - 1].x, was = ci > 1 ? cols[ci - 1].x - cols[ci - 2].x : 0;
    for (const s of beam) {
      const next = []; if (!ci) { next.push([0, 0]); for (const h of [0.5, 1, 2]) if (h < usual) next.push([h, 2]); } else {
        const ends = [...new Set(s.ends.map((e) => +e.toFixed(3)))].sort((a, b) => a - b), last = ends.at(-1) ?? s.t; ends.slice(0, 3).forEach((e, n) => next.push([e, n * 0.4]));
        for (const h of [0.25, 0.5, 1]) next.push([last + h, 1.7]); } // a note or rest that was not seen
      for (const [t, c] of next) { if (t > usual - 0.012) continue; const dt = t - s.t; let k = c; if (was && s.dt) k += Math.min(0.8, 0.25 * Math.abs(Math.log2(dx / was) - 0.6 * Math.log2(dt / s.dt)));
        for (const e of s.ends) if (e < t - 0.012 && !s.ends.some((o) => near(o, t))) k += 0.3;
        out.push({ ...s, t, dt, cost: s.cost + k, ends: s.ends.filter((e) => e > t + 0.012), times: [...s.times, t] }); }
    }
    beam = trim(out, 260);
    for (const it of col.items) { const more = [], k = three.get(it.g);
      for (const s of beam) { const put = (d, c, trip = s.trip) => { if (s.t + d < usual + 0.02 || c < 0.01) more.push({ ...s, cost: s.cost + c + (s.t + d > usual + 0.02 ? 2 : 0), pick: [...s.pick, d], trip, ends: d && !(it.rest && d >= 4) ? [...s.ends, s.t + d] : s.ends }); };
        if (k !== undefined && s.trip[it.g] === 1) { put((it.d * 2) / 3, 0); continue; }
        for (const [d, c] of options(it)) put(d, c + (k < 0 ? 0.25 : 0), k !== undefined ? { ...s.trip, [it.g]: 0 } : s.trip);
        if (k !== undefined && s.trip[it.g] === undefined) put((it.d * 2) / 3, Math.max(0, k), { ...s.trip, [it.g]: 1 }); }
      beam = trim(more, 260); }
    for (const s of beam) for (const it of col.items) if (three.has(it.g) && groups.get(it.g).at(-1) === it) { s.trip = { ...s.trip }; delete s.trip[it.g]; }
  });
  const done = beam.map((s) => { const end = Math.max(s.t, ...s.ends), short = new Set(s.ends.filter((e) => !near(e, end)).map((e) => e.toFixed(2))).size; return { cost: s.cost + (near(end, usual) ? 0 : 1 + Math.min(4, 1.5 * Math.abs(end - usual))) + 0.6 * short, at: new Map(cols.map((c, i) => [c.i, s.times[i]])), pick: new Map(all.map((it, i) => [it, s.pick[i]])) }; });
  return done.sort((a, b) => a.cost - b.cost).slice(0, 40);
}
function hands(m, usual) {
  const L = lane(m, 0, usual), R = lane(m, 1, usual); let best = null;
  for (const a of L) { if (best && a.cost >= best.cost) break;
    for (const b of R) { let c = a.cost + b.cost; if (best && c >= best.cost) break; let last = [-1, -1];
      for (let i = 0; i < m.cols.length; i++) { const p = a.at.get(i), q = b.at.get(i); if (p !== undefined && q !== undefined && !near(p, q)) c += 1.6; if (p !== undefined && last[1] > p + 0.012) c += 0.9; if (q !== undefined && last[0] > q + 0.012) c += 0.9; if (p !== undefined && q === undefined && near(last[1], p)) c += 0.5; if (q !== undefined && p === undefined && near(last[0], q)) c += 0.5; if (p !== undefined) last[0] = p; if (q !== undefined) last[1] = q; }
      if (!best || c < best.cost) best = { cost: c, a, b }; } }
  return best;
}
// Two hands that add up on their own beat every other reading.
function settle(m, usual) {
  const h = hands(m, usual), other = h && h.cost > 2.2 ? balance(m, usual, 60) : 99; if (!h || other + 0.4 < h.cost) return balance(m, usual);
  const cols = []; m.cols.forEach((c, i) => { for (const s of [h.a, h.b]) { const t = s.at.get(i), items = c.items.filter((it) => s.pick.has(it) && s.pick.get(it)); if (!items.length) continue; for (const it of items) it.d = s.pick.get(it); const at = t ?? 0, same = cols.find((q) => near(q.t, at)); if (same) same.items.push(...items); else cols.push({ x: c.x, t: at, items }); } });
  m.cols = cols.sort((a, b) => a.t - b.t); m.len = usual; m.last = m.cols.at(-1)?.t ?? 0; m.fixed = true;
}
// Turns the pages' symbols into notes with times, in quarters.
export function toNotes(pages, opt = {}) {
  pages.forEach((p, i) => p.systems.forEach((s) => { s.page = i; s.size = [p.w, p.h]; }));
  const measures = [], systems = pages.flatMap((p) => p.systems).filter((s) => s.items.some((i) => i.heads.length));
  if (!systems.length) return { notes: [], measures: 0, bars: [], key: 0 };
  // the key is the same on most lines: trust the majority, unless it changes for several lines
  const keyOf = (s) => { const sure = s.keys.filter((v, i) => v !== undefined && !s.torn?.[i]), k = sure.length ? sure : s.keys.filter((v) => v !== undefined); return k.length > 1 && k[0] !== k[1] ? (Math.abs(k[0]) > Math.abs(k[1]) ? k[0] : k[1]) : k[0] || 0; };
  // both staves have to agree on a change of key or time in the middle of a line
  const agree = (s, l, same) => { const [a = [], b = []] = l || []; if (s.staves < 2) return a; return [...a, ...b].filter((t, i, all) => (i < a.length ? b : a).some((u) => Math.abs(u.x - t.x) < s.S && same(u, t)) && all.findIndex((u) => Math.abs(u.x - t.x) < s.S) === i); };
  const read = systems.map(keyOf), turns = systems.map((s, i) => { const l = agree(s, s.turns, (u, t) => u.key === t.key); if (l.length || !systems[i + 1] || read[i + 1] === read[i]) return l; const t = (s.turns || []).flat().find((t) => t.key === read[i + 1]); return t ? [t] : l; }); let part = 0; const own = systems.map((s, i) => { const p = part; part += turns[i].length; return p; }), says = turns.flat();
  const vote = (p, near) => { const n = read.map((v, i) => [v, i]).filter(([, i]) => own[i] === p && Math.abs(i - near) <= 2).map((q) => q[0]); if (p) n.push(says[p - 1].key); const c = (q) => n.filter((z) => z === q).length; return n.length ? n.reduce((b, q) => (c(q) > c(b) ? q : b), read[near] !== undefined && own[near] === p ? read[near] : n[0]) : 0; };
  const keys = systems.map((_, i) => vote(own[i], i));
  let meter = null;
  systems.forEach((s, si) => {
    let alt; const setKey = (key) => { alt = Array(7).fill(0); for (let i = 0; i < Math.abs(key); i++) alt[(key > 0 ? SHARP : FLAT)[i]] = Math.sign(key); }; setKey(keys[si]);
    const times = agree(s, s.meters, (u, t) => u.len === t.len), alone = times.length ? times : (s.meters || []).flat().filter((t) => t.d < 9);
    const S = s.S, bars = s.bars.filter((x) => s.items.some((i) => i.x < x)); // skip the line at the very start
    const parts = Array.from({ length: bars.length + 1 }, () => []);
    for (const it of s.items) { let m = 0; if (bars.length && it.x > bars.at(-1) && it.x > s.x1 - 2.2 * S) continue; // dots and thick line of a repeat sign
      while (m < bars.length && it.x > bars[m]) m++; parts[m].push(it); }
    for (const [pi, part] of parts.entries()) {
      const from = pi ? bars[pi - 1] : -1e9, to = bars[pi] ?? 1e9, here = (l) => l.find((t) => (t.first ? pi === 0 : t.x > from - S && t.x < from + S)), turn = here(turns[si]); if (turn) setKey(vote(own[si] + turns[si].indexOf(turn) + 1, si + 1));
      const time = here(alone.map((t) => ({ ...t, first: t.x0 < (s.bars.find((x) => x > s.items[0]?.x) ?? 1e9) && t.x < s.x1 && !bars.some((b) => Math.abs(b - t.x) < S) }))); if (time) meter = { len: time.len };
      if (!part.some((i) => i.heads.length)) { if (part.length) measures.push({ cols: [], rest: true, meter, sys: s, from, to }); continue; }
      part.sort((a, b) => a.x - b.x);
      const held = [new Map(), new Map()];
      for (const it of part) {
        let clef = it.staff && s.staves > 1 ? 'F' : 'G'; const list = s.clefs[it.staff] || []; if (list.length) { clef = list[0].c; for (const c of list) if (c.x < it.x) clef = c.c; }
        for (const z of it.heads) {
          const st = (clef === 'G' ? 38 : 26) - z.p, pc = ((st % 7) + 7) % 7; // steps from C0; top line is F5 or A3
          if (z.acc) held[it.staff].set(st, { '#': 1, b: -1, n: 0, x: 2, bb: -2 }[z.acc]);
          const oct = s.octaves?.[it.staff]?.find((o) => it.x > o.x0 && it.x < o.x1); z.st = st; z.midi = STEPS[pc] + (held[it.staff].get(st) ?? alt[pc]) + (Math.floor(st / 7) + 1 + (oct ? (oct.up ? 1 : -1) : 0)) * 12;
        }
      }
      const cols = [], quick = (o) => !o.rest && o.g % 1e5 && o.d <= 0.25 && o.heads.every((z) => Math.abs(z.x - o.heads[0].x) < 0.3 * S); // six against eight: the hands play right after each other
      for (const it of part) { const c = cols.at(-1); if (c && it.x - c.x < 0.8 * S && !(it.x - c.x > 0.36 * S && quick(it) && c.items.every((o) => o.staff !== it.staff && quick(o))) && !(c.items.some((o) => o.staff === it.staff && !o.rest && !it.rest && o.stem && it.stem && o.stem.dir === it.stem.dir))) c.items.push(it); else cols.push({ x: it.x, items: [it] }); }
      measures.push({ cols, sys: s, meter, from, to, ...clock(cols) });
    }
  });
  // how long is a bar? The time signature says so; without one, take the length that explains the bars best
  const spans = []; for (const m of measures) { if (spans.length && spans.at(-1).meter === m.meter) spans.at(-1).list.push(m); else spans.push({ meter: m.meter, list: [m] }); }
  for (const span of spans) {
    const lens = span.list.filter((m) => !m.rest).map((m) => Math.round(m.len * 4) / 4), count = new Map(); for (const l of lens) count.set(l, (count.get(l) || 0) + 1);
    const fit = span.list.filter((m) => !m.rest && m.cols.length < 40).slice(span === spans[0] && span.list.length > 4 ? 1 : 0, 15), often = [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0]), said = span.meter?.len; let usual = said || often[0]?.[0] || 4;
    if (often.length && (said ? (count.get(said) || 0) < lens.length * 0.5 : often[0][1] < lens.length * 0.75) && fit.length > 2) {
      let low = Infinity; for (const u of new Set([...(said ? [said] : []), ...often.slice(0, 3).map((o) => o[0]), 4, 3, 2])) if (u >= 1.5) { const c = fit.reduce((a, m) => a + (misfit(m, u) < 0.5 ? 0 : Math.min(4, balance(m, u, 24))), 0) + ([1.5, 2, 3, 4, 6].includes(u) ? 0 : 1.5) - (u === said ? 1.2 * fit.length : 0); if (c < low - 0.01) { low = c; usual = u; } }
    }
    span.usual = usual; for (const m of span.list) m.usual = usual;
  }
  const usual = spans.reduce((a, s) => (s.list.length > a.list.length ? s : a), spans[0])?.usual || 4;
  for (const m of measures) if (!m.rest && m.usual >= 1 && m.cols.length < 64 && !(m === measures[0] && m.len < m.usual - 0.01 && misfit(m, m.len) < 0.5)) { // (the first bar may be a short upbeat)
    if (misfit(m, m.usual) > 0.5 || m.cols.some((c) => c.items.some((i) => i.three))) settle(m, m.usual);
  }
  // where every bar and note stands on its page, in ten-thousandths of the page
  const share = (v, all) => Math.max(0, Math.min(1e4, Math.round((v / all) * 1e4))), spotAt = (s, x, y) => [s.page, share(x, s.size[0]), share(y, s.size[1])];
  const boxes = measures.map(({ sys: s, from, to, cols }) => { const ys = cols.flatMap((c) => c.items.flatMap((i) => i.heads.map((z) => z.y))), [, a, b] = spotAt(s, Math.max(from, s.x0) - 0.6 * s.S, Math.min(s.y0 - 4 * s.S, ...ys.map((y) => y - 2.5 * s.S))), [, c, d] = spotAt(s, Math.min(to, s.x1) + 0.6 * s.S, Math.max(s.y1 + 4 * s.S, ...ys.map((y) => y + 2.5 * s.S))); return [s.page, a, b, c, d, share(s.S, s.size[1]), share(s.y0, s.size[1]), share(s.y1, s.size[1])]; });
  const notes = [], bars = [], check = []; let T = 0, odd = 0; const lastOf = new Map();
  measures.forEach((m, mi) => {
    const usual = m.usual; bars.push(T); if (m.rest) { T += usual; return; }
    let len = Math.abs(m.len - usual) < 0.01 ? m.len : m.last < usual && (mi > 0 || m.len > usual) && mi < measures.length - 1 ? usual : m.len;
    if (Math.abs(m.len - usual) > 0.01 && mi && mi < measures.length - 1) { odd++; check.push(mi); } else if (misfit(m, len) > 0.5) check.push(mi);
    for (const c of m.cols) for (const it of c.items) for (const z of it.heads) {
      const k = it.staff + ':' + z.st, prev = lastOf.get(k), arcs = m.sys.arcs[it.staff], S = m.sys.S;
      // a tie: same pitch right after, with an arc between the two heads (or an arc ending at this head after a line break)
      const tied = prev && (!z.acc || z.midi === prev.midi) && Math.abs(prev.note.q + prev.note.d - (T + c.t)) < 0.02 && (prev.sys === m.sys
        ? arcs.some((a) => a.x0 > prev.x - 0.3 * S && a.x0 < prev.x + 1.6 * S && a.x1 < z.x + 0.3 * S && a.x1 > z.x - 1.6 * S && Math.abs(a.cy - z.y) < 1.5 * S)
        : prev.sys.arcs[it.staff].some((a) => a.x0 > prev.x - 0.3 * S && a.x0 < prev.x + 1.6 * S && a.x1 > prev.sys.x1 - 3 * S && Math.abs(a.cy - prev.y) < 1.5 * S));
      if (tied) { prev.note.d += it.d; prev.note.at.push(...spotAt(m.sys, z.x, z.y)); lastOf.set(k, { ...prev, x: z.x, y: z.y, sys: m.sys }); continue; }
      const note = { midi: z.midi, q: T + c.t, d: it.d, staff: m.sys.staves > 1 ? it.staff : 0, at: spotAt(m.sys, z.x, z.y) };
      if (opt.debug) note.src = { sys: m.sys, x: z.x, y: z.y, it };
      if (note.midi < 21 || note.midi > 108) continue;
      if (prev && prev.note.q === note.q && prev.midi === z.midi) { prev.note.d = Math.max(prev.note.d, note.d); continue; } // two voices on one key
      notes.push(note); lastOf.set(k, { note, midi: z.midi, x: z.x, y: z.y, sys: m.sys });
    }
    T += len;
  });
  return { notes: notes.sort((a, b) => a.q - b.q || a.midi - b.midi), measures: measures.length, odd, check, boxes, usual, bars, key: keys.reduce((b, v, _, a) => (a.filter((z) => z === v).length > a.filter((z) => z === b).length ? v : b), keys[0]) };
}
