import { startDomI18n, langToggleHtml, bindLangToggle } from './i18n.js';
import { startHost } from './host.js';
import { startPlayer } from './player.js';
const q = new URLSearchParams(location.search);
const room = (q.get('r') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
if (location.hash === '#oyuncu') startPlayer('SOLO', 0, null, { local: true });
else if (room) startPlayer(room, q.has('b') ? Number(q.get('b')) : null, q.get('test'));
else if (q.has('host') || location.hash === '#host') startHost({ solo: false });
else if (q.has('solo') || location.hash === '#solo') startHost({ solo: true });
else landing();

function landing() {
  document.body.className = 'landing';
  document.body.innerHTML = `
  <div class="land">
    <div class="hero">
      ${langToggleHtml('langLand')}<h1>VoltCity</h1>
      <p class="sub">EE303 · Ekonomik Dağıtım, AC Güç Akışı ve Darboğaz Oyunu</p>
      <p>Sınıfın tamamı bir şehrin elektrik piyasasını kurar: üreticiler santral, fabrikalar tesis kurar. Herkes yerini seçer; sonra gerçek bir Newton-Raphson güç akışı kimin ayakta kalacağını belirler.</p>
    </div>
    <div class="choices">
      <form class="card" id="jf"><h2>📱 Oyuncu</h2><p>Projeksiyondaki oda kodunu yaz.</p><input id="code" maxlength="4" placeholder="ABCD" autocapitalize="characters" autocomplete="off" required><button class="primary">Katıl</button></form>
      <div class="card"><h2>🖥️ Sunucu ekranı</h2><p>Projeksiyonda açılacak ana ekran. QR kodu gösterir, turları yönetir.</p><a class="btn primary" href="#host">Sınıf oyunu başlat</a><a class="btn" href="#solo">Solo prova (botlarla, internetsiz)</a></div>
    </div>
  </div>`;
  bindLangToggle('langLand');
  document.getElementById('jf').onsubmit = e => { e.preventDefault(); const c = document.getElementById('code').value.toUpperCase().replace(/[^A-Z]/g, ''); if (c.length === 4) location.href = '?r=' + c; };
}

window.addEventListener('hashchange', () => location.reload());
startDomI18n();
