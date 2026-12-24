// The player's own colours: for each hand, the buttons and the background. All colours are '#rrggbb'.
export const SWATCHES = [['Red', '#f04438'], ['Orange', '#ff8a1f'], ['Yellow', '#ffcf33'], ['Lime', '#a4dd3c'], ['Green', '#2fbf71'], ['Teal', '#22c7c0'], ['Blue', '#3d8bff'], ['Violet', '#7d5cff'], ['Purple', '#c05cf5'], ['Pink', '#ff5fa8'], ['White', '#f4f2ea']];
export const PLAIN = { R: '', L: '', ui: '', hue: 0, sat: 100 }; // empty: the colour of the note style

const split = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), clamp = (v) => Math.min(1, Math.max(0, v));
const join = (c) => `#${c.map((v) => Math.round(clamp(v) * 255).toString(16).padStart(2, '0')).join('')}`;
export function toHsl(hex) {
  const [r, g, b] = split(hex), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
  const h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
}
export function fromHsl([h, s, l]) {
  h = ((h % 360) + 360) % 360; const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return join([f(0), f(8), f(4)]);
}
// The second colour of a note style moves along with the first, so fire stays two-toned in blue too.
export function recolor([main, accent], own) {
  if (!own) return [main, accent];
  const a = toHsl(main), b = toHsl(accent), c = toHsl(own), turn = a[1] > 0.12 && b[1] > 0.12 ? ((b[0] - a[0] + 540) % 360) - 180 : 0;
  return [own, fromHsl([c[0] + Math.max(-50, Math.min(50, turn)), c[1] < 0.12 ? c[1] : Math.max(b[1], c[1] * 0.6), clamp(Math.max(0.12, Math.min(0.94, b[2] + (c[2] - a[2]) * 0.5)))])];
}
// Contrast of two colours, 1 to 21
const lum = (h) => split(h).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// The same colour, darker or lighter until it can be read on the given paper
export function readable(hex, paper, min = 4.5) {
  const c = toHsl(hex), step = lum(paper) > 0.4 ? -0.02 : 0.02; let out = hex;
  for (let i = 0; i < 50 && contrast(out, paper) < min; i++) { c[2] = clamp(c[2] + step); out = fromHsl(c); }
  return out;
}
// Turns the hue of a whole picture and makes it paler or stronger; nine numbers, column by column
export function mixer({ hue = 0, sat = 100 } = {}) {
  const c = Math.cos(hue * Math.PI / 180), s = Math.sin(hue * Math.PI / 180), k = sat / 100, w = [0.213, 0.715, 0.072];
  const rows = [
    [w[0] + c * (1 - w[0]) - s * w[0], w[1] - c * w[1] - s * w[1], w[2] - c * w[2] + s * (1 - w[2])],
    [w[0] - c * w[0] + s * 0.143, w[1] + c * (1 - w[1]) + s * 0.14, w[2] - c * w[2] - s * 0.283],
    [w[0] - c * w[0] - s * (1 - w[0]), w[1] - c * w[1] + s * w[1], w[2] + c * (1 - w[2]) + s * w[2]],
  ].map((r) => r.map((v, i) => v * k + w[i] * (1 - k)));
  return [0, 1, 2].flatMap((col) => rows.map((r) => r[col]));
}
export const mixed = (hex, m) => { const c = split(hex); return join([0, 1, 2].map((r) => m[r] * c[0] + m[r + 3] * c[1] + m[r + 6] * c[2])); };
