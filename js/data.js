// Statik oyun verisi: IEEE 14 baralı sistem, hayali şehir "Voltaşehir" üzerine yerleştirildi.
export const BASE_MVA = 100;
export const PRICE_CAP = 3400;      // TL/MWh, tavan fiyat (enerji yetmezse uygulanır)
export const VOLL = 8000;           // TL/MWh, zorunlu yük kesintisi maliyeti
export const CARBON_TAX = 1000;     // TL/tCO2
export const CRF_DAY = 0.04 / 365;  // yatırımın günlük sabit maliyete çevrilmesi
export const HOURS = 24;            // bir tur = temsili bir gün
export const PRODUCER_BUDGET = 3000;   // milyon TL yatırım bütçesi
export const FACTORY_BUDGET = 3.5;     // milyon TL / gün enerji bütçesi
export const MIN_SERVED = 0.6;         // fabrika için uyarı eşiği (karşılanma oranı)
export const START_CASH = 25;          // milyon TL: herkesin başlangıç kasası
export const PERIOD_DAYS = 30;         // her tur 30 günlük bir işletme dönemini temsil eder
// gerilim: 0,95 pu altında fabrikanın makineleri zarar görür; üreticiye reaktif güç (gerilim desteği) ödemesi
export const V_MIN = 0.95, V_WARN = 0.97;
export const LOWV_PENALTY = 250;   // TL/MWh, 0,95 pu'nun altındaki her 0,01 pu için
export const Q_PAY = 100;          // TL/Mvarh, üreticinin verdiği reaktif güç için
export const UNSERVED_PENALTY = 2000;  // TL/MWh: fabrikanın karşılanamayan talebi için üretim kaybı cezası

export const REGIONS = {
  kiyi:   { name: 'Kıyı',           color: '#e0c27a', plot: 12, land: 1.25, wind: 0.42, solar: 0.20, desc: 'Deniz kenarı: güçlü rüzgâr, pahalı arsa.' },
  acik:   { name: 'Açık Deniz',     color: '#1e88c8', plot: 15, land: 1.60, wind: 0.55, solar: 0.00, desc: 'Denizin ortası: en güçlü rüzgâr ama sadece rüzgâr santrali kurulur, deniz altı kablosu sınırlı.', onlyTech: ['ruzgar'], noFactory: true },
  sanayi: { name: 'Sanayi Bölgesi', color: '#a0522d', plot: 9, land: 1.15, wind: 0.20, solar: 0.18, desc: 'Yüksek talep, hatlar zaten dolu. Darboğaz riski yüksek.' },
  ova:    { name: 'Güney Ovası',    color: '#e6b422', plot: 4, land: 0.85, wind: 0.25, solar: 0.30, desc: 'Bol güneş, ucuz arsa ama tek ve ince bir hatla bağlı.' },
  sehir:  { name: 'Şehir Merkezi',  color: '#9b8fd1', plot: 18, land: 1.35, wind: 0.15, solar: 0.17, desc: 'Arsa çok pahalı, tüketim merkezine yakın, kayıplar az.' },
  dag:    { name: 'Dağ Tepesi',     color: '#4f9a52', plot: 3, land: 0.75, wind: 0.38, solar: 0.24, desc: 'Zirvede: ucuz arsa, hidro imkânı, ama uzak: hatlar uzun ve kayıplı.' },
};
// arsa bedeli (milyon TL): bölgenin taban fiyatı x tesis büyüklüğü
export function landCost(busId, mw) { return Math.round(REGIONS[BUSES[BUS_IDX[busId]].region].plot * (0.5 + mw / 60) * 10) / 10; }
// Üretici arsaları: kıyı, açık deniz, dağ, ova. Fabrika arsaları: sanayi ve şehir.
export const SLOT_REGIONS = { uretici: ['kiyi', 'acik', 'dag', 'ova'], fabrika: ['sanayi', 'sehir'] };
export function slotOf(busId) { return SLOT_REGIONS.fabrika.includes(BUSES[BUS_IDX[busId]].region) ? 'fabrika' : 'uretici'; }
export function allowedAt(role, kind, busId) {
  const R = REGIONS[BUSES[BUS_IDX[busId]].region];
  if (slotOf(busId) !== role) return false;
  if (role === 'fabrika') return true;
  if (R.onlyTech && !R.onlyTech.includes(kind)) return false;
  const T = TECHS[kind];
  if (T && T.only && T.only !== BUSES[BUS_IDX[busId]].region) return false;
  return true;
}

