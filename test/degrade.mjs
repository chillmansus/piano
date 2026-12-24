// Makes a clean page look like a phone photo: tilt, perspective, blur, uneven light, noise.
export function degrade(g, w, h, { rot = 0, blur = 0, noise = 0, shade = 0, persp = 0, bend = 0, seed = 1 }) {
  let s = seed * 9301 + 7; const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff), t = Math.tan((rot * Math.PI) / 180);
  let o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w - 0.5, v = y / h - 0.5; let X = x + (y - h / 2) * t + u * v * persp * w, Y = y - (x - w / 2) * t + Math.sin(u * 3.1) * bend * h + u * v * persp * 0.6 * h;
    const a = Math.floor(X), b = Math.floor(Y); if (a < 0 || b < 0 || a >= w - 1 || b >= h - 1) { o[y * w + x] = 245; continue; }
    X -= a; Y -= b; const i = b * w + a; o[y * w + x] = (g[i] * (1 - X) + g[i + 1] * X) * (1 - Y) + (g[i + w] * (1 - X) + g[i + w + 1] * X) * Y;
  }
  for (let n = 0; n < blur; n++) { const p = Uint8Array.from(o); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; o[i] = (p[i] * 4 + p[i - 1] * 2 + p[i + 1] * 2 + p[i - w] * 2 + p[i + w] * 2 + p[i - w - 1] + p[i - w + 1] + p[i + w - 1] + p[i + w + 1]) / 16; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, l = 1 - shade * (0.5 * (x / w) + 0.5 * (y / h)); o[i] = Math.max(0, Math.min(255, (o[i] * 0.86 + 12) * l + (r() - 0.5) * 2 * noise)); }
  return { g: o, w, h };
}
export const LEVELS = { clean: {}, scan: { blur: 1, noise: 8, rot: 0.6 }, photo: { blur: 2, noise: 14, rot: -1.8, shade: 0.45, persp: 0.02, bend: 0.004 } };
