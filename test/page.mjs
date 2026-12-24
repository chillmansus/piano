// Screenshot of a test page. node page.mjs <port> <dir> <path> <out.png> <w> <h>
import { open } from './chrome.mjs';
const [port, dir, path, out, w, h] = process.argv.slice(2), p = await open(+port, dir);
await p.send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: false });
await p.go(`http://127.0.0.1:8765/${path}`); console.log(await p.until('window.done', 20000), p.errors.join('\n')); await p.shot(out); await p.close();
