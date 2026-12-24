// Puts real files through the app and compares the notes. node files.mjs <port> <dir> <truth.json> <file> [more files]
import { readFileSync } from 'node:fs';
import { open, wait } from './chrome.mjs';
const [port, dir, truth, ...files] = process.argv.slice(2), p = await open(+port, dir);
await p.go('http://127.0.0.1:8765/'); await p.until('window.__piano'); const { root } = await p.send('DOM.getDocument'), { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#file' }), t0 = Date.now();
await p.send('DOM.setFileInputFiles', { nodeId, files }); await wait(600); await p.shot(`${dir}/reading.png`);
await p.until(`/ready|did not work/.test(document.getElementById('cardTitle').textContent)`, 60000); const secs = (Date.now() - t0) / 1000, want = JSON.parse(readFileSync(truth)).truth.filter((n) => !n.tied);
const got = await p.ev(`(JSON.parse(localStorage.getItem('piano-songs')||'[]')[0]||{n:[]}).n.map(n=>[n[0],n[4]])`), ok = want.filter((w) => got.some((g) => g[0] === w.midi && Math.abs(g[1] - w.q) < 0.03)).length;
await wait(300); await p.shot(`${dir}/ready.png`); console.log(files.map((f) => f.split('/').pop()).join('+').padEnd(16), `${secs.toFixed(1)} s |`, await p.ev(`document.getElementById('cardTitle').textContent+': '+document.getElementById('cardText').textContent`), `| ${ok} of ${want.length} notes at the right pitch and time | errors:`, p.errors.join() || 'none'); await p.close();
