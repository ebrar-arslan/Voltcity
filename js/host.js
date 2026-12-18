// Sunucu (projeksiyon) ekranı: oyunun tek yetkili kaynağı
import { LOC, langToggleHtml, bindLangToggle } from './i18n.js';
import { createMap } from './map3d.js';
import { runRound, previewScale, maxProducerMW, offerOf } from './engine.js';
import { connect, BROKERS } from './net.js';
import { botConfig } from './bots.js';
import { makeCrisis, CRISIS as KC } from './freq.js';
import { buildCrisisOverlay, alarm, clunk, chime } from './crisis.js';
import { ROUND_INFO, BASE_MVA, LIMITS, PRICE_CAP, FACTORY_BUDGET, allowedAt, slotOf, offerRange, AVATARS, LAST_ROUND, MOVE_ROUND, busLockedAt, typeLockedAt, FAULTS_AT, CRISIS_AT, ROUND_SEC, roundSec, START_CASH, PERIOD_DAYS, landCost } from './data.js';
import {
  $, esc, tl, mtl, f1, f3, pct, busName, lineName, typeLabel, roleLabel, rows, KV,
  BUSES, BUS_IDX, REGIONS, TECHS, SECTORS, LINES, techMC, techCF,
} from './common.js';

const KEY = 'ee303grid-host';
let pendingOut = new Set(); // yıkım sahnesi bitene kadar ayakta görünür
const dn = p => `${p.avatar ? p.avatar + ' ' : ''}${p.name}`;
const BOT_NAMES = ['Ayşe', 'Mehmet', 'Zeynep', 'Can', 'Elif', 'Burak', 'Deniz', 'Selin', 'Emre', 'Ece', 'Kerem', 'Defne', 'Mert', 'İrem', 'Onur', 'Naz', 'Arda', 'Duru', 'Tolga', 'Yağmur', 'Kaan', 'Ada', 'Efe', 'Lara', 'Barış', 'Melis', 'Umut', 'Cansu', 'Ozan', 'Pelin'];

