// Makes random piano scores with a known answer: MusicXML text + the notes it should give.
const ST = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], SEMI = [0, 2, 4, 5, 7, 9, 11];
const SHARPS = [3, 0, 4, 1, 5, 2, 6], FLATS = [6, 2, 5, 1, 4, 0, 3];
export function rng(seed) { let s = seed * 7919 + 1; return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); }
export function makeScore(seed, { measures = 16, level = 2 } = {}) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)];
  for (let i = 0; i < 5; i++) r();
  const key = level ? Math.floor(r() * 9) - 4 : 0, beats = pick(level ? [4, 4, 3, 2] : [4]);
  const keyAlt = Array(7).fill(0); for (let i = 0; i < Math.abs(key); i++) keyAlt[(key > 0 ? SHARPS : FLATS)[i]] = Math.sign(key);
  const D = 4, TYPE = { 16: 'whole', 8: 'half', 4: 'quarter', 2: 'eighth', 1: '16th' }; // units: sixteenths
  const beat = [[4], [4], [2, 2], [2, 2], ...(level > 1 ? [[1, 1, 1, 1], [3, 1], [2, 1, 1]] : [])];
  const truth = [], xml = []; let clock = 0;
  const lane = [{ lo: 28, hi: 41, cur: 34 }, { lo: 15, hi: 27, cur: 21 }]; // diatonic steps from C0
  const flags = level > 1 && r() < 0.25;
  let pending = [new Map(), new Map()];
  for (let m = 0; m < measures; m++) {
    let body = '';
    if (!m) body += `<attributes><divisions>${D}</divisions><key><fifths>${key}</fifths></key><time><beats>${beats}</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>`;
    for (let s = 0; s < 2; s++) {
      if (s) body += `<backup><duration>${beats * 4}</duration></backup>`;
      const shown = new Map(); let left = beats * 4, at = 0; const cells = [];
      while (left > 0) {
        if (left >= 16 && r() < (s ? 0.15 : 0.04)) { cells.push([16]); left -= 16; } else if (left >= 12 && beats === 3 && r() < 0.12) { cells.push([12]); left -= 12; }
        else if (left >= 8 && r() < (s ? 0.35 : 0.2)) { cells.push([8]); left -= 8; } else if (left >= 8 && level && r() < 0.12) { cells.push([6, 2]); left -= 8; }
        else { cells.push(pick(s ? beat.slice(0, 4) : beat)); left -= 4; }
      }
      for (const cell of cells) for (let i = 0; i < cell.length; i++) {
        const d = cell[i], dot = d === 3 || d === 6 || d === 12, base = dot ? (d * 2) / 3 : d, dur = `<duration>${d}</duration>`;
        const type = `<type>${TYPE[base]}</type>${dot ? '<dot/>' : ''}`;
        const L = lane[s];
        if (level && r() < 0.07) { body += `<note><rest/>${dur}<voice>${s + 1}</voice>${type}<staff>${s + 1}</staff></note>`; at += d; pending[s].clear(); continue; }
        L.cur = Math.max(L.lo, Math.min(L.hi, L.cur + Math.floor(r() * 7) - 3));
        const steps = [L.cur], q = r();
        if (d >= 2 && q < 0.3) { steps.push(L.cur + pick([2, 4, 5, 7, 2])); if (q < 0.14) steps.push(steps[1] + pick([2, 3])); if (level > 1 && q < 0.03) steps[1] = L.cur + 1; }
        const uniq = [...new Set(steps)].sort((a, b) => a - b), next = new Map();
        const tieOut = level > 1 && m < measures - 1 && at + d === beats * 4 && r() < 0.12;
        uniq.forEach((st, k) => {
          const pc = st % 7, oct = Math.floor(st / 7), was = shown.get(st) ?? keyAlt[pc];
          let alt = was; const tieIn = pending[s].get(st);
          if (tieIn !== undefined) alt = tieIn; else if (level && r() < 0.07) alt = pick([-1, 0, 1]);
          const acc = alt !== was && tieIn === undefined ? `<accidental>${{ '-1': 'flat', 0: 'natural', 1: 'sharp' }[alt]}</accidental>` : '';
          if (tieIn === undefined) shown.set(st, alt);
          let beam = '';
          if (!k && !flags && cell.length > 1 && d <= 3) {
            const nb = i === 0 ? 'begin' : i === cell.length - 1 ? 'end' : 'continue';
            beam = `<beam number="1">${nb}</beam>`;
            if (base === 1) { const p = cell[i - 1] === 1, n = cell[i + 1] === 1; beam += `<beam number="2">${p && n ? 'continue' : n ? 'begin' : p ? 'end' : i ? 'backward hook' : 'forward hook'}</beam>`; }
          }
          if (tieOut) next.set(st, alt);
          const ties = (tieIn !== undefined ? '<tie type="stop"/>' : '') + (tieOut ? '<tie type="start"/>' : '');
          const tied = (tieIn !== undefined ? '<tied type="stop"/>' : '') + (tieOut ? '<tied type="start"/>' : '');
          body += `<note>${k ? '<chord/>' : ''}<pitch><step>${ST[pc]}</step>${alt ? `<alter>${alt}</alter>` : ''}<octave>${oct}</octave></pitch>${dur}${ties}<voice>${s + 1}</voice>${type}${acc}<staff>${s + 1}</staff>${beam}${tied ? `<notations>${tied}</notations>` : ''}</note>`;
          truth.push({ midi: SEMI[pc] + alt + (oct + 1) * 12, q: (clock + at) / 4, d: d / 4, staff: s, tied: tieIn !== undefined });
        });
        pending[s] = next; at += d;
      }
    }
    clock += beats * 4;
    xml.push(`<measure number="${m + 1}">${body}</measure>`);
  }
  return { key, beats, truth: truth.sort((a, b) => a.q - b.q || a.midi - b.midi),
    xml: `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name></part-name></score-part></part-list><part id="P1">${xml.join('')}</part></score-partwise>` };
}
