// Plays along in time through a fake microphone, with the metronome leaking into it. node intime.mjs <song> <port> <dir> [looseness ms] [click loudness] [other song played, or none] [speech wav]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { open, wait } from './chrome.mjs';
import { SONGS } from '../js/songs.js';
import { engrave } from '../js/staff.js';
import { beats } from '../js/timing.js';
import { loadProgram } from './piano-samples.mjs';
const [title, port, dir, loose = '20', loud = '0.05', played = '', speech = ''] = process.argv.slice(2), SR = 48000, song = SONGS.find((s) => s.title === title), e = engrave(song), play = loadProgram(0); mkdirSync(dir, { recursive: true });
const lead = Math.max(1.2, e.bars[1] - e.bars[0]), len = Math.max(...song.notes.map((n) => n.t + n.d)), x = new Float32Array(Math.ceil((len + lead + 4) * SR)); let seed = 5; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
const heard = played === 'none' ? [] : (SONGS.find((s) => s.title === played) || song).notes.filter((n) => n.t < len);
if (speech) { const b = readFileSync(speech), o = b.indexOf('data') + 8, n = (b.length - o) >> 1; for (let i = 0; i < x.length; i++) x[i] += (b.readInt16LE(o + (i % n) * 2) / 32768) * 0.5; }
for (const n of heard) { const s = play(n.midi, SR, n.d, 0.2), o = Math.floor((n.t + lead + (rnd() * 2 * loose) / 1000) * SR); for (let i = 0; i < s.length && o + i < x.length; i++) x[o + i] += s[i]; }
for (const b of beats(e.bars, e.per, -lead, len)) { const o = Math.floor((b.t + lead) * SR), f = b.strong ? 3100 : 2300; for (let i = 0; i < 0.04 * SR; i++) x[o + i] += loud * (b.strong ? 1 : 0.55) * Math.exp(-i / SR / 0.005) * (2 / Math.PI) * Math.asin(Math.sin((2 * Math.PI * f * i) / SR)); }
const wav = Buffer.alloc(44 + x.length * 2); wav.write('RIFF', 0); wav.writeUInt32LE(36 + x.length * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(x.length * 2, 40); x.forEach((v, i) => wav.writeInt16LE(Math.max(-1, Math.min(1, v)) * 32767, 44 + i * 2)); writeFileSync(`${dir}/in.wav`, wav);
const p = await open(+port, dir, ['--autoplay-policy=no-user-gesture-required']), { ev } = p;
await p.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 560, deviceScaleFactor: 1, mobile: false }); await p.go('http://127.0.0.1:8765/'); await p.until('window.__piano');
// the page's microphone is replaced by the recording, started exactly with the song
await ev(`(async()=>{const c=new AudioContext(),d=c.createMediaStreamDestination(),b=await c.decodeAudioData(Uint8Array.from(atob('${wav.toString('base64')}'),(v)=>v.charCodeAt(0)).buffer);navigator.mediaDevices.getUserMedia=async()=>d.stream;const s=c.createBufferSource();s.buffer=b;s.connect(d);const i=setInterval(()=>{const {songNow:t,songT:u,playing:on}=__piano();if(on&&u>${-lead}+0.05){clearInterval(i);s.start(0,t+${lead});}},4)})()`);
await ev(`[...document.querySelectorAll('#songs .open')].find(b=>b.textContent.includes(${JSON.stringify(title)})).click();document.querySelector('#mode [data-v=time]').click();const sp=document.getElementById('speed');sp.value=100;sp.dispatchEvent(new Event('input'));document.getElementById('cardGo').click()`);
await p.until('__piano().ended', (len + lead + 8) * 1000); const s = await ev('__piano()'), d = s.judge.devs.sort((a, b) => a - b); await wait(200); await p.shot(`${dir}/score.png`);
console.log(`${title} (${loose} ms loose): ${await ev(`document.getElementById('cardTitle').textContent+' | '+document.getElementById('cardText').textContent`)} | delay ${d[d.length >> 1]} ms, middle 80% ${d[Math.floor(d.length * 0.1)]} to ${d[Math.floor(d.length * 0.9)]} | wrong ${s.wrong} ${JSON.stringify(s.wrongLog.slice(0, 6))} | errors: ${p.errors.join() || 'none'}`); await p.close();
