// Random scores in the style of modern piano covers: fast broken chords over many octaves, runs that climb from the
// lower staff into the upper one, sextuplets, 32nd notes, 8va lines, ties over bar lines, big chords, four to six sharps or flats.
import { rng } from './score.mjs';
const ST = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], SEMI = [0, 2, 4, 5, 7, 9, 11], SHARPS = [3, 0, 4, 1, 5, 2, 6], FLATS = [6, 2, 5, 1, 4, 0, 3];
const TYPE = { 192: 'whole', 96: 'half', 48: 'quarter', 24: 'eighth', 12: '16th', 6: '32nd' }; // 48 units in a quarter
export function makeHard(seed, { measures = 16 } = {}) {
  const r = rng(seed + 7000), pick = (a) => a[Math.floor(r() * a.length)], yes = (p) => r() < p; for (let i = 0; i < 5; i++) r();
  const key = pick([4, 4, 3, 5, -3, -4, -5, 2, -1, 0]), six = yes(0.15), beats = six ? 4 : pick([4, 4, 4, 3]), beat = six ? 72 : 48, full = beats * beat;
  const has = { ottava: yes(0.45), cross: yes(0.45), sext: !six && yes(0.4), fast: yes(0.35), tie: yes(0.7), roll: yes(0.4), pedal: yes(0.5), chords: yes(0.4), finger: yes(0.2), trip: !six && yes(0.3), acc: yes(0.5), voices: yes(0.35) };
  const alts = Array(7).fill(0); for (let i = 0; i < Math.abs(key); i++) alts[(key > 0 ? SHARPS : FLATS)[i]] = Math.sign(key);
  const home = key > 0 ? [0, 4, 1, 5, 2, 6, 3][key] : [0, 3, 6, 2, 5, 1, 4][-key], truth = [], xml = []; let clock = 0, tieIn = [];
  for (let m = 0; m < measures; m++) {
    const root = (home + pick([0, 3, 4, 5, 5, 3, 2])) % 7, tones = (lo, hi) => { const o = []; for (let s = lo; s <= hi; s++) if ([0, 2, 4].includes((s - root + 70) % 7)) o.push(s); return o; };
    let body = ''; const shown = [new Map(), new Map()], oct = has.ottava && yes(0.35);
    if (!m) body += `<attributes><divisions>48</divisions><key><fifths>${key}</fifths></key><time><beats>${six ? 12 : beats}</beats><beat-type>${six ? 8 : 4}</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>94</per-minute></metronome></direction-type><staff>1</staff></direction>`;
    if (has.chords) body += `<harmony><root><root-step>${ST[root]}</root-step>${alts[root] ? `<root-alter>${alts[root]}</root-alter>` : ''}</root><kind text="${pick(['', 'm', 'maj7', 'm7'])}">major</kind></harmony>`;
    // cells: [length, steps, staff, beam group, tuplet]
    const arp = (n, d, lo, hi, tup, s) => { const t = tones(lo, hi), span = Math.max(1, t.length - 1), up = yes(0.5), st = Math.floor(r() * 2); return Array.from({ length: n }, (_, i) => { const k = (st + i) % (2 * span), j = k <= span ? k : 2 * span - k; return { d, steps: [t[up ? j : span - j]], staff: s, tup, size: tup ? n : 0 }; }); };
    const chord = (d, lo, hi, n, s) => { const t = tones(lo, hi), i = Math.floor(r() * Math.max(1, t.length - n)); return { d, steps: t.slice(i, i + n), staff: s, big: true }; };
    const fill = (s) => { const out = []; let left = full; const top = oct && !s ? 4 : 0;
      if (six) { while (left) { const k = pick(s ? [0, 1, 1] : [0, 1, 1, 2]); out.push(k === 0 ? [chord(72, s ? 16 : 32, s ? 26 : 44, s ? 2 : 3, s)] : k === 1 ? arp(3, 24, s ? 15 : 30, s ? 27 : 43, 0, s) : arp(6, 12, 31, 45, 0, s)); left -= 72; } return out; }
      const kind = s ? pick(['oct', 'eighth', 'eighth', 'six', has.sext ? 'sext' : 'eighth', has.cross ? 'cross' : 'oct', has.cross ? 'cross' : 'six']) : pick(['chords', 'chords', 'six', 'six', 'melody', has.sext ? 'sext' : 'six', has.fast ? 'fast' : 'melody', has.trip ? 'trip' : 'melody']);
      if (kind === 'oct') { while (left) { const d = left >= 96 && yes(0.6) ? (left === 192 && yes(0.5) ? 192 : 96) : 48, b = 7 * pick([1, 2, 2]) + root; const lo = b < 9 ? b + 7 : b; out.push([{ d, steps: [lo, lo + 7], staff: 1 }]); left -= d; } return out; }
      while (left) {
        if (kind === 'chords' || (kind === 'melody' && yes(0.4))) {
          const c = pick(left >= 96 ? [[36, 12, 48], [24, 48, 24], [72, 24], [96], [48, 48], [24, 24, 24, 24]] : [[48], [24, 24], [36, 12]]); for (const d of c) out.push([chord(d, 31 + top, 43 + top, kind === 'melody' ? 1 : pick([2, 3, 3, 4]), s)]); left -= c.reduce((a, b) => a + b, 0);
          const l = out.slice(-c.length).flat(); if (l.length > 1 && l.every((x) => x.d < 48)) { out.splice(-c.length); for (let i = 0; i < l.length; i += 2) out.push(l.slice(i, i + 2)); } continue; }
        if (kind === 'melody') { out.push(arp(2, 24, 32 + top, 42 + top, 0, s)); left -= 48; continue; }
        if (kind === 'eighth') { const n = left >= 96 ? 4 : 2; out.push(arp(n, 24, 14, 29, 0, s)); left -= n * 24; continue; }
        if (kind === 'six') out.push(arp(4, 12, s ? 15 : 31 + top, s ? 30 : 46 + top, 0, s));
        if (kind === 'sext') out.push(arp(6, 8, s ? 15 : 31 + top, s ? 30 : 46 + top, [6, 4], s));
        if (kind === 'trip') out.push(arp(3, 16, 31 + top, 44 + top, [3, 2], s));
        if (kind === 'fast') out.push(yes(0.5) ? arp(8, 6, 32 + top, 46 + top, 0, s) : [...arp(1, 24, 34 + top, 40 + top, 0, s), ...arp(4, 6, 34 + top, 44 + top, 0, s)]);
        if (kind === 'cross') { const t = tones(15, 40), g = [0, 1, 2, 3, 4, 5, 6, 7].slice(0, 4).map((i) => t[Math.min(t.length - 1, i * 2 + (out.length % 2))]); out.push(g.map((q) => ({ d: 12, steps: [q], staff: q >= 28 ? 0 : 1, cross: true }))); }
        left -= 48;
      }
      return out; };
    for (let s = 0; s < 2; s++) {
      if (s) body += `<backup><duration>${full}</duration></backup>`;
      if (s && has.pedal) body += '<direction placement="below"><direction-type><pedal type="start" line="yes"/></direction-type><staff>2</staff></direction>';
      if (!s && oct) body += '<direction placement="above"><direction-type><octave-shift type="down" size="8" number="1"/></direction-type><staff>1</staff></direction>';
      let groups = fill(s); if (!s && oct) groups = groups.map((g) => g.map((x) => ({ ...x, steps: x.steps.map((q) => q + 3) })));
      let at = 0; const ties = s ? null : tieIn; if (!s) tieIn = [];
      groups.forEach((g, gi) => g.forEach((x, i) => {
        const dot = [36, 72, 144].includes(x.d), b0 = x.tup ? (x.d * x.tup[0]) / x.tup[1] : dot ? (x.d * 2) / 3 : x.d, dur = `<duration>${x.d}</duration>`, tm = x.tup ? `<time-modification><actual-notes>${x.tup[0]}</actual-notes><normal-notes>${x.tup[1]}</normal-notes></time-modification>` : '';
        let steps = [...new Set(x.steps)].filter((q) => q >= 7 && q <= 55).sort((a, b) => a - b); const last = !s && gi === groups.length - 1 && i === g.length - 1;
        const from = !s && !at && ties.length && x.d >= 24 ? ties : null; if (from) steps = from.map((t) => t.st); if (!steps.length) steps = [35];
        const hold = last && has.tie && x.d >= 24 && m < measures - 1 && yes(0.6);
        steps.forEach((st, k) => {
          const pc = st % 7, was = shown[x.staff].get(st) ?? alts[pc]; let alt = from ? from[k].alt : has.acc && yes(0.04) ? pick([-1, 0, 1]) : was; if (Math.abs(alt) > 1) alt = was; const acc = alt !== was && !from ? `<accidental>${{ '-1': 'flat', 0: 'natural', 1: 'sharp' }[alt]}</accidental>` : ''; if (!from) shown[x.staff].set(st, alt);
          let beam = '', nt = ''; const n = g.length, lv = b0 < 24 ? (b0 < 12 ? 3 : 2) : 1;
          if (!k && n > 1 && b0 < 48) for (let q = 1; q <= lv; q++) { const deep = (y) => y && (y.tup ? (y.d * y.tup[0]) / y.tup[1] : [36, 72].includes(y.d) ? (y.d * 2) / 3 : y.d) <= 24 / 2 ** (q - 1), p = deep(g[i - 1]), z = deep(g[i + 1]); beam += `<beam number="${q}">${p && z ? 'continue' : z ? 'begin' : p ? 'end' : i ? 'backward hook' : 'forward hook'}</beam>`; }
          if (from) nt += '<tied type="stop"/>'; if (hold) nt += '<tied type="start"/>'; if (!k && x.tup && (!i || i === n - 1)) nt += `<tuplet type="${i ? 'stop' : 'start'}" bracket="no"/>`; if (has.roll && x.big && steps.length > 2 && !from && x.d >= 48 && (m + gi) % 3 === 0) nt += '<arpeggiate/>'; if (!k && has.finger && yes(0.3)) nt += `<technical><fingering>${1 + Math.floor(r() * 5)}</fingering></technical>`;
          body += `<note>${k ? '<chord/>' : ''}<pitch><step>${ST[pc]}</step>${alt ? `<alter>${alt}</alter>` : ''}<octave>${Math.floor(st / 7)}</octave></pitch>${dur}${from ? '<tie type="stop"/>' : ''}${hold ? '<tie type="start"/>' : ''}<voice>${s ? 5 : 1}</voice><type>${TYPE[b0]}</type>${dot ? '<dot/>' : ''}${acc}${tm}<staff>${x.staff + 1}</staff>${beam}${nt ? `<notations>${nt}</notations>` : ''}</note>`;
          truth.push({ midi: SEMI[pc] + alt + (Math.floor(st / 7) + 1) * 12, q: (clock + at) / 48, d: x.d / 48, staff: x.staff, voice: s ? 5 : 1, tied: !!from || undefined }); if (hold) tieIn.push({ st, alt });
        });
        at += x.d;
      }));
      if (!s && oct) body += '<direction><direction-type><octave-shift type="stop" size="8" number="1"/></direction-type><staff>1</staff></direction>';
      if (s && has.pedal) body += '<direction placement="below"><direction-type><pedal type="stop" line="yes"/></direction-type><staff>2</staff></direction>';
    }
    if (tieIn.length && tieIn.some((t) => t.st > 55)) tieIn = [];
    clock += full; xml.push(`<measure number="${m + 1}">${body}</measure>`);
  }
  const q = truth.sort((a, b) => a.q - b.q || a.midi - b.midi).filter((n, i, l) => !l.some((o, j) => j < i && o.q === n.q && o.midi === n.midi));
  return { key, beats: full / 48, up: 0, has, truth: q, xml: `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name></part-name></score-part></part-list><part id="P1">${xml.join('')}</part></score-partwise>` };
}