// 27 bara (27 oyuncu). x,z harita koordinatları; batı = deniz (x < -32).
export const BUSES = [
  { id: 1,  name: 'Liman TM',         region: 'kiyi',   x: -27, z: -4,  load: [0, 0] },
  { id: 2,  name: 'Fener TM',         region: 'kiyi',   x: -24, z: -28, load: [21.7, 12.7] },
  { id: 3,  name: 'Döküm TM',         region: 'sanayi', x: -4,  z: -44, load: [94.2, 19.0] },
  { id: 4,  name: 'OSB Merkez TM',    region: 'sanayi', x: 0,   z: -18, load: [47.8, -3.9] },
  { id: 5,  name: 'Sahil TM',         region: 'kiyi',   x: -26, z: 20,  load: [7.6, 1.6] },
  { id: 6,  name: 'Çarşı TM',         region: 'sehir',  x: 0,   z: 12,  load: [11.2, 7.5] },
  { id: 7,  name: 'Kavşak Trafo',     region: 'sanayi', x: 15,  z: -4,  load: [0, 0] },
  { id: 8,  name: 'Ova GES Trafo',    region: 'ova',    x: 2,   z: 48,  load: [0, 0] },
  { id: 9,  name: 'Rafineri TM',      region: 'sanayi', x: 28,  z: -22, load: [29.5, 16.6] },
  { id: 10, name: 'Üniversite TM',    region: 'sehir',  x: 30,  z: 6,   load: [9.0, 5.8] },
  { id: 11, name: 'Meydan TM',        region: 'sehir',  x: 15,  z: 22,  load: [3.5, 1.8] },
  { id: 12, name: 'Yayla Tepesi TM',  region: 'dag',    x: 42,  z: 42,  load: [6.1, 1.6] },
  { id: 13, name: 'Zirve TM',         region: 'dag',    x: 56,  z: 18,  load: [13.5, 5.8] },
  { id: 14, name: 'Kartal Tepesi TM', region: 'dag',    x: 54,  z: -14, load: [14.9, 5.0] },
  { id: 15, name: 'Rüzgâr Adası',     region: 'acik',   x: -58, z: -26, load: [0, 0] },
  { id: 16, name: 'Derin Deniz Platformu', region: 'acik', x: -66, z: 2, load: [0, 0] },
  { id: 17, name: 'Mercan Adası',     region: 'acik',   x: -56, z: 30,  load: [0, 0] },
  { id: 18, name: 'Tersane TM',       region: 'sanayi', x: 14,  z: -38, load: [12.0, 4.0] },
  { id: 19, name: 'Ayçiçeği Trafo',   region: 'ova',    x: 20,  z: 52,  load: [0, 0] },
  { id: 20, name: 'Yeni Mahalle TM',  region: 'sehir',  x: -12, z: 30,  load: [8.0, 3.0] },
  { id: 21, name: 'Kuzey Burnu TM',   region: 'kiyi',   x: -24, z: -52, load: [0, 0] },
  { id: 22, name: 'Yunus Adası',      region: 'acik',   x: -62, z: 58,  load: [0, 0] },
  { id: 23, name: 'Bağlar Trafo',     region: 'ova',    x: -4,  z: 62,  load: [0, 0] },
  { id: 24, name: 'Kayalık Tepe TM',  region: 'dag',    x: 60,  z: -44, load: [0, 0] },
  { id: 25, name: 'Kuzey OSB TM',     region: 'sanayi', x: -8,  z: -64, load: [0, 0] },
  { id: 26, name: 'Göl Kenarı TM',    region: 'sehir',  x: 34,  z: 22,  load: [0, 0] },
  { id: 27, name: 'Demir Çelik TM',   region: 'sanayi', x: 36,  z: -48, load: [0, 0] },
];
export const BUS_IDX = Object.fromEntries(BUSES.map((b, i) => [b.id, i]));

