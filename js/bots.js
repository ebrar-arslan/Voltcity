// Solo prova için botlar
import { BUSES, TECHS, SECTORS, REGIONS, LIMITS, techMC, allowedAt, offerRange } from './data.js';
import { maxProducerMW } from './engine.js';
const pick = (a, r) => a[Math.floor(r() * a.length)];
export function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function botConfig(role, r = Math.random, prev, taken = new Set()) {
  const free = list => { const f = list.filter(b => !taken.has(b.id)); return f.length ? f : list; };
  if (role === 'uretici') {
    // önce boş bir üretici arsası, sonra orada kurulabilecek teknoloji
    const bus = prev?.bus || pick(free(BUSES.filter(b => prev?.tech ? allowedAt('uretici', prev.tech, b.id) : allowedAt('uretici', 'ruzgar', b.id) || allowedAt('uretici', 'hidro', b.id))), r).id;
    const want = prev?.tech || pick(['ruzgar', 'ruzgar', 'gunes', 'gunes', 'dogalgaz', 'komur', 'hidro', 'hidro'], r);
    const opts = Object.keys(TECHS).filter(t => allowedAt('uretici', t, bus));
    const tech = opts.includes(want) ? want : pick(opts, r);
    const max = Math.min(LIMITS.producerMW[1], maxProducerMW(tech, bus));
    const mw = Math.max(LIMITS.producerMW[0], Math.round(LIMITS.producerMW[0] + r() * (max - LIMITS.producerMW[0])));
    const R = offerRange(tech);
    const offer = Math.round((R.lo + r() * (R.hi - R.lo)) / 10) * 10;
    return { tech, bus, mw, offer };
  }
  const sector = prev?.sector || pick(Object.keys(SECTORS), r);
  const okF = free(BUSES.filter(b => allowedAt('fabrika', sector, b.id)));
  const bus = prev?.bus || pick(okF, r).id;
  const mw = Math.round(LIMITS.factoryMW[0] + r() * (LIMITS.factoryMW[1] - LIMITS.factoryMW[0]));
  return { sector, bus, mw };
}
