// Scène 3D principale : ouverture (nuages + plan qui se dessine), extérieur au défilement,
// plan qui se construit, maquette. Une seule caméra, un seul rendu, pas de lumière dynamique.
import * as THREE from 'three';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { chargerMaison, reveal, BASE } from './maison.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const range = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (x) => x * x * (3 - 2 * x);
const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const lerp = (a, b, t) => a + (b - a) * t;
const PAPER = new THREE.Color('#efe9df');
const INK = '#26231f';

export function createScene(canvas, { mobile = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  // définition adaptative : on part haut, on descend par paliers si l'appareil peine (jamais sous 1)
  const prMax = Math.min(window.devicePixelRatio, mobile ? 1.5 : 1.75);
  let pr = prMax;
  renderer.setPixelRatio(pr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  scene.background = PAPER.clone();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 900);
  camera.position.set(0, 90, 6);
  camera.lookAt(0, 0, 0);

  // ------------------------------------------------------------- papier (fond du dessin)
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshBasicMaterial({ color: PAPER, transparent: true, depthWrite: true, toneMapped: false }));
  paper.rotation.x = -Math.PI / 2; paper.position.y = -0.045; paper.renderOrder = -2;
  scene.add(paper);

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
    // ombre propre (dessous, gris chaud) puis volume éclairé (dessus, blanc)
    for (const [pass, col, dy, k] of [[0, '150,140,128', 10, 0.32], [1, '255,253,249', -4, 0.55]]) {
      for (const [x, y, r] of blobs) {
        const grd = g.createRadialGradient(x, y + dy, r * 0.15, x, y + dy, r);
        grd.addColorStop(0, `rgba(${col},${k})`); grd.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = grd; g.beginPath(); g.arc(x, y + dy, r, 0, Math.PI * 2); g.fill();
      }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const cloudTex = [cloudTexture(7), cloudTexture(91), cloudTexture(4242)];
  for (let i = 0; i < (mobile ? 40 : 64); i++) {
    const m = new THREE.SpriteMaterial({ map: cloudTex[i % 3], transparent: true, depthWrite: false, opacity: 0.95, color: new THREE.Color().setHSL(0.09, 0.25, 0.94 + Math.random() * 0.06), toneMapped: false });
    const sp = new THREE.Sprite(m);
    const a = Math.random() * Math.PI * 2, r = 6 + Math.pow(Math.random(), 0.7) * 60;
    sp.position.set(Math.cos(a) * r, 26 + Math.random() * 40, Math.sin(a) * r);
    const sc = 26 + Math.random() * 30; sp.scale.set(sc * 1.6, sc, 1);
    sp.userData = { a, r, y: sp.position.y, v: 0.004 + Math.random() * 0.01 };
    clouds.add(sp);
  }

  // ------------------------------------------------------------- plan coupé (lignes, poché, pièces)
  const plan = { group: new THREE.Group(), lines: null, poche: null, labels: [], n: 0 };
  scene.add(plan.group);
  const lineMat = new LineMaterial({ color: INK, linewidth: mobile ? 1.1 : 1.35, transparent: true, depthTest: true, toneMapped: false });
  const furnMat = new LineMaterial({ color: '#8d8476', linewidth: 0.9, transparent: true, toneMapped: false });
  const glassMat = new LineMaterial({ color: '#5f8288', linewidth: 1.0, transparent: true, toneMapped: false });
  const pocheMat = new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
  async function loadPlan() {
    const d = await fetch(BASE + 'plan.json').then((r) => r.json());
    const door = new THREE.Vector2(-2.1, 7.0);
    const mk = (arr, mat, y) => {
      const segs = [];
      for (let i = 0; i < arr.length; i += 4) segs.push([arr[i], arr[i + 1], arr[i + 2], arr[i + 3]]);
      segs.sort((a, b) => door.distanceTo(new THREE.Vector2((a[0] + a[2]) / 2, (a[1] + a[3]) / 2)) - door.distanceTo(new THREE.Vector2((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)));
      const pos = new Float32Array(segs.length * 6);
      segs.forEach((s, i) => pos.set([s[0], y, s[1], s[2], y, s[3]], i * 6));
      const g = new LineSegmentsGeometry().setPositions(pos);
      const l = new LineSegments2(g, mat); l.renderOrder = 5; l.userData.n = segs.length;
      plan.group.add(l); return l;
    };
    plan.walls = mk(d.murs, lineMat, 0.03);
    plan.glass = mk(d.baies, glassMat, 0.025);
    plan.furn = mk(d.mobilier, furnMat, 0.02);
    // poché : chaque tronçon de mur coupé est un rectangle (murs orthogonaux) -> remplissage noir
    const quads = [];
    for (const l of d.poche) {
      let a = [1e9, 1e9, -1e9, -1e9];
      for (let i = 0; i < l.length; i += 2) a = [Math.min(a[0], l[i]), Math.min(a[1], l[i + 1]), Math.max(a[2], l[i]), Math.max(a[3], l[i + 1])];
      if (Math.min(a[2] - a[0], a[3] - a[1]) > 0.6) continue;     // pas les formes pleines (jardinière ronde)
      quads.push(a[0], 0, a[1], a[2], 0, a[1], a[2], 0, a[3], a[0], 0, a[1], a[2], 0, a[3], a[0], 0, a[3]);
    }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(quads, 3));
    plan.poche = new THREE.Mesh(pg, pocheMat);
    pocheMat.side = THREE.DoubleSide;
    plan.poche.position.y = 0.028; plan.poche.renderOrder = 4;
    plan.group.add(plan.poche);
    plan.pieces = d.pieces;
    plan.arbres = d.arbres;
    // arbres : cercles pointillés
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
  function setDraw(t) {   // 0 : rien ; 1 : plan entier dessiné
    if (!plan.walls) return;
    const w = ease(range(t, 0, 0.55)), g = ease(range(t, 0.25, 0.75)), f = ease(range(t, 0.45, 1));
    plan.walls.geometry.instanceCount = Math.ceil(plan.walls.userData.n * w);
    plan.glass.geometry.instanceCount = Math.ceil(plan.glass.userData.n * g);
    plan.furn.geometry.instanceCount = Math.ceil(plan.furn.userData.n * f);
    (plan.trees || []).forEach((l) => (l.geometry.instanceCount = Math.ceil(32 * f)));
    lastDraw = t;
    pocheMat.opacity = 0.92 * ease(range(t, 0.55, 0.95)) * planOpacity;
  }
  let lastDraw = 0;
  let planOpacity = 1;
  function setPlanOpacity(o) {
    planOpacity = o;
    lineMat.opacity = o; glassMat.opacity = o; furnMat.opacity = o * 0.9;
    plan.group.visible = o > 0.01;
    pocheMat.opacity = 0.92 * ease(range(lastDraw, 0.55, 0.95)) * o;
  }

  // ------------------------------------------------------------- maison
  const state = {
    maison: null, sky: null, build: 1, lift: 0, ground: 0, matiere: 1, draw: 0,
    dirty: true, size: new THREE.Vector2(),
  };
  async function loadHouse(onProgress) {
    const m = await chargerMaison(renderer, { onProgress: (p) => onProgress?.(p * 0.8) });
    state.maison = m;
    m.root.visible = false;
    scene.add(m.root);
    const sky = new GroundedSkybox(m.skyTex, 5.5, 260, mobile ? 48 : 96);
    sky.position.y = 5.5 - 0.07;
    sky.material.toneMapped = false; sky.material.transparent = true; sky.material.opacity = 0; sky.material.depthWrite = false;
    sky.renderOrder = -3; sky.visible = false;
    scene.add(sky); state.sky = sky;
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
    // préparation GPU pendant que le plan se dessine : envoi des textures puis compilation des shaders,
    // pour qu'aucun à-coup ne survienne quand la maison apparaît
    const t0 = performance.now();
    const texs = new Set([m.skyTex]);
    m.root.traverse((o) => { if (o.material) for (const mt of [].concat(o.material)) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'lightMap', 'alphaMap']) if (mt[k]) texs.add(mt[k]); });
    let i = 0;
    for (const t of texs) { renderer.initTexture(t); onProgress?.(0.8 + 0.15 * (++i / texs.size)); await new Promise((r) => setTimeout(r, 0)); }
    const t1 = performance.now();
    m.root.visible = true; sky.visible = true;
    const vis = [];
    m.root.traverse((o) => { if (o.isMesh && !o.visible) { vis.push(o); o.visible = true; } });
    try { await renderer.compileAsync(scene, camera); } catch { renderer.compile(scene, camera); }
    // un premier rendu hors écran (minuscule) termine la préparation des programmes
    const size = renderer.getSize(new THREE.Vector2());
    renderer.setScissorTest(true); renderer.setScissor(0, 0, 1, 1); renderer.render(scene, camera); renderer.setScissorTest(false);
    for (const o of vis) o.visible = false;
    m.root.visible = false; sky.visible = false;
    console.info('maison prête', { textures: texs.size, envoi_ms: Math.round(t1 - t0), compilation_ms: Math.round(performance.now() - t1) });
    state.dirty = true;
    return m;
  }

  function setBuild(t) {    // 0 : plan nu (sols) ; 1 : maison complète
    state.build = t;
    const m = state.maison; if (!m) return;
    for (const p of m.parts) {
      const { o } = p;
      let k = 1;
      switch (p.kind) {
        case 'mur': k = easeOut(range(t, 0.02 + p.delay, 0.2 + p.delay)); break;
        case 'baie': k = easeOut(range(t, 0.36, 0.5)); break;
        case 'mobilier': k = easeOut(range(t, 0.5 + p.delay, 0.6 + p.delay)); break;
        case 'jardin': k = easeOut(range(t, 0.52 + p.delay, 0.68 + p.delay)); break;
        case 'toit': k = 1; break;
        case 'sol': k = t > 0.015 ? 1 : 0; break;
        default: k = 1;
      }
      if (p.kind === 'toit') continue;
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
  function setLift(l) { state.lift = l; if (state.maison?.toiture) state.maison.toiture.position.y = (1 - easeOut(range(state.build, 0.78, 1))) * 9 + l * 7.5; state.dirty = true; }
  function setMatiere(x) { state.matiere = x; reveal.sweep.value = lerp(-24, 26, x); state.dirty = true; }
  function setGround(g) {   // 0 : papier ; 1 : site réel (ciel photographique + terrain)
    state.ground = g;
    paper.material.opacity = 1 - g;
    paper.visible = g < 0.999;
    if (state.sky) { state.sky.visible = g > 0.001; state.sky.material.opacity = g; }
    if (state.maison) for (const mt of state.maison.lmMaterials) if (mt.transparent && mt.vertexColors) mt.opacity = g;
    scene.background = g > 0.999 ? null : PAPER;
    state.dirty = true;
  }
  function setClouds(c, t = 0) {   // c : 1 nuages présents, 0 dissipés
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

  // ------------------------------------------------------------- caméra
  const cam = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 34 };
  function setCamera(pos, tgt, fov = 34) {
    cam.pos.copy(pos); cam.tgt.copy(tgt); cam.fov = fov;
    camera.position.copy(pos); camera.lookAt(tgt);
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    state.dirty = true;
  }

  // ------------------------------------------------------------- étiquettes des pièces (DOM)
  const labelsEl = document.getElementById('plan-labels');
  let labelEls = [];
  planReady.then((d) => {
    labelEls = d.pieces.map((p) => {
      const el = document.createElement('span');
      el.innerHTML = `${p.nom}<small>${String(p.m2).replace('.', ',')} m²</small>`;
      labelsEl.appendChild(el);
      return { el, v: new THREE.Vector3(p.x, 0.1, p.z) };
    });
  });
  let labelsOn = false;
  function showLabels(on) { if (on !== labelsOn) { labelsOn = on; labelsEl.classList.toggle('show', on); } }
  const tmp = new THREE.Vector3();
  function placeLabels() {
    if (!labelsOn) return;
    for (const l of labelEls) {
      tmp.copy(l.v).project(camera);
      l.el.style.left = ((tmp.x + 1) / 2 * state.size.x) + 'px';
      l.el.style.top = ((1 - tmp.y) / 2 * state.size.y) + 'px';
    }
  }

  // ------------------------------------------------------------- boucle
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    state.size.set(w, h);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    for (const m of [lineMat, furnMat, glassMat]) m.resolution.set(w, h);
    state.dirty = true;
  }
  window.addEventListener('resize', resize);
  resize();

  let running = true, raf = 0, last = 0, lastAdapt = 0;
  const frameTimes = [];
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!running) return;
    for (const f of tickers) f(now);
    if (!state.dirty) return;
    state.dirty = false;
    renderer.render(scene, camera);
    placeLabels();
    const dt = now - last;
    if (last && dt < 120) {   // images consécutives seulement (pas les pauses sans rendu)
      frameTimes.push(dt); if (frameTimes.length > 40) frameTimes.shift();
      if (frameTimes.length === 40 && now - lastAdapt > 1500) {
        const avg = frameTimes.reduce((a, b) => a + b, 0) / 40;
        const next = avg > 21 ? Math.max(1, pr - 0.25) : avg < 11 ? Math.min(prMax, pr + 0.25) : pr;
        if (next !== pr) { pr = next; renderer.setPixelRatio(pr); resize(); frameTimes.length = 0; }
        lastAdapt = now;
      }
    }
    last = now;
  }
  const tickers = new Set();
  raf = requestAnimationFrame(frame);

  return {
    renderer, scene, camera, state, plan, planReady, loadHouse,
    setBuild, setLift, setMatiere, setGround, setClouds, setCamera, setDraw, setPlanOpacity, showLabels,
    showHouse(v) { if (state.maison) state.maison.root.visible = v; state.dirty = true; },
    invalidate() { state.dirty = true; },
    addTicker(f) { tickers.add(f); return () => tickers.delete(f); },
    setRunning(v) { running = v; if (v) state.dirty = true; last = 0; },
    pixelRatio: () => pr,
    fps() { if (frameTimes.length < 10) return 0; const a = frameTimes.reduce((x, y) => x + y, 0) / frameTimes.length; return Math.round(1000 / a); },
  };
}
