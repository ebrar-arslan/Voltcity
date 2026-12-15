// Voltaşehir 3B haritası: arazi, trafo merkezleri, hatlar, tesisler, güç akışı parçacıkları
import * as THREE from '../vendor/three.module.min.js';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { BUSES, BUS_IDX, LINES, REGIONS, TECHS, SECTORS } from './data.js';

const SEA_X = -47;
function nearestBus(x, z) {
  let best = null, bd = Infinity;
  for (const b of BUSES) { const d = (b.x - x) ** 2 + (b.z - z) ** 2; if (d < bd) { bd = d; best = b; } }
  return best;
}
export function heightAt(x, z) {
  if (x < SEA_X) return -1.2;
  const b = nearestBus(x, z);
  let h = 0.25 * Math.sin(x * 0.21) * Math.cos(z * 0.17);
  // dağlar: doğu ve güneydoğu
  const m = Math.max(0, (x - 12) / 40) * Math.max(0, 1 - Math.abs(z - 14) / 45);
  h += m * (5 + 2.2 * Math.sin(x * 0.35 + z * 0.2) + 1.5 * Math.cos(z * 0.43));
  if (b.region === 'ova') h *= 0.2;
  // trafo çevresini düzle
  for (const B of BUSES) { const d = Math.hypot(B.x - x, B.z - z); if (d < 9) h = h * (d / 9) + heightFlat(B) * (1 - d / 9); }
  return h;
}
function heightFlat(B) {
  const m = Math.max(0, (B.x - 12) / 40) * Math.max(0, 1 - Math.abs(B.z - 14) / 45);
  return m * 5;
}

function textSprite(text, { size = 34, color = '#fff', bg = 'rgba(15,20,30,.78)', scale = 1, border = null } = {}) {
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
  // 0 yeşil -> 0.7 sarı -> 1 kırmızı
  const c = new THREE.Color();
  if (x < 0.7) c.setHSL(0.33 - 0.17 * (x / 0.7), 0.85, 0.5);
  else c.setHSL(Math.max(0, 0.16 - 0.16 * ((x - 0.7) / 0.3)), 0.95, 0.5);
  return c;
}

