// Scène 3D principale : ouverture (nuages + plan qui se dessine), la maison posée sur l'eau,
// plan qui se construit, matière, visite intérieure. Une seule caméra, un seul rendu, lumière précalculée.
// Le rendu n'est recalculé que lorsque quelque chose change (et l'eau ondule doucement au niveau haut).
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { chargerMaison, reveal, BASE, expoRT, teintes, appliquerFinition } from './maison.js';
import { creerCiel, creerEau, texturesCiel, cielRot } from './eau.js';
import { REGLAGES, ORDRE } from './qualite.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const range = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (x) => x * x * (3 - 2 * x);
const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const lerp = (a, b, t) => a + (b - a) * t;
export const PAPER = new THREE.Color('#efe9df');
const INK = '#26231f';
const EMPREINTE = [-9.2, -7.2, 9.2, 7.2];     // emprise de la maison (x0, z0, x1, z1) en repère three

// copie d'une géométrie en flottants, en repère monde (les attributs quantifiés du GLB sont dénormalisés)
const LIRE = [(a, i) => a.getX(i), (a, i) => a.getY(i), (a, i) => a.getZ(i), (a, i) => a.getW(i)];
function versMonde(g, mw) {
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) {
    const n = a.itemSize, arr = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let j = 0; j < n; j++) arr[i * n + j] = LIRE[j](a, i);
    out.setAttribute(k, new THREE.BufferAttribute(arr, n));
  }
  if (g.index) out.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.index.array), 1));
  out.applyMatrix4(mw);
  return out;
}
// maison immobile regroupée par matériau ; toiture, porte et socle restent à part (ils bougent)
function fusionner(m) {
  const groupe = new THREE.Group();
  groupe.name = 'Maison_Fusion';
  const exclus = new Set();
  m.toiture?.traverse((o) => exclus.add(o));
  m.porte?.traverse((o) => exclus.add(o));
  for (const p of m.socle || []) exclus.add(p.o);
  m.root.updateMatrixWorld(true);
  const paquets = new Map();
  for (const p of m.parts) {
    const o = p.o;
    const mat = o.userData.mat0 || o.material;         // matériau d'origine (sans teinte d'étape)
    if (exclus.has(o) || !o.isMesh || Array.isArray(mat)) continue;
    const cle = mat.uuid + '|' + Object.keys(o.geometry.attributes).sort().join(',') + '|' + !!o.geometry.index;
    if (!paquets.has(cle)) paquets.set(cle, { mat, geos: [], objs: [] });
    const q = paquets.get(cle);
    q.geos.push(versMonde(o.geometry, o.matrixWorld)); q.objs.push(o);
  }
  m.fusionnes = new Set();
  for (const { mat, geos, objs } of paquets.values()) {
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!geo) continue;                       // attributs incompatibles : ces objets restent séparés
    const mesh = new THREE.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = objs[0].renderOrder;
    groupe.add(mesh);
    for (const o of objs) m.fusionnes.add(o);
  }
  const angles = corrigerAngles(groupe);
  console.info('maison fusionnée', { objets: m.fusionnes.size, appels: groupe.children.length, angles_corriges: angles });
  return groupe;
}

