// Hears piano notes, several at once, in a sound wave.
// Every key has a spectrum template (the note and its overtones). Each frame of sound is split into a sum
// of those templates (NMF with fixed templates), which gives a strength per key. A key whose strength jumps
// was probably just struck. The jump then has to behave like a string: see stringLike().
// No browser APIs in here, so it can be tested with Node.

export const LOW = 21;   // A0
export const HIGH = 108; // C8
const NOTES = HIGH - LOW + 1;

export const midiToFreq = (m, a4 = 440) => a4 * 2 ** ((m - 69) / 12);

class FFT {
  constructor(n) {
    this.n = n;
    this.cos = new Float32Array(n / 2);
    this.sin = new Float32Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
    this.rev = new Uint32Array(n);
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
      this.rev[i] = r;
    }
    this.re = new Float32Array(n);
    this.im = new Float32Array(n);
  }
  // writes |X[k]| into out
  magnitude(x, win, out) {
    const { n, re, im, rev, cos, sin } = this;
    for (let i = 0; i < n; i++) { re[rev[i]] = x[i] * win[i]; im[i] = 0; }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j, b = a + half;
          const tr = re[b] * cos[k] + im[b] * sin[k];
          const ti = im[b] * cos[k] - re[b] * sin[k];
          re[b] = re[a] - tr; im[b] = im[a] - ti;
          re[a] += tr; im[a] += ti;
        }
      }
    }
    for (let k = 0; k < out.length; k++) out[k] = Math.hypot(re[k], im[k]);
  }
}

// Main lobe of the Hann window, d in bins
function hannLobe(d) {
  d = Math.abs(d);
  if (d >= 2) return 0;
  if (d < 1e-6) return 1;
  if (Math.abs(d - 1) < 1e-6) return 0.5;
  return Math.abs(Math.sin(Math.PI * d) / (Math.PI * d) / (1 - d * d));
}

const LOBE = Float32Array.from({ length: 13 }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 1)) / 14));
export const RISE = { again: 0.6, fresh: 0.4, own: 0.44, weak: 0.56 };
const OVER = [[12, [2, 4, 6, 8]], [19, [3, 6]], [24, [4, 8]], [28, [5]], [31, [6]], [34, [7]], [36, [8]]]; // notes above, and which overtones they share
export const LIMIT = { any: 0.6, want: 0.65, talk: 0.3 };

export class PianoDetector {
  constructor({ sampleRate, size = 8192, a4 = 440, sensitivity = 0.5, pianoOnly = true }) {
    this.sampleRate = sampleRate;
    this.size = size;
    this.expected = null; // Set of notes the song is waiting for, if any
    this.pianoOnly = pianoOnly; // turn down voices, claps and other sounds
    this.sensitivity = sensitivity; // 0 = strict, 1 = very sensitive
    this.fft = new FFT(size);
    this.win = new Float32Array(size);
    let s = 0;
    for (let i = 0; i < size; i++) {
      this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
      s += this.win[i];
    }
    for (let i = 0; i < size; i++) this.win[i] *= 2 / s; // a sine of size 1 peaks at 1
    this.bins = Math.min(size / 2, Math.ceil((5500 * size) / sampleRate));
    this.mag = new Float32Array(this.bins);
    this.v = new Float32Array(this.bins);
    this.rec = new Float32Array(this.bins);
    this.act = new Float32Array(NOTES);
    this.setTuning(a4);
    this.reset();
  }

