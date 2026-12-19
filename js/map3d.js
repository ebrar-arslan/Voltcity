// VoltCity 3B haritası: arazi, trafo merkezleri, hatlar, tesisler, güç akışı parçacıkları
import { LOC, T } from './i18n.js';
import * as THREE from '../vendor/three.module.min.js';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { BUSES, BUS_IDX, LINES, REGIONS, TECHS, SECTORS, ROLE_COLOR } from './data.js';

const LAND = BUSES.filter(b => b.region !== 'acik');
const coastX = z => -32 + 2.5 * Math.sin(z * 0.09) + 1.5 * Math.cos(z * 0.23);
function nearestBus(x, z, list = BUSES) {
  let best = null, bd = Infinity;
  for (const b of list) { const d = (b.x - x) ** 2 + (b.z - z) ** 2; if (d < bd) { bd = d; best = b; } }
  return best;
}
// ikinci en yakın bara ile mesafe farkı (bölge sınırı çizgisi için)
function borderness(x, z) {
  let d1 = Infinity, d2 = Infinity, r1 = null;
  for (const b of LAND) { const d = Math.hypot(b.x - x, b.z - z); if (d < d1) { d2 = d1; d1 = d; r1 = b; } else if (d < d2) d2 = d; }
  return { gap: d2 - d1, b: r1 };
}
const PEAKS = BUSES.filter(b => b.region === 'dag');
const ISLANDS = BUSES.filter(b => b.region === 'acik' && b.id !== 16);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hcache = new Map();
export function heightAt(x, z) {
  const key = Math.round(x * 4) + ',' + Math.round(z * 4);
  const c = hcache.get(key); if (c !== undefined) return c;
  const v = heightRaw(x, z); if (hcache.size < 200000) hcache.set(key, v); return v;
}
function baseHeight(x, z) {
  const cx = coastX(z);
  if (x < cx) {
    // deniz tabanı + adalar
    let h = -3 - 2 * sstep(cx, cx - 20, x);
    for (const I of ISLANDS) { const d = Math.hypot(I.x - x, I.z - z); h = Math.max(h, 1.4 - (d / 7.5) ** 2 * 4.4); }
    return h;
  }
  let h = 0.35 * Math.sin(x * 0.21) * Math.cos(z * 0.17) + 0.3;
  h *= sstep(cx, cx + 6, x);
  // dağ silsilesi ve zirveler
  const ridge = sstep(36, 52, x) * (4 + 1.5 * Math.sin(z * 0.2));
  h += ridge;
  for (const P of PEAKS) { const d = Math.hypot(P.x - x, P.z - z); h += 12 * Math.exp(-(d * d) / (2 * 9.5 * 9.5)); }
  const nb = nearestBus(x, z, LAND);
  if (nb.region === 'ova') h = h * 0.25 + 0.2;
  // trafo çevresini düzle (zirvelerde tepe düzlüğü)
  for (const B of LAND) {
    const d = Math.hypot(B.x - x, B.z - z);
    if (d < 5) { const top = B.region === 'dag' ? peakTop(B) : 0.4; const w = sstep(5, 2.5, d); h = h * (1 - w) + top * w; }
  }
  return h;
}
function peakTop(B) {
  let h = sstep(36, 52, B.x) * (4 + 1.5 * Math.sin(B.z * 0.2));
  for (const P of PEAKS) { const d = Math.hypot(P.x - B.x, P.z - B.z); h += 12 * Math.exp(-(d * d) / (2 * 9.5 * 9.5)); }
  return h;
}
// nehir: dağlardan denize; göl şehir ile dağlar arasında
const RIVER_PTS = [[37, 33], [31, 34], [26, 35], [20, 38], [8, 36], [-4, 40], [-16, 44], [-28, 47], [-40, 50]];
export const LAKE = { x: 27, z: 33, r: 5.5 };
export const RIVER = (() => {
  const out = [];
  for (let i = 0; i < RIVER_PTS.length - 1; i++) {
    const [ax, az] = RIVER_PTS[i], [bx, bz] = RIVER_PTS[i + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az));
    for (let k = 0; k < n; k++) { const t = k / n; out.push([ax + (bx - ax) * t, az + (bz - az) * t]); }
  }
  out.push(RIVER_PTS[RIVER_PTS.length - 1]);
  let prev = Infinity;
  return out.map(([x, z]) => { let y = Math.max(-0.2, baseHeight(x, z) - 0.35); y = Math.min(y, prev); prev = y; return { x, z, y }; });
})();
function heightRaw(x, z) {
  let h = baseHeight(x, z);
  if (x < coastX(z) - 1) return h;
  let bd = Infinity, by = 0;
  for (let i = 0; i < RIVER.length; i += 1) { const r = RIVER[i]; const d = (r.x - x) ** 2 + (r.z - z) ** 2; if (d < bd) { bd = d; by = r.y; } }
  bd = Math.sqrt(bd);
  if (bd < 3.4) h = Math.min(h, h * (1 - sstep(3.4, 1.4, bd)) + (by - 0.5) * sstep(3.4, 1.4, bd));
  const ld = Math.hypot(LAKE.x - x, LAKE.z - z);
  if (ld < LAKE.r + 2) h = Math.min(h, h * (1 - sstep(LAKE.r + 2, LAKE.r - 1, ld)) - 0.6 * sstep(LAKE.r + 2, LAKE.r - 1, ld));
  return h;
}
export function groundY(x, z) { return Math.max(0, heightAt(x, z)); }

