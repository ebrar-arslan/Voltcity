// Hesap motoru: DC-OPF ile ekonomik dağıtım (LP), LMP, darboğaz analizi,
// Newton-Raphson AC güç akışı ve orantılı paylaşım (Bialek) ile akış izleme.
import {
  BUSES, BUS_IDX, LINES, REGIONS, TECHS, SECTORS, BASE_MVA, PRICE_CAP, VOLL,
  HOURS, CRF_DAY, lineFeeFor, V_MIN, LOWV_PENALTY, Q_PAY, offerRange, FACTORY_BUDGET, MIN_SERVED, PRODUCER_BUDGET, UNSERVED_PENALTY, techMC, techCF,
} from './data.js';

const N = BUSES.length;

/* ------------------------------------------------------------------ LP --- */
// min c·x  s.t.  A x <= b,  0 <= x <= ub.  İki fazlı simpleks, Bland kuralı.
export function solveLP(c, A, b, ub) {
  const n = c.length;
  const rows = [], rhs = [];
  for (let i = 0; i < A.length; i++) { rows.push(A[i]); rhs.push(b[i]); }
  for (let j = 0; j < n; j++) if (isFinite(ub[j])) { const r = new Float64Array(n); r[j] = 1; rows.push(r); rhs.push(ub[j]); }
  const m = rows.length;
  // değişkenler: x (n), slack (m), yapay (m gerekenler için)
  const needArt = rhs.map(v => v < 0);
  const nArt = needArt.filter(Boolean).length;
  const W = n + m + nArt + 1;
  const T = [];
  const basis = new Int32Array(m);
  let a = 0;
  for (let i = 0; i < m; i++) {
    const row = new Float64Array(W);
    const s = rhs[i] < 0 ? -1 : 1;
    for (let j = 0; j < n; j++) row[j] = s * rows[i][j];
    row[n + i] = s;               // slack
    row[W - 1] = s * rhs[i];
    if (needArt[i]) { row[n + m + a] = 1; basis[i] = n + m + a; a++; }
    else basis[i] = n + i;
    T.push(row);
  }
  const EPS = 1e-9;
  function pivot(r, col) {
    const pr = T[r]; const pv = pr[col];
    for (let j = 0; j < W; j++) pr[j] /= pv;
    for (let i = 0; i < m; i++) if (i !== r) {
      const f = T[i][col]; if (Math.abs(f) < 1e-14) continue;
      const ri = T[i]; for (let j = 0; j < W; j++) ri[j] -= f * pr[j];
    }
    basis[r] = col;
  }
  function run(cost, allowed) {
    for (let it = 0; it < 5000; it++) {
      // azaltılmış maliyetler
      let enter = -1, best = -EPS;
      for (let j = 0; j < allowed; j++) {
        let rc = cost[j];
        for (let i = 0; i < m; i++) rc -= cost[basis[i]] * T[i][j];
        if (rc < best) { best = rc; enter = j; break; } // Bland: ilk negatif
      }
      if (enter < 0) return true;
      let leave = -1, ratio = Infinity;
      for (let i = 0; i < m; i++) {
        const v = T[i][enter];
        if (v > EPS) { const q = T[i][W - 1] / v; if (q < ratio - 1e-12 || (Math.abs(q - ratio) <= 1e-12 && basis[i] < basis[leave])) { ratio = q; leave = i; } }
      }
      if (leave < 0) return false; // sınırsız
      pivot(leave, enter);
    }
    return true;
  }
  if (nArt > 0) {
    const c1 = new Float64Array(W - 1); for (let j = n + m; j < W - 1; j++) c1[j] = 1;
    run(c1, W - 1);
    let inf = 0; for (let i = 0; i < m; i++) if (basis[i] >= n + m) inf += T[i][W - 1];
    if (inf > 1e-6) return null;
    // yapayları tabandan çıkar
    for (let i = 0; i < m; i++) if (basis[i] >= n + m) {
      for (let j = 0; j < n + m; j++) if (Math.abs(T[i][j]) > 1e-9) { pivot(i, j); break; }
    }
  }
  const c2 = new Float64Array(W - 1); for (let j = 0; j < n; j++) c2[j] = c[j];
  if (!run(c2, n + m)) return null;
  const x = new Float64Array(n);
  for (let i = 0; i < m; i++) if (basis[i] < n) x[basis[i]] = T[i][W - 1];
  let obj = 0; for (let j = 0; j < n; j++) obj += c[j] * x[j];
  return { x, obj };
}

/* ------------------------------------------------------------- Ağ -------- */
function networkScale(totalDemand) { return Math.max(0.35, totalDemand / 200); }