  setTuning(a4, learned = false) {
    if (!learned) { this.base = a4; this.tuned = []; }
    this.a4 = a4;
    const binHz = this.sampleRate / this.size;
    this.tpl = [];
    for (let n = 0; n < NOTES; n++) {
      const midi = LOW + n, f0 = midiToFreq(midi, a4);
      const B = 0.00012 * 2 ** (Math.abs(midi - 45) / 14); // strings are slightly sharp in their overtones
      const acc = new Map();
      for (let h = 1; h <= 24; h++) {
        const f = h * f0 * Math.sqrt(1 + B * h * h);
        const c = f / binHz;
        if (c > this.bins - 3) break;
        let amp = h ** -0.75 * Math.exp(-(f - f0) / 2600);
        if (f < 110) amp *= (f / 110) ** 1.5; // small microphones lose the deep fundamentals
        for (let k = Math.max(1, Math.ceil(c - 2)); k <= c + 2; k++) {
          const w = amp * hannLobe(k - c);
          if (w > 1e-3) acc.set(k, Math.max(acc.get(k) || 0, w));
        }
      }
      const idx = Uint16Array.from([...acc.keys()].sort((a, b) => a - b));
      const w = Float32Array.from(idx, (k) => Math.sqrt(acc.get(k))); // same square-root scale as the spectrum
      let sum = 0;
      for (const x of w) sum += x;
      for (let i = 0; i < w.length; i++) w[i] /= sum;
      this.tpl.push({ idx, w });
    }
  }

  reset() {
    this.hist = [];        // strengths of the latest frames
    this.held = new Uint8Array(NOTES);
    this.lastOn = new Float64Array(NOTES).fill(-1e9);
    this.peak = new Float32Array(NOTES);
    this.refused = [];     // when something was turned down for not being a piano
    this.act.fill(0);
  }

  // Overtones of a lower note that was just struck are easily taken for a note 1-2 octaves higher.
  ghost(n, cur, t) {
    for (const d of [12, 19, 24, 28]) {
      const m = n - d;
      if (m < 0 || t - this.lastOn[m] >= 250) continue;
      // If the song wants both of these notes be kinder, or octaves would be missed.
      const both = this.expected?.has(LOW + n) && this.expected.has(LOW + m);
      if (cur[n] < cur[m] * (both ? 0.2 : 0.45)) return true;
    }
    return false;
  }

  // Rattling speakers, overloaded microphones, echo and fans make notes seem to appear that nobody played.
  // A struck key starts from (almost) nothing; those creep in while the chord is already sounding. A phantom
  // below the chord also has nothing of its own: all its overtones belong to the higher notes.
  phantom(n, cur, t, max) {
    if (!this.pianoOnly) return false;
    const want = this.expected?.has(LOW + n) ? 0.25 : 0;
    if (this.held[n]) return this.before > RISE.again + want; // the same key again
    const ups = OVER.filter(([d]) => n + d < NOTES && cur[n + d] > max * 0.25), under = [12, 19, 24, 28].some((d) => n >= d && this.held[n - d]);
    if ((ups.length || under) && this.before > RISE.fresh + want) return true;
    if (!ups.length) return false;
    const f0 = midiToFreq(LOW + n, this.a4), hz = this.sampleRate / this.size, own = [], shared = [];
    for (let h = 1; h <= 8; h++) { const c = Math.round((f0 * h) / hz); let v = 0; for (let k = Math.max(1, c - 1); k <= Math.min(this.bins - 1, c + 1); k++) v = Math.max(v, this.mag[k]); (ups.some(([, l]) => l.includes(h)) ? shared : own).push(Math.sqrt(v)); }
    const mean = (l) => l.reduce((a, v) => a + v, 0) / l.length, u = mean(own) / (mean(shared) + 1e-9);
    return u < RISE.own - want || (cur[n] < max * 0.45 && u < RISE.weak - want);
  }

  accept(samples, midi, t) {
    this.sure = true; if (!this.pianoOnly) return true;
    // While somebody talks, sounds get turned down all the time. Be stricter then, except for the notes the song wants.
    this.refused = this.refused.filter((x) => t - x < 1200);
    const talk = Math.min(1, this.refused.length / 12), limit = this.expected?.has(midi) ? LIMIT.want : LIMIT.any - LIMIT.talk * talk;
    const score = this.stringLike(samples, midi), ok = score < limit; if (!ok) this.refused.push(t);
    this.sure = score < 0.25 && this.refused.length < 4; return ok; // `sure` is good enough to call a note wrong
  }