// from, to, R, X, B (pu), temel kapasite MW, tür (0 hat, 1 trafo, 2 deniz altı kablosu)
export const LINES = [
  [1, 2, 0.01938, 0.05917, 0.0528, 120, 0],
  [1, 5, 0.05403, 0.22304, 0.0492, 70, 0],
  [2, 3, 0.04699, 0.19797, 0.0438, 80, 0],
  [2, 4, 0.05811, 0.17632, 0.0340, 55, 0],
  [2, 5, 0.05695, 0.17388, 0.0346, 45, 0],
  [3, 4, 0.06701, 0.17103, 0.0128, 42, 0],
  [4, 5, 0.01335, 0.04211, 0.0, 70, 0],
  [4, 7, 0.0, 0.20912, 0.0, 30, 1],
  [4, 9, 0.0, 0.55618, 0.0, 18, 1],
  [5, 6, 0.0, 0.25202, 0.0, 45, 1],
  [6, 11, 0.09498, 0.19890, 0.0, 28, 0],
  [6, 12, 0.22124, 0.25581, 0.0, 20, 0],
  [6, 13, 0.11907, 0.13027, 0.0, 30, 0],
  [7, 8, 0.0, 0.17615, 0.0, 14, 1],
  [7, 9, 0.0, 0.11001, 0.0, 35, 1],
  [9, 10, 0.03181, 0.08450, 0.0, 24, 0],
  [9, 14, 0.22880, 0.27038, 0.0, 18, 0],
  [10, 11, 0.08205, 0.19207, 0.0, 22, 0],
  [12, 13, 0.39766, 0.19988, 0.0, 16, 0],
  [13, 14, 0.30767, 0.34802, 0.0, 16, 0],
  [15, 2, 0.02000, 0.10000, 0.1500, 40, 2],
  [16, 1, 0.02500, 0.12000, 0.2000, 45, 2],
  [17, 5, 0.02000, 0.11000, 0.1500, 35, 2],
  [15, 16, 0.03000, 0.12000, 0.1000, 25, 2],
  [18, 3, 0.03000, 0.12000, 0.0, 40, 0],
  [18, 9, 0.04000, 0.14000, 0.0, 35, 0],
  [19, 8, 0.03000, 0.10000, 0.0, 30, 0],
  [20, 6, 0.05000, 0.12000, 0.0, 40, 0],
  [20, 5, 0.06000, 0.15000, 0.0, 35, 0],
  [21, 2, 0.04000, 0.13000, 0.0, 35, 0],
  [21, 25, 0.04000, 0.12000, 0.0, 35, 0],
  [22, 17, 0.02500, 0.12000, 0.1500, 30, 2],
  [22, 5, 0.03000, 0.14000, 0.2000, 30, 2],
  [23, 8, 0.03000, 0.10000, 0.0, 30, 0],
  [23, 20, 0.04000, 0.13000, 0.0, 30, 0],
  [24, 14, 0.06000, 0.16000, 0.0, 25, 0],
  [24, 27, 0.05000, 0.14000, 0.0, 30, 0],
  [25, 3, 0.03000, 0.11000, 0.0, 40, 0],
  [26, 10, 0.04000, 0.12000, 0.0, 35, 0],
  [26, 11, 0.04000, 0.12000, 0.0, 35, 0],
  [27, 18, 0.03500, 0.12000, 0.0, 35, 0],
  [27, 9, 0.04000, 0.13000, 0.0, 35, 0],
];

