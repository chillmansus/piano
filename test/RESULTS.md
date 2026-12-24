# How well are sheets read?

24 December 2026. A note counts as right only when its pitch **and** its beat in the bar are both right.

The test pieces are random two-hand piano pages made by `score-signs.mjs`, much denser than most real songs. They use
all key signatures, all note lengths from whole to thirty-second, dots, rests, ties, triplets, sextuplets, sharps, flats, naturals,
double sharps and flats, 8va/8vb lines, grace notes, and clef, key and time changes inside a line.

The pieces below (seeds 701-740) were drawn after the last change to the reader, and these are its first readings of them.
"Before" is the version of commit c6944c2 on the same pictures, marked in the same way.

| Test | Pieces | Notes | Before | Now |
| --- | --- | --- | --- | --- |
| Phone screenshot, all styles | 40 | 8501 | 92.8% | **98.8%** |
| Phone screenshot, printed styles | 32 | 7084 | 95.4% | **99.2%** |
| Phone screenshot, handwritten style | 8 | 1417 | 80.0% | **96.8%** |
| Clear picture, all styles | 40 | 8501 | 96.4% | **99.2%** |
| Clear picture, printed styles | 32 | 7084 | 98.6% | **99.7%** |
| Clear picture, handwritten style | 8 | 1417 | 85.2% | **96.9%** |
| Photo of paper, all styles | 20 | 4045 | 88.7% | **97.5%** |
| Photo of paper, printed styles | 16 | 3274 | 92.4% | **98.1%** |
| Photo of paper, handwritten style | 4 | 771 | 72.6% | **94.9%** |

The marking changed a little since the last report, so its numbers cannot be compared directly with these: a key written for both
hands at the same moment counts once, and notes outside the piano's 88 keys are left out.

## Every sign on its own (phone screenshots, 40 pieces)

| Sign | Notes | Before | Now |
| --- | --- | --- | --- |
| Whole note | 43 | 88% | 98% |
| Dotted half | 75 | 92% | 95% |
| Half | 120 | 95% | 98% |
| Dotted quarter | 132 | 95% | 100% |
| Quarter | 385 | 94% | 99% |
| Dotted eighth | 176 | 94% | 99% |
| Eighth | 3266 | 94% | 99% |
| Sixteenth | 2531 | 95% | 99% |
| Thirty-second | 1083 | 93% | 99% |
| Triplet | 263 | 77% | 94% |
| Sextuplet | 427 | 81% | 96% |
| Chord | 1667 | 95% | 99% |
| Chord with neighbouring notes | 345 | 95% | 98% |
| Ledger lines | 3616 | 94% | 99% |
| Tie | 240 | 94% | 99% |
| Sharp | 389 | 93% | 99% |
| Flat | 395 | 93% | 97% |
| Natural | 339 | 93% | 99% |
| Double sharp | 29 | 79% | 86% |
| Double flat | 45 | 82% | 89% |
| Sign from earlier in the bar | 432 | 92% | 98% |
| 8va | 296 | 88% | 98% |
| 8vb | 241 | 89% | 100% |
| After a clef change | 553 | 95% | 100% |
| After a key change | 1571 | 91% | 99% |
| After a time change | 265 | 71% | 100% |
| After a half rest | 33 | 94% | 100% |
| After a quarter rest | 117 | 91% | 99% |
| After an eighth rest | 288 | 93% | 99% |
| After a sixteenth rest | 215 | 93% | 99% |

## Key signatures (phone screenshots, now)

| Number of signs | Flats | Sharps |
| --- | --- | --- |
| 1 | 100% | 100% |
| 2 | 100% | 99% |
| 3 | 100% | 98% |
| 4 | 100% | 97% |
| 5 | 99% | 100% |
| 6 | 99% | 98% |
| 7 | 98% | 100% |

## Still weak

- Sheets in a handwritten style. Work on these was stopped on purpose; phone screenshots of printed sheets come first.
- Bars where one missed note or a wrong length pushes the rest of the bar along.
- Notes very far above or below the staff, and small signs that touch a note in a small picture.
- Real pages can hold signs these pieces do not have, so check a new song by ear once.

## Run it again

```
node test/render-sheets.mjs 9401 <dir> 701 710 signs
node test/omr.mjs <dir> clean 701 710 json
```
