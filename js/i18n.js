// Dil seçimi (TR/EN). Arayüz Türkçe yazılır; İngilizce seçilince ekrana gelen her yazı sözlükten çevrilir.
import { EN } from './en.js';

const KEY = 'voltcity-lang';
export const LANG = (() => { try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'tr'; } catch { return 'tr'; } })();
export const LOC = LANG === 'en' ? 'en-US' : 'tr-TR';
export function setLang(l) { try { localStorage.setItem(KEY, l); sessionStorage.setItem('voltcity-keep', '1'); } catch {} location.reload(); }
export function langToggleHtml(id = 'langBtn') { return `<button class="langbtn" id="${id}" title="Dil / Language">${LANG === 'en' ? '🇹🇷 TR' : '🇬🇧 EN'}</button>`; }
export function bindLangToggle(id = 'langBtn') { const b = document.getElementById(id); if (b) b.onclick = e => { e.preventDefault(); setLang(LANG === 'en' ? 'tr' : 'en'); }; }

const whole = new Map(Object.entries(EN));
const subs = Object.entries(EN).filter(([k]) => k.length >= 8).sort((a, b) => b[0].length - a[0].length);
const TRCH = /\p{L}{2}/u;
const WORDS = [['Rüzgâr', 'Wind'], ['Doğalgaz', 'Natural gas'], ['Hidroelektrik', 'Hydropower'], ['Otomotiv', 'Automotive'], ['Kimya', 'Chemicals'], ['Tekstil', 'Textiles'], ['hazır', 'ready'], ['başladı', 'started'], ['Üretici', 'Producer'], ['Fabrika', 'Factory'], ['kimse yok', 'nobody'], ['sabit', 'fixed'], ['ada', 'islands'], ['Kıyı', 'Coast'], ['üretici', 'producer'], ['fabrika', 'factory'], ['Marjinal maliyet', 'Marginal cost'], ['santrali', 'plant'], ['fabrika', 'factories'], ['sn', 's']].map(([k, v]) => [new RegExp('(?<![\\p{L}])' + k + '(?![\\p{L}])', 'gu'), v]);
const PATS = [
  [/\bB(\d+) /g, 'B$1 '],
  [/(\d+)\. Tura geç/g, 'Go to round $1'],
  [/(\d+)\. TUR SONU/g, 'END OF ROUND $1'],
  [/(\d+)\. Tur sonu/g, 'End of round $1'],
  [/(\d+)\. Tur\b/g, 'Round $1'],
  [/(\d+)\. tur(da|un|a)?\b/g, 'round $1'],
  [/(\d+)\. oldun!/g, 'you placed #$1!'],
  [/%(\d+)/g, '$1%'],
  [/EN İYİ ÜRETİCİ SENSİN!/, 'YOU ARE THE BEST PRODUCER!'],
  [/EN İYİ FABRİKA SENSİN!/, 'YOU ARE THE BEST FACTORY!'],
  [/(Üretici|Fabrika) liginde (\d+)\. oldun!/, (m, a, n) => `#${n} in the ${a === 'Üretici' ? 'producer' : 'factory'} league!`],
  [/(\d+) tesis iflas etti!/, '$1 facilities went bankrupt!'],
  [/(\d+) kez basabilirsin\./, 'You can tap $1 times.'],
  [/^Akış (.+?) direction\./, 'Flow: $1.'],
  [/(\S+) TL'den (\S+) TL'ye çıkıyor\./g, '$1 TL to $2 TL.'],
  [/(\d+) sn\b/g, '$1 s'],
  [/(\d+) gün\b/g, '$1 days'],
];

// Bir yazıyı çevirir (yalnızca İngilizce seçiliyse)
export function T(s) {
  if (LANG !== 'en' || s == null) return s;
  s = String(s);
  if (!TRCH.test(s) && !/%\d/.test(s)) return s;
  const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/);
  const core = m[2];
  if (whole.has(core)) return m[1] + whole.get(core) + m[3];
  let out = core;
  for (const [k, v] of subs) if (out.includes(k)) out = out.split(k).join(v);
  for (const [re, rep] of PATS) out = out.replace(re, rep);
  for (const [re, rep] of WORDS) out = out.replace(re, rep);
  return m[1] + out + m[3];
}

// Sayfadaki yazıları canlı olarak çevirir
export function startDomI18n(root = document.body) {
  if (LANG !== 'en') return;
  document.documentElement.lang = 'en';
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  const doText = n => { const v = n.nodeValue; if (!v || !v.trim()) return; const t = T(v); if (t !== v) n.nodeValue = t; };
  const doEl = el => { for (const a of ATTRS) { const v = el.getAttribute?.(a); if (v) { const t = T(v); if (t !== v) el.setAttribute(a, t); } } };
  const walk = node => {
    if (node.nodeType === 3) return doText(node);
    if (node.nodeType !== 1 || node.tagName === 'SCRIPT' || node.tagName === 'STYLE') return;
    doEl(node);
    const it = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n; while ((n = it.nextNode())) { if (n.nodeType === 3) doText(n); else doEl(n); }
  };
  walk(root);
  document.title = T(document.title);
  new MutationObserver(ms => {
    for (const m of ms) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doEl(m.target);
      else m.addedNodes.forEach(walk);
    }
  }).observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  // confirm() pencereleri de çevrilsin
  const c0 = window.confirm.bind(window); window.confirm = msg => c0(T(msg));
}
