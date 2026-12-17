import { LOC, LANG } from './i18n.js';
const L = (tr, en) => (LANG === 'en' ? en : tr);
import { BUSES, BUS_IDX, REGIONS, TECHS, SECTORS, LINES, techMC, techCF } from './data.js';

export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const tl = v => (v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString(LOC));
export const mtl = v => (v == null || !isFinite(v) ? '—' : (v / 1e6).toLocaleString(LOC, { maximumFractionDigits: 2, minimumFractionDigits: 2 }) + ' M TL');
export const f1 = v => (v == null || !isFinite(v) ? '—' : v.toLocaleString(LOC, { maximumFractionDigits: 1, minimumFractionDigits: 1 }));
export const f3 = v => (v == null || !isFinite(v) ? '—' : v.toLocaleString(LOC, { maximumFractionDigits: 3, minimumFractionDigits: 3 }));
export const pct = v => (v == null || !isFinite(v) ? '—' : Math.round(v * 100) + '%');
export const busName = id => { const b = BUSES[BUS_IDX[id]]; return b ? `B${b.id} ${b.name}` : '—'; };
export const regionOf = id => REGIONS[BUSES[BUS_IDX[id]]?.region];
export const lineName = l => `${busName(LINES[l][0])} → ${busName(LINES[l][1])}`;
export function typeLabel(p) {
  if (!p?.cfg) return '—';
  return p.role === 'uretici' ? `${TECHS[p.cfg.tech]?.icon || ''} ${TECHS[p.cfg.tech]?.name || ''}` : `${SECTORS[p.cfg.sector]?.icon || ''} ${SECTORS[p.cfg.sector]?.name || ''}`;
}
export const roleLabel = r => (r === 'uretici' ? 'Üretici' : 'Fabrika');
export const KV = 154; // iletim gerilimi

export function rows(pairs) {
  return '<table class="kv">' + pairs.filter(Boolean).map(([k, v, cls]) => `<tr${cls ? ` class="${cls}"` : ''}><th>${esc(k)}</th><td>${v}</td></tr>`).join('') + '</table>';
}

