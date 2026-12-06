// Scène 3D principale : ouverture (nuages + plan qui se dessine), la maison posée sur l'eau,
// plan qui se construit, matière, visite intérieure. Une seule caméra, un seul rendu, lumière précalculée.
// Le rendu n'est recalculé que lorsque quelque chose change (et l'eau ondule doucement au niveau haut).
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { chargerMaison, chargerTexture, reveal, BASE, expoRT, teintes, relight, meubles, vide, chargerVide, rebondsVide, ouvert } from './maison.js';
import { creerCiel, creerEau, texturesCiel, cielRot, cielGrade, preparerRides } from './eau.js';
import * as SOLEIL from './soleil.js';
import { REGLAGES, ORDRE } from './qualite.js';
import { creerRayons } from './rayons.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const range = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (x) => x * x * (3 - 2 * x);
const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const lerp = (a, b, t) => a + (b - a) * t;
export const PAPER = new THREE.Color('#efe9df');
const INK = '#26231f';
// Chaîne de couleur : le moteur ne développe ni n'encode rien (sortie « linéaire » brute) ; chaque matériau
// écrit directement des couleurs d'affichage. Les couleurs unies hors maison sont donc données « brutes ».
const brut = (hex) => new THREE.Color(hex).convertLinearToSRGB();
const EMPREINTE = [-9.2, -7.2, 9.2, 7.2];     // emprise de la maison (x0, z0, x1, z1) en repère three
const CALQUE_PRE = 3;                           // objets opaques de la maison, pour la pré-passe de profondeur

