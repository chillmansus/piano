import { open } from './chrome.mjs';
const [port, dir, kind, extra = ''] = process.argv.slice(2), p = await open(+port, dir);
await p.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: kind === 'skins' ? 1500 : 1180, deviceScaleFactor: 1, mobile: false });
await p.go(`http://127.0.0.1:8765/test/gallery.html?k=${kind}${extra}`);
console.log(kind, await p.until('window.done', 60000), JSON.stringify(await p.ev('window.done')), p.errors.join('\n'));
await p.shot(`${dir}/${kind}.png`); await p.close();
