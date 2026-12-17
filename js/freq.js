// Frekans krizi: tek baralı salınım denklemi (sistem tabanında, pu)
//   2H · dΔf/dt = P_oto + P_rezerv + P_atılan − P_kayıp − D · Δf
// P_oto: kalan klasik ünitelerin hız regülatörü (droop R, gecikme Tg, sınırlı kapasite)
// P_rezerv: oyuncuların telefondan verdiği rezerv (rampa ile devreye girer)
// P_atılan: frekans altı yük atma (UFLS) kademeleri
export const F0 = 50;
export const CRISIS = {
  H: 5,            // s, sistem eylemsizlik sabiti
  D: 1.5,          // pu/pu, yük sönümü
  R: 0.05,         // hız regülatörü eğimi (droop)
  Tg: 2.0,         // s, regülatör gecikmesi
  autoMax: 0.04,   // pu, otomatik primer rezervin üst sınırı
  ramp: 1.2,       // s, oyuncu rezervinin tam devreye girme süresi (sim zamanı)
  slow: 5,         // ağır çekim çarpanı (gerçek saniye / sim saniyesi)
  simDur: 5,       // s, sim süresi
  headroom: 0.3,   // oyuncu kapasitesinin rezerv için ayrılabilen kısmı
  taps: 3,         // rezerv kaç parçada verilir
  ufls: [          // Hz eşiği ve atılan yük (pu)
    { f: 49.0, shed: 0.10 },
    { f: 48.8, shed: 0.10 },
    { f: 48.6, shed: 0.10 },
  ],
  uflsDelay: 0.15, // s, röle gecikmesi
  lossMin: 0.12, lossMax: 0.2, // kayıp, talebin bu aralığında tutulur
  payPerMW: 0.06,  // M TL, verilen her MW rezerv için
  fastBonus: 0.6,  // M TL, ilk 3 sn içinde tepki verene (3-5 sn: yarısı)
  shedPenalty: 0.5, // M TL, yükü atılan fabrikanın üretim kaybı
  drPerMW: 0.05,   // M TL, gönüllü yük atan fabrikaya MW başına teşvik
  drFast: 0.3,     // M TL, ilk 5 sn içinde gönüllü yük atana
};

// Kriz simülatörü. demandMW: sistem talebi, lossMW: düşen santralin gücü
export function makeCrisis(demandMW, lossMW, C = CRISIS) {
  const S = Math.max(1, demandMW);
  const loss = Math.min(C.lossMax, Math.max(C.lossMin, lossMW / S));
  const s = {
    t: 0, df: 0, auto: 0, res: 0, resTarget: 0, shed: 0, stage: 0, pend: [], nadir: F0, rocof0: 0,
    loss, lossMW: loss * S, S, hist: [],
    get f() { return F0 * (1 + this.df); },
  };
  s.rocof0 = -loss / (2 * C.H) * F0;
  s.step = (dt, resMW) => {
    // yük atıldıysa açık küçülür: fazla rezerv frekansı 50 Hz'in üstüne itmesin
    s.resTarget = Math.min(Math.max(0, resMW) / S, Math.max(0, s.loss - s.shed));
    const n = Math.max(1, Math.ceil(dt / 0.005)), h = dt / n;
    for (let i = 0; i < n; i++) {
      // regülatör: birinci dereceden gecikme, sınırlı
      const autoT = Math.min(C.autoMax, Math.max(0, -s.df / C.R));
      s.auto += (autoT - s.auto) * h / C.Tg;
      // oyuncu rezervi: rampa
      const rr = h / C.ramp * Math.max(s.resTarget, 0.02);
      s.res = s.res < s.resTarget ? Math.min(s.resTarget, s.res + rr) : Math.max(s.resTarget, s.res - rr);
      // yük atma
      const f = F0 * (1 + s.df);
      while (s.stage < C.ufls.length && f <= C.ufls[s.stage].f) { s.pend.push({ at: s.t + C.uflsDelay, k: s.stage }); s.stage++; }
      s.pend = s.pend.filter(p => { if (s.t >= p.at) { s.shed += C.ufls[p.k].shed; s.onShed?.(p.k); return false; } return true; });
      const acc = (s.auto + s.res + s.shed - s.loss - C.D * s.df) / (2 * C.H);
      s.df += acc * h;
      s.t += h;
      s.nadir = Math.min(s.nadir, F0 * (1 + s.df));
    }
    s.hist.push([s.t, s.f]);
    return s;
  };
  return s;
}