// Üretim teknolojileri. capex: milyon TL/MW, fuel: TL/MWh, co2: t/MWh
export const TECHS = {
  ruzgar:  { name: 'Rüzgâr',        icon: '🌬️', capex: 48, fuel: 80,   co2: 0,    avail: null,  color: '#e8f1f5', note: 'Yakıt yok, üretim bölgenin rüzgârına bağlı.' },
  gunes:   { name: 'Güneş (GES)',   icon: '☀️', capex: 26, fuel: 40,   co2: 0,    avail: null,  color: '#2b4c7e', note: 'Ucuz kurulum, ova en verimli bölge.' },
  dogalgaz:{ name: 'Doğalgaz',      icon: '🔥', capex: 30, fuel: 2100, co2: 0.37, avail: 0.92,  color: '#c9c9c9', note: 'Esnek ve güvenilir, yakıt pahalı.' },
  komur:   { name: 'Kömür (linyit)',icon: '⛏️', capex: 50, fuel: 1150, co2: 1.10, avail: 0.85,  color: '#555555', note: 'Ucuz yakıt, yüksek karbon vergisi.' },
  hidro:   { name: 'Hidroelektrik', icon: '💧', capex: 60, fuel: 60,   co2: 0,    avail: 0.50,  color: '#7fb3d5', note: 'Sadece Dağlar bölgesinde kurulabilir.', only: 'dag' },
};
// Teklif fiyatı: her teknoloji için piyasa ortalaması ve izin verilen aralık (±%25, maliyetin altına inemez)
export const OFFER_REF = { ruzgar: 1400, gunes: 1300, hidro: 1500, komur: 2600, dogalgaz: 2800 };
export function offerRange(t) {
  const ref = OFFER_REF[t], mc = techMC(t);
  const lo = Math.max(mc, Math.round(ref * 0.75 / 10) * 10), hi = Math.min(PRICE_CAP, Math.round(ref * 1.25 / 10) * 10);
  return { ref: Math.min(hi, Math.max(lo, ref)), lo, hi };
}
export function techMC(t) { const T = TECHS[t]; return Math.round(T.fuel + T.co2 * CARBON_TAX); }
export function techCF(t, region) {
  const T = TECHS[t];
  if (T.only && T.only !== region) return 0;
  if (t === 'ruzgar') return REGIONS[region].wind;
  if (t === 'gunes') return REGIONS[region].solar;
  return T.avail;
}

// Fabrika sektörleri. firm: kesilemez pay, value: üretimin MWh başına katma değeri (TL)
export const SECTORS = {
  otomotiv: { name: 'Otomotiv',          icon: '🚗', firm: 0.60, pf: 0.90, value: 5000, color: '#d64545', note: 'Montaj hattı vardiyalı, kısmen esnek.' },
  kimya:    { name: 'Kimya',             icon: '⚗️', firm: 1.00, pf: 0.85, value: 4700, color: '#7c3aed', note: 'Reaktörler durmaz: yükün tamamı kesilemez.' },
  rayli:    { name: 'Raylı Sistemler',   icon: '🚆', firm: 0.70, pf: 0.88, value: 4500, color: '#0f766e', note: 'Test hatları ve kaynak atölyeleri.' },
  tekstil:  { name: 'Tekstil',           icon: '🧵', firm: 0.30, pf: 0.92, value: 4100, color: '#db2777', note: 'Çok esnek: pahalı saatlerde üretimi kaydırabilir.' },
  gida:     { name: 'Gıda (soğuk zincir)',icon: '🧊', firm: 0.90, pf: 0.90, value: 4800, color: '#2563eb', note: 'Soğutma kesilemez, bozulma riski.' },
  celik:    { name: 'Çelik (ark ocağı)', icon: '🏗️', firm: 0.50, pf: 0.80, value: 4300, color: '#6b7280', note: 'Çok yüksek güç, reaktif güç ihtiyacı fazla.' },
};

export const LIMITS = {
  producerMW: [20, 75], factoryMW: [10, 28],
  offer: [0, PRICE_CAP],        // üretici teklif fiyatı
  bid: [500, 6000],             // fabrikanın esnek yük için ödemeye razı olduğu fiyat
};

