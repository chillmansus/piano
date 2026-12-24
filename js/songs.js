// Built-in songs, all old or folk music that is free of copyright.
// Each word is "note:beats", + joins a chord, R is a rest. ( starts a slur and ) ends it, ! is staccato,
// * is played but not waited for (the middle of a glissando), ^3 asks for finger 3.
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const parsePitch = (s) => {
  const [, n, acc, oct] = /^([A-G])(#|b)?(\d)$/.exec(s);
  return PC[n] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + (Number(oct) + 1) * 12;
};
function line(text, hand, spb, unit) {
  const out = []; let beat = 0;
  for (const tok of text.trim().split(/[\s|]+/).filter(Boolean)) {
    const m = (tok.includes('(') ? 's' : '') + (tok.includes(')') ? 'e' : '') + (tok.includes('!') ? '.' : ''), free = tok.includes('*');
    const fp = +(/\^([1-5])/.exec(tok)?.[1] || 0), [p, len = '1'] = tok.replace(/[()!*]|\^\d/g, '').split(':'), [up, under = 1] = len.split('/').map(Number), d = up / under;
    if (p !== 'R') for (const x of p.split('+')) out.push({ midi: parsePitch(x), t: beat * spb, d: d * spb * (m.includes('.') ? 0.4 : 0.94), hand, q: beat * unit, l: d * unit, ...(m && { m }), ...(free && { free }), ...(fp && { fp }) });
    beat += d;
  }
  return out;
}
// unit: quarter notes per beat as written here. bar: quarter notes in a bar. beat: which notes share a beam.
export const song = (title, bpm, right, left, { unit = 1, bar = 4, beat = 1, key = 0, by = '', level = 1 } = {}) => {
  const spb = 60 / bpm;
  return { id: title, title, by, level, bar, beat, key, spq: spb / unit, notes: [...line(right, 'R', spb, unit), ...line(left, 'L', spb, unit)].sort((a, b) => a.t - b.t || a.midi - b.midi) };
};

const elise = 'E5^5 D#5^4 E5^5 B4^2 D5^4 C5^3 | A4^1:2 R C4 E4 A4 | B4:2 R E4 G#4 B4 | C5:2 R E4 E5^5 D#5^4 | E5^5 D#5^4 E5^5 B4^2 D5^4 C5^3 | A4^1:2 R C4 E4 A4 | B4:2 R E4 C5 B4';
const eliseL = 'R:6 | A2 E3 A3 R:3 | E2 E3 G#3 R:3 | A2 E3 A3 R:3 | R:6 | A2 E3 A3 R:3 | E2 E3 G#3 R:3';
const minuet = 'D5 G4:.5 A4:.5 B4:.5 C5:.5 | D5 G4 G4 | E5 C5:.5 D5:.5 E5:.5 F#5:.5 | G5 G4 G4 | C5 D5:.5 C5:.5 B4:.5 A4:.5 | B4 C5:.5 B4:.5 A4:.5 G4:.5';

const sleeves = 'G5:3 | G5:1.5 F#5:.5 E5 | D5:2 B4 | G4:1.5 A4:.5 B4';

export const SONGS = [
  song('Twinkle Twinkle Little Star', 92,
    'C4 C4 G4 G4 | A4 A4 G4:2 | F4 F4 E4 E4 | D4 D4 C4:2 | G4 G4 F4 F4 | E4 E4 D4:2 | G4 G4 F4 F4 | E4 E4 D4:2 | C4 C4 G4 G4 | A4 A4 G4:2 | F4 F4 E4 E4 | D4 D4 C4:2',
    'C3:4 | F3:2 C3:2 | F3:2 C3:2 | G2:2 C3:2 | C3:2 F3:2 | C3:2 G2:2 | C3:2 F3:2 | C3:2 G2:2 | C3:4 | F3:2 C3:2 | F3:2 C3:2 | G2:2 C3:2', { by: 'Traditional' }),
  song('Jingle Bells', 132,
    'E4 E4 E4:2 | E4 E4 E4:2 | E4 G4 C4:1.5 D4:.5 | E4:4 | F4 F4 F4:1.5 F4:.5 | F4 E4 E4 E4:.5 E4:.5 | E4 D4 D4 E4 | D4:2 G4:2 | E4 E4 E4:2 | E4 E4 E4:2 | E4 G4 C4:1.5 D4:.5 | E4:4 | F4 F4 F4:1.5 F4:.5 | F4 E4 E4 E4:.5 E4:.5 | G4 G4 F4 D4 | C4:4',
    'C3+G3:4 | C3+G3:4 | C3+G3:4 | C3+G3:4 | F3+A3:4 | C3+G3:4 | D3+F#3:4 | G2+G3:4 | C3+G3:4 | C3+G3:4 | C3+G3:4 | C3+G3:4 | F3+A3:4 | C3+G3:4 | G2+F3:4 | C3+E3:4', { by: 'James Lord Pierpont' }),
  song('Ode to Joy', 104,
    'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4:1.5 D4:.5 D4:2 | E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:1.5 C4:.5 C4:2',
    'C3+G3:4 | G2+G3:4 | C3+G3:4 | G2+G3:4 | C3+G3:4 | G2+G3:4 | C3+G3:4 | G2:2 C3:2', { by: 'Beethoven' }),
  song('Minuet in G', 108,
    `${minuet} | F#4 G4:.5 A4:.5 B4:.5 G4:.5 | A4:3 | ${minuet} | A4 B4:.5 A4:.5 G4:.5 F#4:.5 | G4:3`,
    'G3+B3+D4:2 A3 | B3:3 | C4:3 | B3:3 | A3:3 | G3:3 | D4 B3 G3 | D4 D3:.5 C4:.5 B3:.5 A3:.5 | B3:2 A3 | G3 B3 G3 | C4:3 | B3 C4:.5 B3:.5 A3:.5 G3:.5 | A3:2 F#3 | G3:2 B3 | C4 D4 D3 | G3:2 G2', { by: 'Christian Petzold', bar: 3, key: 1, level: 2 }),
  song('Für Elise', 240,
    `R:4 E5^5 D#5^4 | ${elise} | A4:2 R:2 E5^5 D#5^4 | ${elise} | A4:4`,
    `R:6 | ${eliseL} | A2 E3 A3 R:3 | ${eliseL} | A2 E3 A3:2`, { by: 'Beethoven', unit: 0.25, bar: 1.5, beat: 1.5, level: 3 }),
  song('Silent Night', 96,
    'G4:1.5 A4:.5 G4 | E4:3 | G4:1.5 A4:.5 G4 | E4:3 | D5:2 D5 | B4:3 | C5:2 C5 | G4:3 | A4:2 A4 | C5:1.5 B4:.5 A4 | G4:1.5 A4:.5 G4 | E4:3 | A4:2 A4 | C5:1.5 B4:.5 A4 | G4:1.5 A4:.5 G4 | E4:3 | D5:2 D5 | F5:1.5 D5:.5 B4 | C5:3 | E5:3 | C5 G4 E4 | G4:1.5 F4:.5 D4 | C4:3 | C4:3',
    'C3+G3:3 | C3+G3:3 | C3+G3:3 | C3+G3:3 | G2+F3:3 | G2+F3:3 | C3+E3:3 | C3+E3:3 | F2+C3:3 | F2+C3:3 | C3+G3:3 | C3+G3:3 | F2+C3:3 | F2+C3:3 | C3+G3:3 | C3+G3:3 | G2+F3:3 | G2+F3:3 | C3+G3:3 | C3+G3:3 | C3+G3:3 | G2+F3:3 | C3+E3:3 | C3:3', { by: 'Franz Gruber', bar: 3, level: 2 }),
  song('We Wish You a Merry Christmas', 150,
    'R:2 D4 | G4 G4:.5 A4:.5 G4:.5 F#4:.5 | E4 E4 E4 | A4 A4:.5 B4:.5 A4:.5 G4:.5 | F#4 D4 D4 | B4 B4:.5 C5:.5 B4:.5 A4:.5 | G4 E4 D4:.5 D4:.5 | E4 A4 F#4 | G4:3',
    'R:3 | G3:3 | C3:3 | A2:3 | D3:3 | B2:3 | E3:3 | C3 D3:2 | G2:3', { by: 'Traditional', bar: 3, key: 1, level: 2 }),
  song('Hot Cross Buns', 88,
    'E4 D4 C4:2 | E4 D4 C4:2 | C4:.5 C4:.5 C4:.5 C4:.5 D4:.5 D4:.5 D4:.5 D4:.5 | E4 D4 C4:2',
    'C3:4 | C3:4 | C3:2 G2:2 | G2:2 C3:2', { by: 'Traditional' }),
  song('Mary Had a Little Lamb', 100,
    'E4 D4 C4 D4 | E4 E4 E4:2 | D4 D4 D4:2 | E4 G4 G4:2 | E4 D4 C4 D4 | E4 E4 E4 E4 | D4 D4 E4 D4 | C4:4',
    'C3:4 | C3:4 | G2:4 | C3:4 | C3:4 | C3:4 | G2:4 | C3:4', { by: 'Traditional' }),
  song('Au Clair de la Lune', 96,
    'C4 C4 C4 D4 | E4:2 D4:2 | C4 E4 D4 D4 | C4:4 | D4 D4 D4 D4 | A3:2 A3:2 | D4 C4 B3 A3 | G3:4 | C4 C4 C4 D4 | E4:2 D4:2 | C4 E4 D4 D4 | C4:4',
    'C3:4 | C3:2 G2:2 | C3:2 G2:2 | C3:4 | G2:4 | D3:4 | D3:4 | G2:4 | C3:4 | C3:2 G2:2 | C3:2 G2:2 | C3:4', { by: 'French folk song' }),
  song('Lightly Row', 104,
    'G4 E4 E4:2 | F4 D4 D4:2 | C4 D4 E4 F4 | G4 G4 G4:2 | G4 E4 E4:2 | F4 D4 D4:2 | C4 E4 G4 G4 | C4:4 | D4 D4 D4 D4 | D4 E4 F4:2 | E4 E4 E4 E4 | E4 F4 G4:2 | G4 E4 E4:2 | F4 D4 D4:2 | C4 E4 G4 G4 | C4:4',
    'C3:4 | G2:4 | C3:4 | C3:4 | C3:4 | G2:4 | C3:2 G2:2 | C3:4 | G2:4 | G2:4 | C3:4 | C3:4 | C3:4 | G2:4 | C3:2 G2:2 | C3:4', { by: 'German folk song' }),
  song('Frère Jacques', 104,
    'C4 D4 E4 C4 | C4 D4 E4 C4 | E4 F4 G4:2 | E4 F4 G4:2 | G4:.5 A4:.5 G4:.5 F4:.5 E4 C4 | G4:.5 A4:.5 G4:.5 F4:.5 E4 C4 | C4 G3 C4:2 | C4 G3 C4:2',
    'C3:4 | C3:4 | C3:4 | C3:4 | C3:4 | C3:4 | C3 G2 C3:2 | C3 G2 C3:2', { by: 'French folk song' }),
  song('Happy Birthday', 100,
    'R:2 G4:.75 G4:.25 | A4 G4 C5 | B4:2 G4:.75 G4:.25 | A4 G4 D5 | C5:2 G4:.75 G4:.25 | G5 E5 C5 | B4 A4 F5:.75 F5:.25 | E5 C5 D5 | C5:3',
    'R:3 | C3+E3:3 | G2+F3:3 | G2+F3:3 | C3+E3:3 | C3+E3:3 | F2+C3:3 | C3:2 G2 | C3+E3:3', { by: 'Patty and Mildred Hill', bar: 3 }),
  song('Amazing Grace', 84,
    'R:2 G3 | C4:2 E4:.5 C4:.5 | E4:2 D4 | C4:2 A3 | G3:2 G3 | C4:2 E4:.5 C4:.5 | E4:2 D4 | G4:3 | R:2 E4 | G4:2 E4:.5 C4:.5 | E4:2 D4 | C4:2 A3 | G3:2 G3 | C4:2 E4:.5 C4:.5 | E4:2 D4 | C4:3',
    'R:3 | C2+G2:3 | C2+G2:3 | F2+C3:3 | C2+G2:3 | C2+G2:3 | C2+G2:3 | G2+D3:3 | G2+D3:3 | C2+G2:3 | C2+G2:3 | F2+C3:3 | C2+G2:3 | C2+G2:3 | G2+D3:3 | C2+G2:3', { by: 'Tune: New Britain', bar: 3, level: 2 }),
  song('Canon in D', 72,
    'F#5:2 E5:2 | D5:2 C#5:2 | B4:2 A4:2 | B4:2 C#5:2 | D5:2 C#5:2 | B4:2 A4:2 | G4:2 F#4:2 | G4:2 E4:2 | D4 F#4 A4 G4 | F#4 D4 F#4 E4 | D4 B3 D4 A4 | G4 B4 A4 G4 | F#4:4',
    'D3:2 A2:2 | B2:2 F#2:2 | G2:2 D2:2 | G2:2 A2:2 | D3:2 A2:2 | B2:2 F#2:2 | G2:2 D2:2 | G2:2 A2:2 | D3:2 A2:2 | B2:2 F#2:2 | G2:2 D2:2 | G2:2 A2:2 | D2+D3:4', { by: 'Johann Pachelbel', key: 2, level: 2 }),
  song('Greensleeves', 132,
    `R:2 A4 | C5:2 D5 | E5:1.5 F5:.5 E5 | D5:2 B4 | G4:1.5 A4:.5 B4 | C5:2 A4 | A4:1.5 G#4:.5 A4 | B4:2 G#4 | E4:2 A4 | C5:2 D5 | E5:1.5 F5:.5 E5 | D5:2 B4 | G4:1.5 A4:.5 B4 | C5:1.5 B4:.5 A4 | G#4:1.5 F#4:.5 G#4 | A4:3 | A4:3 | ${sleeves} | C5:2 A4 | A4:1.5 G#4:.5 A4 | B4:2 G#4 | E4:3 | ${sleeves} | C5:1.5 B4:.5 A4 | G#4:1.5 F#4:.5 G#4 | A4:3 | A4:3`,
    'R:3 | A2 E3 A3 | A2 E3 A3 | G2 D3 G3 | G2 D3 G3 | A2 E3 A3 | A2 E3 A3 | E2 B2 E3 | E2 B2 E3 | A2 E3 A3 | A2 E3 A3 | G2 D3 G3 | G2 D3 G3 | A2 E3 A3 | E2 B2 E3 | A2 E3 A3 | A2:3 | C3 G3 C4 | C3 G3 C4 | G2 D3 G3 | G2 D3 G3 | A2 E3 A3 | A2 E3 A3 | E2 B2 E3 | E2 B2 E3 | C3 G3 C4 | C3 G3 C4 | G2 D3 G3 | G2 D3 G3 | A2 E3 A3 | E2 B2 E3 | A2 E3 A3 | A2:3', { by: 'English folk song', bar: 3, level: 3 }),
];