// Akıl veren kısa yorumlar (endüstri mühendisliği bakış açısı)
export function tipsFor(p, r, res) {
  const tips = [];
  if (!r || !res) return tips;
  const lm = res.lmp.filter(v => v != null);
  const avg = lm.reduce((a, v) => a + v, 0) / Math.max(1, lm.length);
  const n = BUS_IDX[p.cfg.bus];
  const behindBinding = res.binding.some(b => [LINES[b.line][0], LINES[b.line][1]].includes(p.cfg.bus) || false);
  if (r.vPen > 0) tips.push(L(`Baranın gerilimi ${r.V.toFixed(3)} pu'ya düştü (sınır 0,95). Uzak santrallerden gelen enerji hatlarda reaktif güç kaybettiriyor; makinelerin zarar gördü. Talebini azaltmak gerilimi yükseltir.`, `Your bus voltage fell to ${r.V.toFixed(3)} pu (limit 0.95). Power from distant plants loses reactive power on the lines and your machines were damaged. Lowering your demand raises the voltage.`));
  if (r.qPay > 0 && r.qOut > 3) tips.push(L(`Santralin ${r.qOut.toFixed(1)} Mvar reaktif güç vererek çevredeki fabrikaların gerilimini tuttu ve bunun için ödeme aldı. Fabrikalara yakın olmak bu ödemeyi artırır.`, `Your plant supplied ${r.qOut.toFixed(1)} Mvar of reactive power, held up nearby factory voltages and got paid for it. Being close to factories increases this payment.`));
  if (r.lineFee > 0) tips.push(L(`Yakınında ${p.role === 'uretici' ? 'fabrika' : 'santral'} yok: enerji ${r.hops} hat öteden geliyor, bu yüzden MWh başına ${tl(r.lineFee)} TL hat ücreti ödedin. Yerin sabit; ${p.role === 'uretici' ? 'teklifini bu ücreti karşılayacak kadar yüksek tut' : 'sadece kârlı olduğun kadar talep et'}.`, `There is no ${p.role === 'uretici' ? 'factory' : 'plant'} nearby: the energy travels ${r.hops} lines, so you paid a line fee of ${tl(r.lineFee)} TL per MWh. Your location is fixed; ${p.role === 'uretici' ? 'keep your bid high enough to cover this fee' : 'only demand as much as is profitable'}.`));
  if (p.role === 'uretici') {
    if (r.isolated) tips.push(L(`Bölgen hiçbir fabrikaya bağlı değil. Hat sadece iki ucunda da oyuncu varsa çalışır; elektriğini satabileceğin kimse olmadığı için üretemedin.`, `Your region is not connected to any factory. A line only works with players at both ends; with nobody to sell to, you could not produce.`));
    if (r.P < r.avail - 0.5 && r.offer >= r.lmp - 1) tips.push(L(`Teklifin (${tl(r.offer)} TL/MWh) baradaki piyasa fiyatına (${tl(r.lmp)} TL) eşit ya da üstündeydi; daha ucuz teklif verenler önce çalıştı. Teklifini biraz düşürürsen daha çok satarsın.`, `Your bid (${tl(r.offer)} TL/MWh) was at or above the market price at your bus (${tl(r.lmp)} TL); cheaper bidders ran first. Lower your bid a little and you will sell more.`));
    else if (r.P >= r.avail - 0.5 && r.lmp > r.offer * 1.3) tips.push(L(`Tam kapasite çalıştın ve fiyat teklifinin epey üstünde (${tl(r.lmp)} TL). Teklifini biraz yükseltmek ya da kapasiteyi artırmak kârını artırabilir.`, `You ran at full capacity and the price was well above your bid (${tl(r.lmp)} TL). Raising your bid a little or adding capacity could increase your profit.`));
    if (r.P < r.avail - 0.5 && r.offer < r.lmp - 1) tips.push(L(`Kapasitenin %${Math.round(100 * (1 - r.P / r.avail))}'i boşta kaldı: üretimin bir darboğaz hattına takıldı (kısıt teorisi: sistemin çıktısı en dar halkayla sınırlıdır). Yerin sabit olduğu için kapasiteni hattın taşıyabileceği kadar küçült: boşta kalan MW sadece sabit maliyet demek.`, `${Math.round(100 * (1 - r.P / r.avail))}% of your capacity sat idle: your output got stuck behind a congested line (theory of constraints: a system is limited by its narrowest link). Your location is fixed, so shrink capacity to what the line can carry: idle MW is just fixed cost.`));
    if (res.lmp[n] < avg * 0.8) tips.push(L(`Baranın fiyatı şehir ortalamasının çok altında (${tl(res.lmp[n])} vs ${tl(avg)} TL). Ürettiğin enerji dışarı çıkamıyor. Kapasiteni küçült ya da teklifini düşürüp yakındaki fabrikalara daha çok sat.`, `Your bus price is far below the city average (${tl(res.lmp[n])} vs ${tl(avg)} TL). Your energy cannot get out. Shrink capacity, or lower your bid to sell more to nearby factories.`));
    if (r.profit < 0 && r.fixed > 0) tips.push(L(`Sabit maliyetin (${mtl(r.fixed)}/gün) gelirini aştı. Kapasiteni küçültmek sabit maliyeti doğrudan düşürür.`, `Your fixed cost (${mtl(r.fixed)}/day) exceeded your revenue. Shrinking capacity cuts fixed cost directly.`));
    if (r.co2 > 0) tips.push(L(`Bugünkü emisyonun ${tl(r.co2)} ton CO₂. Karbon vergisi marjinal maliyetini ${tl(TECHS[p.cfg.tech].co2 * 1000)} TL/MWh artırıyor.`, `Today's emissions: ${tl(r.co2)} t CO₂. The carbon tax adds ${tl(TECHS[p.cfg.tech].co2 * 1000)} TL/MWh to your marginal cost.`));
  } else {
    if (r.isolated) tips.push(L(`Bölgen hiçbir santrale bağlı değil. Elektrik sadece hattın iki ucunda da oyuncu olan bölgeler üzerinden gelir; senin bölgene ya da bağlı komşularına kimse santral kurmadı. Bu yüzden enerji alamadın, fatura ödemedin ama üretim kaybı cezası yedin.`, `Your region is not connected to any plant. Power only flows through regions with players at both ends of a line, and nobody built a plant in or next to yours. So you got no energy and paid no bill, but took a lost-production penalty.`));
    else if (r.ratio < 0.999) tips.push(L(`Talebinin %${Math.round(100 * (1 - r.ratio))}'i karşılanamadı: baraya gelen hatlar dolu. Talebini hattın taşıyabileceği seviyeye indir: karşılanmayan her MWh ceza demek.`, `${Math.round(100 * (1 - r.ratio))}% of your demand was not served: the lines into your bus are full. Cut demand to what the line can carry: every unserved MWh is a penalty.`));
    if (r.bill > r.budget * 0.85) tips.push(L(`Enerji faturan bütçenin ${pct(r.bill / r.budget)}'i. Talebini azaltmak ya da esnek yükü fazla bir sektöre geçmek faturayı düşürür.`, `Your energy bill is ${pct(r.bill / r.budget)} of your budget. Lowering demand reduces the bill.`));
    if (res.lmp[n] > avg * 1.15) tips.push(L(`Baran pahalı (${tl(res.lmp[n])} TL). Bir darboğazın "arkasında" kaldın; talebini biraz azaltırsan fiyat da düşebilir.`, `Your bus is expensive (${tl(res.lmp[n])} TL). You are "behind" a bottleneck; trimming demand may lower the price too.`));
    if (r.ratio >= 0.999 && r.bill < r.budget * 0.7) tips.push('Tam enerji aldın ve bütçenin rahatça altındasın. Talebini biraz artırmayı deneyebilirsin.');
  }
  if (behindBinding && !tips.length) tips.push('Baran sıkışık bir hatta bağlı. Bir sonraki turda bunu hesaba kat.');
  return tips.slice(0, 3);
}
export { BUSES, BUS_IDX, REGIONS, TECHS, SECTORS, LINES, techMC, techCF };
