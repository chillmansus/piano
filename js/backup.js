// Songs, sheet pictures and the practice diary as one file, to keep safe or to send. No screen code here.
const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const bytes = (s) => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u.buffer; };
const num = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi, text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : undefined), nums = (a, lo, hi) => Array.isArray(a) && a.every((v) => num(v, lo, hi));

// songs: as they are stored, each may have pages: [{ w, h, jpg }]
export const write = ({ songs, diary, settings, now = new Date() }) => JSON.stringify({ piano: 'songs', v: 1, date: now.toISOString(), songs: songs.map((s) => ({ ...s, pages: s.pages?.map((p) => p && { w: p.w, h: p.h, jpg: b64(p.jpg) }) })), ...(diary && { diary }), ...(settings && { settings }) });
export const looksRight = (start) => /^\s*\{\s*"piano"\s*:\s*"songs"/.test(start);

function song(s) { // only what a song may hold, so a broken file cannot break the app
  if (!s || typeof s.id !== 'string' || !/^[\w-]{1,40}$/.test(s.id) || !Array.isArray(s.n) || !s.n.length || s.n.length > 60000) return null;
  const n = s.n.filter((x) => Array.isArray(x) && Number.isInteger(x[0]) && num(x[0], 21, 108) && num(x[1], 0, 1e5) && num(x[2], 0, 1e4)).map((x) => [x[0], x[1], x[2], x[3] ? 1 : 0, num(x[4], 0, 1e6) ? x[4] : 0, num(x[5], 0, 1e4) ? x[5] : 0, typeof x[6] === 'string' && /^[a-z.]{0,6}$/i.test(x[6]) ? x[6] : '', num(x[7], 1, 5) ? x[7] : 0, num(x[8], 0, 1) ? x[8] : 0, nums(x[9], 0, 1e4) && x[9].length % 3 === 0 ? x[9] : 0]); if (!n.length) return null;
  const o = { id: s.id, title: text(s.title, 80) || 'Song', by: text(s.by, 80), from: s.from === 'sheet' ? 'sheet' : undefined, key: Number.isInteger(s.key) && num(s.key, -7, 7) ? s.key : undefined, spq: num(s.spq, 0.05, 10) ? s.spq : undefined, bar: num(s.bar, 0.25, 64) ? s.bar : undefined, n };
  if (nums(s.bars, 0, 1e6) && s.bars.length < 10000 && s.bars.every((v, i) => !i || v > s.bars[i - 1])) { o.bars = s.bars; if (Array.isArray(s.boxes) && s.boxes.every((b) => nums(b, 0, 1e4) && b.length === 8)) o.boxes = s.boxes; if (nums(s.check, 0, s.bars.length - 1)) o.check = s.check; }
  if (Array.isArray(s.signs)) { const l = s.signs.filter((x) => x && num(x.q, 0, 1e6) && /^[pmf]{1,4}$/.test(x.s)).map((x) => ({ q: x.q, s: x.s })); if (l.length) o.signs = l; }
  if (num(s.end, 0.25, 64)) o.end = s.end; if (num(s.edited, 0, 1e14)) o.edited = s.edited;
  try { if (Array.isArray(s.pages) && s.pages.length <= 200) o.pages = s.pages.map((p) => (p && num(p.w, 1, 1e4) && num(p.h, 1, 1e5) && typeof p.jpg === 'string' ? { w: p.w, h: p.h, jpg: bytes(p.jpg) } : null)); } catch { /* the notes still work without the picture */ }
  return o;
}
const day = (k) => /^\d{4}-\d\d-\d\d$/.test(k);
function log(d) {
  if (!d || typeof d !== 'object') return null; const o = { days: {}, items: {}, goal: num(d.goal, 1, 600) ? d.goal : 15 };
  for (const [k, v] of Object.entries(d.days || {})) if (day(k) && num(v, 0, 86400)) o.days[k] = v;
  for (const [k, v] of Object.entries(d.items || {})) if (/^[\w-]{1,40}$/.test(k) && k !== '__proto__' && v) o.items[k] = { runs: num(v.runs, 0, 1e6) ? v.runs : 0, last: num(v.last, 0, 1e14) ? v.last : 0, wait: num(v.wait, 0, 1e6) ? v.wait : null, time: num(v.time, 0, 100) ? v.time : null, speed: num(v.speed, 0, 200) ? v.speed : 0, bars: Object.fromEntries(Object.entries(v.bars || {}).filter(([b, x]) => /^\d{1,5}$/.test(b) && num(x, 0, 6))) };
  return o;
}
export function read(json) {
  let d; try { d = JSON.parse(json); } catch { throw new Error('This file is damaged or was not saved completely.'); }
  if (d?.piano !== 'songs' || !Array.isArray(d.songs)) throw new Error('This file was not saved by this app.'); if (d.v > 1) throw new Error('This file comes from a newer version of the app. Open the app again while you are online, then try once more.');
  const songs = d.songs.map(song).filter(Boolean); if (!songs.length && !d.diary) throw new Error('There are no songs in this file.');
  return { songs, lost: d.songs.length - songs.length, diary: log(d.diary), settings: d.settings && typeof d.settings === 'object' && !Array.isArray(d.settings) ? d.settings : null, date: isFinite(Date.parse(d.date)) ? new Date(d.date) : null };
}
// Which songs of a file are new, which are a later version of one that is here
export function compare(mine, theirs) { const fresh = [], newer = [], same = []; for (const s of theirs) { const m = mine.find((x) => x.id === s.id); if (!m) fresh.push(s); else if ((s.edited || 0) > (m.edited || 0)) newer.push(s); else same.push(s); } return { fresh, newer, same }; }
export function mergeDiary(a, b) { // the best of both, nothing is lost
  const o = { ...a, days: { ...a.days }, items: { ...a.items }, goal: Object.keys(a.days).length ? a.goal : b.goal }, low = (x, y) => (x === null ? y : y === null ? x : Math.min(x, y)), high = (x, y) => (x === null ? y : y === null ? x : Math.max(x, y));
  for (const [k, v] of Object.entries(b.days)) o.days[k] = Math.max(o.days[k] || 0, v);
  for (const [k, v] of Object.entries(b.items)) { const m = o.items[k]; o.items[k] = m ? { runs: Math.max(m.runs, v.runs), last: Math.max(m.last, v.last), wait: low(m.wait, v.wait), time: high(m.time, v.time), speed: Math.max(m.speed || 0, v.speed || 0), bars: m.last >= v.last ? m.bars : v.bars } : v; } return o;
}
const PRIVATE = ['v', 'device', 'tuned', 'lag', 'best', 'input', 'a4', 'mode', 'shelf']; // these belong to one phone and one piano
export const settingsOut = (cfg) => Object.fromEntries(Object.entries(cfg).filter(([k]) => !PRIVATE.includes(k)));
const VALID = { names: /^(en|vi|off)$/, hand: /^(L|R|LR)$/, view: /^(fall|staff)$/, paper: /^(light|dark)$/, bg: /^[\w-]{1,40}$/, skin: /^[\w-]{1,40}$/, speed: [25, 150], sens: [0, 100], dim: [20, 100] }, valid = (k, v) => (typeof v === 'boolean' ? true : typeof v === 'string' ? !!VALID[k]?.test?.(v) : Array.isArray(VALID[k]) && num(v, ...VALID[k]));
export function settingsIn(cfg, s) { for (const [k, v] of Object.entries(s)) if (Object.hasOwn(cfg, k) && !PRIVATE.includes(k) && typeof v === typeof cfg[k] && k !== 'paint' && valid(k, v)) cfg[k] = v;
  if (s.paint && typeof s.paint === 'object') for (const [k, v] of Object.entries(s.paint)) if (Object.hasOwn(cfg.paint, k) && typeof v === typeof cfg.paint[k] && (typeof v !== 'string' || v === '' || /^#[0-9a-f]{6}$/i.test(v)) && (typeof v !== 'number' || num(v, -360, 400))) cfg.paint[k] = v; }
export const fileName = (songs, now = new Date()) => `${songs?.length === 1 ? songs[0].title.replace(/[\\/:*?"<>|\x00-\x1f\s]+/g, ' ').trim().slice(0, 50) || 'Song' : `Piano backup ${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`}.piano.txt`;
