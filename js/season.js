// Picks a background and note style that suit the date: holidays first, then the season and the time of day.
const day = (d) => (d.getMonth() + 1) * 100 + d.getDate();
// Vietnamese lunar calendar (UTC+7), after Ho Ngoc Duc's published algorithm. Browsers' built-in Chinese
// calendar can be a day off when the new moon falls near midnight, as it does for Tet 2027.
const RAD = Math.PI / 180, TZ = 7;
const julian = (y, m, d) => { const a = Math.floor((14 - m) / 12), Y = y + 4800 - a, M = m + 12 * a - 3; return d + Math.floor((153 * M + 2) / 5) + 365 * Y + Math.floor(Y / 4) - Math.floor(Y / 100) + Math.floor(Y / 400) - 32045; };
function newMoon(k) { // day number of the k-th new moon since 1900
  const T = k / 1236.85, T2 = T * T, T3 = T2 * T, s = (v) => Math.sin(v * RAD);
  const jd = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3 + 0.00033 * s(166.56 + 132.87 * T - 0.009173 * T2);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3, N = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3, F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  const c = (0.1734 - 0.000393 * T) * s(M) + 0.0021 * s(2 * M) - 0.4068 * s(N) + 0.0161 * s(2 * N) - 0.0004 * s(3 * N) + 0.0104 * s(2 * F) - 0.0051 * s(M + N) - 0.0074 * s(M - N) + 0.0004 * s(2 * F + M) - 0.0004 * s(2 * F - M) - 0.0006 * s(2 * F + N) + 0.001 * s(2 * F - N) + 0.0005 * s(2 * N + M);
  return Math.floor(jd + c - (-0.000278 + 0.000265 * T + 0.000262 * T2) + 0.5 + TZ / 24);
}
function sunSign(day) { // which twelfth of the year the sun is in
  const T = (day - 2451545.5 - TZ / 24) / 36525, T2 = T * T, M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2, s = (v) => Math.sin(v * RAD);
  const L = 280.46645 + 36000.76983 * T + 0.0003032 * T2 + (1.9146 - 0.004817 * T - 0.000014 * T2) * s(M) + (0.019993 - 0.000101 * T) * s(2 * M) + 0.00029 * s(3 * M);
  return Math.floor((((L % 360) + 360) % 360) / 30);
}
const month11 = (y) => { const k = Math.floor((julian(y, 12, 31) - 2415021) / 29.530588853), n = newMoon(k); return sunSign(n) >= 9 ? newMoon(k - 1) : n; };
export function lunar(d) {
  const y = d.getFullYear(), n = julian(y, d.getMonth() + 1, d.getDate()), k = Math.floor((n - 2415021.076998695) / 29.530588853);
  let start = newMoon(k + 1); if (start > n) start = newMoon(k);
  let a = month11(y), b = a; if (a >= start) a = month11(y - 1); else b = month11(y + 1);
  const diff = Math.floor((start - a) / 29); let m = diff + 11, leap = false;
  if (b - a > 365) { const k0 = Math.floor((a - 2415021.076998695) / 29.530588853 + 0.5); let i = 1, last, arc = sunSign(newMoon(k0 + 1)); do { last = arc; i++; arc = sunSign(newMoon(k0 + i)); } while (arc !== last && i < 14); const at = i - 1; if (diff >= at) { m = diff + 10; leap = diff === at; } }
  return { m: m > 12 ? m - 12 : m, d: n - start + 1, leap };
}
const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
function tet(d) { // six days before to nine days into the new year
  for (let n = 0; n <= 6; n++) { const l = lunar(plus(d, n)); if (l && l.m === 1 && l.d === 1 && !l.leap) return true; }
  const l = lunar(plus(d, 0)); return !!l && l.m === 1 && l.d <= 9 && !l.leap;
}
export const HOLIDAYS = [
  { name: 'Merry Christmas', when: (d) => day(d) >= 1215 && day(d) <= 1226, bg: ['christmas-tree', 'christmas-lights', 'santa-red', 'silent-night'], skin: ['candy-cane', 'snow-capped', 'golden-cane', 'peppermint'] },
  { name: 'Happy New Year', when: (d) => day(d) >= 1230 || day(d) <= 103, bg: ['new-year', 'gold-fireworks', 'neon-fireworks'], skin: ['gold', 'neon-gold', 'supernova'] },
  { name: 'Happy Tết', when: tet, bg: ['lunar-new-year', 'peach-blossom', 'apricot-blossom', 'gold-fireworks'], skin: ['golden-koi', 'cherry-blossom', 'gold', 'dragon-scale'] },
  { name: "Happy Valentine's Day", when: (d) => day(d) >= 212 && day(d) <= 215, bg: ['valentine', 'sweet-hearts'], skin: ['love-letter', 'rose-quartz', 'red-silk'] },
  { name: "Happy Women's Day", when: (d) => day(d) >= 307 && day(d) <= 308, bg: ['sakura', 'sweet-hearts'], skin: ['cherry-blossom', 'love-letter'] },
  { name: 'Reunification Day', when: (d) => day(d) >= 429 && day(d) <= 501, bg: ['independence', 'gold-fireworks'], skin: ['gold', 'inferno'] },
  { name: "Happy Children's Day", when: (d) => day(d) === 601, bg: ['birthday', 'confetti'], skin: ['candy-stripe', 'rainbow', 'candy-pixels'] },
  { name: 'Happy National Day', when: (d) => day(d) >= 901 && day(d) <= 902, bg: ['independence', 'gold-fireworks'], skin: ['gold', 'inferno'] },
  { name: 'Happy Mid-Autumn', when: (d) => { const l = lunar(plus(d, 0)); return !!l && l.m === 8 && !l.leap && l.d >= 12 && l.d <= 16; }, bg: ['mid-autumn', 'sky-lanterns'], skin: ['honeycomb', 'golden-koi', 'gold'] },
  { name: 'Happy Halloween', when: (d) => day(d) >= 1022 && day(d) <= 1101, bg: ['halloween-night', 'pumpkin-patch', 'witching-hour'], skin: ['jack-o-lantern', 'haunted-pumpkin', 'phantom', 'ghost-flame'] },
  { name: "Happy Teachers' Day", when: (d) => day(d) >= 1119 && day(d) <= 1120, bg: ['meadow', 'sakura'], skin: ['sunflower', 'cherry-blossom'] },
];
const SEASONS = {
  Winter: { day: ['first-snow', 'rose-winter', 'frozen-lake', 'pine-valley'], night: ['snowy-pines', 'violet-snow', 'ice-aurora', 'northern-lights', 'silent-night'], skin: ['ice', 'winter-blue', 'glacier', 'frostfire', 'diamond', 'aurora-dust'] },
  Spring: { day: ['sakura', 'spring-leaves', 'meadow', 'rainbow', 'morning-clouds'], night: ['firefly-forest', 'pink-aurora', 'moonlit-clouds', 'lavender'], skin: ['cherry-blossom', 'jade', 'mint-and-coral', 'midnight-garden', 'rose-quartz'] },
  Summer: { day: ['tropical-dawn', 'coral-reef', 'jade-lagoon', 'desert-gold', 'morning-clouds'], night: ['moonlit-sea', 'milky-way', 'deep-blue', 'neon-city', 'synthwave'], skin: ['water', 'tropical-water', 'lime-soda', 'sea-glass', 'neon-night', 'galaxy'] },
  Autumn: { day: ['autumn-leaves', 'golden-woods', 'misty-forest', 'soft-rain'], night: ['campfire', 'rainy-city', 'orion', 'moonlit-clouds'], skin: ['fire', 'oak-and-walnut', 'topaz', 'copper-and-steel', 'honeycomb'] },
};
const DUSK = ['ocean-sunset', 'sunset-clouds', 'dusk-city', 'sunset-meadow', 'desert-gold'];

export function forDate(d = new Date()) {
  const n = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5), at = (a) => a[n % a.length];
  const h = HOLIDAYS.find((x) => x.when(d)); if (h) return { name: h.name, holiday: true, bg: at(h.bg), skin: at(h.skin) };
  const season = ['Winter', 'Winter', 'Spring', 'Spring', 'Spring', 'Summer', 'Summer', 'Summer', 'Autumn', 'Autumn', 'Autumn', 'Winter'][d.getMonth()], s = SEASONS[season], hour = d.getHours();
  const part = hour >= 17 && hour < 19 ? 'evening' : hour >= 6 && hour < 17 ? 'day' : 'night';
  return { name: `${season} ${part}`, holiday: false, bg: at(part === 'evening' ? DUSK : s[part]), skin: at(s.skin) };
}
