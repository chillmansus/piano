# Piano

A piano practice app that runs in the browser: https://chillmansus.github.io/piano/

Notes fall towards the keys, or real sheet music glides past a line. The app listens through the microphone
and waits until you play the right note.

## What it does
- **Two views:** falling notes, or a grand staff that moves sideways.
- **Add sheet music:** photos, scans, PDF, MusicXML or MIDI files become a song you can play. Long pieces can be put
  together from many photos. Reading pictures is
  not perfect, so listen once and compare ([how well it reads](test/RESULTS.md)).
- **Fix notes:** your sheet and what the app plays, one bar at a time. Tap a note to change its pitch, length or hand, or tap
  a missed one on the sheet to add it.
- **Backup:** all songs, sheet pictures and the diary in one file, to keep, to move to another phone, or to send one song.
- **Colors:** the Themes button has 100 backgrounds, 100 note styles, and your own colors for each hand.
- **Song notes:** key, time, style, and the techniques in the song with the bars they are in.
- **Finger numbers:** a suggested finger for every note, or the ones printed in a MusicXML file.
- **Step by step or in time:** the song waits for you, or keeps going with a metronome and scores your timing.
- **Hear it:** one button plays the bar you are practising (or your loop), then you go on from the same note.
- **Path and diary:** 34 songs and exercises from easy to hard, stars, daily minutes and the bars that need work.
- **Real piano sound:** recordings of a concert grand, tuned key by key the way a piano tuner would.
- **Loud and soft:** the app plays with a musician's touch and shows it: strong notes are wide and bright, soft ones narrow.
  MIDI velocities and written marks (p, mf, f, accents, wedges) are followed; other songs get natural phrasing.
- **Chords:** tap any part of the music to see its chord. Tap the chord box to hear it and light up the keys that part uses.
- **Technique exercises:** legato, slurs, staccato, trills, slides and more.
- **Piano only:** voices, claps and bumps are turned down, and the app follows a piano that is slightly out of tune.
- **Themes:** 100 backgrounds and 100 note styles. They follow the date by themselves, or you pick your own.

## Put it on a phone
- **iPhone:** open the link in Safari, tap Share, then Add to Home Screen.
- **Android:** open the link in Chrome, then tap Install the app.

Songs and settings stay on the device. Sound is never recorded or sent anywhere. The app loads no code from other sites, and
the page's security policy blocks it.

## Run it on a computer
`python serve.py`, then open http://localhost:8765. No build step.

Tests are in `test/`. They need Node, Chrome and, for piano sounds, Windows.

Music symbols come from the Leland font (SIL Open Font License). PDF files are opened with pdf.js (Apache 2.0). Piano sounds: Salamander Grand Piano by
Alexander Holm ([CC BY 3.0](sounds/README.md)).
