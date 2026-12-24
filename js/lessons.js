// Short exercises, one per playing technique, and what to know about the built-in songs.
import { song } from './songs.js';

const lesson = (id, title, bpm, right, left, what, how, opt = {}) => ({ ...song(title, bpm, right, left, { by: opt.term || '', ...opt }), id: `lesson-${id}`, lesson: true, tech: id, what, how });
const white = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], slide = [...Array(15)].map((_, i) => `${white[i % 7]}${4 + Math.floor(i / 7)}`);
const gliss = (list) => list.map((p, i) => `${p}${i && i < list.length - 1 ? '*' : ''}:${i === list.length - 1 ? 1 : '3/14'}`).join(' ');

export const LESSONS = [
  lesson('legato', 'Smooth notes', 72, '(C4 D4 E4 F4 | G4:4) | (G4 F4 E4 D4 | C4:4) | (E4 F4 G4 A4 | G4:4) | (F4 E4 D4 B3 | C4:4)', 'C3:8 | G3:4 C3:4 | C3:8 | G2:4 C3:4',
    'Each note joins the next with no gap.', 'Hold one key until the next one goes down. Think of walking: one foot stays until the other lands.', { term: 'Legato' }),
  lesson('slur', 'Two-note slurs', 80, '(E4 D4) (F4 E4) | (G4 F4) (E4 D4) | (E4 D4) (C4 B3) | C4:4 | (G4 E4) (F4 D4) | (E4 C4) (D4 B3) | C4:4', 'C3:4 | G2:4 | G2:4 | C3:4 | C3:4 | G2:4 | C3:4',
    'A curved line over notes means play them as one breath.', 'Drop your arm into the first note, then roll up and off the second. The second note is softer and shorter.', { term: 'Slur' }),
  lesson('staccato', 'Short, bouncy notes', 88, 'C4! E4! G4! E4! | F4! A4! G4! E4! | D4! F4! E4! C4! | D4! B3! C4!:2 | G4! G4! E4! E4! | F4! D4! C4!:2', 'C3!:2 C3!:2 | F2!:2 C3!:2 | G2!:2 C3!:2 | G2!:2 C3!:2 | C3!:2 C3!:2 | G2!:2 C3!:2',
    'A dot above or below a note means play it short.', 'Touch the key and let go at once, as if it were hot. Keep the wrist loose and stay close to the keys.', { term: 'Staccato' }),
  lesson('scale', 'Thumb under', 84, '(C4 D4 E4 F4 | G4 A4 B4 C5) | (C5 B4 A4 G4 | F4 E4 D4 C4) | (C4:.5 D4:.5 E4:.5 F4:.5 G4:.5 A4:.5 B4:.5 C5:.5 | B4:.5 A4:.5 G4:.5 F4:.5 E4:.5 D4:.5 C4)', 'C3:4 | G2:4 | C3:4 | G2:4 | C3:4 | G2:3 C3',
    'Longer runs need more notes than you have fingers.', 'Going up with the right hand use fingers 1 2 3, pass the thumb under, then 1 2 3 4 5. Coming down, cross finger 3 over the thumb.', { term: 'Scale' }),
  lesson('broken', 'Broken chords', 80, 'C4 E4 G4 C5 | A3 C4 E4 A4 | F3 A3 C4 F4 | G3 B3 D4 G4 | C4:.5 E4:.5 G4:.5 C5:.5 G4:.5 E4:.5 C4', 'C3:4 | A2:4 | F2:4 | G2:4 | C3:4',
    'The notes of a chord one after another instead of together.', 'Shape your hand over the whole chord first. Then let the weight roll from finger to finger.', { term: 'Arpeggio', level: 2 }),
  lesson('alberti', 'Rocking left hand', 84, 'E4:2 G4:2 | F4:2 E4:2 | D4:2 F4:2 | E4:4', 'C3:.5 G3:.5 E3:.5 G3:.5 C3:.5 G3:.5 E3:.5 G3:.5 | B2:.5 G3:.5 D3:.5 G3:.5 C3:.5 G3:.5 E3:.5 G3:.5 | B2:.5 G3:.5 F3:.5 G3:.5 B2:.5 G3:.5 F3:.5 G3:.5 | C3:.5 G3:.5 E3:.5 G3:.5 C3:2',
    'Low, high, middle, high. Mozart used this left hand all the time.', 'Rock the forearm gently from side to side. Keep it quiet so the tune in the right hand sings out.', { term: 'Alberti bass', level: 2 }),
  lesson('chords', 'Three notes together', 72, 'C4+E4+G4:2 C4+F4+A4:2 | B3+D4+G4:2 C4+E4+G4:2 | C4+F4+A4:2 B3+D4+G4:2 | C4+E4+G4:4', 'C3:2 F2:2 | G2:2 C3:2 | F2:2 G2:2 | C3:4',
    'A chord is three or more notes at the same time.', 'All keys go down together. Move only the fingers that change and keep the ones that stay.', { term: 'Block chord', level: 2 }),
  lesson('octaves', 'Octaves', 66, 'C4+C5 D4+D5 E4+E5 G4+G5 | F4+F5 E4+E5 D4+D5:2 | E4+E5 D4+D5 C4+C5:2', 'C3:4 | G2:4 | G2:2 C3:2',
    'The same note twice, eight white keys apart.', 'Use thumb and little finger with a firm arch. Let the wrist bounce and rest the moment your hand feels tired.', { term: 'Octave', level: 2 }),
  lesson('waltz', 'Waltz left hand', 110, 'E4:2 G4 | C5:3 | B4:2 A4 | G4:3 | F4:2 A4 | G4:2 E4 | D4:2 G4 | C4:3', 'C3 E3+G3 E3+G3 | C3 E3+G3 E3+G3 | G2 D3+F3 D3+F3 | G2 D3+F3 D3+F3 | F2 C3+F3 C3+F3 | C3 E3+G3 E3+G3 | G2 D3+F3 D3+F3 | C3 E3+G3 E3+G3',
    'One strong beat and two light ones: OOM pah pah.', 'Lean into the low note on beat 1. Play beats 2 and 3 light and short.', { term: 'Waltz, 3/4', bar: 3, level: 2 }),
  lesson('dotted', 'Long-short rhythm', 80, 'C4:1.5 D4:.5 E4:1.5 F4:.5 | G4:1.5 E4:.5 C4:2 | F4:1.5 E4:.5 D4:1.5 E4:.5 | C4:4', 'C3:4 | C3:4 | G2:4 | C3:4',
    'A dot after a note makes it half as long again.', 'Count "one and two and". The long note lasts until "two", the short one falls on "and".', { term: 'Dotted rhythm' }),
  lesson('triplets', 'Three in a beat', 66, 'C4:1/3 D4:1/3 E4:1/3 C4 E4:1/3 F4:1/3 G4:1/3 E4 | F4:1/3 E4:1/3 D4:1/3 E4:1/3 D4:1/3 C4:1/3 D4 G3 | C4:1/3 E4:1/3 G4:1/3 C5 G4:1/3 E4:1/3 C4:1/3 C4', 'C3:4 | G2:4 | C3:4',
    'Three even notes in the time of two.', 'Say "tri-po-let" evenly on every beat. Do not rush the last note.', { term: 'Triplet', level: 2 }),
  lesson('syncopation', 'Off the beat', 84, 'C4:.5 E4 E4:.5 G4:2 | A4:.5 G4 E4:.5 G4:2 | F4:.5 F4 E4:.5 D4:.5 E4 D4:.5 | C4:4', 'C3 C3 C3 C3 | F2 F2 C3 C3 | G2 G2 G2 G2 | C3:4',
    'Strong notes land between the beats. Pop, jazz and ragtime live on this.', 'Keep the left hand steady like a clock. Clap the right-hand rhythm alone before you play it.', { term: 'Syncopation', level: 2 }),
  lesson('grace', 'Grace notes', 66, 'D#4:.14 E4:.86 D#4:.14 E4:.86 G4:2 | F#4:.14 G4:.86 F#4:.14 G4:.86 C5:2 | D#4:.14 E4:.86 C#4:.14 D4:.86 C4:2', 'C3:4 | C3:4 | G2:2 C3:2',
    'A tiny note squeezed in just before the main one.', 'Flick the small note and land on the big one right away. The weight belongs to the main note.', { term: 'Acciaccatura', level: 2 }),
  lesson('mordent', 'Mordents', 60, 'C4:.15 B3:.15 C4:.7 D4 E4:.15 D4:.15 E4:.7 F4 | G4:.15 F4:.15 G4:.7 E4 D4:.15 C4:.15 D4:.7 G3 | C4:4', 'C3:4 | G2:4 | C3:4',
    'Main note, its neighbour, main note again, very fast. Bach is full of them.', 'Keep the fingers on the keys and make a small quick shake from the knuckles.', { term: 'Mordent', level: 2 }),
  lesson('trill', 'Trills', 60, 'D4:.25 C4:.25 D4:.25 C4:.25 D4:.25 C4:.25 D4:.25 C4:.25 B3 C4 | A4:.25 G4:.25 A4:.25 G4:.25 A4:.25 G4:.25 A4:.25 G4:.25 F4 G4 | E4:.25 D4:.25 E4:.25 D4:.25 E4:.25 D4:.25 C4:.25 D4:.25 C4:2', 'G2:4 | C3:4 | G2:2 C3:2',
    'Two neighbouring notes back and forth, as fast as you can keep even.', 'Start slowly with fingers 2 and 3 and stay loose. Speed comes from small movements, not from force.', { term: 'Trill', level: 3 }),
  lesson('roll', 'Rolled chords', 60, 'C4:.1 E4:.1 G4:.1 C5:3.7 | A3:.1 C4:.1 F4:.1 A4:3.7 | B3:.1 D4:.1 G4:.1 B4:3.7 | C4:.1 E4:.1 G4:.1 C5:3.7', 'C3:4 | F2:4 | G2:4 | C3:4',
    'A chord spread quickly from bottom to top. A wavy line in front of the chord asks for it.', 'Turn the wrist from the thumb towards the little finger, like turning a key. Keep the lower notes down.', { term: 'Arpeggiato', level: 2 }),
  lesson('gliss', 'Slides', 76, `${gliss(slide)} R:4 | ${gliss([...slide].reverse())}`, 'C3:8 | C3:4',
    'Sweep across the white keys in one stroke.', 'Going up, use the nail side of finger 3 with the palm facing up. Coming down, use the thumbnail. Press lightly. The app listens for the first and the last note only.', { term: 'Glissando', level: 3 }),
  lesson('jumps', 'Jumping left hand', 76, 'E4 E4 G4 G4 | F4 F4 A4 A4 | D4 D4 F4 F4 | E4 D4 C4:2', 'C2 E3+G3 C2 E3+G3 | F2 A3+C4 F2 A3+C4 | G2 B3+D4 G2 B3+D4 | C2 E3+G3 C3:2',
    'A low note, then a chord far away. Ragtime calls this stride.', 'Look at where you are going, not where you are. Move early, touch the keys, then play.', { term: 'Stride', level: 3 }),
];

