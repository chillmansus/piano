// Draws a song as real sheet music that glides from right to left past a line.
import { OUTLINES } from './glyphs.js';

const LETTERS = [0, 2, 4, 5, 7, 9, 11], SHARPS = [3, 0, 4, 1, 5, 2, 6], FLATS = [6, 2, 5, 1, 4, 0, 3];
const LENGTHS = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.375, 0.25, 0.125];
const TOP = [38, 26]; // top line of each staff counted in white keys from C0: F5 and A3
const RESTS = [[4, 'E4E3'], [2, 'E4E4'], [1, 'E4E5'], [0.5, 'E4E6'], [0.25, 'E4E7']];
const keyAlters = (k) => { const a = Array(7).fill(0); for (let i = 0; i < Math.abs(k); i++) a[(k > 0 ? SHARPS : FLATS)[i]] = Math.sign(k); return a; };

export function guessKey(notes) {
  let best = 0, most = -1;
  for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]) {
    const a = keyAlters(k), scale = new Set(LETTERS.map((s, i) => (s + a[i] + 12) % 12)); let n = 0;
    for (const x of notes) if (scale.has(x.midi % 12)) n++;
    if (n > most * 1.005) { most = n; best = k; }
  }
  return best;
}
// Which line or space a key belongs on, and with which sign.
export function spell(midi, key) {
  const pc = midi % 12, a = keyAlters(key), at = (i, alter) => ({ step: Math.floor((midi - alter) / 12 - 1) * 7 + i, alter });
  for (let i = 0; i < 7; i++) if ((LETTERS[i] + a[i] + 12) % 12 === pc) return at(i, a[i]);
  const plain = LETTERS.indexOf(pc); if (plain >= 0) return at(plain, 0);
  const major = (((key * 7) % 12) + 12) % 12, sharp = key >= 0 || pc === (major + 8) % 12 || pc === (major + 6) % 12;
  return sharp ? at(LETTERS.indexOf(pc - 1), 1) : at(LETTERS.indexOf(pc + 1), -1);
}
export const pitchAt = (step, key) => LETTERS[((step % 7) + 7) % 7] + keyAlters(key)[((step % 7) + 7) % 7] + (Math.floor(step / 7) + 1) * 12; // the other way round, with the signs of the key
const nearest = (l) => LENGTHS.reduce((b, v) => (Math.abs(Math.log(v / l)) < Math.abs(Math.log(b / l)) ? v : b));

