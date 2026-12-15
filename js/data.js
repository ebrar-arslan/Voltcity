// Statik oyun verisi: IEEE 14 baralı sistem, hayali şehir "Voltaşehir" üzerine yerleştirildi.
export const BASE_MVA = 100;
export const PRICE_CAP = 3400;      // TL/MWh, azami uzlaştırma fiyatı (ithalat fiyatı)
export const VOLL = 8000;           // TL/MWh, zorunlu yük kesintisi maliyeti
export const CARBON_TAX = 1000;     // TL/tCO2
export const CRF_DAY = 0.06 / 365;  // yatırımın günlük sabit maliyete çevrilmesi
export const HOURS = 24;            // bir tur = temsili bir gün
export const PRODUCER_BUDGET = 3000;   // milyon TL yatırım bütçesi
export const FACTORY_BUDGET = 3.5;     // milyon TL / gün enerji bütçesi
export const MIN_SERVED = 0.6;         // fabrikanın hayatta kalması için asgari karşılanma oranı

export const REGIONS = {
  kiyi:   { name: 'Kıyı',          color: '#3f9fc4', land: 1.25, wind: 0.45, solar: 0.20, desc: 'Güçlü rüzgâr, pahalı arsa. Ulusal şebeke bağlantısı burada.' },
  sanayi: { name: 'Sanayi Bölgesi', color: '#b0703a', land: 1.15, wind: 0.20, solar: 0.18, desc: 'Yüksek talep, hatlar zaten dolu. Darboğaz riski yüksek.' },
  ova:    { name: 'Güney Ovası',    color: '#d9b53b', land: 0.85, wind: 0.25, solar: 0.30, desc: 'Bol güneş, ucuz arsa ama tek ve ince bir hatla bağlı.' },
  sehir:  { name: 'Şehir Merkezi',  color: '#8c7bb8', land: 1.35, wind: 0.15, solar: 0.17, desc: 'Arsa çok pahalı, tüketim merkezine yakın, kayıplar az.' },
  dag:    { name: 'Dağlar',         color: '#5f8a4e', land: 0.75, wind: 0.35, solar: 0.22, desc: 'Ucuz arsa, hidro imkânı, ama uzak: hatlar uzun ve kayıplı.' },
};

// x,z harita koordinatları (-50..50). Batı = deniz.
export const BUSES = [
  { id: 1,  name: 'Liman TM',        region: 'kiyi',   x: -40, z: -6,  load: [0, 0] },
  { id: 2,  name: 'Fener TM',        region: 'kiyi',   x: -30, z: -24, load: [21.7, 12.7] },
  { id: 3,  name: 'Döküm TM',        region: 'sanayi', x: -12, z: -40, load: [94.2, 19.0] },
  { id: 4,  name: 'OSB Merkez TM',   region: 'sanayi', x: -6,  z: -14, load: [47.8, -3.9] },
  { id: 5,  name: 'Sahil TM',        region: 'kiyi',   x: -27, z: 8,   load: [7.6, 1.6] },
  { id: 6,  name: 'Çarşı TM',        region: 'sehir',  x: -6,  z: 16,  load: [11.2, 7.5] },
  { id: 7,  name: 'Kavşak Trafo',    region: 'sanayi', x: 8,   z: -4,  load: [0, 0] },
  { id: 8,  name: 'Ova GES Trafo',   region: 'ova',    x: -6,  z: 42,  load: [0, 0] },
  { id: 9,  name: 'Rafineri TM',     region: 'sanayi', x: 20,  z: -16, load: [29.5, 16.6] },
  { id: 10, name: 'Üniversite TM',   region: 'sehir',  x: 22,  z: 6,   load: [9.0, 5.8] },
  { id: 11, name: 'Meydan TM',       region: 'sehir',  x: 9,   z: 20,  load: [3.5, 1.8] },
  { id: 12, name: 'Yayla TM',        region: 'dag',    x: 18,  z: 40,  load: [6.1, 1.6] },
  { id: 13, name: 'Zirve TM',        region: 'dag',    x: 34,  z: 26,  load: [13.5, 5.8] },
  { id: 14, name: 'Geçit TM',        region: 'dag',    x: 40,  z: -4,  load: [14.9, 5.0] },
];
export const BUS_IDX = Object.fromEntries(BUSES.map((b, i) => [b.id, i]));

