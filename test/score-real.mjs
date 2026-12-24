// Random scores that look like printed music: two voices, triplets, fingerings, slurs, dynamics, words, chord names,
// staccato, small grace notes, clef changes, repeats, an upbeat. Same answer format as score.mjs.
import { rng } from './score.mjs';
const ST = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], SEMI = [0, 2, 4, 5, 7, 9, 11], SHARPS = [3, 0, 4, 1, 5, 2, 6], FLATS = [6, 2, 5, 1, 4, 0, 3];
const TYPE = { 48: 'whole', 24: 'half', 12: 'quarter', 6: 'eighth', 3: '16th' }; // 12 units in a quarter
export function makeReal(seed, { measures = 16 } = {}) {
  const r = rng(seed + 1000), pick = (a) => a[Math.floor(r() * a.length)], yes = (p) => r() < p; for (let i = 0; i < 5; i++) r();
  const key = Math.floor(r() * 9) - 4, time = pick([[4, 4], [4, 4], [3, 4], [2, 4], [6, 8]]), full = (time[0] * 48) / time[1], six = time[1] === 8, alone = seed % 7 === 6;
  const has = { finger: yes(0.5), slur: yes(0.7), dyn: yes(0.7), words: yes(0.3), chords: yes(0.35), stacc: yes(0.4), grace: yes(0.25), trip: !six && yes(0.4), voices: yes(0.45), clef: !alone && yes(0.25), repeat: yes(0.4), up: yes(0.3), pedal: !alone && yes(0.3), six16: yes(0.6) };
  const alts = Array(7).fill(0); for (let i = 0; i < Math.abs(key); i++) alts[(key > 0 ? SHARPS : FLATS)[i]] = Math.sign(key);
  const truth = [], xml = [], beatLen = six ? 18 : 12, up = has.up ? beatLen / (six ? 3 : 1) : 0; let clock = 0, lh = 'F'; const cur = [33, 21]; let slurOpen = false;
  const cellsFor = (len, s, m) => { const out = []; let left = len;
    if (six) { while (left > 0) { if (left >= 36 && yes(s ? 0.2 : 0.06)) { out.push([[36]]); left -= 36; continue; } const c = pick(s ? [[18], [6, 6, 6], [6, 6, 6], [12, 6]] : [[18], [12, 6], [6, 6, 6], [6, 6, 6], has.six16 ? [6, 3, 3, 6] : [12, 6]]); if (left < 18) { out.push([[left]]); left = 0; } else { out.push([c]); left -= 18; } } return out.map((c) => c[0]); }
    const run = s && yes(0.35); while (left > 0) {
      if (run && left >= 24) { out.push([6, 6, 6, 6]); left -= 24; } else if (left >= 48 && yes(s ? 0.18 : 0.05)) { out.push([48]); left -= 48; } else if (left === 36 && yes(0.15)) { out.push([36]); left -= 36; } else if (left >= 24 && yes(s ? 0.35 : 0.2)) { out.push([24]); left -= 24; } else if (left >= 24 && yes(0.14)) { out.push([18, 6]); left -= 24; } else if (left >= 24 && !s && yes(0.12)) { out.push([6, 12, 6]); left -= 24; }
      else if (has.trip && yes(0.25)) { out.push([4, 4, 4]); left -= 12; } else { out.push(pick([[12], [12], [6, 6], [6, 6], [6, 6], ...(!s && has.six16 ? [[3, 3, 3, 3], [9, 3], [6, 3, 3], [3, 3, 6]] : [])])); left -= 12; } } return out; };
  for (let m = 0; m < measures + (up ? 1 : 0); m++) {
    const pickup = up && !m, len = pickup ? up : full; let body = '', dirs = '';
    if (!m) body += `<attributes><divisions>12</divisions><key><fifths>${key}</fifths></key><time><beats>${time[0]}</beats><beat-type>${time[1]}</beat-type></time>${alone ? '<clef><sign>G</sign><line>2</line></clef>' : '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>'}</attributes><direction placement="above"><direction-type><words font-weight="bold">${pick(['Andante', 'Moderato', 'Allegretto', 'Slowly'])}</words></direction-type><staff>1</staff></direction>`;
    if (has.repeat && m === (up ? 1 : 0) + 4) body = `<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>${body}`;
    if (has.clef && m && m % 5 === 3) { lh = lh === 'F' ? 'G' : 'F'; body += `<attributes><clef number="2"><sign>${lh}</sign><line>${lh === 'F' ? 4 : 2}</line></clef></attributes>`; cur[1] = lh === 'G' ? 29 : 21; }
    if (has.chords) body += `<harmony><root><root-step>${pick(ST)}</root-step></root><kind text="${pick(['', 'm', '7', 'maj7'])}">major</kind></harmony>`;
    if (has.dyn && yes(0.35)) body += `<direction placement="below"><direction-type>${yes(0.7) ? `<dynamics><${pick(['p', 'mf', 'f', 'mp', 'pp'])}/></dynamics>` : `<words font-style="italic">${pick(['cresc.', 'dim.', 'rit.', 'dolce'])}</words>`}</direction-type><staff>1</staff></direction>`;
    for (let s = 0; s < (alone ? 1 : 2); s++) {
      if (s) body += `<backup><duration>${len}</duration></backup>`; if (s && has.pedal && !pickup) body += '<direction placement="below"><direction-type><pedal type="start" line="no" sign="yes"/></direction-type><staff>2</staff></direction>';
      const shown = new Map(), two = has.voices && !s && !pickup && yes(0.5); let at = 0; const G = !s || lh === 'G';
      for (const cell of cellsFor(len, s, m)) {
        const trip = cell[0] === 4;
        for (let i = 0; i < cell.length; i++) {
          const d = cell[i], dot = [9, 18, 36].includes(d), base = trip ? 6 : dot ? (d * 2) / 3 : d, dur = `<duration>${d}</duration>`, head = `<voice>${s ? 5 : 1}</voice><type>${TYPE[base]}</type>${dot ? '<dot/>' : ''}`, tm = trip ? '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>' : '', tup = trip && (!i || i === 2) ? `<tuplet type="${i ? 'stop' : 'start'}" bracket="no"/>` : '', staff = alone ? '' : `<staff>${s + 1}</staff>`;
          if (!trip && yes(0.06) && (cell.length === 1 || (i && i < cell.length - 1) || d >= 12)) { body += `<note><rest/>${dur}${head}${staff}</note>`; at += d; if (slurOpen && !s) slurOpen = 'late'; continue; }
          cur[s] = Math.max(s ? (G ? 27 : 14) : two ? 33 : 27, Math.min(s ? (G ? 34 : 26) : 42, cur[s] + Math.floor(r() * 7) - 3));
          const steps = [cur[s]]; if (d >= 6 && yes(0.25)) { steps.push(cur[s] + pick([2, 2, 3, 4, 5, 7])); if (yes(0.4)) steps.push(steps[1] + pick([2, 3])); } const uniq = [...new Set(steps)].filter((q) => q < 45).sort((a, b) => a - b);
          if (has.grace && !s && !i && d >= 6 && yes(0.12)) body += `<note><grace slash="yes"/><pitch><step>${ST[(cur[s] + 1) % 7]}</step>${alts[(cur[s] + 1) % 7] ? `<alter>${alts[(cur[s] + 1) % 7]}</alter>` : ''}<octave>${Math.floor((cur[s] + 1) / 7)}</octave></pitch><voice>1</voice><type>eighth</type><stem>up</stem>${staff}</note>`;
          uniq.forEach((st, k) => {
            const pc = st % 7, oct = Math.floor(st / 7), was = shown.get(st) ?? alts[pc], alt = yes(0.06) ? pick([-1, 0, 1]) : was, acc = alt !== was ? `<accidental>${{ '-1': 'flat', 0: 'natural', 1: 'sharp' }[alt]}</accidental>` : ''; shown.set(st, alt); let beam = '', nt = k ? '' : tup;
            if (!k && cell.length > 1 && cell.every((q) => q < 12)) { const nb = i === 0 ? 'begin' : i === cell.length - 1 ? 'end' : 'continue'; beam = `<beam number="1">${nb}</beam>`; if (base === 3) { const p = cell[i - 1] === 3, n = cell[i + 1] === 3; beam += `<beam number="2">${p && n ? 'continue' : n ? 'begin' : p ? 'end' : i ? 'backward hook' : 'forward hook'}</beam>`; } }
            if (!k && !s && has.slur) { if (slurOpen && (slurOpen === 'late' || yes(0.3))) { nt += '<slur type="stop" number="1"/>'; slurOpen = false; } else if (!slurOpen && yes(0.2)) { nt += '<slur type="start" number="1"/>'; slurOpen = true; } }
            if (!k && has.stacc && d >= 6 && yes(0.2)) nt += `<articulations><${pick(['staccato', 'staccato', 'accent', 'tenuto'])}/></articulations>`; if (!k && has.finger && yes(0.45)) nt += `<technical><fingering placement="${s ? 'below' : 'above'}">${1 + Math.floor(r() * 5)}</fingering></technical>`;
            const lyric = has.words && !s && !k && yes(0.7) ? `<lyric><syllabic>single</syllabic><text>${pick(['la', 'you', 'and', 'the', 'moon', 'light', 'I', 'snow', 'love'])}</text></lyric>` : '';
            body += `<note>${k ? '<chord/>' : ''}<pitch><step>${ST[pc]}</step>${alt ? `<alter>${alt}</alter>` : ''}<octave>${oct}</octave></pitch>${dur}${head}${acc}${tm}${two ? '<stem>up</stem>' : ''}${staff}${beam}${nt ? `<notations>${nt}</notations>` : ''}${lyric}</note>`;
            truth.push({ midi: SEMI[pc] + alt + (oct + 1) * 12, q: (clock + at) / 12, d: d / 12, staff: s, voice: s ? 5 : 1, trip });
          }); at += d;
        }
      }
      if (two) { // a slower second voice under the melody
        body += `<backup><duration>${len}</duration></backup>`; let t = 0; for (const d of six ? [18, 18] : full === 48 ? pick([[24, 24], [48], [36, 12], [12, 24, 12]]) : full === 36 ? pick([[36], [24, 12]]) : pick([[24], [12, 12]])) { const st = 26 + Math.floor(r() * 4), pc = st % 7, alt = shown.get(st) ?? alts[pc], dot = d === 18 || d === 36; body += `<note><pitch><step>${ST[pc]}</step>${alt ? `<alter>${alt}</alter>` : ''}<octave>${Math.floor(st / 7)}</octave></pitch><duration>${d}</duration><voice>2</voice><type>${TYPE[dot ? (d * 2) / 3 : d]}</type>${dot ? '<dot/>' : ''}<stem>down</stem>${alone ? '' : '<staff>1</staff>'}</note>`; truth.push({ midi: SEMI[pc] + alt + (Math.floor(st / 7) + 1) * 12, q: (clock + t) / 12, d: d / 12, staff: 0, voice: 2 }); t += d; }
      }
    }
    if (has.repeat && m === measures - 1) body += '<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline>';
    clock += len; xml.push(`<measure number="${m + (up ? 0 : 1)}"${pickup ? ' implicit="yes"' : ''}>${body}</measure>`);
  }
  const q = truth.sort((a, b) => a.q - b.q || a.midi - b.midi).filter((n, i, l) => !l.some((o, j) => j < i && o.q === n.q && o.midi === n.midi));
  return { key, beats: full / 12, up: up / 12, has, truth: q, xml: `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name></part-name></score-part></part-list><part id="P1">${xml.join('')}</part></score-partwise>` };
}