// Aktif topoloji: sadece oyuncuların seçtiği baralar ve iki ucu da aktif hatlar.
// Her ada (bağlı bileşen) kendi referans barasıyla ayrı dengelenir.
function topology(activeBus, out = new Set()) {
  const act = LINES.map(([f, t], l) => !out.has(l) && activeBus[BUS_IDX[f]] && activeBus[BUS_IDX[t]]);
  const comp = new Int32Array(N).fill(-1), comps = [];
  for (let s0 = 0; s0 < N; s0++) {
    if (!activeBus[s0] || comp[s0] >= 0) continue;
    const id = comps.length, list = [s0]; comp[s0] = id;
    for (let q = 0; q < list.length; q++) {
      const u = list[q];
      LINES.forEach(([f, t], l) => {
        if (!act[l]) return;
        const i = BUS_IDX[f], j = BUS_IDX[t];
        const v = i === u ? j : j === u ? i : -1;
        if (v >= 0 && comp[v] < 0) { comp[v] = id; list.push(v); }
      });
    }
    comps.push(list);
  }
  // B matrisi; her adanın ilk barası ve pasif baralar referans (topraklı)
  const isRef = new Array(N).fill(true);
  comps.forEach(c => c.slice(1).forEach(n => { isRef[n] = false; }));
  const idx = [], pos = new Int32Array(N).fill(-1);
  for (let n = 0; n < N; n++) if (!isRef[n]) { pos[n] = idx.length; idx.push(n); }
  const X = Array.from({ length: N }, () => new Float64Array(N));
  if (idx.length) {
    const Br = Array.from({ length: idx.length }, () => new Array(idx.length).fill(0));
    LINES.forEach(([f, t, , x], l) => {
      if (!act[l]) return;
      const i = pos[BUS_IDX[f]], j = pos[BUS_IDX[t]], y = 1 / x;
      if (i >= 0) Br[i][i] += y; if (j >= 0) Br[j][j] += y;
      if (i >= 0 && j >= 0) { Br[i][j] -= y; Br[j][i] -= y; }
    });
    const Xr = invert(Br);
    idx.forEach((n, a) => idx.forEach((m, b) => { X[n][m] = Xr[a][b]; }));
  }
  const ptdf = LINES.map(([f, t, , x], l) => {
    const row = new Float64Array(N);
    if (!act[l]) return row;
    const i = BUS_IDX[f], j = BUS_IDX[t];
    for (let k = 0; k < N; k++) row[k] = (X[i][k] - X[j][k]) / x;
    return row;
  });
  return { act, comp, comps, ptdf };
}
function invert(M) {
  const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const pv = A[c][c];
    for (let j = 0; j < 2 * n; j++) A[c][j] /= pv;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map(r => r.slice(n));
}
function solveLinear(A, b) {
  const n = b.length; const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-14) return null;
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j]; }
  }
  const x = new Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
  return x;
}

/* ------------------------------------------------------- DC-OPF ---------- */
// units: gens [{bus, pmax, cost}], flex [{bus, pmax, bid}], firm[N], limits[L]
function dcopf(topo, gens, flex, firm, limits, opts = {}) {
  const PTDF = topo.ptdf;
  const shedBus = []; for (let n = 0; n < N; n++) if (firm[n] > 1e-9) shedBus.push(n);
  const nv = gens.length + flex.length + shedBus.length;
  const c = new Float64Array(nv), ub = new Float64Array(nv), busOf = new Int32Array(nv), sign = new Float64Array(nv);
  let k = 0;
  gens.forEach((g, i) => { c[k] = g.cost + i * 1e-6; ub[k] = g.pmax; busOf[k] = BUS_IDX[g.bus]; sign[k] = 1; k++; });
  flex.forEach((f, i) => { c[k] = -f.bid - i * 1e-6; ub[k] = f.pmax; busOf[k] = BUS_IDX[f.bus]; sign[k] = -1; k++; });
  shedBus.forEach(n => { c[k] = PRICE_CAP; ub[k] = firm[n]; busOf[k] = n; sign[k] = 1; k++; });
  const A = [], b = [];
  // her ada için denge (eşitlik = iki eşitsizlik)
  topo.comps.forEach((cb, ci) => {
    let tot = 0; cb.forEach(n => { tot += firm[n]; });
    const bal = new Float64Array(nv); for (let j = 0; j < nv; j++) if (topo.comp[busOf[j]] === ci) bal[j] = sign[j];
    A.push(bal); b.push(tot);
    A.push(bal.map(v => -v)); b.push(-tot);
  });
  if (!opts.noLimits) {
    PTDF.forEach((row, l) => {
      if (!topo.act[l]) return;
      const r = new Float64Array(nv); for (let j = 0; j < nv; j++) r[j] = row[busOf[j]] * sign[j];
      let base = 0; for (let n = 0; n < N; n++) base += row[n] * firm[n];
      A.push(r); b.push(limits[l] + base);
      A.push(r.map(v => -v)); b.push(limits[l] - base);
    });
  }
  const sol = solveLP(c, A, b, ub);
  if (!sol) return null;
  const x = sol.x;
  const g = gens.map((_, i) => x[i]);
  const f = flex.map((_, i) => x[gens.length + i]);
  const shed = new Float64Array(N); shedBus.forEach((n, i) => { shed[n] = x[gens.length + flex.length + i]; });
  const inj = new Float64Array(N);
  gens.forEach((G, i) => { inj[BUS_IDX[G.bus]] += g[i]; });
  flex.forEach((F, i) => { inj[BUS_IDX[F.bus]] -= f[i]; });
  for (let n = 0; n < N; n++) inj[n] += shed[n] - firm[n];
  const flows = PTDF.map(row => row.reduce((s, v, n) => s + v * inj[n], 0));
  return { obj: sol.obj, g, f, shed, flows };
}

