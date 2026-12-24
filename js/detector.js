// Nhận diện nốt piano (nhiều nốt cùng lúc) từ sóng âm.
// Ý tưởng: mỗi phím có một "khuôn" phổ (nốt gốc + các bồi âm). Mỗi khung âm thanh
// được giải thành tổng của các khuôn đó (NMF, khuôn cố định), ra độ mạnh từng phím.
// Phím nào độ mạnh vọt lên thì coi như vừa được đánh.
// File này không dùng API trình duyệt nên chạy test được bằng Node.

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
  // Ghi |X[k]| vào out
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

// Búp chính của cửa sổ Hann, d = khoảng cách tính bằng bin
function hannLobe(d) {
  d = Math.abs(d);
  if (d >= 2) return 0;
  if (d < 1e-6) return 1;
  if (Math.abs(d - 1) < 1e-6) return 0.5;
  return Math.abs(Math.sin(Math.PI * d) / (Math.PI * d) / (1 - d * d));
}

export class PianoDetector {
  constructor({ sampleRate, size = 8192, a4 = 440, sensitivity = 0.5 }) {
    this.sampleRate = sampleRate;
    this.size = size;
    this.expected = null; // Set các nốt bài đang chờ, nếu có
    this.sensitivity = sensitivity; // 0 = khó tính, 1 = rất nhạy
    this.fft = new FFT(size);
    this.win = new Float32Array(size);
    let s = 0;
    for (let i = 0; i < size; i++) {
      this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
      s += this.win[i];
    }
    for (let i = 0; i < size; i++) this.win[i] *= 2 / s; // sin biên độ 1 -> đỉnh 1
    this.bins = Math.min(size / 2, Math.ceil((5500 * size) / sampleRate));
    this.mag = new Float32Array(this.bins);
    this.v = new Float32Array(this.bins);
    this.rec = new Float32Array(this.bins);
    this.act = new Float32Array(NOTES);
    this.setTuning(a4);
    this.reset();
  }

  setTuning(a4) {
    this.a4 = a4;
    const binHz = this.sampleRate / this.size;
    this.tpl = [];
    for (let n = 0; n < NOTES; n++) {
      const midi = LOW + n, f0 = midiToFreq(midi, a4);
      const B = 0.00012 * 2 ** (Math.abs(midi - 45) / 14); // dây đàn hơi lệch bồi âm
      const acc = new Map();
      for (let h = 1; h <= 24; h++) {
        const f = h * f0 * Math.sqrt(1 + B * h * h);
        const c = f / binHz;
        if (c > this.bins - 3) break;
        let amp = h ** -0.75 * Math.exp(-(f - f0) / 2600);
        if (f < 110) amp *= (f / 110) ** 1.5; // loa/micro nhỏ gần như mất nốt gốc trầm
        for (let k = Math.max(1, Math.ceil(c - 2)); k <= c + 2; k++) {
          const w = amp * hannLobe(k - c);
          if (w > 1e-3) acc.set(k, Math.max(acc.get(k) || 0, w));
        }
      }
      const idx = Uint16Array.from([...acc.keys()].sort((a, b) => a - b));
      const w = Float32Array.from(idx, (k) => Math.sqrt(acc.get(k))); // cùng thang căn bậc 2 với phổ
      let sum = 0;
      for (const x of w) sum += x;
      for (let i = 0; i < w.length; i++) w[i] /= sum;
      this.tpl.push({ idx, w });
    }
  }

  reset() {
    this.hist = [];        // độ mạnh các khung gần đây
    this.held = new Uint8Array(NOTES);
    this.lastOn = new Float64Array(NOTES).fill(-1e9);
    this.peak = new Float32Array(NOTES);
    this.noise = 0;
    this.act.fill(0);
  }

  // Bồi âm của một nốt thấp hơn vừa đánh rất dễ bị tưởng là nốt cao hơn nó 1-2 quãng tám.
  ghost(n, cur, t) {
    for (const d of [12, 19, 24, 28]) {
      const m = n - d;
      if (m < 0 || t - this.lastOn[m] >= 250) continue;
      // Bài đang chờ đúng cả hai nốt này thì dễ tính hơn, nếu không sẽ sót quãng tám.
      const both = this.expected?.has(LOW + n) && this.expected.has(LOW + m);
      if (cur[n] < cur[m] * (both ? 0.2 : 0.45)) return true;
    }
    return false;
  }

  // samples: `size` mẫu mới nhất. t: thời gian (ms).
  // Trả về { level, onsets:[{midi,strength}], active:[midi], act }
  process(samples, t) {
    const { bins, mag, v, rec, act, tpl } = this;
    let e = 0;
    const tail = this.size >> 2;
    for (let i = this.size - tail; i < this.size; i++) e += samples[i] * samples[i];
    const level = Math.sqrt(e / tail);

    this.fft.magnitude(samples, this.win, mag);
    for (let k = 0; k < bins; k++) v[k] = Math.sqrt(mag[k]);

    // sàn nhiễu theo từng vùng tần số: trừ mức trung vị cục bộ
    const block = 48;
    for (let b = 0; b < bins; b += block) {
      const end = Math.min(bins, b + block);
      const part = Array.from(v.subarray(b, end)).sort((p, q) => p - q);
      const floor = part[Math.floor(part.length * 0.4)] * 1.15;
      for (let k = b; k < end; k++) v[k] = Math.max(0, v[k] - floor);
    }

    // NMF với khuôn cố định, khoảng cách KL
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
      // Nốt vừa đánh còn đang "đầy" dần trong cửa sổ phân tích, nên chỉ xét đánh lại
      // khi độ mạnh tăng so với lúc đã ổn định.
      const settled = this.lastOn[n] + 180;
      let low = a;
      for (const h of this.hist) if (h.t > settled && h.act[n] < low) low = h.act[n];
      const strong = a > absMin && a > max * relMin;
      const rise = a - low;
      if (strong && rise > absMin * 0.6 && rise > a * 0.3 && t > settled && !this.ghost(n, cur, t)) {
        this.lastOn[n] = t;
        this.held[n] = 1;
        this.peak[n] = a;
        onsets.push({ midi: LOW + n, strength: a });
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
