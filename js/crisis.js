// Frekans krizi: projeksiyon katmanı (gösterge, canlı grafik, güç dengesi, tepki akışı) ve sesler
import { LOC, T } from './i18n.js';
import { CRISIS as C, F0 } from './freq.js';
import { esc } from './common.js';

const F_MIN = 48.4, F_MAX = 50.4;
const fmt = (v, d = 2) => v.toLocaleString(LOC, { minimumFractionDigits: d, maximumFractionDigits: d });
const fColor = f => (f >= 49.8 ? '#22e06b' : f >= 49.0 ? '#facc15' : '#ff3b3b');

// yarım daire gösterge: açı 180° (48,4 Hz) → 0° (50,4 Hz)
function arcPath(f1, f2, r) {
  const a = f => Math.PI * (1 - (f - F_MIN) / (F_MAX - F_MIN));
  const p = f => [150 + r * Math.cos(a(f)), 150 - r * Math.sin(a(f))];
  const [x1, y1] = p(f1), [x2, y2] = p(f2);
  return `M${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 0 1 ${x2.toFixed(1)},${y2.toFixed(1)}`;
}

export function buildCrisisOverlay(host, info) {
  const el = document.createElement('div');
  el.id = 'crisis';
  el.innerHTML = `
    <div class="kbanner"><b>⚠ FREKANS KRİZİ</b><span>${esc(info.tripLabel)} devre dışı kaldı: <b>−${fmt(info.lossMW, 1)} MW</b></span><em>AĞIR ÇEKİM ×${C.slow}</em></div>
    <div class="kbody">
      <div class="kgauge">
        <svg viewBox="0 0 300 175">
          <path d="${arcPath(F_MIN, 48.6, 120)}" class="ka r"/><path d="${arcPath(48.6, 49.0, 120)}" class="ka r2"/>
          <path d="${arcPath(49.0, 49.8, 120)}" class="ka y"/><path d="${arcPath(49.8, 50.2, 120)}" class="ka g"/><path d="${arcPath(50.2, F_MAX, 120)}" class="ka y"/>
          ${[48.5, 49, 49.5, 50].map(f => { const a = Math.PI * (1 - (f - F_MIN) / (F_MAX - F_MIN)); return `<text x="${(150 + 92 * Math.cos(a)).toFixed(1)}" y="${(154 - 92 * Math.sin(a)).toFixed(1)}">${fmt(f, 1)}</text>`; }).join('')}
          <g id="kneedle"><line x1="150" y1="150" x2="150" y2="42"/><circle cx="150" cy="150" r="9"/></g>
        </svg>
        <div class="kf"><span id="kfv">50,00</span><small>Hz</small></div>
        <div class="kmeta"><span>df/dt <b id="krocof">0,00</b> Hz/s</span><span>t = <b id="kt">0,0</b> s</span><span>en düşük <b id="knadir">50,00</b></span></div>
      </div>
      <canvas id="kchart" width="560" height="190"></canvas>
      <div class="kbal">
        <div class="krow"><span>Kayıp</span><div class="kbar"><i class="loss" style="width:100%"></i></div><b>${fmt(info.lossMW, 1)} MW</b></div>
        <div class="krow"><span>Karşılanan</span><div class="kbar"><i class="auto" id="kba"></i><i class="res" id="kbr"></i><i class="shed" id="kbs"></i></div><b id="kbt">0 MW</b></div>
        <div class="klegend"><span><i class="auto"></i>Otomatik regülatör</span><span><i class="res"></i>Oyuncu rezervi + gönüllü yük</span><span><i class="shed"></i>Yük atma</span></div>
      </div>
      <div class="kfeed"><h4>Tepki verenler <b id="kcnt">0</b><small id="kneed"></small></h4><ol id="klist"></ol></div>
      <div class="ktime"><i id="ktime"></i></div>
    </div>
    <div class="kend" id="kend"></div>`;
  host.appendChild(el);
  const cv = el.querySelector('#kchart'), g = cv.getContext('2d');
  const W = cv.width, H = cv.height, padL = 46, padR = 10, padT = 10, padB = 22;
  const X = t => padL + (W - padL - padR) * t / C.simDur;
  const Y = f => padT + (H - padT - padB) * (F_MAX - 0.1 - f) / (F_MAX - 0.1 - F_MIN);
  function drawChart(hist) {
    g.clearRect(0, 0, W, H);
    g.font = '12px Inter, sans-serif'; g.textBaseline = 'middle';
    // eşikler
    const line = (f, col, label, dash) => { g.strokeStyle = col; g.setLineDash(dash ? [6, 5] : []); g.lineWidth = 1.2; g.beginPath(); g.moveTo(padL, Y(f)); g.lineTo(W - padR, Y(f)); g.stroke(); g.setLineDash([]); g.fillStyle = col; g.fillText(label, 2, Y(f)); };
    line(50, '#64748b', fmt(50, 1), false);
    C.ufls.forEach((u, i) => line(u.f, i ? '#ff5a5a' : '#ff8a3d', fmt(u.f, 1), true));
    g.fillStyle = '#94a3b8'; g.fillText(T('yük atma kademeleri'), X(C.simDur) - 120, Y(C.ufls[C.ufls.length - 1].f) + 12);
    for (let s = 0; s <= C.simDur; s++) { g.fillStyle = '#64748b'; g.fillText(`${s}s`, X(s) - 6, H - 8); }
    if (!hist.length) return;
    g.lineWidth = 3.5; g.lineJoin = 'round';
    for (let i = 1; i < hist.length; i++) {
      g.strokeStyle = fColor(hist[i][1]);
      g.beginPath(); g.moveTo(X(hist[i - 1][0]), Y(hist[i - 1][1])); g.lineTo(X(hist[i][0]), Y(hist[i][1])); g.stroke();
    }
    const [t, f] = hist[hist.length - 1];
    g.fillStyle = fColor(f); g.beginPath(); g.arc(X(t), Y(f), 6, 0, 7); g.fill();
  }
  drawChart([]);
  const shown = new Set(), rowsBy = new Map();
  return {
    el,
    update(sim, k) {
      const f = sim.f;
      const ang = -90 + 180 * (Math.max(F_MIN, Math.min(F_MAX, f)) - F_MIN) / (F_MAX - F_MIN);
      el.querySelector('#kneedle').setAttribute('transform', `rotate(${ang.toFixed(2)} 150 150)`);
      const fv = el.querySelector('#kfv'); fv.textContent = fmt(f); fv.style.color = fColor(f);
      el.classList.toggle('danger', f < 49.2);
      const h = sim.hist, n = h.length;
      const rocof = n > 3 ? (h[n - 1][1] - h[n - 4][1]) / (h[n - 1][0] - h[n - 4][0] || 1) : sim.rocof0;
      el.querySelector('#krocof').textContent = fmt(rocof);
      el.querySelector('#kt').textContent = fmt(sim.t, 1);
      el.querySelector('#knadir').textContent = fmt(sim.nadir);
      const tot = sim.loss, w = v => `${Math.max(0, Math.min(100, 100 * v / tot)).toFixed(1)}%`;
      el.querySelector('#kba').style.width = w(sim.auto);
      el.querySelector('#kbr').style.width = w(Math.min(sim.res, tot - sim.auto));
      el.querySelector('#kbs').style.width = w(Math.min(sim.shed, Math.max(0, tot - sim.auto - sim.res)));
      el.querySelector('#kbt').textContent = `${fmt((sim.auto + sim.res + sim.shed) * sim.S, 1)} MW`;
      el.querySelector('#ktime').style.width = `${Math.min(100, 100 * sim.t / C.simDur)}%`;
      drawChart(h);
      // tepki akışı
      const L = el.querySelector('#klist');
      k.feed.forEach(e => {
        if (shown.has(e.key)) return; shown.add(e.key);
        const pid = e.key.split(':')[0] + (e.dr ? ':dr' : '');
        let li = rowsBy.get(pid);
        if (!li) { li = document.createElement('li'); rowsBy.set(pid, li); li.dataset.sec = e.sec; }
        else { li.remove(); li.style.animation = 'none'; void li.offsetWidth; li.style.animation = ''; }
        const mw = e.dr ? e.mw : (k.res[pid] ?? e.mw);
        if (e.dr) li.className = 'dr';
        li.innerHTML = `<span class="kav">${esc(e.avatar || '⚡')}</span><b>${esc(e.name)}${e.dr ? ' <i>gönüllü yük attı</i>' : ''}</b><em>${e.dr ? '−' : '+'}${fmt(mw, 1)} MW</em><small>${fmt(+li.dataset.sec, 1)} sn</small>`;
        L.prepend(li);
        while (L.children.length > 7) L.lastChild.remove();
      });
      el.querySelector('#kcnt').textContent = rowsBy.size;
      el.querySelector('#kneed').textContent = k.need > 0.05 ? `açık: ${fmt(k.need, 1)} MW` : sim.shed > 0 && sim.res < 0.01 ? 'açık yük atılarak kapandı' : 'ihtiyaç doldu ✓';
    },
    finish(sum) {
      const end = el.querySelector('#kend');
      const okk = sum.stages === 0;
      end.innerHTML = `<div class="kcard ${okk ? 'ok' : 'bad'}">
        <h2>${okk ? '✅ Frekans kurtarıldı!' : sum.stages >= C.ufls.length ? '🌑 Büyük karartma!' : '⚠ Kısmi karartma'}</h2>
        <p>En düşük frekans <b>${fmt(sum.nadir)} Hz</b>${okk ? ', yük atmaya gerek kalmadı.' : `: ${sum.stages} kademe yük atıldı, <b>${sum.shedCount} fabrika</b> karanlıkta kaldı.`} Üreticiler <b>${fmt(sum.resMW, 1)} MW</b> rezerv verdi${sum.drMW ? `, fabrikalar <b>${fmt(sum.drMW, 1)} MW</b> yükü gönüllü attı` : ''}.</p>
        ${sum.top.length ? `<h4>En hızlı mühendisler</h4><ol class="ktop">${sum.top.map(t => `<li><span>${esc(t.avatar || '')}</span><b>${esc(t.name)}</b><small>${fmt(t.sec, 1)} sn · ${t.dr ? '−' : ''}${fmt(t.mw, 1)} MW${t.dr ? ' gönüllü' : ''}</small>${sum.money ? `<em>+${fmt(t.pay, 1)} M TL</em>` : ''}</li>`).join('')}</ol>` : '<p class="muted">Kimse rezerv vermedi.</p>'}
        <p class="muted small">${sum.money ? 'Rezerv ödemeleri ve yük atma kayıpları kasalara işlendi.' : 'Antrenman turu: para işlenmedi.'}</p>
        <button class="primary" id="kgo">Devam ▶ <small id="kauto"></small></button></div>`;
      return new Promise(res => {
        let left = 7;
        const tick = setInterval(() => { left--; const a = end.querySelector('#kauto'); if (a) a.textContent = `(${left})`; if (left <= 0) done(); }, 1000);
        const done = () => { clearInterval(tick); el.remove(); res(); };
        end.querySelector('#kgo').onclick = done;
      });
    },
  };
}