/* --------------------------------------------------------- AC PF --------- */
function acpf(topo, slacks, Pgen, Pload, Qload, isPV, S) {
  // Ybus (ölçeklenmiş: empedans / S)
  const G = Array.from({ length: N }, () => new Float64Array(N));
  const Bm = Array.from({ length: N }, () => new Float64Array(N));
  const lineY = LINES.map(([f, t, R, X, B], l) => {
    if (!topo.act[l]) return null;
    const r = R / S, x = X / S, d = r * r + x * x;
    const g = r / d, bb = -x / d, bsh = (B * S) / 2;
    const i = BUS_IDX[f], j = BUS_IDX[t];
    G[i][i] += g; G[j][j] += g; G[i][j] -= g; G[j][i] -= g;
    Bm[i][i] += bb + bsh; Bm[j][j] += bb + bsh; Bm[i][j] -= bb; Bm[j][i] -= bb;
    return { i, j, g, b: bb, bsh };
  });
  if (topo.comp[BUS_IDX[9]] >= 0) Bm[BUS_IDX[9]][BUS_IDX[9]] += 0.19 * S; // şönt kapasitör
  const V = new Float64Array(N).fill(1), th = new Float64Array(N);
  const isSlack = new Array(N).fill(false);
  for (let n = 0; n < N; n++) if (topo.comp[n] < 0) isSlack[n] = true;
  slacks.forEach(n => { isSlack[n] = true; V[n] = 1.05; });
  for (let n = 0; n < N; n++) if (!isSlack[n] && isPV[n]) V[n] = 1.03;
  const Psp = Pgen.map((p, n) => (p - Pload[n]) / BASE_MVA);
  const Qsp = Qload.map(q => -q / BASE_MVA);
  const pvq = [], pq = [];
  for (let n = 0; n < N; n++) { if (isSlack[n]) continue; pvq.push(n); if (!isPV[n]) pq.push(n); }
  let converged = false, iter = 0, mis = 0;
  const calc = () => {
    const P = new Float64Array(N), Q = new Float64Array(N);
    for (let i = 0; i < N; i++) for (let k = 0; k < N; k++) {
      if (!G[i][k] && !Bm[i][k]) continue;
      const d = th[i] - th[k], c = Math.cos(d), s = Math.sin(d);
      P[i] += V[i] * V[k] * (G[i][k] * c + Bm[i][k] * s);
      Q[i] += V[i] * V[k] * (G[i][k] * s - Bm[i][k] * c);
    }
    return { P, Q };
  };
  for (iter = 0; iter < 30; iter++) {
    const { P, Q } = calc();
    const dP = pvq.map(i => Psp[i] - P[i]), dQ = pq.map(i => Qsp[i] - Q[i]);
    const F = [...dP, ...dQ];
    mis = F.length ? Math.max(...F.map(Math.abs)) : 0;
    if (mis < 1e-6) { converged = true; break; }
    const nA = pvq.length, nV = pq.length, J = Array.from({ length: nA + nV }, () => new Array(nA + nV).fill(0));
    for (let a = 0; a < nA; a++) {
      const i = pvq[a];
      for (let bI = 0; bI < nA; bI++) {
        const k = pvq[bI];
        if (i === k) J[a][bI] = -Q[i] - Bm[i][i] * V[i] * V[i];
        else { const d = th[i] - th[k]; J[a][bI] = V[i] * V[k] * (G[i][k] * Math.sin(d) - Bm[i][k] * Math.cos(d)); }
      }
      for (let bI = 0; bI < nV; bI++) {
        const k = pq[bI];
        if (i === k) J[a][nA + bI] = P[i] / V[i] + G[i][i] * V[i];
        else { const d = th[i] - th[k]; J[a][nA + bI] = V[i] * (G[i][k] * Math.cos(d) + Bm[i][k] * Math.sin(d)); }
      }
    }
    for (let a = 0; a < nV; a++) {
      const i = pq[a];
      for (let bI = 0; bI < nA; bI++) {
        const k = pvq[bI];
        if (i === k) J[nA + a][bI] = P[i] - G[i][i] * V[i] * V[i];
        else { const d = th[i] - th[k]; J[nA + a][bI] = -V[i] * V[k] * (G[i][k] * Math.cos(d) + Bm[i][k] * Math.sin(d)); }
      }
      for (let bI = 0; bI < nV; bI++) {
        const k = pq[bI];
        if (i === k) J[nA + a][nA + bI] = Q[i] / V[i] - Bm[i][i] * V[i];
        else { const d = th[i] - th[k]; J[nA + a][nA + bI] = V[i] * (G[i][k] * Math.sin(d) - Bm[i][k] * Math.cos(d)); }
      }
    }
    const dx = solveLinear(J, F);
    if (!dx || dx.some(v => !isFinite(v))) break;
    pvq.forEach((i, a) => { th[i] += dx[a]; });
    pq.forEach((i, a) => { V[i] += dx[nA + a]; if (V[i] < 0.3) V[i] = 0.3; });
  }
  const { P, Q } = calc();
  const lines = lineY.map((Y) => {
    if (!Y) return { pij: 0, qij: 0, pji: 0, qji: 0, loss: 0, qloss: 0 };
    const { i, j, g, b, bsh } = Y;
    const flow = (a, c) => {
      const d = th[a] - th[c];
      const p = V[a] * V[a] * g - V[a] * V[c] * (g * Math.cos(d) + b * Math.sin(d));
      const q = -V[a] * V[a] * (b + bsh) - V[a] * V[c] * (g * Math.sin(d) - b * Math.cos(d));
      return [p * BASE_MVA, q * BASE_MVA];
    };
    const [pij, qij] = flow(i, j), [pji, qji] = flow(j, i);
    return { pij, qij, pji, qji, loss: pij + pji, qloss: qij + qji };
  });
  return {
    converged, iter, mismatch: mis, V: [...V], theta: [...th].map(t => t * 180 / Math.PI),
    Pinj: [...P].map(p => p * BASE_MVA), Qinj: [...Q].map(q => q * BASE_MVA), lines,
  };
}

