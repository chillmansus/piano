// Đọc tiếng piano có sẵn trong Windows (gm.dls) chỉ để kiểm tra, không chép vào app.
import { readFileSync } from 'node:fs';
const b = readFileSync('C:/Windows/System32/drivers/gm.dls');
const id = (o) => b.toString('latin1', o, o + 4);
function* chunks(o, end) {
  while (o + 8 <= end) {
    const size = b.readUInt32LE(o + 4), tag = id(o);
    yield { tag, type: tag === 'LIST' ? id(o + 8) : null, o: o + 8, end: o + 8 + size };
    o += 8 + size + (size & 1);
  }
}
const top = [...chunks(12, b.length)];
const list = (cs, type) => cs.find((c) => c.type === type);
const kids = (c) => [...chunks(c.o + 4, c.end)];
const readWsmp = (c) => {
  const cb = b.readUInt32LE(c.o), loops = b.readUInt32LE(c.o + 16);
  return { unity: b.readUInt16LE(c.o + 4), fine: b.readInt16LE(c.o + 6),
    loop: loops ? { start: b.readUInt32LE(c.o + cb + 8), len: b.readUInt32LE(c.o + cb + 12) } : null };
};
const ptbl = top.find((c) => c.tag === 'ptbl');
const wvpl = list(top, 'wvpl');
const cue = (i) => b.readUInt32LE(ptbl.o + 8 + i * 4);
function wave(i) {
  const o = wvpl.o + 4 + cue(i);
  const cs = [...chunks(o + 12, o + 8 + b.readUInt32LE(o + 4))];
  const fmt = cs.find((c) => c.tag === 'fmt '), data = cs.find((c) => c.tag === 'data'), ws = cs.find((c) => c.tag === 'wsmp');
  const rate = b.readUInt32LE(fmt.o + 4), bits = b.readUInt16LE(fmt.o + 14);
  const n = (data.end - data.o) / (bits / 8), pcm = new Float32Array(n);
  for (let k = 0; k < n; k++) pcm[k] = bits === 16 ? b.readInt16LE(data.o + k * 2) / 32768 : (b[data.o + k] - 128) / 128;
  return { rate, pcm, ws: ws && readWsmp(ws) };
}
export function loadProgram(prog) {
  const ins = kids(list(top, 'lins')).find((c) => {
    const h = kids(c).find((k) => k.tag === 'insh');
    return b.readUInt32LE(h.o + 4) === 0 && b.readUInt32LE(h.o + 8) === prog;
  });
  const regions = kids(list(kids(ins), 'lrgn')).map((r) => {
    const k = kids(r), h = k.find((c) => c.tag === 'rgnh'), l = k.find((c) => c.tag === 'wlnk'), w = k.find((c) => c.tag === 'wsmp');
    const wv = wave(b.readUInt32LE(l.o + 8));
    return { lo: b.readUInt16LE(h.o), hi: b.readUInt16LE(h.o + 2), ...wv, ws: w ? readWsmp(w) : wv.ws };
  });
  return (midi, sr, dur, vel = 1) => {
    const r = regions.find((x) => midi >= x.lo && midi <= x.hi), { pcm, ws } = r;
    const step = (r.rate / sr) * 2 ** ((midi - ws.unity + ws.fine / 100) / 12);
    const out = new Float32Array(Math.floor(sr * (dur + 0.25)));
    const tau = 2.2 * 2 ** (-(midi - 60) / 18);
    let p = 0;
    for (let i = 0; i < out.length; i++, p += step) {
      if (ws.loop) while (p >= ws.loop.start + ws.loop.len) p -= ws.loop.len;
      const k = Math.floor(p);
      if (k + 1 >= pcm.length) break;
      const t = i / sr;
      out[i] = (pcm[k] + (pcm[k + 1] - pcm[k]) * (p - k)) * vel * Math.exp(-t / tau) * (t > dur ? Math.exp(-(t - dur) / 0.05) : 1);
    }
    return out;
  };
}