// Works out everything that does not change while playing.
export function engrave(song) {
  const key = song.key ?? guessKey(song.notes), a = keyAlters(key);
  const spq = song.spq || 0.6, notes = song.notes.map((n) => ({ n, q: n.q ?? n.t / spq, l: n.l ?? n.d / spq }));
  const pairs = []; for (const x of notes) if (!pairs.length || x.q > pairs.at(-1)[0] + 1e-6) pairs.push([x.q, x.n.t]);
  const time = (q) => {
    let i = 0, j = pairs.length - 1; if (!pairs.length) return q * spq; if (!j) return pairs[0][1] + (q - pairs[0][0]) * spq;
    if (q >= pairs[j][0]) return pairs[j][1] + (q - pairs[j][0]) * (j ? (pairs[j][1] - pairs[Math.max(0, j - 4)][1]) / (pairs[j][0] - pairs[Math.max(0, j - 4)][0]) : spq);
    while (j - i > 1) { const m = (i + j) >> 1; if (pairs[m][0] <= q) i = m; else j = m; }
    return pairs[i][1] + ((q - pairs[i][0]) * (pairs[j][1] - pairs[i][1])) / (pairs[j][0] - pairs[i][0]);
  };
  const end = Math.max(...notes.map((x) => x.q + x.l), 1), bars = [];
  if (song.bars?.length) bars.push(...song.bars); else for (let q = 0; q < end - 0.05; q += song.bar || 4) bars.push(q);
  bars.push(Math.max(end, bars.at(-1) + 0.25));
  const barOf = (q) => { let i = 0, j = bars.length - 1; while (j - i > 1) { const m = (i + j) >> 1; if (bars[m] <= q + 0.02) i = m; else j = m; } return i; };
  const staves = [[], []];
  for (const x of notes) {
    let s = x.n.hand === 'L' ? 1 : 0; if (s === 0 && x.n.midi < 53) s = 1; else if (s === 1 && x.n.midi > 67) s = 0;
    const sp = spell(x.n.midi, key); let q = x.q, left = x.l, from = null;
    while (left > 0.06 || !from) { // cut at bar lines and tie the pieces
      const b = barOf(q), room = Math.max(0.125, bars[b + 1] - q), l = nearest(Math.max(0.125, Math.min(left, room))), last = left <= room + 0.06, piece = { n: x.n, q, l, s, bar: b, ...sp, tiedFrom: from };
      if (from && l < 0.2) break;
      staves[s].push(piece); from = piece; left = last ? 0 : left - room; q += room; if (last) break;
    }
  }
  const beat = song.beat || 1, chords = [];
  staves.forEach((list, s) => {
    list.sort((p, r) => p.q - r.q || p.step - r.step);
    const at = new Map(); for (const p of list) { const k = `${p.q.toFixed(2)}|${p.l}`; (at.get(k) || at.set(k, []).get(k)).push(p); }
    const mine = [...at.values()].map((heads) => ({ heads, s, q: heads[0].q, l: heads[0].l, bar: heads[0].bar, t: heads[0].tiedFrom ? time(heads[0].q) : heads[0].n.t }));
    for (const c of mine) { // several lengths at one moment: the higher voice points up
      const others = mine.filter((o) => o !== c && Math.abs(o.q - c.q) < 0.02), mid = c.heads.reduce((v, h) => v + h.step, 0) / c.heads.length;
      c.up = others.length ? others.every((o) => o.heads[0].step < c.heads[0].step) : mid < TOP[s] - 4;
      c.base = [4, 2, 1, 0.5, 0.25, 0.125].find((v) => v <= c.l + 1e-6) || 0.125; c.dot = c.l > c.base * 1.2;
    }
    // accidentals hold until the bar line
    let bar = -1, held; for (const p of [...list].sort((x, y) => x.q - y.q)) { if (p.bar !== bar) { bar = p.bar; held = new Map(); } const now = held.has(p.step) ? held.get(p.step) : a[((p.step % 7) + 7) % 7]; if (now !== p.alter && !p.tiedFrom) p.sign = p.alter > 0 ? 'E262' : p.alter < 0 ? 'E260' : 'E261'; held.set(p.step, p.alter); }
    // beams join short notes inside one beat
    let run = []; const flush = () => { if (run.length > 1) { const up = run.reduce((v, c) => v + c.heads.reduce((w, h) => w + h.step, 0) / c.heads.length, 0) / run.length < TOP[s] - 4, g = { chords: run, up }; for (const c of run) { c.beam = g; c.up = up; } } run = []; };
    for (const c of mine) {
      const b = Math.floor((c.q - bars[c.bar] + 0.02) / beat), last = run.at(-1);
      if (c.base >= 1 || mine.some((o) => o !== c && Math.abs(o.q - c.q) < 0.02)) { flush(); continue; }
      if (last && (last.bar !== c.bar || last.b !== b || c.q - last.q > last.l + 0.05)) flush();
      c.b = b; run.push(c);
    }
    flush();
    // rests fill the silent places of bars that have notes on either staff
    const rests = []; let busy = 0;
    const fill = (from, to) => { let q = from; while (to - q > 0.2) { const b = barOf(q), stop = Math.min(to, bars[b + 1]), whole = q <= bars[b] + 0.02 && stop >= bars[b + 1] - 0.02; let [l, g] = RESTS.find(([v]) => v <= stop - q + 0.02) || RESTS[4]; if (whole) { l = stop - q; g = 'E4E3'; } rests.push({ rest: g, s, q, t: time(whole ? q + l / 2 : q), whole }); q += l; } };
    for (const c of mine) { if (c.q - busy > 0.2) fill(busy, c.q); busy = Math.max(busy, c.q + c.l); }
    if (list.length || staves[1 - s].length) fill(busy, bars.at(-1));
    chords.push(...mine, ...rests);
  });
  const slurs = []; for (const s of [0, 1]) { const at = new Map(); for (const c of chords) if (c.s === s && c.heads) for (const h of c.heads) if (!h.tiedFrom) at.set(h.n, c); let open = null; for (const { n } of notes) { const c = at.get(n); if (!c || !n.m) continue; if (n.m.includes('e') && open) { slurs.push({ a: open, b: c, s }); open = null; } if (n.m.includes('s')) open = c; } }
  chords.sort((p, r) => p.t - r.t);
  const gaps = pairs.slice(1).map((p, i) => p[1] - pairs[i][1]).filter((g) => g > 0.03).sort((x, y) => x - y);
  // counts in each bar: quarters, or eighths in short and uneven bars and where notes come in threes
  const per = bars.slice(1).map((b, i) => { const l = b - bars[i]; return Math.max(1, Math.round(l < 1.9 || beat === 1.5 || Math.abs(l - Math.round(l)) > 0.1 ? l * 2 : l)); });
  // how far the music and its labels reach above the top line and below the bottom line, in staff spaces
  const signs = (song.signs || []).map((x) => ({ s: x.s, t: time(x.q) }));
  return { key, signs, slurs, per, ...reach(chords), bars: bars.map((q) => time(q)), chords, tight: gaps[Math.floor(gaps.length * 0.12)] || 0.5, long: Math.max(0, ...chords.map((c) => (c.l || 0) * spq)) + 1 };
}
export function reach(chords) {
  let above = 2.6, below = 3; for (const c of chords) if (c.heads) { if (c.s) below = Math.max(below, (TOP[1] - 8 - c.heads[0].step) / 2 + (c.up ? 1.9 : 5)); else above = Math.max(above, (c.heads.at(-1).step - TOP[0]) / 2 + (c.up ? 4.4 : 1.2)); }
  return { above, below };
}

