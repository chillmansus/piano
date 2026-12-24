// Remembers practice time, results and weak bars, and decides what to play next. Everything stays on the device.
import { PATH } from './lessons.js';
const dayOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const back = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 12);

export function createDiary(saved, store = () => {}) {
  const log = { days: {}, items: {}, goal: 15, ...saved }, item = (id) => (log.items[id] ??= { runs: 0, last: 0, wait: null, time: null, speed: 0, bars: {} });
  const api = {
    log,
    add(seconds, now = new Date()) { const k = dayOf(now); log.days[k] = Math.round(((log.days[k] || 0) + seconds) * 10) / 10; store(log); },
    minutes: (now = new Date()) => (log.days[dayOf(now)] || 0) / 60,
    week: (now = new Date()) => [6, 5, 4, 3, 2, 1, 0].map((n) => { const d = back(now, n); return { d, min: (log.days[dayOf(d)] || 0) / 60 }; }),
    // days in a row with at least two minutes; today does not break it until it is over
    streak(now = new Date()) { let n = 0, i = (log.days[dayOf(now)] || 0) >= 120 ? 0 : 1; while ((log.days[dayOf(back(now, i))] || 0) >= 120) { n++; i++; } return n; },
    bar(id, b, bad) { const it = item(id), v = (it.bars[b] || 0) + (bad ? 1 : 0); if (bad) it.bars[b] = Math.min(6, v); else if (v) { if (v * 0.6 < 0.4) delete it.bars[b]; else it.bars[b] = Math.round(v * 60) / 100; } },
    finish(id, { wrong, notes, score, speed }, now = Date.now()) { const it = item(id); it.runs++; it.last = now; if (wrong !== undefined) { const p = Math.round((1000 * wrong) / Math.max(1, notes)) / 10; it.wait = it.wait === null ? p : Math.min(it.wait, p); } if (score !== undefined) { if (it.time === null || score > it.time) it.time = score; if (score >= 80) it.speed = Math.max(it.speed || 0, speed); } store(log); },
    // one star: played through with few slips. Two: in time. Three: in time at full speed.
    stars(id) { const it = log.items[id]; if (!it) return 0; if (it.speed >= 100 && it.time >= 90) return 3; if (it.time >= 80) return 2; return it.wait !== null && it.wait <= 12 ? 1 : 0; },
    weak(ids) { const out = []; for (const [id, it] of Object.entries(log.items)) if (!ids || ids.has(id)) for (const [b, v] of Object.entries(it.bars)) if (v >= 1) out.push({ id, bar: +b, v }); return out.sort((a, b) => b.v - a.v); },
    forget(id) { delete log.items[id]; store(log); },
    save: () => store(log),
    today(ids) { // warm up, something new, something to polish
      const path = PATH.flatMap(([, list]) => list), fresh = path.find((id) => !api.stars(id)), done = path.filter((id) => api.stars(id)), old = (a, b) => log.items[a].last - log.items[b].last, out = [];
      const warm = done.filter((id) => id.startsWith('lesson-')).sort(old)[0]; if (warm) out.push({ id: warm, why: 'Warm up' });
      if (fresh) out.push({ id: fresh, why: log.items[fresh] ? 'Keep going' : 'Something new' });
      const spot = api.weak(ids).find((w) => !out.some((o) => o.id === w.id)); if (spot) out.push({ id: spot.id, bar: spot.bar, why: `Fix bar ${spot.bar + 1}` });
      else { const p = done.filter((id) => api.stars(id) < 3 && !out.some((o) => o.id === id)).sort(old)[0]; if (p) out.push({ id: p, why: api.stars(p) < 2 ? 'Now in time' : 'Now at full speed' }); }
      return out;
    },
  };
  return api;
}
