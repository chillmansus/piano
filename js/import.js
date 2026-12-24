// Turns whatever file the person picks into a song: MIDI, MusicXML, a PDF or photos of sheet music.
import { parseMidi } from './midi.js';
import { parseMusicXml, readMxl } from './musicxml.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/'; // only fetched when a PDF is opened
const base = (f) => f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'New song';
const LONG = 3200; // longest side of a page picture, enough for small notes and light enough for phones

function grayOf(ctx, w, h) {
  const d = ctx.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 151 + d[i + 2] * 28) >> 8;
  return { gray: g, w, h };
}
async function photo(file) {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error(`${file.name} cannot be opened as a picture. Try a JPG or PNG.`)); img.src = url; });
    const k = Math.min(1, LONG / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const page = grayOf(g, c.width, c.height); c.width = c.height = 0; return page;
  } finally { URL.revokeObjectURL(url); }
}
async function* pdfPages(file, onCount) {
  let lib; try { lib = await import(`${PDFJS}pdf.min.mjs`); } catch { throw new Error('Opening a PDF needs an internet connection the first time. A photo or screenshot of the page also works.'); }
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
function reader() { // the heavy work runs beside the page so nothing freezes
  const w = new Worker(new URL('./omr-worker.js', import.meta.url), { type: 'module' }); let wait;
  w.onmessage = (e) => { if (e.data.error) wait.no(new Error('This picture could not be read. Try a sharper one.')); else wait.ok(e.data.result); };
  w.onerror = () => wait?.no(new Error('This picture could not be read. Try a sharper one.'));
  const ask = (msg, move) => new Promise((ok, no) => { wait = { ok, no }; w.postMessage(msg, move || []); });
  return { page: (p) => ask({ page: p }, [p.gray.buffer]), finish: () => ask({ finish: true }), stop: () => w.terminate() };
}
async function fromPictures(title, pages, count, step, signal) {
  const r = reader(); let i = 0, staves = 0;
  const halt = () => { if (signal?.aborted) throw new DOMException('Stopped', 'AbortError'); };
  try {
    for await (const p of pages) { halt(); step(`Reading page ${++i} of ${count()}`, (i - 0.6) / count()); staves += (await r.page(p)).staves || 0; halt(); }
    step('Putting the notes together', 0.98);
    const m = await r.finish();
    if (!staves) throw new Error('No music staves were found. Take the photo straight from above, in good light, with the page filling the picture.');
    if (m.notes.length < 3) throw new Error('Staves were found but hardly any notes. A sharper or larger picture should help.');
    const spq = 60 / 90, notes = m.notes.map((n) => ({ midi: n.midi, t: n.q * spq, d: n.d * spq * 0.95, hand: n.staff ? 'L' : 'R', q: n.q, l: n.d }));
    const start = m.bars[0] ? 0 : notes[0].t; for (const n of notes) n.t -= start;
    return { title, notes, bars: m.bars, bar: m.usual, key: m.key, spq, from: 'sheet', measures: m.measures, odd: m.odd };
  } finally { r.stop(); }
}
export async function openFiles(files, step = () => {}, signal) {
  const list = [...files], f = list[0], name = f.name.toLowerCase(), head = new Uint8Array(await f.slice(0, 5).arrayBuffer()), magic = String.fromCharCode(...head);
  if (magic.startsWith('MThd') || /\.midi?$/.test(name)) { try { return { title: base(f), ...parseMidi(await f.arrayBuffer()) }; } catch (e) { throw e instanceof RangeError ? new Error('This MIDI file is damaged or cut short.') : e; } }
  if (magic === '%PDF-' || /\.pdf$/.test(name)) { let n = 1; step('Opening the PDF', 0.03); return fromPictures(base(f), pdfPages(f, (v) => { n = v; }), () => n, step, signal); }
  if (magic.startsWith('PK') || /\.mxl$/.test(name)) { const s = parseMusicXml(await readMxl(await f.arrayBuffer())); return { ...s, title: s.title || base(f) }; }
  if (/\.(musicxml|xml)$/.test(name) || /^\s*(\uFEFF)?\s*</.test(await f.slice(0, 40).text())) { const s = parseMusicXml(await f.text()); return { ...s, title: s.title || base(f) }; }
  if (/^image\//.test(f.type) || /\.(png|jpe?g|webp|heic|heif|gif|bmp|avif)$/.test(name)) {
    const pics = list.filter((x) => /^image\//.test(x.type) || /\.(png|jpe?g|webp|heic|heif|gif|bmp|avif)$/i.test(x.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return fromPictures(base(pics[0]), (async function* () { for (const p of pics) yield await photo(p); })(), () => pics.length, step, signal);
  }
  throw new Error('This file type is not supported. Use a photo, PDF, MusicXML or MIDI file.');
}
