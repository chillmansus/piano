// What flies off a key when a note is hit. Drawn on the 2D canvas above the notes.
const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a), pick = (a) => a[(Math.random() * a.length) | 0];
const CONFETTI = ['#ff5f7e', '#ffd23f', '#3ec7ff', '#7cf08a', '#c08bff'];
// n: how many, v: speed, up: 1 straight up .. 0 all around, g: gravity, r: size, life: seconds, add: glows
const KIND = {
  spark: { n: 16, v: [90, 330], up: 0.6, g: 420, r: [1, 2.2], life: [0.3, 0.7], add: 1, draw: 'streak' },
  ember: { n: 20, v: [40, 210], up: 0.9, g: -90, r: [1.4, 3.6], life: [0.5, 1.2], add: 1, draw: 'dot', wob: 30 },
  magma: { n: 14, v: [120, 330], up: 0.85, g: 760, r: [2, 5], life: [0.5, 0.95], add: 1, draw: 'dot' },
  splash: { n: 18, v: [110, 320], up: 0.85, g: 820, r: [1.6, 4.2], life: [0.45, 0.85], draw: 'drop', ring: 1 },
  bubble: { n: 11, v: [20, 110], up: 1, g: -120, r: [3, 9], life: [0.7, 1.5], draw: 'bubble', wob: 26 },
  shard: { n: 14, v: [110, 340], up: 0.6, g: 700, r: [3, 8], life: [0.4, 0.85], draw: 'shard', spin: 9 },
  bolt: { n: 5, v: [0, 0], up: 1, g: 0, r: [46, 100], life: [0.12, 0.28], add: 1, draw: 'bolt' },
  star: { n: 12, v: [50, 240], up: 0.6, g: 130, r: [3, 8], life: [0.5, 1.1], add: 1, draw: 'star', spin: 4 },
  coin: { n: 10, v: [150, 330], up: 0.92, g: 780, r: [4, 7], life: [0.6, 1], draw: 'coin', spin: 12 },
  confetti: { n: 18, v: [110, 350], up: 0.85, g: 430, r: [3, 6.5], life: [0.8, 1.5], draw: 'paper', spin: 10, own: CONFETTI },
  leaf: { n: 9, v: [60, 200], up: 0.9, g: 150, r: [5, 10], life: [0.9, 1.7], draw: 'petal', spin: 4, wob: 40 },
  petal: { n: 11, v: [50, 190], up: 0.9, g: 90, r: [5, 9], life: [0.9, 1.8], draw: 'petal', spin: 3, wob: 45 },
  smoke: { n: 9, v: [15, 90], up: 0.95, g: -70, r: [9, 24], life: [0.6, 1.3], draw: 'puff', wob: 18 },
  goo: { n: 10, v: [100, 280], up: 0.9, g: 900, r: [3, 8], life: [0.5, 0.9], draw: 'dot' },
  pixel: { n: 18, v: [90, 290], up: 0.75, g: 650, r: [3, 7], life: [0.4, 0.9], draw: 'square' },
  bat: { n: 5, v: [90, 220], up: 0.95, g: -60, r: [8, 14], life: [0.9, 1.5], draw: 'bat', wob: 60 },
  snow: { n: 14, v: [30, 150], up: 0.85, g: 50, r: [3, 8], life: [0.9, 1.7], draw: 'flake', spin: 2, wob: 30 },
  heart: { n: 9, v: [50, 180], up: 1, g: -50, r: [6, 12], life: [0.8, 1.5], draw: 'heart', wob: 28 },
  ring: { n: 6, v: [40, 150], up: 0.7, g: 0, r: [2, 4], life: [0.4, 0.7], add: 1, draw: 'dot', ring: 1 },
};
export function createParticles() {
  let list = [], rings = [];
  return {
    get count() { return list.length; },
    burst(kind, x, y, w, main, accent) {
      const k = KIND[kind] || KIND.spark; if (list.length > 420) list.splice(0, 120);
      for (let i = 0; i < k.n; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * TAU * (1 - k.up * 0.78), v = rnd(...k.v);
        list.push({ k, x: x + rnd(-0.45, 0.45) * w, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(...k.r), age: 0, life: rnd(...k.life), a: rnd(0, TAU), s: rnd(-1, 1) * (k.spin || 0), ph: rnd(0, TAU), c: k.own ? pick(k.own) : Math.random() < 0.6 ? main : accent, seed: Math.random() });
      }
      rings.push({ x, y, w, age: 0, c: main, big: k.ring ? 1 : 0 });
    },
    draw(g, dt) {
      rings = rings.filter((r) => (r.age += dt) < 0.45); list = list.filter((p) => (p.age += dt) < p.life);
      g.save(); g.globalCompositeOperation = 'lighter';
      for (const r of rings) {
        const f = r.age / 0.45, e = 1 - (1 - f) ** 3, R = r.w * (0.6 + e * (r.big ? 3 : 1.7)), gr = g.createRadialGradient(r.x, r.y, 0, r.x, r.y, R);
        gr.addColorStop(0, r.c); gr.addColorStop(1, 'transparent'); g.globalAlpha = (1 - f) * 0.55; g.fillStyle = gr; g.beginPath(); g.arc(r.x, r.y, R, 0, TAU); g.fill();
        if (r.big) { g.globalAlpha = (1 - f) * 0.8; g.strokeStyle = r.c; g.lineWidth = 2.5 * (1 - f) + 0.5; g.beginPath(); g.ellipse(r.x, r.y, R * 0.8, R * 0.24, 0, 0, TAU); g.stroke(); }
      }
      g.globalCompositeOperation = 'source-over';
      for (const p of list) {
        const { k } = p, f = p.age / p.life; p.vy += k.g * dt; p.vx *= 1 - dt * 1.4; p.x += (p.vx + (k.wob ? Math.sin(p.age * 5 + p.ph) * k.wob : 0)) * dt; p.y += p.vy * dt; p.a += p.s * dt;
        g.globalAlpha = Math.min(1, (1 - f) * 2); g.globalCompositeOperation = k.add ? 'lighter' : 'source-over'; g.fillStyle = g.strokeStyle = p.c; SHAPES[k.draw](g, p, f);
      }
      g.restore();
    },
  };
}
const turned = (g, p, fn) => { g.save(); g.translate(p.x, p.y); g.rotate(p.a); fn(); g.restore(); };
const SHAPES = {
  dot(g, p, f) { const r = p.r * (1 - f * 0.6); g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill(); if (p.k.add) { g.globalAlpha *= 0.25; g.beginPath(); g.arc(p.x, p.y, r * 2.6, 0, TAU); g.fill(); } },
  streak(g, p) { g.lineWidth = p.r; g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045); g.stroke(); },
  drop(g, p, f) { const r = p.r * (1 - f * 0.4), a = Math.atan2(p.vy, p.vx); g.beginPath(); g.arc(p.x, p.y, r, a - 1.6, a + 1.6); g.lineTo(p.x - Math.cos(a) * r * 2.4, p.y - Math.sin(a) * r * 2.4); g.fill(); },
  bubble(g, p) { g.lineWidth = 1.2; g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.stroke(); g.globalAlpha *= 0.22; g.fill(); g.globalAlpha *= 3; g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.2, 0, TAU); g.fill(); },
  shard(g, p) { turned(g, p, () => { g.beginPath(); g.moveTo(0, -p.r); g.lineTo(p.r * 0.55, p.r * 0.3); g.lineTo(-p.r * 0.35, p.r * 0.7); g.fill(); g.globalAlpha *= 0.6; g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -p.r); g.lineTo(p.r * 0.1, p.r * 0.4); g.lineTo(-p.r * 0.35, p.r * 0.7); g.fill(); }); },
  bolt(g, p) { g.lineWidth = 2; g.beginPath(); g.moveTo(p.x, p.y); let x = p.x; const lean = (p.seed - 0.5) * 60; for (let i = 1; i <= 6; i++) { x = p.x + (lean * i) / 6 + rnd(-11, 11); g.lineTo(x, p.y - (p.r * i) / 6); } g.stroke(); g.globalAlpha *= 0.3; g.lineWidth = 7; g.stroke(); },
  star(g, p, f) { turned(g, p, () => { const r = p.r * (1 - f * 0.5); g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i * TAU) / 8, q = i % 2 ? r * 0.3 : r; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.fill(); }); },
  coin(g, p) { const w = Math.abs(Math.cos(p.a)); g.beginPath(); g.ellipse(p.x, p.y, Math.max(1, p.r * w), p.r, 0, 0, TAU); g.fill(); g.globalAlpha *= 0.5; g.strokeStyle = '#fff8d8'; g.lineWidth = 1; g.stroke(); },
  paper(g, p) { turned(g, p, () => { const h = p.r * Math.abs(Math.cos(p.age * 9 + p.ph)) + 0.6; g.fillRect(-p.r / 2, -h / 2, p.r, h); }); },
  petal(g, p) { turned(g, p, () => { g.scale(1, 0.45 + 0.4 * Math.abs(Math.cos(p.age * 3 + p.ph))); g.beginPath(); g.moveTo(-p.r, 0); g.quadraticCurveTo(0, -p.r * 0.95, p.r, 0); g.quadraticCurveTo(0, p.r * 0.95, -p.r, 0); g.fill(); }); },
  puff(g, p, f) { const r = p.r * (0.6 + f), gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); gr.addColorStop(0, p.c); gr.addColorStop(1, 'transparent'); g.globalAlpha *= 0.38; g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill(); },
  square(g, p, f) { const r = Math.round(p.r * (1 - f * 0.4)); g.fillRect(Math.round(p.x), Math.round(p.y), r, r); },
  bat(g, p) { const r = p.r, w = Math.sin(p.age * 22 + p.ph) * 0.5; g.save(); g.translate(p.x, p.y); g.fillStyle = '#0b0710'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, r * 0.1); g.quadraticCurveTo(s * r * 0.5, -r * (0.7 + w), s * r * 1.2, -r * (0.2 + w)); g.quadraticCurveTo(s * r * 0.85, r * 0.05, s * r * 0.6, r * 0.3); g.quadraticCurveTo(s * r * 0.3, r * 0.1, 0, r * 0.45); g.fill(); } g.fillStyle = p.c; g.fillRect(-r * 0.14, -r * 0.05, 1.6, 1.6); g.fillRect(r * 0.06, -r * 0.05, 1.6, 1.6); g.restore(); },
  flake(g, p) { turned(g, p, () => { g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.beginPath(); for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6, x = Math.cos(a), y = Math.sin(a), r = p.r; g.moveTo(0, 0); g.lineTo(x * r, y * r); for (const s of [-0.5, 0.5]) { g.moveTo(x * r * 0.55, y * r * 0.55); g.lineTo(x * r * 0.55 + Math.cos(a + s) * r * 0.35, y * r * 0.55 + Math.sin(a + s) * r * 0.35); } } g.stroke(); }); },
  heart(g, p) { const r = p.r * 0.55; g.save(); g.translate(p.x, p.y); g.rotate(Math.sin(p.age * 3 + p.ph) * 0.3); g.beginPath(); g.moveTo(0, r * 1.3); g.bezierCurveTo(-r * 2.2, -r * 0.2, -r * 1.1, -r * 1.7, 0, -r * 0.5); g.bezierCurveTo(r * 1.1, -r * 1.7, r * 2.2, -r * 0.2, 0, r * 1.3); g.fill(); g.restore(); },
};