export function startHost({ solo = false } = {}) {
  document.body.className = 'host';
  let showStrip = localStorage.getItem('ee303grid-strip') === '1';
  const applyStrip = () => document.body.classList.toggle('nostrip', !showStrip);
  applyStrip();
  document.body.innerHTML = HOST_HTML;
  let S = null;
  try { S = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
  if (!S || S.v !== 4 || (S.solo !== solo)) S = freshState(solo);
  if (S.phase === 'crisis') { S.phase = S.crisisPrev || 'setup'; S.crisis = null; }
  let net = null, netStatus = solo ? 'solo' : 'connecting';
  let tab = 'players', selected = null, res = S.lastRes || null;

  const map = createMap($('#map'), { onPick: u => { selected = u; renderDetails(); } });
  document.querySelectorAll('#views [data-v]').forEach(b => b.onclick = () => { map.autoRotate(false); map.view(b.dataset.v); });

  function freshState(solo) {
    const code = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPRSTUVYZ'[Math.floor(Math.random() * 21)]).join('');
    return { v: 4, solo, room: code, broker: 0, phase: 'lobby', round: 0, players: {}, order: [], hist: {}, lastRes: null, podium: null, created: Date.now() };
  }
  const save = () => { S.lastRes = res; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  const list = () => S.order.map(id => S.players[id]).filter(Boolean);
  const cashOf = p => (p.cash ?? START_CASH);
  const mm = v => `${(v ?? 0).toLocaleString(LOC, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} M TL`;
  const active = () => list().filter(p => !p.out);

  /* ------------------------------------------------ ağ */
  function startNet(idx = S.broker) {
    if (solo) return;
    netStatus = 'connecting'; renderTop();
    let ok = false;
    net?.end();
    net = connect(idx, {
      subs: [S.room + '/up'],
      onStatus: st => {
        if (st === 'ok') { ok = true; S.broker = idx; netStatus = 'ok'; save(); publish(true); renderAll(); }
        else if (ok) { netStatus = st; renderTop(); }
      },
      onMessage: (topic, d) => handleUp(d),
    });
    setTimeout(() => { if (!ok) { const nx = (idx + 1) % BROKERS.length; toast(`Sunucu ${idx + 1} yanıt vermedi, ${nx + 1}. sunucu deneniyor…`); startNet(nx); } }, 7000);
  }
  let pubTimer = null, localTimer = null, phoneFrame = null;
  // solo prova: aynı sayfada bir oyuncu telefonu (iframe)
  const sendLocal = () => phoneFrame?.contentWindow?.postMessage({ ee303: 'st', data: { ...publicState(), room: 'SOLO' } }, '*');
  window.addEventListener('message', e => {
    if (!phoneFrame || e.source !== phoneFrame.contentWindow) return;
    if (e.data?.ee303 === 'up' && e.data.data) handleUp(e.data.data);
    if (e.data?.ee303 === 'hello') sendLocal();
  });
  function togglePhone() {
    const box = $('#phonebox');
    if (phoneFrame) { box.className = 'phonebox' + (box.classList.contains('min') ? '' : ' min'); return; }
    box.className = 'phonebox';
    box.innerHTML = `<div class="pbar"><b>📱 Senin telefonun</b><button id="pMin">_</button></div><iframe title="Oyuncu telefonu"></iframe>`;
    phoneFrame = box.querySelector('iframe');
    phoneFrame.src = location.pathname + '#oyuncu';
    $('#pMin').onclick = () => box.classList.toggle('min');
    renderPanel();
  }
  function publish(now = false) {
    save();
    if (phoneFrame) { clearTimeout(localTimer); localTimer = setTimeout(sendLocal, now ? 0 : 120); }
    if (solo || !net) return;
    clearTimeout(pubTimer);
    pubTimer = setTimeout(() => net.pub(S.room + '/st', publicState(), true), now ? 0 : 250);
  }
  setInterval(() => { if (net && netStatus === 'ok') net.pub(S.room + '/st', publicState(), true); }, 15000);
  const R = (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
  function publicState() {
    const out = {
      room: S.room, phase: S.phase, round: S.round, t: Date.now(),
      players: list().map(p => ({ id: p.id, name: p.name, avatar: p.avatar, role: p.role, cfg: p.cfg, ok: p.ok, out: p.out, why: p.why, outRound: p.outRound, bot: p.bot, auto: p.auto, cash: cashOf(p), ledger: p.ledger || [] })),
      podium: S.podium, scale: previewScale(active()), faults: S.faults || [], crisis: S.crisis || null, deadlineIn: S.phase === 'setup' && S.deadline ? Math.max(0, S.deadline - Date.now()) : null, ready: [active().filter(p => p.ok).length, active().length],
    };
    if (res && S.phase !== 'setup') {
      out.sys = {
        lmp: res.lmp, binding: res.binding, cong: res.congestionCost, loss: res.totalLoss, S: res.S, uns: res.unserved,
        wl: res.welfareLoss, optCost: res.optCost,
        lines: res.lines.map(l => ({ P: l.P, loading: l.loading, limit: l.limit, binding: l.binding, active: l.active })),
      };
      out.res = {};
      for (const [id, r] of Object.entries(res.results)) {
        const c = { ...r };
        if (c.to) c.to = c.to.slice(0, 5); if (c.from) c.from = c.from.slice(0, 5);
        out.res[id] = c;
      }
    }
    return JSON.parse(JSON.stringify(out, R));
  }

  function handleUp(d) {
    const pid = typeof d.pid === 'string' ? d.pid.slice(0, 24) : null;
    if (!pid) return;
    if (d.t === 'join') {
      const name = String(d.name || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 16) || 'Oyuncu';
      let p = S.players[pid];
      if (!p) {
        if (S.round >= 2) return; // eleme sonrası katılım yok
        if (list().length >= BUSES.length) {
          // harita dolu: gerçek oyuncuya yer açmak için bir botu çıkar
          const bot = list().reverse().find(q => q.bot);
          if (!bot) return;
          delete S.players[bot.id]; S.order = S.order.filter(x => x !== bot.id);
        }
        p = S.players[pid] = { id: pid, name: uniqueName(name, pid), avatar: AVATARS.includes(d.avatar) ? d.avatar : AVATARS[0], role: assignRole(), cfg: null, ok: false, out: false, bot: false, joined: Date.now(), cash: START_CASH, ledger: [] };
        S.order.push(pid);
        toast(`${dn(p)} katıldı (${roleLabel(p.role)})`);
        renderAll();
      } else if (p.name !== name && S.phase === 'lobby') { p.name = uniqueName(name, pid); renderAll(); }
      if (p && AVATARS.includes(d.avatar) && p.avatar !== d.avatar) { p.avatar = d.avatar; renderAll(); }
      p.seen = Date.now();
      publish();
    } else if (d.t === 'cfg') {
      const p = S.players[pid];
      if (!p || p.out || S.phase !== 'setup') return;
      const cfg = validCfg(p, d.cfg);
      if (!cfg) return;
      p.cfg = cfg; p.ok = !!d.ok; p.auto = false; p.seen = Date.now();
      renderAll(); publish();
    } else if (d.t === 'res') {
      crisisTap(pid, Number(d.n));
    } else if (d.t === 'dr') {
      crisisDR(pid);
    } else if (d.t === 'ping') {
      const p = S.players[pid];
      if (!p?.cfg) return;
      const now = Date.now(); if (p.pingAt && now - p.pingAt < 3000) return; p.pingAt = now;
      map.ping(pid); toast(`📍 ${p.name} burada`);
    }
  }
  function uniqueName(name, pid) {
    let n = name, k = 2;
    while (list().some(p => p.id !== pid && p.name.toLocaleLowerCase('tr') === n.toLocaleLowerCase('tr'))) n = `${name} ${k++}`;
    return n;
  }
  function assignRole() {
    // arsa sayısına göre: 15 üretici, 12 fabrika arsası
    const ps = list(); const prod = ps.filter(p => p.role === 'uretici').length, fac = ps.length - prod;
    const slotsP = BUSES.filter(b => slotOf(b.id) === 'uretici').length, slotsF = BUSES.length - slotsP;
    if (prod >= slotsP && fac < slotsF) return 'fabrika';
    if (fac >= slotsF && prod < slotsP) return 'uretici';
    const frac = ps.length ? prod / ps.length : 0.5;
    return Math.random() < (frac < slotsP / BUSES.length ? 0.75 : 0.25) ? 'uretici' : 'fabrika';
  }
  // her bölgeye tek oyuncu: başkasının tuttuğu baralar
  function takenBy(p) { return new Set(list().filter(q => q.id !== p.id && q.cfg?.bus && !q.out).map(q => q.cfg.bus)); }
  function validCfg(p, c) {
    if (!c || typeof c !== 'object') return null;
    const bus = Number(c.bus); if (!BUS_IDX.hasOwnProperty(bus)) return null;
    const clamp = (v, [a, b]) => Math.min(b, Math.max(a, Number(v) || a));
    const prev = p.cfg;
    if (p.role === 'uretici') {
      if (!TECHS[c.tech]) return null;
      const out = { tech: c.tech, bus, mw: Math.round(clamp(c.mw, LIMITS.producerMW)) };
      // yer ilk turdan sonra sabit; teknoloji finalde sabit
      if (busLockedAt(S.round) && prev) out.bus = prev.bus;
      else if (takenBy(p).has(out.bus)) return null;
      if (typeLockedAt(S.round) && prev) out.tech = prev.tech;
      if (!allowedAt('uretici', out.tech, out.bus)) { if (prev && !typeLockedAt(S.round)) out.tech = prev.tech; if (!allowedAt('uretici', out.tech, out.bus)) return null; }
      out.mw = Math.min(out.mw, maxProducerMW(out.tech, out.bus));
      out.offer = offerOf({ tech: out.tech, offer: c.offer });
      return out;
    }
    if (!SECTORS[c.sector]) return null;
    const out = { sector: c.sector, bus, mw: Math.round(clamp(c.mw, LIMITS.factoryMW)) };
    if (busLockedAt(S.round) && prev) out.bus = prev.bus;
    else if (takenBy(p).has(out.bus)) return null;
    if (typeLockedAt(S.round) && prev) out.sector = prev.sector;
    if (!allowedAt('fabrika', out.sector, out.bus)) { if (prev && !typeLockedAt(S.round)) out.sector = prev.sector; if (!allowedAt('fabrika', out.sector, out.bus)) return null; }
    return out;
  }

  /* ------------------------------------------------ oyun akışı */
  function addBots(n) {
    n = Math.min(n, BUSES.length - list().length);
    if (n <= 0) { toast(`Harita dolu: ${BUSES.length} arsanın hepsi kapıldı`); return; }
    for (let i = 0; i < n; i++) {
      const id = 'bot' + Math.random().toString(36).slice(2, 8);
      const used = new Set(list().map(p => p.name));
      let nm = BOT_NAMES.find(x => !used.has(x)) || ('Bot' + i);
      const usedA = new Set(list().map(p => p.avatar));
      const freeA = AVATARS.filter(a => !usedA.has(a));
      const avatar = (freeA.length ? freeA : AVATARS)[Math.floor(Math.random() * (freeA.length || AVATARS.length))];
      const p = { id, name: nm, avatar, role: assignRole(), cfg: null, ok: false, out: false, bot: true, cash: START_CASH, ledger: [] };
      S.players[id] = p; S.order.push(id);
      if (S.phase === 'setup') { p.cfg = botConfig(p.role, undefined, undefined, takenBy(p)); p.ok = true; }
    }
    renderAll(); publish();
  }
  function startRound(n) {
    S.round = n; S.phase = 'setup'; res = null; S.podium = null;
    S.deadline = S.timer === false ? null : Date.now() + roundSec(n) * 1000; allOkAt = 0;
    S.faults = pickFaults(FAULTS_AT[n] || 0);
    map.setFaults(S.faults);
    active().forEach(p => {
      p.ok = false; p.auto = false;
      if (p.bot) { p.cfg = botAdjust(p); p.ok = true; }
    });
    map.setResults(null);
    toast(ROUND_INFO[n].title + ' başladı');
    if (S.faults.length) setTimeout(() => { toast(`⚡ ARIZA: ${S.faults.map(l => lineName(l)).join(', ')} bu tur devre dışı!`, 'bad'); map.focus('line', S.faults[0]); }, 900);
    renderAll(); publish(true);
  }
  // rastgele hat arızası: tüm şebeke bağlı kalacak şekilde seçilir (oyun asla kopmaz)
  function pickFaults(k) {
    if (!k) return [];
    const connected = out => {
      const seen = new Set([BUSES[0].id]), q = [BUSES[0].id];
      while (q.length) { const u = q.pop(); LINES.forEach(([f, t], l) => { if (out.has(l)) return; const v = f === u ? t : t === u ? f : null; if (v != null && !seen.has(v)) { seen.add(v); q.push(v); } }); }
      return seen.size === BUSES.length;
    };
    // tercihen oyuncuların kullandığı hatlar (iki ucu dolu)
    const used = new Set(list().filter(p => p.cfg && !p.out).map(p => p.cfg.bus));
    const pref = LINES.map((L, l) => l).filter(l => used.has(LINES[l][0]) && used.has(LINES[l][1]));
    const pool = [...pref.sort(() => Math.random() - 0.5), ...LINES.map((L, l) => l).sort(() => Math.random() - 0.5)];
    const out = new Set();
    for (const l of pool) { if (out.size >= k) break; if (out.has(l)) continue; out.add(l); if (!connected(out)) out.delete(l); }
    return [...out];
  }
  function botAdjust(p) {
    const prevR = S.hist[S.round - 1]?.[p.id];
    if (!p.cfg) return botConfig(p.role, undefined, undefined, takenBy(p));
    const c = { ...p.cfg };
    if (S.round === MOVE_ROUND && prevR && prevR.profit < 0 && Math.random() < 0.6) {
      // zarar eden bot taşınmayı dener
      const moved = botConfig(p.role, undefined, { tech: c.tech, sector: c.sector }, takenBy(p));
      return { ...moved, tech: c.tech, sector: c.sector };
    }
    if (S.round === LAST_ROUND) {
      if (p.role === 'uretici') { if (prevR?.warn?.length) c.mw = Math.max(20, c.mw - 10); }
      else if (prevR?.warn?.length) c.mw = Math.max(10, c.mw - 8);
      return c;
    }
    const fresh = { ...botConfig(p.role, undefined, { bus: c.bus, tech: c.tech, sector: c.sector }) };
    if (prevR && (prevR.fail?.length || prevR.warn?.length)) return Math.random() < 0.5 ? fresh : { ...c, mw: Math.max(p.role === 'uretici' ? 20 : 10, c.mw - 10) };
    return Math.random() < 0.3 ? fresh : c;
  }
  /* ------------------------------------------------ frekans krizi */
  let kr = null; // canlı kriz
  function sendKr(final = false) {
    if (!kr) return;
    const s = kr.sim;
    const msg = { room: S.room, f: +s.f.toFixed(3), t: +s.t.toFixed(2), dur: KC.simDur, nadir: +s.nadir.toFixed(3), stage: s.stage, open: kr.open,
      need: +kr.need().toFixed(1), res: Object.fromEntries(Object.entries(kr.res).map(([k, v]) => [k, +v.toFixed(1)])), dr: Object.fromEntries(Object.entries(kr.dr).map(([k, v]) => [k, +v.toFixed(1)])), shed: kr.shed, done: final, pay: final ? kr.pay : null, sum: final ? kr.sum : null };
    if (phoneFrame) phoneFrame.contentWindow?.postMessage({ ee303: 'kr', data: { ...msg, room: 'SOLO' } }, '*');
    if (!solo && net) net.pub(S.room + '/kr', msg);
  }
  function crisisTap(pid, n) {
    const p = S.players[pid];
    if (!kr || !kr.open || !p || p.out || p.role !== 'uretici' || pid === kr.trip || !kr.head[pid]) return;
    n = Math.floor(n); if (!(n >= 1 && n <= KC.taps) || n <= (kr.taps[pid] || 0)) return;
    const want = kr.head[pid] / KC.taps * (n - (kr.taps[pid] || 0));
    const got = Math.min(want, kr.need());
    kr.taps[pid] = n;
    if (got <= 0.05) return;
    const sec = (performance.now() - kr.t0) / 1000;
    if (kr.first[pid] == null) kr.first[pid] = sec;
    kr.res[pid] = (kr.res[pid] || 0) + got;
    kr.feed.push({ key: pid + ':' + n, name: p.name, avatar: p.avatar, mw: got, sec });
    sendKr();
  }
  // talep tarafı katılımı: fabrika kesilebilir yükünü gönüllü kapatır
  function crisisDR(pid) {
    const p = S.players[pid];
    if (!kr || !kr.open || !p || p.out || p.role !== 'fabrika' || !kr.drHead[pid] || kr.dr[pid] != null || kr.shed.includes(pid)) return;
    const got = Math.min(kr.drHead[pid], kr.need());
    if (got <= 0.05) return;
    const sec = (performance.now() - kr.t0) / 1000;
    kr.dr[pid] = got; kr.first[pid] = sec;
    const i = kr.order.findIndex(f => f.id === pid); if (i >= 0) kr.order.splice(i, 1); // gönüllü atan röleyle kesilmez
    kr.feed.push({ key: pid + ':dr', name: p.name, avatar: p.avatar, mw: got, sec, dr: true });
    sendKr();
  }
  const supplied = () => Object.values(kr.res).reduce((a, v) => a + v, 0) + Object.values(kr.dr).reduce((a, v) => a + v, 0);
  async function runCrisis(ps) {
    if (kr) return;
    const prods = ps.filter(p => p.role === 'uretici' && p.cfg?.mw), facs = ps.filter(p => p.role === 'fabrika' && p.cfg?.mw);
    if (prods.length < 2 || !facs.length) { toast('Frekans krizi için en az 2 üretici ve 1 fabrika gerekli', 'bad'); return; }
    const demand = facs.reduce((a, p) => a + p.cfg.mw, 0);
    // düşen santral: en büyük üç santralden biri
    const big = [...prods].sort((a, b) => b.cfg.mw - a.cfg.mw).slice(0, 3);
    const trip = big[Math.floor(Math.random() * big.length)];
    const sim = makeCrisis(demand, trip.cfg.mw);
    // yük atma sırası: fabrikalar karışık sırayla, her kademe talebin ~%10'u
    const order = [...facs].sort(() => Math.random() - 0.5);
    const head = {}; prods.forEach(p => { if (p !== trip) head[p.id] = p.cfg.mw * KC.headroom; });
    const drHead = {}; facs.forEach(f => { const v = f.cfg.mw * (1 - SECTORS[f.cfg.sector].firm); if (v > 0.5) drHead[f.id] = v; });
    kr = { trip: trip.id, sim, t0: performance.now(), open: true, res: {}, dr: {}, drHead, order, first: {}, taps: {}, feed: [], shed: [], head, pay: null, sum: null };
    kr.need = () => Math.max(0, sim.lossMW - sim.shed * sim.S - supplied());
    sim.onShed = k => {
      const target = KC.ufls[k].shed * demand; let cum = 0; const ids = [];
      while (order.length && (cum < target * 0.75 || !ids.length)) { const f = order.shift(); ids.push(f.id); cum += f.cfg.mw; }
      kr.shed.push(...ids); map.crisisShed(ids); clunk();
      toast(`🌑 ${KC.ufls[k].f.toLocaleString(LOC)} Hz altı: ${ids.map(id => S.players[id].name).join(', ')} yükü atıldı!`, 'bad');
      sendKr();
    };
    S.crisisPrev = S.phase; S.phase = 'crisis';
    S.crisis = { trip: trip.id, lossMW: +sim.lossMW.toFixed(1), head: Object.fromEntries(Object.entries(head).map(([k, v]) => [k, +v.toFixed(2)])), drHead: Object.fromEntries(Object.entries(drHead).map(([k, v]) => [k, +v.toFixed(1)])), taps: KC.taps, slow: KC.slow, dur: KC.simDur };
    renderAll(); publish(true);
    map.autoRotate(false); map.view('tum');
    map.crisisTrip(trip.id); alarm();
    const ui = buildCrisisOverlay($('#map'), { tripLabel: `${dn(trip)} · ${typeLabel(trip)} santrali`, lossMW: sim.lossMW });
    // botlar: çoğu birkaç saniye içinde tepki verir
    prods.filter(p => p.bot && p !== trip).forEach(p => {
      if (Math.random() < 0.18) return;
      const d0 = 1200 + Math.random() * 4000, n = 1 + Math.floor(Math.random() * KC.taps);
      for (let i = 1; i <= n; i++) setTimeout(() => crisisTap(p.id, i), d0 + (i - 1) * (300 + Math.random() * 400));
    });
    facs.filter(p => p.bot && drHead[p.id]).forEach(p => { if (Math.random() < 0.45) setTimeout(() => crisisDR(p.id), 2000 + Math.random() * 4000); });
    await new Promise(done => {
      let last = performance.now(), lastSend = 0;
      const loop = () => {
        const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
        sim.step(dt / KC.slow, supplied());
        ui.update(sim, { feed: kr.feed, res: kr.res, need: kr.need() });
        if (now - lastSend > 300) { lastSend = now; sendKr(); }
        if (sim.t >= KC.simDur) return done();
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    kr.open = false;
    // ödemeler: rezerv MW başına + hız bonusu; yükü atılan fabrikalar üretim kaybı öder
    const money = S.round >= 2, pay = {};
    Object.entries(kr.res).forEach(([id, mw]) => { const sec = kr.first[id]; pay[id] = mw * KC.payPerMW + (sec < 3 ? KC.fastBonus : sec < 5 ? KC.fastBonus / 2 : 0); });
    Object.entries(kr.dr).forEach(([id, mw]) => { pay[id] = mw * KC.drPerMW + (kr.first[id] < 5 ? KC.drFast : 0); });
    kr.shed.forEach(id => { pay[id] = -KC.shedPenalty; });
    if (money) {
      Object.entries(pay).forEach(([id, v]) => { const p = S.players[id]; if (!p) return; p.cash = cashOf(p) + v; (p.ledger ||= []).push({ round: S.round, crisis: v, cash: p.cash }); });
      S.crisisPay = { round: S.round, pay };
    }
    const top = Object.keys(kr.first).sort((a, b) => kr.first[a] - kr.first[b]).slice(0, 3)
      .map(id => ({ name: S.players[id].name, avatar: S.players[id].avatar, sec: kr.first[id], mw: kr.res[id] ?? kr.dr[id], dr: kr.dr[id] != null, pay: pay[id] || 0 }));
    kr.pay = Object.fromEntries(Object.entries(pay).map(([k, v]) => [k, +v.toFixed(2)]));
    kr.sum = { nadir: +sim.nadir.toFixed(2), stages: sim.stage, shedCount: kr.shed.length, resMW: Object.values(kr.res).reduce((a, v) => a + v, 0), drMW: Object.values(kr.dr).reduce((a, v) => a + v, 0), money, first: Object.fromEntries(Object.entries(kr.first).map(([k, v]) => [k, +v.toFixed(1)])) };
    sendKr(true);
    (S.stats ||= {}).nadir = Math.min(S.stats.nadir || 99, sim.nadir);
    if (sim.stage === 0) { chime(); confetti(); }
    await ui.finish({ ...kr.sum, top });
    map.crisisEnd();
    S.phase = S.crisisPrev || 'setup'; S.crisis = null; kr = null;
    renderAll(); publish(true);
  }

  let computingNow = false, allOkAt = 0;
  async function compute() {
    if (computingNow || S.phase !== 'setup') return;
    computingNow = true;
    try { await computeInner(); } finally { computingNow = false; }
  }
  async function computeInner() {
    const ps = active();
    ps.forEach(p => { if (!p.cfg) { p.cfg = botConfig(p.role, undefined, undefined, takenBy(p)); p.auto = true; } p.ok = true; });
    if (!ps.length) { toast('Hesaplanacak oyuncu yok'); return; }
    if (CRISIS_AT[S.round] && S.crisisDone !== S.round) { S.crisisDone = S.round; await runCrisis(ps); }
    S.phase = 'computing'; renderAll(); publish(true);
    showComputing();
    await new Promise(r => setTimeout(r, 400));
    const t0 = performance.now();
    res = runRound(ps.map(p => ({ id: p.id, role: p.role, cfg: p.cfg })), { outLines: S.faults || [] });
    const dt = performance.now() - t0;
    if (res.error) { toast(res.error); S.phase = 'setup'; renderAll(); return; }
    await computingLog(res, dt);
    // kasa: 2. turdan itibaren gerçek para. Arsa bedeli 2. turda bir kez ödenir (1. turda "olsaydı" gösterilir).
    let outs = [];
    ps.forEach(p => {
      const r = res.results[p.id];
      // arsa: 2. turda bir kez; 4. turda taşınan yeni arsasını öder
      const land = S.round <= 2 || (S.round === MOVE_ROUND && p.landBus && p.cfg.bus !== p.landBus) ? landCost(p.cfg.bus, p.cfg.mw) : 0;
      if (S.round >= 2 && land > 0) p.landBus = p.cfg.bus;
      const delta = r.profit * PERIOD_DAYS / 1e6;
      r.cashBefore = cashOf(p); r.land = land; r.delta = delta; r.cashAfter = r.cashBefore - land + delta;
      r.practice = S.round === 1;
      r.crisis = S.crisisPay?.round === S.round ? (S.crisisPay.pay[p.id] || 0) : 0;
      r.fail = r.cashAfter < 0 ? [`İflas: kasa ${mm(r.cashAfter)}`] : [];
      if (S.round >= 2) {
        p.cash = r.cashAfter;
        (p.ledger ||= []).push({ round: S.round, land, delta, cash: p.cash });
        if (p.cash < 0) { p.out = true; p.why = 'İflas etti: kasası eksiye düştü'; p.outRound = S.round; outs.push(p.id); }
      }
    });
    pendingOut = new Set(outs);
    {
      const fac = Object.values(res.results).filter(r => r.role === 'fabrika' && r.served > 0);
      const mw = fac.reduce((a, r) => a + r.served, 0);
      (S.stats ||= {})[S.round] = { mw, lmp: mw ? fac.reduce((a, r) => a + (r.lmp || 0) * r.served, 0) / mw : 0, bind: (res.binding || []).map(b => ({ line: b.line, shadow: b.shadow })), cong: res.congestionCost || 0 };
    }
    S.hist[S.round] = Object.fromEntries(Object.entries(res.results).map(([id, r]) => [id, { score: r.score, profit: r.profit, fail: r.fail, warn: r.warn }]));
    if (S.round === LAST_ROUND) {
      const top3 = role => ps.filter(p => !p.out && p.role === role).sort((a, b) => cashOf(b) - cashOf(a)).slice(0, 3).map(p => p.id);
      S.podium = { uretici: top3('uretici'), fabrika: top3('fabrika') };
    }
    S.phase = 'results';
    map.setPlayers(list().map(p => ({ ...p, out: p.out && !outs.includes(p.id) })));
    map.setResults(res, Object.fromEntries(Object.entries(res.results).map(([id, r]) => [id, r.role === 'uretici' ? (r.mw ? r.P / r.mw : 0) : 0])));
    tab = 'bottleneck';
    renderAll(); publish(true);
    if (outs.length) {
      setTimeout(async () => {
        toast(`💥 ${outs.length} tesis iflas etti!`, 'bad');
        await map.eliminateSequence(outs);
        pendingOut = new Set(); map.setPlayers(list());
        showEliminations(outs);
      }, 2200);
    }
  }
  function showFinal() {
    S.phase = 'final'; renderAll(); publish(true);
  }
  function resetGame() {
    if (!confirmBox('Yeni oyun başlatılsın mı? Tüm oyuncular ve sonuçlar silinir.', () => {
      const keepSolo = S.solo;
      S = freshState(keepSolo); res = null; save();
      map.setResults(null); map.setPlayers([]); map.setFaults([]);
      if (!solo) startNet(0);
      renderAll();
    })) return;
  }

  /* ------------------------------------------------ arayüz */
  function renderAll() {
    renderTop(); renderPanel(); renderStrip(); renderOverlay(); renderDetails();
    map.setPlayers(list().map(p => pendingOut.has(p.id) ? { ...p, out: false } : p));
    if (!res) map.setLineScale(previewScale(active()));
    map.autoRotate(S.phase === 'lobby');
  }
  function renderTop() {
    const ri = ROUND_INFO[S.round];
    const ps = list();
    const st = { ok: ['Bağlı', 'ok'], connecting: ['Bağlanıyor…', 'warn'], reconnect: ['Yeniden bağlanıyor…', 'warn'], offline: ['Bağlantı yok', 'bad'], error: ['Bağlantı hatası', 'bad'], solo: ['Solo prova (çevrimdışı)', 'ok'] }[netStatus] || ['?', 'warn'];
    $('#top').innerHTML = `
      <div class="brand"><b>VoltCity</b><span>EE303 · Şebeke & Darboğaz Oyunu</span></div>
      <div class="round">${ri ? `<b>${esc(ri.title)}</b><span>${esc(phaseText())}</span>` : '<b>Lobi</b><span>Oyuncular katılıyor</span>'}</div>
      <div class="stats"><span>🏭 ${ps.filter(p => p.role === 'fabrika' && !p.out).length}</span><span>⚡ ${ps.filter(p => p.role === 'uretici' && !p.out).length}</span>${ps.some(p => p.out) ? `<span class="bad">✗ ${ps.filter(p => p.out).length}</span>` : ''}${S.faults?.length ? `<span class="fault">⚡ Arıza: ${S.faults.map(l => `${LINES[l][0]}–${LINES[l][1]}`).join(', ')}</span>` : ''}</div>
      ${S.phase === 'setup' && S.deadline ? '<div id="tmr" class="tmr"></div>' : ''}
      <div class="code" title="Oda kodu">${solo ? '' : `Kod <b>${esc(S.room)}</b>`}</div>
      <div class="pill ${st[1]}">${st[0]}</div>${langToggleHtml()}`;
    bindLangToggle();
  }
  // tur sayacı: süre bitince ya da herkes onaylayınca kendiliğinden hesapla
  setInterval(() => {
    const el = $('#tmr');
    if (S.phase !== 'setup' || !S.deadline) { if (el) el.remove(); return; }
    const left = Math.max(0, Math.ceil((S.deadline - Date.now()) / 1000));
    const a = active(), ok = a.filter(p => p.ok).length;
    const html = `<b>${left}</b><span>sn</span><small>${ok}/${a.length} hazır</small>`;
    if (el && el.innerHTML !== html) { el.innerHTML = html; el.classList.toggle('hurry', left <= 5); }
    if (!a.length) return;
    if (a.length && ok === a.length) { if (!allOkAt) { allOkAt = Date.now(); toast('Herkes hazır! Hesaplanıyor…'); } if (Date.now() - allOkAt > 1500) compute(); }
    else allOkAt = 0;
    if (left <= 0) { toast('⏱ Süre doldu: değişiklik yapmayanlar önceki ayarlarıyla devam ediyor'); compute(); }
  }, 250);
  function phaseText() {
    if (S.phase === 'setup') { const a = active(); return `Ayarlar: ${a.filter(p => p.ok).length}/${a.length} onayladı`; }
    if (S.phase === 'computing') return 'Hesaplanıyor…';
    if (S.phase === 'crisis') return '⚠ Frekans krizi!';
    if (S.phase === 'results') return 'Sonuçlar';
    if (S.phase === 'final') return 'Final';
    return '';
  }
  function primaryButton() {
    if (S.phase === 'lobby') return `<button class="primary" id="btnStart" ${list().length < 2 ? 'disabled' : ''}>1. Turu başlat ▶</button>`;
    if (S.phase === 'setup') return `<button class="primary" id="btnCompute">Hesapla ⚡ (ED + AC güç akışı)</button>`;
    if (S.phase === 'results' && S.round < LAST_ROUND) return `<button class="primary" id="btnNext">${S.round + 1}. Tura geç ▶</button>`;
    if (S.phase === 'results' && S.round === LAST_ROUND) return `<button class="primary" id="btnFinal">Baş Mühendisi açıkla 🏆</button>`;
    if (S.phase === 'final') return `<button class="primary" id="btnReset">Yeni oyun</button>`;
    return '';
  }
  function renderPanel() {
    const tabs = [['players', 'Oyuncular'], ['bottleneck', 'Darboğaz'], ['flows', 'Akış'], ['eng', '🔬 Mühendis']];
    $('#panel').innerHTML = `
      <nav class="tabs">${tabs.map(([k, n]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('')}</nav>
      <div class="tabbody">${tabBody()}</div>
      <div class="controls">
        ${primaryButton()}
        <div class="row2">
          <button id="btnBots">🤖 5 bot ekle</button>
          ${solo ? `<button id="btnPhone">📱 ${phoneFrame ? 'Telefonu gizle/göster' : 'Ben de oynayayım'}</button>` : ''}
          ${!solo ? '<button id="btnQR">QR göster</button>' : ''}
          <button id="btnMenu">⋯</button>
        </div>
      </div>`;
    $('#panel').querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; renderPanel(); });
    $('#panel').querySelectorAll('[data-pick]').forEach(el => el.onclick = () => { const [k, id] = el.dataset.pick.split(':'); selected = { kind: k, id: k === 'player' ? id : Number(id) }; map.focus(selected.kind, selected.id); renderDetails(); });
    $('#btnStart') && ($('#btnStart').onclick = () => startRound(1));
    $('#btnCompute') && ($('#btnCompute').onclick = compute);
    $('#btnNext') && ($('#btnNext').onclick = () => startRound(S.round + 1));
    $('#btnFinal') && ($('#btnFinal').onclick = showFinal);
    $('#btnReset') && ($('#btnReset').onclick = resetGame);
    $('#btnBots').onclick = () => addBots(5);
    $('#btnPhone') && ($('#btnPhone').onclick = togglePhone);
    $('#btnQR') && ($('#btnQR').onclick = () => { qrOpen = !qrOpen; renderOverlay(); });
    $('#btnMenu').onclick = () => menu();
  }
  let qrOpen = false;
  function tabBody() {
    if (tab === 'players') {
      const g = r => list().filter(p => p.role === r);
      const item = p => {
        const st = p.out ? '<span class="tag bad">elendi</span>' : S.phase === 'setup' ? (p.ok ? '<span class="tag ok">✓ onaylı</span>' : p.cfg ? '<span class="tag warn">düzenliyor</span>' : '<span class="tag">bekliyor</span>') : '';
        const r = res?.results[p.id];
        return `<li data-pick="player:${esc(p.id)}" class="${p.out ? 'out' : ''}"><div><b>${esc(dn(p))}</b><small>${esc(typeLabel(p))}${p.cfg ? ' · ' + esc(busName(p.cfg.bus)) + ' · ' + p.cfg.mw + ' MW' : ''}</small></div>${st}</li>`;
      };
      return `<h3>⚡ Üreticiler (${g('uretici').length})</h3><ul class="plist">${g('uretici').map(item).join('') || '<li class="empty">Henüz yok</li>'}</ul>
              <h3>🏭 Fabrikalar (${g('fabrika').length})</h3><ul class="plist">${g('fabrika').map(item).join('') || '<li class="empty">Henüz yok</li>'}</ul>`;
    }
    if (!res) return `<p class="muted">Bu sekme tur hesaplandıktan sonra dolar.</p>${tab === 'bottleneck' ? regionLegend() : ''}`;
    if (tab === 'eng') return engBody();
    if (tab === 'bottleneck') {
      const lm = res.lmp.filter(v => v != null);
      const whoAt = bus => list().filter(p => p.cfg?.bus === bus && !p.out).map(p => `${p.role === 'uretici' ? '⚡' : '🏭'}${esc(dn(p))}`).join(', ') || 'kimse yok';
      const maxL = Math.max(1, ...lm);
      const lmpRows = BUSES.map((b, n) => ({ b, v: res.lmp[n] })).filter(x => x.v != null).sort((a, b) => b.v - a.v);
      const bind = res.binding.map(b => {
        const L = LINES[b.line], lr = res.lines[b.line];
        const fromB = lr.P >= 0 ? L[0] : L[1], toB = lr.P >= 0 ? L[1] : L[0];
        return `<li data-pick="line:${b.line}"><b>${esc(lineName(b.line))}</b><small>Gölge fiyat <b>${tl(Math.max(0, b.shadow))} TL/MWh</b> · ${f1(Math.abs(lr.P))}/${f1(lr.limit)} MW</small>
          <small class="why">Akış ${esc(busName(fromB))} → ${esc(busName(toB))} yönünde. ${res.lmp[BUS_IDX[toB]] - res.lmp[BUS_IDX[fromB]] >= 1 ? `Hat dolu olduğu için fiyat ${tl(res.lmp[BUS_IDX[fromB]])} TL'den ${tl(res.lmp[BUS_IDX[toB]])} TL'ye çıkıyor.` : 'Hat dolu; iki uçta da enerji yetmediği için fiyat tavanda.'}</small>
          <small class="who">${whoAt(fromB)} <b>➜</b> ${whoAt(toB)}</small></li>`;
      }).join('');
      return `
        <div class="kpis">
          <div><span>Darboğaz maliyeti</span><b>${mtl(res.congestionCost)}</b><small>günlük refah kaybı</small></div>
          <div><span>Hat kayıpları</span><b>${f1(res.totalLoss)} MW</b><small>AC güç akışı</small></div>
          <div><span>Karşılanamayan talep</span><b>${f1(res.unserved)} MW</b><small>${res.islands > 1 ? `şebeke ${res.islands} adaya bölündü` : 'tek parça şebeke'}</small></div>
          <div><span>Ortalama bara fiyatı</span><b>${tl(lm.reduce((a, v) => a + v, 0) / Math.max(1, lm.length))} TL</b><small>en düşük ${tl(Math.min(...lm))} · en yüksek ${tl(Math.max(...lm))}</small></div>
        </div>
        ${S.faults?.length ? `<h3>⚡ Arızalı hatlar</h3><ul class="blist">${S.faults.map(l => `<li data-pick="line:${l}"><b>${esc(lineName(l))}</b><small class="why">Bu tur devre dışı. Akış başka yollardan dolaşmak zorunda kaldı.</small></li>`).join('')}</ul>` : ''}
        <h3>🚧 Bağlayıcı hatlar (darboğaz)</h3>
        <ul class="blist">${bind || '<li class="empty">Bağlayıcı hat yok: şebeke rahat.</li>'}</ul>
        <h3>📍 Baralara göre fiyat (LMP, TL/MWh)</h3>
        <div class="bars">${lmpRows.map(({ b, v }) => `<div class="bar" data-pick="bus:${b.id}"><span>B${b.id} ${esc(b.name)}</span><i style="width:${Math.max(2, 100 * v / maxL)}%;background:${REGIONS[b.region].color}"></i><b>${tl(v)}</b></div>`).join('')}</div>
        <h3>📈 En yüklü hatlar (AC)</h3>
        <div class="bars">${res.lines.map((l, i) => ({ l, i })).filter(x => x.l.active).sort((a, b) => b.l.loading - a.l.loading).slice(0, 6).map(({ l, i }) => `<div class="bar" data-pick="line:${i}"><span>${l.from}–${l.to}${l.trafo ? ' (trafo)' : l.cable ? ' (kablo)' : ''}</span><i style="width:${Math.min(100, 100 * l.loading)}%;background:${l.loading > 0.98 ? '#ef4444' : l.loading > 0.7 ? '#eab308' : '#22c55e'}"></i><b>${pct(l.loading)}</b></div>`).join('')}</div>
        <p class="muted small">Newton-Raphson ${res.converged ? `${res.iter} iterasyonda yakınsadı` : 'yakınsamadı (DC sonuçları gösteriliyor)'} · şebeke ölçeği ×${f1(res.S)}</p>`;
    }
    if (tab === 'flows') {
      const flows = [];
      for (const [id, r] of Object.entries(res.results)) if (r.role === 'fabrika') r.from.forEach(f => flows.push({ from: f.id, to: id, mw: f.mw }));
      flows.sort((a, b) => b.mw - a.mw);
      const mx = flows[0]?.mw || 1;
      const nm = id => (id === '__import' ? '🇹🇷 Ulusal şebeke' : esc(S.players[id]?.name || '?'));
      return `<p class="muted small">Orantılı paylaşım (Bialek) yöntemiyle AC hat akışları izlendi: hangi üreticinin elektriği hangi fabrikaya gidiyor?</p>
        <div class="flows">${flows.slice(0, 18).map(f => `<div class="flow"><span>${nm(f.from)}</span><i style="width:${Math.max(3, 100 * f.mw / mx)}%"></i><span>→ ${nm(f.to)}</span><b>${f1(f.mw)} MW</b></div>`).join('') || '<p class="muted">Akış yok</p>'}</div>`;
    }
    if (tab === 'rank') {
      const rk = list().filter(p => res.results[p.id] || p.out).map(p => ({ p, r: res.results[p.id], cash: res.results[p.id]?.cashAfter ?? cashOf(p) }))
        .sort((a, b) => (a.p.out - b.p.out) || b.cash - a.cash);
      return `<p class="muted small">Herkes ${START_CASH} M TL ile başladı. Arsa bedeli 2. turda ödenir, her tur ${PERIOD_DAYS} günlük kâr/zarar kasaya eklenir. Kasası eksiye düşen iflas eder. ${S.round === 1 ? '<b>1. tur antrenman: kasalar değişmedi, aşağıdakiler "olsaydı" hesabıdır.</b>' : ''}</p>
        <ol class="rank">${rk.map(({ p, r, cash }, i) => `<li data-pick="player:${esc(p.id)}" class="${i < 3 && !p.out ? 'top' : ''} ${p.out ? 'out' : ''}"><b>${i + 1}</b><div>${esc(dn(p))}<small>${esc(typeLabel(p))}${r ? ` · bu tur ${r.delta >= 0 ? '+' : ''}${mm(r.delta)}${r.land ? `, arsa −${mm(r.land)}` : ''}` : ''}</small></div><span class="cash ${cash < 0 ? 'neg' : ''}">${mm(cash)}</span></li>`).join('')}</ol>`;
    }
    return '';
  }
  // sol şerit: kim ne kadar üretiyor / tüketiyor, hangi fiyattan
  function renderStrip() {
    const ps = list().filter(p => p.cfg);
    const showRes = res && (S.phase === 'results' || S.phase === 'final');
    const prods = ps.filter(p => p.role === 'uretici').map(p => {
      const reg = BUSES[BUS_IDX[p.cfg.bus]].region, cf = techCF(p.cfg.tech, reg), r = showRes ? res.results[p.id] : null;
      return { p, avail: p.cfg.mw * cf, r };
    }).sort((a, b) => offerOf(a.p.cfg) - offerOf(b.p.cfg));
    const facts = ps.filter(p => p.role === 'fabrika').map(p => ({ p, r: showRes ? res.results[p.id] : null }))
      .sort((a, b) => (b.r ? b.r.served : b.p.cfg.mw) - (a.r ? a.r.served : a.p.cfg.mw));
    const mx = Math.max(1, ...prods.map(x => x.avail), ...facts.map(x => x.p.cfg.mw));
    const totAvail = prods.reduce((a, x) => a + x.avail, 0), totGen = showRes ? prods.reduce((a, x) => a + (x.r?.P || 0), 0) : null;
    const totDem = facts.reduce((a, x) => a + x.p.cfg.mw, 0), totSrv = showRes ? facts.reduce((a, x) => a + (x.r?.served || 0), 0) : null;
    const prodRow = ({ p, avail, r }) => `<li data-pick="player:${esc(p.id)}" class="${p.out ? 'out' : ''}">
        <div class="nm"><b>${esc(dn(p))}</b><small>${TECHS[p.cfg.tech].icon} ${esc(TECHS[p.cfg.tech].name)} · B${p.cfg.bus}</small></div>
        <div class="mw"><i class="cap" style="width:${100 * avail / mx}%"></i>${r ? `<i class="use" style="width:${100 * r.P / mx}%"></i>` : ''}<span>${r ? `${f1(r.P)}/${f1(avail)}` : f1(avail)} MW</span></div>
        <div class="pr"><b>${r ? tl(r.lmp) : tl(offerOf(p.cfg))}</b><small>${r ? `teklif ${tl(r.offer)}` : 'teklif'}</small></div></li>`;
    const factRow = ({ p, r }) => `<li data-pick="player:${esc(p.id)}" class="${p.out ? 'out' : ''}">
        <div class="nm"><b>${esc(dn(p))}</b><small>${SECTORS[p.cfg.sector].icon} ${esc(SECTORS[p.cfg.sector].name)} · B${p.cfg.bus}</small></div>
        <div class="mw"><i class="cap dem" style="width:${100 * p.cfg.mw / mx}%"></i>${r ? `<i class="use dem" style="width:${100 * r.served / mx}%"></i>` : ''}<span>${r ? `${f1(r.served)}/${p.cfg.mw}` : p.cfg.mw} MW</span></div>
        <div class="pr"><b>${r ? tl(r.lmp) : '—'}</b><small>${r ? 'bara fiyatı' : 'fiyat sonuçta'}</small></div></li>`;
    const waiting = list().filter(p => !p.cfg && !p.out).length;
    $('#strip').innerHTML = `
      <div class="sh"><b>Piyasa şeridi</b><small>${showRes ? 'Sonuç: MW ve TL/MWh' : 'Canlı seçimler'}${waiting ? ` · ${waiting} kişi seçiyor` : ''}</small></div>
      <div class="tot">
        <div><span>Arz</span><b>${showRes ? f1(totGen) : f1(totAvail)} MW</b><small>${showRes ? `kapasite ${f1(totAvail)} MW` : 'kullanılabilir kapasite'}</small></div>
        <div><span>Talep</span><b>${showRes ? f1(totSrv) : f1(totDem)} MW</b><small>${showRes ? `istenen ${f1(totDem)} MW` : 'fabrikaların istediği'}</small></div>
      </div>
      <h4>⚡ Üretim <small>${showRes ? 'üretim MW ve bara fiyatı (TL/MWh)' : 'teklif sırasıyla: ucuz olan önce çalışır'}</small></h4>
      <ul class="sl">${prods.map(prodRow).join('') || '<li class="empty">—</li>'}</ul>
      <h4>🏭 Tüketim <small>${showRes ? 'karşılanan / istenen, bara fiyatı' : 'talep (MW)'}</small></h4>
      <ul class="sl">${facts.map(factRow).join('') || '<li class="empty">—</li>'}</ul>`;
    $('#strip').querySelectorAll('[data-pick]').forEach(el => el.onclick = () => { const [k, id] = el.dataset.pick.split(':'); selected = { kind: k, id }; map.focus(k, id); renderDetails(); });
  }
  function regionLegend() {
    return `<h3>Bölgeler</h3><ul class="regions">${Object.values(REGIONS).map(r => `<li><i style="background:${r.color}"></i><div><b>${esc(r.name)}</b><small>${esc(r.desc)} Rüzgâr KF ${pct(r.wind)}, güneş KF ${pct(r.solar)}, arsa ×${r.land}</small></div></li>`).join('')}</ul>`;
  }

  function renderOverlay() {
    const o = $('#overlay');
    const url = joinUrl();
    if (S.phase === 'lobby' || qrOpen) {
      const ps = list();
      o.className = 'overlay show lobby';
      o.innerHTML = `<div class="card lobbycard">
        ${qrOpen && S.phase !== 'lobby' ? '<button class="x" id="qrClose">✕</button>' : ''}
        <div class="lobbygrid">
          <div>
            <h1>VoltCity'nin elektriğini siz yöneteceksiniz</h1>
            <p>Telefonunla QR kodu okut ya da adresi aç. Rolün (üretici ya da fabrika) rastgele verilecek. Yerini, teknolojini ve fiyatını sen seçeceksin; sonra gerçek bir AC güç akışı herkesin kaderini belirleyecek.</p>
            ${solo ? '<p class="muted">Solo prova: önce "📱 Ben de oynayayım" ile kendi telefonunu aç ve adını yaz, sonra "🤖 5 bot ekle" ile sınıfı doldur ve turu başlat.</p>' : `<div class="joinurl">${esc(url.replace(/^https?:\/\//, ''))}</div><div class="bigcode">Oda kodu: <b>${esc(S.room)}</b></div>`}
            <div class="lcount"><b>${ps.length}</b><span>/ ${BUSES.length} kişi bağlandı</span><small>⚡ ${ps.filter(p => p.role === 'uretici').length} üretici · 🏭 ${ps.filter(p => p.role === 'fabrika').length} fabrika · ${Math.max(0, BUSES.length - ps.length)} arsa boş</small></div>
            <div class="chips">${ps.map(p => `<span class="chip ${p.role}">${esc(dn(p))}</span>`).join('') || '<span class="muted">Henüz kimse yok…</span>'}</div>
          </div>
          ${solo ? '' : `<div class="qr">${qrSvg(url)}</div>`}
        </div></div>`;
      $('#qrClose') && ($('#qrClose').onclick = () => { qrOpen = false; renderOverlay(); });
      return;
    }
    if (S.phase === 'final') {
      const pod = S.podium || {};
      const outN = list().filter(p => p.out).length;
      o.className = 'overlay show';
      const medal = ['🥇', '🥈', '🥉'], delay = [5000, 2200, 600];
      const league = (role, title, off) => {
        const pl = (pod[role] || []).map(id => S.players[id]).filter(Boolean);
        return `<div class="league ${role}"><h2>${title}</h2><div class="podium2">
            ${[1, 0, 2].map(i => pl[i] ? `<div class="pd p${i + 1}" style="animation-delay:${delay[i] + off}ms">
              ${i === 0 ? '<div class="crown">👑</div>' : ''}
              <div class="av"><span>${esc(pl[i].avatar || '⚡')}</span></div>
              <div class="nm">${esc(pl[i].name)}</div>
              <div class="ty">${esc(typeLabel(pl[i]))}</div>
              <div class="blk2"><b>${medal[i]}</b><em class="cnt" data-v="${cashOf(pl[i]).toFixed(1)}" data-d="${delay[i] + off + 500}">0,0</em><small>M TL</small></div>
            </div>` : '').join('') || '<p class="none">Bu ligde kimse kalmadı</p>'}
          </div></div>`;
      };
      o.innerHTML = `<div class="fin">
        <button class="finx" id="finX" title="Haritaya dön (Esc)">✕</button>
        <div class="rays"></div><div class="spark">${Array.from({ length: 28 }, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-delay:${(i * 0.37) % 4}s;animation-duration:${3 + (i % 5) * 0.7}s"></i>`).join('')}</div>
        <div class="fincard">
          <p class="kicker">VOLTCITY · ${S.round}. TUR SONU</p>
          <h1 class="shine">Şampiyonlar</h1>
          <p class="sub">İki ayrı lig: en çok parası kalan kazanır · ${outN} kişi iflas etti</p>
          <div class="leagues">
            ${league('uretici', '⚡ En İyi Üretici', 0)}
            ${league('fabrika', '🏭 En İyi Fabrika', 300)}
          </div>
          <p class="drum2">Ve şampiyonlar…</p>
          <div class="after2">${engSummary()}
            <p>Kazanan, en doğru <b>yer</b>, <b>teknoloji</b> ve <b>büyüklük</b> kararını verip darboğazlardan kaçan oyuncu oldu. Herkes kendi sırasını telefonunda görebilir.</p>
            <button id="finClose">Haritaya dön</button></div>
        </div></div>`;
      const finClose = () => { o.className = 'overlay'; document.removeEventListener('keydown', finKey); };
      const finKey = e => { if (e.key === 'Escape') finClose(); };
      document.addEventListener('keydown', finKey);
      $('#finClose').onclick = finClose; $('#finX').onclick = finClose;
      o.querySelectorAll('.cnt').forEach(el => {
        const v = +el.dataset.v, d = +el.dataset.d;
        setTimeout(() => { const t0 = performance.now(); const step = now => { const k = Math.min(1, (now - t0) / 1400), e = 1 - Math.pow(1 - k, 3); el.textContent = (v * e).toLocaleString(LOC, { minimumFractionDigits: 1, maximumFractionDigits: 1 }); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }, d);
      });
      setTimeout(confetti, 5200);
      return;
    }
    if (S.phase !== 'computing') { o.className = 'overlay'; o.innerHTML = ''; }
  }
  // Mühendis paneli: ekonomik dağıtım planı ile AC güç akışı sonucunun karşılaştırması
  function engBody() {
    const e = res.eng;
    if (!e) return '<p class="muted">Bu sekme tur hesaplandıktan sonra dolar.</p>';
    const f2 = v => (v ?? 0).toLocaleString(LOC, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const pv = v => (v ?? 0).toLocaleString(LOC, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
    const nm = id => { const p = S.players[id]; return p ? esc(dn(p)) : id; };
    const badge = (ok, txtOk, txtBad, warn) => `<span class="ebadge ${ok ? 'ok' : warn ? 'warn' : 'bad'}">${ok ? txtOk : txtBad}</span>`;
    const chk = e.demandMW + e.loss - e.sumActual;
    const stLabel = { max: 'Sınırda (Pmax)', marginal: 'Marjinal: fiyatı belirliyor', off: 'Çalışmadı: teklifi bara fiyatının üstünde' };
    const rowsH = e.gens.slice().sort((a, b) => b.slack - a.slack || b.sched - a.sched).map(r => `<tr class="${r.slack ? 'slack' : ''} ${r.overMax ? 'over' : ''}">
        <td>${nm(r.id)}${r.slack ? ' <i class="stag">SLACK</i>' : ''}<small>B${r.bus} · ${tl(r.mc)} TL/MWh</small></td>
        <td>${f2(r.sched)}</td><td><b>${f2(r.actual)}</b>${Math.abs(r.actual - r.sched) > 0.005 ? `<small class="${r.actual > r.sched ? 'up' : ''}">${r.actual > r.sched ? '+' : ''}${f2(r.actual - r.sched)}</small>` : ''}</td>
        <td>${f2(r.pmax)}</td><td><small>${r.overMax ? '<b class="bad">Pmax aşıldı!</b>' : r.status === 'off' && (res.lmp[BUS_IDX[r.bus]] ?? 0) >= r.offer ? 'Çalışmadı: hattı dolu' : stLabel[r.status]}</small></td></tr>`).join('');
    const vText = v => v.kind === 'vlow' ? `B${v.bus} gerilimi ${pv(v.value)} pu &lt; 0,95 pu`
      : v.kind === 'vhigh' ? `B${v.bus} gerilimi ${pv(v.value)} pu &gt; 1,05 pu`
      : v.kind === 'line' ? `${esc(lineName(v.line))}: ${f1(v.mva)} MVA &gt; ${f1(v.rating)} MVA (%${Math.round(v.value * 100)})`
      : `Slack ${nm(v.id)} (B${v.bus}): ${f2(v.value)} MW &gt; Pmax ${f2(v.pmax)} MW`;
    return `
      <div class="ebadges">
        ${badge(e.shedMW <= 0.05, '✓ Dağıtım uygulanabilir', `✗ Dağıtım imkânsız: ${f1(e.shedMW)} MW yük karşılanamadı`)}
        ${badge(e.converged, `✓ AC güç akışı yakınsadı (${e.iter} iterasyon)`, '✗ AC güç akışı yakınsamadı: DC sonuçları gösteriliyor')}
        ${e.converged ? badge(!e.violations.length, '✓ Limit ihlali yok', `⚠ ${e.violations.length} limit ihlali`, true) : ''}
      </div>
      <h3>⚖️ Güç dengesi (MW)</h3>
      <div class="ebal"><span>Talep <b>${f2(e.demandMW)}</b></span><i>+</i><span>Kayıp <b>${f2(e.loss)}</b></span><i>=</i><span><b>${f2(e.demandMW + e.loss)}</b></span><i>${Math.abs(chk) < 0.05 ? '✓' : '≠'}</i><span>Gerçek üretim <b>${f2(e.sumActual)}</b></span></div>
      <p class="small muted">Ekonomik dağıtım kayıpsız planlar: planlanan üretim = talep = <b>${f2(e.sumSched)} MW</b>. AC güç akışında hat kayıplarını slack jeneratör${e.slackBuses.length ? ` (B${e.slackBuses.join(', B')})` : ''} karşılar.</p>
      <h3>💸 Saatlik üretim maliyeti</h3>
      <div class="kpis"><div><span>Plana göre (ED)</span><b>${tl(e.costSched)} TL/h</b></div><div><span>Gerçek üretime göre (AC)</span><b>${tl(e.costActual)} TL/h</b><small>${e.costActual >= e.costSched ? '+' : ''}${tl(e.costActual - e.costSched)} TL/h: kayıpları slack karşıladı</small></div></div>
      <h3>⚡ Jeneratörler: plan ve gerçek</h3>
      <table class="etable"><thead><tr><th>Santral</th><th>Plan MW</th><th>Gerçek MW</th><th>Pmax</th><th>Durum</th></tr></thead><tbody>${rowsH}</tbody></table>
      ${e.converged ? `<h3>🚨 Limit ihlalleri</h3>${e.violations.length ? `<ul class="eviol">${e.violations.map(v => `<li>${vText(v)}</li>`).join('')}</ul>` : '<p class="muted">Gerilimler 0,95–1,05 pu aralığında, hat akışları MVA sınırının altında.</p>'}` : ''}
      <details class="eassume"><summary>📐 Varsayımlar ve birimler</summary><ul>
        <li>Ekonomik dağıtım: kayıpsız DC-OPF (simpleks). Her santral teklif fiyatına göre sıralanır, maliyet eğrisi doğrusaldır (sabit marjinal maliyet, TL/MWh).</li>
        <li>Maliyet hesabı teklif fiyatıyla değil, santralin gerçek marjinal maliyetiyle (yakıt + karbon) yapılır.</li>
        <li>AC güç akışı: Newton-Raphson, tolerans 10⁻⁶ pu, baz güç ${BASE_MVA} MVA.</li>
        <li>Bara tipleri: her adada en büyük senkron üretimli bara slack (|V| = 1,05 pu, θ = 0°). Diğer santral baraları PV (|V| = 1,03 pu). Fabrikalar PQ yükü (sektörün güç faktörüyle).</li>
        <li>Hat sınırı MVA cinsinden (temel kapasite × şebeke ölçeği ${f2(res.S)}). ED sadece aktif gücü (MW) sınırlar, AC'de reaktif akış da eklendiği için MVA sınırı aşılabilir.</li>
        <li>Gerilim sınırları 0,95–1,05 pu. Bir tur = temsili bir gün (24 saat sabit yük).</li>
      </ul></details>`;
  }
  function engSummary() {
    const st = S.stats || {}, rs = Object.keys(st).filter(k => /^\d+$/.test(k) && +k >= 2).map(k => st[k]);
    const all = rs.length ? rs : Object.keys(st).filter(k => /^\d+$/.test(k)).map(k => st[k]);
    if (!all.length) return '';
    const mwh = all.reduce((a, r) => a + r.mw, 0), avg = mwh ? all.reduce((a, r) => a + r.lmp * r.mw, 0) / mwh : 0;
    const lines = {}; all.forEach(r => (r.bind || []).forEach(b => { lines[b.line] = (lines[b.line] || 0) + b.shadow + 1; }));
    const top = Object.entries(lines).sort((a, b) => b[1] - a[1])[0];
    const parts = [`Ortalama piyasa fiyatı: <b>${tl(avg)} TL/MWh</b>`];
    if (top) parts.push(`En büyük darboğaz: <b>${esc(lineName(+top[0]))}</b>`);
    parts.push(`Toplam tıkanma maliyeti: <b>${mm(all.reduce((a, r) => a + r.cong, 0) * PERIOD_DAYS / 1e6)}</b>`);
    if (st.nadir) parts.push(`En düşük frekans: <b>${st.nadir.toLocaleString(LOC, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Hz</b>`);
    return `<p class="engsum">${parts.join('<span>|</span>')}</p>`;
  }
  function joinUrl() { return `${location.origin}${location.pathname.replace(/index\.html$/, '')}?r=${S.room}&b=${S.broker}`; }
  function qrSvg(text) {
    try { const q = window.qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); } catch { return ''; }
  }
  function showComputing() {
    const o = $('#overlay');
    o.className = 'overlay show';
    o.innerHTML = `<div class="card computing"><h2>⚡ Hesaplanıyor</h2><pre id="clog"></pre></div>`;
  }
  async function computingLog(res, dt) {
    const log = $('#clog'); if (!log) return;
    const lines = [
      `> Ekonomik dağıtım (DC-OPF, simpleks)… ${res.binding.length} bağlayıcı hat`,
      `> LMP: ${res.lmp.filter(v => v != null).length} bara için marjinal fiyat hesaplandı`,
      `> Newton-Raphson AC güç akışı… ${res.converged ? `${res.iter} iterasyonda yakınsadı ✓` : 'yakınsamadı ✗'}`,
      `> Aktif şebeke: ${res.buses.filter(b => b.active).length} bara, ${res.activeLines} hat, ${res.islands} ada · kayıp ${f1(res.totalLoss)} MW`,
      `> Akış izleme (orantılı paylaşım)… tamam`,
      `> Toplam süre: ${f1(dt)} ms`,
    ];
    for (const l of lines) { log.textContent += l + '\n'; await new Promise(r => setTimeout(r, 380)); }
    await new Promise(r => setTimeout(r, 500));
    $('#overlay').className = 'overlay';
  }
  function showEliminations(ids) {
    if (S.phase === 'final') return;
    const o = $('#overlay');
    o.className = 'overlay show';
    o.innerHTML = `<div class="card elim"><h2>💥 İflas edenler</h2><ul>${ids.map(id => { const p = S.players[id]; return `<li><b>${esc(dn(p))}</b> <small>${esc(typeLabel(p))}</small><span>${esc(p.why)}</span></li>`; }).join('')}</ul><button id="elClose">Tamam</button></div>`;
    $('#elClose').onclick = () => { o.className = 'overlay'; };
  }

  function renderDetails() {
    const d = $('#details');
    if (!selected) { d.className = 'details'; d.innerHTML = ''; return; }
    let html = '';
    if (selected.kind === 'bus') {
      const B = BUSES[BUS_IDX[selected.id]], n = BUS_IDX[selected.id], v = res?.buses[n];
      const here = list().filter(p => p.cfg?.bus === B.id);
      html = `<h3>B${B.id} · ${esc(B.name)}</h3><p class="muted">${esc(REGIONS[B.region].name)} · Trafo merkezi</p>` + rows([
        v && ['Gerilim |V|', `${f3(v.V)} pu · ${f1(v.V * KV)} kV`],
        v && ['Faz açısı θ', `${f3(v.theta)}°`],
        v && ['Üretim P / Q', `${f1(v.Pgen)} MW / ${f1(v.Qgen)} MVAr`],
        v && ['Tüketim P / Q', `${f1(v.Pload)} MW / ${f1(v.Qload)} MVAr`],
        v && ['Net enjeksiyon', `${f1(v.P)} MW / ${f1(v.Q)} MVAr`],
        v && v.active && ['Bara fiyatı (LMP)', `<b>${tl(v.lmp)} TL/MWh</b>`],
        v && v.shed > 0.01 && ['Kesilen yük', `${f1(v.shed)} MW`, 'bad'],
        v && !v.active && ['Durum', 'Kullanılmıyor (burada oyuncu yok)'],
        ['Rüzgâr / güneş KF', `${pct(REGIONS[B.region].wind)} / ${pct(REGIONS[B.region].solar)}`],
        ['Bağlı tesisler', here.map(p => esc(dn(p))).join(', ') || '—'],
      ]);
    } else if (selected.kind === 'line') {
      const l = selected.id, L = LINES[l], r = res?.lines[l];
      html = `<h3>${['İletim hattı', 'Transformatör', 'Deniz altı kablosu'][L[6]]} ${L[0]}–${L[1]}</h3><p class="muted">${esc(lineName(l))}</p>` + rows([
        ['R / X (pu)', `${L[2]} / ${L[3]}`],
        ['Kapasite', `${f1(r ? r.limit : L[5])} MW`],
        r && [`P / Q (${L[0]}→${L[1]})`, `${f1(r.Pij)} MW / ${f1(r.Qij)} MVAr`],
        r && [`P / Q (${L[1]}→${L[0]})`, `${f1(r.Pji)} MW / ${f1(r.Qji)} MVAr`],
        r && !r.active && ['Durum', 'Kullanılmıyor: iki ucunda da oyuncu yok'],
        r && ['Kayıp', `${f3(r.loss)} MW · ${f3(r.qloss)} MVAr`],
        r && ['Yüklenme', `<b>${pct(r.loading)}</b>`, r.loading > 0.98 ? 'bad' : ''],
        r && r.binding && ['Darboğaz', `Bağlayıcı · gölge fiyat <b>${tl(r.shadow)} TL/MWh</b>`, 'bad'],
        r && ['DC akış (ED)', `${f1(r.dcFlow)} MW`],
      ]);
    } else if (selected.kind === 'player') {
      const p = S.players[selected.id]; if (!p) { selected = null; return renderDetails(); }
      const r = res?.results[p.id];
      const nm = id => (id === '__import' ? 'Ulusal şebeke' : S.players[id]?.name || '?');
      html = `<h3>${esc(dn(p))}</h3><p class="muted">${roleLabel(p.role)} · ${esc(typeLabel(p))}${p.out ? ' · <b class="bad">İFLAS</b>' : ''}</p><p class="small muted">Para bilgisi gizli: herkes kendi kasasını telefonunda görür.</p>`;
      if (!p.cfg) html += '<p class="muted">Henüz ayar yapmadı.</p>';
      else if (p.role === 'uretici') html += rows([
        ['Konum', esc(busName(p.cfg.bus))],
        ['Kurulu güç', `${p.cfg.mw} MW`], ['Marjinal maliyet', `${tl(techMC(p.cfg.tech))} TL/MWh`], ['Teklif', `${tl(offerOf(p.cfg))} TL/MWh`],
        r && ['Üretim', `<b>${f1(r.P)} MW</b> / ${f1(r.avail)} MW mevcut`],
        r && ['Bara fiyatı', `${tl(r.lmp)} TL/MWh`],
        r && ['CO₂', `${tl(r.co2)} ton/gün`],
        r && ['Elektriği nereye gitti', r.to.slice(0, 4).map(t => `${esc(nm(t.id))} ${f1(t.mw)} MW`).join('<br>') || '—'],
        p.out && ['Elenme nedeni', esc(p.why), 'bad'],
      ]);
      else html += rows([
        ['Konum', esc(busName(p.cfg.bus))],
        ['Talep', `${p.cfg.mw} MW (kesilemez %${Math.round(SECTORS[p.cfg.sector].firm * 100)})`],
        r && ['Karşılanan', `<b>${f1(r.served)} MW</b> (${pct(r.ratio)})`],
        r && ['Bara fiyatı', `${tl(r.lmp)} TL/MWh`],
        r && ['Elektrik kimden geldi', r.from.slice(0, 4).map(t => `${esc(nm(t.id))} ${f1(t.mw)} MW`).join('<br>') || '—'],
        p.out && ['Elenme nedeni', esc(p.why), 'bad'],
      ]);
    }
    d.className = 'details show';
    d.innerHTML = `<button class="x" id="dClose">✕</button>${html}`;
    $('#dClose').onclick = () => { selected = null; map.select(null); renderDetails(); };
  }

  function toast(msg, kind = '') {
    const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg;
    $('#toasts').appendChild(t); setTimeout(() => t.remove(), 4200);
  }
  function confirmBox(msg, yes) {
    const o = $('#modal');
    o.className = 'overlay show';
    o.innerHTML = `<div class="card"><p>${esc(msg)}</p><div class="row2"><button id="mNo">Vazgeç</button><button class="primary" id="mYes">Evet</button></div></div>`;
    $('#mNo').onclick = () => { o.className = 'overlay'; };
    $('#mYes').onclick = () => { o.className = 'overlay'; yes(); };
    return true;
  }
  function menu() {
    const o = $('#modal');
    o.className = 'overlay show';
    o.innerHTML = `<div class="card menu"><h3>Sunucu menüsü</h3>
      ${!solo ? `<p class="muted small">Bağlantı: sunucu ${S.broker + 1} (${esc(BROKERS[S.broker].replace('wss://', '').split('/')[0])})</p>
      <button id="mBroker">Başka sunucuya geç</button>
      <button id="mTest">Bu bilgisayarda test telefonu aç</button>` : ''}
      ${S.phase === 'setup' ? '<button id="mBack">Turu yeniden başlat (ayarları sıfırla)</button>' : ''}
      ${(S.phase === 'setup' || S.phase === 'results') && !kr ? '<button id="mCrisis">⚡ Frekans krizini şimdi başlat</button>' : ''}
      <button id="mTimer">${S.timer === false ? `⏱ Tur sayacını aç (${ROUND_SEC} sn)` : '⏱ Tur sayacını kapat (elle hesapla)'}</button>
      <button id="mStrip">${showStrip ? 'Piyasa şeridini gizle' : 'Piyasa şeridini göster (kim ne kadar üretiyor/tüketiyor)'}</button>
      <button id="mReset">Yeni oyun (her şeyi sil)</button>
      <button id="mHome">Ana sayfa</button>
      <button id="mClose" class="primary">Kapat</button></div>`;
    const close = () => { o.className = 'overlay'; };
    $('#mClose').onclick = close;
    $('#mStrip').onclick = () => { showStrip = !showStrip; localStorage.setItem('ee303grid-strip', showStrip ? '1' : '0'); applyStrip(); close(); map.resize?.(); window.dispatchEvent(new Event('resize')); };
    $('#mReset').onclick = () => { close(); resetGame(); };
    $('#mTimer').onclick = () => { S.timer = S.timer === false; S.deadline = S.timer && S.phase === 'setup' ? Date.now() + roundSec(S.round) * 1000 : null; close(); renderAll(); publish(true); };
    $('#mCrisis') && ($('#mCrisis').onclick = () => { close(); runCrisis(active().filter(p => p.cfg)); });
    $('#mHome').onclick = () => { location.href = location.pathname; if (location.hash) { location.hash = ''; } };
    $('#mBroker') && ($('#mBroker').onclick = () => { close(); S.broker = (S.broker + 1) % BROKERS.length; startNet(S.broker); renderOverlay(); });
    $('#mTest') && ($('#mTest').onclick = () => { window.open(joinUrl() + '&test=' + Math.random().toString(36).slice(2, 6), '_blank'); close(); });
    $('#mBack') && ($('#mBack').onclick = () => { close(); startRound(S.round); });
  }
  function confetti() {
    const c = $('#confetti'); c.innerHTML = '';
    for (let i = 0; i < 120; i++) { const s = document.createElement('i'); s.style.left = Math.random() * 100 + '%'; s.style.background = ['#facc15', '#22c55e', '#3b82f6', '#ef4444', '#a855f7'][i % 5]; s.style.animationDelay = Math.random() * 2 + 's'; s.style.animationDuration = 2.5 + Math.random() * 2 + 's'; c.appendChild(s); }
    setTimeout(() => { c.innerHTML = ''; }, 6000);
  }

  // bir önceki oturumdan devam
  if (S.phase === 'computing') S.phase = res ? 'results' : 'setup';
  map.setFaults(S.faults || []);
  if (res) { map.setPlayers(list()); map.setResults(res, {}); }
  renderAll();
  startNet(S.broker);
  window.addEventListener('beforeunload', save);
  window.__ee303host = { get S() { return S; }, render: () => renderAll() }; // test kancası
}

const HOST_HTML = `
<header id="top"></header>
<main>
  <aside id="strip"></aside>
  <div id="map"></div>
  <aside id="panel"></aside>
  <div id="details" class="details"></div>
  <div id="views"><button data-v="tum">Tüm harita</button><button data-v="deniz">Açık deniz</button><button data-v="kiyi">Kıyı</button><button data-v="sanayi">Sanayi</button><button data-v="sehir">Şehir</button><button data-v="ova">Ova</button><button data-v="dag">Dağlar</button><button data-v="manzara">☀️ Manzara</button><small>Sol tık: kaydır · Sağ tık: döndür · Tekerlek: yakınlaş · WASD/oklar</small></div>
  <div id="legend"><span><i style="background:#22d3ee"></i>rahat</span><span><i style="background:#eab308"></i>%70+</span><span><i style="background:#ef4444"></i>dolu / darboğaz</span><span class="muted">Kalınlık = MW · Tıkla: detay</span></div>
</main>
<div id="overlay" class="overlay"></div>
<div id="modal" class="overlay"></div>
<div id="toasts"></div>
<div id="confetti"></div>
<div id="phonebox" class="phonebox hide"></div>`;
