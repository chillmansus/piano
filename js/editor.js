// The screen for fixing notes: one bar at a time, the photographed sheet above and what the app plays below.
import { prepare, span, inBar, barOf, setPitch, setHand, setLength, move, remove, insert, addBeside, addToBar, setBeats, placeFor, beatWords } from './edit.js';
import { engrave, drawStaff, reach, pitchAt, guessKey } from './staff.js';
import { OUTLINES } from './glyphs.js';

const $ = (id) => document.getElementById(id), INKS = { R: '#c2410c', L: '#1d5fbf' }, LIT = { R: '#f08a4b', L: '#6ea8ff' }; // on paper, on the dark screen
const HEAD = { 4: 'E0A2', 2: 'E0A3' }, FLAG = { 0.5: 'E240', 0.25: 'E242' }, WORDS = { 4: 'Whole note', 2: 'Half note', 1: 'Quarter note', 0.5: 'Eighth note', 0.25: 'Sixteenth note', 0.125: 'Thirty-second note' };
const EN = ['C', 'C sharp', 'D', 'D sharp', 'E', 'F', 'F sharp', 'G', 'G sharp', 'A', 'A sharp', 'B'], black = (m) => [1, 3, 6, 8, 10].includes(m % 12);
function noteIcon(l) { // drawn with the shapes of the sheet view
  const part = (k, x, y, f = 0.034) => `<path class="f" transform="translate(${x} ${y}) scale(${f} ${-f})" d="${OUTLINES[k]}"/>`, stem = l < 4 ? '<path d="M15.300 22.500V5"/>' : '';
  return `<svg viewBox="0 0 28 28" aria-hidden="true">${part(HEAD[l] || 'E0A4', l === 4 ? 6 : 5, 23, 0.031)}${stem}${l <= 0.5 ? part(FLAG[l] || 'E242', 15, 4.600, 0.02) : ''}${l === 0.125 ? part('E240', 15, 1.200, 0.02) : ''}</svg>`;
}

