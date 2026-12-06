// Visite libre : on marche réellement dans la maquette. La grille de marche (calculée dans Blender : murs,
// portes, mobilier, marches) dit où l'on peut aller ; on regarde en faisant glisser, on touche le sol
// pour y aller (chemin le plus court, au milieu des passages), on avance au clavier (ZQSD, WASD, flèches).
// Outils : vue maquette (toit ôté, la lumière reste celle de la maison), soleil réglable (heure, saison :
// ombres en temps réel, rebonds précalculés), mobilier escamotable, teinte des murs, mesures, lecture de
// l'accessibilité en fauteuil. Un lien partagé rouvre la même vue, à la même heure, avec les mêmes réglages.
import * as THREE from 'three';
import { BASE, calque, relight, meubles, expoRT } from './maison.js';
import { chargerGrille, PIETON, FAUTEUIL, SEUIL_FAUTEUIL, PASSAGE_REQUIS, passage } from './marche.js';
import * as SOLEIL from './soleil.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lisse = (u) => u * u * (3 - 2 * u);
const doux = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const sortie = (u) => 1 - Math.pow(1 - u, 3);
const entree = (u) => u * u * u;
const ecart = (a, b) => { const d = a - b; return Math.atan2(Math.sin(d), Math.cos(d)); };
const fr = (v, n = 2) => v.toFixed(n).replace('.', ',');

// points de vue choisis (anciens liens « #visite=nœud,cap,inclinaison » ; arrivée depuis le plan)
// repère three.js : x est, z sud (la rue est côté +z) ; y : niveau du sol du point ; vue : point regardé
export const NOEUDS = {
  pas: { p: [-2.05, 11.2], y: -0.2, vue: [-2.06, 1.4, 6.9] },
  seuil: { p: [-2.06, 7.9], y: -0.02, vue: [-1.8, 1.5, 3] },
  galerie_s: { p: [-1.65, 5.3], y: 0, vue: [3, 2.2, 2.6] },
  galerie_n: { p: [-2.2, 0.0], y: 0, vue: [-3.4, 1.3, -4.6] },
  patio: { p: [0.4, 4.1], y: 0, vue: [3.4, 2, 1.4] },
  sejour: { p: [-2.6, -2.9], y: 0, vue: [-7.4, 1.1, -4.7] },
  sejour_o: { p: [-6.5, -2.7], y: 0, vue: [0.8, 1.2, -3.2] },
  entree: { p: [-4.6, -0.1], y: 0, vue: [-4, 1.3, -5.2] },
  chambre: { p: [-4.4, 3.6], y: 0, vue: [-7.6, 0.8, 4.2] },
  repas: { p: [2.8, -2.5], y: 0, vue: [2.2, 1.6, 3] },
  cuisine: { p: [6.7, -2.4], y: 0, vue: [3.6, 1.1, -4.5] },
};
const PIECE_VUE = { Sejour: 'sejour', Salle_A_Manger: 'repas', Cuisine: 'cuisine', Chambre: 'chambre', Entree: 'entree', Patio: 'patio' };
const TITRES = { Sejour: 'Le séjour', Salle_A_Manger: 'La salle à manger', Cuisine: 'La cuisine', Chambre: 'La chambre', Entree: 'L’entrée', Salle_De_Bain: 'La salle de bain', Bureau: 'Le bureau', Patio: 'Le patio' };
const FICHES = {
  Sejour: 'ouvert sur le patio', Salle_A_Manger: 'face au patio', Cuisine: 'îlot central, colonnes toute hauteur',
  Chambre: 'au calme, côté ouest', Entree: 'entre séjour et chambre', Patio: 'un olivier au centre',
  galerie: 'Galerie vitrée, ouverte sur le patio', seuil: 'Porte pivotante en chêne huilé', pas: 'Dalles de pierre posées sur l’eau',
};
const OEIL_PIED = 1.6, OEIL_FAUTEUIL = 1.2;
const REF = { x: -0.12, z: -3.47 };            // départ des zones atteignables : le grand espace libre du séjour
const EMPRISE = [-10.6, -8.6, 10.6, 13.6];     // mini-plan (x0, z0, x1, z1), 212 × 222
// teintes d'enduit intérieur : multiplient l'enduit d'origine (aperçu : couleur obtenue, à peu près)
// finitions : vraies teintes de peinture (elles remplacent celle de l'enduit) et sols intérieurs
const MURS = [
  { id: 'origine', nom: 'Enduit d’origine', c: null, apercu: '#cdbba1' },
  { id: 'chaux', nom: 'Chaux blanche', c: '#eeebe4' },
  { id: 'sable', nom: 'Sable', c: '#d6be98' },
  { id: 'terre', nom: 'Terre cuite', c: '#b5634a' },
  { id: 'sauge', nom: 'Vert sauge', c: '#8a9373' },
  { id: 'ardoise', nom: 'Bleu ardoise', c: '#5d6d7d' },
  { id: 'anthracite', nom: 'Anthracite', c: '#3b3936' },
];
const SOLS_UI = [
  { id: 'travertin', nom: 'Travertin', apercu: '#cdb894' },
  { id: 'chene', nom: 'Parquet chêne', apercu: '#a3774f' },
  { id: 'beton', nom: 'Béton ciré', apercu: '#9b9a96' },
  { id: 'tomette', nom: 'Tomettes', apercu: '#ad5f40' },
];
const BOUSSOLE = ['nord', 'nord-nord-est', 'nord-est', 'est-nord-est', 'est', 'est-sud-est', 'sud-est', 'sud-sud-est', 'sud',
  'sud-sud-ouest', 'sud-ouest', 'ouest-sud-ouest', 'ouest', 'ouest-nord-ouest', 'nord-ouest', 'nord-nord-ouest'];

