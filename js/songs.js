// Bài mẫu, đều là nhạc cổ hoặc dân gian đã hết bản quyền.
// Mỗi mục "nốt:số phách", hợp âm nối bằng +, R là nghỉ.
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const parsePitch = (s) => {
  const [, n, acc, oct] = /^([A-G])(#|b)?(\d)$/.exec(s);
  return PC[n] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + (Number(oct) + 1) * 12;
};
function line(text, hand, spb) {
  const out = []; let beat = 0;
  for (const tok of text.trim().split(/[\s|]+/).filter(Boolean)) {
    const [p, len] = tok.split(':'), d = Number(len || 1);
    if (p !== 'R') for (const x of p.split('+')) out.push({ midi: parsePitch(x), t: beat * spb, d: d * spb * 0.94, hand });
    beat += d;
  }
  return out;
}
const song = (title, bpm, right, left) => {
  const spb = 60 / bpm;
  return { title, notes: [...line(right, 'R', spb), ...line(left, 'L', spb)].sort((a, b) => a.t - b.t || a.midi - b.midi) };
};

const elise = 'E5 D#5 E5 B4 D5 C5 | A4:2 R C4 E4 A4 | B4:2 R E4 G#4 B4 | C5:2 R E4 E5 D#5 | E5 D#5 E5 B4 D5 C5 | A4:2 R C4 E4 A4 | B4:2 R E4 C5 B4';
const eliseL = 'R:6 | A2 E3 A3 R:3 | E2 E3 G#3 R:3 | A2 E3 A3 R:3 | R:6 | A2 E3 A3 R:3 | E2 E3 G#3 R:3';
const minuet = 'D5 G4:.5 A4:.5 B4:.5 C5:.5 | D5 G4 G4 | E5 C5:.5 D5:.5 E5:.5 F#5:.5 | G5 G4 G4 | C5 D5:.5 C5:.5 B4:.5 A4:.5 | B4 C5:.5 B4:.5 A4:.5 G4:.5';

export const SONGS = [
  song('Twinkle Twinkle Little Star', 92,
    'C4 C4 G4 G4 | A4 A4 G4:2 | F4 F4 E4 E4 | D4 D4 C4:2 | G4 G4 F4 F4 | E4 E4 D4:2 | G4 G4 F4 F4 | E4 E4 D4:2 | C4 C4 G4 G4 | A4 A4 G4:2 | F4 F4 E4 E4 | D4 D4 C4:2',
    'C3:4 | F3:2 C3:2 | F3:2 C3:2 | G2:2 C3:2 | C3:2 F3:2 | C3:2 G2:2 | C3:2 F3:2 | C3:2 G2:2 | C3:4 | F3:2 C3:2 | F3:2 C3:2 | G2:2 C3:2'),
  song('Jingle Bells (điệp khúc)', 132,
    'E4 E4 E4:2 | E4 E4 E4:2 | E4 G4 C4:1.5 D4:.5 | E4:4 | F4 F4 F4:1.5 F4:.5 | F4 E4 E4 E4:.5 E4:.5 | E4 D4 D4 E4 | D4:2 G4:2 | E4 E4 E4:2 | E4 E4 E4:2 | E4 G4 C4:1.5 D4:.5 | E4:4 | F4 F4 F4:1.5 F4:.5 | F4 E4 E4 E4:.5 E4:.5 | G4 G4 F4 D4 | C4:4',
    'C3+G3:4 | C3+G3:4 | C3+G3:4 | C3+G3:4 | F3+A3:4 | C3+G3:4 | D3+F#3:4 | G2+G3:4 | C3+G3:4 | C3+G3:4 | C3+G3:4 | C3+G3:4 | F3+A3:4 | C3+G3:4 | G2+F3:4 | C3+E3:4'),
  song('Beethoven: Ode to Joy', 104,
    'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4:1.5 D4:.5 D4:2 | E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:1.5 C4:.5 C4:2',
    'C3+G3:4 | G2+G3:4 | C3+G3:4 | G2+G3:4 | C3+G3:4 | G2+G3:4 | C3+G3:4 | G2:2 C3:2'),
  song('Petzold: Minuet cung Sol trưởng', 108,
    `${minuet} | F#4 G4:.5 A4:.5 B4:.5 G4:.5 | A4:3 | ${minuet} | A4 B4:.5 A4:.5 G4:.5 F#4:.5 | G4:3`,
    'G3+B3+D4:2 A3 | B3:3 | C4:3 | B3:3 | A3:3 | G3:3 | D4 B3 G3 | D4 D3:.5 C4:.5 B3:.5 A3:.5 | B3:2 A3 | G3 B3 G3 | C4:3 | B3 C4:.5 B3:.5 A3:.5 G3:.5 | A3:2 F#3 | G3:2 B3 | C4 D4 D3 | G3:2 G2'),
  song('Beethoven: Für Elise (đoạn đầu)', 240,
    `R:4 E5 D#5 | ${elise} | A4:2 R:2 E5 D#5 | ${elise} | A4:4`,
    `R:6 | ${eliseL} | A2 E3 A3 R:3 | ${eliseL} | A2 E3 A3:2`),
];