// copie d'une géométrie en flottants, en repère monde (les attributs quantifiés du GLB sont dénormalisés)
const LIRE = [(a, i) => a.getX(i), (a, i) => a.getY(i), (a, i) => a.getZ(i), (a, i) => a.getW(i)];
// dénormalisation (même règle que three) : entiers non signés / max, signés / max bornés à -1
const ECHELLE = new Map([[Uint8Array, 255], [Uint16Array, 65535], [Uint32Array, 4294967295], [Int8Array, -127], [Int16Array, -32767], [Int32Array, -2147483647]]);
function versMonde(g, mw) {
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) {
    const n = a.itemSize, arr = new Float32Array(a.count * n);
    const src = a.array, e = a.normalized ? ECHELLE.get(src.constructor) : 1;
    // cas courant (attribut simple) : copie directe du tableau, sans un appel de fonction par valeur
    if (!a.isInterleavedBufferAttribute && src.length === arr.length && e) {
      if (e === 1) arr.set(src);
      else if (e > 0) for (let i = 0; i < arr.length; i++) arr[i] = src[i] / e;
      else for (let i = 0; i < arr.length; i++) arr[i] = Math.max(src[i] / -e, -1);
    } else for (let i = 0; i < a.count; i++) for (let j = 0; j < n; j++) arr[i * n + j] = LIRE[j](a, i);
    out.setAttribute(k, new THREE.BufferAttribute(arr, n));
  }
  if (g.index) out.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.index.array), 1));
  out.applyMatrix4(mw);
  return out;
}
// maison immobile regroupée par matériau ; toiture, porte et socle restent à part (ils bougent) ;
// le mobilier forme un second groupe (il peut s'effacer pendant la visite)
async function fusionner(m, souffle) {
  // découpé en tranches de 8 ms au plus : le plan de l'ouverture se dessine pendant ce temps
  let tranche = performance.now();
  const peutEtre = async () => { if (performance.now() - tranche > 8) { await souffle(); tranche = performance.now(); } };
  const groupe = new THREE.Group();
  groupe.name = 'Maison_Fusion';
  const groupeMeubles = new THREE.Group();
  groupeMeubles.name = 'Mobilier_Fusion';
  const exclus = new Set();
  m.toiture?.traverse((o) => exclus.add(o));
  m.porte?.traverse((o) => exclus.add(o));
  for (const p of m.socle || []) exclus.add(p.o);
  m.root.updateMatrixWorld(true);
  const paquets = new Map();
  for (const p of m.parts) {
    const o = p.o;
    let mat = o.userData.mat0 || o.material;           // matériau d'origine (sans teinte d'étape)
    if (exclus.has(o) || !o.isMesh || Array.isArray(mat)) continue;
    const meuble = p.kind === 'mobilier' && !!m.copieMeuble;
    if (meuble) mat = m.copieMeuble(mat);
    const cle = mat.uuid + '|' + Object.keys(o.geometry.attributes).sort().join(',') + '|' + !!o.geometry.index;
    if (!paquets.has(cle)) paquets.set(cle, { mat, geos: [], objs: [], meuble });
    const q = paquets.get(cle);
    q.geos.push(versMonde(o.geometry, o.matrixWorld)); q.objs.push(o);
    await peutEtre();
  }
  m.fusionnes = new Set();
  for (const { mat, geos, objs, meuble } of paquets.values()) {
    await peutEtre();
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!geo) continue;                       // attributs incompatibles : ces objets restent séparés
    const mesh = new THREE.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = objs[0].renderOrder;
    (meuble ? groupeMeubles : groupe).add(mesh);
    for (const o of objs) m.fusionnes.add(o);
  }
  await peutEtre();
  const angles = corrigerAngles(groupe);
  console.info('maison fusionnée', { objets: m.fusionnes.size, appels: groupe.children.length + groupeMeubles.children.length, mobilier: groupeMeubles.children.length, angles_corriges: angles });
  m.fusionMeubles = groupeMeubles;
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
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: R.msaa && !niveau.logiciel, powerPreference: 'high-performance', stencil: false });
  // définition adaptative : on part haut, on descend par paliers si l'appareil peine.
  // Téléphone : jusqu'à 2 (écran net), jamais sous 1 (en dessous, image floue et crénelée).
  const plafond = () => niveau.mobile ? Math.max(R.prMax, 2) : R.prMax;
  const plancher = () => niveau.mobile ? Math.max(1, R.prMin) : R.prMin;
  let prMax = Math.min(window.devicePixelRatio, plafond());
  let pr = prMax;
  renderer.setPixelRatio(pr);
  // le moteur ne développe ni n'encode : chaque matériau le fait (même programme pour la vue et le reflet)
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  // vérification des shaders (journaux de compilation) : quatre allers-retours synchrones vers le GPU par
  // programme au premier affichage ; seulement avec ?verif (tests de compatibilité Direct3D)
  renderer.debug.checkShaderErrors = /[?&]verif/.test(location.search);
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  scene.background = brut('#efe9df');
  scene.matrixWorldAutoUpdate = false;       // mis à jour une fois par image dans frame() (3 rendus sinon)
  scene.matrixAutoUpdate = false;
  const camera = new THREE.PerspectiveCamera(34, 1, 0.08, 3200);
  camera.position.set(0, 90, 6);
  camera.lookAt(0, 0, 0);

  // ------------------------------------------------------------- soleil temps réel (lumière réglable)
  // ombres calculées seulement quand le soleil ou la maison bougent ; cadre d'ombre ajusté à l'emprise
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // filtre des ombres sans bruit : three.js fait tourner ses 5 lectures d'un bruit propre à chaque pixel, prévu
  // pour un lissage d'une image à l'autre que ce rendu n'a pas ; le tramage reste fixé à l'écran et « nage » sur
  // les bords d'ombre dès que l'on bouge. Ici : lectures fixes (tente 3 × 3 ; 2 × 2 sur téléphone, moins qu'avant)
  {
    const ch = THREE.ShaderChunk.shadowmap_pars_fragment;
    const debut = ch.indexOf('float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;');
    const finCh = ch.indexOf(') * 0.2;', debut);
    if (debut > 0 && finCh > debut) {
      const fixe = niveau.mobile
        ? `vec2 pas = texelSize * max( 0.75, shadowRadius * 0.45 );
				shadow = 0.25 * (
					texture( shadowMap, vec3( shadowCoord.xy + vec2( -pas.x, -pas.y ), shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vec2( pas.x, -pas.y ), shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vec2( -pas.x, pas.y ), shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vec2( pas.x, pas.y ), shadowCoord.z ) ) );`
        : `vec2 pas = texelSize * max( 1.0, shadowRadius * 0.6 );
				shadow = 0.0;
				for ( int i = -1; i <= 1; i ++ ) for ( int j = -1; j <= 1; j ++ ) {
					float w = ( i == 0 ? 2.0 : 1.0 ) * ( j == 0 ? 2.0 : 1.0 );
					shadow += w * texture( shadowMap, vec3( shadowCoord.xy + vec2( float( i ), float( j ) ) * pas, shadowCoord.z ) );
				}
				shadow /= 16.0;`;
      THREE.ShaderChunk.shadowmap_pars_fragment = ch.slice(0, debut) + fixe + ch.slice(finCh + ') * 0.2;'.length);
    } else console.warn('filtre des ombres : code de three.js inattendu, filtre d\'origine conservé');
  }
  renderer.shadowMap.autoUpdate = false;
  const soleil = new THREE.DirectionalLight(0xffffff, 1);
  soleil.name = 'Soleil';
  soleil.castShadow = true;
  const tailleOmbre = niveau.mobile || tier === 'bas' ? 1536 : 2048;
  soleil.shadow.mapSize.set(tailleOmbre, tailleOmbre);
  soleil.shadow.radius = niveau.mobile ? 1.6 : 2.4;
  soleil.shadow.bias = -0.0002;
  soleil.shadow.normalBias = 0.022;
  // plan proche adaptatif : la précision de la profondeur dépend surtout de « near ». Vue d'avion ou maquette,
  // il recule avec la distance à la maison (sinon des surfaces voisines se disputent les pixels et scintillent)
  const BOITE_PROCHE = new THREE.Box3(new THREE.Vector3(-16, -0.6, -12), new THREE.Vector3(16, 20, 24));
  function ajusterNear() {
    const p = camera.position;
    const n = THREE.MathUtils.clamp(Math.min(BOITE_PROCHE.distanceToPoint(p) * 0.45, (p.y + 0.42) * 0.4), 0.06, 2.5);
    if (Math.abs(n - camera.near) > camera.near * 0.08) { camera.near = n; camera.updateProjectionMatrix(); }
  }
  const BOITE_OMBRE = new THREE.Box3(new THREE.Vector3(-10.7, -0.5, -8.7), new THREE.Vector3(10.7, 6.2, 13.4));
  const coins = Array.from({ length: 8 }, () => new THREE.Vector3());
  const centreOmbre = BOITE_OMBRE.getCenter(new THREE.Vector3());
  let ombresDues = true, derniereOmbre = 0, dernierToit = -1e9;   // toit en mouvement : ombres à chaque image (sinon elles sautent)
  const soleilEtat = { dir: new THREE.Vector3(), hauteur: 27, azimut: 158, lum: new THREE.Color() };
  let rayons = null, tPous = 0, lastPous = 0, planDonnees = null;   // rayons de soleil et poussière (intérieur)
  function cadrerOmbre(dir) {
    soleil.target.position.copy(centreOmbre);
    soleil.position.copy(centreOmbre).addScaledVector(dir, 40);
    soleil.updateMatrixWorld(); soleil.target.updateMatrixWorld();
    const cam = soleil.shadow.camera;
    cam.position.copy(soleil.position); cam.lookAt(centreOmbre); cam.updateMatrixWorld();
    const { min: a, max: b } = BOITE_OMBRE;
    coins.forEach((c, i) => c.set(i & 1 ? b.x : a.x, i & 2 ? b.y : a.y, i & 4 ? b.z : a.z).applyMatrix4(cam.matrixWorldInverse));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const c of coins) { x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y); z0 = Math.min(z0, c.z); z1 = Math.max(z1, c.z); }
    Object.assign(cam, { left: x0 - 0.2, right: x1 + 0.2, bottom: y0 - 0.2, top: y1 + 0.2, near: Math.max(0.1, -z1 - 1), far: -z0 + 1 });
    cam.updateProjectionMatrix();
  }
  // soleil : { dir (vers le soleil), hauteur, azimut } ; tout le reste (couleur, ciel, rebonds) en découle
  const AZ_REF = 158.0, teinteRebond = new THREE.Color();
  let cielDecalage = 0, poidsTmp = new Float32Array(9), cielTmp = new THREE.Color();
  function setSoleil({ dir, hauteur, azimut }) {
    if (!relight.actif) return;
    const rl = relight.meta;
    soleilEtat.dir.copy(dir); soleilEtat.hauteur = hauteur; soleilEtat.azimut = azimut;
    SOLEIL.lumiere(hauteur, rl.soleil_ref, soleilEtat.lum);
    soleil.color.copy(soleilEtat.lum);
    cadrerOmbre(dir);
    SOLEIL.ciel(hauteur, cielTmp);
    relight.cielF.value.copy(cielTmp);
    teinteRebond.setRGB(...rl.teinte_rebond);
    relight.rebond.value.copy(soleilEtat.lum).multiply(teinteRebond).multiplyScalar(Math.PI * rl.KB);
    SOLEIL.poidsRebonds(rl.cles, dir, hauteur, azimut, poidsTmp);
    relight.poids.forEach((u, i) => u.value.set(poidsTmp[i * 3], poidsTmp[i * 3 + 1], poidsTmp[i * 3 + 2]));
    // ciel visible : même lumière que celle qui entre dans la maison, lueur chaude près d'un soleil bas
    cielGrade.teinte.value.copy(cielTmp).multiplyScalar(1 / Math.max(0.35, Math.pow(cielTmp.g, 0.35)));
    cielGrade.dir.value.copy(dir);
    cielGrade.lueur.value = 0.5 * (1 - THREE.MathUtils.smoothstep(hauteur, 2, 24)) * THREE.MathUtils.smoothstep(hauteur, -4, 1);
    // le soleil de la photographie du ciel suit l'azimut du soleil
    cielDecalage = -(azimut - AZ_REF) / 360;
    cielRot.value = tEau / 2400 + cielDecalage;
    rayons?.maj(dir, soleilEtat.lum, hauteur);
    ombresDues = true;
    state.dirty = true;
  }
  const ombres = () => { ombresDues = true; };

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
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
  }
  const cloudTex = [cloudTexture(7), cloudTexture(91), cloudTexture(4242)];
  for (let i = 0; i < R.nuages; i++) {
    const m = new THREE.SpriteMaterial({ map: cloudTex[i % 3], transparent: true, depthWrite: false, opacity: 0.95, color: new THREE.Color().setHSL(0.09, 0.25, 0.94 + Math.random() * 0.06).convertLinearToSRGB(), toneMapped: false });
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
  const lineMat = new LineMaterial({ color: brut(INK), linewidth: mobile ? 1.1 : 1.35, transparent: true, depthTest: true, toneMapped: false });
  const furnMat = new LineMaterial({ color: brut('#8d8476'), linewidth: 0.9, transparent: true, toneMapped: false });
  const glassMat = new LineMaterial({ color: brut('#5f8288'), linewidth: 1.0, transparent: true, toneMapped: false });
  const siteMat = new LineMaterial({ color: brut('#7d93a0'), linewidth: 1.0, transparent: true, toneMapped: false, dashed: false });
  const pocheMat = new THREE.MeshBasicMaterial({ color: brut(INK), transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
  async function loadPlan() {
    const d = await fetch(BASE + 'plan.json').then((r) => r.json());
    planDonnees = d;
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
    maison: null, build: 1, lift: 0, ground: 0, matiere: 1, porte: 0, onde: 0, posees: 0, total: 0,
    dirty: true, size: new THREE.Vector2(), interieur: false, refletVieux: true, mesure: false,
  };
  let ciel = null, eau = null;

  async function loadHouse(onProgress) {
    let pm = 0, pc = 0;
    const report = () => onProgress?.(pm * 0.72 + pc * 0.08);
    // rides de l'eau : calculées pendant le téléchargement (le fil principal attend le réseau)
    (window.requestIdleCallback || setTimeout)(() => preparerRides(), { timeout: 1500 });
    const cielP = Promise.all([chargerTexture(BASE + R.ciel), chargerTexture(BASE + 'ciel_bas.jpg')]).then((t) => { pc = 1; report(); return t; });
    const [m, [bande, bas]] = await Promise.all([
      // ?lumiere=cuite : l'ancienne lumière entièrement cuite (comparaison)
      chargerMaison(renderer, { onProgress: (p) => { pm = p; report(); }, aniso: R.aniso, leger: tier !== 'haut', reglable: new URLSearchParams(location.search).get('lumiere') !== 'cuite' }),
      cielP,
    ]);
    texturesCiel(bande, bas);
    ciel = creerCiel(bande, bas, PAPER);
    eau = creerEau({ renderer, scene, bande, bas, niveau: m.meta.eau ?? -0.42, reglage: niveau.logiciel ? { ...R, reflet: 0 } : R, papier: PAPER, centre: reveal.centre.value });
    // atelier : ciel, eau et soleil attendent ici, hors de la scène que l'ouverture dessine, que leurs
    // programmes (et ceux de la maison éclairée) soient compilés ; ils entrent dans la scène d'un seul coup,
    // au rendu de préparation (ajoutés plus tôt, leur première image compilait en figeant la page)
    const atelier = new THREE.Scene();
    atelier.add(ciel, eau.mesh);
    eau.taille(state.size.x * pr, state.size.y * pr);
    state.maison = m;
    m.root.visible = false;
    scene.add(m.root);
    m.socle = m.parts.filter((p) => p.kind === 'socle');
    // compteur de construction : chaque objet de la maquette (hors socle), les pans de toiture posés un à un
    const toits = m.parts.filter((p) => p.kind === 'toit');
    toits.forEach((p, i) => { p.ordre = toits.length > 1 ? i / (toits.length - 1) : 0; });
    state.total = m.parts.filter((p) => p.kind !== 'socle').length;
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
    // le travail de préparation est rendu par morceaux (une image de l'ouverture peut passer entre deux) :
    // d'un seul tenant, il durait plus de 200 ms et le plan, qui se dessine pendant ce temps, sautait
    const souffle = () => new Promise((r) => setTimeout(r, 0));
    await souffle();
    // maison immobile fusionnée par matériau (≈ 4 fois moins d'appels de dessin) : utilisée dès que la maison
    // est complète ; les objets séparés ne servent qu'à l'animation de construction
    m.fusion = await fusionner(m, souffle);
    scene.add(m.fusion);
    m.fusion.visible = false;
    if (m.fusionMeubles) { scene.add(m.fusionMeubles); m.fusionMeubles.visible = false; }
    // toiture : ses propres copies de matériaux (vue maquette : invisible, mais elle porte toujours son ombre)
    m.toiture?.traverse((o) => { if (o.isMesh && !Array.isArray(o.material)) o.material = m.copieToit(o.material); });
    await souffle();
    if (relight.actif) {
      renderer.shadowMap.enabled = true;
      atelier.add(soleil, soleil.target);
      for (const g of [m.root, m.fusion, m.fusionMeubles]) g?.traverse((o) => {
        if (!o.isMesh) return;
        const verre = [].concat(o.material).includes(m.verre);
        o.castShadow = !verre; o.receiveShadow = !verre;
      });
      // rayons de soleil : un volume par vitrage, calculé sur la maison telle qu'elle est posée (pas sur le
      // niveau le plus modeste : il garde chaque milliseconde)
      // ?rayons=0 : sans (comparaisons, mesures) ; ?rayons=2 : densité doublée
      const rayonsF = +(new URLSearchParams(location.search).get('rayons') ?? 1);
      if (tier !== 'bas' && rayonsF > 0) {
        m.root.updateMatrixWorld(true);
        const verres = [];
        m.root.traverse((o) => { if (o.isMesh && o.material === m.verre) verres.push(o); });
        const plan = planDonnees || (await fetch(BASE + 'plan.json').then((r) => r.json()));
        // échantillons par pixel : 16 sur les machines puissantes, moins au niveau moyen (téléphones, cartes intégrées)
        rayons = creerRayons({ verres, plan, soleil, mobile: niveau.mobile, echantillons: niveau.mobile ? 6 : tier === 'haut' ? 16 : 8, energieRef: relight.meta.soleil_ref?.energie ?? 4, densite: rayonsF });
        scene.add(rayons.group);
        if (/[?&]debug/.test(location.search)) window.__rayons = rayons;
      }
      const ref = relight.meta.cles.find((c) => c.nom === 'ref');
      setSoleil({ dir: new THREE.Vector3(...ref.dir), hauteur: ref.hauteur, azimut: ref.azimut });
    }
    await souffle();
    // pré-passe de profondeur (ordinateur) : les objets opaques de la maison, faces avant seulement
    // (sous-ensemble de ce que dessine le rendu : elle ne peut rien masquer à tort)
    const opaque = (mt) => !mt.transparent && !(mt.alphaTest > 0) && !mt.alphaMap && mt.side !== THREE.BackSide && mt.depthWrite && mt.colorWrite && !m.vegMaterials.includes(mt);
    // m.prepasse : les seuls objets à remettre dans la pré-passe quand mobilier ou toiture reviennent (y remettre
    // les feuilles découpées ou le verre : leur rectangle entier masquait ce qui est derrière, en blanc)
    m.prepasse = new Set();
    for (const g of [m.root, m.fusion, m.fusionMeubles]) g?.traverse((o) => { if (o.isMesh && [].concat(o.material).every(opaque)) { o.layers.enable(CALQUE_PRE); m.prepasse.add(o); } });
    // objets immobiles (structure, groupes de pièces, maison fusionnée) : matrices calculées une fois pour
    // toutes ; seuls les objets animés (pièces en construction, toiture, porte, socle) sont recalculés
    const animes = new Set(m.parts.map((p) => p.o));
    m.toiture?.traverse((o) => animes.add(o));
    m.porte?.traverse((o) => animes.add(o));
    m.root.updateMatrixWorld(true); m.fusion.updateMatrixWorld(true); m.fusionMeubles?.updateMatrixWorld(true);
    for (const g of [m.root, m.fusion, m.fusionMeubles]) g?.traverse((o) => { if (!animes.has(o)) o.matrixAutoUpdate = false; });
    // préparation GPU pendant que le plan se dessine : textures envoyées, programmes compilés
    // (y compris les variantes du reflet), pour qu'aucun à-coup ne survienne à l'apparition de la maison
    await souffle();
    const t0 = performance.now();
    // toutes les textures : celles des matériaux, et celles qui passent par des uniformes (rebonds du soleil,
    // atlas de la maison vide, ciel, eau) ; sinon elles partent au premier affichage, en pleine descente
    const texs = new Set([bande, bas]);
    const ajouter = (v, prof = 0) => {
      if (!v || prof > 3) return;
      if (v.isTexture) { if (!v.isRenderTargetTexture) texs.add(v); return; }
      if (Array.isArray(v)) for (const x of v) ajouter(x, prof + 1);
      else if (typeof v === 'object' && 'value' in v) ajouter(v.value, prof + 1);
    };
    const geos = new Set();
    for (const sc of [scene, atelier]) sc.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (!o.material) return;
      for (const mt of [].concat(o.material)) {
        for (const k in mt) if (mt[k]?.isTexture) ajouter(mt[k]);
        if (mt.uniforms) for (const u of Object.values(mt.uniforms)) ajouter(u);
        ajouter(mt.userData.rb);
        const v = mt.userData.vide;
        if (v) { ajouter(v.lm); ajouter(v.rb); }
      }
    });
    // envoi au rythme du GPU : une texture à la fois, et la suivante quand la précédente est absorbée
    // (barrière interrogée sans bloquer). Le fil principal reste libre : les nuages et le texte de
    // l'ouverture ne saccadent pas, et aucune file d'attente ne se vide d'un coup au premier rendu.
    const gl = renderer.getContext();
    const digerer = async () => {
      const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const d = performance.now();
      while (gl.getSyncParameter(s, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - d < 1500) await new Promise((r) => setTimeout(r, 6));
      gl.deleteSync(s);
    };
    let i = 0;
    let paquet = 0, tranche0 = performance.now();
    await souffle();
    for (const t of texs) {
      renderer.initTexture(t);
      onProgress?.(0.8 + 0.12 * (++i / texs.size));
      const im = t.image;
      paquet += (im?.width || 0) * (im?.height || 0) * (Array.isArray(im) ? 6 : 1);
      if (paquet > 8e6) { await digerer(); paquet = 0; tranche0 = performance.now(); }
      else if (performance.now() - tranche0 > 10) { await souffle(); tranche0 = performance.now(); }
    }
    await digerer();
    // sphères englobantes calculées maintenant, par petits paquets (sinon au premier tri de la descente)
    let tranche = performance.now();
    for (const g of geos) {
      if (!g.boundingSphere && g.attributes?.position) g.computeBoundingSphere();
      if (performance.now() - tranche > 8) { await new Promise((r) => setTimeout(r, 0)); tranche = performance.now(); }
    }
    const t1 = performance.now();
    // compilation en tâche de fond. compile() parcourt aussi les objets cachés : la maison reste invisible
    // pendant l'attente (visible, l'ouverture la dessinait avant la fin de la compilation : 1,2 s figées).
    // La scène est compilée avec le soleil de l'atelier (programmes tels qu'ils seront quand il y entrera),
    // l'atelier avec les objets de la scène.
    scene.updateMatrixWorld(); atelier.updateMatrixWorld();
    try {
      // programme par programme : un objet représentant chaque combinaison (matériaux, attributs, ombres) est
      // compilé seul, et la main est rendue dès que 8 ms sont passées. D'un seul appel, la préparation de tous
      // les programmes tenait la page 60 à 170 ms : le plan de l'ouverture sautait. Les lumières sont celles de
      // l'atelier (le soleil), telles qu'elles seront quand il entrera dans la scène.
      const reps = [], vus = new Set();
      for (const racine of [scene, atelier]) racine.traverse((o) => {
        if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material) return;
        const cle = [].concat(o.material).map((mt) => mt.uuid).join(',') + '|' + Object.keys(o.geometry?.attributes || {}).sort().join(',')
          + '|' + o.receiveShadow + '|' + !!o.isInstancedMesh + '|' + !!o.isSkinnedMesh + '|' + !!o.morphTargetInfluences;
        if (!vus.has(cle)) { vus.add(cle); reps.push(o); }
      });
      const attentes = [];
      let tr = performance.now();
      for (const o of reps) {
        attentes.push(renderer.compileAsync(o, camera, atelier));
        if (performance.now() - tr > 8) { await souffle(); tr = performance.now(); }
      }
      await Promise.all(attentes);
    } catch { /* compilés au rendu de préparation */ }
    // lecture des uniformes de chaque programme (premier usage) : quelques-uns à la fois, entre deux images
    let lot = performance.now();
    for (const p of renderer.info.programs || []) {
      p.getUniforms(); p.getAttributes();
      if (performance.now() - lot > 6) { await new Promise((r) => requestAnimationFrame(r)); lot = performance.now(); }
    }
    await digerer();
    // rendu de préparation : le ciel, l'eau et le soleil entrent dans la scène, la maison est dessinée sur un
    // pixel puis recachée. En deux temps (ombres et maison, puis reflet), avec une image de l'ouverture entre
    // les deux : d'un seul tenant, il retenait la page 60 ms, en plein dessin du plan.
    scene.add(...atelier.children);
    const vis = [];
    m.root.traverse((o) => { if (o.isMesh && !o.visible) vis.push(o); });
    const montrer = (on) => {      // géométries fusionnées envoyées elles aussi
      m.root.visible = on; m.fusion.visible = on;
      if (m.fusionMeubles) m.fusionMeubles.visible = on;
      for (const o of vis) o.visible = on;
      if (rayons) rayons.group.visible = on;
    };
    montrer(true);
    scene.updateMatrixWorld();
    renderer.setScissorTest(true); renderer.setScissor(0, 0, 1, 1);
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    montrer(false);
    if (eau.actif()) {
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      montrer(true);
      // caméra de l'ouverture rendue telle quelle : la descente part de sa position
      const p0 = camera.position.clone(), q0 = camera.quaternion.clone();
      camera.position.set(0, 12, 30); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
      renderer.setScissorTest(true); renderer.setScissor(0, 0, 1, 1);
      eau.reflet(camera, [clouds]);
      renderer.setScissorTest(false);
      camera.position.copy(p0); camera.quaternion.copy(q0); camera.updateMatrixWorld();
      montrer(false);
    }
    onProgress?.(1);
    console.info('maison prête', { niveau: tier, textures: texs.size, envoi_ms: Math.round(t1 - t0), compilation_ms: Math.round(performance.now() - t1) });
    state.dirty = true;
    return m;
  }

  // toit : avancée propre de la toiture (par défaut, celle de la construction) ; l'ouverture la pose plus tard,
  // quand la caméra n'est plus au zénith (vue d'en haut, la dalle qui descend couvrait l'écran d'un coup)
  function setBuild(t, toit = t) {    // 0 : plan nu (sols) ; 1 : maison complète
    state.build = t; state.toit = toit;
    const m = state.maison; if (!m || meme('build', t + ':' + toit)) return;
    // maison complète : la version fusionnée remplace les objets séparés
    const complet = t >= 0.999 && !!m.fusion;
    if (m.fusion) m.fusion.visible = complet && m.root.visible;
    let posees = 0;
    for (const p of m.parts) {
      const { o } = p;
      // cachée derrière la maison fusionnée : plus aucun calcul de matrice pour cette pièce
      if (complet && m.fusionnes.has(o)) { o.visible = false; o.matrixAutoUpdate = false; posees++; continue; }
      o.matrixAutoUpdate = true;
      let k = 1;
      switch (p.kind) {
        case 'mur': k = easeOut(range(t, 0.02 + p.delay, 0.2 + p.delay)); break;
        case 'baie': k = easeOut(range(t, 0.36, 0.5)); break;
        case 'mobilier': k = easeOut(range(t, 0.5 + p.delay, 0.6 + p.delay)); break;
        case 'jardin': k = easeOut(range(t, 0.52 + p.delay, 0.68 + p.delay)); break;
        case 'sol': k = t > 0.015 ? 1 : 0; break;
        default: k = 1;
      }
      if (p.kind === 'toit') { if (toit > 0.78 + 0.22 * (p.ordre || 0)) posees++; continue; }
      if (p.kind === 'socle') continue;
      if (p.kind === 'sol') { o.visible = k > 0; if (k > 0) posees++; continue; }
      o.visible = k > 0.002;
      if (!o.visible) continue;
      posees++;
      if (p.kind === 'mobilier') {
        const s = 0.7 + 0.3 * k;
        o.scale.set(p.scale0.x * s, p.scale0.y * s, p.scale0.z * s);
        o.position.set(p.pos0.x, p.pos0.y + (1 - k) * 1.4, p.pos0.z);
      } else if (p.kind === 'mur' || p.kind === 'baie' || p.kind === 'jardin') {
        o.scale.y = p.scale0.y * k;
        o.position.y = p.base + (p.pos0.y - p.base) * k;
      }
    }
    const r = easeOut(range(toit, 0.78, 1));
    if (m.toiture) { const y = (1 - r) * 9 + state.lift * 7.5; if (y !== m.toiture.position.y) dernierToit = performance.now(); m.toiture.visible = r > 0.001; m.toiture.position.y = y; }
    if (m.fusionMeubles) m.fusionMeubles.visible = complet && m.root.visible && meubles.dissout.value < 0.999;
    state.posees = posees;
    state.dirty = true;
    ombres();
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
  function setLift(l) { if (meme('lift', l)) return; state.lift = l; dernierToit = performance.now(); if (state.maison?.toiture) state.maison.toiture.position.y = (1 - easeOut(range(state.toit ?? state.build, 0.78, 1))) * 9 + l * 7.5; state.dirty = true; ombres(); }
  // vague maquette blanche -> matière, partie de l'olivier : x de 0 (tout blanc) à 1 (tout en matière) ; ligne : front lumineux
  const RAYON = (x) => lerp(-3.2, 32, x);            // rayon de la vague (m) autour de l'olivier (front doux : ±2,4 m)
  function setMatiere(x, line = 0) { if (meme('mat', x + ':' + line)) return; state.matiere = x; reveal.sweep.value = RAYON(x); reveal.line.value = line; state.dirty = true; }
  // la même vague change le papier en eau (x de 0 : aucune, à 1 : toute l'eau)
  function setOnde(x) { if (meme('onde', x)) return; state.onde = x; eau?.setOnde(x <= 0 ? -10 : x >= 1 ? 1e5 : RAYON(x)); state.dirty = true; }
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
    ombres();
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
    ombres();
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
  function setExposure(e) { if (meme('expo', e)) return; expoRT.value = e; state.dirty = true; }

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
  let tailleRendu = '';
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const cle = `${w}x${h}@${pr}`;
    if (cle === tailleRendu) return;          // rien n'a changé : ne rien réallouer
    tailleRendu = cle;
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
    prMax = Math.min(window.devicePixelRatio, plafond());
    pr = Math.min(pr, prMax); renderer.setPixelRatio(pr);
    eau?.setEchelle(niveau.logiciel ? 0 : R.reflet, state.size.x * pr, state.size.y * pr);
    console.info('niveau abaissé :', tier);
    resize();
    return true;
  }

  let running = true, raf = 0, last = 0, lastAdapt = 0, lastEau = 0, lent = 0, lastReflet = 0, tEau = 0, rendu = false;
  let refletDu = false, refletFrais = false;
  const frameTimes = [];
  // l'eau ondule en continu seulement si l'appareil a de la marge ; sinon elle vit quand l'image bouge
  // (aucun calcul à l'arrêt : batterie et ventilateur épargnés)
  let marge = true;
  const animerEau = () => R.anime && marge && state.ground > 0.5 && !state.interieur && eau && !document.hidden;
  // mesure (adresse ?debug) : temps processeur et temps carte graphique réels par image
  const perf = { images: 0, cpu: 0, gpu: 0, gpuN: 0 };
  const debug = /[?&]debug/.test(location.search);
  const glx = renderer.getContext();
  const minuteur = debug ? glx.getExtension('EXT_disjoint_timer_query_webgl2') : null;
  const requetes = [];
  if (debug) window.__perf = perf;
  function lireMinuteurs() {
    while (requetes.length && glx.getQueryParameter(requetes[0], glx.QUERY_RESULT_AVAILABLE)) {
      const q = requetes.shift();
      if (!glx.getParameter(minuteur.GPU_DISJOINT_EXT)) { perf.gpu += glx.getQueryParameter(q, glx.QUERY_RESULT) / 1e6; perf.gpuN++; }
      glx.deleteQuery(q);
    }
  }
  const mobileCible = 30;      // téléphone : au-delà (ms par image en moyenne), la définition baisse
  // Cadence. L'œil voit les saccades, pas le nombre d'images : sur un écran rapide (120 Hz et plus), si la carte
  // graphique ne suit pas chaque rafraîchissement, les images arrivent tantôt à 8 ms, tantôt à 17 ms. On calcule
  // alors une image sur deux : 60 images par seconde régulières, et la carte graphique chauffe moitié moins.
  // Nouvel essai à pleine cadence après un temps (12 s, puis de plus en plus rarement).
  let rafPrec = 0, rafraich = 16.7, derniereImage = 0, demi = false, demiFin = 0, demiPause = 12000;
  const intervalles = [];
  if (debug) window.__cadence = () => ({ demi, rafraich: +rafraich.toFixed(2), pr });
  function suivreRafraich(now) {
    if (rafPrec) {
      const iv = now - rafPrec;
      if (iv > 4 && iv < 60) { intervalles.push(iv); if (intervalles.length > 90) intervalles.shift(); }
      if (intervalles.length >= 30 && intervalles.length % 15 === 0) {
        const t = [...intervalles].sort((a, b) => a - b);
        rafraich = t[Math.floor(t.length * 0.1)];
      }
    }
    rafPrec = now;
  }
  // pré-passe de profondeur : utile sur les cartes graphiques d'ordinateur ; les puces de téléphone
  // éliminent déjà elles-mêmes les pixels cachés (rendu par tuiles). Réglable : ?prepasse=0 / 1
  const prepasse = (new URLSearchParams(location.search).get('prepasse') ?? (niveau.mobile ? '0' : '1')) === '1';
  // décalée vers l'arrière d'un cheveu : le rendu complet de la même surface passe toujours le test
  const preMat = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  function frame(now) {
    raf = requestAnimationFrame(frame);
    suivreRafraich(now);
    if (!running) { rendu = false; return; }
    for (const f of tickers) f(now);
    if (!programmesPrets) { rendu = false; return; }
    // demi-cadence : image sautée, l'état est gardé pour la suivante (un rafraîchissement plus tard)
    if (demi && state.dirty && now - derniereImage < rafraich * 1.5) return;
    if (demi && now > demiFin) { demi = false; frameTimes.length = 0; }
    // poussière en suspension : animée (30 images/s) sur ordinateur seulement, et seulement si un rayon est dans le champ
    if (rayons && !niveau.mobile && now - lastPous > 33 && rayons.enVue(camera)) { lastPous = now; state.dirty = true; }
    let eauSeule = false;
    if (animerEau() && now - lastEau > 33) {
      lastEau = now;
      if (!state.dirty) eauSeule = true;
      if (now - lastReflet > 400) state.refletCiel = true;   // le reflet suit le ciel, sans le recalculer à chaque image
    }
    if (!state.dirty && !eauSeule) { rendu = false; return; }
    const camBouge = state.dirty;
    state.dirty = false;
    const dt = now - last;
    // le temps de l'eau n'avance que lorsqu'une image est calculée
    if (state.ground > 0.02) { tEau += Math.min(50, last ? dt : 16) / 1000; eau?.setTemps(tEau); cielRot.value = tEau / 2400 + cielDecalage; }
    // ombres du soleil : recalculées quand quelque chose a bougé (au plus toutes les 40 ms sur téléphone)
    if (ombresDues && relight.actif && (!niveau.mobile || now - derniereOmbre > 40 || now - dernierToit < 200)) { renderer.shadowMap.needsUpdate = true; ombresDues = false; derniereOmbre = now; }
    else if (ombresDues && relight.actif) state.dirty = true;
    const t0 = performance.now();
    let q = null;
    if (minuteur) { lireMinuteurs(); if (requetes.length < 8) { q = glx.createQuery(); glx.beginQuery(minuteur.TIME_ELAPSED_EXT, q); } }
    scene.updateMatrixWorld();          // une seule fois par image : reflet, pré-passe et rendu la partagent
    ajusterNear();
    if (rayons) {
      const vis = state.interieur && state.build >= 0.999 && !!state.maison?.root.visible;
      if (vis) tPous += Math.min(50, last ? dt : 16) / 1000;
      rayons.regler({ visible: vis, t: tPous, expo: expoRT.value, cam: camera.position });
      rayons.tailleEcran(state.size.y * pr, camera.fov);
      // carte d'ensoleillement des vitrages : lue dans la carte d'ombres de l'image précédente ; si les ombres
      // changent dans cette image, elle sera relue à la suivante
      if (rayons.group.visible && rayons.masqueDu) {
        const encore = renderer.shadowMap.needsUpdate;
        rayons.calculerMasque(renderer);
        if (encore) { rayons.redemanderMasque(); state.dirty = true; }
      }
    }
    if (eau) {
      // à l'intérieur, l'eau ne se voit que par les fenêtres : reflet du ciel seul, rien à recalculer
      eau.setModeRT(!state.interieur);
      if ((camBouge || state.refletCiel) && eau.actif() && (state.ground > 0.02 || state.onde > 0) && !state.interieur) refletDu = true;
      if (refletDu) {
        // recalculé à chaque image où la caméra bouge (une image sur deux faisait trembler le reflet sur
        // téléphone). Le mobilier ne s'y voit pas : retiré du reflet ; le toit soulevé (vue éclatée) aussi
        const m = state.maison;
        lastReflet = now;
        // ombres à refaire : elles se calculent au rendu principal, pas dans celui du reflet (il masque le
        // mobilier : la carte d'ombres perdait alors ses meubles jusqu'à la mise à jour suivante) ; le reflet
        // est refait à l'image suivante, sur les ombres neuves
        const ombresNeuves = renderer.shadowMap.enabled && renderer.shadowMap.needsUpdate;
        renderer.shadowMap.needsUpdate = false;
        eau.reflet(camera, [clouds, plan.group, m?.fusionMeubles, m?.toiture && m.toiture.position.y > 0.05 ? m.toiture : null].filter(Boolean));
        renderer.shadowMap.needsUpdate = ombresNeuves;
        refletDu = ombresNeuves; refletFrais = true;
        if (ombresNeuves) state.dirty = true;
      } else refletFrais = false;
    }
    state.refletCiel = false;
    // les ombres se calculent au premier rendu de l'image ; la pré-passe ne voit que le calque des objets
    // opaques (ni végétation, ni toit fantôme) : une image d'ombres neuves se fait donc sans pré-passe
    if (prepasse && state.maison?.root.visible && !(renderer.shadowMap.enabled && renderer.shadowMap.needsUpdate)) {
      // 1) profondeur seule de la maison ; 2) rendu complet sur cette profondeur : chaque pixel de la
      // maison n'est calculé qu'une fois (la maison fusionnée n'a pas d'ordre avant/arrière)
      camera.layers.set(CALQUE_PRE); scene.overrideMaterial = preMat;
      renderer.render(scene, camera);
      camera.layers.set(0); scene.overrideMaterial = null;
      renderer.autoClearDepth = false;
      renderer.render(scene, camera);
      renderer.autoClearDepth = true;
    } else renderer.render(scene, camera);
    if (q) { glx.endQuery(minuteur.TIME_ELAPSED_EXT); requetes.push(q); }
    perf.images++; perf.cpu += performance.now() - t0;
    placeLabels();
    // mesure sur des images réellement consécutives (rendus qui s'enchaînent), pas sur les pauses
    const ecart = now - derniereImage;
    derniereImage = now;
    if (state.mesure && ecart < rafraich * (demi ? 4.5 : 3.5) && ecart < 150) {
      frameTimes.push(ecart); if (frameTimes.length > 40) frameTimes.shift();
      if (frameTimes.length === 40 && now - lastAdapt > 1500) {
        const avg = frameTimes.reduce((a, b) => a + b, 0) / 40;
        if (avg > 20) marge = false; else if (avg < 12) marge = true;
        // images en retard sur la cadence visée (au moins un rafraîchissement manqué)
        const pas = rafraich * (demi ? 2 : 1);
        const retards = frameTimes.filter((x) => x > pas * 1.5).length / 40;
        let next = pr;
        if (retards > 0.15 && !demi && rafraich < 12) {
          demi = true; demiFin = now + demiPause; demiPause = Math.min(demiPause * 2, 120000);
          frameTimes.length = 0;
        } else if (niveau.mobile ? avg > mobileCible : retards > 0.15) next = Math.max(plancher(), pr - 0.25);
        else if (!demi && avg < 13) next = Math.min(prMax, pr + 0.25);
        if (avg > 40 && pr <= plancher() + 0.01) { if (++lent >= 2 && baisserNiveau()) { lent = 0; next = pr; } } else lent = 0;
        if (next !== pr) { pr = next; renderer.setPixelRatio(pr); resize(); frameTimes.length = 0; }
        lastAdapt = now;
      }
    }
    rendu = true;
    last = now;
  }
  const tickers = new Set();
  // toit ôté (vue maquette) : la lumière du ciel entre en fondu, en même temps que la caméra s'élève
  let ouvertCible = 0, ouvertT = 0;
  tickers.add((now) => {
    const dt = Math.min(0.05, (now - ouvertT) / 1000); ouvertT = now;
    if (ouvert.value === ouvertCible) return;
    const v = ouvert.value + (ouvertCible - ouvert.value) * (1 - Math.exp(-dt * 2.5));
    ouvert.value = Math.abs(v - ouvertCible) < 0.004 ? ouvertCible : v;
    state.dirty = true;
  });
  // premier rendu (nuages et plan de l'ouverture) seulement quand ses programmes sont compilés en tâche de
  // fond : sinon la compilation fige la page une demi-seconde au moment où l'ouverture commence
  let programmesPrets = false;
  const prets = () => { if (!programmesPrets) { programmesPrets = true; state.dirty = true; } };
  renderer.compileAsync(scene, camera).then(prets, prets);
  setTimeout(prets, 2500);
  raf = requestAnimationFrame(frame);

  // mobilier : 0 présent, 1 effacé (dissolution) ; pendant la dissolution, hors pré-passe (pixels écartés)
  function setMeubles(t) {
    const m = state.maison; if (!m?.fusionMeubles || meme('meubles', t)) return;
    const avant = meubles.dissout.value;
    meubles.dissout.value = t;
    appliquerVide();
    m.fusionMeubles.traverse((o) => { if (o.isMesh) { if (t > 0) o.layers.disable(CALQUE_PRE); else if (m.prepasse?.has(o)) o.layers.enable(CALQUE_PRE); } });
    m.fusionMeubles.visible = t < 0.999 && m.fusion.visible;
    if ((avant >= 0.999) !== (t >= 0.999)) ombres();
    state.dirty = true;
  }
  // maison vide : la lumière du ciel suit la disparition du mobilier ; les rebonds basculent à la fin
  function appliquerVide() {
    const t = meubles.dissout.value;
    vide.f.value = vide.pret ? t : 0;
    rebondsVide(t >= 0.999);
    state.dirty = true;
  }
  // vue maquette : la toiture disparaît, son ombre aussi, et le ciel entre par le haut (`ouvert`, en fondu) :
  // vue d'en haut, la lumière cuite sous le toit laissait les pièces dans le noir
  function setToitFantome(on) {
    const m = state.maison; if (!m?.toiture || meme('toitF', on)) return;
    m.toiture.traverse((o) => {
      if (!o.isMesh) return;
      for (const mt of [].concat(o.material)) { mt.colorWrite = !on; mt.depthWrite = !on; }
      if (on) o.layers.disable(CALQUE_PRE); else if (m.prepasse?.has(o)) o.layers.enable(CALQUE_PRE);
      o.userData.ombre ??= o.castShadow;
      o.castShadow = on ? false : o.userData.ombre;
    });
    ouvertCible = on ? 1 : 0;
    ombres();
    state.dirty = true;
  }
  // finitions de la visite : peinture des murs intérieurs (couleur linéaire, null : d'origine), sol intérieur
  function setPeinture(c) { state.maison?.peindre(c); state.dirty = true; }
  function setSol(id) {
    const m = state.maison; if (!m) return;
    const mats = new Set();
    for (const g of [m.root, m.fusion]) g?.traverse((o) => { if (o.isMesh) for (const mt of [].concat(o.material)) if (mt.userData.solInt) mats.add(mt); });
    m.poserSol(id, mats);
    state.dirty = true;
  }
  // point visé sur la vraie géométrie (mesures) : { point, normale, objet } ou null ; verre : les vitrages
  // arrêtent le rayon (une baie est une limite de la pièce)
  const viseur = new THREE.Raycaster(), ndcV = new THREE.Vector2();
  function cibles() {
    const m = state.maison, out = [];
    for (const g of [m.fusion, m.fusionMeubles]) if (g?.visible) g.traverse((o) => { if (o.isMesh) out.push(o); });
    m.root.traverse((o) => { if (o.isMesh && o.visible && !m.fusionnes?.has(o) && [].concat(o.material).every((mt) => mt.colorWrite !== false)) out.push(o); });
    return out;
  }
  function premier(verre) {
    const m = state.maison;
    const h = viseur.intersectObjects(cibles(), false).find((i) => verre || ![].concat(i.object.material).includes(m.verre));
    if (!h) return null;
    const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    return { point: h.point, normale: n, objet: h.object, distance: h.distance };
  }
  function viser(x, y, { verre = false } = {}) {
    if (!state.maison) return null;
    const r = renderer.domElement.getBoundingClientRect();
    ndcV.set((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    viseur.setFromCamera(ndcV, camera);
    viseur.far = Infinity;
    return premier(verre);
  }
  // rayon quelconque (cote perpendiculaire : d'un mur au mur d'en face, du sol au plafond)
  function lancer(origine, direction, max = 40, { verre = true } = {}) {
    if (!state.maison) return null;
    viseur.set(origine, direction); viseur.far = max;
    const h = premier(verre);
    viseur.far = Infinity;
    return h;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) state.dirty = true; });

  return {
    renderer, scene, camera, state, plan, planReady, loadHouse, project,
    setBuild, setLift, setMatiere, setGround, setClouds, setCamera, setDraw, setPlanOpacity, showLabels, setPorte, setExposure,
    setTeintes, setOnde,
    setSoleil, setMeubles, setToitFantome, setPeinture, setSol, viser, lancer,
    chargerVide: () => chargerVide().then((ok) => { if (ok) appliquerVide(); return ok; }),
    soleil: soleilEtat, reglable: () => relight.actif,
    showHouse(v) {
      const m = state.maison;
      if (m) { m.root.visible = v; if (m.fusion) m.fusion.visible = false; }
      delete memo.ground; delete memo.build;
      setGround(state.ground); setBuild(state.build, state.toit ?? state.build);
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
