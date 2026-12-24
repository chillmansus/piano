// The whole app with a fake microphone playing a piano. node e2e.mjs <song shown> <song played, or none> <port> <dir> [speech wav] [speech loudness]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { open, wait } from './chrome.mjs';
import { SONGS } from '../js/songs.js';
import { loadProgram } from './piano-samples.mjs';
const [shown, played, port, dir, speech, loud = '0.04'] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const SR = 48000, play = loadProgram(0), notes = SONGS[played]?.notes || [], slow = 1.15;
const len = notes.length ? Math.max(...notes.map((n) => n.t + n.d)) * slow + 5 : 25, x = new Float32Array(Math.ceil((len + 1) * SR));
for (const n of notes) { const s = play(n.midi, SR, n.d * slow, 0.2), o = Math.floor((n.t * slow + 2) * SR); for (let i = 0; i < s.length && o + i < x.length; i++) x[o + i] += s[i]; }
if (speech) { const b = readFileSync(speech), o = b.indexOf('data') + 8, n = (b.length - o) >> 1; let e = 0, c = 0; for (let i = 0; i < n; i++) { const v = b.readInt16LE(o + i * 2) / 32768; if (Math.abs(v) > 0.003) { e += v * v; c++; } } const k = loud / Math.sqrt(e / c); for (let i = 0; i < x.length; i++) x[i] += (b.readInt16LE(o + (i % n) * 2) / 32768) * k; }
const wav = Buffer.alloc(44 + x.length * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + x.length * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(x.length * 2, 40);
for (let i = 0; i < x.length; i++) wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i] + (Math.random() - 0.5) * 0.002)) * 32767), 44 + i * 2);
writeFileSync(`${dir}/in.wav`, wav);
const p = await open(+port, dir, ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${dir}/in.wav%noloop`]), { ev } = p;
await p.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 560, deviceScaleFactor: 1, mobile: false });
await p.go('http://127.0.0.1:8765/'); await p.until('window.__piano'); await ev(`[...document.querySelectorAll('#songs .open')].find(b=>b.textContent.includes(${JSON.stringify(SONGS[shown].title)})).click()`);
await ev(`document.getElementById('cardGo').click()`);
const t0 = Date.now(); let s, stall = 0, mark = 0, before = 0;
while (Date.now() - t0 < len * 1000) { await wait(100); s = await ev('__piano()'); if (s.ended) break; if (s.stepIdx !== before) { before = s.stepIdx; mark = Date.now(); } else if (mark) stall = Math.max(stall, Date.now() - mark); }
console.log(`shows "${SONGS[shown].title}", hears ${SONGS[played]?.title || 'no piano'}${speech ? ' + talking' : ''}: ${s.stepIdx}/${s.steps} steps, finished ${s.ended}, marked wrong ${s.wrong}, longest wait ${stall} ms, listening every ${s.gaps.mid?.toFixed(0)} ms (95%: ${s.gaps.p95?.toFixed(0)}), errors: ${p.errors.join() || 'none'}`);
await p.close();
