// Reads MusicXML (.musicxml, .xml) and compressed .mxl into { notes, title }.
// Has its own small XML reader so it also runs in Node and in workers.
import { LEVELS, PLAIN } from './touch.js';
const un = (s) => (s.includes('&') ? s.replace(/&(#x?[\da-f]{1,8}|\w{1,32});/gi, (m, e) => { if (e[0] !== '#') return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e] ?? m; const c = e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1); return c >= 0 && c <= 0x10ffff ? String.fromCodePoint(c) : m; }) : s);
const space = (c) => c === 32 || c === 9 || c === 10 || c === 13;
// Goes through the text once from start to end, so a damaged file cannot keep it busy.
const BIG = 8e7;
function parseXml(text) {
  const root = { name: '#', attr: {}, kids: [], text: '' }, stack = [root], end = text.length; let i = 0;
  const skipTo = (what, from) => { const j = text.indexOf(what, from); return j < 0 ? end : j + what.length; };
  while (i < end) {
    if (text[i] !== '<') { const j = text.indexOf('<', i), stop = j < 0 ? end : j; stack.at(-1).text += un(text.slice(i, stop)); i = stop; continue; }
    if (text.startsWith('<!--', i)) { i = skipTo('-->', i + 4); continue; }
    if (text.startsWith('<![CDATA[', i)) { const j = skipTo(']]>', i + 9); stack.at(-1).text += text.slice(i + 9, Math.max(i + 9, j - 3)); i = j; continue; }
    if (text[i + 1] === '?') { i = skipTo('?>', i + 2); continue; }
    if (text[i + 1] === '!') { let j = i + 2; while (j < end && text[j] !== '>' && text[j] !== '[') j++; if (text[j] === '[') j = skipTo(']', j); i = skipTo('>', j); continue; }
    if (text[i + 1] === '/') { i = skipTo('>', i + 2); if (stack.length > 1) stack.pop(); continue; }
    let j = i + 1; while (j < end && !space(text.charCodeAt(j)) && text[j] !== '>' && text[j] !== '/') j++;
    const n = { name: text.slice(i + 1, j), attr: {}, kids: [], text: '' }; let shut = false;
    while (j < end && text[j] !== '>') {
      if (space(text.charCodeAt(j))) { j++; continue; }
      if (text[j] === '/') { shut = true; j++; continue; }
      const from = j; while (j < end && !space(text.charCodeAt(j)) && text[j] !== '=' && text[j] !== '>' && text[j] !== '/') j++;
      const name = text.slice(from, j); while (space(text.charCodeAt(j))) j++;
      if (text[j] !== '=') continue;
      j++; while (space(text.charCodeAt(j))) j++;
      const q = text[j]; if (q !== '"' && q !== "'") continue;
      const to = skipTo(q, j + 1); if (name !== '__proto__') n.attr[name] = un(text.slice(j + 1, to - 1)); j = to; shut = false;
    }
    i = j + 1; stack.at(-1).kids.push(n); if (!shut) stack.push(n);
  }
  return root;
}
const kid = (n, name) => n?.kids.find((k) => k.name === name);
const all = (n, name) => n.kids.filter((k) => k.name === name);
const val = (n, name) => kid(n, name)?.text.trim();
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// Order in which measures are played, with repeats and first/second endings.
function playOrder(measures) {
  const out = []; let start = 0, pass = 1, i = 0;
  const info = measures.map((m) => {
    const r = { fwd: false, back: 0, end: null, stop: false };
    for (const b of all(m, 'barline')) {
      const rep = kid(b, 'repeat'), en = kid(b, 'ending');
      if (rep?.attr.direction === 'forward') r.fwd = true;
      if (rep?.attr.direction === 'backward') r.back = +(rep.attr.times || 2);
      if (en?.attr.type === 'start') r.end = (en.attr.number || '1').split(/[\s,]+/).map(Number);
      if (en && en.attr.type !== 'start') r.stop = true;
    }
    return r;
  });
  let ending = null;
  while (i < measures.length && out.length < 5000) {
    const f = info[i];
    if (f.fwd && start !== i) { start = i; pass = 1; }
    if (f.end) ending = f.end;
    if (!ending || ending.includes(pass)) out.push(i);
    const played = !ending || ending.includes(pass);
    if (f.stop) ending = null;
    if (f.back && played && pass < f.back) { pass++; i = start; ending = null; continue; }
    if (f.back && played) { pass = 1; start = i + 1; }
    i++;
  }
  return out;
}

// Playing marks as letters: > accent, s slur starts, e slur ends, . staccato, t trill, m mordent or turn, g slide, a rolled chord
function marks(el) {
  let m = ''; for (const n of all(el, 'notations')) for (const x of n.kids || []) {
    if (x.name === 'slur') m += x.attr.type === 'start' ? 's' : x.attr.type === 'stop' ? 'e' : '';
    if ((x.name === 'glissando' || x.name === 'slide') && x.attr.type === 'start') m += 'g';
    if (x.name === 'arpeggiate') m += 'a';
    if (x.name === 'articulations') m += (kid(x, 'staccato') ? '.' : '') + (kid(x, 'accent') || kid(x, 'strong-accent') ? '>' : '');
    if (x.name === 'ornaments') m += kid(x, 'trill-mark') ? 't' : kid(x, 'mordent') || kid(x, 'inverted-mordent') || kid(x, 'turn') ? 'm' : '';
  }
  return m;
}
// p, mf, f and the wedges between them, read along the written page. Gives the strength at any place.
function loudness(events, starts) {
  const list = events.map((e) => ({ ...e, w: starts[e.mi] + e.t })).sort((a, b) => a.w - b.w); if (!list.some((e) => e.level || e.wedge === 'crescendo' || e.wedge === 'diminuendo')) return null;
  const pts = []; let now = PLAIN, open = null;
  const go = (w, v) => { pts.push([w, now], [w, v]); now = v; };
  list.forEach((e, i) => {
    if (e.level) { if (open) { pts.push([e.w, e.level]); now = e.level; open = null; } else go(e.w, e.level); }
    else if (e.wedge === 'stop') { if (!open) return; const next = list.slice(i + 1).find((o) => o.level && o.w <= e.w + 1.05), v = next ? next.level : Math.min(0.92, Math.max(0.24, now + (open === 'crescendo' ? 0.14 : -0.14))); pts.push([e.w, v]); now = v; open = null; }
    else if (e.wedge && !open) { pts.push([e.w, now]); open = e.wedge; }
  });
  let i = 0; return (w) => { while (i > 0 && pts[i][0] > w) i--; while (i < pts.length - 1 && pts[i + 1][0] <= w + 1e-6) i++; const [a, b] = [pts[i], pts[i + 1]]; if (w < pts[0][0] - 1e-6) return pts[0][1]; return !b || b[0] - a[0] < 1e-6 ? a[1] : a[1] + ((b[1] - a[1]) * (w - a[0])) / (b[0] - a[0]); };
}
const MOST = 60000; // more notes than any piano piece
export function parseMusicXml(text) {
  const score = parseXml(text).kids.find((k) => k.name === 'score-partwise');
  if (!score) throw new Error(/<score-timewise/.test(text) ? 'This MusicXML uses the rare "timewise" layout. Export it again as partwise.' : 'This is not a MusicXML score.');
  let parts = all(score, 'part'); if (!parts.length) throw new Error('This score has no notes in it.');
  const staves = (p) => Math.max(1, ...p.kids.flatMap((m) => all(m, 'attributes')).map((a) => +val(a, 'staves') || 1));
  const piano = parts.filter((p) => staves(p) >= 2);
  if (piano.length) parts = [piano[0]]; // songs with a voice line: keep only the piano part
  parts = parts.slice(0, 2);
  const notes = [], order = playOrder(all(parts[0], 'measure'));
  const starts = []; let key, total = 0;
  const loud = [], len = []; // length in quarters of every written measure
  const raw = parts.map((p, pi) => {
    let div = 1, chordAt = 0; const out = [];
    all(p, 'measure').forEach((m, mi) => {
      let t = 0, max = 0; const list = [];
      for (const el of m.kids) {
        if (el.name === 'attributes') { div = +val(el, 'divisions') || div; const k = kid(el, 'key'); if (k) key ??= +val(k, 'fifths') || 0; }
        else if (el.name === 'backup') t -= +val(el, 'duration') / div;
        else if (el.name === 'forward') { t += +val(el, 'duration') / div; max = Math.max(max, t); }
        else if (el.name === 'sound' && el.attr.tempo) list.push({ tempo: +el.attr.tempo, t });
        else if (el.name === 'direction') {
          const s = kid(el, 'sound'); if (s?.attr.tempo) list.push({ tempo: +s.attr.tempo, t });
          for (const d of all(el, 'direction-type').flatMap((x) => x.kids)) {
            if (d.name === 'dynamics') for (const { name } of d.kids) { const base = LEVELS[name] ? name : { fp: 'p', sfp: 'p', sfpp: 'pp' }[name]; if (base) loud.push({ mi, t, level: LEVELS[base] }); if (LEVELS[name]) list.push({ sign: name, t }); if (/^(s?fp+|r?s?fz?f?|sfz?|fz)$/.test(name) && !LEVELS[name]) list.push({ hit: true, t }); }
            if (d.name === 'wedge') loud.push({ mi, t, wedge: d.attr.type });
          }
        } else if (el.name === 'note' && !kid(el, 'grace')) {
          const d = (+val(el, 'duration') || 0) / div, at = kid(el, 'chord') ? chordAt : t, pitch = kid(el, 'pitch');
          if (!kid(el, 'chord')) { chordAt = t; t += d; max = Math.max(max, t); }
          if (pitch && !kid(el, 'cue')) {
            const ties = all(el, 'tie').map((x) => x.attr.type);
            list.push({ midi: STEP[val(pitch, 'step')] + Math.round(+val(pitch, 'alter') || 0) + (+val(pitch, 'octave') + 1) * 12,
              t: at, d, m: marks(el), fp: +val(kid(kid(el, 'notations'), 'technical'), 'fingering') || 0, staff: parts.length > 1 ? pi + 1 : +val(el, 'staff') || 1, stop: ties.includes('stop') });
          }
        }
      }
      len[mi] = Math.max(len[mi] || 0, max); out.push(list);
    });
    return out;
  });
  const page = []; len.reduce((a, l, i) => ((page[i] = a), a + l), 0); const levelAt = loudness(loud, page), signs = [];
  let sec = 0, bpm = 100;
  const single = parts.length === 1 && staves(parts[0]) === 1;
  for (const mi of order) {
    const evs = raw.flatMap((p) => p[mi] || []);
    const marks = evs.filter((e) => e.tempo > 0).sort((a, b) => a.t - b.t);
    const at = (q) => { let s = sec, last = 0, b = bpm; for (const m of marks) { if (m.t >= q) break; s += ((m.t - last) * 60) / b; last = m.t; b = m.tempo; } return s + ((q - last) * 60) / b; };
    for (const e of evs) if (e.sign && signs.at(-1)?.q !== total + e.t) signs.push({ q: total + e.t, s: e.sign });
    const hard = evs.filter((e) => e.hit).map((e) => e.t); if (notes.length > MOST) throw new Error('This score is too long for the app.');
    for (const e of evs) if (e.midi >= 21 && e.midi <= 108) {
      const t = at(e.t), d = at(e.t + e.d) - t, hand = single ? 'R' : e.staff === 1 ? 'R' : 'L';
      const prev = e.stop && notes.findLast((n) => n.midi === e.midi && n.hand === hand && Math.abs(n.t + n.d - t) < 0.03);
      if (prev) { prev.d += d; prev.l += e.d; } else notes.push({ midi: e.midi, t, d, hand, q: total + e.t, l: e.d, ...(levelAt && { v: Math.round(levelAt(page[mi] + e.t) * 100) / 100 }), ...((e.m || hard.length) && ((m) => m && { m })((e.m || '') + (hard.some((h) => Math.abs(h - e.t) < 0.01) && !e.m?.includes('>') ? '>' : ''))), ...(e.fp >= 1 && e.fp <= 5 && { fp: e.fp }) });
    }
    starts.push(total); total += len[mi] || 0; sec = at(len[mi] || 0);
    if (marks.length) bpm = marks.at(-1).tempo;
  }
  if (!notes.length) throw new Error('This score has no notes in it.');
  const work = kid(score, 'work');
  return { title: (work && val(work, 'work-title')) || val(score, 'movement-title') || '', key: key || 0, bars: starts, ...(signs.length && { signs }), notes: notes.sort((a, b) => a.t - b.t || a.midi - b.midi) };
}

// .mxl is a zip: find the score inside and unpack it
export async function readMxl(buffer) {
  const v = new DataView(buffer), files = new Map();
  let e = v.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This .mxl file is damaged.');
  let o = v.getUint32(e + 16, true);
  for (let i = 0; i < v.getUint16(e + 10, true); i++) {
    const n = v.getUint16(o + 28, true), name = new TextDecoder().decode(new Uint8Array(buffer, o + 46, n));
    files.set(name, { method: v.getUint16(o + 10, true), size: v.getUint32(o + 20, true), at: v.getUint32(o + 42, true) });
    o += 46 + n + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
  }
  const read = async (name) => {
    const f = files.get(name);
    if (!f) return '';
    const start = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), data = new Uint8Array(buffer, start, f.size);
    if (!f.method) return new TextDecoder().decode(data);
    const out = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let size = 0; // stop when a small file unpacks into something huge
    for (let r; !(r = await out.read()).done;) { parts.push(r.value); if ((size += r.value.length) > BIG) { out.cancel(); throw new Error('This file is too large.'); } }
    return new Blob(parts).text();
  };
  const main = /full-path\s*=\s*["']([^"']+)/.exec(await read('META-INF/container.xml'))?.[1];
  const name = files.has(main) ? main : [...files.keys()].find((k) => /\.(musicxml|xml)$/i.test(k) && !k.startsWith('META-INF'));
  if (!name) throw new Error('There is no score inside this .mxl file.');
  return read(name);
}