// Angles extérieurs : la face de bout d'un mur (35 cm, en plâtre intérieur) prolonge parfois la façade
// en pierre ou en enduit d'un mur voisin, dans le même plan : elle formait une bande grise à l'angle.
// Elle prend le matériau de la façade qu'elle prolonge, avec des coordonnées de texture recalées sur
// cette façade (la pierre continue sans couture). Même atlas de lumière : la lumière cuite reste juste.
function corrigerAngles(groupe) {
  const src = groupe.children.filter((m) => m.material.name === 'Enduit_Interieur');
  const cibles = groupe.children.filter((m) => /^(Pierre|Enduit)$/.test(m.material.name) && src.some((s) => s.material.lightMap === m.material.lightMap));
  if (!src.length || !cibles.length) return 0;
  const P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  function face(g, t) {        // face verticale alignée sur x ou z : plan, sens, étendue
    const idx = g.index.array, pos = g.attributes.position;
    for (let k = 0; k < 3; k++) P[k].fromBufferAttribute(pos, idx[t * 3 + k]);
    const n = e1.subVectors(P[1], P[0]).cross(e2.subVectors(P[2], P[0]));
    const L = n.length(); if (L < 1e-12) return null;
    n.divideScalar(L);
    const axe = Math.abs(n.x) > 0.98 ? 'x' : Math.abs(n.z) > 0.98 ? 'z' : null;
    if (!axe) return null;
    const hk = axe === 'x' ? 'z' : 'x';
    const hs = P.map((p) => p[hk]), ys = P.map((p) => p.y);
    return { axe, signe: Math.sign(n[axe]), c: P[0][axe], hs, ys, h0: Math.min(...hs), h1: Math.max(...hs), y0: Math.min(...ys), y1: Math.max(...ys), ii: [0, 1, 2].map((k) => idx[t * 3 + k]) };
  }
  const plans = new Map();
  const cle = (f, d = 0) => `${f.axe}${f.signe}${Math.round(f.c * 1000) + d}`;
  for (const m of cibles) {
    const g = m.geometry;
    for (let t = 0; t < g.index.count / 3; t++) {
      const f = face(g, t); if (!f) continue;
      f.m = m; f.uv = f.ii.map((i) => [g.attributes.uv.getX(i), g.attributes.uv.getY(i)]);
      const k = cle(f); if (!plans.has(k)) plans.set(k, []); plans.get(k).push(f);
    }
  }
  const M = new THREE.Matrix3(), U = new THREE.Vector3(), Vv = new THREE.Vector3();
  let n = 0;
  for (const s of src) {
    const g = s.geometry;
    const garde = [], ajouts = new Map();
    const compatible = (m) => Object.keys(m.geometry.attributes).every((k) => k in g.attributes);
    for (let t = 0; t < g.index.count / 3; t++) {
      const f = face(g, t);
      let voisin = null;
      if (f && f.h1 - f.h0 < 0.8) {
        for (const d of [-1, 0, 1]) for (const c of plans.get(cle(f, d)) || []) {
          if (voisin || Math.abs(c.c - f.c) > 0.002 || !compatible(c.m)) continue;
          const touche = Math.abs(f.h0 - c.h1) < 0.003 || Math.abs(f.h1 - c.h0) < 0.003;
          const recouvre = Math.min(f.y1, c.y1) - Math.max(f.y0, c.y0) > 0.05;
          M.set(c.hs[0], c.ys[0], 1, c.hs[1], c.ys[1], 1, c.hs[2], c.ys[2], 1);
          if (touche && recouvre && Math.abs(M.determinant()) > 1e-6) voisin = c;
        }
      }
      if (!voisin) { garde.push(...g.index.array.slice(t * 3, t * 3 + 3)); continue; }
      // texture affine sur le plan de la façade voisine : uv = a·h + b·y + c
      M.set(voisin.hs[0], voisin.ys[0], 1, voisin.hs[1], voisin.ys[1], 1, voisin.hs[2], voisin.ys[2], 1).invert();
      U.set(voisin.uv[0][0], voisin.uv[1][0], voisin.uv[2][0]).applyMatrix3(M);
      Vv.set(voisin.uv[0][1], voisin.uv[1][1], voisin.uv[2][1]).applyMatrix3(M);
      if (!ajouts.has(voisin.m)) ajouts.set(voisin.m, []);
      ajouts.get(voisin.m).push(f.ii.map((i, k) => ({ i, uv: [U.x * f.hs[k] + U.y * f.ys[k] + U.z, Vv.x * f.hs[k] + Vv.y * f.ys[k] + Vv.z] })));
      n++;
    }
    if (!ajouts.size) continue;
    g.setIndex(new THREE.BufferAttribute(Uint32Array.from(garde), 1));
    for (const [m, tris] of ajouts) {
      const gt = m.geometry, n0 = gt.attributes.position.count, add = tris.length * 3;
      const ng = new THREE.BufferGeometry();
      let ok = true;
      for (const [k, a] of Object.entries(gt.attributes)) {
        const sa = g.attributes[k]; if (!sa) { ok = false; break; }
        const arr = new Float32Array((n0 + add) * a.itemSize); arr.set(a.array.subarray(0, n0 * a.itemSize));
        let w = n0;
        for (const tr of tris) for (const v of tr) {
          for (let j = 0; j < a.itemSize; j++) arr[w * a.itemSize + j] = k === 'uv' ? v.uv[j] : sa.array[v.i * a.itemSize + j];
          w++;
        }
        ng.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize));
      }
      if (!ok) continue;
      const idx = new Uint32Array(gt.index.count + add); idx.set(gt.index.array);
      for (let j = 0; j < add; j++) idx[gt.index.count + j] = n0 + j;
      ng.setIndex(new THREE.BufferAttribute(idx, 1));
      ng.computeBoundingSphere();
      gt.dispose(); m.geometry = ng;
    }
  }
  return n;
}