export function createMap(container, { onPick } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b1220');
  scene.fog = new THREE.Fog('#0b1220', 120, 220);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 600);
  camera.position.set(-6, 74, 74);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(2, 0, 4); controls.enableDamping = true; controls.maxPolarAngle = 1.35; controls.minDistance = 20; controls.maxDistance = 190;
  controls.autoRotateSpeed = 0.4;
  scene.add(new THREE.HemisphereLight('#cfe3ff', '#3a3020', 1.6));
  const sun = new THREE.DirectionalLight('#fff1d6', 2.2); sun.position.set(-40, 80, 30); scene.add(sun);

  /* arazi */
  const G = new THREE.PlaneGeometry(130, 130, 130, 130); G.rotateX(-Math.PI / 2);
  const pos = G.attributes.position, cols = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z);
    pos.setY(i, h);
    if (x < SEA_X) tmp.set('#1d4e7a');
    else if (x < SEA_X + 2.5) tmp.set('#d8c79a');
    else {
      const b = nearestBus(x, z); tmp.set(REGIONS[b.region].color);
      tmp.lerp(new THREE.Color('#1c2a1c'), 0.45);
      if (b.region === 'dag' && h > 5) tmp.lerp(new THREE.Color('#e9eef2'), Math.min(1, (h - 5) / 3));
    }
    cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
  }
  G.setAttribute('color', new THREE.BufferAttribute(cols, 3)); G.computeVertexNormals();
  const ground = new THREE.Mesh(G, new THREE.MeshLambertMaterial({ vertexColors: true }));
  scene.add(ground);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(40, 130), new THREE.MeshLambertMaterial({ color: '#2a6fa8', transparent: true, opacity: 0.85 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(-65 + 2, -0.6, 0); scene.add(sea);
  // bölge etiketleri
  const regionLabelPos = { kiyi: [-38, 22], sanayi: [2, -34], ova: [-18, 46], sehir: [6, 30], dag: [40, 40] };
  for (const [k, [x, z]] of Object.entries(regionLabelPos)) {
    const s = textSprite(REGIONS[k].name.toUpperCase(), { size: 40, color: REGIONS[k].color, bg: null, scale: 1.1 });
    s.position.set(x, heightAt(x, z) + 2, z); s.material.opacity = 0.9; scene.add(s);
  }
  // şehir dokusu: binalar
  const cityGrp = new THREE.Group(); scene.add(cityGrp);
  const cityMat = mat('#9aa3b5');
  const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (let i = 0; i < 160; i++) {
    const x = -20 + rnd() * 50, z = 4 + rnd() * 30;
    const b = nearestBus(x, z); if (b.region !== 'sehir') continue;
    if (BUSES.some(B => Math.hypot(B.x - x, B.z - z) < 10)) continue;
    const h = 0.8 + rnd() * 3.5;
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, h, 1.2), cityMat); m.position.set(x, heightAt(x, z) + h / 2, z); cityGrp.add(m);
  }

  /* trafo merkezleri */
  const pickables = [];
  const busObj = BUSES.map(b => {
    const g = new THREE.Group(); const y = heightAt(b.x, b.z);
    g.position.set(b.x, y, b.z);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.3, 4.2), mat('#6b7280')); pad.position.y = 0.15; g.add(pad);
    for (let k = 0; k < 2; k++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 1.5), mat('#9ca3af')); t.position.set(-0.8 + k * 1.6, 1, 0); g.add(t);
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.9, 6), mat('#e5e7eb')); ins.position.set(-0.8 + k * 1.6, 2.1, 0); g.add(ins);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.14, 6, 32), new THREE.MeshBasicMaterial({ color: REGIONS[b.region].color }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.35; g.add(ring);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(5, 4, 5), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 1.5; g.add(hit);
    hit.userData = { kind: 'bus', id: b.id }; pickables.push(hit);
    const label = textSprite(`B${b.id} ${b.name}`, { size: 30 }); label.position.set(0, 4.6, 0); g.add(label);
    scene.add(g);
    return { g, y, label, ring, lmpLabel: null };
  });

  /* hatlar */
  const lineObj = LINES.map(([f, t, , , , , trafo], l) => {
    const A = BUSES[BUS_IDX[f]], B = BUSES[BUS_IDX[t]];
    const pts = [];
    const n = Math.max(2, Math.round(Math.hypot(B.x - A.x, B.z - A.z) / 6));
    for (let i = 0; i <= n; i++) {
      const s = i / n, x = A.x + (B.x - A.x) * s, z = A.z + (B.z - A.z) * s;
      pts.push(new THREE.Vector3(x, heightAt(x, z) + 3.2, z));
    }
    // kuleler
    const grp = new THREE.Group(); scene.add(grp);
    for (let i = 1; i < n; i++) {
      const p = pts[i];
      const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.45, 3.2, 4), mat(trafo ? '#a78bfa' : '#cbd5e1'));
      tw.position.set(p.x, p.y - 1.6, p.z); grp.add(tw);
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, n * 8, 0.07, 5), mat('#1f2937'));
    grp.add(wire);
    const flowMat = new THREE.MeshBasicMaterial({ color: '#22c55e', transparent: true, opacity: 0.0, depthWrite: false });
    const flow = new THREE.Mesh(new THREE.TubeGeometry(curve, n * 8, 0.5, 8), flowMat);
    grp.add(flow);
    const hit = new THREE.Mesh(new THREE.TubeGeometry(curve, n * 4, 1.3, 5), new THREE.MeshBasicMaterial({ visible: false }));
    hit.userData = { kind: 'line', id: l }; grp.add(hit); pickables.push(hit);
    const parts = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 48);
    parts.count = 0; parts.frustumCulled = false; grp.add(parts);
    const capLabel = textSprite(`${Math.round(LINES[l][5])} MW`, { size: 24, color: '#cbd5e1', bg: 'rgba(15,20,30,.55)', scale: 0.8 });
    const mid = curve.getPoint(0.5); capLabel.position.set(mid.x, mid.y + 1.6, mid.z); grp.add(capLabel);
    return { curve, flow, flowMat, parts, ts: [], dir: 1, speed: 0, loading: 0, binding: false, capLabel, grp, len: curve.getLength() };
  });

  /* oyuncu tesisleri */
  const playerObj = new Map();
  function buildFacility(p) {
    const g = new THREE.Group();
    const c = p.cfg || {};
    const anim = {};
    if (p.role === 'uretici') {
      const t = c.tech;
      if (t === 'ruzgar') {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.3, 6, 8), mat('#f1f5f9')); tower.position.y = 3; g.add(tower);
        const hub = new THREE.Group(); hub.position.set(0, 6, 0.3); g.add(hub);
        for (let k = 0; k < 3; k++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3, 0.08), mat('#ffffff')); bl.position.y = 1.5; const arm = new THREE.Group(); arm.rotation.z = k * 2.094; arm.add(bl); hub.add(arm); }
        anim.rotor = hub;
      } else if (t === 'gunes') {
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
          const pn = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.9), mat('#1e3a8a', { emissive: '#0b1a40' }));
          pn.position.set(-1.6 + i * 1.6, 0.6, -0.6 + j * 1.2); pn.rotation.x = -0.5; g.add(pn);
        }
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
    const hit = new THREE.Mesh(new THREE.BoxGeometry(3.4, 5, 3.4), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 2;
    hit.userData = { kind: 'player', id: p.id }; g.add(hit);
    const icon = p.role === 'uretici' ? (TECHS[c.tech]?.icon || '') : (SECTORS[c.sector]?.icon || '');
    const label = textSprite(`${p.name}`, { size: 26, scale: 0.85, bg: p.role === 'uretici' ? 'rgba(20,83,45,.85)' : 'rgba(127,29,29,.85)' });
    label.position.y = p.role === 'uretici' && c.tech === 'ruzgar' ? 9.6 : 5; g.add(label);
    return { g, hit, anim, label, sig: '' , icon };
  }
  const feederGrp = new THREE.Group(); scene.add(feederGrp);
  const smokeGrp = new THREE.Group(); scene.add(smokeGrp);
  const smokes = [];

  function setPlayers(players) {
    const seen = new Set();
    const byBus = {};
    players.forEach(p => { if (p.cfg?.bus) (byBus[p.cfg.bus] ||= []).push(p); });
    while (feederGrp.children.length) { const c = feederGrp.children.pop(); c.geometry.dispose(); }
    for (const [bus, list] of Object.entries(byBus)) {
      const B = BUSES[BUS_IDX[bus]];
      list.sort((a, b) => (a.id < b.id ? -1 : 1));
      list.forEach((p, i) => {
        seen.add(p.id);
        const sig = [p.role, p.cfg.tech || p.cfg.sector, p.cfg.bus, p.name].join('|');
        let o = playerObj.get(p.id);
        if (o && o.sig !== sig) { scene.remove(o.g); playerObj.delete(p.id); o = null; }
        if (!o) { o = buildFacility(p); o.sig = sig; scene.add(o.g); playerObj.set(p.id, o); pickables.push(o.hit); }
        // halka yerleşimi
        const ringN = 7, ring = Math.floor(i / ringN), k = i % ringN;
        const ang = (k / ringN) * Math.PI * 2 + ring * 0.45 + B.id;
        const r = 7 + ring * 4.2;
        const x = B.x + Math.cos(ang) * r, z = B.z + Math.sin(ang) * r;
        o.g.position.set(x, heightAt(x, z), z);
        o.g.rotation.y = -ang;
        const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, heightAt(x, z) + 0.8, z), new THREE.Vector3(B.x, heightAt(B.x, B.z) + 1.2, B.z)]);
        feederGrp.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: p.role === 'uretici' ? '#4ade80' : '#f87171', transparent: true, opacity: 0.7 })));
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
    o.collapseT = 0;
    // toz bulutu
    for (let i = 0; i < 26; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.35 + Math.random() * 0.4, 6, 5), new THREE.MeshBasicMaterial({ color: '#8b7d6b', transparent: true, opacity: 0.8 }));
      s.position.copy(o.g.position).add(new THREE.Vector3(0, 1, 0));
      s.userData.v = new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6); s.userData.life = 1.6;
      smokeGrp.add(s); smokes.push(s);
    }
  }
  function eliminate(ids) { ids.forEach(id => { const o = playerObj.get(id); if (o && !o.collapsed) collapse(o, true); }); }

  /* sonuçlar */
  let results = null;
  function setResults(res, playerOutput = {}) {
    results = res;
    lineObj.forEach((L, l) => {
      if (!res) { L.flowMat.opacity = 0; L.parts.count = 0; L.binding = false; L.speed = 0; updateCap(L, l, null); return; }
      const r = res.lines[l];
      const mw = Math.abs(r.P);
      L.dir = r.P >= 0 ? 1 : -1;
      L.loading = r.loading; L.binding = r.binding || r.loading > 1.0;
      const radius = 0.12 + Math.min(1.4, mw / 40);
      L.flow.scale.set(1, 1, 1);
      L.flowMat.color.copy(loadingColor(Math.min(1, r.loading)));
      L.flowMat.opacity = mw > 0.3 ? 0.35 : 0;
      L.flow.geometry.dispose(); L.flow.geometry = new THREE.TubeGeometry(L.curve, 40, radius, 8);
      const count = mw < 0.3 ? 0 : Math.max(4, Math.min(48, Math.round(mw / 1.5)));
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
      const txt = `${fmtTL(v.lmp)} TL/MWh\n${v.V.toFixed(3)} pu`;
      B.lmpLabel = textSprite(txt, { size: 26, color: '#fde68a', bg: 'rgba(30,25,5,.85)', scale: 0.8 });
      B.lmpLabel.position.set(0, 8.6, 0); B.g.add(B.lmpLabel);
    });
    for (const [id, o] of playerObj) o.output = playerOutput[id] ?? 0;
  }
  function updateCap(L, l, r) {
    L.grp.remove(L.capLabel);
    const lim = r ? r.limit : LINES[l][5];
    const txt = r ? `${Math.abs(r.P).toFixed(0)}/${lim.toFixed(0)} MW` : `${lim.toFixed(0)} MW`;
    L.capLabel = textSprite(txt, { size: 24, color: r && r.loading > 0.98 ? '#fecaca' : '#cbd5e1', bg: r && r.loading > 0.98 ? 'rgba(127,29,29,.85)' : 'rgba(15,20,30,.6)', scale: 0.8 });
    const mid = L.curve.getPoint(0.5); L.capLabel.position.set(mid.x, mid.y + 1.6, mid.z); L.grp.add(L.capLabel);
  }
  function setLineScale(S) { lineObj.forEach((L, l) => { if (!results) { L.grp.remove(L.capLabel); L.capLabel = textSprite(`${(LINES[l][5] * S).toFixed(0)} MW`, { size: 24, color: '#cbd5e1', bg: 'rgba(15,20,30,.55)', scale: 0.8 }); const mid = L.curve.getPoint(0.5); L.capLabel.position.set(mid.x, mid.y + 1.6, mid.z); L.grp.add(L.capLabel); } }); }

  /* seçim */
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let downAt = null; let highlight = null;
  renderer.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hits = ray.intersectObjects(pickables, false);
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
    if (u.kind === 'bus') { const B = BUSES[BUS_IDX[u.id]]; selRing.position.set(B.x, heightAt(B.x, B.z) + 0.4, B.z); selRing.scale.setScalar(1); selRing.visible = true; }
    if (u.kind === 'player') { const o = playerObj.get(u.id); if (o) { selRing.position.copy(o.g.position).add(new THREE.Vector3(0, 0.3, 0)); selRing.scale.setScalar(0.7); selRing.visible = true; } }
    if (u.kind === 'line') { const L = lineObj[u.id]; highlight = L; L._op = L.flowMat.opacity; L.flowMat.opacity = 0.75; }
  }
  function focus(kind, id) {
    let p = null;
    if (kind === 'bus') { const B = BUSES[BUS_IDX[id]]; p = new THREE.Vector3(B.x, 0, B.z); }
    if (kind === 'line') p = lineObj[id].curve.getPoint(0.5);
    if (kind === 'player') { const o = playerObj.get(id); if (o) p = o.g.position.clone(); }
    if (p) { focusTarget = p; select({ kind, id }); }
  }
  let focusTarget = null;

  /* döngü */
  const dummy = new THREE.Object3D();
  const clock = new THREE.Clock();
  let smokeT = 0;
  function frame() {
    const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
    if (focusTarget) { controls.target.lerp(focusTarget, 0.08); if (controls.target.distanceTo(focusTarget) < 0.2) focusTarget = null; }
    controls.update();
    lineObj.forEach(L => {
      if (L.parts.count) {
        for (let i = 0; i < L.parts.count; i++) {
          L.ts[i] = (L.ts[i] + (L.speed * dt / L.len) * L.dir + 1) % 1;
          const p = L.curve.getPoint(L.ts[i]); dummy.position.copy(p); dummy.updateMatrix(); L.parts.setMatrixAt(i, dummy.matrix);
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
    for (const [, o] of playerObj) {
      if (o.anim.rotor) o.anim.rotor.rotation.z -= dt * (0.6 + 4 * (o.output || 0));
      if (o.anim.smoke && (o.output || 0) > 0.05 && smokeT > 0.25) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 5), new THREE.MeshBasicMaterial({ color: o.anim.smoke.color, transparent: true, opacity: 0.6 }));
        const wp = new THREE.Vector3(o.anim.smoke.x, o.anim.smoke.y, 0); o.g.localToWorld(wp); s.position.copy(wp);
        s.userData.v = new THREE.Vector3(0.6, 1.4, 0.2); s.userData.life = 2.5; smokeGrp.add(s); smokes.push(s);
      }
      if (o.collapseT !== undefined && o.collapseT < 1) {
        o.collapseT = Math.min(1, o.collapseT + dt / 1.4);
        const e = 1 - (1 - o.collapseT) ** 3;
        o.g.scale.y = 1 - 0.75 * e; o.g.rotation.z = 0.35 * e;
        o.g.position.x += Math.sin(t * 60) * 0.04 * (1 - e);
      }
    }
    if (smokeT > 0.25) smokeT = 0;
    for (let i = smokes.length - 1; i >= 0; i--) {
      const s = smokes[i]; s.userData.life -= dt;
      s.position.addScaledVector(s.userData.v, dt); s.scale.multiplyScalar(1 + dt * 0.6);
      s.material.opacity = Math.max(0, s.userData.life / 2.5) * 0.6;
      if (s.userData.life <= 0) { smokeGrp.remove(s); s.geometry.dispose(); s.material.dispose(); smokes.splice(i, 1); }
    }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container); resize();
  frame();
  return {
    setPlayers, setResults, eliminate, focus, select, setLineScale,
    autoRotate(on) { controls.autoRotate = on; },
  };
}
export function fmtTL(v) { return v == null ? '—' : Math.round(v).toLocaleString('tr-TR'); }