  // A struck string starts suddenly and then holds one steady pitch. A voice slides from pitch to pitch, swells
  // slowly and rarely lands exactly on a key. Follow each overtone over the last 130 ms and score that:
  // near 0 is a string, above 1 is something else.
  stringLike(samples, midi) {
    const sr = this.sampleRate, hop = Math.round(sr * 0.0025), len = 13, count = Math.min(52, Math.floor(samples.length / hop)), f0 = midiToFreq(midi, this.a4);
    const B = 0.00012 * 2 ** (Math.abs(midi - 45) / 14), parts = [], start = samples.length - count * hop, br = new Float64Array(count), bi = new Float64Array(count);
    for (let h = 1; h <= 8; h++) {
      const f = h * f0 * Math.sqrt(1 + B * h * h); if (f > 4500) break;
      const w = (2 * Math.PI * f) / sr, cw = Math.cos(w), sw = Math.sin(w); let c = 1, s = 0, o = start; // shift this overtone down to 0 Hz
      for (let k = 0; k < count; k++) {
        let re = 0, im = 0; for (let i = 0; i < hop; i++, o++) { const x = samples[o]; re += x * c; im -= x * s; const t = c * cw - s * sw; s = s * cw + c * sw; c = t; }
        const g = 1.5 - 0.5 * (c * c + s * s); c *= g; s *= g; br[k] = re; bi[k] = im;
      }
      const m = [], a = [];
      for (let k = 0; k + len <= count; k += 2) { let re = 0, im = 0; for (let i = 0; i < len; i++) { const v = LOBE[i]; re += br[k + i] * v; im += bi[k + i] * v; } m.push(Math.hypot(re, im)); a.push(Math.atan2(im, re)); }
      let top = 0; for (let i = 1; i < m.length; i++) if (m[i] > m[top]) top = i;
      let from = top; while (from > 0 && m[from - 1] > m[top] * 0.5) from--; from = Math.min(from, m.length - 4);
      const N = m.length - from, mid = (N - 1) / 2, ph = [a[from]]; for (let i = 1; i < N; i++) { let d = a[from + i] - a[from + i - 1]; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; ph.push(ph[i - 1] + d); }
      let mean = 0, sxy = 0, sxx = 0; for (let i = 0; i < N; i++) { mean += ph[i] / N; sxy += (i - mid) * ph[i]; sxx += (i - mid) ** 2; } const k = sxy / sxx;
      let co = 0, si = 0, W = 0; for (let i = 0; i < N; i++) { const e = ph[i] - mean - k * (i - mid), v = m[from + i]; co += v * Math.cos(e); si += v * Math.sin(e); W += v; }
      parts.push({ top: m[top], wobble: 1 - Math.hypot(co, si) / (W || 1), off: 1200 * Math.log2(Math.max(0.5, 1 + ((k / (2 * Math.PI)) * 200) / f)), before: m[0] / (m[top] || 1) });
    }
    const top = Math.max(...parts.map((p) => p.top)); let W = 0, wobble = 0, cents = 0, before = 0, off = 0;
    for (const p of parts) { if (p.top < top * 0.08) continue; const w = Math.sqrt(p.top); W += w; wobble += w * p.wobble; cents += w * Math.min(200, Math.abs(p.off)); off += w * p.off; before += w * p.before; }
    if (midi > 47 && midi < 85 && wobble / W < 0.03 && before / W < 0.4 && Math.abs(off / W) < 60) this.learnTuning(off / W, midi);
    const low = midi < 45 ? 0.4 : 1; // deep strings beat against each other and are read less exactly
    this.before = before / W; // how loud it already was 130 ms ago
    return low * (wobble / W / 0.13 + Math.max(0, cents / W - 8) / 45) + Math.max(0, before / W - 0.35) * 0.7;
  }

  // Many pianos sit a little flat or sharp. Steady notes show by how much, and the templates follow.
  learnTuning(cents, midi) {
    if (this.tuned.at(-1)?.midi === midi) this.tuned.pop(); // the same sound seen again a moment later
    this.tuned.push({ cents, midi }); if (this.tuned.length > 9) this.tuned.shift(); if (this.tuned.length < 5) return;
    const s = this.tuned.map((v) => v.cents).sort((a, b) => a - b), mid = s[s.length >> 1], spread = s.map((v) => Math.abs(v - mid)).sort((a, b) => a - b)[s.length >> 1];
    if (Math.abs(mid) < 6 || spread > 7) return;
    const next = this.a4 * 2 ** (mid / 1200); if (Math.abs(1200 * Math.log2(next / this.base)) < 55) this.retune = next;
    this.tuned = [];
  }

