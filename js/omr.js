// Reads printed piano sheet music from an image (optical music recognition).
// Steps: clean up and straighten the picture, find the staves, take the staff lines away, find note heads,
// stems, beams, flags, dots, rests and accidentals, then turn positions into pitches and times.
// Plain JavaScript with no browser APIs, so it runs in a worker and in Node tests.
import { GLYPHS } from './omr-glyphs.js';

const SP = 18; // every page is rescaled so that one staff space is this many pixels

// ---------- picture helpers ----------
function resize(src, w, h, W, H) {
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
  const rows = [];
  for (let s = 0; s < strips; s++) {
    const r = new Float32Array(h), x0 = s * step, x1 = Math.min(w, x0 + 2 * step);
    for (let y = 0; y < h; y++) { let n = 0; for (let x = x0; x < x1; x++) n += thin[y * w + x]; r[y] = n / (x1 - x0); }
    const q = new Float32Array(h); for (let y = 1; y < h - 1; y++) q[y] = Math.min(1, r[y - 1] + r[y] + r[y + 1]);
    rows.push(q);
  }
  const comb = (q, y, sp) => { let n = 0, lo = 9; for (let k = 0; k < 5; k++) { const v = q[Math.round(y + k * sp)] || 0; n += v; if (v < lo) lo = v; } return n / 5 - (lo < 0.2 ? 0.1 : 0); };
  // Look for staves in several upright zones of the page, so tilted or curved lines are fine
  const Z = 7, zw = Math.floor(strips / Z), tot = [];
  for (let z = 0; z < Z; z++) { const v = new Float32Array(h); for (let y = 2; y < h - 4 * S - 3; y++) { let n = 0; for (let s = z * zw; s < (z + 1) * zw; s++) { let m = 0; for (let d = -2; d <= 2; d++) { const c = comb(rows[s], y + d, S); if (c > m) m = c; } if (m > 0.5) n += m; } v[y] = n / zw; } tot.push(v); }
  const staves = [];
  for (;;) {
    let y = -1, zone = 0, bv = 0.45; for (let z = 0; z < Z; z++) for (let i = 0; i < h; i++) if (tot[z][i] > bv) { bv = tot[z][i]; y = i; zone = z; }
    if (y < 0) break;
    // follow the staff left and right, strip by strip
    const ys = new Float32Array(strips), ok = new Float32Array(strips); let s0 = 0, bs = -1;
    for (let s = zone * zw; s < (zone + 1) * zw; s++) for (let d = -2; d <= 2; d++) { const c = comb(rows[s], y + d, S); if (c > bs + 0.02) { bs = c; s0 = s; ys[s0] = y + d; } }
    for (const dir of [1, -1]) {
      let cur = ys[s0], slope = 0;
      for (let s = s0; s >= 0 && s < strips; s += dir) {
        const at0 = s === s0 ? cur : cur + slope; let bd = 0, bc = -1; for (let d = -2; d <= 2; d++) { const c = comb(rows[s], at0 + d, S) - Math.abs(d) * 0.03; if (c > bc) { bc = c; bd = d; } }
        const was = cur; cur = at0 + (bc > 0.55 ? bd : 0); if (bc > 0.55 && s !== s0) slope = slope * 0.85 + (cur - was) * 0.15; ys[s] = cur; ok[s] = bc;
      }
    }
    let a = strips, z = -1, gap = 0;
    for (let s = s0; s < strips && gap < 9; s++) if (ok[s] > 0.42) { z = s; gap = 0; } else gap++;
    gap = 0; for (let s = s0; s >= 0 && gap < 9; s--) if (ok[s] > 0.42) { a = s; gap = 0; } else gap++;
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
export function classify(f) {
  let best = null, bd = 1e9;
  for (const g of GLYPHS) {
    const dw = Math.abs(Math.log(f[FW * FH] / g.w)), dh = Math.abs(Math.log(f[FW * FH + 1] / g.h));
    if (dw > 0.45 || dh > 0.35) continue;
    let d = dw * 22 + dh * 30; for (let i = 0; i < FW * FH; i++) { const e = f[i] - g.f[i] / 9; d += e * e; }
    if (d < bd) { bd = d; best = g; }
  }
  return best && bd < (best.c === 'G' || best.c === 'F' ? 11 : 22) ? { c: best.c, d: bd } : null;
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
  return { systems, space: S / k, staves: staves.length, debug: opt.debug ? { w, h, b, r, S, T, staves, tan, k } : null };

  function readSystem(st) {
    const mask = headMask(S), items = [], sys = { staves: st.length, items, bars: [], clefs: [], keys: [] };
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

    st.forEach((s, si) => {
      const above = si ? (st[0].y + 4 * S + s.y) / 2 : s.y - 8 * S, below = si === 0 && st[1] ? (s.y + 4 * S + st[1].y) / 2 : s.y + 12 * S;
      const Y0 = Math.max(0, Math.round(si ? Math.min(above, st[0].y + 4.6 * S) : above)), Y1 = Math.min(h, Math.round(si === 0 && st[1] ? Math.max(below, st[1].y - 0.6 * S) : below));
      const X0 = Math.max(0, Math.round(s.x0 - S)), X1 = Math.min(w, Math.round(s.x1 + S));
      const { comps, at } = components(r, w, h, Y0, Y1, X0, X1);
      const pos = (x, y) => (y - s.top(x)) / (S / 2); // 0 = top line, 8 = bottom line
      for (const c of comps) {
        c.w = (c.x1 - c.x0 + 1) / S; c.h = (c.y1 - c.y0 + 1) / S; c.cx = (c.x0 + c.x1) / 2; c.cy = (c.y0 + c.y1) / 2;
        if (c.w > 0.25 && c.w < 3.4 && c.h > 0.3 && c.h < 9) {
          const f = features((x, y) => at(x, y) === c.id, c, S); c.k = classify(f);
          if (c.k && (c.k.c === 'b' || c.k.c === 'n')) { // a flat ends at the bottom left, a natural at the bottom right
            let m = 0, n = 0; for (let j = 12; j < 14; j++) for (let i = 0; i < 8; i++) { n += f[j * 8 + i]; m += f[j * 8 + i] * (i + 0.5); }
            c.k.c = m / (n || 1) > 4.6 ? 'n' : 'b';
          }
          if (c.w < 1.15 && c.h > 2.3 && c.h < 3.3 && (!c.k || c.k.c === '#')) {
            let tr = 0, bl = 0, tl = 0, br = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) { tl += f[j * 8 + i]; tr += f[j * 8 + i + 4]; bl += f[(13 - j) * 8 + i]; br += f[(13 - j) * 8 + i + 4]; }
            if (tr < 0.6 && bl < 0.6 && tl > 0.6 && br > 0.6) c.k = { c: 'n', d: Math.min(9, c.k?.d ?? 9) };
          }
          if (c.x0 > s.x0 + 5 * S && c.w > 1.4 && c.w < 2.6 && c.h > 1.7 && c.h < 6) { // a clef change in the middle of a line is printed smaller
            let d = Math.min(7.5, c.k ? c.k.d : 99), found = null; for (const z of [0.67, 0.73, 0.79]) { const q = Float32Array.from(f); q[FW * FH] /= z; q[FW * FH + 1] /= z; const v = classify(q); if (v && (v.c === 'G' || v.c === 'F') && v.d < d) { d = v.d; found = v; } }
            if (found && Math.abs(pos(c.cx, c.cy) - (found.c === 'G' ? 4 : 2.5)) < 2) c.k = { ...found, small: true };
          }
        }
      }
      if (opt.collect) opt.collect({ comps, at, S, k, tan, w0, h0, w, h });
      const is = (c, ...n) => c?.k && n.includes(c.k.c);

      // clefs: known shapes, or by size at the start of the line
      const start = sys.bars.find((x) => x < s.x0 + 3 * S) ?? s.x0;
      const clefs = comps.filter((c) => is(c, 'G', 'F') && c.cy > s.top(c.cx) - S && c.cy < s.top(c.cx) + 5 * S).map((c) => ({ x: c.x1, c: c.k.c, comp: c }));
      let first = clefs.find((c) => c.comp.x0 < start + 3.5 * S);
      if (!first) {
        const big = comps.filter((c) => c.x0 > start - S * 0.3 && c.x0 < start + 3 * S && c.h > 2 && c.w > 1.2 && c.w < 4 && c.h < 9).sort((p, q) => q.n - p.n)[0];
        if (big) { first = { x: big.x1, c: big.h > 5 ? 'G' : 'F', comp: big }; clefs.unshift(first); }
      }
      clefs.sort((p, q) => p.x - q.x);
      const skip = new Set(clefs.map((c) => c.comp.id));

      // key signature: a row of sharps or flats right after the clef
      let kx = first ? first.x : start + 3 * S, key = 0;
      const accY = (c) => (c.k.c === 'b' ? c.y1 - 0.7 * S : c.cy);
      const row = comps.filter((c) => is(c, '#', 'b') && c.x0 > kx - S * 0.3).sort((p, q) => p.cx - q.cx);
      const order = { '#': [0, 3, -1, 2, 5, 1, 4], b: [4, 1, 5, 2, 6, 3, 7] };
      const shift = first?.c === 'F' ? 2 : 0;
      for (const c of row) {
        if (c.x0 - kx > (key ? 0.9 : 2.2) * S || Math.abs(key) >= 7 || (key && Math.sign(key) !== (c.k.c === '#' ? 1 : -1))) break;
        if (Math.abs(pos(c.cx, accY(c)) - order[c.k.c][Math.abs(key)] - shift) > 1.1) break;
        key += c.k.c === '#' ? 1 : -1; kx = c.x1; skip.add(c.id);
      }
      for (const c of comps) if (is(c, 'd') && c.x0 < kx + 4.5 * S && c.h > 1.4 && c.h < 5) skip.add(c.id); // time signature
      // any two shapes stacked in the upper and lower half of the staff right after the key are the time signature too
      const half = (c, k) => c.x0 > kx - S * 0.2 && c.x0 < kx + 4.5 * S && c.h > 1.5 && c.h < 2.45 && c.w > 0.6 && c.w < 2.6 && Math.abs(c.cy - (s.top(c.cx) + (1 + 2 * k) * S)) < 0.4 * S; let timeEnd = kx;
      for (const a of comps) if (half(a, 0)) for (const c of comps) if (half(c, 1) && Math.abs(a.cx - c.cx) < 0.5 * S) { skip.add(a.id); skip.add(c.id); timeEnd = Math.max(timeEnd, a.x1, c.x1); }
      for (const c of comps) if (c.x0 > kx && c.x0 < kx + 4.5 * S && c.w > 0.6 && c.w < 2.6 && c.h > 3.5 && c.h < 4.7 && Math.abs(c.cy - s.top(c.cx) - 2 * S) < 0.3 * S && is(c, 'd')) { skip.add(c.id); timeEnd = Math.max(timeEnd, c.x1); }
      const headFrom = timeEnd + 0.3 * S;
      sys.clefs[si] = clefs.map((c) => ({ x: c.x, c: c.c })); sys.keys[si] = key;

      // note heads
      const heads = [];
      const ledger = (x, p) => { // heads outside the staff need short ledger lines
        if (p >= -1.5 && p <= 9.5) return true;
        for (let l = p < 0 ? -2 : 10; p < 0 ? l > p - 0.6 : l < p + 0.6; l += p < 0 ? -2 : 2) { // every one between staff and head
          const y = Math.round(s.top(x) + (l * S) / 2); let ok = false;
          for (let d = -3; d <= 3 && !ok; d++) { let n = 0; for (let i = -1.25 * S; i <= 1.25 * S; i++) if (ink(Math.round(x + i), y + d)) n++; ok = n > 1.2 * S; }
          if (!ok) return false;
        }
        return true;
      };
      const cand = [];
      for (let p = -14; p <= 22; p++) for (let x = Math.round(headFrom); x < X1 - 2; x++) {
        const yc = s.top(x) + (p * S) / 2;
        if (yc < Y0 + 2 || yc > Y1 - 2) continue;
        if (!sym(x, Math.round(yc))) continue;
        for (let d = -2; d <= 2; d++) {
          const y = Math.round(yc) + d; let n = 0;
          for (const [i, j] of mask) if (sym(x + i, y + j)) n++;
          if (n < mask.length * 0.87) continue;
          cand.push({ x, y, p, v: n / mask.length - Math.abs(d) * 0.015 });
        }
      }
      cand.sort((p, q) => q.v - p.v);
      for (const c of cand) {
        if (heads.some((q) => Math.abs(q.x - c.x) < 0.95 * S && Math.abs(q.y - c.y) < 0.42 * S) || heads.some((q) => Math.abs(q.x - c.x) < 0.55 * S && Math.abs(q.y - c.y) < 0.8 * S)) continue;
        if (skip.has(at(c.x, c.y))) continue;
        // use the middle of equally good places
        const same = cand.filter((q) => Math.abs(q.x - c.x) < 0.4 * S && Math.abs(q.y - c.y) < 0.3 * S && q.v > c.v - 0.03);
        const x = same.reduce((a, q) => a + q.x, 0) / same.length, y = same.reduce((a, q) => a + q.y, 0) / same.length;
        let a = Math.round(x), z = a; const yy = Math.round(y); while (sym(a - 1, yy)) a--; while (sym(z + 1, yy)) z++;
        if (z - a > 2.9 * S) continue; // a beam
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
        if (over < -0.35 * S || gap < 0 || gap > T + 0.12 * S || q.y1 - p.y0 > 1.02 * S || Math.max(p.x1, q.x1) - Math.min(p.x0, q.x0) > 1.35 * S) continue;
        Object.assign(p, { n: p.n + q.n, sx: p.sx + q.sx, sy: p.sy + q.sy, x0: Math.min(p.x0, q.x0), x1: Math.max(p.x1, q.x1), y1: q.y1, cut: true }); q.dead = true;
      }
      return holes.filter((o) => !o.dead); };
      holes = white((x, y) => b[y * w + x] === 1); holes.push(...white((x, y) => firm[y * w + x] === 1).filter((q) => !holes.some((o) => o.n > 0.07 * S * S && Math.abs(o.sx / o.n - q.sx / q.n) < 0.5 * S && Math.abs(o.sy / o.n - q.sy / q.n) < 0.4 * S)));
      ink = (x, y) => b[y * w + x] === 1;
      for (const o of holes) {
        const bw = (o.x1 - o.x0 + 1) / S, bh = (o.y1 - o.y0 + 1) / S, cx = o.sx / o.n, cy = o.sy / o.n;
        if (o.dead || o.n < 0.07 * S * S || bw < 0.3 || bh < 0.25 || o.n / (bw * bh * S * S) > (o.cut ? 0.8 : 0.88)) continue;
        let l = 0, e = 0, width = 9; // outer width, a little above and below the middle
        for (const d of [-0.14, 0.14]) {
          const yy = Math.round(cy + d * S), reach = 0.75 * S; let a = Math.round(cx), z = a;
          while (cx - a < 1.3 * S && !sym(a, yy)) a--; let u = a; while (a - u < reach && sym(u, yy)) u--;
          while (z - cx < 1.3 * S && !sym(z, yy)) z++; let v = z; while (v - z < reach && sym(v, yy)) v++;
          if ((v - u - 1) / S < width) { width = (v - u - 1) / S; l = u; e = v; }
        }
        if (width < 1.02 || width > 2.4) continue;
        const X = width < 1.9 ? (l + e) / 2 : cx, Y = (o.y0 + o.y1) / 2, off = Math.abs(pos(X, Y) - Math.round(pos(X, Y)));
        if (off > 0.42) continue;
        // the rim must be ink of its own, not just staff lines closing a gap
        let rim = 0; const RAYS = 28;
        for (let i = 0; i < RAYS; i++) {
          const A = (i * 2 * Math.PI) / RAYS, ux = Math.cos(A), uy = Math.sin(A); let inside = false;
          for (let t = 0.1 * S; t < 1.05 * S; t++) { const x = Math.round(cx + ux * t), y = Math.round(cy + uy * t); if (o.cut && !inside && Math.abs(uy) > 0.3 && t < 0.25 * S) continue; if (ink(x, y)) { if (sym(x, y) || sym(x, y - 1) || sym(x, y + 1)) { rim++; break; } if (!o.cut || t > 0.3 * S) break; } }
        }
        if (opt.debug) (sys.rims ||= []).push({ x: X, y: Y, rim: rim / RAYS });
        if (rim < RAYS * 0.84) continue;
        const c = comps[at(Math.round(X), Math.round(o.y0 - 1)) - 1] || comps[at(l + 1, Math.round(cy)) - 1]; if (is(c, '#', 'b', 'n', 'd', 'G', 'F') && c.k.d < 14) continue;
        const i0 = heads.findIndex((q) => Math.abs(q.x - X) < 0.9 * S && Math.abs(q.y - Y) < 0.62 * S);
        if (i0 >= 0) { if (heads[i0].fill && o.n > 0.14 * S * S) heads.splice(i0, 1); else continue; }
        heads.push({ x: X, y: Y, fill: false, width });
      }

      // stems
      for (const q of heads) {
        q.p = Math.round(pos(q.x, q.y));
        let best = null;
        for (const side of [1, -1]) for (let o = 0.35; o <= 0.9; o += 1 / S) {
          const x = Math.round(q.x + side * o * S);
          for (const dir of [-1, 1]) {
            let y = Math.round(q.y), X = x, miss = 0, n = 0, last = y;
            while (miss <= 2 && y > Y0 && y < Y1 - 1) { y += dir; if (sym(X, y)) { miss = 0; n++; last = y; } else if (sym(X + 1, y)) { X++; miss = 0; n++; last = y; } else if (sym(X - 1, y)) { X--; miss = 0; n++; last = y; } else miss++; }
            const len = Math.abs(last - q.y) / S;
            // up stems sit on the right, down stems on the left (the other way round only inside clusters)
            const good = len + ((side === 1) === (dir === -1) ? 0.6 : 0);
            if (len > 1.9 && Math.abs(X - x) < 0.35 * S && (!best || good > best.good + 0.12)) {
              let wide = 0; for (let t = 0.8; t < 1.8; t += 0.2) { const yy = Math.round(q.y + dir * t * S); if (sym(Math.round(X - 0.3 * S), yy) && sym(Math.round(X + 0.3 * S), yy)) wide++; }
              if (wide < 4) best = { x: X, y: last, dir, side, len, good };
            }
          }
        }
        q.stem = best;
      }
      if (opt.debug) (sys.raw ||= []).push(...heads.map((q) => ({ ...q, led: ledger(q.x, q.p), si })));
      if (opt.debug) (sys.cand ||= []).push(...cand);
      if (opt.debug) (sys.kinds ||= []).push(...comps.filter((c) => c.k));
      // the gap between two flags looks like a hollow head, but it sits on a black note's stem
      const onStem = (q) => heads.some((f) => f.fill && f.stem && Math.abs(Math.abs(f.stem.x - q.x) - 0.6 * S) < 0.45 * S && (f.stem.dir < 0 ? q.y < f.y - 0.8 * S && q.y > f.stem.y - 0.3 * S : q.y > f.y + 0.8 * S && q.y < f.stem.y + 0.3 * S));
      let ok = heads.filter((q) => {
        if (!q.fill && onStem(q)) return false;
        if (!ledger(q.x, q.p)) return false;
        if (q.fill) return !!q.stem;
        return q.stem || (q.width > 1.25 && q.p >= -7 && q.p <= 15);
      });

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
      for (const c of chords) {
        const q = c.heads[0]; let d = 4;
        if (c.stem) {
          d = c.heads.filter((z) => z.fill).length * 2 >= c.heads.length ? 1 : 2;
          if (d === 1) {
            const { x, y, dir } = c.stem, near = dir < 0 ? c.heads.reduce((a, z) => Math.min(a, z.y), 1e9) : c.heads.reduce((a, z) => Math.max(a, z.y), -1);
            const stop = near + dir * 1.15 * S;
            const count = (o) => { // beams or flags beside the stem: the first starts at its tip, the others follow closely
              const X = Math.round(x + o * S); let n = 0, run = 0, last = y;
              for (let q2 = y + dir * Math.round(0.35 * S); ; q2 -= dir) {
                const inside = dir < 0 ? q2 <= stop : q2 >= stop, on = inside && sym(X, q2);
                if (on) run++;
                else {
                  if (run >= 0.26 * S && run < 1.6 * S) { const at0 = Math.abs(q2 + dir * run - last) / S; if (at0 > (n ? 1.25 : 1.35)) break; n++; last = q2 + dir * run; }
                  run = 0;
                }
                if (!inside) break;
              }
              return n;
            };
            const nb = Math.max(Math.min(count(0.4), count(0.55)), Math.min(count(-0.4), count(-0.55)));
            d = 1 / 2 ** Math.min(4, nb);
          }
          c.x = c.heads.filter((z) => (z.x < c.stem.x) === (c.stem.dir < 0)).reduce((a, z, _, l) => a + z.x / l.length, 0) || c.x;
        }
        // augmentation dot
        const right = Math.max(...c.heads.map((z) => z.x));
        const dot = comps.some((o) => o.w > 0.18 && o.w < 0.65 && o.h > 0.18 && o.h < 0.65 && o.n > 0.45 * o.w * o.h * S * S && o.cx > right + 0.75 * S && o.cx < right + 2 * S && c.heads.some((z) => Math.abs(o.cy - z.y) < 0.68 * S));
        if (dot) d *= 1.5;
        items.push({ x: c.x, staff: si, d, heads: c.heads.map((z) => ({ x: z.x, y: z.y, p: z.p })), stem: c.stem, g: c.stem && d < 1 ? si * 1e5 + (at(Math.round(c.stem.x), Math.round(c.stem.y)) || at(Math.round(c.stem.x), Math.round(c.stem.y - c.stem.dir * 2))) : 0 });
      }
      const beams = new Map(); for (const it of items) if (it.staff === si && it.g % 1e5) (beams.get(it.g) || beams.set(it.g, []).get(it.g)).push(it);
      for (const [g, l] of beams) { // a digit that touches the beam is not a note
        const ups = l.filter((i) => i.stem.dir < 0), main = ups.length * 2 > l.length ? ups : l.filter((i) => i.stem.dir > 0); if (main.length < 2 || main.length === l.length) continue;
        const line = (x) => { const a = main[0], b = main.at(-1); return a.stem.y + ((b.stem.y - a.stem.y) * (x - a.x)) / (b.x - a.x || 1); };
        for (const i of l) if (!main.includes(i) && i.heads.length === 1 && Math.abs(i.heads[0].y - line(i.x)) < 2.2 * S) { items.splice(items.indexOf(i), 1); beams.set(g, main); main[0].digit = true; }
      }
      for (const l of beams.values()) if (l.length === 3 || l.length === 6) { // is there a small digit at the middle of the group?
        const mid = (l[0].x + l.at(-1).x) / 2, dir = l[0].stem.dir, tip = l.reduce((a, i) => a + i.stem.y / l.length, 0), low = dir < 0 ? Math.max(...l.flatMap((i) => i.heads.map((z) => z.y))) : Math.min(...l.flatMap((i) => i.heads.map((z) => z.y)));
        const digit = (y, sign) => comps.some((c) => c.w > 0.45 && c.w < 1.3 && c.h > 0.8 && c.h < 1.9 && Math.abs(c.cx - mid) < 0.9 * S && (c.cy - y) * sign > 0.2 * S && (c.cy - y) * sign < 2.6 * S);
        if (l[0].digit || digit(tip, dir) || digit(low, -dir)) for (const i of l) i.three = true;
      }
      // accidentals belong to the nearest head to their right at the same height
      const accs = comps.filter((c) => is(c, '#', 'b', 'n', 'x') && !skip.has(c.id));
      for (const a of accs) {
        const p = pos(a.cx, accY(a)); let best = null;
        for (const it of items) if (it.staff === si) for (const z of it.heads) { const dx = (z.x - a.cx) / S; if (dx > 0.6 && dx < 5 && Math.abs(z.p - p) < 0.95 && (!best || dx < best.dx)) best = { z, dx }; }
        if (best) best.z.acc = a.k.c;
      }
      for (const it of items) if (it.staff === si) for (const z of it.heads) { // an accidental that touches its note
        if (z.acc) continue; const id = at(Math.round(z.x), Math.round(z.y)), x1 = Math.round(z.x - 0.7 * S), x0 = Math.round(z.x - 2.3 * S), y0 = Math.round(z.y - 1.9 * S), WX = x1 - x0, HY = Math.round(3.8 * S), c0 = comps[id - 1]; if (!c0 || c0.x0 > z.x - 1.15 * S) continue;
        const seen = new Uint8Array(WX * HY); for (let i = 0; i < WX * HY; i++) { if (seen[i] || at(x0 + (i % WX), y0 + ((i / WX) | 0)) !== id) continue; const st2 = [i], c = { x0: 1e9, x1: 0, y0: 1e9, y1: 0 }, own = new Set([i]); seen[i] = 1;
          while (st2.length) { const j = st2.pop(), x = j % WX, y = (j / WX) | 0; c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); for (let dy = -2; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) { const a = x + dx, e = y + dy, k = e * WX + a; if (a >= 0 && e >= 0 && a < WX && e < HY && !seen[k] && at(x0 + a, y0 + e) === id) { seen[k] = 1; own.add(k); st2.push(k); } } }
          const cw = (c.x1 - c.x0 + 1) / S, ch = (c.y1 - c.y0 + 1) / S; if (cw < 0.5 || cw > 1.4 || ch < 2.1 || ch > 3.5) continue; const k = classify(features((x, y) => own.has(y * WX + x), c, S)); if (k && '#bn'.includes(k.c) && k.d < 16) { const p = pos(z.x, y0 + (k.c === 'b' ? c.y1 - 0.7 * S : (c.y0 + c.y1) / 2)); if (Math.abs(p - z.p) < 0.95) z.acc = k.c; }
        }
      }
      // rests
      for (const c of comps) {
        if (skip.has(c.id) || c.x0 < headFrom) continue;
        const p = pos(c.cx, c.cy); if (p < -1 || p > 9) continue;
        if (items.some((it) => it.staff === si && it.heads.some((z) => z.x > c.x0 - 0.3 * S && z.x < c.x1 + 0.3 * S && z.y > c.y0 - 0.3 * S && z.y < c.y1 + 0.3 * S))) continue;
        let d = 0;
        if (is(c, 'r4')) d = 1; else if (is(c, 'r8')) d = 0.5; else if (is(c, 'r16')) d = 0.25;
        else if (c.h > 0.3 && c.h < 0.85 && c.w > 0.9 && c.w < 1.8 && c.n > 0.7 * c.w * c.h * S * S && p > 1.5 && p < 5) d = Math.abs(p - 2.5) < Math.abs(p - 3.5) ? 4 : 2;
        if (d) {
          if (comps.some((o) => o.w > 0.18 && o.w < 0.65 && o.h > 0.18 && o.h < 0.65 && o.x0 > c.x1 && o.x0 < c.x1 + S && Math.abs(pos(o.cx, o.cy) - 3) < 1.2)) d *= 1.5;
          items.push({ x: c.cx, y: c.cy, staff: si, d, rest: true, heads: [] });
        }
      }
      // arcs, to recognise ties later
      (sys.arcs ||= [])[si] = comps.filter((c) => c.w > 0.9 && c.h < 1.9 && c.n < 0.45 * c.w * c.h * S * S + 0.3 * S * S && c.w / c.h > 1.4).map((c) => ({ x0: c.x0, x1: c.x1, cy: c.cy, y0: c.y0, y1: c.y1 }));
    });
    for (const a of items) if (a.staff === 0) a.heads = a.heads.filter((z) => {
      for (const c of items) if (c.staff === 1) { const i = c.heads.findIndex((q) => Math.abs(q.x - z.x) < 0.6 * S && Math.abs(q.y - z.y) < 0.4 * S); if (i >= 0) { if (z.p - 8 > -c.heads[i].p) return false; c.heads.splice(i, 1); } }
      return true;
    });
    for (let i = items.length; i--;) if (!items[i].rest && !items[i].heads.length) items.splice(i, 1);
    if (st.length === 1) sys.bars = sys.bars.filter((x) => !items.some((i) => i.stem && Math.abs(i.stem.x - x) < 0.35 * S));
    sys.S = S; sys.x1 = x1;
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
  const options = (it) => { const d = it.d, dotted = Math.abs(Math.log2(d) % 1) > 0.01, o = [[d, 0]]; for (const [f, c] of [[0.5, 1], [2, 1], [1.5, 0.9], [2 / 3, 0.9], [0.25, 1.5]]) if (!(f === 1.5 && dotted) && !(f === 2 / 3 && !dotted) && d * f >= 0.24 && d * f <= 6) o.push([d * f, c]); if (it.rest) o.push([0, 1.2]); return o; };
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
// Turns the pages' symbols into notes with times, in quarters.
export function toNotes(pages) {
  const measures = [], systems = pages.flatMap((p) => p.systems).filter((s) => s.items.some((i) => i.heads.length));
  if (!systems.length) return { notes: [], measures: 0, bars: [], key: 0 };
  // the key is the same on most lines: trust the majority, unless it changes for several lines
  const keyOf = (s) => { const k = s.keys.filter((v) => v !== undefined); return k.length > 1 && k[0] !== k[1] ? (Math.abs(k[0]) > Math.abs(k[1]) ? k[0] : k[1]) : k[0] || 0; };
  const keys = systems.map(keyOf).map((v, i, a) => { const n = a.slice(Math.max(0, i - 2), i + 3), c = (q) => n.filter((z) => z === q).length; return n.reduce((b, q) => (c(q) > c(b) ? q : b), v); });
  systems.forEach((s, si) => {
    const alt = Array(7).fill(0), key = keys[si]; for (let i = 0; i < Math.abs(key); i++) alt[(key > 0 ? SHARP : FLAT)[i]] = Math.sign(key);
    const S = s.S, bars = s.bars.filter((x) => s.items.some((i) => i.x < x)); // skip the line at the very start
    const parts = Array.from({ length: bars.length + 1 }, () => []);
    for (const it of s.items) { let m = 0; while (m < bars.length && it.x > bars[m]) m++; parts[m].push(it); }
    for (const part of parts) {
      if (!part.some((i) => i.heads.length)) { if (part.length) measures.push({ cols: [], rest: true }); continue; }
      part.sort((a, b) => a.x - b.x);
      const held = [new Map(), new Map()];
      for (const it of part) {
        let clef = it.staff && s.staves > 1 ? 'F' : 'G'; const list = s.clefs[it.staff] || []; if (list.length) { clef = list[0].c; for (const c of list) if (c.x < it.x) clef = c.c; }
        for (const z of it.heads) {
          const st = (clef === 'G' ? 38 : 26) - z.p, pc = ((st % 7) + 7) % 7; // steps from C0; top line is F5 or A3
          if (z.acc) held[it.staff].set(st, { '#': 1, b: -1, n: 0, x: 2 }[z.acc]);
          z.st = st; z.midi = STEPS[pc] + (held[it.staff].get(st) ?? alt[pc]) + (Math.floor(st / 7) + 1) * 12;
        }
      }
      const cols = [];
      for (const it of part) { const c = cols.at(-1); if (c && it.x - c.x < 0.8 * S && !(c.items.some((o) => o.staff === it.staff && !o.rest && !it.rest && o.stem && it.stem && o.stem.dir === it.stem.dir))) c.items.push(it); else cols.push({ x: it.x, items: [it] }); }
      measures.push({ cols, sys: s, ...clock(cols) });
    }
  });
  const lens = measures.filter((m) => !m.rest).map((m) => Math.round(m.len * 4) / 4).sort((a, b) => a - b);
  const count = new Map(); for (const l of lens) count.set(l, (count.get(l) || 0) + 1);
  const fit = measures.filter((m) => !m.rest && m.cols.length < 40).slice(1, 15), often = [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0]); let usual = often[0]?.[0] || 4;
  if (fit.length > 2 && often[0][1] < lens.length * 0.75) { // unclear: which length explains the bars best?
    let low = Infinity; for (const u of new Set([...often.slice(0, 3).map((o) => o[0]), 4, 3, 2])) if (u >= 1.5) { const c = fit.reduce((a, m) => a + (misfit(m, u) < 0.5 ? 0 : Math.min(4, balance(m, u, 24))), 0) + ([1.5, 2, 3, 4, 6].includes(u) ? 0 : 1.5); if (c < low - 0.01) { low = c; usual = u; } }
  }
  if (usual >= 1.5) for (const m of measures) if (!m.rest && m.cols.length < 40 && !(m === measures[0] && m.len < usual - 0.01 && misfit(m, m.len) < 0.5)) { // (the first bar may be a short upbeat)
    if (misfit(m, usual) > 0.5) balance(m, usual);
  }
  const notes = [], bars = []; let T = 0, odd = 0; const lastOf = new Map();
  measures.forEach((m, mi) => {
    bars.push(T); if (m.rest) { T += usual; return; }
    let len = Math.abs(m.len - usual) < 0.01 ? m.len : m.last < usual && (mi > 0 || m.len > usual) && mi < measures.length - 1 ? usual : m.len;
    if (Math.abs(m.len - usual) > 0.01 && mi && mi < measures.length - 1) odd++;
    for (const c of m.cols) for (const it of c.items) for (const z of it.heads) {
      const k = it.staff + ':' + z.midi, prev = lastOf.get(k), arcs = m.sys.arcs[it.staff], S = m.sys.S;
      // a tie: same pitch right after, with an arc between the two heads (or an arc ending at this head after a line break)
      const tied = prev && Math.abs(prev.note.q + prev.note.d - (T + c.t)) < 0.02 && (prev.sys === m.sys
        ? arcs.some((a) => a.x0 > prev.x - 0.3 * S && a.x0 < prev.x + 1.6 * S && a.x1 < z.x + 0.3 * S && a.x1 > z.x - 1.6 * S && Math.abs(a.cy - z.y) < 1.5 * S)
        : prev.sys.arcs[it.staff].some((a) => a.x0 > prev.x - 0.3 * S && a.x0 < prev.x + 1.6 * S && a.x1 > prev.sys.x1 - 3 * S && Math.abs(a.cy - prev.y) < 1.5 * S));
      if (tied) { prev.note.d += it.d; lastOf.set(k, { note: prev.note, x: z.x, y: z.y, sys: m.sys }); continue; }
      const note = { midi: z.midi, q: T + c.t, d: it.d, staff: m.sys.staves > 1 ? it.staff : 0 };
      if (note.midi < 21 || note.midi > 108) continue;
      notes.push(note); lastOf.set(k, { note, x: z.x, y: z.y, sys: m.sys });
    }
    T += len;
  });
  return { notes: notes.sort((a, b) => a.q - b.q || a.midi - b.midi), measures: measures.length, odd, usual, bars, key: keys.reduce((b, v, _, a) => (a.filter((z) => z === v).length > a.filter((z) => z === b).length ? v : b), keys[0]) };
}
