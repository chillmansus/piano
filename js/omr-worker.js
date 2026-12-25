import { readPage, toNotes, resize } from './omr.js';
const WIDE = 1400; let pages = [];
onmessage = ({ data }) => {
  try {
    if (data.page) { const r = readPage(data.page.gray, data.page.w, data.page.h, { pic: true }); let pic = null; pages.push(r);
      if (r.pic && r.systems.length) { const k = Math.min(1, WIDE / r.w), w = Math.round(r.w * k), h = Math.round(r.h * k); pic = { gray: k < 1 ? resize(r.pic, r.w, r.h, w, h) : r.pic, w, h }; } // the straightened page, to look at while fixing notes
      r.pic = null; postMessage({ result: { staves: r.systems.length, pic } }); }
    else { const m = toNotes(pages); pages = []; postMessage({ result: m }); }
  } catch (e) { postMessage({ error: String(e?.message || e) }); }
};
