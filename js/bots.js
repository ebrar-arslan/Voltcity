// Solo prova için botlar
import { BUSES, TECHS, SECTORS, REGIONS, LIMITS, techMC, allowedAt } from './data.js';
import { maxProducerMW } from './engine.js';
const pick = (a, r) => a[Math.floor(r() * a.length)];
export function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function botConfig(role, r = Math.random, prev) {
  if (role === 'uretici') {
    let tech = prev?.tech || pick(['ruzgar', 'ruzgar', 'gunes', 'gunes', 'dogalgaz', 'komur', 'hidro'], r);
    let bus = prev?.bus;
    if (!bus) {
      const ok = BUSES.filter(b => allowedAt('uretici', tech, b.id));
      const good = ok.filter(b => tech === 'ruzgar' ? ['kiyi', 'dag', 'acik'].includes(b.region) || r() < .3 : tech === 'gunes' ? b.region === 'ova' || r() < .4 : true);
      bus = pick(good.length ? good : ok, r).id;
    }
    const max = Math.min(LIMITS.producerMW[1], maxProducerMW(tech, bus));
    const mw = Math.max(LIMITS.producerMW[0], Math.round(LIMITS.producerMW[0] + r() * (max - LIMITS.producerMW[0])));
    const mc = techMC(tech);
    const offer = Math.min(LIMITS.offer[1], Math.round((mc + r() * 900) / 10) * 10);
    return { tech, bus, mw, offer };
  }
  const sector = prev?.sector || pick(Object.keys(SECTORS), r);
  const bus = prev?.bus || pick(BUSES.filter(b => allowedAt('fabrika', sector, b.id) && (b.region !== 'ova' || r() < .2)), r).id;
  const mw = Math.round(10 + r() * 40);
  const bid = Math.round((1800 + r() * 3000) / 50) * 50;
  return { sector, bus, mw, bid };
}
