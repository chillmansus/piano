// Random scores that contain every common sign: all 15 key signatures, sharps, flats, naturals, double sharps and
// double flats, whole notes to 32nds, dots, every rest, ties, 8va and 8vb, clef, key and time changes, triplets and
// sextuplets, grace notes. Every note in the answer carries the names of the signs it depends on.
import { rng } from './score.mjs';
const ST = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], SEMI = [0, 2, 4, 5, 7, 9, 11], SHARPS = [3, 0, 4, 1, 5, 2, 6], FLATS = [6, 2, 5, 1, 4, 0, 3];
const TYPE = { 192: 'whole', 96: 'half', 48: 'quarter', 24: 'eighth', 12: '16th', 6: '32nd' }, ACC = { '-2': 'flat-flat', '-1': 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' }; // 48 units in a quarter
export function makeSigns(seed, { measures = 16 } = {}) {
  const r = rng(seed + 31000), pick = (a) => a[Math.floor(r() * a.length)], yes = (p) => r() < p; for (let i = 0; i < 5; i++) r();
  let key = ((seed * 4) % 15) - 7, time = pick([[4, 4], [4, 4], [3, 4], [2, 4], [6, 8], [6, 8], [12, 8], [9, 8], [2, 2]]);
  const altsOf = (k) => { const a = Array(7).fill(0); for (let i = 0; i < Math.abs(k); i++) a[(k > 0 ? SHARPS : FLATS)[i]] = Math.sign(k); return a; };
  const keyAt = yes(0.3) ? 6 + Math.floor(r() * 5) : 0, timeAt = yes(0.2) ? 6 + Math.floor(r() * 5) : 0, clefs = yes(0.35), ottava = yes(0.4), signs = pick([0.1, 0.2, 0.3]), doubles = Math.abs(key) > 2 && yes(0.6), grace = yes(0.3), big = yes(0.5);
  const truth = [], xml = [], starts = [], cur = [35, 21]; let clock = 0, clef = ['G', yes(0.15) ? 'G' : 'F'], hold = [[], []], newKey = 0, newClef = 0; const first = clef[1];
  for (let m = 0; m < measures; m++) {
    let attr = ''; if (m && m === keyAt) { key = pick([-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6].filter((k) => Math.abs(k - key) > 1)); attr += `<key><fifths>${key}</fifths></key>`; newKey = m; }
    if (m && m === timeAt) { time = pick([[4, 4], [3, 4], [2, 4], [6, 8]].filter((t) => t[0] / t[1] !== time[0] / time[1])); attr += `<time><beats>${time[0]}</beats><beat-type>${time[1]}</beat-type></time>`; }
    if (m && clefs && m % 4 === 2) { clef[1] = clef[1] === 'F' ? 'G' : 'F'; cur[1] = clef[1] === 'F' ? 21 : 31; newClef = m; attr += `<clef number="2"><sign>${clef[1]}</sign><line>${clef[1] === 'F' ? 4 : 2}</line></clef>`; }
    const alts = altsOf(key), full = (time[0] * 192) / time[1], six = time[1] === 8, beat = six ? 72 : 48; let body = '';
    if (!m) attr = `<divisions>48</divisions><key><fifths>${key}</fifths></key><time><beats>${time[0]}</beats><beat-type>${time[1]}</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>${first}</sign><line>${first === 'F' ? 4 : 2}</line></clef>`;
    if (attr) body += `<attributes>${attr}</attributes>`; starts.push(clock / 48);
    for (let s = 0; s < 2; s++) {
      if (s) body += `<backup><duration>${full}</duration></backup>`;
      const oct = ottava && yes(0.2) ? (s ? -1 : 1) : 0; if (oct) body += `<direction placement="${s ? 'below' : 'above'}"><direction-type><octave-shift type="${s ? 'up' : 'down'}" size="8" number="1"/></direction-type><staff>${s + 1}</staff></direction>`;
      const shown = new Map(); let left = full, at = 0, rested = ''; const cells = [];
      // a cell is a list of lengths; negative ones are rests
      while (left > 0) {
        const C = []; if (left === full && [192, 96, 144, 72].includes(full) && yes(0.08)) C.push([full]); else if (left === full && yes(0.05)) C.push([-full]);
        else if (six) C.push(...[[24, 24, 24], [24, 24, 24], [48, 24], [72], [12, 12, 12, 12, 12, 12], [24, 24, 12, 12], [36, 12, 24], [-24, 24, 24], [24, -24, 24], [-48, 24], [48, -24], [-72], [24, 12, 12, 24], [12, 12, 24, 24], [-12, 12, 24, 24]]);
        else { C.push([48], [48], [24, 24], [24, 24], [12, 12, 12, 12], [36, 12], [24, 12, 12], [12, 12, 24], [12, 24, 12], [-24, 24], [24, -24], [-48], [12, -12, 12, 12], [-12, 12, 24], [16, 16, 16], [24, 6, 6, 6, 6], [6, 6, 6, 6, 24], [8, 8, 8, 8, 8, 8], [6, 6, 6, 6, 6, 6, 6, 6]); if (left >= 96) C.push([96], [96], [72, 24], [-96], [24, 48, 24], [24, 24, 24, 24]); if (left >= 144) C.push([144]); if (left >= 192) C.push([192]); }
        const c = pick(C), n = c.reduce((a, b) => a + Math.abs(b), 0); if (n > left) continue; cells.push(c); left -= n;
      }
      for (const cell of cells) {
        const tup = cell.every((d) => d === 16) ? [3, 2] : cell.every((d) => d === 8) ? [6, 4] : null, beamed = cell.map((d) => d > 0 && (tup ? 1 : (d === 36 ? 24 : d)) < 48);
        cell.forEach((q, i) => {
          const d = Math.abs(q), dot = [36, 72, 144].includes(d), b = tup ? (d * tup[0]) / tup[1] : dot ? (d * 2) / 3 : d, dur = `<duration>${d}</duration>`, type = `<voice>${s ? 5 : 1}</voice><type>${TYPE[b] || 'whole'}</type>${dot ? '<dot/>' : ''}`, tm = tup ? `<time-modification><actual-notes>${tup[0]}</actual-notes><normal-notes>${tup[1]}</normal-notes></time-modification>` : '';
          if (q < 0) { body += d === full ? `<note><rest measure="yes"/>${dur}<voice>${s ? 5 : 1}</voice><staff>${s + 1}</staff></note>` : `<note><rest/>${dur}${type}<staff>${s + 1}</staff></note>`; rested = d === full ? '' : `after ${dot ? 'dotted ' : ''}${TYPE[b]} rest`; at += d; hold[s] = []; return; }
          const from = !at && hold[s].length ? hold[s] : null; let steps;
          if (from) steps = from.map((h) => h.st); else {
            const lo = s ? (clef[1] === 'F' ? 12 : 26) : 28, hi = s ? (clef[1] === 'F' ? 30 : 41) : 46; cur[s] = Math.max(lo, Math.min(hi, cur[s] + Math.floor(r() * 9) - 4)); steps = [cur[s]];
            if (big && d >= 12 && yes(0.3)) { steps.push(cur[s] + pick([1, 2, 2, 3, 4, 5, 7])); if (yes(0.5)) steps.push(steps[1] + pick([2, 3])); if (yes(0.2)) steps.push(steps.at(-1) + 2); } steps = [...new Set(steps)].filter((x) => x <= hi + 4 && x - steps[0] < 10).sort((a, z) => a - z);
          }
          hold[s] = []; const tie = at + d === full && m < measures - 1 && m + 1 !== keyAt && !(s && m + 1 === newClef) && !(clefs && s && (m + 1) % 4 === 2) && !oct && yes(0.3), nextBeam = (k) => (cell[k] > 0 && beamed[k] ? (cell[k] === 36 ? 24 : tup ? 48 * tup[1] / tup[0] / (tup[0] === 6 ? 4 : 2) * tup[0] / tup[1] : cell[k]) : 0);
          if (grace && !from && d >= 24 && yes(0.08)) body += `<note><grace slash="yes"/><pitch><step>${ST[(steps[0] + 1) % 7]}</step>${alts[(steps[0] + 1) % 7] ? `<alter>${alts[(steps[0] + 1) % 7]}</alter>` : ''}<octave>${Math.floor((steps[0] + 1) / 7)}</octave></pitch><voice>${s ? 5 : 1}</voice><type>eighth</type><staff>${s + 1}</staff></note>`;
          steps.forEach((st, k) => {
            const pc = st % 7, was = shown.get(st) ?? alts[pc]; let alt = was; if (from) alt = from[k].alt; else if (yes(signs)) alt = doubles && yes(0.35) ? alts[pc] * 2 : pick([-1, 0, 1]);
            const mark = alt !== was && !from ? ACC[alt] : '', tags = [`${dot ? 'dotted ' : ''}${tup ? (tup[0] === 3 ? 'triplet' : 'sextuplet') : TYPE[b]}`]; if (!from) shown.set(st, alt);
            if (mark) tags.push(mark); else if (shown.has(st) && alt !== alts[pc] && !from) tags.push('sign from earlier in the bar'); else if (alts[pc]) tags.push(`key of ${Math.abs(key)} ${key > 0 ? 'sharps' : 'flats'}`); else tags.push('plain');
            if (rested && !k) tags.push(rested); if (steps.length > 1) tags.push(steps.some((x, j) => j && x - steps[j - 1] === 1) ? 'chord with a second' : 'chord'); if (oct) tags.push(oct > 0 ? '8va' : '8vb'); if (newClef && s && m >= newClef && m < newClef + 2) tags.push('after a clef change'); if (newKey && m >= newKey) tags.push('after a key change'); if (timeAt && m >= timeAt) tags.push('after a time change');
            const top = (s ? clef[1] : 'G') === 'G' ? 38 : 26; if (st > top + 1 || st < top - 9) tags.push('ledger lines');
            let beam = '', nt = ''; if (!k && cell.length > 1 && beamed[i]) { const lv = b === 6 ? 3 : b === 12 ? 2 : 1; for (let v = 1; v <= lv; v++) { const lim = 24 / 2 ** (v - 1), L = (j) => cell[j] > 0 && beamed[j] && (tup ? b : cell[j] === 36 ? 24 : cell[j]) <= lim, p = L(i - 1), n = L(i + 1); if (v === 1 && !p && !n) break; beam += `<beam number="${v}">${p && n ? 'continue' : n ? 'begin' : p ? 'end' : L(i - 1) || (cell[i - 1] > 0 && beamed[i - 1]) ? 'backward hook' : 'forward hook'}</beam>`; } }
            if (from) nt += '<tied type="stop"/>'; if (tie) nt += '<tied type="start"/>'; if (!k && tup && (!i || i === cell.length - 1)) nt += `<tuplet type="${i ? 'stop' : 'start'}" bracket="no"/>`;
            const so = st + 7 * oct, midi = SEMI[pc] + alt + (Math.floor(so / 7) + 1) * 12; // what sounds
            body += `<note>${k ? '<chord/>' : ''}<pitch><step>${ST[pc]}</step>${alt ? `<alter>${alt}</alter>` : ''}<octave>${Math.floor(so / 7)}</octave></pitch>${dur}${from ? '<tie type="stop"/>' : ''}${tie ? '<tie type="start"/>' : ''}${type}${mark ? `<accidental>${mark}</accidental>` : ''}${tm}<staff>${s + 1}</staff>${beam}${nt ? `<notations>${nt}</notations>` : ''}</note>`;
            const note = { midi, q: (clock + at) / 48, d: d / 48, staff: s, tags }; if (from) { note.tied = true; from[k].note.d += d / 48; if (!from[k].note.tags.includes('tie')) from[k].note.tags.push('tie'); } truth.push(note); if (tie) hold[s].push({ st, alt, note: from ? from[k].note : note });
          });
          rested = ''; at += d;
        });
      }
      if (oct) body += `<direction><direction-type><octave-shift type="stop" size="8" number="1"/></direction-type><staff>${s + 1}</staff></direction>`;
    }
    clock += full; xml.push(`<measure number="${m + 1}">${body}</measure>`);
  }
  const q = truth.sort((a, b) => a.q - b.q || a.midi - b.midi).filter((n, i, l) => !l.some((o, j) => j < i && o.q === n.q && o.midi === n.midi));
  return { key, beats: 4, up: 0, starts, truth: q, xml: `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name></part-name></score-part></part-list><part id="P1">${xml.join('')}</part></score-partwise>` };
}
// Only for learning the time digits: every bar has another time signature.
export function makeTimes(seed) {
  const T = [[2, 4], [3, 4], [4, 4], [6, 8], [9, 8], [12, 8], [5, 4], [7, 8], [2, 2], [3, 2], [5, 8], [3, 8], [6, 4], [1, 4], [8, 8], [4, 2], [7, 4], [12, 16], [9, 16], [6, 16], [10, 8]], xml = T.map(([a, b], i) => { const [n, d] = T[(i + seed) % T.length], full = (n * 192) / d;
    return `<measure number="${i + 1}"><attributes>${i ? '' : '<divisions>48</divisions>'}<time><beats>${n}</beats><beat-type>${d}</beat-type></time>${i ? '' : '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>'}</attributes><note><rest measure="yes"/><duration>${full}</duration><voice>1</voice><staff>1</staff></note><backup><duration>${full}</duration></backup><note><rest measure="yes"/><duration>${full}</duration><voice>5</voice><staff>2</staff></note></measure>`; });
  return { key: 0, beats: 4, up: 0, starts: [0], truth: [], xml: `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name></part-name></score-part></part-list><part id="P1">${xml.join('')}</part></score-partwise>` };
}