// app: { play(midi, seconds), quiet(), name(midi), names(), paper(), pages(id) gives the pictures, changed(song), closed(song, bar) }
export function createEditor(app) {
  let song = null, bar = 0, picked = null, place = null, push = true, undo = [], pages = null, images = [], key = 0, spots = [], rings = [], view = null, timers = [], playing = null, dirty = false, turn = 0;
  const say = (text, bad) => { $('editSay').textContent = text; $('editSay').classList.toggle('bad', !!bad); };
  const button = (cls, html, label, go) => { const b = document.createElement('button'); b.className = cls; b.innerHTML = html; if (label) { b.setAttribute('aria-label', label); b.title = label; } b.onclick = go; return b; };
  const lens = [4, 2, 1, 0.5, 0.25, 0.125].map((l) => { const b = button('len', noteIcon(l), WORDS[l], () => length(l, dotted(), three())); b.dataset.l = l; $('editLens').append(b); return b; });
  const dot = button('len', '<b>•</b>', 'Dotted, half as long again', () => length(base(), !dotted(), false)), trip = button('len', '<b>3</b>', 'Triplet, three in the time of two', () => length(base(), false, !three())); $('editLens').append(dot, trip);
  const shape = () => { for (const l of [4, 2, 1, 0.5, 0.25, 0.125]) for (const [k, d, t] of [[1, false, false], [1.5, true, false], [2 / 3, false, true]]) if (Math.abs(picked.l - l * k) < 0.02) return [l, d, t]; return [picked.l >= 4 ? 4 : [4, 2, 1, 0.5, 0.25, 0.125].find((l) => l <= picked.l + 0.02) || 0.125, null, null]; };
  const base = () => shape()[0], dotted = () => !!shape()[1], three = () => !!shape()[2], length = (l, d, t) => act((s) => setLength(s, picked, l * (d ? 1.5 : t ? 2 / 3 : 1), push));

  const snap = () => ({ bar, at: picked ? song.notes.indexOf(picked) : -1, end: song.end, bars: [...song.bars], signs: song.signs?.map((s) => ({ ...s })), notes: song.notes.map((n) => ({ ...n })) });
  function act(change, sound = true) {
    if (!song) return; const was = snap(); stop(); const r = change(song); if (!r.ok) { say(r.why, true); return r; }
    undo.push(was); if (undo.length > 60) undo.shift(); dirty = true; picked = r.note; if (picked) bar = barOf(song, picked.q); say(r.tight ? 'Added. The bar is full now, so check the lengths.' : ''); if (picked && sound) app.play(picked.midi, 0.5); song.check = song.check?.filter((b) => b !== bar); song.edited = Date.now(); app.changed(song); show(); return r;
  }
  $('undo').onclick = () => { const u = undo.pop(); if (!u) return; stop(); Object.assign(song, { bars: u.bars, signs: u.signs, notes: u.notes, end: u.end }); bar = u.bar; picked = u.notes[u.at] || null; place = null; song.edited = Date.now(); app.changed(song); say('Undone.'); show(); };
  $('editPush').onchange = (e) => { push = e.target.checked; };
  $('octDown').onclick = () => act((s) => setPitch(s, picked, picked.midi - 12)); $('octUp').onclick = () => act((s) => setPitch(s, picked, picked.midi + 12));
  $('editBack').onclick = () => act((s) => move(s, picked, -1, push)); $('editOn').onclick = () => act((s) => move(s, picked, 1, push)); $('editHand').onclick = () => act((s) => setHand(s, picked)); $('editCut').onclick = () => act((s) => remove(s, picked, push));
  $('addBefore').onclick = () => act((s) => addBeside(s, picked, 'before', push)); $('addSame').onclick = () => act((s) => addBeside(s, picked, 'same', push)); $('addAfter').onclick = () => act((s) => addBeside(s, picked, 'after', push));
  $('addHere').onclick = () => { if (!place) return act((s) => addToBar(s, bar)); const { q, l, hand, midi, at } = place; place = null; act((s) => insert(s, { q, l, hand, midi, at }, push, true)); };
  const nudge = (d) => { place.step += d; place.midi = Math.max(21, Math.min(108, pitchAt(place.step, key))); place.at[2] -= Math.round((d * place.half)); app.play(place.midi, 0.5); show(); }; $('placeDown').onclick = () => nudge(-1); $('placeUp').onclick = () => nudge(1);
  $('beatLess').onclick = () => beats(-1); $('beatMore').onclick = () => beats(1);
  function beats(d) { const [a, b] = span(song, bar), len = b - a, to = Math.round((len + d * 0.5) * 2) / 2; act((s) => setBeats(s, bar, Math.abs(to - len) < 0.1 ? to + d * 0.5 : to), false); }
  const go = (i) => { if (i < 0 || i >= song.bars.length) return; stop(); song.check = song.check?.filter((b) => b !== bar); bar = i; picked = place = null; say(''); show(); };
  $('barBack').onclick = () => go(bar - 1); $('barOn').onclick = () => go(bar + 1); $('barCheck').onclick = () => { const l = song.check || []; go(l.find((b) => b > bar) ?? l[0]); };

  // ---------- Hearing one bar ----------
  function stop() { timers.forEach(clearTimeout); timers = []; if (playing) app.quiet(); playing = null; $('editPlay').querySelector('use').setAttribute('href', '#i-play'); $('editPlay').setAttribute('aria-label', 'Play this bar'); }
  $('editPlay').onclick = () => {
    if (playing) { stop(); return draw(); } const list = inBar(song, bar); if (!list.length) return say('There are no notes in this bar.'); const [a, b] = span(song, bar), spq = Math.max(0.3, song.spq || 0.6); playing = new Set(); $('editPlay').querySelector('use').setAttribute('href', '#i-pause'); $('editPlay').setAttribute('aria-label', 'Stop');
    for (const n of list) { const t = (n.q - a) * spq * 1000 + 80, d = n.l * spq; timers.push(setTimeout(() => { app.play(n.midi, d * 0.95); playing?.add(n); draw(); }, t), setTimeout(() => { playing?.delete(n); draw(); }, t + d * 900)); }
    timers.push(setTimeout(() => { stop(); draw(); }, (b - a) * spq * 1000 + 250));
  };

  // ---------- The keyboard ----------
  let low = 0;
  function keyboard() {
    const box = $('editKeys'), n = 15; let from = low; if (!from || picked.midi < from + 2 || picked.midi > from + 22) { from = Math.max(21, picked.midi - 12); while (black(from) || ![0, 5].includes(from % 12)) from--; if (from < 21) from = 21; } low = from = Math.min(from, 84); // starts on C or F
    const whites = []; for (let m = from; whites.length < n && m <= 108; m++) if (!black(m)) whites.push(m); const w = 100 / whites.length, out = [];
    const one = (m, left, width, cls) => { const b = button(cls, `<span>${cls ? '' : app.name(m) + (m % 12 === 0 ? m / 12 - 1 : '')}</span>`, `${EN[m % 12]} ${Math.floor(m / 12) - 1}`, () => act((s) => setPitch(s, picked, m))); b.style.left = `${left}%`; b.style.width = `${width}%`; b.setAttribute('aria-pressed', m === picked.midi); if (m === picked.midi) b.style.background = LIT[picked.hand]; return b; };
    whites.forEach((m, i) => out.push(one(m, i * w, w, ''))); whites.forEach((m, i) => { if (black(m + 1) && i < whites.length - 1) out.push(one(m + 1, (i + 1) * w - w * 0.32, w * 0.64, 'black')); }); box.replaceChildren(...out);
  }

  // ---------- The two pictures ----------
  const fit = (c) => { const r = c.getBoundingClientRect(), k = Math.min(3, devicePixelRatio || 1); if (c.width !== Math.round(r.width * k) || c.height !== Math.round(r.height * k)) { c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); } const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, r.width, r.height); return [g, r.width, r.height]; };
  function image(i) {
    if (images[i] !== undefined || !pages?.[i]) return images[i]; images[i] = null; const im = new Image(), url = URL.createObjectURL(new Blob([pages[i].jpg], { type: 'image/jpeg' })), mine = turn; im.onload = () => { if (mine === turn) { images[i] = im; draw(); } URL.revokeObjectURL(url); }; im.onerror = () => URL.revokeObjectURL(url); im.src = url; return null;
  }
  function drawPicture() {
    const [g, W, H] = fit($('editPic')), box = song.boxes?.[bar], im = box && image(box[0]); rings = []; view = null; if (!box || !im || !W) return;
    const w = im.naturalWidth, h = im.naturalHeight, x0 = (box[1] * w) / 1e4, y0 = (box[2] * h) / 1e4, bw = Math.max(20, ((box[3] - box[1]) * w) / 1e4), bh = Math.max(20, ((box[4] - box[2]) * h) / 1e4), S = (box[5] * h) / 1e4, k = Math.min(W / bw, H / bh, 34 / S), ox = (W - bw * k) / 2 - x0 * k, oy = (H - bh * k) / 2 - y0 * k; view = { w, h, k, ox, oy, S, box };
    g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(im, ox, oy, w * k, h * k); g.fillStyle = 'rgba(246,244,238,.72)'; g.fillRect(0, 0, x0 * k + ox, H); g.fillRect((x0 + bw) * k + ox, 0, W, H);
    const [a, b] = span(song, bar), ring = (x, y, r, color, line, dash) => { g.strokeStyle = color; g.lineWidth = line; g.setLineDash(dash || []); g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.setLineDash([]); }, r = Math.max(7, S * k * 0.95);
    for (const n of song.notes) for (let i = 0; i < (n.at?.length || 0); i += 3) { if (n.at[i] !== box[0]) continue; const x = (n.at[i + 1] * w * k) / 1e4 + ox, y = (n.at[i + 2] * h * k) / 1e4 + oy, held = i > 0; if (x < x0 * k + ox || x > (x0 + bw) * k + ox || y < 0 || y > H || n.q > b - 0.02 || (!held && n.q < a - 0.02)) continue; const on = n === picked || playing?.has(n); if (on) { g.fillStyle = INKS[n.hand]; g.globalAlpha = 0.28; g.beginPath(); g.arc(x, y, r * 1.35, 0, 7); g.fill(); g.globalAlpha = 1; } ring(x, y, on ? r * 1.35 : r, INKS[n.hand], on ? 3 : 1.8); rings.push({ n, x, y }); }
    if (place) ring((place.at[1] * w * k) / 1e4 + ox, (place.at[2] * h * k) / 1e4 + oy, r * 1.25, INKS[place.hand], 3, [4, 4]);
  }
  function drawBar() {
    const [g, W, H] = fit($('editStaff')); spots = []; if (!W) return; const spq = song.spq || 0.6, i0 = Math.max(0, bar - 3), [a, b] = span(song, bar), from = song.bars[i0], copies = song.notes.filter((n) => n.q > from - 0.02 && n.q < b - 0.02).map((n) => ({ ...n, t: n.q * spq, d: n.l * spq, ref: n }));
    const e = engrave({ ...song, key, spq, notes: copies, signs: song.signs?.filter((s) => s.q > a - 0.02 && s.q < b - 0.02), bars: [...song.bars.slice(i0, bar + 1), b, b + 4] }), [t0, t1] = [a * spq, b * spq]; const roomy = new Set(copies.filter((n) => n.q > a - 0.02).map((n) => Math.round(n.q * 50))).size * 30 < W - 120; Object.assign(e, reach(e.chords.filter((c) => c.bar === bar - i0 && c.heads)));
    ({ spots } = drawStaff(g, e, { W, H, songT: t0, only: [t0, t1], paper: app.paper(), glowR: INKS.R, rows: app.names() ? 1 : 0, state: (n) => (n.ref === picked || playing?.has(n.ref) ? 'next' : ''), name: (heads) => (app.names() && (roomy || heads.some((h) => h.n.ref === picked)) ? heads.map((h) => app.name(h.n.midi)).join(' ') : ''), finger: () => '' })); spots = spots.map((s) => ({ ...s, n: s.n.ref }));
    const s = spots.find((v) => v.n === picked); if (s) { g.strokeStyle = app.paper() === 'dark' ? '#ffd27a' : INKS[picked.hand]; g.lineWidth = 2.5; g.beginPath(); g.arc(s.x, s.y, 13, 0, 7); g.stroke(); }
  }
  const draw = () => { if (song && $('editor').open) { drawPicture(); drawBar(); } };
  const hit = (list, x, y, far) => list.map((s) => [Math.hypot(s.x - x, s.y - y), s.n]).filter((s) => s[0] < far).sort((p, q) => p[0] - q[0])[0]?.[1];
  const pick = (n) => { stop(); place = null; picked = n || null; if (n) app.play(n.midi, 0.5); say(''); show(); };
  const where = (e) => { const r = e.currentTarget.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  $('editStaff').onclick = (e) => pick(hit(spots, ...where(e), 26));
  $('editPic').onclick = (e) => {
    const [x, y] = where(e); if (!view) return; const r = Math.max(9, view.S * view.k * 0.62), n = hit(rings, x, y, r); if (n) return pick(n); // half a space away is already another note
    const px = (x - view.ox) / view.k, py = (y - view.oy) / view.k, [, x0, y0, x1, y1] = view.box; if (px < (x0 * view.w) / 1e4 || px > (x1 * view.w) / 1e4 || py < (y0 * view.h) / 1e4 || py > (y1 * view.h) / 1e4) return pick(null);
    const p = placeFor(song, bar, view.box, px, py, view.w, view.h, key), midi = Math.max(21, Math.min(108, p.midi ?? pitchAt(p.step, key))); stop(); picked = null; place = { ...p, midi, half: view.box[5] / 2 }; app.play(midi, 0.5); say(''); show();
  };

  // ---------- Everything together ----------
  function show() {
    const [a, b] = span(song, bar), n = song.bars.length, left = (song.check || []).filter((v) => v !== bar), len = b - a; $('editBar').textContent = `Bar ${bar + 1} of ${n}`; $('barBack').disabled = !bar; $('barOn').disabled = bar === n - 1; $('undo').disabled = !undo.length; $('editPush').checked = push;
    $('barCheck').hidden = !left.length; $('barCheck').textContent = left.length === 1 ? `Check bar ${left[0] + 1}` : `Check ${left.length} bars`; $('editWarn').hidden = !(song.check || []).includes(bar);
    const has = !!(pages && song.boxes?.[bar] && pages[song.boxes[bar][0]]); $('editor').classList.toggle('nopic', !has); $('picNote').hidden = has; $('picNote').textContent = song.from === 'sheet' ? 'This song was added before the app kept pictures. Add the sheet again to see it here.' : 'This song came from a file, so there is no picture of a sheet.';
    $('editOne').hidden = !picked; $('editNone').hidden = !!picked; $('editLead').textContent = place ? `${EN[place.midi % 12]}${EN[place.midi % 12].length > 1 ? ' ' : ''}${Math.floor(place.midi / 12) - 1}, ${place.hand === 'L' ? 'left' : 'right'} hand` : has ? 'Tap a note to change it. A note without a ring on your sheet was missed: tap it there to add it.' : 'Tap a note to change it.'; $('placeMove').hidden = !place; $('addHere').textContent = place ? 'Add this note' : 'Add a note'; $('addHere').classList.toggle('primary', !!place); $('beatCount').textContent = `${beatWords(len)} ${len > 1.01 ? 'beats' : 'beat'} in this bar`;
    if (picked) { const [l, d, t] = shape(); for (const x of lens) x.setAttribute('aria-pressed', +x.dataset.l === l && d !== null); dot.setAttribute('aria-pressed', !!d); trip.setAttribute('aria-pressed', !!t); $('editHand').textContent = picked.hand === 'L' ? 'Left' : 'Right'; $('editHand').setAttribute('aria-label', `${picked.hand === 'L' ? 'Left' : 'Right'} hand, tap to change`); $('editHand').style.setProperty('--h', LIT[picked.hand]); $('octDown').disabled = picked.midi < 33; $('octUp').disabled = picked.midi > 96; keyboard(); }
    draw();
  }
  new ResizeObserver(draw).observe($('editViews'));
  $('editor').addEventListener('close', () => { stop(); if (!song) return; const s = song, i = bar, d = dirty; song = null; pages = null; images = []; turn++; app.closed(s, i, d); });
  $('editor').addEventListener('keydown', (e) => {
    if (e.target.matches('input') || e.ctrlKey || e.metaKey || e.altKey) { if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); $('undo').click(); } return; }
    const k = { ArrowLeft: () => go(bar - 1), ArrowRight: () => go(bar + 1), ArrowUp: () => picked && act((s) => setPitch(s, picked, picked.midi + 1)), ArrowDown: () => picked && act((s) => setPitch(s, picked, picked.midi - 1)), Delete: () => picked && act((s) => remove(s, picked, push)) }[e.key]; if (k) { e.preventDefault(); k(); }
  });
  return {
    async open(s, i = 0) {
      song = prepare(s); key = song.key ?? guessKey(song.notes); bar = Math.max(0, Math.min(song.bars.length - 1, i)); picked = place = null; undo = []; pages = null; images = []; dirty = false; low = 0; const mine = ++turn; say(''); $('editor').showModal(); $('editor').classList.add('waiting'); show();
      const got = await app.pages(song.id); if (mine !== turn || !song) return; pages = got; $('editor').classList.remove('waiting'); show();
    },
    state: () => song && { bar, bars: song.bars.length, picked: picked && { midi: picked.midi, q: picked.q, l: picked.l, hand: picked.hand }, place: place && { midi: place.midi, q: place.q, l: place.l, hand: place.hand }, rings: rings.map((r) => [r.x, r.y, r.n.midi]), spots: spots.map((r) => [r.x, r.y, r.n.midi]), view: view && { k: view.k, ox: view.ox, oy: view.oy, w: view.w, h: view.h, S: view.S }, notes: inBar(song, bar).map((n) => [n.midi, +(n.q - song.bars[bar]).toFixed(3), +n.l.toFixed(3), n.hand]), undo: undo.length, picture: !!pages },
  };
}
