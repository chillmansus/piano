// Reads a .mid file into { notes: [{ midi, t, d, hand, q, l }], bars, key }. t and d are seconds, q and l quarter notes.
import { fromVelocity } from './touch.js';
export function parseMidi(buffer) {
  const v = new DataView(buffer);
  const tag = (o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (v.byteLength < 14 || tag(0) !== 'MThd') throw new Error('This is not a MIDI file.');
  const div = v.getUint16(12);
  if (div & 0x8000) throw new Error('This MIDI file uses SMPTE timing, which the app cannot read.');
  let o = 8 + v.getUint32(4);
  const tempos = [{ tick: 0, us: 500000 }], tracks = [], meters = []; let key;
  while (o + 8 <= v.byteLength) {
    const isTrack = tag(o) === 'MTrk', end = Math.min(v.byteLength, o + 8 + v.getUint32(o + 4));
    o += 8;
    if (!isTrack) { o = end; continue; }
    const vlq = () => { let n = 0, b; do { b = v.getUint8(o++); n = n * 128 + (b & 127); } while (b & 128); return n; };
    let tick = 0, status = 0;
    const open = new Map(), notes = [];
    const close = (key) => {
      const q = open.get(key);
      if (q?.length) { const s = q.shift(); notes.push({ midi: key & 127, on: s.tick, v: s.vel, off: tick }); }
    };
    while (o < end) {
      tick += vlq();
      let b = v.getUint8(o);
      if (b & 128) { o++; if (b < 0xf0) status = b; } else b = status;
      if (b === 0xff) {
        const type = v.getUint8(o++), len = vlq();
        if (type === 0x51) tempos.push({ tick, us: (v.getUint8(o) << 16) | (v.getUint8(o + 1) << 8) | v.getUint8(o + 2) });
        if (type === 0x58) meters.push({ tick, bar: (v.getUint8(o) * 4) / 2 ** v.getUint8(o + 1) });
        if (type === 0x59) key ??= v.getInt8(o);
        o += len;
      } else if (b >= 0xf0) { const len = vlq(); o += len; }
      else {
        const kind = b >> 4, ch = b & 15, d1 = v.getUint8(o++);
        const d2 = kind === 12 || kind === 13 ? 0 : v.getUint8(o++);
        if (ch === 9) continue; // drums
        const key = (ch << 7) | d1;
        if (kind === 9 && d2 > 0) { if (!open.has(key)) open.set(key, []); open.get(key).push({ tick, vel: d2 }); }
        else if (kind === 8 || kind === 9) close(key);
      }
    }
    for (const key of open.keys()) while (open.get(key).length) close(key);
    if (notes.length) tracks.push(notes);
    o = end;
  }
  if (!tracks.length) throw new Error('This MIDI file has no notes in it.');

  tempos.sort((a, b) => a.tick - b.tick);
  let sec = 0;
  tempos.forEach((m, i) => {
    if (i) sec += ((m.tick - tempos[i - 1].tick) * tempos[i - 1].us) / 1e6 / div;
    m.sec = sec;
  });
  const toSec = (tick) => {
    let m = tempos[0];
    for (const x of tempos) { if (x.tick > tick) break; m = x; }
    return m.sec + ((tick - m.tick) * m.us) / 1e6 / div;
  };
  const mean = (a) => a.reduce((s, n) => s + n.midi, 0) / a.length;
  // Two tracks: the higher one is the right hand. Otherwise split at middle C.
  const two = tracks.length === 2, rightTrack = two && mean(tracks[0]) >= mean(tracks[1]) ? 0 : 1;
  const notes = tracks.flatMap((tr, i) => tr.map((n) => ({
    midi: n.midi, t: toSec(n.on), d: Math.max(0.05, toSec(n.off) - toSec(n.on)), q: n.on / div, l: Math.max(0.1, (n.off - n.on) / div), v: n.v,
    hand: (two ? i === rightTrack : n.midi >= 60) ? 'R' : 'L',
  }))).filter((n) => n.midi >= 21 && n.midi <= 108);
  if (!notes.length) throw new Error('This MIDI file has no notes a piano can play.');
  const start = Math.min(...notes.map((n) => n.t)), end = Math.max(...notes.map((n) => n.q + n.l)), first = Math.min(...notes.map((n) => n.q));
  for (const n of notes) n.t -= start;
  // bar lines from the time signatures, starting at the bar the first note is in
  const bars = []; meters.sort((a, b) => a.tick - b.tick);
  for (let q = 0, i = -1; q < end && bars.length < 5000;) { while (meters[i + 1] && meters[i + 1].tick / div <= q + 0.01) i++; bars.push(q); q += meters[i]?.bar || 4; }
  while (bars.length > 1 && bars[1] <= first + 0.01) bars.shift();
  return { notes: fromVelocity(notes).sort((a, b) => a.t - b.t || a.midi - b.midi), bars, key };
}
