// Telefon (oyuncu) ekranı
import { LOC, langToggleHtml, bindLangToggle } from './i18n.js';
import { connect, probeRoom } from './net.js';
import { maxProducerMW, capexOf } from './engine.js';
import { ROUND_INFO, LIMITS, PRICE_CAP, PRODUCER_BUDGET, FACTORY_BUDGET, CRF_DAY, HOURS, MIN_SERVED, CARBON_TAX, LINE_FEE, lineFeeFor, offerRange, OFFER_REF, slotOf, AVATARS, ROLE_COLOR, LAST_ROUND, MOVE_ROUND, busLockedAt, typeLockedAt, allowedAt, START_CASH, PERIOD_DAYS, landCost } from './data.js';
import {
  $, esc, tl, mtl, f1, pct, busName, typeLabel, roleLabel, rows, tipsFor,
  BUSES, BUS_IDX, REGIONS, TECHS, SECTORS, LINES, techMC, techCF,
} from './common.js';

export function startPlayer(room, brokerParam, testTag, { local = false } = {}) {
  document.body.className = 'phone';
  const KEY = 'ee303grid-p-' + room + (testTag ? '-' + testTag : '');
  let me = null;
  try { me = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
  if (!me) me = { pid: 'p' + Math.random().toString(36).slice(2, 10), name: '', draft: null };
  const saveMe = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch {} };
  let st = null, net = null, conn = 'connecting', broker = brokerParam;
  let viewKey = '', joined = false;
  // her açılışta ad ve karakter yeniden onaylanır; sadece dil değişimi sonrası yeniden yüklemede atlanır
  let confirmed = false;
  try { if (sessionStorage.getItem('voltcity-keep') && me.name) confirmed = true; sessionStorage.removeItem('voltcity-keep'); } catch {}

  document.body.innerHTML = `<div id="ph"><header><b>VoltCity</b>${langToggleHtml('langPh')}<span id="conn" class="pill warn">Bağlanıyor…</span></header><section id="screen"></section></div><div id="toasts"></div>`;
  bindLangToggle('langPh');

  async function boot() {
    if (local) {
      // solo prova: sunucu ekranıyla aynı sayfada, mesajlar doğrudan ana pencereye gider
      net = { connected: () => true, pub: (topic, data) => { window.parent.postMessage({ ee303: 'up', data }, '*'); return true; }, end() {} };
      window.addEventListener('message', e => { if (e.source === window.parent && e.data?.ee303 === 'st' && e.data.data?.room === room) { st = e.data.data; onState(); } if (e.source === window.parent && e.data?.ee303 === 'kr' && e.data.data?.room === room) onKr(e.data.data); });
      conn = 'ok'; renderConn(); render(); sendJoin();
      window.parent.postMessage({ ee303: 'hello' }, '*');
      return;
    }
    if (broker == null || isNaN(broker)) {
      $('#screen').innerHTML = `<div class="card center"><h2>Oda aranıyor…</h2><p class="muted">Kod: ${esc(room)}</p></div>`;
      broker = await probeRoom(room);
      if (broker < 0) { $('#screen').innerHTML = `<div class="card center"><h2>Oda bulunamadı</h2><p>Kodu kontrol et ya da projeksiyondaki QR kodu okut.</p><a class="btn" href="${location.pathname}">Geri</a></div>`; return; }
    }
    net = connect(broker, {
      subs: [room + '/st', room + '/kr'],
      onStatus: s => { conn = s; renderConn(); if (s === 'ok') sendJoin(); },
      onMessage: (t, d) => { if (t === room + '/st' && d.room === room) { st = d; onState(); } if (t === room + '/kr' && d.room === room) onKr(d); },
    });
    render();
  }
  function renderConn() {
    const m = { ok: ['Bağlı', 'ok'], connecting: ['Bağlanıyor…', 'warn'], reconnect: ['Yeniden bağlanıyor…', 'warn'], offline: ['Bağlantı yok', 'bad'], error: ['Bağlantı hatası', 'bad'] }[conn] || ['…', 'warn'];
    const c = $('#conn'); c.className = 'pill ' + m[1]; c.textContent = m[0];
  }
  function sendJoin() { if (confirmed && me.name && net?.connected()) net.pub(room + '/up', { t: 'join', pid: me.pid, name: me.name, avatar: me.avatar }); }
  setInterval(() => { if (me.name && (!myP() || Math.random() < 0.15)) sendJoin(); }, 4000);
  let cfgTimer = null;
  function sendCfg(ok = false) {
    clearTimeout(cfgTimer);
    const f = () => net?.pub(room + '/up', { t: 'cfg', pid: me.pid, cfg: me.draft, ok });
    if (ok) f(); else cfgTimer = setTimeout(f, 350);
  }
  const myP = () => st?.players?.find(p => p.id === me.pid);
  function pingMe() { net?.pub(room + '/up', { t: 'ping', pid: me.pid }); toast('Ana ekranda yerin gösteriliyor 📍'); }
  const pingBtn = () => `<button class="ghost pingbtn" data-ping>📍 Ana ekranda beni göster</button>`;
  document.addEventListener('click', e => { if (e.target.closest?.('[data-ping]')) pingMe(); });
  const mm = v => `${(v ?? 0).toLocaleString(LOC, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} M TL`;

  // tur geri sayımı (sunucunun saatinden bağımsız: kalan süre + mesajın geldiği an)
  let tEnd = null;
  setInterval(() => {
    let el = $('#ptmr');
    if (!st || st.phase !== 'setup' || tEnd == null || !myP() || myP().out) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('span'); el.id = 'ptmr'; el.className = 'ptmr'; $('#ph header').insertBefore(el, $('#conn')); }
    const left = Math.max(0, Math.ceil((tEnd - Date.now()) / 1000));
    const html = `⏱ <b>${left}</b> sn${st.ready ? ` · ${st.ready[0]}/${st.ready[1]} hazır` : ''}`;
    if (el.innerHTML !== html) el.innerHTML = html;
    el.classList.toggle('hurry', left <= 5);
  }, 250);
  function onState() {
    if (st.deadlineIn == null) tEnd = null;
    else { const e = Date.now() + st.deadlineIn; if (tEnd == null || Math.abs(e - tEnd) > 1500) tEnd = e; }
    const p = myP();
    if (p && !joined) { joined = true; }
    // tur değişince taslağı sunucudaki ayarla eşitle
    const key = viewKeyOf();
    if (key !== viewKey) { viewKey = key; if (p?.cfg) me.draft = { ...p.cfg }; saveMe(); render(); }
    else {
      if (p && st.phase === 'setup' && !busLockedAt(st.round) && me.draft?.bus && takenByOthers().has(me.draft.bus)) {
        const q = st.players.find(x => x.cfg?.bus === me.draft.bus && x.id !== p.id);
        toast(`${q?.name || 'Başka biri'} bu bölgeyi senden önce seçti, başka bir yer seç.`);
        me.draft.bus = null; render(); return;
      }
      updateLive();
    }
  }
  function viewKeyOf() {
    const p = myP();
    if (!st) return 'none';
    if (!p) return 'notjoined:' + st.phase;
    return [st.phase, st.round, p.role, p.out ? 'out' : 'in'].join('|');
  }

  function render() {
    const s = $('#screen');
    const p = myP();
    // oyun ortasında yeniden bağlanan oyuncu kaldığı yerden devam eder
    if (!confirmed && p && me.name && st && st.phase !== 'lobby') { confirmed = true; sendJoin(); }
    if (!me.name || !confirmed || (!p && st && st.round >= 2)) {
      if (st && st.round >= 2 && me.name && !p) { s.innerHTML = `<div class="card center"><h2>Oyun ilerledi</h2><p>Eleme turları başladığı için yeni oyuncu alınmıyor. Sonuçları projeksiyondan izleyebilirsin.</p></div>`; return; }
      if (!AVATARS.includes(me.avatar)) me.avatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
      s.innerHTML = `<div class="joinhero">
          <div class="jpin"><div class="jtag" id="jtag">${esc(me.name || 'Adın')}</div><div class="jhead"><span id="jav">${me.avatar}</span></div><div class="jstem"></div></div>
          <h1>VoltCity'ye hoş geldin</h1>
          <p>Şehrin elektriğini sınıfça yöneteceksiniz. Santral kurup elektrik satacak ya da fabrika işletip elektrik alacaksın.</p>
          <span class="jroom">Oda ${esc(room)}</span>
        </div>
        <div class="steps"><div><b>1</b><span>📍</span><small>Haritada yerini seç</small></div><div><b>2</b><span>⚙️</span><small>Büyüklük ve fiyatı ayarla</small></div><div><b>3</b><span>💰</span><small>En çok parayı biriktir</small></div></div>
        <form id="jf" class="card joincard">
          <label class="lbl" for="nm">Adın <small>(projeksiyonda görünecek)</small></label>
          <input id="nm" class="bigin" maxlength="16" autocomplete="nickname" placeholder="Örn. Ebrar" value="${esc(me.name)}" required>
          <p class="lbl">Karakterini seç</p>
          <div class="avatars">${AVATARS.map(a => `<button type="button" class="av ${me.avatar === a ? 'on' : ''}" data-av="${a}">${a}</button>`).join('')}</div>
          <button class="primary bigbtn" type="submit">Oyuna katıl ⚡</button>
        </form>`;
      $('#nm').oninput = e => { $('#jtag').textContent = e.target.value.trim() || 'Adın'; };
      $('#jf').querySelectorAll('[data-av]').forEach(b => { b.onclick = () => { me.avatar = b.dataset.av; $('#jav').textContent = me.avatar; $('#jav').parentElement.classList.remove('pop'); void $('#jav').offsetWidth; $('#jav').parentElement.classList.add('pop'); $('#jf').querySelectorAll('[data-av]').forEach(x => x.classList.toggle('on', x === b)); }; });
      $('#jf').onsubmit = e => { e.preventDefault(); me.name = $('#nm').value.trim().slice(0, 16); if (!me.name) return; confirmed = true; saveMe(); sendJoin(); render(); };
      return;
    }
    if (!st || !p) { s.innerHTML = `<div class="card center"><div class="spin"></div><h2>Bağlanıyor…</h2><p class="muted">Projeksiyondaki ekranın açık olduğundan emin ol.</p></div>`; return; }
    if (st.phase === 'lobby') return renderRole(p);
    if (st.phase === 'crisis') return renderCrisis(p);
    if (p.out && st.phase !== 'results' && st.phase !== 'final') return renderOut(p);
    if (st.phase === 'setup') return renderSetup(p);
    if (st.phase === 'computing') { s.innerHTML = `<div class="card center"><div class="spin"></div><h2>Hesaplanıyor…</h2><p>Ekonomik dağıtım, Newton-Raphson güç akışı ve akış izleme çalışıyor. <b>Projeksiyona bak!</b></p></div>`; return; }
    if (st.phase === 'results') return renderResults(p);
    if (st.phase === 'final') return renderFinal(p);
  }

  function renderRole(p) {
    const prod = p.role === 'uretici';
    $('#screen').innerHTML = `<div class="card role ${p.role}">
      <div class="big">${prod ? '⚡' : '🏭'}</div>
      <h2>Merhaba ${esc(p.name)}, sen bir <b>${prod ? 'ÜRETİCİSİN' : 'FABRİKASIN'}</b></h2>
      <p>${prod ? 'Bir santral kuracaksın: teknolojini, yerini, büyüklüğünü ve teklif fiyatını sen seçeceksin. Ucuz teklif önce çalışır. Herkes ' + START_CASH + ' M TL kasayla başlar. Arsanı kasandan ödersin, her turun kârı ya da zararı kasana eklenir. Kasan eksiye düşerse iflas edip elenirsin. Sonunda en çok parası olan kazanır.' : 'Bir fabrika işleteceksin: sektörünü, yerini ve ne kadar güç çekeceğini sen seçeceksin. Herkes ' + START_CASH + ' M TL kasayla başlar. Arsanı kasandan ödersin, her turun kârı ya da zararı kasana eklenir. Kasan eksiye düşerse iflas edip elenirsin. Sonunda en çok parası olan kazanır.'}</p>
      <p class="muted">Oyun başlamayı bekliyor… Projeksiyona bak.</p></div>`;
  }
  function renderOut(p) {
    $('#screen').innerHTML = `<div class="card center out"><div class="big">💥</div><h2>İflas ettin</h2><p>${esc(p.why || '')}</p><p class="muted">Oyunu projeksiyondan izlemeye devam edebilirsin. Neden elendiğini düşün: darboğaz neredeydi?</p></div>`;
  }

  /* ------------------------------------------------ ayar ekranı */
  function renderSetup(p) {
    const prod = p.role === 'uretici';
    const locked = typeLockedAt(st.round) && !!p.cfg;      // teknoloji/sektör sadece 1. turda seçilir
    const busLocked = busLockedAt(st.round) && !!p.cfg;    // yer 1. turda seçilir, 4. turda taşınılabilir
    if (me.draft && (prod ? me.draft.sector : me.draft.tech)) me.draft = null; // başka role ait taslak
    if (busLocked) me.draft = { ...p.cfg, ...(me.draft || {}), bus: p.cfg.bus };
    if (locked) me.draft = { ...me.draft, tech: p.cfg.tech, sector: p.cfg.sector };
    const d = me.draft || {};
    const ri = ROUND_INFO[st.round];
    const typeCards = prod
      ? Object.entries(TECHS).map(([k, T]) => `<button class="tcard ${d.tech === k ? 'on' : ''}" data-type="${k}" ${locked || (busLocked && !allowedAt('uretici', k, d.bus)) ? 'disabled' : ''}>
          <div class="ti">${T.icon}</div><b>${esc(T.name)}</b>
          <dl><dt>Kurulum</dt><dd>${T.capex} M TL/MW</dd><dt>Üretim maliyeti${T.co2 ? ' (karbon dahil)' : ''}</dt><dd>${tl(techMC(k))} TL/MWh</dd><dt>Çalışma oranı</dt><dd>${T.avail ? pct(T.avail) : 'bölgeye göre'}</dd></dl>
          <small>${esc(T.note)}</small></button>`).join('')
      : Object.entries(SECTORS).map(([k, T]) => `<button class="tcard ${d.sector === k ? 'on' : ''}" data-type="${k}" ${locked || (busLocked && !allowedAt('fabrika', k, d.bus)) ? 'disabled' : ''}>
          <div class="ti">${T.icon}</div><b>${esc(T.name)}</b>
          <dl><dt>Kesilemez yük</dt><dd>%${Math.round(T.firm * 100)}</dd><dt>Ürün değeri</dt><dd>${tl(T.value)} TL/MWh</dd></dl>
          <small>${esc(T.note)}</small></button>`).join('');
    $('#screen').innerHTML = `
      <div class="roundhead"><b>${esc(ri.title)}</b><small>${esc(ri.desc)}</small><div class="wallet">💰 Kasan: <b>${mm(p.cash ?? START_CASH)}</b></div>${faultBar()}</div>
      ${locked ? `<div class="card typefix"><span class="ti">${(prod ? TECHS[d.tech] : SECTORS[d.sector])?.icon || ''}</span><div><b>${esc((prod ? TECHS[d.tech] : SECTORS[d.sector])?.name || '')}</b><small>${prod ? 'Teknolojin' : 'Sektörün'} oyunun başında seçildi ve değişmez.</small></div></div>` : `<div class="card"><h3>1 · ${prod ? 'Teknoloji' : 'Sektör'} seç <span class="tag warn">sadece bu tur</span></h3><div class="tcards">${typeCards}</div></div>`}
      <div class="card"><h3>${busLocked ? 'Şebeke haritası <span class="tag">yerin sabit</span>' : (locked ? '' : '2 · ') + 'Yer seç'}</h3><p class="muted small">${busLocked ? `Yerin ilk turda seçildi: <b>${esc(busName(d.bus))}</b>. ${st.round < MOVE_ROUND ? ' 4. turda taşınma hakkın olacak.' : ' Artık değişmez.'}` : st.round === MOVE_ROUND ? `<b>Taşınma turu:</b> istersen boş bir arsaya geçebilirsin. Taşınırsan yeni arsanın bedelini ödersin, kalırsan bir şey ödemezsin.` : 'Bir trafo merkezine dokun. Hat üzerindeki sayılar kapasiteyi (MW) gösterir. <b>Dikkat: yerin 3. turun sonuna kadar değişmez.</b>'}</p>
        <div id="mini">${miniMap(d.bus)}</div><div id="businfo"></div></div>
      <div class="card"><h3>${locked ? '' : '3 · '}${prod ? 'Kapasite ve teklif' : 'Talep'}</h3><div id="sliders"></div></div>
      <div class="card"><h3>Özet</h3><div id="calc"></div></div>
      <div class="sticky"><span id="okstate"></span><button class="primary" id="okbtn">Onayla ✓</button></div>`;
    $('#screen').querySelectorAll('[data-type]').forEach(b => b.onclick = () => {
      if (prod) me.draft = { ...(me.draft || {}), tech: b.dataset.type };
      else me.draft = { ...(me.draft || {}), sector: b.dataset.type };
      if (me.draft.bus && !allowedAt(p.role, b.dataset.type, me.draft.bus)) me.draft.bus = null;
      $('#mini').innerHTML = miniMap(me.draft.bus); bindMini(p, busLocked);
      $('#screen').querySelectorAll('[data-type]').forEach(x => x.classList.toggle('on', x === b));
      fillDefaults(p); changed(p);
    });
    bindMini(p, busLocked);
    renderSliders(p); changed(p, true);
    $('#okbtn').onclick = () => {
      if (!complete(p)) { toast('Önce tüm seçimleri yap'); return; }
      sendCfg(true); okPending = true; updateLive();
    };
  }
  let okPending = false;
  function fillDefaults(p) {
    const d = me.draft; const prod = p.role === 'uretici';
    if (prod) d.mw ??= 40; else d.mw ??= 20;
    renderSliders(p);
  }
  function complete(p) { const d = me.draft; return d && d.bus && (p.role === 'uretici' ? d.tech : d.sector) && d.mw; }
  function miniMap(sel) {
    const sc = st?.scale || 1;
    const p = myP(); const d = me.draft || {};
    const busCounts = {}; st?.players?.forEach(q => { if (q.cfg?.bus && !q.out && q.id !== p?.id) busCounts[q.cfg.bus] = (busCounts[q.cfg.bus] || 0) + 1; });
    const coast = []; for (let z = -56; z <= 62; z += 4) coast.push(`${(-32 + 2.5 * Math.sin(z * 0.09) + 1.5 * Math.cos(z * 0.23)).toFixed(1)},${z}`);
    const sea = `<polygon points="-80,-56 ${coast.join(' ')} -80,62" fill="#1d5f93"/>`;
    const river = `<polyline points="37,33 31,34 26,35 20,38 8,36 -4,40 -16,44 -28,47 -40,50" fill="none" stroke="#47b6e6" stroke-width="2.2" stroke-linecap="round"/><circle cx="27" cy="33" r="5" fill="#47b6e6"/>`;
    const peaks = BUSES.filter(b => b.region === 'dag').map(b => `<path d="M${b.x - 9},${b.z + 6} L${b.x},${b.z - 8} L${b.x + 9},${b.z + 6}Z" fill="#6b6f63" opacity=".55"/>`).join('');
    // kim nerede: bara -> oyuncu
    // kendimi sadece bir yerde göster: telefondaki seçim (taslak) ana ekrandaki eski yerin önüne geçer
    const occ = {}; st?.players?.forEach(q => { if (q.cfg?.bus && !q.out && q.id !== p?.id) occ[q.cfg.bus] = q; });
    const myBus = d.bus || p?.cfg?.bus;
    if (myBus && p && !occ[myBus]) occ[myBus] = { ...p, cfg: { ...(p.cfg || {}), ...d, bus: myBus } };
    const setup = st?.phase === 'setup';
    const lineOn = (f, t, i) => st?.sys?.lines?.[i] && !setup ? st.sys.lines[i].active !== false : !!(occ[f] && occ[t]);
    const faults = new Set(st?.faults || []);
    const ls = LINES.map(([f, t, , , , cap, kind], i) => {
      if (faults.has(i)) { const A = BUSES[BUS_IDX[f]], B = BUSES[BUS_IDX[t]]; return `<line x1="${A.x}" y1="${A.z}" x2="${B.x}" y2="${B.z}" class="fault"/><text x="${(A.x + B.x) / 2}" y="${(A.z + B.z) / 2 + 1.5}" class="ftx">⚡</text>`; }
      if (!lineOn(f, t, i)) return '';
      const A = BUSES[BUS_IDX[f]], B = BUSES[BUS_IDX[t]]; const binding = st?.sys?.lines?.[i]?.binding;
      return `<line x1="${A.x}" y1="${A.z}" x2="${B.x}" y2="${B.z}" class="${binding ? 'bind' : ''} ${kind === 2 ? 'cb' : ''}" stroke-width="${0.5 + cap / 40}"/><text x="${(A.x + B.x) / 2}" y="${(A.z + B.z) / 2}" class="cap">${Math.round(cap * sc)}</text>`;
    }).join('');
    const bs = BUSES.map(b => {
      const q = occ[b.id], mineRole = p && slotOf(b.id) === p.role, me2 = q && q.id === p?.id;
      // kendi rolünün arsaları her zaman; karşı tarafınkiler sadece doluysa (ya da sonuçta aktifse)
      const activeRes = !setup && st?.sys?.lines && LINES.some(([f, t], i) => (f === b.id || t === b.id) && st.sys.lines[i]?.active);
      if (!mineRole && !q && !activeRes) return '';
      const taken = setup && q && !me2;
      const kind = p?.role === 'uretici' ? d.tech : d.sector;
      const ok = !taken && (!setup || !p || !mineRole || !kind || allowedAt(p.role, kind, b.id));
      const col = ROLE_COLOR[slotOf(b.id)];
      const icon = q ? (q.avatar || (q.role === 'uretici' ? '⚡' : '🏭')) : '';
      const label = me2 ? 'SEN' : q ? esc(q.name).slice(0, 8) : '';
      return `<g data-bus="${b.id}" class="bus ${sel === b.id ? 'sel' : ''} ${ok ? '' : 'no'} ${taken ? 'taken' : ''} ${me2 ? 'me' : ''}" transform="translate(${b.x},${b.z})"><circle r="8" class="hit"/><circle r="${q ? 5 : 3.6}" fill="${q ? col : '#0b1220'}" stroke="${col}" stroke-width="${q ? .6 : 1.2}"/><text y="1.8" class="bid">${q ? icon : b.id}</text>${label ? `<text y="10" class="pname">${label}</text>` : ''}</g>`;
    }).join('');
    return `<svg viewBox="-74 -54 140 118" class="minimap"><rect x="-80" y="-56" width="160" height="120" fill="#4d8a3c"/>${sea}${river}${peaks}${ls}${bs}</svg>`;
  }
  function faultBar() {
    const f = st?.faults || [];
    if (!f.length) return '';
    let mine = '';
    const bus = myP()?.cfg?.bus ?? me.draft?.bus;
    if (bus != null) {
      const myLines = LINES.map((L, l) => l).filter(l => LINES[l][0] === bus || LINES[l][1] === bus);
      const broken = myLines.filter(l => f.includes(l)), alive = myLines.filter(l => !f.includes(l));
      const other = l => busName(LINES[l][0] === bus ? LINES[l][1] : LINES[l][0]);
      if (broken.length) mine = `<br><b>Senin ${myLines.length} hattından ${broken.length} tanesi koptu.</b> ${alive.length ? `Enerjin geriye kalan ${alive.map(l => `<b>${esc(other(l))}</b>`).join(', ')} hattı üzerinden dolaşarak gidiyor; yol uzadığı için hat ücretin artabilir.` : ''}`;
    }
    return `<div class="faultbar">⚡ Arızalı hat: ${f.map(l => `${esc(busName(LINES[l][0]))} – ${esc(busName(LINES[l][1]))}`).join(', ')}. Bu tur elektrik buradan geçemez.${mine}</div>`;
  }
  function takenByOthers() { const p = myP(); return new Set((st?.players || []).filter(q => q.id !== p?.id && q.cfg?.bus && !q.out).map(q => q.cfg.bus)); }
  function bindMini(p, locked) {
    $('#mini').querySelectorAll('[data-bus]').forEach(g => g.onclick = () => {
      if (locked) return;
      const id = Number(g.dataset.bus);
      if (takenByOthers().has(id)) { const q = st.players.find(x => x.cfg?.bus === id && x.id !== p.id); toast(`Bu bölge dolu: ${q?.name || 'başka bir oyuncu'} seçti. Her bölgeye tek oyuncu.`); return; }
      const kind = p.role === 'uretici' ? me.draft?.tech : me.draft?.sector;
      if (kind && !allowedAt(p.role, kind, id)) { toast(p.role === 'fabrika' ? 'Denizin ortasına fabrika kurulamaz' : `${TECHS[kind].name} bu bölgede kurulamaz (açık denizde sadece rüzgâr, hidro sadece dağ tepesinde)`); return; }
      me.draft = { ...(me.draft || {}), bus: id };
      $('#mini').innerHTML = miniMap(id); bindMini(p, locked);
      fillDefaults(p); changed(p);
    });
    busInfo(p);
  }
  function busInfo(p) {
    const d = me.draft; const el = $('#businfo'); if (!el) return;
    if (!d?.bus) { el.innerHTML = '<p class="muted">Henüz yer seçmedin.</p>'; return; }
    const B = BUSES[BUS_IDX[d.bus]], R = REGIONS[B.region];
    const lfee = lineFeeFor(p.role, d.bus, (st?.players || []).filter(q => q.cfg), p.id, st?.faults || []);
    const what = p.role === 'fabrika' ? 'santral' : 'fabrika';
    const conn = lfee.hops == null ? `<p class="small muted">Henüz hiç ${what} seçilmedi. Yakınında ${what} olmazsa hat ücreti ödersin.</p>`
      : lfee.hops <= 1 ? `<p class="small ok">✅ Hemen yanında ${what} var: hat ücreti yok.</p>`
      : `<p class="small warn">⚠️ Yakınında ${what} yok, en yakını ${lfee.hops} hat uzakta. Hat ücreti: <b>+${tl(lfee.fee)} TL/MWh</b>. ${p.role === 'fabrika' ? 'Bir santrale' : 'Bir fabrikaya'} komşu bir bölge seçersen ücret düşer.</p>`;
    el.innerHTML = `<div class="businfo"><i style="background:${R.color}"></i><div><b>${esc(busName(B.id))}</b> · ${esc(R.name)}<small>${esc(R.desc)} Rüzgâr KF ${pct(R.wind)} · Güneş KF ${pct(R.solar)} · Arsa ×${R.land}</small></div></div>${conn}`;
  }
  function renderSliders(p) {
    const el = $('#sliders'); if (!el) return;
    const d = me.draft || {}; const prod = p.role === 'uretici';
    if (prod) {
      if (!d.tech || !d.bus) { el.innerHTML = '<p class="muted">Önce teknoloji ve yer seç.</p>'; return; }
      const max = Math.min(LIMITS.producerMW[1], maxProducerMW(d.tech, d.bus));
      if (max < LIMITS.producerMW[0]) { el.innerHTML = `<p class="bad">Bu bölgede bütçen ${LIMITS.producerMW[0]} MW'lık ${esc(TECHS[d.tech].name)} santraline yetmiyor. Daha ucuz bir bölge seç.</p>`; d.mw = null; return; }
      d.mw = Math.min(max, Math.max(LIMITS.producerMW[0], d.mw || 40));
      const R = offerRange(d.tech);
      d.offer = Math.min(R.hi, Math.max(R.lo, d.offer || R.ref));
      el.innerHTML = `
        <label>Kurulu güç: <b id="vmw">${d.mw} MW</b><input type="range" id="smw" min="${LIMITS.producerMW[0]}" max="${max}" step="1" value="${d.mw}"><small>Bütçen bu bölgede en fazla ${max} MW'a yetiyor.</small></label>
        <label>Teklif fiyatın: <b id="vof">${tl(d.offer)} TL/MWh</b><input type="range" id="sof" min="${R.lo}" max="${R.hi}" step="10" value="${d.offer}"><small>${esc(TECHS[d.tech].name)} için ortalama teklif <b>${tl(R.ref)} TL</b>. İzin verilen aralık ${tl(R.lo)}–${tl(R.hi)} TL.</small></label>
        <p class="small muted">Ucuz teklif verenler önce çalıştırılır. Çalıştırılırsan baranın piyasa fiyatından (LMP) ödenirsin; bu fiyat teklifinden düşük olamaz. Teklifin çok yüksekse daha ucuz biri senin yerine çalışır.</p>`;
      $('#smw').oninput = e => { d.mw = +e.target.value; $('#vmw').textContent = d.mw + ' MW'; changed(p); };
      $('#sof').oninput = e => { d.offer = +e.target.value; $('#vof').textContent = tl(d.offer) + ' TL/MWh'; changed(p); };
    } else {
      if (!d.sector || !d.bus) { el.innerHTML = '<p class="muted">Önce sektör ve yer seç.</p>'; return; }
      const S = SECTORS[d.sector];
      el.innerHTML = `
        <label>Talep: <b id="vmw">${d.mw} MW</b><input type="range" id="smw" min="${LIMITS.factoryMW[0]}" max="${LIMITS.factoryMW[1]}" step="1" value="${d.mw}"><small>Daha büyük fabrika daha çok katma değer üretir ama faturası da büyür.</small></label>
        <p class="small muted">Elektriği bulunduğun baranın fiyatından (LMP) alırsın. ${S.firm < 1 ? `Fiyat ürününün değerini (${tl(S.value)} TL/MWh) aşarsa esnek kısmın (%${Math.round((1 - S.firm) * 100)}) otomatik kısılır.` : 'Yükünün tamamı kesilemez.'}</p>`;
      $('#smw').oninput = e => { d.mw = +e.target.value; $('#vmw').textContent = d.mw + ' MW'; changed(p); };
    }
  }
  function changed(p, initial = false) {
    busInfo(p); calc(p);
    if (!initial) { okPending = false; saveMe(); if (complete(p)) sendCfg(false); }
    updateLive();
  }
  function calc(p) {
    const el = $('#calc'); if (!el) return;
    const d = me.draft;
    if (!complete(p)) { el.innerHTML = '<p class="muted">Seçimlerini tamamlayınca hesap burada görünecek.</p>'; return; }
    const B = BUSES[BUS_IDX[d.bus]];
    if (p.role === 'uretici') {
      const capex = capexOf(d), cf = techCF(d.tech, B.region), avail = d.mw * cf, fixed = capex * 1e6 * CRF_DAY, mc = techMC(d.tech);
      const be = avail > 0 ? mc + fixed / (avail * HOURS) : Infinity;
      el.innerHTML = `${landRows(p)}<div class="budget"><i style="width:${Math.min(100, 100 * capex / PRODUCER_BUDGET)}%"></i></div>
        ${rows([['Yatırım', `${tl(capex)} / ${tl(PRODUCER_BUDGET)} milyon TL`], ['Kullanılabilir güç', `${f1(avail)} MW (KF ${pct(cf)})`], ['Marjinal maliyet', `${tl(mc)} TL/MWh`], ['Teklifin', `${tl(d.offer)} TL/MWh`], ['Günlük sabit maliyet', mtl(fixed)], ['Başa baş fiyat (tam çalışırsa)', `<b>${tl(be)} TL/MWh</b>`, be > PRICE_CAP ? 'bad' : ''], ['Başa baş için gereken bara fiyatı', be > PRICE_CAP ? 'tavanın üstünde' : 'yaklaşık bu kadar', be > PRICE_CAP ? 'bad' : '']])}
        ${be > PRICE_CAP ? '<p class="bad small">Tavan fiyatta bile sabit maliyetini çıkaramayabilirsin.</p>' : ''}`;
    } else {
      const S = SECTORS[d.sector]; const firm = d.mw * S.firm;
      const bill = pr => d.mw * pr * HOURS;
      el.innerHTML = `${landRows(p)}${rows([['Kesilemez yük', `${f1(firm)} MW`], ['Esnek yük', `${f1(d.mw - firm)} MW`], ['Tahmini günlük fatura (3.400 TL/MWh)', mtl(bill(PRICE_CAP))], ['Karşılanmayan talep cezası', `${tl(2000)} TL/MWh`], ['Elenme', 'kasa eksiye düşerse iflas']])}
        ${S.firm < MIN_SERVED ? `<p class="warn small">Dikkat: kesilemez yükün %${Math.round(S.firm * 100)}. Esnek teklifin düşük kalırsa üretimin kısılır, karşılanmayan her MWh için ceza ödersin.</p>` : ''}`;
    }
  }
  function landRows(p) {
    const d = me.draft, land = landCost(d.bus, d.mw), cash = p.cash ?? START_CASH;
    const R = REGIONS[BUSES[BUS_IDX[d.bus]].region];
    const moving = st.round === MOVE_ROUND && p.cfg && d.bus !== p.cfg.bus;
    const pays = st.round <= 2 || moving;
    const note = st.round === 1 ? 'Antrenmanda ödenmez, 2. turda kasandan düşülür.' : st.round === 2 ? 'Bu turun sonunda kasandan düşülecek.' : moving ? 'Taşınıyorsun: yeni arsanın bedeli bu tur kasandan düşülecek.' : 'Arsan zaten ödendi.';
    return `<div class="wallet card2">${rows([['Kasan', `<b>${mm(cash)}</b>`], pays && ['Arsa bedeli', `${mm(land)} <small>(${esc(R.name)})</small>`], pays && ['Arsadan sonra', mm(cash - land), cash - land < 5 ? 'bad' : '']])}<small class="muted">${note} Her tur ${PERIOD_DAYS} günlük kâr/zarar kasana eklenir.</small></div>`;
  }
  function updateLive() {
    renderConn();
    const p = myP(); if (!p || !st) return;
    if (st.phase === 'setup' && me.draft?.bus) busInfo(p);
    const el = $('#okstate');
    if (el) {
      const okNow = p.ok && !okPending ? true : p.ok;
      el.innerHTML = okNow ? '<span class="tag ok">✓ Onaylandı</span> <small>Değiştirebilirsin</small>' : okPending ? '<span class="tag warn">Gönderiliyor…</span>' : '<span class="tag">Onaylanmadı</span>';
      if (p.ok) okPending = false;
      const b = $('#okbtn'); if (b) b.textContent = p.ok ? 'Güncelle ✓' : 'Onayla ✓';
    }
  }

  /* ------------------------------------------------ frekans krizi */
  let krs = null, myTaps = 0, wasShed = false;
  const fz = v => (v ?? 50).toLocaleString(LOC, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function renderCrisis(p) {
    const s = $('#screen'), c = st.crisis || {};
    myTaps = 0; wasShed = false; onKr.scrolled = false;
    const trip = st.players.find(q => q.id === c.trip);
    const head = c.head?.[p.id] || 0;
    let body;
    if (p.out) body = `<p class="klead">Seyirci olarak izliyorsun. Projeksiyona bak!</p>`;
    else if (p.id === c.trip) body = `<div class="kbig">🔥</div><h3 class="center">Santralin devre dışı kaldı!</h3><p class="klead">Türbin koruması açtı, şebekeden birden <b>${f1(c.lossMW)} MW</b> kayboldu. Diğer üreticiler açığı kapatmaya çalışıyor. Bu senin suçun değil, kasan etkilenmez.</p>`;
    else if (p.role === 'uretici' && head > 0) body = `<p class="klead">${trip ? '<b>' + esc(trip.name) + '</b> adlı oyuncunun santrali' : 'Bir santral'} düştü, şebekeden <b>${f1(c.lossMW)} MW</b> kayboldu! Rezerv ver, şehri karanlıktan kurtar. <b>İlk 3 saniyede basan bonus alır.</b></p>
      <button id="kbtn" class="kbtn"><b>⚡ REZERV VER</b><span>+${f1(head / c.taps)} MW</span></button>
      <div class="kdots" id="kdots">${'<i></i>'.repeat(c.taps)}</div><p id="kmine" class="center">Henüz rezerv vermedin. ${c.taps} kez basabilirsin.</p>`;
    else {
      const dh = c.drHead?.[p.id] || 0;
      body = `<p class="klead">${trip ? '<b>' + esc(trip.name) + '</b> adlı oyuncunun santrali' : 'Bir santral'} düştü, frekans düşüyor! Frekans <b>49,0 Hz</b>'in altına inerse röleler fabrikaları sırayla kapatır (−0,5 M TL).</p>
        ${dh ? `<p class="klead">Kesilebilir yükünü <b>gönüllü</b> kapatırsan şebekeye yardım edersin, rölenin seni kesmesinden kurtulursun ve teşvik alırsın.</p><button id="kdr" class="kbtn dr"><b>🔌 YÜKÜMÜ AT</b><span>−${f1(dh)} MW</span></button>` : `<p class="small muted">Sektörünün yükü kesilemez, gönüllü yük atamazsın.</p>`}
        <div id="klight" class="klight">💡 Işıkların yanıyor</div>`;
    }
    s.innerHTML = `<div class="kphone" id="kph"><div class="ktag">⚠ FREKANS KRİZİ</div><div class="kfreq"><span id="kpf">50,00</span><small>Hz</small></div><div class="kpbar"><i id="kpt"></i></div><p id="kneedp" class="center small"></p>${body}<div id="kres"></div></div>`;
    s.scrollTop = 0; window.scrollTo(0, 0); document.querySelector('#ph')?.scrollTo?.(0, 0);
    navigator.vibrate?.([300, 120, 300, 120, 300]);
    const b = $('#kbtn');
    if (b) b.onclick = () => {
      if (myTaps >= c.taps || (krs && (!krs.open || krs.need <= 0.05))) return;
      myTaps++;
      net?.pub(room + '/up', { t: 'res', pid: me.pid, n: myTaps });
      navigator.vibrate?.(40);
      b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit');
      $('#kdots').querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < myTaps));
      if (myTaps >= c.taps) b.disabled = true;
    };
    const dbtn = $('#kdr');
    if (dbtn) dbtn.onclick = () => {
      if (krs && (!krs.open || krs.need <= 0.05)) return;
      net?.pub(room + '/up', { t: 'dr', pid: me.pid }); navigator.vibrate?.(60);
      dbtn.disabled = true; dbtn.innerHTML = '<b>🔌 Gönderildi</b>';
    };
    if (krs) onKr(krs);
  }
  function onKr(d) {
    krs = d;
    if (st?.phase !== 'crisis' || !$('#kph')) return;
    const f = d.f;
    $('#kpf').textContent = fz(f);
    $('#kph').className = 'kphone ' + (f >= 49.8 ? 'ok' : f >= 49.0 ? 'warn' : 'bad');
    $('#kpt').style.width = `${Math.min(100, 100 * d.t / (d.dur || 5))}%`;
    $('#kneedp').textContent = d.done ? '' : d.need > 0.05 ? `Kalan açık: ${f1(d.need)} MW` : ((d.shed || []).length ? 'Açık kapandı (yük atıldı)' : 'Açık kapandı, rezerv ihtiyacı doldu ✓');
    const mine = d.res?.[me.pid];
    if ($('#kmine') && mine) $('#kmine').innerHTML = `Verdiğin rezerv: <b>${f1(mine)} MW</b>`;
    if ($('#kbtn') && (!d.open || d.need <= 0.05)) $('#kbtn').disabled = true;
    if ($('#kdr') && (!d.open || d.need <= 0.05)) $('#kdr').disabled = true;
    const myDr = d.dr?.[me.pid];
    const shed = (d.shed || []).includes(me.pid);
    if (myDr && $('#klight')) { $('#klight').className = 'klight dr'; $('#klight').textContent = `🔌 ${f1(myDr)} MW yükünü gönüllü attın, şebekeye yardım ettin`; }
    const L = $('#klight');
    if (L && !myDr) { L.className = 'klight' + (shed ? ' off' : ''); L.textContent = shed ? '🌑 Fabrikanın yükü atıldı, ışıklar söndü!' : '💡 Işıkların yanıyor'; }
    if (shed && !wasShed) { wasShed = true; navigator.vibrate?.([600]); }
    if (d.done && d.sum) {
      if ($('#kbtn')) { $('#kbtn').remove(); $('#kdots')?.remove(); }
      $('#kdr')?.remove();
      const pay = d.pay?.[me.pid], sec = d.sum.first?.[me.pid];
      const okk = d.sum.stages === 0;
      $('#kres').innerHTML = `<div class="card ${okk ? 'okc' : 'badc'}"><h3>${okk ? '✅ Frekans kurtarıldı!' : '⚠ Yük atıldı'}</h3>
        <p>En düşük frekans <b>${fz(d.sum.nadir)} Hz</b>.${sec != null ? ` Sen <b>${f1(sec)} saniyede</b> tepki verdin.` : ''}</p>
        ${pay ? `<p class="big ${pay > 0 ? 'ok' : 'bad'}">${pay > 0 ? '+' : ''}${mm(pay)}</p>` : ''}
        <p class="muted small">${d.sum.money ? 'Kasana işlendi.' : 'Antrenman turu: para işlenmedi.'} Projeksiyona bak!</p></div>`;
      if (!onKr.scrolled) { onKr.scrolled = true; $('#kres').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    }
  }

  /* ------------------------------------------------ sonuç ekranı */
  function renderResults(p) {
    const r = st.res?.[p.id];
    const s = $('#screen');
    if (!r) { s.innerHTML = `<div class="card center"><h2>Bu turda yoktun</h2></div>`; return; }
    const res = { lmp: st.sys.lmp, binding: st.sys.binding };
    const tips = tipsFor(p, r, res);
    const all = Object.entries(st.res).sort((a, b) => b[1].cashAfter - a[1].cashAfter);
    const rank = all.findIndex(([id]) => id === p.id) + 1;
    const nm = id => (id === '__import' ? 'Ulusal şebeke' : st.players.find(x => x.id === id)?.name || '?');
    const justOut = p.out && p.outRound === st.round;
    const risk = st.round === 1 && r.fail.length;
    const head = justOut ? `<div class="banner bad">💥 İFLAS ETTİN: ${esc(p.why)}</div>` : risk ? `<div class="banner warn">⚠️ Gerçek tur olsaydı iflas ederdin (kasa ${mm(r.cashAfter)}).</div>` : st.round >= 2 ? `<div class="banner ok">✅ Ayaktasın! Kasan: ${mm(r.cashAfter)}</div>` : '<div class="banner ok">✅ Antrenman turu: kasan değişmedi</div>';
    const wallet = `<div class="card"><h3>💰 Kasa ${r.practice ? '<span class="tag">antrenman: olsaydı</span>' : ''}</h3>${rows([r.crisis && ['…içindeki frekans krizi ' + (r.crisis > 0 ? 'ödülü' : 'kaybı'), (r.crisis > 0 ? '+' : '') + mm(r.crisis), r.crisis > 0 ? 'ok' : 'bad'], ['Tur başı kasa', mm(r.cashBefore)], r.land && ['Arsa bedeli', '−' + mm(r.land), 'bad'], ['Bu turun kâr/zararı (' + PERIOD_DAYS + ' gün)', (r.delta >= 0 ? '+' : '') + mm(r.delta), r.delta < 0 ? 'bad' : 'ok'], r.penalty > 0 && ['…içindeki üretim kaybı cezası', mtl(r.penalty * PERIOD_DAYS)], ['Tur sonu kasa', `<b>${mm(r.cashAfter)}</b>`, r.cashAfter < 0 ? 'bad' : '']])}</div>`;
    const body = p.role === 'uretici' ? rows([
      ['Üretim', `<b>${f1(r.P)} MW</b> / ${f1(r.avail)} MW mevcut`],
      ['Baranın fiyatı (LMP)', `<b>${tl(r.lmp)} TL/MWh</b>`],
      ['Gelir', mtl(r.revenue)], ['Değişken maliyet', mtl(r.varCost)], ['Sabit maliyet', mtl(r.fixed)], r.netFee > 0 && ['Hat ücreti', mtl(r.netFee)],
      ['Günlük kâr', `<b>${mtl(r.profit)}</b>`, r.profit < 0 ? 'bad' : 'ok'],
      ['CO₂', `${tl(r.co2)} ton`],
      ['Elektriğin gittiği yerler', r.to.map(t => `${esc(nm(t.id))}: ${f1(t.mw)} MW`).join('<br>') || '—'],
    ]) : rows([
      ['Karşılanan', `<b>${f1(r.served)} / ${r.req} MW</b> (${pct(r.ratio)})`, r.ratio < MIN_SERVED ? 'bad' : ''],
      ['Baranın fiyatı (LMP)', `<b>${tl(r.lmp)} TL/MWh</b>`],
      ['Günlük fatura', mtl(r.bill)], r.netFee > 0 && ['Hat ücreti', mtl(r.netFee)],
      ['Üretim değeri', mtl(r.value)],
      ['Günlük kâr', `<b>${mtl(r.profit)}</b>`, r.profit < 0 ? 'bad' : 'ok'],
      ['Elektriğin geldiği yerler', r.from.map(t => `${esc(nm(t.id))}: ${f1(t.mw)} MW`).join('<br>') || '—'],
    ]);
    // darboğazlar: kim kimle, hangi hatta
    const here = bus => st.players.filter(q => q.cfg?.bus === bus && !q.out);
    const who = bus => here(bus).map(q => `${q.role === 'uretici' ? '⚡' : '🏭'}${q.avatar || ''}${q.id === p.id ? '<b>Sen</b>' : esc(q.name)}`).join(', ') || '<i>kimse yok</i>';
    const myBus = p.cfg?.bus;
    const binds = (st.sys.binding || []).map(b => {
      const L = LINES[b.line], fl = st.sys.lines?.[b.line]?.P ?? 0;
      const [fromB, toB] = fl >= 0 ? [L[0], L[1]] : [L[1], L[0]];
      const mine = fromB === myBus || toB === myBus;
      const lf = st.sys.lmp[BUS_IDX[fromB]], lt = st.sys.lmp[BUS_IDX[toB]];
      return { mine, html: `<li class="${mine ? 'mine' : ''}">${mine ? '<span class="tag warn">seni etkiliyor</span> ' : ''}<b>${esc(busName(fromB))} → ${esc(busName(toB))}</b> hattı dolu
        <div class="bwho"><div><small>Gönderen taraf · ${tl(lf)} TL</small>${who(fromB)}</div><span>➜</span><div><small>Alan taraf · ${tl(lt)} TL</small>${who(toB)}</div></div></li>` };
    }).sort((x, y) => y.mine - x.mine);
    const key = p.role === 'uretici'
      ? rows([['Ürettiğin', `<b>${f1(r.P)} / ${f1(r.avail)} MW</b>`], ['Satış fiyatın', `<b>${tl(r.lmp)} TL/MWh</b>`], r.lineFee > 0 && ['Hat ücreti', `−${tl(r.lineFee)} TL/MWh <small>(en yakın fabrika ${r.hops} hat ötede)</small>`, 'bad'], r.qPay > 1000 && ['Gerilim desteği (reaktif güç)', `+${mtl(r.qPay)} <small>(${f1(r.qOut)} Mvar)</small>`, 'ok'], ['Günlük kâr', `<b>${mtl(r.profit)}</b>`, r.profit < 0 ? 'bad' : 'ok']])
      : rows([['Aldığın enerji', `<b>${f1(r.served)} / ${r.req} MW</b>`, r.ratio < MIN_SERVED ? 'bad' : ''], ['Ödediğin fiyat', `<b>${tl(r.lmp)} TL/MWh</b>`], r.lineFee > 0 && ['Hat ücreti', `+${tl(r.lineFee)} TL/MWh <small>(en yakın santral ${r.hops} hat ötede)</small>`, 'bad'], r.V != null && ['Baranın gerilimi', `${(r.V).toLocaleString(LOC, { minimumFractionDigits: 3, maximumFractionDigits: 3 })} pu${r.vPen > 0 ? ` <small>düşük gerilim cezası −${mtl(r.vPen)}</small>` : r.V < 0.97 ? ' <small>sınıra yakın</small>' : ''}`, r.vPen > 0 ? 'bad' : r.V < 0.97 ? 'warn' : ''], ['Günlük kâr', `<b>${mtl(r.profit)}</b>`, r.profit < 0 ? 'bad' : 'ok']]);
    const autoNote = p.auto ? `<div class="card autonote">⏱ Süre dolduğunda seçimin tamamlanmamıştı, bu yüzden boş bir arsa ve tesis sana <b>otomatik atandı</b>: ${esc(typeLabel(p))} · ${esc(busName(p.cfg?.bus))}. Oyundasın!</div>` : '';
    s.innerHTML = `${head}${autoNote}${faultBar()}
      <div class="card"><div class="scorebox"><div><span>Kasan</span><b>${Math.round(r.cashAfter)} M</b></div><div><span>Bu tur</span><b class="${r.delta < 0 ? 'neg' : ''}">${r.delta >= 0 ? '+' : ''}${Math.round(r.delta)} M</b></div></div>${key}<p class="small muted center">Sıralama gizli: finalde projeksiyonda açıklanacak 🤫</p></div>
      ${tips.length ? `<div class="card"><h3>💡 Mühendis notu</h3><ul class="tips">${tips.slice(0, 2).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
      <div class="card"><h3>🚧 Darboğazlar</h3><div id="mini">${miniMap(myBus)}</div>
        <p class="small muted">Kırmızı hatlar dolu. Sarı "SEN" senin yerin.</p>
        ${binds.length ? `<ul class="binds">${binds.map(x => x.html).join('')}</ul>` : '<p class="ok">Bu turda dolu hat yok, şebeke rahat.</p>'}</div>
      <details class="card more"><summary>Detaylar (gelir, maliyet, kasa hesabı)</summary>${body}${wallet.replace('<div class="card">', '<div>')}</details>
      <p class="muted center small">${st.round === LAST_ROUND ? 'Final sonuçları projeksiyonda!' : st.round + 1 === MOVE_ROUND ? 'Sonraki tur taşınma turu: istersen teknolojine uygun boş bir arsaya geçebilirsin!' : st.round + 1 === LAST_ROUND ? 'Sıradaki tur final: sadece büyüklük ve teklif değişebilir.' : 'Sonraki turda yerin ve teknolojin aynı kalır; büyüklüğünü ve teklifini değiştirebilirsin.'}</p>`;
  }
  function renderFinal(p) {
    const pod = (st.podium && st.podium[p.role]) || [];
    const i = pod.indexOf(p.id);
    const nm = id => { const q = st.players.find(x => x.id === id); return q ? `${q.avatar || ''} ${q.name}` : '?'; };
    const lg = p.role === 'uretici' ? 'üretici' : 'fabrika';
    const mates = st.players.filter(x => !x.out && x.role === p.role).sort((a, b) => (b.cash ?? 0) - (a.cash ?? 0));
    $('#screen').innerHTML = `<div class="card center final">
      <div class="big">${i === 0 ? '👑' : i > 0 ? '🏅' : '🏁'}</div>
      <h2>${i === 0 ? `EN İYİ ${lg.toLocaleUpperCase('tr')} SENSİN!` : i > 0 ? `${lg[0].toLocaleUpperCase('tr') + lg.slice(1)} liginde ${i + 1}. oldun!` : 'Oyun bitti'}</h2>
      <p>Kasan: <b>${mm(p.cash)}</b>${p.out ? ' · iflas ettin' : ` · ${lg} liginde sıran: <b>${mates.findIndex(x => x.id === p.id) + 1}/${mates.length}</b>`}</p>
      <ol class="podiumlist">${pod.map(id => `<li>${esc(nm(id))} · ${mm(st.players.find(x => x.id === id)?.cash)}</li>`).join('')}</ol>
      <p class="muted">Teşekkürler! Diğer ligin şampiyonları projeksiyonda.</p></div>`;
  }
  function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; $('#toasts').appendChild(t); setTimeout(() => t.remove(), 3200); }

  window.__ee303inject = d => { st = d; onState(); }; // test/prova kancası
  boot();
}