export function createScene(canvas, { mobile = false, niveau }) {
  let tier = niveau.tier;
  let R = REGLAGES[tier];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: R.msaa, powerPreference: 'high-performance', stencil: false });
  // définition adaptative : on part haut, on descend par paliers si l'appareil peine
  let prMax = Math.min(window.devicePixelRatio, R.prMax);
  let pr = prMax;
  renderer.setPixelRatio(pr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  scene.background = PAPER.clone();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.08, 3200);
  camera.position.set(0, 90, 6);
  camera.lookAt(0, 0, 0);

  // ------------------------------------------------------------- nuages (sprites doux générés)
  const clouds = new THREE.Group();
  scene.add(clouds);
  function cloudTexture(seed) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const blobs = [];
    for (let i = 0; i < 22; i++) blobs.push([128 + (rnd() - 0.5) * 130, 132 + (rnd() - 0.5) * 60, 22 + rnd() * 46]);
    for (const [col, dy, k] of [['150,140,128', 10, 0.32], ['255,253,249', -4, 0.55]]) {
      for (const [x, y, r] of blobs) {
        const grd = g.createRadialGradient(x, y + dy, r * 0.15, x, y + dy, r);
        grd.addColorStop(0, `rgba(${col},${k})`); grd.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = grd; g.beginPath(); g.arc(x, y + dy, r, 0, Math.PI * 2); g.fill();
      }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const cloudTex = [cloudTexture(7), cloudTexture(91), cloudTexture(4242)];
  for (let i = 0; i < R.nuages; i++) {
    const m = new THREE.SpriteMaterial({ map: cloudTex[i % 3], transparent: true, depthWrite: false, opacity: 0.95, color: new THREE.Color().setHSL(0.09, 0.25, 0.94 + Math.random() * 0.06), toneMapped: false });
    const sp = new THREE.Sprite(m);
    const a = Math.random() * Math.PI * 2, r = 6 + Math.pow(Math.random(), 0.7) * 60;
    sp.position.set(Math.cos(a) * r, 26 + Math.random() * 40, Math.sin(a) * r);
    const sc = 26 + Math.random() * 30; sp.scale.set(sc * 1.6, sc, 1);
    sp.userData = { a, r, y: sp.position.y, v: 0.004 + Math.random() * 0.01 };
    clouds.add(sp);
  }

  // ------------------------------------------------------------- plan coupé (lignes, poché, pièces, socle)
  const plan = { group: new THREE.Group(), labels: [], n: 0 };
  scene.add(plan.group);
  const lineMat = new LineMaterial({ color: INK, linewidth: mobile ? 1.1 : 1.35, transparent: true, depthTest: true, toneMapped: false });
  const furnMat = new LineMaterial({ color: '#8d8476', linewidth: 0.9, transparent: true, toneMapped: false });
  const glassMat = new LineMaterial({ color: '#5f8288', linewidth: 1.0, transparent: true, toneMapped: false });
  const siteMat = new LineMaterial({ color: '#7d93a0', linewidth: 1.0, transparent: true, toneMapped: false, dashed: false });
  const pocheMat = new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
  async function loadPlan() {
    const d = await fetch(BASE + 'plan.json').then((r) => r.json());
    const door = new THREE.Vector2(-2.1, 7.0);
    const mk = (arr, mat, y) => {
      const segs = [];
      for (let i = 0; i < arr.length; i += 4) segs.push([arr[i], arr[i + 1], arr[i + 2], arr[i + 3]]);
      segs.sort((a, b) => door.distanceTo(new THREE.Vector2((a[0] + a[2]) / 2, (a[1] + a[3]) / 2)) - door.distanceTo(new THREE.Vector2((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)));
      const pos = new Float32Array(Math.max(1, segs.length) * 6);
      segs.forEach((s, i) => pos.set([s[0], y, s[1], s[2], y, s[3]], i * 6));
      const g = new LineSegmentsGeometry().setPositions(pos);
      const l = new LineSegments2(g, mat); l.renderOrder = 5; l.userData.n = segs.length;
      plan.group.add(l); return l;
    };
    plan.walls = mk(d.murs, lineMat, 0.03);
    plan.glass = mk(d.baies, glassMat, 0.025);
    plan.furn = mk(d.mobilier, furnMat, 0.02);
    plan.site = mk(d.socle || [], siteMat, 0.015);
    const quads = [];
    for (const l of d.poche) {
      let a = [1e9, 1e9, -1e9, -1e9];
      for (let i = 0; i < l.length; i += 2) a = [Math.min(a[0], l[i]), Math.min(a[1], l[i + 1]), Math.max(a[2], l[i]), Math.max(a[3], l[i + 1])];
      if (Math.min(a[2] - a[0], a[3] - a[1]) > 0.6) continue;
      quads.push(a[0], 0, a[1], a[2], 0, a[1], a[2], 0, a[3], a[0], 0, a[1], a[2], 0, a[3], a[0], 0, a[3]);
    }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(quads, 3));
    plan.poche = new THREE.Mesh(pg, pocheMat);
    pocheMat.side = THREE.DoubleSide;
    plan.poche.position.y = 0.028; plan.poche.renderOrder = 4;
    plan.group.add(plan.poche);
    plan.data = d;
    for (const [x, z, r] of d.arbres) {
      const pts = [];
      for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2; pts.push(x + Math.cos(a) * r, 0.04, z + Math.sin(a) * r); }
      const seg = [];
      for (let i = 0; i < 64; i += 2) seg.push(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2], pts[i * 3 + 3], pts[i * 3 + 4], pts[i * 3 + 5]);
      const l = new LineSegments2(new LineSegmentsGeometry().setPositions(seg), furnMat); l.renderOrder = 5; l.userData.n = 32;
      plan.group.add(l); (plan.trees ||= []).push(l);
    }
    return d;
  }
  const planReady = loadPlan();
  let lastDraw = 0, planOpacity = 1;
  const memo = {};
  const meme = (k, v) => { if (memo[k] === v) return true; memo[k] = v; return false; };
  function setDraw(t) {   // 0 : rien ; 1 : plan entier dessiné
    if (!plan.walls || meme('draw', t)) return;
    const w = ease(range(t, 0, 0.55)), g = ease(range(t, 0.25, 0.75)), f = ease(range(t, 0.45, 1));
    plan.walls.geometry.instanceCount = Math.ceil(plan.walls.userData.n * w);
    plan.glass.geometry.instanceCount = Math.ceil(plan.glass.userData.n * g);
    plan.furn.geometry.instanceCount = Math.ceil(plan.furn.userData.n * f);
    plan.site.geometry.instanceCount = Math.ceil(plan.site.userData.n * f);
    (plan.trees || []).forEach((l) => (l.geometry.instanceCount = Math.ceil(32 * f)));
    lastDraw = t;
    pocheMat.opacity = 0.92 * ease(range(t, 0.55, 0.95)) * planOpacity;
    state.dirty = true;
  }
  function setPlanOpacity(o) {
    if (meme('plan', o)) return;
    planOpacity = o;
    lineMat.opacity = o; glassMat.opacity = o; furnMat.opacity = o * 0.9; siteMat.opacity = o * 0.8;
    plan.group.visible = o > 0.01;
    pocheMat.opacity = 0.92 * ease(range(lastDraw, 0.55, 0.95)) * o;
    state.dirty = true;
  }

  // ------------------------------------------------------------- monde : ciel + eau (créés au chargement)
  const state = {
    maison: null, build: 1, lift: 0, ground: 0, matiere: 1, porte: 0,
    dirty: true, size: new THREE.Vector2(), interieur: false, refletVieux: true, mesure: false,
  };
  let ciel = null, eau = null;

  async function loadHouse(onProgress) {
    const tl = new THREE.TextureLoader();
    let pm = 0, pc = 0;
    const report = () => onProgress?.(pm * 0.72 + pc * 0.08);
    const cielP = Promise.all([tl.loadAsync(BASE + R.ciel), tl.loadAsync(BASE + 'ciel_bas.jpg')]).then((t) => { pc = 1; report(); return t; });
    const [m, [bande, bas]] = await Promise.all([
      chargerMaison(renderer, { onProgress: (p) => { pm = p; report(); }, aniso: R.aniso, leger: tier !== 'haut' }),
      cielP,
    ]);
    texturesCiel(bande, bas);
    ciel = creerCiel(bande, bas, PAPER);
    scene.add(ciel);
    eau = creerEau({ renderer, scene, bande, bas, niveau: m.meta.eau ?? -0.42, reglage: R, papier: PAPER });
    scene.add(eau.mesh);
    eau.taille(state.size.x * pr, state.size.y * pr);
    state.maison = m;
    m.root.visible = false;
    scene.add(m.root);
    m.socle = m.parts.filter((p) => p.kind === 'socle');
    // ordre d'apparition des meubles : pièce par pièce depuis l'entrée
    const order = ['Entree', 'Patio', 'Sejour', 'Salle_A_Manger', 'Cuisine', 'Chambre', 'Salle_De_Bain', 'Bureau'];
    const door = new THREE.Vector2(-2.1, 7);
    let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const p of m.parts) {
      const oi = order.indexOf(p.piece);
      p.delay = p.kind === 'mur' ? door.distanceTo(new THREE.Vector2(p.cx, p.cz)) / 26 * 0.14
        : p.kind === 'mobilier' ? (oi < 0 ? 0.5 : oi / order.length) * 0.16 + rnd() * 0.05
          : p.kind === 'jardin' ? rnd() * 0.1 : 0;
    }
    // maison immobile fusionnée par matériau (≈ 4 fois moins d'appels de dessin) : utilisée dès que la maison
    // est complète ; les objets séparés ne servent qu'à l'animation de construction
    m.fusion = fusionner(m);
    scene.add(m.fusion);
    m.fusion.visible = false;
    // préparation GPU pendant que le plan se dessine : textures envoyées, programmes compilés
    // (y compris les variantes du reflet), pour qu'aucun à-coup ne survienne à l'apparition de la maison
    const t0 = performance.now();
    const texs = new Set([bande, bas]);
    m.root.traverse((o) => { if (o.material) for (const mt of [].concat(o.material)) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'lightMap', 'alphaMap']) if (mt[k]) texs.add(mt[k]); });
    let i = 0;
    for (const t of texs) { renderer.initTexture(t); onProgress?.(0.8 + 0.12 * (++i / texs.size)); await new Promise((r) => setTimeout(r, 0)); }
    const t1 = performance.now();
    m.root.visible = true; m.fusion.visible = true;      // géométries fusionnées envoyées elles aussi
    const vis = [];
    m.root.traverse((o) => { if (o.isMesh && !o.visible) { vis.push(o); o.visible = true; } });
    try { await renderer.compileAsync(scene, camera); } catch { renderer.compile(scene, camera); }
    renderer.setScissorTest(true); renderer.setScissor(0, 0, 1, 1);
    renderer.render(scene, camera);
    if (eau.actif()) { camera.position.set(0, 12, 30); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); eau.reflet(camera, [clouds]); }
    renderer.setScissorTest(false);
    for (const o of vis) o.visible = false;
    m.root.visible = false; m.fusion.visible = false;
    onProgress?.(1);
    console.info('maison prête', { niveau: tier, textures: texs.size, envoi_ms: Math.round(t1 - t0), compilation_ms: Math.round(performance.now() - t1) });
    state.dirty = true;
    return m;
  }

  function setBuild(t) {    // 0 : plan nu (sols) ; 1 : maison complète
    state.build = t;
    const m = state.maison; if (!m || meme('build', t)) return;
    // maison complète : la version fusionnée remplace les objets séparés
    const complet = t >= 0.999 && !!m.fusion;
    if (m.fusion) m.fusion.visible = complet && m.root.visible;
    for (const p of m.parts) {
      const { o } = p;
      if (complet && m.fusionnes.has(o)) { o.visible = false; continue; }
      let k = 1;
      switch (p.kind) {
        case 'mur': k = easeOut(range(t, 0.02 + p.delay, 0.2 + p.delay)); break;
        case 'baie': k = easeOut(range(t, 0.36, 0.5)); break;
        case 'mobilier': k = easeOut(range(t, 0.5 + p.delay, 0.6 + p.delay)); break;
        case 'jardin': k = easeOut(range(t, 0.52 + p.delay, 0.68 + p.delay)); break;
        case 'sol': k = t > 0.015 ? 1 : 0; break;
        default: k = 1;
      }
      if (p.kind === 'toit' || p.kind === 'socle') continue;
      if (p.kind === 'sol') { o.visible = k > 0; continue; }
      o.visible = k > 0.002;
      if (!o.visible) continue;
      if (p.kind === 'mobilier') {
        const s = 0.7 + 0.3 * k;
        o.scale.set(p.scale0.x * s, p.scale0.y * s, p.scale0.z * s);
        o.position.set(p.pos0.x, p.pos0.y + (1 - k) * 1.4, p.pos0.z);
      } else if (p.kind === 'mur' || p.kind === 'baie' || p.kind === 'jardin') {
        o.scale.y = p.scale0.y * k;
        o.position.y = p.base + (p.pos0.y - p.base) * k;
      }
    }
    const r = easeOut(range(t, 0.78, 1));
    if (m.toiture) { m.toiture.visible = r > 0.001; m.toiture.position.y = (1 - r) * 9 + state.lift * 7.5; }
    state.dirty = true;
  }
  // étapes du plan : teinte des ouvertures (verre compris) et de l'aménagement pendant leur apparition
  const BLANC = new THREE.Color('#ffffff'), BLEU_VERRE = new THREE.Color('#7fb0c2');
  function setTeintes(baie, mobilier) {
    if (meme('teintes', baie + ':' + mobilier)) return;
    teintes.baie.value = baie; teintes.mobilier.value = mobilier;
    const v = state.maison?.verre;
    if (v) { v.opacity = 0.1 + 0.42 * baie; v.color.copy(BLANC).lerp(BLEU_VERRE, baie); }
    state.dirty = true;
  }
  function setFinition(nom) { const f = appliquerFinition(state.maison, nom); state.dirty = true; state.refletVieux = true; return f; }
  function setLift(l) { if (meme('lift', l)) return; state.lift = l; if (state.maison?.toiture) state.maison.toiture.position.y = (1 - easeOut(range(state.build, 0.78, 1))) * 9 + l * 7.5; state.dirty = true; }
  // balayage maquette blanche -> matière : x de 0 (tout blanc) à 1 (tout en matière) ; ligne : front lumineux
  function setMatiere(x, line = 0) { if (meme('mat', x + ':' + line)) return; state.matiere = x; reveal.sweep.value = lerp(-16, 16, x); reveal.line.value = line; state.dirty = true; }
  // la porte d'entrée pivote (0 fermée, 1 ouverte à 82°) autour de son axe, côté gauche
  const pivot = new THREE.Vector3(-2.36, 0, 6.865);
  function setPorte(t) {
    if (meme('porte', t)) return;
    state.porte = t;
    const m = state.maison; const o = m?.porte; if (!o) return;
    // la porte (chêne + poignée laiton) est un groupe glTF : on fait pivoter le groupe entier
    if (!o.userData.pos0) { o.userData.pos0 = o.position.clone(); o.userData.rotY0 = o.rotation.y; }
    const p = { pos0: o.userData.pos0, rot0: { y: o.userData.rotY0 } };
    const a = ease(t) * THREE.MathUtils.degToRad(82);
    const dx = p.pos0.x - pivot.x, dz = p.pos0.z - pivot.z;
    o.rotation.y = p.rot0.y + a;
    o.position.x = pivot.x + dx * Math.cos(a) + dz * Math.sin(a);
    o.position.z = pivot.z - dx * Math.sin(a) + dz * Math.cos(a);
    state.dirty = true;
  }
  function setGround(g) {   // 0 : papier (plan) ; 1 : le monde (ciel et eau)
    if (meme('ground', g)) return;
    state.ground = g;
    if (ciel) ciel.material.uniforms.uFade.value = g;
    eau?.setFade(g);
    const m = state.maison;
    if (m?.socle) for (const p of m.socle) {           // le socle et les pas émergent de l'eau
      const k = easeOut(range(g, 0.15, 0.85));
      p.o.visible = k > 0.001 && m.root.visible;
      p.o.position.y = p.pos0.y - (1 - k) * 0.9;
    }
    state.dirty = true;
  }
  function setClouds(c, t = 0) {   // c : 1 nuages présents, 0 dissipés
    if (c === 0 && meme('nuages', 0)) return;
    if (c !== 0) memo.nuages = c;
    clouds.visible = c > 0.01;
    for (const sp of clouds.children) {
      const u = sp.userData;
      const r = u.r * (1 + (1 - c) * 1.8);
      const a = u.a + t * u.v;
      sp.position.set(Math.cos(a) * r, u.y + (1 - c) * 8, Math.sin(a) * r);
      sp.material.opacity = 0.95 * c;
    }
    state.dirty = true;
  }
  function setExposure(e) { if (meme('expo', e)) return; renderer.toneMappingExposure = e; expoRT.value = e; state.dirty = true; }

  // ------------------------------------------------------------- caméra
  const cam = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 34 };
  function setCamera(pos, tgt, fov = 34) {
    cam.pos.copy(pos); cam.tgt.copy(tgt); cam.fov = fov;
    camera.position.copy(pos); camera.lookAt(tgt);
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    const inside = pos.x > EMPREINTE[0] && pos.x < EMPREINTE[2] && pos.z > EMPREINTE[1] && pos.z < EMPREINTE[3] && pos.y < 3.4;
    if (!inside) state.refletVieux = true;
    state.interieur = inside;
    state.dirty = true;
  }

  // ------------------------------------------------------------- étiquettes et repères projetés (DOM)
  const labelsEl = document.getElementById('plan-labels');
  let labelEls = [];
  // sur téléphone, le plan est petit : noms courts pour que les étiquettes ne se chevauchent pas
  const COURT = { 'Salle de bain': 'Bain', 'Salle à manger': 'Repas' };
  planReady.then((d) => {
    labelEls = d.pieces.map((p) => {
      const el = document.createElement('span');
      el.innerHTML = `${mobile ? COURT[p.nom] || p.nom : p.nom}<small>${String(p.m2).replace('.', ',')} m²</small>`;
      labelsEl.appendChild(el);
      return { el, v: new THREE.Vector3(p.x, 0.1, p.z) };
    });
  });
  let labelsOn = false;
  function showLabels(on) { if (on !== labelsOn) { labelsOn = on; labelsEl.classList.toggle('show', on); } }
  const tmp = new THREE.Vector3();
  // projection d'un point du monde en pixels écran ; null si derrière la caméra
  function project(v, out = {}) {
    tmp.copy(v).applyMatrix4(camera.matrixWorldInverse);
    if (tmp.z > -0.05) return null;
    tmp.applyMatrix4(camera.projectionMatrix);
    out.x = (tmp.x + 1) / 2 * state.size.x; out.y = (1 - tmp.y) / 2 * state.size.y; out.d = -tmp.z;
    return out;
  }
  const projecteurs = new Set();
  function placeLabels() {
    if (labelsOn) for (const l of labelEls) {
      tmp.copy(l.v).project(camera);
      l.el.style.transform = `translate(${((tmp.x + 1) / 2 * state.size.x).toFixed(1)}px, ${((1 - tmp.y) / 2 * state.size.y).toFixed(1)}px) translate(-50%, -50%)`;
    }
    for (const f of projecteurs) f();
  }

  // ------------------------------------------------------------- boucle
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    state.size.set(w, h);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    for (const m of [lineMat, furnMat, glassMat, siteMat]) m.resolution.set(w, h);
    eau?.taille(w * pr, h * pr);
    state.dirty = true;
  }
  window.addEventListener('resize', resize);
  resize();

  function baisserNiveau() {
    const i = ORDRE.indexOf(tier);
    if (i < 0 || i >= ORDRE.length - 1) return false;
    tier = ORDRE[i + 1]; R = REGLAGES[tier];
    prMax = Math.min(window.devicePixelRatio, R.prMax);
    pr = Math.min(pr, prMax); renderer.setPixelRatio(pr);
    eau?.setEchelle(R.reflet, state.size.x * pr, state.size.y * pr);
    console.info('niveau abaissé :', tier);
    resize();
    return true;
  }

  let running = true, raf = 0, last = 0, lastAdapt = 0, lastEau = 0, lent = 0, lastReflet = 0;
  const frameTimes = [];
  const animerEau = () => R.ondes && tier === 'haut' && state.ground > 0.5 && !state.interieur && eau && !document.hidden;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!running) return;
    for (const f of tickers) f(now);
    let eauSeule = false;
    if (animerEau() && now - lastEau > 33) {
      lastEau = now; eau.setTemps(now / 1000);
      cielRot.value = (now / 1000) / 2400;          // les nuages dérivent d'environ 0,15° par seconde
      if (!state.dirty) eauSeule = true;
      if (now - lastReflet > 400) state.refletCiel = true;   // le reflet suit le ciel, sans le recalculer à chaque image
    }
    if (!state.dirty && !eauSeule) return;
    const camBouge = state.dirty;
    state.dirty = false;
    if (eau) {
      // à l'intérieur, l'eau ne se voit que par les fenêtres : reflet du ciel seul, rien à recalculer
      eau.setModeRT(!state.interieur);
      if ((camBouge || state.refletCiel) && eau.actif() && state.ground > 0.02 && !state.interieur) {
        lastReflet = now;
        eau.reflet(camera, [clouds, plan.group]);
      }
    }
    state.refletCiel = false;
    renderer.render(scene, camera);
    placeLabels();
    const dt = now - last;
    if (state.mesure && last && dt < 150 && camBouge) {   // images consécutives seulement (pas les pauses sans rendu)
      frameTimes.push(dt); if (frameTimes.length > 40) frameTimes.shift();
      if (frameTimes.length === 40 && now - lastAdapt > 1500) {
        const avg = frameTimes.reduce((a, b) => a + b, 0) / 40;
        let next = avg > 22 ? Math.max(R.prMin, pr - 0.25) : avg < 12 ? Math.min(prMax, pr + 0.25) : pr;
        if (avg > 30 && pr <= R.prMin + 0.01) { if (++lent >= 2 && baisserNiveau()) { lent = 0; next = pr; } } else lent = 0;
        if (next !== pr) { pr = next; renderer.setPixelRatio(pr); resize(); frameTimes.length = 0; }
        lastAdapt = now;
      }
    }
    last = now;
  }
  const tickers = new Set();
  raf = requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) state.dirty = true; });

  return {
    renderer, scene, camera, state, plan, planReady, loadHouse, project,
    setBuild, setLift, setMatiere, setGround, setClouds, setCamera, setDraw, setPlanOpacity, showLabels, setPorte, setExposure,
    setTeintes, setFinition,
    showHouse(v) {
      const m = state.maison;
      if (m) { m.root.visible = v; if (m.fusion) m.fusion.visible = false; }
      delete memo.ground; delete memo.build;
      setGround(state.ground); setBuild(state.build);
      state.dirty = true;
    },
    invalidate() { state.dirty = true; },
    addTicker(f) { tickers.add(f); return () => tickers.delete(f); },
    addProjecteur(f) { projecteurs.add(f); return () => projecteurs.delete(f); },
    setRunning(v) { running = v; if (v) state.dirty = true; last = 0; },
    pixelRatio: () => pr,
    niveau: () => tier,
    fps() { if (frameTimes.length < 10) return 0; const a = frameTimes.reduce((x, y) => x + y, 0) / frameTimes.length; return Math.round(1000 / a); },
  };
}