// from, to, R, X, B (pu), temel kapasite MW, trafo mu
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
];

// Üretim teknolojileri. capex: milyon TL/MW, fuel: TL/MWh, co2: t/MWh
export const TECHS = {
  ruzgar:  { name: 'Rüzgâr',        icon: '🌬️', capex: 48, fuel: 80,   co2: 0,    avail: null,  color: '#e8f1f5', note: 'Yakıt yok, üretim bölgenin rüzgârına bağlı.' },
  gunes:   { name: 'Güneş (GES)',   icon: '☀️', capex: 26, fuel: 40,   co2: 0,    avail: null,  color: '#2b4c7e', note: 'Ucuz kurulum, ova en verimli bölge.' },
  dogalgaz:{ name: 'Doğalgaz',      icon: '🔥', capex: 36, fuel: 2450, co2: 0.37, avail: 0.92,  color: '#c9c9c9', note: 'Esnek ve güvenilir, yakıt pahalı.' },
  komur:   { name: 'Kömür (linyit)',icon: '⛏️', capex: 70, fuel: 1150, co2: 1.10, avail: 0.85,  color: '#555555', note: 'Ucuz yakıt, yüksek karbon vergisi.' },
  hidro:   { name: 'Hidroelektrik', icon: '💧', capex: 60, fuel: 60,   co2: 0,    avail: 0.50,  color: '#7fb3d5', note: 'Sadece Dağlar bölgesinde kurulabilir.', only: 'dag' },
};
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
  otomotiv: { name: 'Otomotiv',          icon: '🚗', firm: 0.60, pf: 0.90, value: 7500, color: '#d64545', note: 'Montaj hattı vardiyalı, kısmen esnek.' },
  kimya:    { name: 'Kimya',             icon: '⚗️', firm: 1.00, pf: 0.85, value: 6500, color: '#7c3aed', note: 'Reaktörler durmaz: yükün tamamı kesilemez.' },
  rayli:    { name: 'Raylı Sistemler',   icon: '🚆', firm: 0.70, pf: 0.88, value: 6000, color: '#0f766e', note: 'Test hatları ve kaynak atölyeleri.' },
  tekstil:  { name: 'Tekstil',           icon: '🧵', firm: 0.30, pf: 0.92, value: 5000, color: '#db2777', note: 'Çok esnek: pahalı saatlerde üretimi kaydırabilir.' },
  gida:     { name: 'Gıda (soğuk zincir)',icon: '🧊', firm: 0.90, pf: 0.90, value: 7000, color: '#2563eb', note: 'Soğutma kesilemez, bozulma riski.' },
  celik:    { name: 'Çelik (ark ocağı)', icon: '🏗️', firm: 0.50, pf: 0.80, value: 5500, color: '#6b7280', note: 'Çok yüksek güç, reaktif güç ihtiyacı fazla.' },
};

export const LIMITS = {
  producerMW: [20, 80], factoryMW: [10, 50],
  offer: [0, PRICE_CAP],        // üretici teklif fiyatı
  bid: [500, 6000],             // fabrikanın esnek yük için ödemeye razı olduğu fiyat
};

export const ROUND_INFO = {
  1: { title: '1. Tur — Antrenman', desc: 'Eleme yok. Sonuçları gör, sonra her şeyi değiştirebilirsin.' },
  2: { title: '2. Tur — Eleme Turu', desc: 'Yeterli enerji alamayan / bütçeyi aşan fabrikalar ve hiç satamayan / zarar eden üreticiler elenir.' },
  3: { title: '3. Tur — Final', desc: 'Tesisler kuruldu: yer ve teknoloji sabit. Sadece kapasite ve fiyatla dengeyi kurun.' },
};