/* ------------------------------------------------- Akış izleme ---------- */
// Bialek yukarı akış izleme: hangi bara üretimi hangi bara yüküne gidiyor.
function traceFlows(PG, PL, lineFlows) {
  // lineFlows: hat yönlü kayıpsız akış (pozitif: from->to)
  const Pt = new Float64Array(N);
  for (let n = 0; n < N; n++) Pt[n] = PG[n];
  LINES.forEach(([f, t], l) => {
    const fl = lineFlows[l];
    if (fl > 0) Pt[BUS_IDX[t]] += fl; else Pt[BUS_IDX[f]] += -fl;
  });
  const Au = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => (i === j ? 1 : 0)));
  LINES.forEach(([f, t], l) => {
    const fl = lineFlows[l]; const i = BUS_IDX[f], j = BUS_IDX[t];
    if (fl > 0 && Pt[i] > 1e-9) Au[j][i] -= fl / Pt[i];
    if (fl < 0 && Pt[j] > 1e-9) Au[i][j] -= -fl / Pt[j];
  });
  const inv = invert(Au);
  // M[gBus][lBus] = MW
  const M = Array.from({ length: N }, () => new Float64Array(N));
  for (let i = 0; i < N; i++) {
    if (PL[i] < 1e-9 || Pt[i] < 1e-9) continue;
    let tot = 0;
    const row = new Float64Array(N);
    for (let k = 0; k < N; k++) { row[k] = Math.max(0, inv[i][k] * PG[k]); tot += row[k]; }
    if (tot < 1e-9) continue;
    for (let k = 0; k < N; k++) M[k][i] = PL[i] * row[k] / tot;
  }
  return M;
}