// sesler (WebAudio): alarm ve yük atma röle sesi
let AC = null;
const ac = () => { try { AC ||= new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; } catch { return null; } };
export function alarm(times = 3) {
  const a = ac(); if (!a) return;
  for (let i = 0; i < times * 2; i++) {
    const o = a.createOscillator(), v = a.createGain(), t = a.currentTime + i * 0.32;
    o.type = 'square'; o.frequency.value = i % 2 ? 660 : 880;
    v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(0.12, t + 0.02); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(v).connect(a.destination); o.start(t); o.stop(t + 0.3);
  }
}
export function clunk() {
  const a = ac(); if (!a) return;
  const n = a.sampleRate * 0.35, b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), v = a.createGain();
  s.buffer = b; f.type = 'lowpass'; f.frequency.value = 500; v.gain.value = 0.6;
  s.connect(f).connect(v).connect(a.destination); s.start();
}
export function chime() {
  const a = ac(); if (!a) return;
  [523, 659, 784].forEach((hz, i) => {
    const o = a.createOscillator(), v = a.createGain(), t = a.currentTime + i * 0.12;
    o.type = 'triangle'; o.frequency.value = hz;
    v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(0.15, t + 0.02); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(v).connect(a.destination); o.start(t); o.stop(t + 0.55);
  });
}
export { F0 };
