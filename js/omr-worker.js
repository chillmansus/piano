import { readPage, toNotes } from './omr.js';
let pages = [];
onmessage = ({ data }) => {
  try {
    if (data.page) { const r = readPage(data.page.gray, data.page.w, data.page.h); pages.push(r); postMessage({ result: { staves: r.systems.length } }); }
    else { const m = toNotes(pages); pages = []; postMessage({ result: m }); }
  } catch (e) { postMessage({ error: String(e?.message || e) }); }
};