export const ABOUT = {
  'Hot Cross Buns': ['Children\'s song', 'An old English street cry for selling Easter buns. Only three notes, so it is a good very first song.', 'Rest three fingers on C, D and E and leave them there. Count out loud.', ['legato']],
  'Mary Had a Little Lamb': ['Children\'s song', 'An American song from the 1800s. Edison spoke its words in his first sound recording in 1877.', 'Your hand stays in one place the whole time. Try not to look down.', ['legato']],
  'Au Clair de la Lune': ['Folk song', 'A French song from the 1700s about a neighbour in the moonlight. The first line comes back at the end.', 'The middle part walks down to a low G, so open your hand a little to the left.', ['legato']],
  'Lightly Row': ['Folk song', 'A German tune that many beginners learn first. It uses only five notes in the right hand.', 'One finger per key, C to G. Play each short group in one breath.', ['legato']],
  'Frère Jacques': ['Round', 'A French song that people sing one after another. Every bar is played twice.', 'Make the second time softer, like an echo. Keep the quick notes even.', ['legato']],
  'Happy Birthday': ['Party song', 'The Hill sisters wrote the tune in 1893 as a morning greeting for school children.', 'The big leap on the third line is the hard part. Look at the high G before you jump.', ['legato']],
  'Amazing Grace': ['Hymn', 'John Newton wrote the words in the 1770s. The tune was added in America about 60 years later.', 'Take your time and let the long notes ring. Breathe where a singer would breathe.', ['legato']],
  'Canon in D': ['Canon, a tune that follows itself', 'Pachelbel wrote it in the late 1600s. The left hand repeats the same eight notes from start to end. This is a short, simple version.', 'Learn the eight left-hand notes by heart first. Then the right hand can float over them.', ['legato']],
  'Greensleeves': ['English ballad', 'It was already famous in Shakespeare\'s time. The mood changes from sad to bright in the second half.', 'Roll the left hand gently and keep it softer than the tune.', ['legato']],
  'Twinkle Twinkle Little Star': ['Children\'s song', 'An old French tune from the 1700s. Mozart wrote variations on it. Every line comes back, so once you know two lines you know the song.', 'Play each line in one smooth breath and lift your hand a little before the next.', ['legato']],
  'Jingle Bells': ['Winter song', 'James Lord Pierpont wrote it in 1857 about a sleigh ride. The repeated notes are the bells.', 'Keep the repeated notes light and bouncy. Let the left hand sit quietly under them.', ['staccato']],
  'Ode to Joy': ['Hymn-like melody', 'The big tune from the last part of Beethoven\'s Symphony No. 9, from 1824. It almost only moves by step.', 'Play it very smoothly. Listen for the long-short rhythm at the end of each line.', ['legato']],
  'Minuet in G': ['Minuet, a graceful court dance', 'Written by Christian Petzold and copied into Anna Magdalena Bach\'s notebook, so for a long time people thought it was by Bach.', 'Give beat 1 a little weight, like a dance step. Join the short notes and separate the longer ones slightly.', ['legato', 'staccato']],
  'Für Elise': ['Bagatelle, a short light piece', 'Beethoven wrote it in 1810. Broken chords pass from the left hand to the right, so it should sound like one hand.', 'Start softly. Press the pedal with each low left-hand note and change it with the next chord.', ['legato']],
  'Silent Night': ['Lullaby', 'Franz Gruber wrote it for Christmas Eve 1818 in Austria. It rocks gently like a cradle.', 'Lean softly on beat 1 and let the dotted notes float. Never hurry.', ['legato']],
  'We Wish You a Merry Christmas': ['Carol with a waltz feel', 'A traditional English carol. It begins with one note before the first full bar, called an upbeat.', 'Play the upbeat lightly and put the weight on the next note. Keep the quick notes even.', ['waltz']],
};

// From the first notes to Für Elise. Names are song ids or technique lessons.
export const PATH = [
  ['First notes', ['Hot Cross Buns', 'Mary Had a Little Lamb', 'lesson-legato', 'Au Clair de la Lune']],
  ['Two hands', ['Lightly Row', 'lesson-staccato', 'Frère Jacques', 'Twinkle Twinkle Little Star']],
  ['Feel the beat', ['lesson-dotted', 'Ode to Joy', 'Jingle Bells', 'Happy Birthday', 'lesson-slur']],
  ['Move your hand', ['lesson-scale', 'lesson-waltz', 'We Wish You a Merry Christmas', 'Amazing Grace', 'Minuet in G']],
  ['Chords', ['lesson-chords', 'lesson-broken', 'lesson-alberti', 'Silent Night', 'Canon in D']],
  ['Colour', ['lesson-triplets', 'lesson-syncopation', 'lesson-grace', 'lesson-octaves', 'Greensleeves']],
  ['Fast and far', ['lesson-roll', 'lesson-mordent', 'lesson-jumps', 'lesson-trill', 'lesson-gliss', 'Für Elise']],
];
