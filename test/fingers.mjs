// Textbook fingerings the suggestion has to agree with.
import { fingerHand, addFingers } from '../js/fingers.js';
import { parsePitch, SONGS } from '../js/songs.js';
import { LESSONS } from '../js/lessons.js';
const ask = (text, left, gap = 0.3) => fingerHand(text.split(' ').map((w, i) => ({ t: i * gap, notes: w.split('+').map(parsePitch) })), left).map((r) => r.join('')).join(' ');
const CASES = [
  ['C scale up, right', 'C4 D4 E4 F4 G4 A4 B4 C5', 0, '1 2 3 1 2 3 4 5'], ['C scale down, right', 'C5 B4 A4 G4 F4 E4 D4 C4', 0, '5 4 3 2 1 3 2 1'],
  ['C scale up, left', 'C3 D3 E3 F3 G3 A3 B3 C4', 1, '5 4 3 2 1 3 2 1'], ['C scale down, left', 'C4 B3 A3 G3 F3 E3 D3 C3', 1, '1 2 3 1 2 3 4 5'],
  ['G scale up, right', 'G4 A4 B4 C5 D5 E5 F#5 G5', 0, '1 2 3 1 2 3 4 5'], ['two octaves', 'C4 D4 E4 F4 G4 A4 B4 C5 D5 E5 F5 G5 A5 B5 C6', 0, '1 2 3 1 2 3 4 1 2 3 1 2 3 4 5'],
  ['five fingers', 'C4 D4 E4 F4 G4 F4 E4 D4 C4', 0, '1 2 3 4 5 4 3 2 1'], ['five fingers, left', 'C3 D3 E3 F3 G3 F3 E3 D3 C3', 1, '5 4 3 2 1 2 3 4 5'],
  ['triad, right', 'C4+E4+G4 C4+E4+G4', 0, '135 135'], ['triad, left', 'C3+E3+G3', 1, '531'], ['octave', 'C4+C5 D4+D5', 0, '15 15'], ['broken chord', 'C4 E4 G4 C5', 0, '1 2 3 5'],
  ['Alberti, left', 'C3 G3 E3 G3 C3 G3 E3 G3', 1, '5 1 3 1 5 1 3 1'],
];
let bad = 0; for (const [n, x, l, want] of CASES) { const got = ask(x, !!l); if (got !== want) bad++; console.log(got === want ? 'ok  ' : 'DIFF', n.padEnd(22), got, got === want ? '' : `(book: ${want})`); }
const t0 = performance.now(); let odd = 0, all = 0;
for (const s of [...SONGS, ...LESSONS]) { addFingers(s); for (const hand of ['R', 'L']) { const ns = s.notes.filter((n) => n.hand === hand); ns.forEach((n, i) => { all++; if (!(n.f >= 1 && n.f <= 5)) { bad++; console.log('no finger', s.title, n); } const p = ns[i - 1]; if (p && n.t - p.t > 0.03 && n.t - p.t < 0.35 && p.f === n.f && p.midi !== n.midi) odd++; }); } }
console.log(`${all} notes, ${odd} quick jumps on one finger, ${(performance.now() - t0).toFixed(0)} ms`); console.log('Für Elise:', SONGS.find((s) => s.title === 'Für Elise').notes.filter((n) => n.hand === 'R').slice(0, 20).map((n) => n.f).join(' ')); console.log(bad, 'differences');
