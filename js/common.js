import { BUSES, BUS_IDX, REGIONS, TECHS, SECTORS, LINES, techMC, techCF } from './data.js';

export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const tl = v => (v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('tr-TR'));
export const mtl = v => (v == null || !isFinite(v) ? '—' : (v / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 2, minimumFractionDigits: 2 }) + ' M TL');
export const f1 = v => (v == null || !isFinite(v) ? '—' : v.toLocaleString('tr-TR', { maximumFractionDigits: 1, minimumFractionDigits: 1 }));
export const f3 = v => (v == null || !isFinite(v) ? '—' : v.toLocaleString('tr-TR', { maximumFractionDigits: 3, minimumFractionDigits: 3 }));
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
  if (r.vPen > 0) tips.push(`Baranın gerilimi ${r.V.toFixed(3)} pu'ya düştü (sınır 0,95). Uzak santrallerden gelen enerji hatlarda reaktif güç kaybettiriyor; makinelerin zarar gördü. Talebini azaltmak gerilimi yükseltir.`);
  if (r.qPay > 0 && r.qOut > 3) tips.push(`Santralin ${r.qOut.toFixed(1)} Mvar reaktif güç vererek çevredeki fabrikaların gerilimini tuttu ve bunun için ödeme aldı. Fabrikalara yakın olmak bu ödemeyi artırır.`);
  if (r.lineFee > 0) tips.push(`Yakınında ${p.role === 'uretici' ? 'fabrika' : 'santral'} yok: enerji ${r.hops} hat öteden geliyor, bu yüzden MWh başına ${tl(r.lineFee)} TL hat ücreti ödedin. Yerin sabit; ${p.role === 'uretici' ? 'teklifini bu ücreti karşılayacak kadar yüksek tut' : 'sadece kârlı olduğun kadar talep et'}.`);
  if (p.role === 'uretici') {
    if (r.isolated) tips.push(`Bölgen hiçbir fabrikaya bağlı değil. Hat sadece iki ucunda da oyuncu varsa çalışır; elektriğini satabileceğin kimse olmadığı için üretemedin.`);
    if (r.P < r.avail - 0.5 && r.offer >= r.lmp - 1) tips.push(`Teklifin (${tl(r.offer)} TL/MWh) baradaki piyasa fiyatına (${tl(r.lmp)} TL) eşit ya da üstündeydi; daha ucuz teklif verenler önce çalıştı. Teklifini biraz düşürürsen daha çok satarsın.`);
    else if (r.P >= r.avail - 0.5 && r.lmp > r.offer * 1.3) tips.push(`Tam kapasite çalıştın ve fiyat teklifinin epey üstünde (${tl(r.lmp)} TL). Teklifini biraz yükseltmek ya da kapasiteyi artırmak kârını artırabilir.`);
    if (r.P < r.avail - 0.5 && r.offer < r.lmp - 1) tips.push(`Kapasitenin %${Math.round(100 * (1 - r.P / r.avail))}'i boşta kaldı: üretimin bir darboğaz hattına takıldı (kısıt teorisi: sistemin çıktısı en dar halkayla sınırlıdır). Yerin sabit olduğu için kapasiteni hattın taşıyabileceği kadar küçült: boşta kalan MW sadece sabit maliyet demek.`);
    if (res.lmp[n] < avg * 0.8) tips.push(`Baranın fiyatı şehir ortalamasının çok altında (${tl(res.lmp[n])} vs ${tl(avg)} TL). Ürettiğin enerji dışarı çıkamıyor. Kapasiteni küçült ya da teklifini düşürüp yakındaki fabrikalara daha çok sat.`);
    if (r.profit < 0 && r.fixed > 0) tips.push(`Sabit maliyetin (${mtl(r.fixed)}/gün) gelirini aştı. Kapasiteni küçültmek sabit maliyeti doğrudan düşürür.`);
    if (r.co2 > 0) tips.push(`Bugünkü emisyonun ${tl(r.co2)} ton CO₂. Karbon vergisi marjinal maliyetini ${tl(TECHS[p.cfg.tech].co2 * 1000)} TL/MWh artırıyor.`);
  } else {
    if (r.isolated) tips.push(`Bölgen hiçbir santrale bağlı değil. Elektrik sadece hattın iki ucunda da oyuncu olan bölgeler üzerinden gelir; senin bölgene ya da bağlı komşularına kimse santral kurmadı. Bu yüzden enerji alamadın, fatura ödemedin ama üretim kaybı cezası yedin.`);
    else if (r.ratio < 0.999) tips.push(`Talebinin %${Math.round(100 * (1 - r.ratio))}'i karşılanamadı: baraya gelen hatlar dolu. Talebini hattın taşıyabileceği seviyeye indir: karşılanmayan her MWh ceza demek.`);
    if (r.bill > r.budget * 0.85) tips.push(`Enerji faturan bütçenin ${pct(r.bill / r.budget)}'i. Talebini azaltmak ya da esnek yükü fazla bir sektöre geçmek faturayı düşürür.`);
    if (res.lmp[n] > avg * 1.15) tips.push(`Baran pahalı (${tl(res.lmp[n])} TL). Bir darboğazın "arkasında" kaldın; talebini biraz azaltırsan fiyat da düşebilir.`);
    if (r.ratio >= 0.999 && r.bill < r.budget * 0.7) tips.push('Tam enerji aldın ve bütçenin rahatça altındasın. Talebini biraz artırmayı deneyebilirsin.');
  }
  if (behindBinding && !tips.length) tips.push('Baran sıkışık bir hatta bağlı. Bir sonraki turda bunu hesaba kat.');
  return tips.slice(0, 3);
}
export { BUSES, BUS_IDX, REGIONS, TECHS, SECTORS, LINES, techMC, techCF };
