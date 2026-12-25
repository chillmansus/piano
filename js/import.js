// Turns whatever file the person picks into a song: MIDI, MusicXML, a PDF or photos of sheet music.
import { parseMidi } from './midi.js';
import { parseMusicXml, readMxl } from './musicxml.js';

const PDFJS = new URL('../lib/pdfjs-4.10.38/', import.meta.url).href; // our own copy, so no outside code ever runs here
const base = (f) => f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'New song';
const LONG = 3200; // longest side of a page picture, enough for small notes and light enough for phones

function grayOf(ctx, w, h) {
  const d = ctx.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 151 + d[i + 2] * 28) >> 8;
  return { gray: g, w, h };
}
const isPic = (f) => /^image\//.test(f.type) || /\.(png|jpe?g|webp|heic|heif|gif|bmp|avif)$/i.test(f.name), isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
export const isPage = (f) => isPic(f) || isPdf(f), isPhoto = isPic;
export const inOrder = (files) => [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
// A long scrolling screenshot holds several pages: cut it where a row is empty. (One phone screen, up to 2.5 times as tall as wide, is one page.)
function* slices({ gray, w, h }) {
  if (h < w * 1.9) { yield { gray, w, h }; return; }
  const ink = new Float32Array(h); for (let y = 0; y < h; y++) { let lo = 255, n = 0; for (let x = 0; x < w; x += 2) lo = Math.max(lo === 255 ? 0 : lo, gray[y * w + x]); for (let x = 0; x < w; x += 2) if (gray[y * w + x] < lo - 60) n++; ink[y] = n / (w / 2); }
  const calm = Math.max(4, Math.round(w / 90)), busy = (y) => { let s = 0; for (let i = -calm; i <= calm; i++) s += ink[y + i] || 0; return s; };
  let top = 0; while (h - top > w * (top ? 1.9 : 2.6)) { let cut = 0, best = Infinity; for (let y = Math.round(top + w * 0.9); y < Math.min(h - w * 0.35, top + w * 1.6); y++) { const v = busy(y) + Math.abs(y - top - w * 1.35) / w * 0.01; if (v < best) { best = v; cut = y; } } if (!cut) break; yield { gray: gray.slice(top * w, cut * w), w, h: cut - top }; top = cut; }
  yield { gray: gray.slice(top * w), w, h: h - top };
}
async function photo(file, turn = 0) {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error(`${file.name} cannot be opened as a picture. Try a JPG or PNG.`)); img.src = url; });
    const side = turn % 2, iw = side ? img.naturalHeight : img.naturalWidth, ih = side ? img.naturalWidth : img.naturalHeight, long = ih > iw * 1.9; // a long screenshot keeps its width
    const k = Math.min(1, long ? Math.min(2200 / iw, 15000 / ih, Math.sqrt(1.6e7 / (iw * ih))) : LONG / Math.max(iw, ih)), c = document.createElement('canvas'), dw = Math.round(img.naturalWidth * k), dh = Math.round(img.naturalHeight * k);
    c.width = side ? dh : dw; c.height = side ? dw : dh;
    const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.translate(c.width / 2, c.height / 2); g.rotate((turn * Math.PI) / 2); g.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    const page = grayOf(g, c.width, c.height); c.width = c.height = 0; return page;
  } finally { URL.revokeObjectURL(url); }
}
async function* pdfPages(file, onCount) {
  let lib; try { lib = await import(`${PDFJS}pdf.min.mjs`); } catch { throw new Error('The PDF reader could not be loaded. Connect to the internet and try again, or use a photo of the page.'); }
  lib.GlobalWorkerOptions.workerSrc = `${PDFJS}pdf.worker.min.mjs`;
  let doc; try { doc = await lib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise; } catch (e) { throw new Error(e?.name === 'PasswordException' ? 'This PDF is locked with a password.' : 'This PDF cannot be opened.'); }
  const n = Math.min(doc.numPages, 20); onCount(n);
  for (let i = 1; i <= n; i++) {
    const p = await doc.getPage(i), v = p.getViewport({ scale: 1 }), c = document.createElement('canvas'), view = p.getViewport({ scale: Math.min(3.2, 2600 / Math.max(v.width, v.height)) });
    c.width = Math.round(view.width); c.height = Math.round(view.height); const g = c.getContext('2d', { willReadFrequently: true });
    await p.render({ canvasContext: g, viewport: view, background: '#fff' }).promise; const page = grayOf(g, c.width, c.height); c.width = c.height = 0; yield page;
  }
  doc.destroy();
}
// a small grey picture of the page, kept so the notes can be compared with it later
async function small({ gray, w, h }) {
  try {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), d = g.createImageData(w, h); for (let i = 0, j = 0; i < gray.length; i++, j += 4) { d.data[j] = d.data[j + 1] = d.data[j + 2] = gray[i]; d.data[j + 3] = 255; }
    g.putImageData(d, 0, 0); const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.6)); c.width = c.height = 0; return b && { w, h, jpg: await b.arrayBuffer() };
  } catch { return null; } // the song works without it
}
function reader() { // the heavy work runs beside the page so nothing freezes
  const w = new Worker(new URL('./omr-worker.js', import.meta.url), { type: 'module' }); let wait;
  w.onmessage = (e) => { if (e.data.error) wait.no(new Error('This picture could not be read. Try a sharper one.')); else wait.ok(e.data.result); };
  w.onerror = () => wait?.no(new Error('This picture could not be read. Try a sharper one.'));
  const ask = (msg, move) => new Promise((ok, no) => { wait = { ok, no }; w.postMessage(msg, move || []); });
  return { page: (p) => ask({ page: p }, [p.gray.buffer]), finish: () => ask({ finish: true }), stop: () => w.terminate() };
}
async function fromPictures(title, pages, count, step, signal) {
  const r = reader(), empty = [], pics = []; let i = 0, staves = 0;
  const halt = () => { if (signal?.aborted) throw new DOMException('Stopped', 'AbortError'); };
  try {
    for await (const p of pages) { halt(); step(`Reading page ${++i} of ${count()}`, (i - 0.6) / count()); const { staves: got = 0, pic } = await r.page(p); pics.push(pic ? await small(pic) : null); if (!got) empty.push(i); staves += got; halt(); }
    step('Putting the notes together', 0.98);
    const m = await r.finish();
    if (!staves) throw new Error('No music staves were found. Take the photo straight from above, in good light, with the page filling the picture.');
    if (m.notes.length < 3) throw new Error('Staves were found but hardly any notes. A sharper or larger picture should help.');
    const spq = 60 / 90, notes = m.notes.map((n) => ({ midi: n.midi, t: n.q * spq, d: n.d * spq * 0.95, hand: n.staff ? 'L' : 'R', q: n.q, l: n.d, at: n.at }));
    const start = m.bars[0] ? 0 : notes[0].t; for (const n of notes) n.t -= start;
    return { title, notes, bars: m.bars, bar: m.usual, key: m.key, spq, from: 'sheet', measures: m.measures, odd: m.odd, check: m.check, boxes: m.boxes, pics, empty, read: i };
  } finally { r.stop(); }
}
// Broken numbers or a song of many hours would freeze the player later, so they are turned away here.
function checked(s) {
  const ok = s.notes.length <= 60000 && s.notes.every((n) => [n.midi, n.t, n.d, n.q, n.l].every(Number.isFinite) && n.t >= 0 && n.d >= 0 && n.t + n.d < 18000 && n.q < 60000 && n.l < 2000);
  if (!ok) throw new Error('This file is damaged or far too long.'); return s;
}
export async function openFiles(files, step = () => {}, signal) {
  const list = [...files], f = list[0], name = f.name.toLowerCase(), head = new Uint8Array(await f.slice(0, 5).arrayBuffer()), magic = String.fromCharCode(...head);
  if (magic.startsWith('MThd') || /\.midi?$/.test(name)) { try { return checked({ title: base(f), ...parseMidi(await f.arrayBuffer()) }); } catch (e) { throw e instanceof RangeError ? new Error('This MIDI file is damaged or cut short.') : e; } }
  if (list.every(isPage) && (list.length > 1 || isPic(f))) return openPages(list.map((file) => ({ file })), step, signal);
  if (magic === '%PDF-' || /\.pdf$/.test(name)) { let n = 1; step('Opening the PDF', 0.03); return fromPictures(base(f), pdfPages(f, (v) => { n = v; }), () => n, step, signal); }
  if (magic.startsWith('PK') || /\.mxl$/.test(name)) { const s = parseMusicXml(await readMxl(await f.arrayBuffer())); return checked({ ...s, title: s.title || base(f) }); }
  if (/\.(musicxml|xml)$/.test(name) || /^\s*(\uFEFF)?\s*</.test(await f.slice(0, 40).text())) { if (f.size > 8e7) throw new Error('This file is too large.'); const s = parseMusicXml(await f.text()); return checked({ ...s, title: s.title || base(f) }); }
  throw new Error('This file type is not supported. Use a photo, PDF, MusicXML or MIDI file.');
}
// pages: [{ file, turn }] in the order they are played. Photos and PDF files can be mixed.
export function openPages(pages, step = () => {}, signal) {
  let count = pages.length;
  return fromPictures(base(pages[0].file), (async function* () {
    for (const { file, turn } of pages) { if (isPdf(file)) yield* pdfPages(file, (n) => { count += n - 1; }); else { const cut = [...slices(await photo(file, turn))]; count += cut.length - 1; yield* cut; } }
  })(), () => count, step, signal);
}