/* ------------------------------------------------- Tur hesabı ----------- */
export function previewScale(players) {
  const d = players.filter(p => p.role === 'fabrika' && p.cfg).reduce((a, p) => a + p.cfg.mw, 0);
  return networkScale(d);
}
export function offerOf(cfg) {
  const R = offerRange(cfg.tech);
  const o = Number(cfg.offer);
  return isFinite(o) && o > 0 ? Math.min(R.hi, Math.max(R.lo, o)) : R.ref;
}
export function capexOf(cfg) {
  const reg = BUSES[BUS_IDX[cfg.bus]].region;
  return cfg.mw * TECHS[cfg.tech].capex * REGIONS[reg].land; // milyon TL
}
export function maxProducerMW(tech, bus) {
  const reg = BUSES[BUS_IDX[bus]].region;
  return Math.floor(PRODUCER_BUDGET / (TECHS[tech].capex * REGIONS[reg].land));
}

// players: [{id, name, role:'uretici'|'fabrika', cfg}]  -> sonuç nesnesi
export function runRound(players, opts = {}) {
  const prods = players.filter(p => p.role === 'uretici');
  const facts = players.filter(p => p.role === 'fabrika');
  const totalDemand = facts.reduce((a, p) => a + p.cfg.mw, 0);
  const S = networkScale(totalDemand);
  const limits = LINES.map(l => l[5] * S);
  const activeBus = new Array(N).fill(false);
  players.forEach(p => { if (p.cfg) activeBus[BUS_IDX[p.cfg.bus]] = true; });
  // kopuk adaları en kısa yoldan (boş bölgeler üzerinden) bağla
  const outLines = new Set(opts.outLines || []);
  let topo = topology(activeBus, outLines);
  const transit = [];
  for (let guard = 0; topo.comps.length > 1 && guard < N; guard++) {
    const start = topo.comps[0], par = new Int32Array(N).fill(-2), q = [...start];
    start.forEach(n => { par[n] = -1; });
    let hit = -1;
    for (let k = 0; k < q.length && hit < 0; k++) {
      const u = q[k];
      for (const [l, [f, t]] of LINES.entries()) {
        if (outLines.has(l)) continue;
        const i = BUS_IDX[f], j = BUS_IDX[t], v = i === u ? j : j === u ? i : -1;
        if (v < 0 || par[v] !== -2) continue;
        par[v] = u; q.push(v);
        if (activeBus[v] && topo.comp[v] !== 0) { hit = v; break; }
      }
    }
    if (hit < 0) break;
    for (let v = par[hit]; v >= 0 && par[v] !== -1; v = par[v]) { if (!activeBus[v]) { activeBus[v] = true; transit.push(BUSES[v].id); } }
    topo = topology(activeBus, outLines);
  }

  const gens = prods.map(p => {
    const reg = BUSES[BUS_IDX[p.cfg.bus]].region;
    const cf = techCF(p.cfg.tech, reg);
    const mw = Math.min(p.cfg.mw, maxProducerMW(p.cfg.tech, p.cfg.bus));
    return { bus: p.cfg.bus, pmax: mw * cf, cost: offerOf(p.cfg), mc: techMC(p.cfg.tech), mw, cf, id: p.id };
  });
  const firm = new Array(N).fill(0);
  const flex = [];
  facts.forEach(p => {
    const s = SECTORS[p.cfg.sector];
    firm[BUS_IDX[p.cfg.bus]] += p.cfg.mw * s.firm;
    if (s.firm < 1) flex.push({ bus: p.cfg.bus, pmax: p.cfg.mw * (1 - s.firm), bid: s.value, value: s.value, id: p.id });
  });

  const base = dcopf(topo, gens, flex, firm, limits);
  if (!base) return { error: 'Optimizasyon çözülemedi' };

  // LMP: her baraya 1 MW ek yük
  const lmp = BUSES.map((_, n) => {
    if (!activeBus[n]) return null;
    const fp = firm.slice(); fp[n] += 1;
    const r = dcopf(topo, gens, flex, fp, limits);
    return r ? Math.round(r.obj - base.obj) : null;
  });
  // darboğaz: bağlayıcı hatlar ve gölge fiyat
  const binding = [];
  base.flows.forEach((fl, l) => {
    if (Math.abs(fl) >= limits[l] - 1e-4) {
      const lp = limits.slice(); lp[l] += 1;
      const r = dcopf(topo, gens, flex, firm, lp);
      binding.push({ line: l, shadow: r ? Math.round(base.obj - r.obj) : 0 });
    }
  });
  binding.sort((a, b) => b.shadow - a.shadow);
  const free = dcopf(topo, gens, flex, firm, limits, { noLimits: true });
  const congestionCost = free ? Math.max(0, (base.obj - free.obj) * HOURS) : 0;

  // Merkezi optimum (dürüst teklifler): fiyat yerine gerçek marjinal maliyet ve katma değer
  const gensTrue = gens.map(g => ({ ...g, cost: g.mc }));
  const flexTrue = flex.map(f => ({ ...f, bid: f.value }));
  const opt = dcopf(topo, gensTrue, flexTrue, firm, limits);
  const welfareOf = (r) => {
    if (!r) return 0;
    let w = 0;
    gens.forEach((g, i) => { w -= g.mc * r.g[i]; });
    flex.forEach((f, i) => { w += f.value * r.f[i]; });
    r.shed.forEach(s => { w -= VOLL * s; });
    w += VOLL * totFirm; // kesilemez yükün değeri (sabit)
    return w * HOURS;
  };
  const totFirm = firm.reduce((a, v) => a + v, 0);
  const wAct = welfareOf(base), wOpt = welfareOf(opt);
  const optCost = opt ? gens.reduce((a, g, i) => a + g.mc * opt.g[i], 0) * HOURS : 0;

  // bara toplamları
  const Pgen = new Array(N).fill(0), Pload = new Array(N).fill(0), Qload = new Array(N).fill(0);
  gens.forEach((g, i) => { Pgen[BUS_IDX[g.bus]] += base.g[i]; });
  const served = {};
  facts.forEach(p => {
    const s = SECTORS[p.cfg.sector], n = BUS_IDX[p.cfg.bus];
    const shedFrac = firm[n] > 0 ? base.shed[n] / firm[n] : 0;
    const fi = flex.findIndex(f => f.id === p.id);
    const mw = p.cfg.mw * s.firm * (1 - shedFrac) + (fi >= 0 ? base.f[fi] : 0);
    served[p.id] = mw;
    Pload[n] += mw;
    Qload[n] += mw * Math.tan(Math.acos(s.pf));
  });
  // inverter tabanlı (rüzgâr/güneş) santraller birim güç faktörüyle çalışır; senkron santraller gerilim ayarlar
  const syncAt = new Array(N).fill(0);
  gens.forEach((g, i) => { if (!['ruzgar', 'gunes'].includes(prods.find(p => p.id === g.id).cfg.tech)) syncAt[BUS_IDX[g.bus]] += base.g[i]; });
  // tüm santraller gerilim ayarlar (modern evirgeçler de reaktif güç verir)
  const isPV = Pgen.map(p => p > 0.5);
  // her adada salınım barası: en çok senkron (yoksa toplam) üretimi olan bara
  const slacks = topo.comps.map(cb => cb.reduce((best, n) => {
    const k = syncAt[n] * 1e3 + Pgen[n], kb = syncAt[best] * 1e3 + Pgen[best];
    return k > kb ? n : best;
  }, cb[0]));
  let ac = acpf(topo, slacks, Pgen, Pload, Qload, isPV, S);
  if (!ac.converged) {
    // yakınsamazsa: DC sonuçlarıyla devam et (gerilim 1 pu varsayımı)
    ac = { converged: false, iter: ac.iter, V: new Array(N).fill(1), theta: new Array(N).fill(0),
      Pinj: Pgen.map((g, n) => g - Pload[n]), Qinj: Qload.map(q => -q),
      lines: base.flows.map(f => ({ pij: f, qij: 0, pji: -f, qji: 0, loss: 0, qloss: 0 })) };
  }
  const PgenSched = Pgen.slice(); // ekonomik dağıtımın (kayıpsız) planı
  slacks.forEach(n => { if (Pgen[n] > 1e-6 || Pload[n] > 1e-6) Pgen[n] = Math.max(0, ac.Pinj[n] + Pload[n]); }); // kayıplar dahil
  const avgFlows = ac.converged ? ac.lines.map(L => (L.pij - L.pji) / 2) : base.flows;
  const trace = traceFlows(Pgen, Pload, avgFlows);

  // oyuncu sonuçları
  const results = {};
  const prodGenAtBus = new Array(N).fill(0);
  gens.forEach((g, i) => { prodGenAtBus[BUS_IDX[g.bus]] += base.g[i]; });
  prods.forEach(p => {
    const i = gens.findIndex(g => g.id === p.id), g = gens[i], P = base.g[i];
    const n = BUS_IDX[g.bus], price = lmp[n] ?? 0;
    const lf = lineFeeFor('uretici', p.cfg.bus, players, p.id, [...outLines]);
    const revenue = P * price * HOURS, varCost = P * g.mc * HOURS, netFee = P * lf.fee * HOURS;
    // reaktif güç desteği: baradaki Q enjeksiyonunun bu santrale düşen payı (aktif güç oranında)
    const Qbus = ac.converged && Pgen[n] > 1e-6 ? Math.max(0, (ac.Qinj[n] || 0) + Qload[n]) : 0;
    const qOut = Pgen[n] > 1e-6 ? Qbus * P / Pgen[n] : 0, qPay = qOut * Q_PAY * HOURS;
    const fixed = capexOf({ ...p.cfg, mw: g.mw }) * 1e6 * CRF_DAY;
    // akış izleme: üretimin hangi fabrikalara gittiği
    const share = prodGenAtBus[n] > 1e-6 ? P / prodGenAtBus[n] : 0;
    const busGenTotal = Pgen[n];
    const sh = busGenTotal > 1e-6 ? P / busGenTotal : 0;
    const to = [];
    facts.forEach(f => {
      const ln = BUS_IDX[f.cfg.bus];
      if (Pload[ln] > 1e-6) { const mw = trace[n][ln] * sh * (served[f.id] / Pload[ln]); if (mw > 0.05) to.push({ id: f.id, mw }); }
    });
    to.sort((a, b) => b.mw - a.mw);
    results[p.id] = {
      isolated: !facts.some(f => topo.comp[BUS_IDX[f.cfg.bus]] === topo.comp[n]),
      role: 'uretici', P, avail: g.pmax, mw: g.mw, lmp: price, revenue, varCost, fixed,
      hops: lf.hops, lineFee: lf.fee, netFee,
      V: ac.V[n], qOut, qPay,
      profit: revenue - varCost - fixed - netFee + qPay, co2: P * TECHS[p.cfg.tech].co2 * HOURS,
      util: g.pmax > 0 ? P / g.pmax : 0, cf: g.cf, mc: g.mc, offer: g.cost, to, share,
    };
  });
  facts.forEach(p => {
    const n = BUS_IDX[p.cfg.bus], s = SECTORS[p.cfg.sector], price = lmp[n] ?? 0;
    const mw = served[p.id];
    const lf = lineFeeFor('fabrika', p.cfg.bus, players, p.id, [...outLines]);
    const bill = mw * price * HOURS, value = mw * s.value * HOURS, netFee = mw * lf.fee * HOURS;
    const penalty = Math.max(0, p.cfg.mw - mw) * UNSERVED_PENALTY * HOURS;
    const V = ac.V[n] ?? 1, vPen = V < V_MIN ? mw * HOURS * LOWV_PENALTY * (V_MIN - V) / 0.01 : 0;
    const from = [];
    const loadShare = Pload[n] > 1e-6 ? mw / Pload[n] : 0;
    prods.forEach(q => {
      const gn = BUS_IDX[q.cfg.bus];
      const r = results[q.id]; const busGen = Pgen[gn];
      if (busGen > 1e-6) { const v = trace[gn][n] * (r.P / busGen) * loadShare; if (v > 0.05) from.push({ id: q.id, mw: v }); }
    });
    from.sort((a, b) => b.mw - a.mw);
    results[p.id] = {
      isolated: !gens.some(g => topo.comp[BUS_IDX[g.bus]] === topo.comp[n] && g.pmax > 0.1),
      role: 'fabrika', served: mw, req: p.cfg.mw, ratio: mw / p.cfg.mw, lmp: price, bill, value,
      hops: lf.hops, lineFee: lf.fee, netFee,
      V, vPen,
      profit: value - bill - penalty - netFee - vPen, penalty, budget: FACTORY_BUDGET * 1e6, from,
    };
  });

  // eleme ve puan
  const norm = (arr, v) => { const mn = Math.min(...arr), mx = Math.max(...arr); return mx - mn < 1e-9 ? 0.5 : (v - mn) / (mx - mn); };
  const pProf = prods.map(p => results[p.id].profit), fProf = facts.map(p => results[p.id].profit);
  prods.forEach(p => {
    const r = results[p.id];
    r.fail = []; r.warn = [];
    if (r.P < 0.5) r.warn.push('Hiç elektrik satamadı');
    if (r.profit < 0) r.warn.push('Zarar etti');
    r.score = Math.round(100 * (0.45 * norm(pProf, r.profit) + 0.30 * r.util + 0.25 * (1 - TECHS[p.cfg.tech].co2 / 1.1)));
  });
  facts.forEach(p => {
    const r = results[p.id];
    r.fail = []; r.warn = [];
    if (r.ratio < MIN_SERVED) r.warn.push(`Yeterli enerji alamadı (%${Math.round(r.ratio * 100)})`);
    if (r.bill > r.budget) r.warn.push('Enerji bütçesini aştı (aşırı tüketim)');
    if (r.profit < 0) r.warn.push('Zarar etti');
    r.score = Math.round(100 * (0.45 * norm(fProf, r.profit) + 0.35 * Math.min(1, r.ratio) + 0.20 * Math.max(0, 1 - r.bill / r.budget)));
  });

  const lines = LINES.map((L, l) => {
    const a = ac.lines[l];
    const sFrom = Math.hypot(a.pij, a.qij), sTo = Math.hypot(a.pji, a.qji);
    const P = ac.converged ? (a.pij - a.pji) / 2 : base.flows[l];
    return {
      from: L[0], to: L[1], active: topo.act[l], fault: outLines.has(l), trafo: L[6] === 1, cable: L[6] === 2, limit: limits[l], dcFlow: base.flows[l],
      P, Pij: a.pij, Qij: a.qij, Pji: a.pji, Qji: a.qji, loss: a.loss, qloss: a.qloss,
      loading: topo.act[l] ? Math.max(sFrom, sTo) / limits[l] : 0, dcLoading: Math.abs(base.flows[l]) / limits[l],
      binding: binding.some(b => b.line === l), shadow: binding.find(b => b.line === l)?.shadow || 0,
    };
  });
  const buses = BUSES.map((B, n) => ({
    id: B.id, active: activeBus[n], island: topo.comp[n], V: ac.V[n], theta: ac.theta[n], P: ac.Pinj[n], Q: ac.Qinj[n],
    Pgen: Pgen[n], Pload: Pload[n], Qload: Qload[n], lmp: lmp[n], shed: base.shed[n],
    Qgen: ac.Qinj[n] + Qload[n],
  }));
  const totalLoss = ac.lines.reduce((s, l) => s + l.loss, 0);
  const unserved = facts.reduce((a, p) => a + Math.max(0, p.cfg.mw - served[p.id]), 0);
  const islands = topo.comps.length;
  const activeLines = topo.act.filter(Boolean).length;

  // Mühendis görünümü: plan (ED) ile fiziksel çalışma noktası (AC) karşılaştırması
  const slackSet = new Set(slacks.filter(n => PgenSched[n] > 1e-6 || Pload[n] > 1e-6));
  const genRows = gens.map((g, i) => {
    const n = BUS_IDX[g.bus], sched = base.g[i];
    let actual = sched;
    if (slackSet.has(n)) {
      const busSched = PgenSched[n];
      actual = busSched > 1e-6 ? sched + (Pgen[n] - busSched) * (sched / busSched) : Pgen[n] / Math.max(1, gens.filter(x => x.bus === g.bus).length);
    }
    const status = sched >= g.pmax - 0.01 ? 'max' : sched <= 0.01 ? 'off' : 'marginal';
    const p = prods.find(q => q.id === g.id);
    return { id: g.id, bus: g.bus, tech: p.cfg.tech, slack: slackSet.has(n), pmax: g.pmax, offer: g.cost, mc: g.mc, sched, actual, status, overMax: actual > g.pmax + 0.05 };
  });
  const sumSched = genRows.reduce((a, r) => a + r.sched, 0), sumActual = genRows.reduce((a, r) => a + r.actual, 0);
  const demandMW = Pload.reduce((a, v) => a + v, 0);
  const costSched = genRows.reduce((a, r) => a + r.mc * r.sched, 0), costActual = genRows.reduce((a, r) => a + r.mc * r.actual, 0);
  const violations = [];
  if (ac.converged) {
    buses.forEach(b => { if (!b.active) return; if (b.V < 0.95 - 1e-4) violations.push({ kind: 'vlow', bus: b.id, value: b.V }); else if (b.V > 1.05 + 1e-4) violations.push({ kind: 'vhigh', bus: b.id, value: b.V }); });
    lines.forEach((L, l) => { if (L.active && L.loading > 1 + 1e-3) violations.push({ kind: 'line', line: l, value: L.loading, mva: L.loading * L.limit, rating: L.limit }); });
    genRows.forEach(r => { if (r.overMax) violations.push({ kind: 'slack', bus: r.bus, id: r.id, value: r.actual, pmax: r.pmax }); });
  }
  const shedMW = base.shed.reduce((a, v) => a + v, 0);
  const status = shedMW > 0.05 ? 'infeasible' : !ac.converged ? 'diverged' : violations.length ? 'violation' : 'ok';
  const eng = { gens: genRows, sumSched, sumActual, demandMW, loss: totalLoss, costSched, costActual, violations, status, shedMW,
    converged: ac.converged, iter: ac.iter, mismatch: ac.mismatch, slackBuses: [...slackSet].map(n => BUSES[n].id) };
  return {
    eng,
    S, totalDemand, unserved, islands, activeLines, transit, totalLoss, converged: ac.converged, iter: ac.iter,
    lmp, binding, congestionCost, welfare: wAct, welfareOpt: wOpt,
    poa: wAct > 0 && wOpt > 0 ? wOpt / wAct : null, welfareLoss: Math.max(0, wOpt - wAct), optCost,
    lines, buses, results, trace,
  };
}