export function initVisiteLibre({ scene, mobile, onOuvre, onFerme }) {
  const $ = (s) => document.querySelector(s);
  const root = $('#libre'), surf = $('#libre-surface'), etiq = $('#libre-etiquettes');
  const titre = $('#libre-titre'), info = $('#libre-info'), carte = $('#libre-carte'), aide = $('#libre-aide');
  const toast = $('#libre-toast'), panneau = $('#libre-panneau');
  const outils = [...root.querySelectorAll('[data-outil]')];
  const bouton = (id) => root.querySelector(`[data-outil="${id}"]`);
  const cam = scene.camera, renderer = scene.renderer;
  const reglable = () => !!scene.reglable?.();

  // ------------------------------------------------------------------ état
  let actif = false, mode = 'marche';                 // marche | maquette | vol
  const moi = { x: 0, z: 0, y: 1.6, yaw: 0, pitch: -0.04, fov: 60, oeil: OEIL_PIED, oeilCible: OEIL_PIED };
  let fovCible = 60, ySol = 0;
  const orbite = { az: 0.6, el: 0.95, dist: 36, distCible: 36, cx: 0, cy: 0.6, cz: 1.4, fov: 32, vAz: 0 };
  let fauteuil = false, meublesVisibles = true, mursId = 'origine', solId = 'travertin', outil = null;
  const grilles = { plein: null, vide: null };
  let g = null, chargement = null;
  let trajet = null, vol = null, animMeubles = null, journee = null, survol = null, glisse = false;
  let lieuCour = null, interaction = false, tPrec = 0, expo = null;
  const vel = { x: 0, z: 0 };
  const touches = new Set();
  const regard = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 60 };
  const P = new THREE.Vector3(), T = new THREE.Vector3(), D = new THREE.Vector3();
  let pieces = [];
  scene.planReady.then((d) => { pieces = d.pieces; construireCarte(d); });

  const r = () => (fauteuil ? FAUTEUIL : PIETON);
  const pasMax = () => (fauteuil ? SEUIL_FAUTEUIL : 0.2);
  const zone = () => (g ? g.zone(r(), REF, pasMax()) : null);

  // ------------------------------------------------------------------ lieux (titre, fiche, exposition)
  const m2 = (p) => `${String(p.m2).replace('.', ',')} m²`;
  function lieu(x, z) {
    for (const p of pieces) {
      if (p.id === 'Patio') continue;
      const [a, b, c, e] = p.rect;
      if (x >= a && x <= c && z >= b && z <= e) return { id: p.id, titre: TITRES[p.id] || p.nom, info: m2(p) + (FICHES[p.id] ? ' · ' + FICHES[p.id] : ''), dedans: 1 };
    }
    const pa = pieces.find((p) => p.id === 'Patio');
    if (pa && x >= pa.rect[0] && x <= pa.rect[2] && z >= pa.rect[1] && z <= pa.rect[3]) {
      return x < -0.9 ? { id: 'galerie', titre: 'La galerie', info: FICHES.galerie, dedans: 1 }
        : { id: 'Patio', titre: 'Le patio', info: m2(pa) + ' · ' + FICHES.Patio, dedans: 0.45 };
    }
    if (z > 6.9 && z < 8.45 && x > -3.6 && x < -0.4) return { id: 'seuil', titre: 'Le seuil', info: FICHES.seuil, dedans: 0.3 };
    if (z >= 8.45 && x > -3.6 && x < -0.4) return { id: 'pas', titre: 'Les pas sur l’eau', info: FICHES.pas, dedans: 0 };
    return { id: 'dehors', titre: 'Le jardin', info: '', dedans: 0 };
  }
  function majLieu() {
    if (mode !== 'marche' && !(vol && vol.vers === 'marche')) {
      if (lieuCour?.id !== '_maquette') { lieuCour = { id: '_maquette', dedans: 0 }; titre.textContent = 'La maison entière'; info.textContent = mobile ? 'Touchez une pièce pour y entrer' : 'Cliquez une pièce pour y entrer'; }
      return;
    }
    const l = lieu(moi.x, moi.z);
    if (l.id === lieuCour?.id) return;
    lieuCour = l; titre.textContent = l.titre; info.textContent = l.info;
  }

  // ------------------------------------------------------------------ caméra
  function dirRegard(yaw, pitch, out) { return out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); }
  function poseMarche(out = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 60 }) {
    out.pos.set(moi.x, moi.y, moi.z);
    out.tgt.copy(out.pos).add(dirRegard(moi.yaw, moi.pitch, D));
    out.fov = moi.fov;
    return out;
  }
  function ajusterOrbite() {
    const asp = innerWidth / Math.max(1, innerHeight);
    orbite.fov = asp < 0.9 ? 46 : 32;
    const vh = THREE.MathUtils.degToRad(orbite.fov / 2);
    const hh = Math.atan(Math.tan(vh) * asp);
    orbite.distCible = orbite.dist = clamp(10.5 / Math.sin(Math.min(vh * 1.12, hh)), 24, 70);
  }
  function poseOrbite(out = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 32 }) {
    const o = orbite, ce = Math.cos(o.el);
    out.tgt.set(o.cx, o.cy, o.cz);
    out.pos.set(o.cx + o.dist * ce * Math.sin(o.az), o.cy + o.dist * Math.sin(o.el), o.cz + o.dist * ce * Math.cos(o.az));
    out.fov = o.fov;
    return out;
  }
  const poseTmp = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 60 };
  function appliquer() {
    const p = mode === 'maquette' ? poseOrbite(poseTmp) : poseMarche(poseTmp);
    regard.pos.copy(p.pos); regard.tgt.copy(p.tgt); regard.fov = p.fov;
    scene.setCamera(p.pos, p.tgt, p.fov);
    majCarte(); majLieu();
  }
  // vol entre deux poses : rotation par quaternions ; « monter » : on s'élève d'abord, « descendre » :
  // on arrive au-dessus du point puis on se pose (la caméra ne traverse pas les murs)
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), M4 = new THREE.Matrix4();
  const HAUT = new THREE.Vector3(0, 1, 0);
  function voler(vers, pose, { dur = 1700, profil = 'plat', fin = null, toit = null } = {}) {
    M4.lookAt(regard.pos, regard.tgt, HAUT); qa.setFromRotationMatrix(M4);
    M4.lookAt(pose.pos, pose.tgt, HAUT); qb.setFromRotationMatrix(M4);
    if (qa.dot(qb) < 0) qb.set(-qb.x, -qb.y, -qb.z, -qb.w);
    vol = { vers, a: regard.pos.clone(), b: pose.pos.clone(), qa: qa.clone(), qb: qb.clone(), fa: regard.fov, fb: pose.fov, t0: performance.now(), dur, profil, fin, toit };
    mode = 'vol';
    trajet = null; vel.x = vel.z = 0;
    majCalque();
  }
  function majVol(now) {
    const u = clamp((now - vol.t0) / vol.dur, 0, 1), e = doux(u);
    const exz = vol.profil === 'monter' ? entree(u) * 0.35 + doux(u) * 0.65 : vol.profil === 'descendre' ? sortie(u) : e;
    const ey = vol.profil === 'monter' ? sortie(u) : vol.profil === 'descendre' ? entree(u) * 0.4 + doux(u) * 0.6 : e;
    P.set(vol.a.x + (vol.b.x - vol.a.x) * exz, vol.a.y + (vol.b.y - vol.a.y) * ey, vol.a.z + (vol.b.z - vol.a.z) * exz);
    qc.slerpQuaternions(vol.qa, vol.qb, e);
    T.copy(P).add(D.set(0, 0, -1).applyQuaternion(qc).multiplyScalar(4));
    const fov = vol.fa + (vol.fb - vol.fa) * e;
    regard.pos.copy(P); regard.tgt.copy(T); regard.fov = fov;
    scene.setCamera(P, T, fov);
    if (vol.toit === 'remettre' && P.y < 3.2) { scene.setToitFantome(false); vol.toit = null; }
    majCarte();
    if (u >= 1) { const f = vol.fin; mode = vol.vers; vol = null; f?.(); majLieu(); majCalque(); }
  }

  // ------------------------------------------------------------------ marche
  function praticable(x, z, x0, z0) {
    if (!g.praticable(x, z, r(), zone())) return false;
    return !(Math.abs(g.hauteur(x, z, NaN) - g.hauteur(x0, z0, NaN)) > pasMax() + 0.005);
  }
  function deplacer(dx, dz) {
    const x0 = moi.x, z0 = moi.z;
    if (praticable(x0 + dx, z0 + dz, x0, z0)) { moi.x += dx; moi.z += dz; return true; }
    if (Math.abs(dx) > 1e-5 && praticable(x0 + dx, z0, x0, z0)) { moi.x += dx; vel.z *= 0.6; return true; }   // on glisse le long du mur
    if (Math.abs(dz) > 1e-5 && praticable(x0, z0 + dz, x0, z0)) { moi.z += dz; vel.x *= 0.6; return true; }
    vel.x = vel.z = 0;
    return false;
  }
  function marcher(dt) {
    let bouge = false;
    const t = (c) => touches.has(c);
    const av = (t('KeyW') || t('ArrowUp') ? 1 : 0) - (t('KeyS') || t('ArrowDown') ? 1 : 0);
    const lat = (t('KeyD') ? 1 : 0) - (t('KeyA') ? 1 : 0);
    const rot = (t('ArrowLeft') ? 1 : 0) - (t('ArrowRight') ? 1 : 0);
    if (rot) { moi.yaw += rot * 1.7 * dt; bouge = true; }
    let tx = 0, tz = 0;
    if (av || lat) {
      const vmax = (t('ShiftLeft') || t('ShiftRight') ? 2.8 : 1.5) * (fauteuil ? 0.8 : 1);
      const fx = -Math.sin(moi.yaw), fz = -Math.cos(moi.yaw), rx = Math.cos(moi.yaw), rz = -Math.sin(moi.yaw);
      tx = fx * av + rx * lat; tz = fz * av + rz * lat;
      const n = Math.hypot(tx, tz); tx = tx / n * vmax; tz = tz / n * vmax;
      if (trajet) finTrajet();
      vu();
    }
    const a = 1 - Math.exp(-dt * 9);
    vel.x += (tx - vel.x) * a; vel.z += (tz - vel.z) * a;
    if (Math.abs(vel.x) + Math.abs(vel.z) > 0.004) { deplacer(vel.x * dt, vel.z * dt); bouge = true; } else vel.x = vel.z = 0;
    if (trajet) { suivre(dt); bouge = true; }
    // hauteur des yeux : suit le sol (marches, pas sur l'eau) et la position (debout, assis)
    moi.oeil += (moi.oeilCible - moi.oeil) * (1 - Math.exp(-dt * 4));
    const ys = g.hauteur(moi.x, moi.z, NaN); if (!Number.isNaN(ys)) ySol = ys;
    const yc = ySol + moi.oeil;
    if (Math.abs(yc - moi.y) > 0.0004) { moi.y += (yc - moi.y) * (1 - Math.exp(-dt * 7)); bouge = true; }
    if (Math.abs(moi.fov - fovCible) > 0.02) { moi.fov += (fovCible - moi.fov) * (1 - Math.exp(-dt * 10)); bouge = true; }
    return bouge;
  }
  // suivre un chemin : accélère, ralentit à l'arrivée ; le regard suit la marche, puis se pose sur la vue choisie
  function suivre(dt) {
    const Tj = trajet;
    let rest = 0;
    if (Tj.i < Tj.pts.length - 1) {
      rest = Math.hypot(Tj.pts[Tj.i + 1].x - moi.x, Tj.pts[Tj.i + 1].z - moi.z);
      for (let s = Tj.i + 1; s < Tj.pts.length - 1; s++) rest += Math.hypot(Tj.pts[s + 1].x - Tj.pts[s].x, Tj.pts[s + 1].z - Tj.pts[s].z);
    }
    const VMAX = fauteuil ? 1.25 : 1.85, ACC = 2.6;
    Tj.v = Math.min(Tj.v + ACC * dt, VMAX, Math.sqrt(2 * ACC * rest) + 0.04);
    let d = Tj.v * dt;
    while (d > 0 && Tj.i < Tj.pts.length - 1) {
      const b = Tj.pts[Tj.i + 1], dx = b.x - moi.x, dz = b.z - moi.z, L = Math.hypot(dx, dz);
      if (L <= d) { moi.x = b.x; moi.z = b.z; d -= L; Tj.i++; } else { moi.x += dx / L * d; moi.z += dz / L * d; d = 0; }
    }
    if (!Tj.regardLibre) {
      const b = Tj.pts[Math.min(Tj.i + 1, Tj.pts.length - 1)], dx = b.x - moi.x, dz = b.z - moi.z;
      let cy = Math.hypot(dx, dz) > 0.05 ? Math.atan2(-dx, -dz) : moi.yaw, cp = -0.05;
      if (Tj.fin) { const w = lisse(clamp(1 - rest / Math.max(1.4, Tj.L * 0.45), 0, 1)); cy += ecart(Tj.fin.yaw, cy) * w; cp += (Tj.fin.pitch - cp) * w; }
      const k = 1 - Math.exp(-dt * 3.4);
      moi.yaw += ecart(cy, moi.yaw) * k;
      moi.pitch += (cp - moi.pitch) * k * 0.7;
    }
    if (Tj.i >= Tj.pts.length - 1) {
      if (Tj.fin && !Tj.regardLibre && (Math.abs(ecart(Tj.fin.yaw, moi.yaw)) > 0.01 || Math.abs(Tj.fin.pitch - moi.pitch) > 0.01)) {
        const k = 1 - Math.exp(-dt * 4); moi.yaw += ecart(Tj.fin.yaw, moi.yaw) * k; moi.pitch += (Tj.fin.pitch - moi.pitch) * k;   // on finit de tourner sur place
      } else finTrajet();
    }
  }
  function finTrajet() { trajet = null; reticule.userData.fixe = false; cacherReticule(); majChemin(); }
  function allerVers(x, z, fin = null, { message = null } = {}) {
    if (!g) return false;
    const ch = g.chemin(moi.x, moi.z, x, z, r(), zone(), pasMax());
    if (!ch) { if (message) dire(message); return false; }
    const bout = ch[ch.length - 1];
    if (ch.length < 2) { if (fin) trajet = { pts: [bout], i: 0, v: 0, fin, regardLibre: false, L: 0 }; return true; }
    let L = 0; for (let s = 0; s < ch.length - 1; s++) L += Math.hypot(ch[s + 1].x - ch[s].x, ch[s + 1].z - ch[s].z);
    trajet = { pts: ch, i: 0, v: Math.hypot(vel.x, vel.z), fin, regardLibre: false, L };
    vel.x = vel.z = 0;
    poserReticule(bout.x, g.hauteur(bout.x, bout.z, ySol), bout.z, true);
    majChemin();
    if (message && Math.hypot(bout.x - x, bout.z - z) > 1.2) dire(message);
    return true;
  }
  // point visé au sol depuis l'écran (au-dessus du mobilier bas, à travers les baies) ; mur : on s'arrête devant
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function rayonEcran(cx, cy) {
    const rc = renderer.domElement.getBoundingClientRect();
    ndc.set((cx - rc.left) / rc.width * 2 - 1, -((cy - rc.top) / rc.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    return ray.ray;
  }
  function cibleSol(cx, cy) {
    if (!g) return null;
    const R = rayonEcran(cx, cy);
    if (mode === 'marche' && R.direction.y > 0.03) return null;          // plafond, ciel : rien à viser
    const h = g.viser(R.origin, R.direction, mode === 'maquette' ? 140 : 60);
    if (!h) return null;
    let { x, z } = h;
    if (h.mur) {
      const dx = R.origin.x - x, dz = R.origin.z - z, L = Math.hypot(dx, dz) || 1, recul = r() + 0.18;
      x += dx / L * recul; z += dz / L * recul;
    }
    const zn = zone();
    if (!g.praticable(x, z, r(), zn)) {
      const k = g.proche(x, z, r(), zn, h.mur ? 1.2 : mode === 'maquette' ? 1.6 : 0.8);
      if (k < 0) return null;
      ({ x, z } = g.centre(k));
    }
    return { x, z, y: g.hauteur(x, z, 0), mur: h.mur };
  }

  // ------------------------------------------------------------------ réticule au sol (survol, destination)
  const reticule = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const cx = cv.getContext('2d');
    const grad = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0.55)'); grad.addColorStop(0.16, 'rgba(255,255,255,0.5)'); grad.addColorStop(0.2, 'rgba(255,255,255,0.08)');
    grad.addColorStop(0.74, 'rgba(255,255,255,0.1)'); grad.addColorStop(0.8, 'rgba(255,255,255,0.95)'); grad.addColorStop(0.9, 'rgba(255,255,255,0.95)'); grad.addColorStop(0.96, 'rgba(255,255,255,0)');
    cx.fillStyle = grad; cx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.NoColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    }));
    m.renderOrder = 60; m.visible = false; m.frustumCulled = false; m.userData = { fixe: false, t0: 0 };
    scene.scene.add(m);
    return m;
  })();
  function poserReticule(x, y, z, fixe = false) {
    reticule.position.set(x, y + 0.012, z);
    const s = mode === 'maquette' ? 0.9 : fauteuil ? 0.8 : 0.5;
    reticule.scale.setScalar(s);
    reticule.visible = true;
    reticule.userData.fixe = fixe; reticule.userData.t0 = performance.now();
    reticule.material.opacity = fixe ? 0.95 : 0.7;
    scene.invalidate();
  }
  function cacherReticule() { if (reticule.visible) { reticule.visible = false; scene.invalidate(); } }
  function majSurvol() {
    if (!survol || reticule.userData.fixe || mode === 'vol' || outil === 'mesure') { if (!reticule.userData.fixe && (outil === 'mesure' || mode === 'vol')) cacherReticule(); return; }
    const c = cibleSol(survol.x, survol.y);
    survol = null;
    if (c) poserReticule(c.x, c.y, c.z); else cacherReticule();
  }

  // ------------------------------------------------------------------ gestes
  const pointeurs = new Map();
  let appui = null, pincement = null;
  const ecartP = () => { const [a, b] = [...pointeurs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  surf.addEventListener('pointerdown', (e) => {
    if (!actif) return;
    pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() });
    try { surf.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
    if (pointeurs.size === 1) { appui = { moved: false }; orbite.vAz = 0; }
    if (pointeurs.size === 2) { pincement = { d0: ecartP(), fov0: fovCible, dist0: orbite.distCible }; if (appui) appui.moved = true; }
  });
  surf.addEventListener('pointermove', (e) => {
    if (!actif) return;
    const p = pointeurs.get(e.pointerId);
    if (!p) { if (e.pointerType === 'mouse') survol = { x: e.clientX, y: e.clientY }; return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointeurs.size >= 2 && pincement) {
      const k = pincement.d0 / Math.max(20, ecartP());
      if (mode === 'maquette') orbite.distCible = clamp(pincement.dist0 * k, 12, 80); else fovCible = clamp(pincement.fov0 * k, 34, 88);
      vu();
      return;
    }
    if (!appui) return;
    if (!appui.moved && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 6) appui.moved = true;
    if (!appui.moved || mode === 'vol') return;
    glisse = true;
    if (mode === 'maquette') {
      orbite.az -= dx * 0.0058; orbite.el = clamp(orbite.el + dy * 0.004, 0.32, 1.45);
      orbite.vAz = -dx * 0.0058 * 50;
    } else {
      const k = (mobile ? 0.0062 : 0.0042) * (moi.fov / 60);
      moi.yaw += dx * k; moi.pitch = clamp(moi.pitch + dy * k * 0.8, -1.25, 1.05);
      if (trajet) trajet.regardLibre = true;
    }
    vu(); appliquer();
  });
  const relache = (e) => {
    const p = pointeurs.get(e.pointerId);
    if (!p) return;
    pointeurs.delete(e.pointerId);
    if (e.type === 'pointerup' && appui && !appui.moved && pointeurs.size === 0 && performance.now() - p.t0 < 550) toucher(e.clientX, e.clientY);
    if (pointeurs.size < 2) pincement = null;
    if (pointeurs.size === 0) { appui = null; glisse = false; }
  };
  surf.addEventListener('pointerup', relache);
  surf.addEventListener('pointercancel', relache);
  surf.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pointeurs.size && !reticule.userData.fixe) cacherReticule(); });
  surf.addEventListener('wheel', (e) => {
    if (!actif) return;
    e.preventDefault();
    const dy = clamp(e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY, -240, 240);
    if (mode === 'maquette') orbite.distCible = clamp(orbite.distCible * Math.exp(dy * 0.001), 12, 80);
    else fovCible = clamp(fovCible + dy * 0.04, 34, 88);
    vu();
  }, { passive: false });
  surf.addEventListener('contextmenu', (e) => e.preventDefault());

  function toucher(cx, cy) {
    vu();
    if (outil === 'mesure') { mesurer(cx, cy); return; }
    if (mode === 'vol' || !g) return;
    if (mode === 'maquette') { descendre(cx, cy); return; }
    const c = cibleSol(cx, cy);
    if (!c) { refus(cx, cy); return; }
    allerVers(c.x, c.z);
  }
  function refus(cx, cy) {
    const R = rayonEcran(cx, cy), h = g?.viser(R.origin, R.direction, 60);
    if (fauteuil && h && !h.mur && g.praticable(h.x, h.z, PIETON, g.zone(PIETON, REF))) dire('En fauteuil, on n’y accède pas d’ici.');
  }

  // clavier : ZQSD / WASD (touches physiques), flèches ; Échap : panneau, puis visite
  const MOUV = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
  window.addEventListener('keydown', (e) => {
    if (!actif) return;
    if (e.key === 'Escape') { if (outil) ouvrirPanneau(null); else fermer(); e.preventDefault(); return; }
    if (e.target.closest?.('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!MOUV.has(e.code)) return;
    if (mode === 'maquette' && /Arrow/.test(e.code)) {
      if (e.code === 'ArrowLeft') orbite.vAz = 1.4; else if (e.code === 'ArrowRight') orbite.vAz = -1.4;
      else orbite.distCible = clamp(orbite.distCible * (e.code === 'ArrowUp' ? 0.9 : 1.1), 12, 80);
      e.preventDefault(); return;
    }
    touches.add(e.code);
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => touches.delete(e.code));
  window.addEventListener('blur', () => touches.clear());

  // ------------------------------------------------------------------ vue maquette
  function versMaquette() {
    if (mode !== 'marche') return;
    finTrajet();
    orbite.az = moi.yaw + 0.35;
    ajusterOrbite();
    scene.setToitFantome(true);
    voler('maquette', poseOrbite(), { dur: 1900, profil: 'monter' });
    majMode('maquette');
  }
  function descendre(cx, cy) {
    const c = cibleSol(cx, cy);
    if (!c) { dire(fauteuil ? 'En fauteuil, on n’y accède pas.' : 'Touchez un sol où l’on peut marcher.'); return; }
    const yaw = Math.atan2(-(c.x - regard.pos.x), -(c.z - regard.pos.z));
    descendreEn(c.x, c.z, { yaw, pitch: -0.05 });
  }
  function descendreEn(x, z, fin) {
    if (!g) return;
    let px = x, pz = z;
    if (!g.praticable(x, z, r(), zone())) { const k = g.proche(x, z, r(), zone(), 3); if (k < 0) return; ({ x: px, z: pz } = g.centre(k)); }
    moi.x = px; moi.z = pz; ySol = g.hauteur(px, pz, 0); moi.y = ySol + moi.oeil;
    moi.yaw = fin?.yaw ?? moi.yaw; moi.pitch = fin?.pitch ?? -0.05;
    moi.fov = fovCible = mobile ? 74 : 60;
    cacherReticule();
    voler('marche', poseMarche(), { dur: 2000, profil: 'descendre', toit: 'remettre' });
    majMode('marche');
  }
  function tourner(dt) {
    let bouge = false;
    if (!glisse && Math.abs(orbite.vAz) > 0.002) { orbite.az += orbite.vAz * dt; orbite.vAz *= Math.exp(-dt * 3.2); bouge = true; }
    if (Math.abs(orbite.dist - orbite.distCible) > 0.01) { orbite.dist += (orbite.distCible - orbite.dist) * (1 - Math.exp(-dt * 8)); bouge = true; }
    return bouge;
  }
  function majMode(m) {
    const b = bouton('vue');
    b.setAttribute('aria-pressed', String(m === 'maquette'));
    b.querySelector('span').textContent = m === 'maquette' ? 'Marcher' : 'Maquette';
    root.classList.toggle('maquette', m === 'maquette');
  }

  // ------------------------------------------------------------------ mini-plan
  let carteSx = null, svgMoi = null, svgCone = null, svgChemin = null;
  function construireCarte(d) {
    const [x0, z0, x1, z1] = EMPRISE;
    const sx = (x) => ((x - x0) / (x1 - x0) * 212), sz = (z) => ((z - z0) / (z1 - z0) * 222);
    carteSx = { sx, sz };
    let s = `<svg viewBox="0 0 212 222" role="img" aria-label="Plan de la maison et position">`;
    s += `<rect x="${sx(-10.4).toFixed(1)}" y="${sz(-8.4).toFixed(1)}" width="${(sx(10.4) - sx(-10.4)).toFixed(1)}" height="${(sz(8.4) - sz(-8.4)).toFixed(1)}" fill="#e3dccf"/>`;
    for (const p of d.pieces) {
      const [a, b, c, e] = p.rect;
      s += `<rect class="mm-piece" data-piece="${p.id}" x="${sx(a).toFixed(1)}" y="${sz(b).toFixed(1)}" width="${(sx(c) - sx(a)).toFixed(1)}" height="${(sz(e) - sz(b)).toFixed(1)}"><title>${p.nom}</title></rect>`;
    }
    s += '<path d="';
    for (let i = 0; i < d.murs.length; i += 4) s += `M${sx(d.murs[i]).toFixed(1)} ${sz(d.murs[i + 1]).toFixed(1)}L${sx(d.murs[i + 2]).toFixed(1)} ${sz(d.murs[i + 3]).toFixed(1)}`;
    s += '" stroke="#26231f" stroke-width="1.1" fill="none"/>';
    s += '<polyline class="mm-chemin" points=""/><path class="mm-cone" d=""/><circle class="mm-moi" r="4.2"/></svg>';
    carte.innerHTML = s;
    svgMoi = carte.querySelector('.mm-moi'); svgCone = carte.querySelector('.mm-cone'); svgChemin = carte.querySelector('.mm-chemin');
    carte.querySelectorAll('.mm-piece').forEach((el) => el.addEventListener('click', () => { vu(); allerPiece(el.dataset.piece); }));
  }
  function majCarte() {
    if (!svgMoi) return;
    const X = carteSx.sx(regard.pos.x), Z = carteSx.sz(regard.pos.z);
    svgMoi.setAttribute('cx', X.toFixed(1)); svgMoi.setAttribute('cy', Z.toFixed(1));
    D.subVectors(regard.tgt, regard.pos);
    const a = Math.atan2(D.z, D.x), w = THREE.MathUtils.degToRad(regard.fov * 0.75), L = 26;
    svgCone.setAttribute('d', `M${X.toFixed(1)} ${Z.toFixed(1)}L${(X + Math.cos(a - w / 2) * L).toFixed(1)} ${(Z + Math.sin(a - w / 2) * L).toFixed(1)}A${L} ${L} 0 0 1 ${(X + Math.cos(a + w / 2) * L).toFixed(1)} ${(Z + Math.sin(a + w / 2) * L).toFixed(1)}Z`);
  }
  function majChemin() {
    if (!svgChemin) return;
    svgChemin.setAttribute('points', trajet ? trajet.pts.map((p) => `${carteSx.sx(p.x).toFixed(1)},${carteSx.sz(p.z).toFixed(1)}`).join(' ') : '');
  }
  function allerPiece(id) {
    if (!g || mode === 'vol') return;
    const n = NOEUDS[PIECE_VUE[id]], p = pieces.find((q) => q.id === id);
    if (!p) return;
    const tx = n ? n.p[0] : p.x, tz = n ? n.p[1] : p.z;
    let fin = null;
    if (n?.vue) { const vx = n.vue[0] - tx, vy = n.vue[1] - ((n.y || 0) + moi.oeilCible), vz = n.vue[2] - tz; fin = { yaw: Math.atan2(-vx, -vz), pitch: Math.atan2(vy, Math.hypot(vx, vz)) }; }
    const nom = TITRES[id] || p.nom;
    const msg = id === 'Bureau' ? 'Le bureau est fermé : on le voit à travers sa porte vitrée.'
      : fauteuil ? `En fauteuil, on n’entre pas dans ${nom.charAt(0).toLowerCase() + nom.slice(1)} : le passage est trop étroit.` : `${nom} n’est pas accessible d’ici.`;
    if (mode === 'maquette') { descendreEn(tx, tz, fin); return; }
    allerVers(tx, tz, fin, { message: msg });
  }

  // ------------------------------------------------------------------ soleil
  let refSol = null;          // position du film : { dir, hauteur, azimut, decl, heure, jour }
  const sol = { jour: 'film', heure: 10.64 };
  const solDir = new THREE.Vector3();
  const elSol = { heure: $('#sol-heure'), date: $('#sol-date'), ou: $('#sol-ou'), curseur: $('#sol-curseur'), lever: $('#sol-lever'), coucher: $('#sol-coucher'), jouer: $('#sol-jouer') };
  function initSoleil() {
    if (refSol || !reglable()) return;
    const c = relight.meta.cles.find((k) => k.nom === 'ref');
    const inv = SOLEIL.inverser(c.hauteur, c.azimut);
    refSol = { dir: new THREE.Vector3(...c.dir), hauteur: c.hauteur, azimut: c.azimut, ...inv };
    sol.jour = 'film'; sol.heure = inv.heure;
  }
  const declJour = () => (sol.jour === 'film' ? refSol.decl : SOLEIL.declinaison(sol.jour));
  function appliquerSoleil() {
    if (!refSol) return;
    let p;
    if (sol.jour === 'film' && Math.abs(sol.heure - refSol.heure) < 0.5 / 60) p = refSol;
    else p = SOLEIL.position(declJour(), sol.heure, solDir);
    scene.setSoleil(p);
    const J = SOLEIL.jour(declJour());
    elSol.heure.textContent = SOLEIL.libelleHeure(sol.heure);
    elSol.date.textContent = sol.jour === 'film' ? `${SOLEIL.libelleJour(refSol.jour)} · comme dans le film` : SOLEIL.libelleJour(sol.jour);
    elSol.ou.textContent = p.hauteur > 0.3 ? `Soleil à ${Math.round(p.hauteur)}°, ${BOUSSOLE[Math.round(((p.azimut % 360) + 360) % 360 / 22.5) % 16]}` : 'Soleil couché';
    elSol.curseur.min = (J.lever - 0.35).toFixed(3); elSol.curseur.max = (J.coucher + 0.35).toFixed(3);
    elSol.curseur.value = sol.heure.toFixed(3);
    elSol.curseur.setAttribute('aria-valuetext', `${SOLEIL.libelleHeure(sol.heure)}, ${elSol.date.textContent}`);
    elSol.lever.textContent = 'lever ' + SOLEIL.libelleHeure(J.lever); elSol.coucher.textContent = 'coucher ' + SOLEIL.libelleHeure(J.coucher);
    root.querySelectorAll('[data-jour]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.jour === String(sol.jour))));
  }
  elSol.curseur.addEventListener('input', () => { arreterJournee(); sol.heure = +elSol.curseur.value; appliquerSoleil(); vu(); });
  root.querySelectorAll('[data-jour]').forEach((b) => b.addEventListener('click', () => {
    arreterJournee();
    sol.jour = b.dataset.jour === 'film' ? 'film' : +b.dataset.jour;
    if (sol.jour === 'film') sol.heure = refSol.heure;
    else { const J = SOLEIL.jour(declJour()); sol.heure = clamp(sol.heure, J.lever + 0.2, J.coucher - 0.2); }
    appliquerSoleil();
  }));
  // la journée défile (environ 16 s du lever au coucher)
  elSol.jouer.addEventListener('click', () => {
    if (journee) { arreterJournee(); return; }
    const J = SOLEIL.jour(declJour());
    if (sol.heure > J.coucher - 0.3 || sol.heure < J.lever) sol.heure = J.lever + 0.15;
    if (sol.jour === 'film') sol.jour = refSol.jour;
    journee = { h0: sol.heure, h1: J.coucher + 0.2, t0: performance.now() };
    journee.dur = 16000 * (journee.h1 - journee.h0) / (J.coucher - J.lever);
    elSol.jouer.setAttribute('aria-pressed', 'true'); elSol.jouer.querySelector('span').textContent = 'Pause';
  });
  function arreterJournee() {
    if (!journee) return;
    journee = null;
    elSol.jouer.setAttribute('aria-pressed', 'false'); elSol.jouer.querySelector('span').textContent = 'La journée';
  }
  function majJournee(now) {
    const u = clamp((now - journee.t0) / journee.dur, 0, 1);
    sol.heure = journee.h0 + (journee.h1 - journee.h0) * u;
    appliquerSoleil();
    if (u >= 1) arreterJournee();
  }

  // ------------------------------------------------------------------ mobilier
  const surfaceMaison = (gr) => pieces.filter((p) => p.id !== 'Patio').reduce((a, p) => a + gr.surface(p.rect), 0);
  // la lumière de la maison vide et sa grille de marche arrivent avant que le mobilier ne s'efface
  // (préchargées pendant la visite ; au pire 2,5 s d'attente, puis l'effacement part quand même)
  const preparerVide = () => Promise.all([
    scene.chargerVide?.(),
    grilles.vide ? grilles.vide : chargerGrille(BASE, 'nav_vide.png').then((gr) => (grilles.vide = gr)).catch(() => null),
  ]);
  bouton('meubles').addEventListener('click', async () => {
    vu();
    meublesVisibles = !meublesVisibles;
    const b = bouton('meubles');
    b.setAttribute('aria-pressed', String(meublesVisibles));
    const effacer = () => { animMeubles = { de: meubles.dissout.value, vers: meublesVisibles ? 0 : 1, t0: performance.now(), dur: 1500 }; };
    if (meublesVisibles) { effacer(); return; }
    b.classList.add('attente');
    await Promise.race([preparerVide(), new Promise((r) => setTimeout(r, 2500))]);
    b.classList.remove('attente');
    if (meublesVisibles || !actif) return;            // re-cliqué ou visite fermée pendant l'attente
    effacer();
    if (grilles.vide) { changerGrille(grilles.vide); dire(`Sans mobilier : ${Math.round(surfaceMaison(grilles.vide))} m² de sol libre (${Math.round(surfaceMaison(grilles.plein))} m² meublé).`); }
  });
  function majMeubles(now) {
    const A = animMeubles, u = clamp((now - A.t0) / A.dur, 0, 1);
    scene.setMeubles(A.de + (A.vers - A.de) * doux(u));
    if (u >= 1) {
      animMeubles = null;
      if (meublesVisibles && g !== grilles.plein) { changerGrille(grilles.plein); reposer(); }
    }
  }
  function changerGrille(gr) {
    if (!gr || gr === g) return;
    g = gr;
    if (trajet) finTrajet();
    majCalque(true);
    if (outil === 'acces') majAcces();
  }
  // après un changement (mobilier revenu, passage en fauteuil) : si l'on se trouve hors zone, on rejoint le point le plus proche
  function reposer() {
    if (!g || mode !== 'marche') return;
    if (g.praticable(moi.x, moi.z, r(), zone())) return;
    const k = g.proche(moi.x, moi.z, r(), zone(), 8);
    if (k < 0) return;
    const c = g.centre(k);
    const ch = g.chemin(moi.x, moi.z, c.x, c.z, PIETON, g.zone(PIETON, REF)) || [{ x: moi.x, z: moi.z }, c];
    let L = 0; for (let s = 0; s < ch.length - 1; s++) L += Math.hypot(ch[s + 1].x - ch[s].x, ch[s + 1].z - ch[s].z);
    trajet = { pts: ch.length > 1 ? ch : [{ x: moi.x, z: moi.z }, c], i: 0, v: 0, fin: null, regardLibre: true, L };
  }

  // ------------------------------------------------------------------ finitions : murs et sol
  const nuancier = $('#murs-nuancier'), nuancierSol = $('#sol-nuancier');
  nuancier.innerHTML = MURS.map((m) => `<button type="button" data-murs="${m.id}" aria-pressed="${m.id === 'origine'}"><i style="background:${m.apercu || m.c}"></i><span>${m.nom}</span></button>`).join('');
  nuancier.querySelectorAll('[data-murs]').forEach((b) => b.addEventListener('click', () => choisirMurs(b.dataset.murs)));
  nuancierSol.innerHTML = SOLS_UI.map((m) => `<button type="button" data-sol="${m.id}" aria-pressed="${m.id === 'travertin'}"><i class="sol-${m.id}" style="background-color:${m.apercu}"></i><span>${m.nom}</span></button>`).join('');
  nuancierSol.querySelectorAll('[data-sol]').forEach((b) => b.addEventListener('click', () => choisirSol(b.dataset.sol)));
  function choisirMurs(id) {
    const m = MURS.find((x) => x.id === id) || MURS[0];
    mursId = m.id;
    scene.setPeinture(m.c ? new THREE.Color(m.c) : null);
    nuancier.querySelectorAll('[data-murs]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.murs === mursId)));
  }
  function choisirSol(id) {
    const m = SOLS_UI.find((x) => x.id === id) || SOLS_UI[0];
    solId = m.id;
    scene.setSol(m.id);
    nuancierSol.querySelectorAll('[data-sol]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sol === solId)));
  }

  // ------------------------------------------------------------------ mesures (une touche : la cote perpendiculaire)
  const cotes = [];
  const matCote = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
  // près de l'œil, le trait s'efface (une cote qui passe au ras de la caméra barrait l'écran d'une bande blanche)
  matCote.onBeforeCompile = (s) => {
    s.vertexShader = 'varying float vCoteZ;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vCoteZ = -mvPosition.z;');
    s.fragmentShader = 'varying float vCoteZ;\n' + s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.a *= smoothstep(0.9, 2.6, vCoteZ);');
  };
  matCote.customProgramCacheKey = () => 'cote-proche';
  const geoTige = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), geoBout = new THREE.CircleGeometry(1, 24);
  const Y = new THREE.Vector3(0, 1, 0), Zv = new THREE.Vector3(0, 0, 1);
  function mesurer(cx, cy) {
    const h = scene.viser(cx, cy, { verre: true });
    if (!h) return;
    const R = rayonEcran(cx, cy);
    const n = h.normale.clone();
    if (n.dot(R.direction) > 0) n.negate();
    const vertical = Math.abs(n.y) > 0.7;
    const dir = vertical ? new THREE.Vector3(0, Math.sign(n.y), 0) : new THREE.Vector3(n.x, 0, n.z).normalize();
    const o = h.point.clone().addScaledVector(dir, 0.004);
    const h2 = scene.lancer(o, dir, 40, { verre: true });
    if (!h2) { dire(vertical && n.y > 0 ? 'Ciel ouvert : rien au-dessus.' : 'Rien en face à moins de 40 m.'); return; }
    ajouterCote(h.point, h2.point, vertical);
  }
  function ajouterCote(a, b, vertical) {
    const grp = new THREE.Group();
    const L = a.distanceTo(b), d = D.subVectors(b, a).normalize().clone();
    const ep = clamp(regard.pos.distanceTo(a) * 0.0016, 0.004, 0.02);
    const tige = new THREE.Mesh(geoTige, matCote);
    tige.position.copy(a).add(b).multiplyScalar(0.5); tige.quaternion.setFromUnitVectors(Y, d); tige.scale.set(ep, L, ep);
    grp.add(tige);
    for (const p of [a, b]) {
      const bt = new THREE.Mesh(geoBout, matCote);
      bt.position.copy(p).addScaledVector(d, p === a ? 0.003 : -0.003); bt.quaternion.setFromUnitVectors(Zv, d); bt.scale.setScalar(ep * 6);
      grp.add(bt);
    }
    grp.traverse((o) => { o.renderOrder = 61; });
    scene.scene.add(grp);
    const el = document.createElement('span');
    el.className = 'cote';
    el.textContent = `${vertical ? '↕' : '↔'} ${fr(L)} m`;
    etiq.appendChild(el);
    cotes.push({ grp, el, milieu: tige.position.clone(), a: a.clone(), b: b.clone() });
    while (cotes.length > 4) retirerCote(cotes.shift());
    $('#mesure-effacer').hidden = false;
    scene.invalidate();
  }
  function retirerCote(c) { scene.scene.remove(c.grp); c.el.remove(); }
  function effacerCotes() { while (cotes.length) retirerCote(cotes.pop()); $('#mesure-effacer').hidden = true; scene.invalidate(); }
  $('#mesure-effacer').addEventListener('click', effacerCotes);

  // étiquettes projetées (cotes, cercles de giration)
  // une cote dont le milieu sort de l'écran (le mur d'en face est derrière soi, téléphone en hauteur) garde
  // son étiquette : elle glisse sur la partie visible du trait, au plus près du milieu
  const pp = {}, pCote = new THREE.Vector3();
  const T_COTE = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82, 0.1, 0.9];
  const ronds = [];
  function placer() {
    if (!actif) return;
    const W = innerWidth, H = innerHeight;
    for (const c of [...cotes, ...ronds]) {
      if (c.el.hidden) continue;
      let s = null;
      if (c.a) {
        for (const t of T_COTE) {
          const q = scene.project(pCote.lerpVectors(c.a, c.b, t), pp);
          if (q && q.x > 48 && q.x < W - 48 && q.y > 64 && q.y < H - 96) { s = q; break; }
        }
      } else {
        const q = scene.project(c.milieu, pp);
        if (q && q.x > -40 && q.x < W + 40 && q.y > -20 && q.y < H + 20) s = q;
      }
      c.el.style.visibility = s ? 'visible' : 'hidden';
      if (s) c.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }

  // ------------------------------------------------------------------ accessibilité en fauteuil
  const modeFauteuil = $('#acces-mode'), listeAcces = $('#acces-liste');
  modeFauteuil.addEventListener('change', () => basculerFauteuil(modeFauteuil.checked));
  function basculerFauteuil(on) {
    fauteuil = on;
    modeFauteuil.checked = on;
    moi.oeilCible = on ? OEIL_FAUTEUIL : OEIL_PIED;
    bouton('acces').classList.toggle('actif', on);
    if (trajet) finTrajet();
    reposer();
    majCalque();
    if (on) dire('En fauteuil : regard à 1,20 m, passages de 0,83 m au moins, ressauts de 2 cm au plus.');
  }
  const marcheRue = new WeakMap();
  function marcheDeLaRue(gr) {
    if (marcheRue.has(gr)) return marcheRue.get(gr);
    const zP = gr.zone(PIETON, REF);
    let kr = -1, zr = -99;
    for (let k = 0; k < zP.length; k++) if (zP[k]) { const z = gr.z0 + (Math.floor(k / gr.nx) + 0.5) * gr.pas; if (z > zr) { zr = z; kr = k; } }
    let pire = 0;
    if (kr >= 0) {
      const c = gr.centre(kr), ch = gr.chemin(c.x, c.z, REF.x, REF.z, PIETON, zP);
      for (let s = 0; ch && s < ch.length - 1; s++) {
        const A = ch[s], B = ch[s + 1], n = Math.ceil(Math.hypot(B.x - A.x, B.z - A.z) / 0.025);
        let prev = gr.hauteur(A.x, A.z, NaN);
        for (let i = 1; i <= n; i++) { const y = gr.hauteur(A.x + (B.x - A.x) * i / n, A.z + (B.z - A.z) * i / n, NaN); if (Math.abs(y - prev) > pire) pire = Math.abs(y - prev); prev = y; }
      }
    }
    const res = { pire, atteinte: kr >= 0 && gr.largeurs(REF, SEUIL_FAUTEUIL)[kr] >= FAUTEUIL };
    marcheRue.set(gr, res);
    return res;
  }
  function majAcces() {
    if (!g) return;
    const LF = g.largeurs(REF, SEUIL_FAUTEUIL), zP = g.zone(PIETON, REF), zF = g.zone(FAUTEUIL, REF, SEUIL_FAUTEUIL);
    const lignes = [];
    const rue = marcheDeLaRue(g);
    lignes.push(rue.atteinte ? { ok: true, t: 'Arrivée depuis la rue', d: 'de plain-pied' }
      : { ok: false, t: 'Arrivée depuis la rue', d: `pas sur l’eau, marche de ${Math.round(rue.pire * 100)} cm au seuil` });
    for (const p of pieces) {
      let best = 0, aPied = false;
      const [a, b, c, e] = p.rect;
      for (let z = b + 0.025; z < e; z += g.pas) for (let x = a + 0.025; x < c; x += g.pas) { const k = g.idx(x, z); if (k < 0) continue; if (LF[k] > best) best = LF[k]; if (zP[k]) aPied = true; }
      const nom = p.nom;
      if (!aPied) lignes.push({ ok: null, t: nom, d: 'porte fermée dans la maquette' });
      else if (best >= FAUTEUIL) { const L = g.plusLarge(p.rect, zF); lignes.push({ ok: true, t: nom, d: L && L.r >= 0.775 ? 'giration Ø 1,50 m possible' : 'accessible, mais sans giration Ø 1,50 m' }); }
      else lignes.push({ ok: false, t: nom, d: `passage de ${fr(passage(best))} m (${fr(PASSAGE_REQUIS)} m requis)` });
    }
    listeAcces.innerHTML = lignes.map((l) => `<li class="${l.ok === true ? 'ok' : l.ok === false ? 'non' : 'neutre'}"><i aria-hidden="true">${l.ok === true ? '✓' : l.ok === false ? '✕' : '–'}</i><b>${l.t}</b><span>${l.d}</span></li>`).join('');
  }
  // calque peint au sol : vert (accessible en fauteuil), ocre (à pied seulement), cercles de giration
  let texCalque = null, calqueGrille = null, calqueVoulu = 0;
  let calqueDu = 0;
  function majCalque(force = false) {
    calqueVoulu = g && (fauteuil || outil === 'acces') ? 1 : 0;
    if (!calqueVoulu || (calqueGrille === g && !force)) { majRonds(); return; }
    calqueGrille = g;
    clearTimeout(calqueDu);
    calqueDu = setTimeout(construireCalque, 30);
  }
  function construireCalque() {
    if (!g) return;
    const { nx, nz } = g, N = nx * nz;
    const zF = g.zone(FAUTEUIL, REF, SEUIL_FAUTEUIL), zP = g.zone(PIETON, REF);
    const cF = g.couverture(zF, FAUTEUIL), cP = g.couverture(zP, PIETON);
    const data = new Uint8Array(N * 4);
    // remplissage léger, liseré net (10 cm) au bord de chaque zone, comme sur un plan d'accessibilité
    const cat = (k) => (cF[k] ? 1 : cP[k] ? 2 : 0);
    const COUL = [null, [92, 190, 146], [232, 158, 74]];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, c = cat(k);
      if (!c) continue;
      let bord = false;
      for (let d = 1; d <= 2 && !bord; d++) {
        bord = i < d || j < d || i + d >= nx || j + d >= nz
          || cat(k - d) !== c || cat(k + d) !== c || cat(k - d * nx) !== c || cat(k + d * nx) !== c;
      }
      const o = k * 4, rgb = COUL[c];
      data[o] = rgb[0]; data[o + 1] = rgb[1]; data[o + 2] = rgb[2]; data[o + 3] = bord ? 215 : 92;
    }
    // cercles de giration (Ø 1,50 m) là où chaque pièce accessible en a la place
    for (const c of ronds) c.el.remove();
    ronds.length = 0;
    for (const p of pieces) {
      const L = g.plusLarge(p.rect, zF);
      if (!L || L.r < 0.775) continue;
      const ce = g.centre(L.k), R = Math.round(0.75 / g.pas), ci = L.k % nx, cj = Math.floor(L.k / nx);
      for (let j = cj - R - 2; j <= cj + R + 2; j++) for (let i = ci - R - 2; i <= ci + R + 2; i++) {
        if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
        const d = Math.hypot(i - ci, j - cj) * g.pas;
        if (Math.abs(d - 0.75) > 0.03) continue;
        const o = (j * nx + i) * 4; data[o] = data[o + 1] = data[o + 2] = 255; data[o + 3] = 235;
      }
      const el = document.createElement('span'); el.className = 'giration'; el.textContent = 'Ø 1,50';
      etiq.appendChild(el);
      ronds.push({ el, milieu: new THREE.Vector3(ce.x, g.hauteur(ce.x, ce.z, 0) + 0.02, ce.z) });
    }
    texCalque?.dispose();
    texCalque = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat);
    texCalque.magFilter = THREE.LinearFilter; texCalque.minFilter = THREE.LinearFilter; texCalque.needsUpdate = true;
    calque.tex.value = texCalque;
    calque.box.value.set(g.x0, g.z0, nx * g.pas, nz * g.pas);
    majRonds();
    scene.invalidate();
  }
  function majRonds() { for (const c of ronds) c.el.hidden = !calqueVoulu; }
  function fondreCalque(dt) {
    const v = calque.f.value, c = calqueVoulu;
    if (Math.abs(v - c) < 0.002) { if (v !== c) { calque.f.value = c; scene.invalidate(); } return; }
    calque.f.value = v + (c - v) * (1 - Math.exp(-dt * 7));
    scene.invalidate();
  }

  // ------------------------------------------------------------------ panneaux d'outils
  function ouvrirPanneau(id) {
    if (id && outil === id) id = null;
    if (id === 'soleil' && !reglable()) { dire('La lumière est fixe sur cette version allégée.'); return; }
    outil = id;
    panneau.hidden = !id;
    panneau.querySelectorAll('[data-panneau]').forEach((s) => { s.hidden = s.dataset.panneau !== id; });
    for (const b of outils) if (b.hasAttribute('aria-expanded')) b.setAttribute('aria-expanded', String(b.dataset.outil === id));
    root.classList.toggle('pn-on', !!id);
    surf.classList.toggle('mesure', id === 'mesure');
    if (id === 'acces') majAcces();
    if (id === 'soleil') appliquerSoleil();
    if (id === 'mesure') cacherReticule();
    majCalque();
  }
  for (const b of outils) {
    const id = b.dataset.outil;
    if (id === 'vue') b.addEventListener('click', () => { vu(); if (mode === 'marche') versMaquette(); else if (mode === 'maquette') { const c = { x: moi.x, z: moi.z }; descendreEn(c.x, c.z, { yaw: Math.atan2(-(c.x - regard.pos.x), -(c.z - regard.pos.z)), pitch: -0.05 }); } });
    else if (id !== 'meubles') b.addEventListener('click', () => { vu(); ouvrirPanneau(id); });
  }
  panneau.querySelectorAll('.pn-fermer').forEach((b) => b.addEventListener('click', () => ouvrirPanneau(null)));
  root.querySelector('[data-libre-fermer]').addEventListener('click', () => fermer());

  // ------------------------------------------------------------------ partage
  let toastT = 0;
  function dire(txt) {
    toast.textContent = txt; toast.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => toast.classList.remove('on'), 4600);
  }
  function lienPartage() {
    const p = new URLSearchParams();
    if (mode === 'maquette') { p.set('vue', 'maquette'); p.set('az', orbite.az.toFixed(2)); p.set('el', orbite.el.toFixed(2)); p.set('d', orbite.dist.toFixed(1)); }
    p.set('x', moi.x.toFixed(2)); p.set('z', moi.z.toFixed(2)); p.set('cap', moi.yaw.toFixed(2)); p.set('incl', moi.pitch.toFixed(2));
    if (refSol && (sol.jour !== 'film' || Math.abs(sol.heure - refSol.heure) > 0.01)) { p.set('h', sol.heure.toFixed(2)); p.set('j', String(sol.jour)); }
    if (!meublesVisibles) p.set('mobilier', '0');
    if (mursId !== 'origine') p.set('murs', mursId);
    if (solId !== 'travertin') p.set('sol', solId);
    if (fauteuil) p.set('fauteuil', '1');
    return `${location.origin}${location.pathname}#visite?${p}`;
  }
  $('#libre-partager').addEventListener('click', async () => {
    const lien = lienPartage();
    let copie = false;
    try { await navigator.clipboard.writeText(lien); copie = true; } catch { copie = false; }
    if (!copie && navigator.share) { try { await navigator.share({ title: 'WM Architech · visite libre', url: lien }); return; } catch { /* annulé */ } }
    dire(copie ? 'Lien copié. Il rouvre la maison ici, à cette heure, avec ces réglages.' : lien);
  });

  // ------------------------------------------------------------------ boucle
  function majExpo(dt) {
    const dedans = mode === 'maquette' || vol?.vers === 'maquette' ? 0 : (lieuCour?.dedans ?? 1);
    const f = reglable() ? Math.max(0.05, relight.cielF.value.g) : 1;
    const cible = (1.04 + 0.5 * dedans) * clamp(Math.pow(1 / f, 0.5), 0.85, 2.2);
    if (expo === null) expo = cible;
    if (Math.abs(cible - expo) < 0.0005) return;
    expo += (cible - expo) * (1 - Math.exp(-dt * 2.2));
    scene.setExposure(Math.round(expo * 1e4) / 1e4);
  }
  function tick(now) {
    if (!actif) return;
    const dt = tPrec ? Math.min(0.05, (now - tPrec) / 1000) : 0.016;
    tPrec = now;
    let bouge = false;
    if (animMeubles) majMeubles(now);
    if (journee) majJournee(now);
    if (vol) majVol(now);
    else if (mode === 'marche' && g) bouge = marcher(dt);
    else if (mode === 'maquette') bouge = tourner(dt);
    if (bouge) appliquer();
    majSurvol();
    if (reticule.visible && reticule.userData.fixe) {
      const u = ((now - reticule.userData.t0) / 900) % 1;
      reticule.material.opacity = 0.65 + 0.3 * Math.cos(u * Math.PI * 2);
      scene.invalidate();
    }
    majExpo(dt);
    fondreCalque(dt);
  }
  function vu() { if (!interaction) { interaction = true; aide.classList.add('vu'); } }

  // ------------------------------------------------------------------ ouverture / fermeture
  let stopTick = null, stopProj = null;
  function lireLien(lien) {
    if (!lien) return null;
    const ancien = /^#visite=([a-z_]+)(?:,(-?[\d.]+),(-?[\d.]+))?/.exec(lien);
    if (ancien) {
      const n = NOEUDS[ancien[1]];
      if (!n) return null;
      const out = { x: n.p[0], z: n.p[1] };
      if (ancien[2] != null) { out.yaw = +ancien[2]; out.pitch = +ancien[3]; }
      else { const vx = n.vue[0] - n.p[0], vy = n.vue[1] - ((n.y || 0) + OEIL_PIED), vz = n.vue[2] - n.p[1]; out.yaw = Math.atan2(-vx, -vz); out.pitch = Math.atan2(vy, Math.hypot(vx, vz)); }
      return out;
    }
    const m = /^#visite\?(.*)$/.exec(lien);
    if (!m) return null;
    const q = new URLSearchParams(m[1]), num = (k) => (q.has(k) && Number.isFinite(+q.get(k)) ? +q.get(k) : null);
    return {
      x: num('x'), z: num('z'), yaw: num('cap'), pitch: num('incl'), h: num('h'), j: q.get('j'),
      maquette: q.get('vue') === 'maquette', az: num('az'), el: num('el'), d: num('d'),
      mobilier: q.get('mobilier') !== '0', murs: q.get('murs'), sol: q.get('sol'), fauteuil: q.get('fauteuil') === '1',
    };
  }
  async function ouvrir(lien = null) {
    if (actif) return;
    actif = true;
    const L = lireLien(lien);
    initSoleil();
    // regard de départ : la caméra du film
    regard.pos.copy(cam.position);
    cam.getWorldDirection(D);
    regard.tgt.copy(cam.position).add(D);
    regard.fov = cam.fov;
    moi.yaw = Math.atan2(-D.x, -D.z); moi.pitch = clamp(Math.asin(clamp(D.y, -1, 1)), -0.6, 0.5);
    moi.x = cam.position.x; moi.z = cam.position.z; moi.fov = fovCible = mobile ? 74 : 60;
    expo = expoRT.value;
    mode = 'marche'; lieuCour = null; interaction = false; aide.classList.remove('vu');
    aide.querySelector('span:last-child').textContent = mobile ? 'Glissez pour regarder · touchez le sol pour avancer' : 'Glissez pour regarder · cliquez au sol pour avancer · ZQSD ou flèches';
    root.hidden = false;
    requestAnimationFrame(() => { root.classList.add('on'); root.querySelector('[data-libre-fermer]').focus({ preventScroll: true }); });
    document.body.classList.add('libre-on');
    tPrec = 0;
    stopTick = scene.addTicker(tick);
    stopProj = scene.addProjecteur(placer);
    bouton('soleil').classList.toggle('indispo', !reglable());
    majMode('marche');
    onOuvre?.();
    // lumière de la maison vide (≈ 1 Mo, 400 ko sur téléphone) : préchargée quand le navigateur est libre
    setTimeout(() => { if (actif) (window.requestIdleCallback || setTimeout)(() => { if (actif) preparerVide(); }, { timeout: 5000 }); }, 6000);
    // grille de marche (8 ko) : chargée à la première visite
    if (!grilles.plein) {
      chargement ??= chargerGrille(BASE).then((gr) => { grilles.plein = gr; return gr; }).catch((e) => { console.warn('grille de marche', e); return null; });
      titre.textContent = 'La maison'; info.textContent = 'Préparation de la marche…';
      await chargement;
      if (!actif) return;
    }
    g = grilles.plein;
    if (!g) { info.textContent = 'La marche n’a pas pu être chargée : glissez pour regarder.'; appliquerLibre(); return; }
    // réglages du lien partagé
    if (L) {
      if (L.fauteuil) { fauteuil = true; modeFauteuil.checked = true; moi.oeilCible = moi.oeil = OEIL_FAUTEUIL; bouton('acces').classList.add('actif'); }
      if (L.murs && MURS.some((m) => m.id === L.murs)) choisirMurs(L.murs);
      if (L.sol && SOLS_UI.some((m) => m.id === L.sol)) choisirSol(L.sol);
      if (L.h != null && refSol) {
        sol.jour = L.j === 'film' || L.j == null ? 'film' : clamp(Math.round(+L.j), 1, 365);
        sol.heure = L.h;
        appliquerSoleil();
      }
      if (L.mobilier === false) bouton('meubles').click();
      if (L.yaw != null) moi.yaw = L.yaw;
      if (L.pitch != null) moi.pitch = clamp(L.pitch, -1.25, 1.05);
      if (L.x != null && L.z != null) { moi.x = L.x; moi.z = L.z; }
    }
    // point de départ : là où l'on est (ou le point du lien), ramené sur un sol praticable
    if (!g.praticable(moi.x, moi.z, r(), zone())) {
      const k = g.proche(moi.x, moi.z, r(), zone(), 4);
      const c = k >= 0 ? g.centre(k) : { x: NOEUDS.galerie_n.p[0], z: NOEUDS.galerie_n.p[1] };
      moi.x = c.x; moi.z = c.z;
    }
    ySol = g.hauteur(moi.x, moi.z, 0); moi.y = ySol + moi.oeil;
    if (L?.maquette) {
      ajusterOrbite();
      if (L.az != null) orbite.az = L.az;
      if (L.el != null) orbite.el = clamp(L.el, 0.32, 1.45);
      if (L.d != null) orbite.dist = orbite.distCible = clamp(L.d, 12, 80);
      scene.setToitFantome(true);
      majMode('maquette');
      if (lien) { mode = 'maquette'; appliquer(); } else voler('maquette', poseOrbite(), { dur: 1600, profil: 'monter' });
    } else if (lien) { mode = 'marche'; appliquer(); }
    else voler('marche', poseMarche(), { dur: 900 });       // du plan du film à la hauteur des yeux
    majLieu();
    majCalque();
  }
  function appliquerLibre() { mode = 'marche'; moi.y = cam.position.y; appliquer(); }
  function fermer() {
    if (!actif) return;
    actif = false;
    vol = null; trajet = null; journee = null; animMeubles = null; arreterJournee();
    touches.clear(); pointeurs.clear(); appui = null; pincement = null; glisse = false;
    if (outil) ouvrirPanneau(null);
    // la maison revient telle que le film la montre
    scene.setToitFantome(false);
    scene.setMeubles(0); meublesVisibles = true; bouton('meubles').setAttribute('aria-pressed', 'true');
    if (g !== grilles.plein) g = grilles.plein;
    choisirMurs('origine'); choisirSol('travertin');
    if (fauteuil) { fauteuil = false; modeFauteuil.checked = false; moi.oeilCible = moi.oeil = OEIL_PIED; bouton('acces').classList.remove('actif'); }
    calqueVoulu = 0; calque.f.value = 0; majRonds();
    if (refSol) { sol.jour = 'film'; sol.heure = refSol.heure; scene.setSoleil(refSol); }
    effacerCotes(); cacherReticule(); majChemin();
    root.classList.remove('on', 'maquette', 'pn-on');
    setTimeout(() => { if (!actif) root.hidden = true; }, 400);
    document.body.classList.remove('libre-on');
    stopTick?.(); stopProj?.();
    onFerme?.();
  }
  // grille préchargée quand le navigateur est libre (la visite s'ouvre alors sans attente)
  const precharger = () => { if (!grilles.plein && !chargement) chargement = chargerGrille(BASE).then((gr) => { grilles.plein = gr; return gr; }).catch(() => null); };
  // jamais pendant l'ouverture : la descente ne doit pas partager le fil principal
  const plusTard = () => (document.body.classList.contains('is-intro') ? setTimeout(plusTard, 1500) : (window.requestIdleCallback || setTimeout)(precharger, { timeout: 4000 }));
  scene.planReady.then(() => setTimeout(plusTard, 9000));
  return { ouvrir, fermer, actif: () => actif };
}