  // samples: the newest `size` samples. t: time in ms.
  // Returns { level, onsets:[{midi,strength,sure}], active:[midi], act }
  process(samples, t) {
    if (this.retune) { this.setTuning(this.retune, true); this.retune = 0; this.hist = []; }
    const { bins, mag, v, rec, act, tpl } = this;
    let e = 0;
    const tail = this.size >> 2;
    for (let i = this.size - tail; i < this.size; i++) e += samples[i] * samples[i];
    const level = Math.sqrt(e / tail); let flat = 0; for (let i = this.size - tail; i < this.size; i++) if (Math.abs(samples[i]) > 0.98) flat++; // the microphone is at its limit
    this.tooLoud = flat > 5;

    this.fft.magnitude(samples, this.win, mag);
    for (let k = 0; k < bins; k++) v[k] = Math.sqrt(mag[k]);

    // noise floor per region: subtract the local level
    const block = 48;
    for (let b = 0; b < bins; b += block) {
      const end = Math.min(bins, b + block);
      const part = Array.from(v.subarray(b, end)).sort((p, q) => p - q);
      const floor = part[Math.floor(part.length * 0.4)] * 1.15;
      for (let k = b; k < end; k++) v[k] = Math.max(0, v[k] - floor);
    }

    // NMF with fixed templates, KL distance
    let total = 0;
    for (let k = 0; k < bins; k++) total += v[k];
    act.fill(total / NOTES + 1e-9);
    const sparse = 0.04;
    for (let it = 0; it < 30; it++) {
      rec.fill(1e-6);
      for (let n = 0; n < NOTES; n++) {
        const { idx, w } = tpl[n], a = act[n];
        if (a < 1e-7) continue;
        for (let i = 0; i < idx.length; i++) rec[idx[i]] += w[i] * a;
      }
      for (let n = 0; n < NOTES; n++) {
        if (act[n] < 1e-7) continue;
        const { idx, w } = tpl[n];
        let g = 0;
        for (let i = 0; i < idx.length; i++) g += (w[i] * v[idx[i]]) / rec[idx[i]];
        act[n] *= g / (1 + sparse);
      }
    }

    const cur = Float32Array.from(act);
    this.hist.push({ t, act: cur });
    while (this.hist.length > 2 && t - this.hist[0].t > 160) this.hist.shift();

    let max = 0;
    for (let n = 0; n < NOTES; n++) if (cur[n] > max) max = cur[n];

    const s = this.sensitivity;
    const absMin = 0.55 * 4 ** (0.5 - s);
    const relMin = 0.22 * 2 ** (0.5 - s);
    const onsets = [], active = [];
    for (let n = 0; n < NOTES; n++) {
      const a = cur[n];
      // A fresh note is still filling the analysis window, so a repeat only counts
      // when the strength rises from its settled level.
      const settled = this.lastOn[n] + 180;
      let low = a;
      for (const h of this.hist) if (h.t > settled && h.act[n] < low) low = h.act[n];
      const strong = a > absMin && a > max * relMin;
      const rise = a - low;
      if (strong && rise > absMin * 0.6 && rise > a * 0.3 && t > settled && !this.ghost(n, cur, t) && this.accept(samples, LOW + n, t) && !this.phantom(n, cur, t, max)) {
        this.lastOn[n] = t;
        this.held[n] = 1;
        this.peak[n] = a;
        onsets.push({ midi: LOW + n, strength: a, sure: this.sure });
      }
      if (this.held[n]) {
        if (a > this.peak[n]) this.peak[n] = a;
        if (a < absMin * 0.5 || a < this.peak[n] * 0.18) this.held[n] = 0;
        else active.push(LOW + n);
      }
    }
    return { level, onsets, active, act: cur };
  }
}