const SIGN = { p: ['E520', 317], m: ['E521', 374], f: ['E522', 334] };
const paths = {};
const outline = (k) => (paths[k] ??= new Path2D(OUTLINES[k]));
const INK = { light: { paper: 'rgba(250,246,236,.94)', solid: '#faf6ec', ink: '#1b1a1e', line: '#8d8779', R: '#c2410c', L: '#1d5fbf', good: '#0f8a4a', bad: '#b3261e' }, dark: { paper: 'rgba(9,12,18,.72)', solid: '#0b0f16', ink: '#f2f0ea', line: '#7c8494', R: '#ffb54a', L: '#6fb8ff', good: '#62e39a', bad: '#ff8a7c' } };

// state(note) says 'next', 'hit', 'past', 'off' (other hand) or ''.
export function drawStaff(g, e, { W, H, songT, state, name, finger, paper, glowR, bleed = 0, rows = 2, band = null, own = null, flow = null, only = null }) { // rows: lines of labels, names and fingers
  const extra = rows ? 1.2 + 1.55 * (rows - 1) : -0.6, up = e.above + extra, dn = e.below + extra - 0.8, tall = 14 + up + dn;
  const c = { ...(INK[paper] || INK.light), ...own }, sp = Math.max(3.6, Math.min(13, H / (tall + 1), W / 32)), y0 = Math.round((H - tall * sp) / 2 + up * sp), tops = [y0, y0 + 10 * sp];
  const keyW = Math.abs(e.key) * sp, leftW = Math.round(sp * 4.6 + keyW), px = Math.round(only ? leftW + sp * 3 : Math.max(leftW + sp * 4, W * 0.26)), pps = only ? (W - px - sp * 0.6) / (only[1] - only[0]) : Math.max(80, Math.min(sp * 26, (2.5 * sp) / e.tight)); // only: one still bar, from and to in seconds
  const X = (t) => px + (t - songT) * pps, Y = (s, step) => tops[s] + ((TOP[s] - step) * sp) / 2;
  const glyph = (k, x, y, color, scale = 1) => { const f = (sp / 250) * scale; g.save(); g.translate(x, y); g.scale(f, -f); g.fillStyle = color; g.fill(outline(k)); g.restore(); };
  const pt = y0 - (up + 0.5) * sp, pb = tops[1] + (4 + dn + 0.5) * sp, ink = [Infinity, -Infinity], mark = (a, b) => { ink[0] = Math.min(ink[0], a); ink[1] = Math.max(ink[1], b); };
  g.fillStyle = c.paper; g.fillRect(-bleed, pt, W + bleed, pb - pt);
  g.fillStyle = c.line; for (const t of tops) for (let i = 0; i < 5; i++) g.fillRect(0, Math.round(t + i * sp), W, 1);
  const bottom = tops[1] + 4 * sp;
  for (const t of e.bars) { const x = X(t) - sp * 1.5; if (x > leftW && x < W) g.fillRect(Math.round(x), y0, 1.2, bottom - y0 + 1); }
  // the line everything waits at
  if (!only) { g.save(); const grad = g.createLinearGradient(px - sp * 2.4, 0, px + sp * 2.4, 0); grad.addColorStop(0, 'transparent'); grad.addColorStop(0.5, glowR); grad.addColorStop(1, 'transparent');
  g.globalAlpha = paper === 'dark' ? 0.3 : 0.24; g.fillStyle = grad; g.fillRect(px - sp * 2.4, pt, sp * 4.8, pb - pt); g.restore(); }
  if (band) { const a = Math.max(leftW, X(band[0]) - sp * 1.5), b = X(band[1]) - sp * 1.5; if (b > a) { g.save(); g.globalAlpha = 0.2; g.fillStyle = glowR; g.fillRect(a, pt, b - a, pb - pt); g.restore(); } }
  if (flow) { // how loud the music is, as a band between the hands
    const pts = flow.filter((f, i) => X((flow[i + 1] || f).t) > leftW - 40 && X((flow[i - 1] || f).t) < W + 40), mid = y0 + 7 * sp, half = (p) => sp * (0.08 + 1.05 * Math.max(0, Math.min(1, (p - 0.3) / 0.6)) ** 1.3);
    if (pts.length > 1) { g.save(); g.globalAlpha = paper === 'dark' ? 0.26 : 0.2; g.fillStyle = glowR; g.beginPath(); for (const d of [-1, 1]) { const row = d < 0 ? pts : [...pts].reverse(); row.forEach((f, i) => { const x = X(f.t), y = mid + d * half(f.p); if (!i) { if (d < 0) g.moveTo(x, y); else g.lineTo(x, y); return; } const o = row[i - 1], ox = X(o.t), oy = mid + d * half(o.p), c = (x + ox) / 2; g.bezierCurveTo(c, oy, c, y, x, y); }); } g.fill(); g.restore(); }
  }
  const hw = 1.3 * sp, spots = [];
  const beams = new Set();
  const colorOf = (h) => { const s = state(h.n); return s === 'hit' || (s === 'past' && !h.tiedFrom) ? c.good : s === 'miss' ? c.bad : s === 'next' ? c[h.n.hand] : c.ink; };
  const fade = (h) => { const s = state(h.n); return s === 'off' ? 0.25 : s === 'past' ? 0.5 : 1; };
  const from = songT - px / pps - e.long, to = songT + (W - px) / pps + 0.3;
  for (const ch of e.chords) {
    if (ch.t < from || (only && (ch.t < only[0] - 0.01 || ch.t > only[1] - 0.01))) continue; if (ch.t > to) break;
    const x = X(ch.t);
    if (ch.rest) { if (x > -20) glyph(ch.rest, x - hw / 2, tops[ch.s] + (ch.rest === 'E4E3' ? 1 : 2) * sp, c.ink); continue; }
    if (x < -sp * 8) continue;
    const top = ch.heads.at(-1), low = ch.heads[0], main = colorOf(top); g.globalAlpha = Math.max(...ch.heads.map(fade));
    // short lines above and below the staff
    g.fillStyle = c.line; const TL = TOP[ch.s], ledge = (st) => g.fillRect(x - hw * 0.86, Math.round(Y(ch.s, st)), hw * 1.72, 1.2);
    for (let st = TL + 2; st <= top.step; st += 2) ledge(st); for (let st = TL - 10; st >= low.step; st -= 2) ledge(st);
    let prev = null; const order = ch.up ? ch.heads : [...ch.heads].reverse(); let signs = 0;
    for (const h of order) {
      const side = prev && Math.abs(prev.step - h.step) === 1 && !prev.side; h.side = side; prev = h;
      const y = Y(ch.s, h.step), hx = x - hw / 2 + (side ? (ch.up ? hw : -hw) : 0), col = colorOf(h);
      if (state(h.n) === 'next') { g.save(); g.shadowColor = c[h.n.hand]; g.shadowBlur = sp * 1.4; }
      glyph(ch.base >= 4 ? 'E0A2' : ch.base >= 2 ? 'E0A3' : 'E0A4', ch.base >= 4 ? hx - sp * 0.2 : hx, y, col);
      if (state(h.n) === 'next') g.restore();
      if (h.sign) glyph(h.sign, hx - sp * (1.25 + (signs++ % 3) * 0.95), y, col);
      if (ch.dot) { g.fillStyle = col; g.beginPath(); g.arc(x + hw * 0.95 + (side && ch.up ? hw : 0), y - (h.step % 2 === TL % 2 ? sp / 2 : 0), sp * 0.2, 0, 7); g.fill(); }
      if (h.tiedFrom) { const xa = X(h.tiedFrom.tiedFrom ? ch.t : h.n.t) + hw * 0.6, xb = x - hw * 0.6, d = ch.up ? 1 : -1; if (xb > xa) { g.strokeStyle = c.ink; g.lineWidth = sp * 0.14; g.beginPath(); g.moveTo(xa, y + d * sp * 0.6); g.quadraticCurveTo((xa + xb) / 2, y + d * sp * 1.6, xb, y + d * sp * 0.6); g.stroke(); } }
      if (h.n.m?.includes('.') && h === (ch.up ? low : top)) { g.fillStyle = col; g.beginPath(); g.arc(x, y + (ch.up ? 1.15 : -1.15) * sp, sp * 0.2, 0, 7); g.fill(); }
      mark(y - sp / 2, y + sp / 2); if (!h.tiedFrom) spots.push({ n: h.n, x, y });
    }
    if (ch.base < 4) {
      const sx = ch.up ? x + hw / 2 - 0.6 : x - hw / 2 + 0.6, start = Y(ch.s, ch.up ? low.step : top.step), far = ch.up ? top.step : low.step; g.fillStyle = main;
      if (ch.beam) beams.add(ch.beam);
      else {
        let end = Y(ch.s, far) + (ch.up ? -3.5 : 3.5) * sp; const mid = tops[ch.s] + 2 * sp; if (ch.up ? end > mid : end < mid) end = mid;
        mark(end, end); g.fillRect(sx - 0.7, Math.min(start, end), 1.4, Math.abs(end - start));
        if (ch.base < 1) glyph(ch.base >= 0.5 ? (ch.up ? 'E240' : 'E241') : ch.up ? 'E242' : 'E243', sx - 0.5, end, main);
      }
    }
    const nums = ch.heads.some((h) => !h.tiedFrom) ? finger(ch.heads) : '', out = ch.s ? 1 : -1, edge = ch.s ? Math.max(bottom + 3 * sp, Y(1, low.step) + (ch.up ? 1.9 : 5) * sp) : Math.min(y0 - 2.6 * sp, Y(0, top.step) - (ch.up ? 4.4 : 1.2) * sp);
    if (nums) { g.fillStyle = c.ink; g.font = `600 ${Math.round(sp * 1.3)}px system-ui,sans-serif`; g.textAlign = 'center'; g.fillText(nums, x, edge); mark(edge - sp, edge); }
    const tag = name(ch.heads); if (tag && ch.heads.some((h) => !h.tiedFrom)) { g.fillStyle = main; g.font = `700 ${Math.round(sp * 1.35)}px ui-rounded,system-ui,sans-serif`; g.textAlign = 'center'; const ty = edge + (nums ? out * 1.55 * sp : 0); g.fillText(tag, x, ty); mark(ty - sp, ty); }
    g.globalAlpha = 1;
  }
  for (const b of beams) {
    const L = b.chords, xs = L.map((ch) => X(ch.t) + (b.up ? hw / 2 - 0.6 : -hw / 2 + 0.6)), tips = L.map((ch) => Y(ch.s, b.up ? ch.heads.at(-1).step : ch.heads[0].step)), d = b.up ? -1 : 1;
    let slope = (tips.at(-1) - tips[0]) / (xs.at(-1) - xs[0] || 1); slope = Math.max(-0.18, Math.min(0.18, slope * 0.6));
    let off = b.up ? Infinity : -Infinity; xs.forEach((x, i) => { const v = tips[i] + d * 3.1 * sp - slope * (x - xs[0]); off = b.up ? Math.min(off, v) : Math.max(off, v); });
    const at = (x) => off + slope * (x - xs[0]);
    const bar = (xa, xb, n) => { const o = -d * n * sp * 0.75; g.beginPath(); g.moveTo(xa, at(xa) + o); g.lineTo(xb, at(xb) + o); g.lineTo(xb, at(xb) + o - d * sp * 0.5); g.lineTo(xa, at(xa) + o - d * sp * 0.5); g.fill(); };
    g.globalAlpha = Math.max(...L.flatMap((ch) => ch.heads.map(fade)));
    L.forEach((ch, i) => { g.fillStyle = colorOf(ch.heads.at(-1)); const y = Y(ch.s, b.up ? ch.heads[0].step : ch.heads.at(-1).step), e2 = at(xs[i]); g.fillRect(xs[i] - 0.7, Math.min(y, e2), 1.4, Math.abs(e2 - y)); });
    g.fillStyle = c.ink; bar(xs[0] - 0.7, xs.at(-1) + 0.7, 0);
    for (let n = 1; n < 3; n++) L.forEach((ch, i) => { const deep = (k) => L[k] && L[k].base < 0.5 / n + 0.01 - (n > 1 ? 0.1 : 0) && L[k].base <= 0.5 / 2 ** n + 0.001; if (!deep(i)) return; if (deep(i + 1)) bar(xs[i] - 0.7, xs[i + 1] + 0.7, n); else if (!deep(i - 1)) bar(i ? xs[i] - sp * 1.1 : xs[i], i ? xs[i] : xs[i] + sp * 1.1, n); });
    g.globalAlpha = 1;
  }
  for (const m of e.signs) { let x = X(m.t) - hw / 2; if (x < -sp * 6 || x > W) continue; for (const ch of m.s) { glyph(SIGN[ch][0], x, y0 + 7.4 * sp, c.ink); x += (SIGN[ch][1] / 250) * sp; } }
  g.strokeStyle = c.ink; g.lineWidth = sp * 0.16;
  for (const v of e.slurs) {
    const xa = X(v.a.t), xb = X(v.b.t); if (xb < 0 || xa > W) continue; const under = v.a.up && v.b.up, d = under ? 1 : -1, y = (ch) => Y(v.s, under ? ch.heads[0].step : ch.heads.at(-1).step) + d * (ch.up === under ? 1 : 4.1) * sp;
    const ya = y(v.a), yb = y(v.b), lift = Math.min(3.2 * sp, sp + (xb - xa) * 0.12); g.beginPath(); g.moveTo(xa, ya); g.bezierCurveTo(xa + (xb - xa) * 0.25, ya + d * lift, xb - (xb - xa) * 0.25, yb + d * lift, xb, yb); g.stroke();
  }
  // clefs and key stay in place while the music slides under them
  const cover = g.createLinearGradient(leftW - sp, 0, leftW + sp * 1.4, 0); cover.addColorStop(0, c.solid); cover.addColorStop(1, paper === 'dark' ? 'rgba(11,15,22,0)' : 'rgba(250,246,236,0)');
  g.fillStyle = cover; g.fillRect(-bleed, pt, leftW + bleed + sp * 1.4, pb - pt);
  g.fillStyle = c.line; for (const t of tops) for (let i = 0; i < 5; i++) g.fillRect(0, Math.round(t + i * sp), leftW + sp * 1.4, 1);
  g.fillStyle = c.ink; g.fillRect(0, y0, 2.5, bottom - y0 + 1);
  glyph('E050', sp * 0.9, tops[0] + 3 * sp, c.ink); glyph('E062', sp * 0.9, tops[1] + sp, c.ink);
  for (let i = 0; i < Math.abs(e.key); i++) { const o = (e.key > 0 ? [0, 3, -1, 2, 5, 1, 4] : [4, 1, 5, 2, 6, 3, 7])[i]; for (const s of [0, 1]) glyph(e.key > 0 ? 'E262' : 'E260', sp * (4.1 + i), tops[s] + ((o + s * 2) * sp) / 2, c.ink); }
  return { ink, pps, px, spots, sp };
}