export const LAST_ROUND = 5, MOVE_ROUND = 4;
export const busLockedAt = round => round >= 2 && round !== MOVE_ROUND; // yer 1. turda seçilir, 4. turda taşınılabilir
export const typeLockedAt = round => round >= 2;                        // teknoloji/sektör sadece 1. turda seçilir
export const FAULTS_AT = { 3: 1, 4: 2, 5: 2 };                           // o turda arızalanan hat sayısı
export const ROUND_INFO = {
  1: { title: '1. Tur — Antrenman', desc: 'Para gerçek değil, eleme yok. Teknolojini ya da sektörünü SADECE bu turda seçersin, oyun boyunca değişmez. Seçtiğin YER 3. turun sonuna kadar sabit kalır ve her bölgeye tek oyuncu girebilir. Yakınında santral/fabrika yoksa hat ücreti ödersin.' },
  2: { title: '2. Tur — Gerçek Para', desc: 'Yerin sabit. Arsa bedeli kasandan düşülür, 30 günlük kâr/zarar kasana eklenir. Kasası eksiye düşen iflas eder.' },
  3: { title: '3. Tur — Arıza!', desc: 'Şebekede bir hat arızalandı ve bu tur kullanılamıyor. Büyüklüğünü ve teklifini yeni duruma göre ayarla.' },
  4: { title: '4. Tur — Taşınma', desc: 'Hayatta kalanlar yer değiştirebilir! Boşalan arsalara geçebilirsin (teknolojine uygun olanlara) ama yeni arsanın bedelini ödersin. Bu tur iki hat arızalı.' },
  5: { title: '5. Tur — Final', desc: 'Yer ve teknoloji sabit, arızalar sürüyor. Sadece büyüklüğü ve teklifini ayarlayabilirsin. En çok parası kalan Baş Mühendis olur.' },
};

// Hat ücreti: en yakın karşı taraf (üretici için fabrika, fabrika için santral) kaç hat ötede?
// Aynı bölge ya da komşu bölge ücretsiz; her ek hat için MWh başına LINE_FEE.
export const LINE_FEE = 250; // TL/MWh, fazladan geçilen her hat için
// arızalı hatlar (out) atlanarak hat sayısı mesafesi
function hopsFrom(out = []) {
  const n = BUSES.length, idx = Object.fromEntries(BUSES.map((b, i) => [b.id, i])), skip = new Set(out);
  const adj = BUSES.map(() => []);
  LINES.forEach(([f, t], l) => { if (skip.has(l)) return; adj[idx[f]].push(idx[t]); adj[idx[t]].push(idx[f]); });
  return BUSES.map((_, s) => {
    const d = new Array(n).fill(Infinity); d[s] = 0; const q = [s];
    for (let k = 0; k < q.length; k++) for (const v of adj[q[k]]) if (d[v] === Infinity) { d[v] = d[q[k]] + 1; q.push(v); }
    return d;
  });
}
export const HOPS = hopsFrom();
const hopsCache = new Map();
// players: [{role, cfg:{bus}}]; dönen: {hops, fee} (karşı taraf yoksa hops = null). out: arızalı hatlar
export function lineFeeFor(role, bus, players, selfId, out = []) {
  const key = [...out].sort((a, b) => a - b).join(',');
  if (!hopsCache.has(key)) { if (hopsCache.size > 20) hopsCache.clear(); hopsCache.set(key, out.length ? hopsFrom(out) : HOPS); }
  const H = hopsCache.get(key);
  const i = BUSES.findIndex(b => b.id === bus);
  let best = Infinity;
  players.forEach(q => { if (q.id !== selfId && q.role !== role && q.cfg?.bus && !q.out) best = Math.min(best, H[i][BUSES.findIndex(b => b.id === q.cfg.bus)]); });
  if (best === Infinity) return { hops: null, fee: 0 };
  return { hops: best, fee: Math.max(0, best - 1) * LINE_FEE };
}

// Oyuncu karakterleri
export const AVATARS = ['🦊', '🐼', '🐸', '🐯', '🦁', '🐨', '🐙', '🦄', '🐧', '🐵', '🐰', '🐻', '🐶', '🐱', '🐲', '🦉', '🐢', '🦋', '🐝', '🦈', '🐳', '🦩', '🐺', '🦔', '🐮', '🐷', '🦒', '🐘', '🦜', '🐞'];
// harita renkleri: parlak ve birbirinden çok farklı
export const ROLE_COLOR = { uretici: '#22e06b', fabrika: '#ff3d8b' };
// frekans krizi bu turlarda 'Hesapla'dan önce kendiliğinden çıkar (sürpriz)
export const CRISIS_AT = { 5: true };
// her tur için karar süresi (saniye); süre bitince ya da herkes onaylayınca tur kendiliğinden hesaplanır
export const ROUND_SEC = 15;
// yer seçilen turlarda (1. tur ve taşınma turu) daha uzun süre
export const roundSec = r => (r === 1 || r === MOVE_ROUND ? 25 : ROUND_SEC);