function textSprite(text0, { size = 34, color = '#fff', bg = 'rgba(15,20,30,.78)', scale = 1, border = null } = {}) {
  const text = T(text0);
  const c = document.createElement('canvas'); const ctx = c.getContext('2d');
  ctx.font = `600 ${size}px "Inter", system-ui, sans-serif`;
  const lines = String(text).split('\n');
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 24, h = lines.length * size * 1.2 + 14;
  c.width = Math.ceil(w); c.height = Math.ceil(h);
  ctx.font = `600 ${size}px "Inter", system-ui, sans-serif`;
  if (bg) { ctx.fillStyle = bg; roundRect(ctx, 0, 0, c.width, c.height, 12); ctx.fill(); }
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = 5; roundRect(ctx, 2.5, 2.5, c.width - 5, c.height - 5, 11); ctx.stroke(); }
  ctx.fillStyle = color; ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, 12, 8 + i * size * 1.2));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  const k = 0.042 * scale; sp.scale.set(c.width * k, c.height * k, 1);
  sp.renderOrder = 10;
  return sp;
}
// Harita iğnesi: üstte ad etiketi, altında karakterli yuvarlak baş ve sivri uç (alt uç = konum)
function pinSprite(name0, avatar, color, badge = '') {
  const name = T(name0);
  const S = 2; // çözünürlük
  const c = document.createElement('canvas'); const ctx = c.getContext('2d');
  const font = `700 ${30 * S}px "Inter", system-ui, sans-serif`;
  ctx.font = font; const tw = ctx.measureText(name).width;
  const W = Math.max(tw + 40 * S, 120 * S), tagH = 46 * S, R = 44 * S, stem = 34 * S;
  c.width = Math.ceil(W); c.height = Math.ceil(tagH + 10 * S + 2 * R + stem + 6 * S);
  const cx = c.width / 2;
  // ad etiketi
  ctx.font = font; ctx.fillStyle = '#ffffff'; roundRect(ctx, (c.width - tw - 32 * S) / 2, 0, tw + 32 * S, tagH, 14 * S); ctx.fill();
  ctx.lineWidth = 4 * S; ctx.strokeStyle = color; ctx.stroke();
  ctx.fillStyle = '#0b1220'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(name, cx, tagH / 2 + S);
  // iğne
  const hy = tagH + 10 * S + R;
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(cx, hy, R, Math.PI * 0.8, Math.PI * 0.2); ctx.lineTo(cx, hy + R + stem); ctx.closePath(); ctx.fill();
  ctx.lineWidth = 5 * S; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(cx, hy, R * 0.74, 0, Math.PI * 2); ctx.fill();
  ctx.font = `${R * 1.0}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; ctx.fillText(avatar || '⚡', cx, hy + 3 * S);
  if (badge) { ctx.font = `${22 * S}px "Segoe UI Emoji","Noto Color Emoji",sans-serif`; ctx.fillStyle = '#0b1220'; ctx.beginPath(); ctx.arc(cx + R * 0.85, hy - R * 0.7, 17 * S, 0, Math.PI * 2); ctx.fill(); ctx.fillText(badge, cx + R * 0.85, hy - R * 0.68); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  const k = 0.03; sp.scale.set(c.width * k, c.height * k, 1); sp.center.set(0.5, 0);
  sp.renderOrder = 11;
  return sp;
}
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function xSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const ctx = c.getContext('2d');
  ctx.strokeStyle = '#ff2d2d'; ctx.lineWidth = 22; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(22, 22); ctx.lineTo(106, 106); ctx.moveTo(106, 22); ctx.lineTo(22, 106); ctx.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(4.5, 4.5, 1); sp.renderOrder = 11; return sp;
}
const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

export function loadingColor(x) {
  // 0 camgöbeği -> 0.7 sarı -> 1 kırmızı (yeşil zeminde net görünsün)
  const c0 = new THREE.Color('#22d3ee'), c1 = new THREE.Color('#facc15'), c2 = new THREE.Color('#ef1f1f');
  return x < 0.7 ? c0.lerp(c1, x / 0.7) : c1.lerp(c2, Math.min(1, (x - 0.7) / 0.3));
}

export function createMap(container, { onPick } = {}) {
  let clouds = [];
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fd0f0');
  scene.fog = new THREE.Fog('#cfe6f5', 130, 300);
  // gökyüzü kubbesi (gradyan) ve güneş
  {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#3f8fd8') }, mid: { value: new THREE.Color('#9fd0f0') }, bot: { value: new THREE.Color('#e3f1fb') } },
      vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vp; void main(){ float h = vp.y; vec3 c = h > 0.15 ? mix(mid, top, smoothstep(0.15, 0.7, h)) : mix(bot, mid, smoothstep(-0.05, 0.15, h)); gl_FragColor = vec4(c,1.0); }',
    }));
    scene.add(sky);
    // güneş: parlak çekirdek + geniş hale, ufukta haritanın arkasında
    const sc = document.createElement('canvas'); sc.width = sc.height = 256; const sx = sc.getContext('2d');
    const halo = sx.createRadialGradient(128, 128, 0, 128, 128, 128);
    halo.addColorStop(0, 'rgba(255,255,240,1)'); halo.addColorStop(0.12, 'rgba(255,248,200,1)'); halo.addColorStop(0.2, 'rgba(255,214,102,.85)');
    halo.addColorStop(0.45, 'rgba(255,190,80,.25)'); halo.addColorStop(1, 'rgba(255,180,80,0)');
    sx.fillStyle = halo; sx.fillRect(0, 0, 256, 256);
    const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
    const sunSp = new THREE.Sprite(new THREE.SpriteMaterial({ map: st, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    sunSp.position.set(-120, 48, -320); sunSp.scale.set(110, 110, 1); sunSp.renderOrder = -1; scene.add(sunSp);
    clouds = [];
  }
  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 600); window.__ee303cam = () => ({ camera, controls });
  camera.position.set(-10, 88, 116);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(-4, 0, 6); controls.enableDamping = true; controls.maxPolarAngle = 1.35; controls.minDistance = 20; controls.maxDistance = 190;
  controls.autoRotateSpeed = 0.4;
  // harita gibi gezinme: sol tık/tek parmak kaydırır, sağ tık/iki parmak döndürür
  controls.screenSpacePanning = false; controls.panSpeed = 1.2; controls.zoomToCursor = true;
  controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  controls.maxDistance = 230;
  const keys = new Set();
  window.addEventListener('keydown', e => { if (e.target.closest?.('input,textarea')) return; const k = e.key.toLowerCase(); if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'q', 'e'].includes(k)) { keys.add(k); e.preventDefault(); } });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());
  const moveBy = v => { controls.target.add(v); camera.position.add(v); };
  let fly = null; // {target, offset}
  const VIEWS = {
    tum: { t: [-6, 0, 2], d: [0, 104, 112] },
    deniz: { t: [-50, 0, 2], d: [22, 52, 58] },
    kiyi: { t: [-22, 0, 0], d: [0, 46, 52] },
    sanayi: { t: [10, 0, -26], d: [0, 46, 52] },
    sehir: { t: [8, 0, 18], d: [0, 44, 50] },
    ova: { t: [10, 0, 46], d: [0, 40, 46] },
    dag: { t: [48, 2, 16], d: [-30, 50, 56] },
    manzara: { t: [-40, 8, -40], d: [20, 14, 130] },
  };
  function view(name) { const v = VIEWS[name]; if (!v) return; const t = new THREE.Vector3(...v.t); fly = { t, c: t.clone().add(new THREE.Vector3(...v.d)) }; }
  scene.add(new THREE.HemisphereLight('#d8ecff', '#5a7a3a', 1.7));
  const sun = new THREE.DirectionalLight('#ffe7b8', 2.6); sun.position.set(-60, 70, 50); scene.add(sun);

  const partGeo = new THREE.SphereGeometry(0.42, 6, 4);
  const dm = new THREE.Object3D();
  /* arazi */
  const G = new THREE.PlaneGeometry(250, 200, 190, 150); G.rotateX(-Math.PI / 2); G.translate(-10, 0, 4);
  const pos = G.attributes.position, cols = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color(), rock = new THREE.Color('#9b968e'), snow = new THREE.Color('#f7f9fb'), sand = new THREE.Color('#ecd9a0'), dark = new THREE.Color('#2d3b1f');
  const grassA = new THREE.Color('#6fb94a'), grassB = new THREE.Color('#9ccc4f');
  const tint = { kiyi: '#c9d77a', sanayi: '#a89a7a', ova: '#e2c44c', sehir: '#a9c28a', dag: '#5e9e48' };
  const regCol = Object.fromEntries(Object.entries(tint).map(([k, c]) => [k, new THREE.Color(c)]));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z);
    pos.setY(i, h);
    if (x < coastX(z) - 0.5 && h < 0.3) { tmp.set('#2b7fb5').lerp(sand, Math.max(0, Math.min(1, (h + 1.6) / 1.9))); }
    else {
      const { gap, b } = borderness(x, z);
      const n = 0.5 + 0.5 * Math.sin(x * 0.37 + Math.cos(z * 0.29) * 2) * Math.cos(z * 0.31);
      tmp.copy(grassA).lerp(grassB, n).lerp(regCol[b.region], 0.55);
      if (x < coastX(z) + 2.5) tmp.lerp(sand, 0.75);
      if (h > 5) { tmp.lerp(rock, 0.75 * sstep(4, 9, h)); tmp.lerp(snow, sstep(14.5, 16.5, h)); }
      if (h < -0.2) tmp.lerp(new THREE.Color('#7a8a5a'), 0.6);
      if (gap < 1.0) tmp.lerp(dark, 0.45 * (1 - gap / 1.0));
    }
    cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
  }
  G.setAttribute('color', new THREE.BufferAttribute(cols, 3)); G.computeVertexNormals();
  const ground = new THREE.Mesh(G, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  scene.add(ground);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshPhongMaterial({ color: '#3aa3d9', transparent: true, opacity: 0.8, shininess: 120, specular: '#ffffff' }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(-200, -0.02, 4); scene.add(sea);
  // bölge etiketleri
  const regionLabelPos = { acik: [-62, -12], kiyi: [-22, 34], sanayi: [8, -50], ova: [10, 58], sehir: [16, 32], dag: [50, 52] };
  for (const [k, [x, z]] of Object.entries(regionLabelPos)) {
    const s = textSprite(REGIONS[k].name.toUpperCase(), { size: 40, color: REGIONS[k].color, bg: 'rgba(5,9,18,.55)', scale: 0.9 });
    s.position.set(x, groundY(x, z) + 3, z); scene.add(s);
  }
  const waterMat = new THREE.MeshPhongMaterial({ color: '#47b6e6', transparent: true, opacity: 0.88, shininess: 120, specular: '#ffffff', side: THREE.DoubleSide });
  {
    const W = 1.6, P = [], idx = [];
    RIVER.forEach((r, i) => {
      const a = RIVER[Math.max(0, i - 1)], b = RIVER[Math.min(RIVER.length - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const w = W * (0.8 + i / RIVER.length);
      P.push(r.x - dz * w, r.y + 0.05, r.z + dx * w, r.x + dz * w, r.y + 0.05, r.z - dx * w);
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    });
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); rg.setIndex(idx); rg.computeVertexNormals();
    scene.add(new THREE.Mesh(rg, waterMat));
    const lake = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 0.6, 32), waterMat); lake.rotation.x = -Math.PI / 2;
    lake.position.set(LAKE.x, Math.min(heightAt(LAKE.x + LAKE.r + 2, LAKE.z), 0.25) - 0.15, LAKE.z); scene.add(lake);
  }
  // şelale: nehrin kaynağında, Yayla Tepesi yamacından dökülür
  let fallTex = null;
  {
    const src = RIVER[0], topX = 40.5, topZ = 37.5, topY = heightAt(topX, topZ) + 0.4;
    const c = document.createElement('canvas'); c.width = 32; c.height = 128; const x = c.getContext('2d');
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.6})`; x.fillRect(Math.random() * 32, Math.random() * 128, 2 + Math.random() * 3, 10 + Math.random() * 30); }
    fallTex = new THREE.CanvasTexture(c); fallTex.wrapS = fallTex.wrapT = THREE.RepeatWrapping; fallTex.repeat.set(2, 1);
    const fm = new THREE.MeshBasicMaterial({ map: fallTex, color: '#dff4ff', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
    const h = topY - src.y, len = Math.hypot(topX - src.x, topZ - src.z);
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(2.6, Math.hypot(h, len)), fm);
    fall.position.set((topX + src.x) / 2, (topY + src.y) / 2, (topZ + src.z) / 2);
    fall.lookAt(new THREE.Vector3(fall.position.x + (topZ - src.z), fall.position.y, fall.position.z - (topX - src.x)));
    fall.rotateX(-Math.atan2(len, h) * 0.15);
    scene.add(fall);
    const mist = new THREE.Mesh(new THREE.SphereGeometry(1.8, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false }));
    mist.position.set(src.x, src.y + 0.6, src.z); mist.scale.y = 0.5; scene.add(mist);
  }
  // ağaçlar ve kayalar (InstancedMesh: tek çizim çağrısı)
  {
    const nearLine = (x, z) => LINES.some(([f, t]) => { const A = BUSES[BUS_IDX[f]], B = BUSES[BUS_IDX[t]]; const vx = B.x - A.x, vz = B.z - A.z, L2 = vx * vx + vz * vz; let u = ((x - A.x) * vx + (z - A.z) * vz) / L2; u = Math.max(0, Math.min(1, u)); return Math.hypot(A.x + u * vx - x, A.z + u * vz - z) < 2.2; });
    const nearRiver = (x, z) => RIVER.some(r => Math.hypot(r.x - x, r.z - z) < 2.6) || Math.hypot(LAKE.x - x, LAKE.z - z) < LAKE.r + 1.5;
    const spots = [];
    const tr = (() => { let s = 99; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    for (let i = 0; i < 4000 && spots.length < 420; i++) {
      const x = -30 + tr() * 92, z = -54 + tr() * 116;
      if (x < coastX(z) + 3) continue;
      const h = heightAt(x, z); if (h > 11 || h < 0.1) continue;
      const reg = nearestBus(x, z, LAND).region;
      if (reg === 'sehir' && tr() < 0.75) continue;
      if (reg === 'sanayi' && tr() < 0.6) continue;
      if (reg === 'ova' && tr() < 0.7) continue;
      if (BUSES.some(B => Math.hypot(B.x - x, B.z - z) < 11) || nearLine(x, z) || nearRiver(x, z)) continue;
      spots.push([x, h, z, 0.7 + tr() * 0.8]);
    }
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.2, 0), new THREE.MeshLambertMaterial({ flatShading: true }), spots.length);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.22, 1.2, 5), mat('#7a5230'), spots.length);
    const greens = ['#3f8f3a', '#4fa83f', '#2f7a36', '#6bbf45', '#88c34a'].map(c => new THREE.Color(c));
    spots.forEach(([x, y, z, k], i) => {
      dm.position.set(x, y + 0.6 * k, z); dm.scale.setScalar(k); dm.rotation.set(0, 0, 0); dm.updateMatrix(); trunk.setMatrixAt(i, dm.matrix);
      dm.position.set(x, y + 1.9 * k, z); dm.scale.set(k, k * 1.15, k); dm.rotation.y = i; dm.updateMatrix(); crown.setMatrixAt(i, dm.matrix);
      crown.setColorAt(i, greens[i % greens.length]);
    });
    scene.add(crown, trunk);
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: '#a8a29a', flatShading: true }), 90);
    let ri = 0;
    for (let i = 0; i < 1500 && ri < 90; i++) {
      const x = 30 + tr() * 34, z = -40 + tr() * 96, h = heightAt(x, z);
      if (h < 4 || BUSES.some(B => Math.hypot(B.x - x, B.z - z) < 7) || nearLine(x, z)) continue;
      dm.position.set(x, h, z); dm.scale.set(0.5 + tr() * 0.9, 0.4 + tr() * 0.7, 0.5 + tr() * 0.9); dm.rotation.set(tr(), tr() * 6, 0); dm.updateMatrix(); rocks.setMatrixAt(ri++, dm.matrix);
    }
    rocks.count = ri; scene.add(rocks); dm.rotation.set(0, 0, 0); dm.scale.set(1, 1, 1);
  }
  // şehir dokusu: binalar (tek InstancedMesh)
  const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const bld = [];
  for (let i = 0; i < 400 && bld.length < 140; i++) {
    const x = -22 + rnd() * 60, z = 0 + rnd() * 40;
    const b = nearestBus(x, z, LAND); if (b.region !== 'sehir') continue;
    if (BUSES.some(B => Math.hypot(B.x - x, B.z - z) < 9)) continue;
    bld.push([x, z, 0.8 + rnd() * 3.8]);
  }
  const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, 1, 1.3), mat('#f1e7d6'), bld.length);
  bld.forEach(([x, z, h], i) => { dm.position.set(x, heightAt(x, z) + h / 2, z); dm.scale.set(1, h, 1); dm.updateMatrix(); city.setMatrixAt(i, dm.matrix); });
  scene.add(city);
  // ova: tarla şeritleri
  const fields = new THREE.InstancedMesh(new THREE.BoxGeometry(6, 0.05, 1.6), mat('#c79a1c'), 40);
  let fi = 0;
  for (let i = 0; i < 120 && fi < 40; i++) { const x = -10 + rnd() * 40, z = 40 + rnd() * 20; if (nearestBus(x, z, LAND).region !== 'ova' || BUSES.some(B => Math.hypot(B.x - x, B.z - z) < 8)) continue; dm.position.set(x, heightAt(x, z) + 0.05, z); dm.scale.set(1, 1, 1); dm.rotation.y = 0.3; dm.updateMatrix(); fields.setMatrixAt(fi++, dm.matrix); }
  fields.count = fi; scene.add(fields); dm.rotation.set(0, 0, 0);

  /* trafo merkezleri */
  const pickables = [];
  const padMat = mat('#6b7280'), trMat = mat('#9ca3af'), insMat = mat('#e5e7eb'), legMat = mat('#475569'), deckMat = mat('#f59e0b');
  const padGeo = new THREE.BoxGeometry(4.2, 0.3, 4.2), trGeo = new THREE.BoxGeometry(1.1, 1.4, 1.5), insGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.9, 6);
  const busObj = BUSES.map(b => {
    const g = new THREE.Group(); const sea = b.region === 'acik';
    const y = sea ? 2.2 : heightAt(b.x, b.z);
    g.position.set(b.x, y, b.z);
    const root = g; const full = new THREE.Group(); root.add(full);
    { const g = full;
    if (sea) {
      // açık deniz trafo platformu: bacaklar + sarı güverte
      for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 6, 6), legMat); lg.position.set(dx, -3, dz); g.add(lg); }
      const deck = new THREE.Mesh(padGeo, deckMat); deck.position.y = 0.15; g.add(deck);
    } else { const pad = new THREE.Mesh(padGeo, padMat); pad.position.y = 0.15; g.add(pad); }
    for (let k = 0; k < 2; k++) {
      const t = new THREE.Mesh(trGeo, trMat); t.position.set(-0.8 + k * 1.6, 1, 0); g.add(t);
      const ins = new THREE.Mesh(insGeo, insMat); ins.position.set(-0.8 + k * 1.6, 2.1, 0); g.add(ins);
    }
    }
    const g2 = full;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.16, 6, 32), new THREE.MeshBasicMaterial({ color: REGIONS[b.region].color }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.35; g2.add(ring);
    // boş arsa: sadece nokta (yeşil üretici, turuncu fabrika arsası)
    const slotCol = ROLE_COLOR[['sanayi', 'sehir'].includes(b.region) ? 'fabrika' : 'uretici'];
    const ghost = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.25, 20), new THREE.MeshBasicMaterial({ color: slotCol }));
    disc.position.y = 0.2; ghost.add(disc);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(2, 0.12, 6, 28), new THREE.MeshBasicMaterial({ color: slotCol, transparent: true, opacity: 0.6 }));
    halo.rotation.x = Math.PI / 2; halo.position.y = 0.3; ghost.add(halo);
    if (sea) ghost.position.y = -2.1;
    root.add(ghost);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(5, 4, 5), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 1.5; g.add(hit);
    hit.userData = { kind: 'bus', id: b.id }; pickables.push(hit);
    const label = textSprite(`B${b.id} ${b.name}`, { size: 26, border: REGIONS[b.region].color, scale: 0.8 }); label.position.set(0, 4.2, 0); full.add(label);
    full.visible = false;
    scene.add(root);
    return { g: root, full, ghost, halo, y, label, ring, lmpLabel: null, on: false, grow: 1 };
  });
  const busTop = b => busObj[BUS_IDX[b.id]].y;

  /* hatlar */
  const towers = { 0: [], 1: [] }, towerOf = LINES.map(() => []);
  const lineObj = LINES.map(([f, t, , , , , kind], l) => {
    const A = BUSES[BUS_IDX[f]], B = BUSES[BUS_IDX[t]];
    const pts = [];
    const cable = kind === 2;
    const n = Math.max(2, Math.round(Math.hypot(B.x - A.x, B.z - A.z) / (cable ? 3 : 5)));
    for (let i = 0; i <= n; i++) {
      const s = i / n, x = A.x + (B.x - A.x) * s, z = A.z + (B.z - A.z) * s;
      let y;
      if (cable) y = (i === 0 ? busTop(A) : i === n ? busTop(B) : 0.25);
      else y = (i === 0 ? busTop(A) + 2.6 : i === n ? busTop(B) + 2.6 : groundY(x, z) + 3.2);
      pts.push(new THREE.Vector3(x, y, z));
      if (!cable && i > 0 && i < n) { towerOf[l].push([kind, towers[kind].length]); towers[kind].push([x, groundY(x, z), z]); }
    }
    const grp = new THREE.Group(); scene.add(grp);
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1);
    const segs = Math.min(120, n * 6);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, cable ? 0.14 : 0.07, 4), cable ? new THREE.MeshBasicMaterial({ color: '#22d3ee' }) : mat('#1f2937'));
    grp.add(wire);
    const flowMat = new THREE.MeshBasicMaterial({ color: '#22c55e', transparent: true, opacity: 0.0, depthWrite: false });
    const flow = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 0.5, 6), flowMat);
    grp.add(flow);
    const hit = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(60, n * 3), 1.4, 4), new THREE.MeshBasicMaterial({ visible: false }));
    hit.userData = { kind: 'line', id: l }; grp.add(hit); pickables.push(hit);
    const parts = new THREE.InstancedMesh(partGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }), 40);
    parts.count = 0; parts.frustumCulled = false; grp.add(parts);
    const capLabel = textSprite(`${Math.round(LINES[l][5])} MW`, { size: 24, color: '#cbd5e1', bg: 'rgba(15,20,30,.55)', scale: 0.8 });
    capLabel.visible = false;
    const mid = curve.getPoint(0.5); capLabel.position.set(mid.x, mid.y + 1.6, mid.z); grp.add(capLabel);
    // parçacıklar için önceden örneklenmiş yol
    const NS = 160, sp = curve.getSpacedPoints(NS), samples = new Float32Array((NS + 1) * 3);
    sp.forEach((v, i) => { samples[i * 3] = v.x; samples[i * 3 + 1] = v.y; samples[i * 3 + 2] = v.z; });
    grp.visible = false;
    return { curve, flow, flowMat, parts, ts: [], dir: 1, speed: 0, loading: 0, binding: false, capLabel, grp, len: curve.getLength(), samples, NS, segs, active: false, grow: 1 };
  });
  const towerIM = {};
  for (const k of [0, 1]) {
    const arr = towers[k];
    const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.45, 3.2, 4), mat(k ? '#a78bfa' : '#cbd5e1'), arr.length);
    arr.forEach(([x, y, z], i) => { dm.position.set(x, y + 1.6, z); dm.scale.setScalar(0); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix); });
    scene.add(im); towerIM[k] = im;
  }
  // sadece seçilmiş baralar ve aralarındaki hatlar görünür; boş arsalar küçük nokta
  function applyActive(activeBuses) {
    const dirty = new Set();
    lineObj.forEach((L, l) => {
      const on = activeBuses.has(LINES[l][0]) && activeBuses.has(LINES[l][1]) && !faultSet.has(l);
      if (on === L.active) return;
      L.active = on; L.grp.visible = on; if (on) L.grow = 0;
      towerOf[l].forEach(([k, i]) => {
        const [x, y, z] = towers[k][i];
        dm.position.set(x, y + 1.6, z); dm.scale.setScalar(on ? 1 : 0); dm.updateMatrix();
        towerIM[k].setMatrixAt(i, dm.matrix); dirty.add(k);
      });
    });
    dirty.forEach(k => { towerIM[k].instanceMatrix.needsUpdate = true; });
    busObj.forEach((B, n) => {
      const on = activeBuses.has(BUSES[n].id);
      if (on === B.on) return;
      B.on = on; B.full.visible = on; B.ghost.visible = !on;
      if (on) { B.grow = 0; B.full.scale.setScalar(0.01); }
    });
  }
  const dimCache = new Map();
  function dimMat(m) {
    let d = dimCache.get(m);
    if (!d) { d = m.clone(); d.transparent = true; d.opacity = 0.35; dimCache.set(m, d); }
    return d;
  }

  /* oyuncu tesisleri */
  const playerObj = new Map();
  function buildFacility(p) {
    const g = new THREE.Group();
    const c = p.cfg || {};
    const anim = {};
    if (p.role === 'uretici') {
      const t = c.tech;
      if (t === 'ruzgar') {
        // rüzgâr çiftliği: MW'a göre 1-4 türbin, dönen pervaneler
        const n = Math.max(1, Math.min(4, Math.round((c.mw || 20) / 18)));
        const sea = BUSES[BUS_IDX[c.bus]]?.region === 'acik';
        const spots = [[0, 0], [-2.6, 2.2], [2.6, 2.0], [0.2, -2.8]];
        anim.rotors = [];
        for (let k = 0; k < n; k++) {
          const [ox, oz] = spots[k], tg = new THREE.Group(); tg.position.set(ox, 0, oz); g.add(tg);
          const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.32, 7.5, 10), mat('#f8fafc')); tower.position.y = 3.75; tg.add(tower);
          const nac = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 1.1), mat('#e2e8f0')); nac.position.set(0, 7.5, 0); tg.add(nac);
          const hub = new THREE.Group(); hub.position.set(0, 7.5, 0.62); tg.add(hub);
          hub.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), mat('#ffffff')));
          for (let j = 0; j < 3; j++) {
            const arm = new THREE.Group(); arm.rotation.z = j * 2.094;
            const bl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.4, 0.07), mat('#ffffff')); bl.position.y = 1.8; bl.scale.x = 0.9; arm.add(bl);
            const tip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.45, 0.08), mat('#ef4444', { emissive: '#7f1d1d' })); tip.position.y = 3.3; arm.add(tip);
            hub.add(arm);
          }
          hub.rotation.z = k * 0.7;
          anim.rotors.push(hub);
          if (sea) { const tp = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 1.4, 10), mat('#facc15')); tp.position.y = 0.2; tg.add(tp); }
        }
        anim.rotor = anim.rotors[0];
      } else if (t === 'gunes') {
        // güneş tarlası: MW'a göre 2-5 sıra, ayaklı ve parlak paneller
        const rows = Math.max(2, Math.min(5, Math.round((c.mw || 20) / 14)));
        const cell = mat('#1d4ed8', { emissive: '#1e3a8a' }), frame = mat('#cbd5e1'), leg = mat('#64748b');
        for (let r = 0; r < rows; r++) for (let i = 0; i < 4; i++) {
          const px = -2.7 + i * 1.8, pz = -((rows - 1) * 1.3) / 2 + r * 1.3;
          const pg = new THREE.Group(); pg.position.set(px, 0, pz); g.add(pg);
          const lg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.08), leg); lg.position.y = 0.35; pg.add(lg);
          const fr = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 1.05), frame); fr.position.y = 0.75; fr.rotation.x = -0.55; pg.add(fr);
          const pn = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 0.95), cell); pn.position.y = 0.79; pn.rotation.x = -0.55; pg.add(pn);
          for (let q = 1; q < 4; q++) { const ln = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.96), frame); ln.position.set(-0.8 + q * 0.4, 0.8, 0); ln.rotation.x = -0.55; pg.add(ln); }
        }
        anim.glint = cell;
      } else if (t === 'dogalgaz') {
        const b = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 1.6), mat('#d1d5db')); b.position.y = 0.7; g.add(b);
        const s = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 3, 8), mat('#9ca3af')); s.position.set(0.7, 2, 0); g.add(s);
        anim.smoke = { x: 0.7, y: 3.6, color: '#e5e7eb' };
      } else if (t === 'komur') {
        const b = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 2), mat('#4b5563')); b.position.y = 0.8; g.add(b);
        for (let k = 0; k < 2; k++) { const ct = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 2.4, 12, 1, true), mat('#9ca3af', { side: THREE.DoubleSide })); ct.position.set(-0.8 + k * 1.6, 1.2, 1.8); g.add(ct); }
        const s = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 4.5, 8), mat('#7f1d1d')); s.position.set(0.9, 2.6, -0.4); g.add(s);
        anim.smoke = { x: 0.9, y: 5, color: '#374151' };
      } else if (t === 'hidro') {
        const w = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2, 0.6), mat('#cbd5e1')); w.position.y = 1; g.add(w);
        const water = new THREE.Mesh(new THREE.BoxGeometry(3, 0.2, 2.5), mat('#38bdf8')); water.position.set(0, 1.6, -1.5); g.add(water);
      }
    } else {
      const s = SECTORS[c.sector] || { color: '#999' };
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.3, 2), mat(s.color)); b.position.y = 0.65; g.add(b);
      for (let k = 0; k < 3; k++) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.5, 2), mat('#e5e7eb')); r.position.set(-0.86 + k * 0.86, 1.5, 0); r.rotation.z = 0.5; g.add(r); }
      const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 2.4, 8), mat('#6b7280')); ch.position.set(1, 2, 0.6); g.add(ch);
    }
    const hit = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 6), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 2;
    hit.userData = { kind: 'player', id: p.id }; g.add(hit);
    const icon = p.role === 'uretici' ? (TECHS[c.tech]?.icon || '') : (SECTORS[c.sector]?.icon || '');
    const label = pinSprite(p.name, p.avatar, ROLE_COLOR[p.role], icon);
    label.position.y = p.role === 'uretici' && c.tech === 'ruzgar' ? 10 : 3.2; g.add(label);
    return { g, hit, anim, label, sig: '' , icon };
  }
  const feederGrp = new THREE.Group(); scene.add(feederGrp);
  const smokeGrp = new THREE.Group(); scene.add(smokeGrp);
  const smokes = [];
  const puffGeo = new THREE.SphereGeometry(0.4, 6, 4);

  function setPlayers(players) {
    const seen = new Set();
    const byBus = {};
    players.forEach(p => { if (p.cfg?.bus) (byBus[p.cfg.bus] ||= []).push(p); });
    playerBuses = new Set(Object.keys(byBus).map(Number));
    applyActive(new Set([...playerBuses, ...transitBuses]));
    while (feederGrp.children.length) { const c = feederGrp.children.pop(); c.geometry.dispose(); }
    for (const [bus, list] of Object.entries(byBus)) {
      const B = BUSES[BUS_IDX[bus]];
      list.sort((a, b) => (a.id < b.id ? -1 : 1));
      list.forEach((p, i) => {
        seen.add(p.id);
        const sig = [p.role, p.cfg.tech || p.cfg.sector, p.cfg.bus, p.name, p.avatar].join('|');
        let o = playerObj.get(p.id);
        if (o && o.sig !== sig) { scene.remove(o.g); playerObj.delete(p.id); const hi = pickables.indexOf(o.hit); if (hi >= 0) pickables.splice(hi, 1); o = null; }
        if (!o) { o = buildFacility(p); o.sig = sig; scene.add(o.g); playerObj.set(p.id, o); pickables.push(o.hit); o.growT = 0; o.g.scale.setScalar(0.01); }
        // halka yerleşimi
        const ringN = 7, ring = Math.floor(i / ringN), k = i % ringN;
        const ang = (k / ringN) * Math.PI * 2 + ring * 0.45 + B.id;
        const r = 7 + ring * 4.2;
        const x = B.x + Math.cos(ang) * r, z = B.z + Math.sin(ang) * r;
        const gy = B.region === 'acik' ? 0 : heightAt(x, z); o.g.position.set(x, gy, z);
        o.g.rotation.y = -ang;
        const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, gy + 0.8, z), new THREE.Vector3(B.x, busTop(B) + 1.2, B.z)]);
        feederGrp.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: ROLE_COLOR[p.role], transparent: true, opacity: 0.7 })));
        o.out = !!p.out;
        if (p.out && !o.collapsed) collapse(o, false);
      });
    }
    for (const [id, o] of playerObj) if (!seen.has(id)) { scene.remove(o.g); playerObj.delete(id); const i = pickables.indexOf(o.hit); if (i >= 0) pickables.splice(i, 1); }
  }

  function collapse(o, animate = true) {
    o.collapsed = true;
    o.g.traverse(m => { if (m.isMesh && m.material && m.material.color && m.material.visible !== false) { m.material = m.material.clone(); m.material.color.lerp(new THREE.Color('#1f1f1f'), 0.6); } });
    const X = xSprite(); X.position.y = 4; o.g.add(X);
    o.anim.rotor = null; o.anim.smoke = null;
    if (!animate) { o.g.scale.y = 0.25; o.g.rotation.z = 0.35; return; }
    o.collapseT = 0; shakeT = 0.7;
    // enkaz parçaları
    for (let i = 0; i < 16; i++) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.3 + Math.random() * 0.5, 0.3 + Math.random() * 0.5, 0.3 + Math.random() * 0.5), new THREE.MeshBasicMaterial({ color: i % 3 ? '#57534e' : '#a8a29e', transparent: true, opacity: 1 }));
      d.position.copy(o.g.position).add(new THREE.Vector3(0, 2, 0));
      d.userData.v = new THREE.Vector3((Math.random() - 0.5) * 10, 4 + Math.random() * 6, (Math.random() - 0.5) * 10); d.userData.life = 2.8; d.userData.g = true;
      smokeGrp.add(d); smokes.push(d);
    }
    // toz bulutu
    for (let i = 0; i < 40; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.35 + Math.random() * 0.4, 6, 5), new THREE.MeshBasicMaterial({ color: '#8b7d6b', transparent: true, opacity: 0.8 }));
      s.position.copy(o.g.position).add(new THREE.Vector3(0, 1, 0));
      s.userData.v = new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6); s.userData.life = 3.0;
      smokeGrp.add(s); smokes.push(s);
    }
  }
  // iflas sahnesi: sırayla her tesise yakınlaş, 1 sn'de yık, sonra eski görünüme dön
  let shakeT = 0, sceneBusy = false;
  const COLLAPSE_SEC = 2.5;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  async function eliminateSequence(ids) {
    const back = { c: camera.position.clone(), t: controls.target.clone() };
    const wasRot = controls.autoRotate; controls.autoRotate = false;
    sceneBusy = true; focusTarget = null; select(null);
    for (const id of ids) {
      const o = playerObj.get(id); if (!o || o.collapsed) continue;
      const p = o.g.position.clone();
      fly = { t: p, c: p.clone().add(new THREE.Vector3(12, 15, 18)) };
      await wait(1400);
      focusTarget = null;
      collapse(o, true);
      await wait(COLLAPSE_SEC * 1000 + 700);
    }
    fly = { t: back.t, c: back.c };
    await wait(1500);
    controls.autoRotate = wasRot; sceneBusy = false;
  }
  function eliminate(ids) { ids.forEach(id => { const o = playerObj.get(id); if (o && !o.collapsed) collapse(o, true); }); }

  /* frekans krizi: düşen santral kırmızı yanıp söner, yükü atılan fabrikalar kararır */
  const crisisGrp = new THREE.Group(); scene.add(crisisGrp);
  const crisisFx = []; const darkened = new Map();
  function crisisTrip(id) {
    const o = playerObj.get(id); if (!o) return;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.4, 8, 40), new THREE.MeshBasicMaterial({ color: '#ff1f1f', transparent: true, depthTest: false }));
    ring.rotation.x = Math.PI / 2; ring.position.copy(o.g.position).add(new THREE.Vector3(0, 0.5, 0)); ring.renderOrder = 11;
    const sp = textSprite('⚠ DEVRE DIŞI', { size: 40, color: '#fff', bg: 'rgba(220,20,20,.97)', border: '#fde047', scale: 1.4 });
    sp.position.copy(o.g.position).add(new THREE.Vector3(0, 11, 0)); sp.renderOrder = 12;
    crisisGrp.add(ring, sp); crisisFx.push({ ring, sp, y: sp.position.y });
    o.anim.rotorWas = o.anim.rotor; o.anim.rotor = null; shakeT = 0.5;
  }
  function crisisShed(ids) {
    ids.forEach(id => {
      const o = playerObj.get(id); if (!o || darkened.has(id)) return;
      const mats = [];
      o.g.traverse(m => { if (m.isMesh && m.material?.color) { mats.push([m, m.material]); m.material = m.material.clone(); m.material.color.lerp(new THREE.Color('#05070d'), 0.82); if (m.material.emissive) m.material.emissive.set('#000'); } });
      const sp = textSprite('🌑 YÜK ATILDI', { size: 34, color: '#fde68a', bg: 'rgba(10,12,20,.95)', border: '#f59e0b', scale: 1.1 });
      sp.position.copy(o.g.position).add(new THREE.Vector3(0, 9, 0)); sp.renderOrder = 12; crisisGrp.add(sp);
      darkened.set(id, mats);
    });
  }
  function crisisEnd() {
    while (crisisGrp.children.length) crisisGrp.remove(crisisGrp.children[0]);
    crisisFx.length = 0;
    darkened.forEach(mats => mats.forEach(([m, mat]) => { m.material = mat; }));
    darkened.clear();
    playerObj.forEach(o => { if (o.anim.rotorWas) { o.anim.rotor = o.anim.rotorWas; o.anim.rotorWas = null; } });
  }

  /* arızalı hatlar: kırmızı kesik çizgi + uyarı */
  let faultSet = new Set(); const faultFx = [];
  const faultGrp = new THREE.Group(); scene.add(faultGrp);
  function setFaults(list) {
    faultSet = new Set(list || []);
    while (faultGrp.children.length) faultGrp.remove(faultGrp.children[0]);
    faultFx.length = 0;
    faultSet.forEach(l => {
      const L = lineObj[l];
      // ortası kopuk, kalın, yanıp sönen kırmızı hat
      const mat = new THREE.MeshBasicMaterial({ color: '#ff1f1f', transparent: true, opacity: 0.9, depthWrite: false });
      const part = (a, b) => {
        const pts = []; for (let i = 0; i <= 20; i++) pts.push(L.curve.getPoint(a + (b - a) * i / 20).add(new THREE.Vector3(0, 0.8, 0)));
        return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.45, 8), mat);
      };
      faultGrp.add(part(0, 0.43)); faultGrp.add(part(0.57, 1));
      // koptuğu yerde kıvılcımlar
      const mid = L.curve.getPoint(0.5);
      const sparks = new THREE.Group(); sparks.position.copy(mid); faultGrp.add(sparks);
      for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ color: i % 2 ? '#fde047' : '#fb923c' })); sparks.add(m); }
      // zemin halkası ve büyük uyarı
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3, 0.3, 8, 36), new THREE.MeshBasicMaterial({ color: '#ff1f1f', transparent: true, depthTest: false }));
      ring.rotation.x = Math.PI / 2; ring.position.copy(mid); ring.renderOrder = 9; faultGrp.add(ring);
      const sp = textSprite('⚡ ARIZA ⚡', { size: 40, color: '#fff', bg: 'rgba(220,20,20,.97)', border: '#fde047', scale: 1.5 });
      sp.position.set(mid.x, mid.y + 4, mid.z); faultGrp.add(sp);
      faultFx.push({ mat, sparks, ring, sp, y: mid.y + 4 });
    });
    applyActive(new Set([...playerBuses, ...transitBuses]));
  }

  /* sonuçlar */
  let results = null, playerBuses = new Set(), transitBuses = new Set();
  // gerilim halkaları: 0,97 pu altı sarı-mor, 0,95 altı kırmızı
  const vGrp = new THREE.Group(); scene.add(vGrp); const vFx = [];
  function setVoltRings(res) {
    while (vGrp.children.length) vGrp.remove(vGrp.children[0]); vFx.length = 0;
    (res?.buses || []).forEach((b, n) => {
      if (!b.active || b.V == null || b.V >= 0.97) return;
      const bad = b.V < 0.95, B = BUSES[n];
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.28, 8, 44), new THREE.MeshBasicMaterial({ color: bad ? '#ff2d55' : '#c084fc', transparent: true, opacity: 0.85, depthTest: false }));
      ring.rotation.x = Math.PI / 2; ring.position.set(B.x, busTop(B) + 0.35, B.z); ring.renderOrder = 8;
      const sp = textSprite(`${bad ? '⚠ ' : ''}${b.V.toLocaleString(LOC, { minimumFractionDigits: 3, maximumFractionDigits: 3 })} pu`, { size: 30, color: '#fff', bg: bad ? 'rgba(200,20,60,.95)' : 'rgba(110,50,170,.92)', scale: 0.8 });
      sp.position.set(B.x + 4.5, busTop(B) + 2.2, B.z + 2.5); sp.renderOrder = 9;
      vGrp.add(ring, sp); vFx.push({ ring, bad });
    });
  }
  function setResults(res, playerOutput = {}) {
    results = res; setVoltRings(res);
    transitBuses = new Set(res?.transit || []);
    applyActive(new Set([...playerBuses, ...transitBuses]));
    lineObj.forEach((L, l) => {
      if (!res) { L.flowMat.opacity = 0; L.parts.count = 0; L.binding = false; L.speed = 0; updateCap(L, l, null); return; }
      const r = res.lines[l];
      if (r.active === false) { L.flowMat.opacity = 0; L.parts.count = 0; L.binding = false; L.speed = 0; return; }
      const mw = Math.abs(r.P);
      L.dir = r.P >= 0 ? 1 : -1;
      L.loading = r.loading; L.binding = r.binding || r.loading > 1.0;
      const radius = 0.12 + Math.min(1.4, mw / 40);
      L.flow.scale.set(1, 1, 1);
      L.flowMat.color.copy(loadingColor(Math.min(1, r.loading)));
      L.flowMat.opacity = mw > 0.3 ? 0.35 : 0;
      L.flow.geometry.dispose(); L.flow.geometry = new THREE.TubeGeometry(L.curve, L.segs, radius, 6);
      const count = mw < 0.3 ? 0 : Math.max(4, Math.min(40, Math.round(mw / 1.8)));
      L.parts.count = count; L.ts = Array.from({ length: count }, (_, i) => i / count);
      L.speed = 6 + Math.min(14, mw / 4);
      L.pcolor = loadingColor(Math.min(1, r.loading));
      for (let i = 0; i < count; i++) L.parts.setColorAt(i, L.pcolor);
      if (L.parts.instanceColor) L.parts.instanceColor.needsUpdate = true;
      updateCap(L, l, r);
    });
    busObj.forEach((B, n) => {
      if (B.lmpLabel) { B.g.remove(B.lmpLabel); B.lmpLabel = null; }
      if (!res) return;
      const v = res.buses[n];
      if (v.lmp == null) return;
      const txt = `${fmtTL(v.lmp)} TL`;
      B.lmpLabel = textSprite(txt, { size: 26, color: '#fde68a', bg: 'rgba(30,25,5,.85)', scale: 0.8 });
      B.lmpLabel.position.set(0, 1.8, 3.2); B.g.add(B.lmpLabel);
    });
    for (const [id, o] of playerObj) o.output = playerOutput[id] ?? 0;
  }
  function updateCap(L, l, r) {
    L.grp.remove(L.capLabel);
    const lim = r ? r.limit : LINES[l][5];
    const txt = r ? `${Math.abs(r.P).toFixed(0)}/${lim.toFixed(0)} MW` : `${lim.toFixed(0)} MW`;
    L.capLabel = textSprite(txt, { size: 24, color: r && r.loading > 0.98 ? '#fecaca' : '#cbd5e1', bg: r && r.loading > 0.98 ? 'rgba(127,29,29,.85)' : 'rgba(15,20,30,.6)', scale: 0.8 });
    const mid = L.curve.getPoint(0.5); L.capLabel.position.set(mid.x, mid.y + 1.6, mid.z); L.grp.add(L.capLabel);
    L.capLabel.visible = !!(r && r.loading > 0.9); // sadece dolu hatların etiketi
  }
  function setLineScale(S) { lineObj.forEach((L, l) => { if (!results) { L.grp.remove(L.capLabel); L.capLabel = textSprite(`${(LINES[l][5] * S).toFixed(0)} MW`, { size: 24, color: '#cbd5e1', bg: 'rgba(15,20,30,.55)', scale: 0.8 }); const mid = L.curve.getPoint(0.5); L.capLabel.position.set(mid.x, mid.y + 1.6, mid.z); L.grp.add(L.capLabel); L.capLabel.visible = false; } }); }

  /* seçim */
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let downAt = null; let highlight = null;
  renderer.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; if (!sceneBusy) { fly = null; focusTarget = null; } });
  renderer.domElement.addEventListener('wheel', () => { if (!sceneBusy) { fly = null; focusTarget = null; } }, { passive: true });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hits = ray.intersectObjects(pickables, false).filter(h => h.object.userData.kind !== 'line' || lineObj[h.object.userData.id].active);
    // öncelik: oyuncu > bara > hat
    const order = { player: 0, bus: 1, line: 2 };
    hits.sort((a, b) => order[a.object.userData.kind] - order[b.object.userData.kind] || a.distance - b.distance);
    const h = hits[0];
    select(h ? h.object.userData : null);
    onPick?.(h ? h.object.userData : null);
  });
  const selRing = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.22, 8, 40), new THREE.MeshBasicMaterial({ color: '#facc15' }));
  selRing.rotation.x = Math.PI / 2; selRing.visible = false; scene.add(selRing);
  function select(u) {
    selRing.visible = false; if (highlight) { highlight.flowMat.opacity = highlight._op; highlight = null; }
    if (!u) return;
    if (u.kind === 'bus') { const B = BUSES[BUS_IDX[u.id]]; selRing.position.set(B.x, busTop(B) + 0.4, B.z); selRing.scale.setScalar(1); selRing.visible = true; }
    if (u.kind === 'player') { const o = playerObj.get(u.id); if (o) { selRing.position.copy(o.g.position).add(new THREE.Vector3(0, 0.3, 0)); selRing.scale.setScalar(0.7); selRing.visible = true; } }
    if (u.kind === 'line') { const L = lineObj[u.id]; highlight = L; L._op = L.flowMat.opacity; L.flowMat.opacity = 0.75; }
  }
  function focus(kind, id) {
    let p = null;
    if (kind === 'bus') { const B = BUSES[BUS_IDX[id]]; p = new THREE.Vector3(B.x, busTop(B), B.z); }
    if (kind === 'line') p = lineObj[id].curve.getPoint(0.5);
    if (kind === 'player') { const o = playerObj.get(id); if (o) p = o.g.position.clone(); }
    if (p && !sceneBusy) { focusTarget = p; select({ kind, id }); }
  }
  let focusTarget = null;
  // "beni göster": oyuncunun tesisine kamera + yanıp sönen halka
  const pingRing = new THREE.Mesh(new THREE.TorusGeometry(3, 0.35, 8, 40), new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, depthTest: false }));
  pingRing.rotation.x = Math.PI / 2; pingRing.visible = false; pingRing.renderOrder = 10; scene.add(pingRing);
  let pingT = 1;
  function ping(id) {
    const o = playerObj.get(id); if (!o) return;
    pingRing.position.copy(o.g.position).add(new THREE.Vector3(0, 0.6, 0)); pingT = 0; pingRing.visible = true;
    focus('player', id);
  }

  /* döngü */
  const dummy = new THREE.Object3D();
  const clock = new THREE.Clock();
  let smokeT = 0;
  let flyAge = 0, focusAge = 0;
  function frame() {
    requestAnimationFrame(frame); // önce sıradaki kareyi iste: bir karede hata olsa da harita donmaz
    try { step(); } catch (e) { console.warn('frame', e); }
  }
  function step() {
    const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
    // kamera uçuşu, hedef sınır dışındaysa hiç bitmeyebilir: en fazla 3 sn sürsün
    flyAge = fly ? flyAge + dt : 0; if (flyAge > 3) fly = null;
    focusAge = focusTarget ? focusAge + dt : 0; if (focusAge > 3) focusTarget = null;
    if (focusTarget) { const d = focusTarget.clone().sub(controls.target).multiplyScalar(0.1); moveBy(d); if (controls.target.distanceTo(focusTarget) < 0.2) focusTarget = null; }
    if (shakeT > 0) { shakeT = Math.max(0, shakeT - dt); const k = shakeT * 0.5; camera.position.x += (Math.random() - 0.5) * k; camera.position.y += (Math.random() - 0.5) * k; }
    if (fly) { controls.target.lerp(fly.t, 0.08); camera.position.lerp(fly.c, 0.08); if (camera.position.distanceTo(fly.c) < 0.3) fly = null; }
    if (keys.size) {
      const sp = dt * (25 + camera.position.distanceTo(controls.target) * 0.6);
      const fwd = controls.target.clone().sub(camera.position); fwd.y = 0; fwd.normalize();
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x), v = new THREE.Vector3();
      if (keys.has('w') || keys.has('arrowup')) v.add(fwd); if (keys.has('s') || keys.has('arrowdown')) v.sub(fwd);
      if (keys.has('d') || keys.has('arrowright')) v.add(right); if (keys.has('a') || keys.has('arrowleft')) v.sub(right);
      if (v.lengthSq()) { moveBy(v.normalize().multiplyScalar(sp)); fly = null; focusTarget = null; }
      if (keys.has('q') || keys.has('e')) { const ang = (keys.has('q') ? 1 : -1) * dt * 1.2; const off = camera.position.clone().sub(controls.target); off.applyAxisAngle(new THREE.Vector3(0, 1, 0), ang); camera.position.copy(controls.target).add(off); }
    }
    // haritanın dışına kaçmasın
    const cl = new THREE.Vector3(Math.min(75, Math.max(-85, controls.target.x)), Math.min(8, Math.max(-1, controls.target.y)), Math.min(72, Math.max(-62, controls.target.z)));
    if (!cl.equals(controls.target)) moveBy(cl.sub(controls.target));
    controls.update();
    if (fallTex) fallTex.offset.y = (fallTex.offset.y + dt * 1.2) % 1;
    clouds.forEach(c => { c.userData.a += dt * 0.004; c.position.x = Math.cos(c.userData.a) * c.userData.r; c.position.z = Math.sin(c.userData.a) * c.userData.r; });
    lineObj.forEach(L => {
      if (L.parts.count) {
        for (let i = 0; i < L.parts.count; i++) {
          L.ts[i] = (L.ts[i] + (L.speed * dt / L.len) * L.dir + 1) % 1;
          const f = L.ts[i] * L.NS, k = Math.min(L.NS - 1, f | 0), w = f - k, S = L.samples, j = k * 3;
          dummy.position.set(S[j] + (S[j + 3] - S[j]) * w, S[j + 1] + (S[j + 4] - S[j + 1]) * w, S[j + 2] + (S[j + 5] - S[j + 2]) * w);
          dummy.updateMatrix(); L.parts.setMatrixAt(i, dummy.matrix);
        }
        L.parts.instanceMatrix.needsUpdate = true;
      }
      if (L.binding) {
        const k = 0.5 + 0.5 * Math.sin(t * 7);
        L.flowMat.color.setRGB(1, 0.1 + 0.25 * k, 0.1 + 0.25 * k);
        if (L !== highlight) L.flowMat.opacity = 0.35 + 0.45 * k;
      }
    });
    smokeT += dt;
    const back = x => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2; };
    busObj.forEach(B => { if (B.grow < 1) { B.grow = Math.min(1, B.grow + dt * 1.6); B.full.scale.setScalar(Math.max(0.01, back(B.grow))); } });
    lineObj.forEach(L => { if (L.grow < 1) { L.grow = Math.min(1, L.grow + dt * 1.2); L.grp.scale.y = L.grow; } });
    vFx.forEach(F => { const k = 1 + (F.bad ? 0.18 : 0.08) * Math.sin(t * (F.bad ? 6 : 3)); F.ring.scale.setScalar(k); });
    crisisFx.forEach(F => { const k = 1 + 0.35 * Math.sin(t * 9); F.ring.scale.setScalar(k); F.ring.material.opacity = 0.55 + 0.45 * Math.sin(t * 9); F.sp.position.y = F.y + Math.sin(t * 5) * 0.4; });
    faultFx.forEach(F => {
      const k = 0.5 + 0.5 * Math.sin(t * 7);
      F.mat.opacity = 0.45 + 0.5 * k;
      F.sp.position.y = F.y + Math.sin(t * 3) * 0.6;
      const rk = (t * 0.8) % 1; F.ring.scale.setScalar(1 + 2.5 * rk); F.ring.material.opacity = 1 - rk;
      F.sparks.children.forEach((m, i) => { const a = i * 2.4 + t * 9; m.position.set(Math.cos(a) * (0.6 + Math.random() * 1.6), Math.random() * 1.8, Math.sin(a * 1.3) * (0.6 + Math.random() * 1.6)); m.visible = Math.random() < 0.7; });
    });
    if (pingT < 1) { pingT = Math.min(1, pingT + dt / 3.5); const k = (pingT * 3) % 1; pingRing.scale.setScalar(1 + 3 * k); pingRing.material.opacity = (1 - k) * (pingT < 1 ? 1 : 0); pingRing.visible = pingT < 1; }
    for (const [, o] of playerObj) {
      if (o.growT !== undefined && o.growT < 1 && !o.collapsed) { o.growT = Math.min(1, o.growT + dt * 1.4); o.g.scale.setScalar(Math.max(0.01, back(o.growT))); }
      if (o.anim.rotor) { const sp = dt * (0.6 + 4 * (o.output || 0)); (o.anim.rotors || [o.anim.rotor]).forEach(r => { r.rotation.z -= sp; }); }
      if (o.anim.smoke && (o.output || 0) > 0.05 && smokeT > 0.25 && smokes.length < 140) {
        const s = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: o.anim.smoke.color, transparent: true, opacity: 0.6, depthWrite: false }));
        const wp = new THREE.Vector3(o.anim.smoke.x, o.anim.smoke.y, 0); o.g.localToWorld(wp); s.position.copy(wp);
        s.userData.v = new THREE.Vector3(0.6, 1.4, 0.2); s.userData.life = 2.5; smokeGrp.add(s); smokes.push(s);
      }
      if (o.collapseT !== undefined && o.collapseT < 1) {
        o.collapseT = Math.min(1, o.collapseT + dt / COLLAPSE_SEC);
        const e = 1 - (1 - o.collapseT) ** 3;
        o.g.scale.y = 1 - 0.75 * e; o.g.rotation.z = 0.35 * e;
        o.g.position.x += Math.sin(t * 60) * 0.04 * (1 - e);
      }
    }
    if (smokeT > 0.25) smokeT = 0;
    for (let i = smokes.length - 1; i >= 0; i--) {
      const s = smokes[i]; s.userData.life -= dt;
      if (s.userData.g) s.userData.v.y -= 18 * dt;
      s.position.addScaledVector(s.userData.v, dt); if (!s.userData.g) s.scale.multiplyScalar(1 + dt * 0.6);
      s.material.opacity = Math.max(0, s.userData.life / 2.5) * 0.6;
      if (s.userData.life <= 0) { smokeGrp.remove(s); if (s.geometry !== puffGeo) s.geometry.dispose(); s.material.dispose(); smokes.splice(i, 1); }
    }
    renderer.render(scene, camera);
  }
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container); resize();
  frame();
  return {
    setPlayers, setResults, eliminate, eliminateSequence, focus, select, setLineScale, ping, setFaults, crisisTrip, crisisShed, crisisEnd,
    autoRotate(on) { controls.autoRotate = on; },
    view,
  };
}
export function fmtTL(v) { return v == null ? '—' : Math.round(v).toLocaleString(LOC); }
