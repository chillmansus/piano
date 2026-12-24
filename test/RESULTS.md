# How well are sheets read?

24 December 2026. A note counts as right only when its pitch **and** its beat in the bar are both right.

The test pieces are random two-hand piano pages made by `score-signs.mjs`, much denser than most real songs. They use
all key signatures, all note lengths from whole to thirty-second, dots, rests, ties, triplets, sextuplets, sharps, flats, naturals,
double sharps and flats, 8va/8vb lines, grace notes, and clef, key and time changes inside a line. The pieces below (seeds 301-340)
were never used while fixing the reader.

| Test | Pieces | Notes | Before | Now |
| --- | --- | --- | --- | --- |
| Clear picture, all styles | 40 | 10246 | 77.4% | **95.8%** |
| Clear picture, printed styles | 32 | 8270 | 78.3% | **98.0%** |
| Clear picture, handwritten style | 8 | 1976 | 74.0% | **86.4%** |
| Phone screenshot, all styles | 24 | 5858 | 71.1% | **90.0%** |
| Phone screenshot, printed styles | 19 | 4723 | 73.5% | **95.8%** |
| Phone screenshot, handwritten style | 5 | 1135 | 61.3% | **66.1%** |

Photos of paper (blurred, noisy, uneven light): 6 of the same pieces went from 65.5% to **91.2%**, 7 easier song-like pages from 88.0% to **96.0%**.

## Every sign on its own (clear pictures, 40 pieces)

| Sign | Notes | Before | Now |
| --- | --- | --- | --- |
| Whole note | 33 | 64% | 88% |
| Dotted half | 68 | 87% | 97% |
| Half | 115 | 73% | 91% |
| Dotted quarter | 162 | 86% | 99% |
| Quarter | 452 | 84% | 98% |
| Dotted eighth | 176 | 82% | 94% |
| Eighth | 4043 | 81% | 96% |
| Sixteenth | 3235 | 81% | 97% |
| Thirty-second | 1240 | 68% | 96% |
| Triplet | 274 | 68% | 91% |
| Sextuplet | 428 | 62% | 89% |
| Chord | 2807 | 83% | 96% |
| Chord with neighbouring notes | 502 | 76% | 94% |
| Ledger lines | 4764 | 79% | 96% |
| Tie | 260 | 83% | 94% |
| Sharp | 421 | 71% | 95% |
| Flat | 421 | 81% | 96% |
| Natural | 290 | 47% | 94% |
| Double sharp | 61 | 0% | 95% |
| Double flat | 123 | 1% | 87% |
| Sign from earlier in the bar | 651 | 63% | 95% |
| 8va | 386 | 2% | 95% |
| 8vb | 290 | 2% | 93% |
| After a clef change | 721 | 67% | 94% |
| After a key change | 1612 | 75% | 97% |
| After a time change | 782 | 66% | 90% |
| After a half rest | 18 | 56% | 89% |
| After a quarter rest | 124 | 84% | 98% |
| After an eighth rest | 369 | 77% | 96% |
| After a sixteenth rest | 261 | 77% | 96% |

## Key signatures (now)

| Number of signs | Flats | Sharps |
| --- | --- | --- |
| 1 | 89% | 99% |
| 2 | 99% | 100% |
| 3 | 100% | 98% |
| 4 | 99% | 99% |
| 5 | 97% | 87% |
| 6 | 73% | 100% |
| 7 | 99% | 97% |

## Still weak

- Sheets in a handwritten style.
- Ties: the note itself is right, but about four in ten get a wrong length.
- Groups of six notes, and bars where one missed note pushes the rest of the bar along.
- Small screenshots of very dense pages. Turning the phone sideways, zooming in, or using a PDF helps.

## Run it again

```
node test/render-sheets.mjs 9401 <dir> 301 310 signs
node test/omr.mjs <dir> clean 301 310 json
```
