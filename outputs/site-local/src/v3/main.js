// la feuille de style est liée dans index.html (chargée avant le premier affichage : pas de page nue au lancement)
import * as THREE from 'three';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { createScene } from './scene.js';
import { niveau } from './qualite.js';
import { initVisiteLibre } from './visite.js';
import { initProfils, dejaVenu, marquerVenu } from './profil.js';
import { initEtudes } from './etudes.js';

gsap.registerPlugin(ScrollTrigger);
// pas de recalcul des positions à l'événement « load » : il tombait pendant l'ouverture (près de 90 ms d'un bloc,
// le plan sautait). Elles sont recalculées à la fin de l'ouverture, puis à chaque « load » tardif.
ScrollTrigger.config({ autoRefreshEvents: 'visibilitychange,DOMContentLoaded,resize' });
addEventListener('load', () => { if (introDone) ScrollTrigger.refresh(); });
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const portrait = () => innerHeight > innerWidth * 1.1;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const range = (t, a, b) => clamp01((t - a) / (b - a));
const smooth = (x) => x * x * (3 - 2 * x);
const revenant = dejaVenu();
// la démonstration est un film : on repart toujours du début (le navigateur ne restaure pas le défilement,
// sinon un rafraîchissement laissait l'ouverture par-dessus l'offre). Un lien direct (#offre, #visite=…)
// est lu par le script de tête puis rejoué après l'ouverture.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const lienInitial = window.__lien || '';
// lien de visite : ancien format (#visite=nœud,cap,inclinaison) ou nouveau (#visite?x=…&z=…&h=…)
const lienVisite = /^#visite[=?]/.test(lienInitial);
window.scrollTo(0, 0);

// ------------------------------------------------------------------ défilement doux et sauts directs
const lenis = reduced ? null : new Lenis({ lerp: 0.11, smoothWheel: true, wheelMultiplier: 0.9 });
if (lenis) {
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(250, 33);
  lenis.scrollTo(0, { immediate: true, force: true });
  lenis.stop();
}
const film = $('#film');
const filmY = (p) => film.offsetTop + (film.offsetHeight - innerHeight) * p;
const voile = $('#voile');
// au-delà de deux écrans, on ne fait pas défiler tout le site : fondu, saut, fondu
function sauter(y, { doux = true } = {}) {
  if (typeof y !== 'number') y = y.getBoundingClientRect().top + scrollY;
  y = Math.max(0, y);
  if (doux && Math.abs(y - scrollY) < innerHeight * 2.2) {
    if (lenis) lenis.scrollTo(y, { duration: 1.3 }); else window.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' });
    return;
  }
  voile.classList.add('on');
  setTimeout(() => {
    if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else window.scrollTo(0, y);
    ScrollTrigger.update();
    requestAnimationFrame(() => requestAnimationFrame(() => voile.classList.remove('on')));
  }, reduced ? 0 : 320);
}
$$('[data-aller]').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  const v = a.dataset.aller;
  if (libre?.actif()) libre.fermer();
  if (/^[\d.]+$/.test(v)) sauter(filmY(+v));
  else sauter($(v));
  const f = a.dataset.format;
  if (f) { const s = $('#brief [name="format"]'); if (s) s.value = f; }
}));

// ------------------------------------------------------------------ scène
const nv = niveau();
document.documentElement.dataset.niveau = nv.tier;
let scene = null;
try { if (nv.tier !== 'images') scene = createScene($('#scene'), { mobile, niveau: nv }); } catch (e) { console.error(e); scene = null; }
window.__scene = scene;

// Plans de caméra (repère three.js : x est, y haut, z sud ; la rue est côté +z, l'eau partout autour)
const K = {
  intro: { p: V(0, 84, 4.6), t: V(0, 0, -5.2), f: 36 },
  hero: { p: V(-22.5, 2.3, 23), t: V(-5.6, 2.2, 4.4), f: 32 },
  facade: { p: V(4.8, 1.6, 17.8), t: V(-2.4, 1.5, 6.8), f: 36 },
  door: { p: V(-1.2, 1.55, 12.4), t: V(-2.2, 1.55, 6.6), f: 40 },
  over: { p: V(2.2, 3.7, 9.6), t: V(2.6, 1.0, 1.8), f: 42 },
  patio: { p: V(0.0, 1.72, 5.7), t: V(4.2, 1.9, -2.0), f: 46 },
  rise: { p: V(1.5, 17, 9), t: V(0.5, 0, 1), f: 38 },
  top: { p: V(-4.2, 41, 1.6), t: V(-4.2, 0, 0.45), f: 34 },
  axo: { p: V(15.5, 20, 21), t: V(-1.5, 0, 0.5), f: 32 },
  maquette: { p: V(14.5, 12.5, 17.5), t: V(-0.4, 0.6, 0.2), f: 33 },
  approche: { p: V(-2.0, 2.4, 16.5), t: V(-2.06, 1.3, 7.0), f: 48 },
  pas: { p: V(-2.05, 1.42, 11.4), t: V(-2.06, 1.45, 6.9), f: 56 },
  seuil: { p: V(-2.06, 1.58, 8.1), t: V(-1.9, 1.5, 4.0), f: 60 },
  franchir: { p: V(-1.9, 1.6, 6.1), t: V(-0.6, 1.65, 2.0), f: 62 },
  galerie_s: { p: V(-1.65, 1.6, 4.6), t: V(2.9, 2.3, 2.4), f: 60 },
  galerie_n: { p: V(-2.15, 1.6, 0.4), t: V(-2.5, 1.4, -3.0), f: 60 },
  sejour: { p: V(-2.5, 1.6, -2.7), t: V(-7.4, 1.05, -4.7), f: 62 },
  sejour2: { p: V(-0.9, 1.6, -2.75), t: V(3.4, 1.05, -4.5), f: 62 },
  repas_s: { p: V(4.75, 1.6, -2.7), t: V(3.0, 1.15, -4.6), f: 62 },
  repas: { p: V(4.5, 1.62, -5.85), t: V(2.3, 1.45, 1.5), f: 58 },
};
// Ouverture : le plan (socle et pas compris) cadré sous le manifeste, quelle que soit la taille d'écran.
// Caméra presque verticale ; hauteur choisie pour que le plan tienne encore après la lente descente (× 0,92).
const PLAN_BOITE = { x0: -10.6, x1: 10.6, z0: -8.6, z1: 12.4 };
let introZoom = (h) => ({ p: V(0, h, 0), t: V(0, 0, 0) });
let introH0 = 84;
// hauteur de la scène 3D (la plus grande hauteur d'écran sur téléphone) ; les textes, eux, se placent
// dans la hauteur visible (innerHeight). Même origine en haut : les deux se combinent directement.
const hauteurScene = () => $('#scene')?.clientHeight || innerHeight;
function cadrerIntro() {
  const W = innerWidth, H = hauteurScene(), Hv = innerHeight, fov = 36, t = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const ligne = $('#intro-line');
  const haut = ligne ? ligne.getBoundingClientRect().top + ligne.offsetHeight : Hv * 0.35;
  const y0 = Math.min(Hv * 0.6, haut + Math.max(18, Hv * 0.035)), y1 = Hv - (mobile ? 86 : 78);
  const bw = PLAN_BOITE.x1 - PLAN_BOITE.x0, bh = PLAN_BOITE.z1 - PLAN_BOITE.z0;
  const zc = (PLAN_BOITE.z0 + PLAN_BOITE.z1) / 2;
  const marge = mobile ? 16 : 48;
  // hauteur telle que le plan remplisse la bande [y0, y1] (et la largeur utile), à la fin de la descente
  const hFin = Math.max(bh / ((y1 - y0) / H * 2 * t), bw / ((W - 2 * marge) / W * 2 * t * W / H));
  const yc = (y0 + y1) / 2;
  introH0 = hFin / 0.92;
  introZoom = (h) => {
    const cz = zc - (yc / H - 0.5) * 2 * h * t;      // centre de l'image décalé : le plan reste centré sur yc
    return { p: V(0, h, cz + 0.12 * h), t: V(0, 0, cz) };
  };
  const z = introZoom(introH0);
  K.intro = { p: z.p, t: z.t, f: fov };
}
// vue de dessus du plan : cadrée pour que le dessin tienne à droite du texte, quelle que soit la largeur d'écran
function cadrerPlan() {
  const W = innerWidth, H = hauteurScene(), asp = W / H, fov = 34;
  const t = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const gauche = Math.min(W * 0.46, 500), droite = W > 900 ? 120 : 30;
  const Wr = Math.max(260, W - gauche - droite), Hr = Math.max(240, innerHeight - 150);
  const visW = 22 * W / Wr, visH = 18.5 * H / Hr;            // emprise du socle (≈ 21 × 17 m) + marge
  const h = Math.max(visW / (2 * t * asp), visH / (2 * t));
  const decal = (gauche + Wr / 2 - W / 2) / W * (2 * h * t * asp);
  K.top = { p: V(-decal, h, 0.45 + 0.028 * h), t: V(-decal, 0, 0.45), f: fov };
}
// vue 3/4 de la maquette pendant sa construction (les volumes se lisent, ce que la vue de dessus cachait),
// cadrée dans la zone libre : à droite du texte sur ordinateur, au-dessus du panneau sur téléphone
function cadrerVolume(azDeg, elDeg, fov, { texte = '.beat-plan', rayon = 12.4, hauteur: hc = 1.1 } = {}) {
  const W = innerWidth, H = hauteurScene();
  let x0, x1, y0, y1;
  if (mobile && portrait()) {
    const panneau = $(texte);
    const hauteur = $('.film-layer').clientHeight;
    const bas = parseFloat(getComputedStyle(panneau).bottom) || 14;
    x0 = 12; x1 = W - 12;
    y0 = $('#hdr').offsetHeight + 20;
    // réserver la hauteur réelle du texte, y compris après chargement des polices
    y1 = Math.max(y0 + 100, hauteur - bas - panneau.offsetHeight - 24);
  }
  else { x0 = Math.min(W * 0.46, 500) + 24; x1 = W - (W > 900 ? 130 : 30); y0 = 84; y1 = innerHeight - 36; }
  const tv = Math.tan(THREE.MathUtils.degToRad(fov / 2)), th = tv * W / H;
  const d = rayon / Math.min((x1 - x0) / W * th, (y1 - y0) / H * tv);
  const cx = (x0 + x1) / W - 1, cy = 1 - (y0 + y1) / H;
  const az = THREE.MathUtils.degToRad(azDeg), el = THREE.MathUtils.degToRad(elDeg);
  const D = V(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
  const avant = D.clone().negate();
  const dr = new THREE.Vector3().crossVectors(avant, V(0, 1, 0)).normalize();
  const haut = new THREE.Vector3().crossVectors(dr, avant);
  const T = V(0, hc, 0.1).addScaledVector(dr, -cx * d * th).addScaledVector(haut, -cy * d * tv);
  return { p: T.clone().addScaledVector(D, d), t: T, f: fov };
}
function cadrages() {
  const tel = mobile && portrait();
  cadrerIntro();
  K.plan3d = cadrerVolume(38, 54, tel ? 40 : 30);
  K.plan3d2 = cadrerVolume(24, 48, tel ? 40 : 30);
  if (!tel) { cadrerPlan(); return; }
  Object.assign(K, {
    hero: { p: V(-19.5, 3.0, 25.5), t: V(-2.2, -4.4, 2.4), f: 54 },
    facade: { p: V(3.2, 1.7, 20.5), t: V(-2.4, 0.7, 6.8), f: 52 },
    door: { p: V(-1.6, 1.6, 13.6), t: V(-2.1, 1.3, 6.6), f: 56 },
    over: { p: V(1.8, 4.6, 12), t: V(2.4, 0.4, 1.6), f: 58 },
    patio: { p: V(-0.4, 1.72, 6.2), t: V(4.2, 1.2, -2.0), f: 64 },
    rise: { p: V(1, 30, 12), t: V(0.5, 0, 2), f: 40 },
    approche: { p: V(-2.0, 2.6, 18), t: V(-2.06, 1.0, 7.0), f: 62 },
    pas: { p: V(-2.05, 1.42, 11.6), t: V(-2.06, 1.3, 6.9), f: 70 },
    seuil: { p: V(-2.06, 1.58, 8.2), t: V(-1.9, 1.4, 4.0), f: 74 },
    franchir: { p: V(-1.9, 1.6, 6.2), t: V(-0.8, 1.55, 2.0), f: 76 },
    galerie_s: { p: V(-1.65, 1.6, 4.7), t: V(2.6, 2.0, 2.4), f: 74 },
    galerie_n: { p: V(-2.15, 1.6, 0.5), t: V(-2.45, 1.35, -3.0), f: 74 },
    sejour: { p: V(-2.4, 1.6, -2.6), t: V(-5.0, 0.7, -5.6), f: 76 },
    sejour2: { p: V(-0.9, 1.6, -2.6), t: V(3.4, 1.0, -4.6), f: 76 },
    repas_s: { p: V(4.75, 1.6, -2.7), t: V(3.0, 1.1, -4.6), f: 76 },
    repas: { p: V(4.2, 1.62, -5.9), t: V(2.6, 1.35, 1.5), f: 72 },
  });
  K.top = cadrerVolume(0, 88.5, 36);
  // la maquette entière (toit soulevé compris) dans la place libre au-dessus du texte
  const maq = { texte: '[data-beat="maquette"]' };
  K.axo = cadrerVolume(40, 38, 40, { ...maq, rayon: 12 });
  K.maquette = cadrerVolume(41, 29, 42, { ...maq, rayon: 12.6, hauteur: 2.6 });
}
cadrages();
// Chronologie du film (0 -> 1) : l'image, du plan à la maison (la vague), la visite
const SHOTS = [
  [0.0, 'hero'], [0.03, 'hero'], [0.08, 'facade'], [0.12, 'door'], [0.16, 'over'], [0.2, 'patio'],
  [0.235, 'rise'], [0.27, 'top'], [0.31, 'top'], [0.37, 'plan3d'], [0.48, 'plan3d2'], [0.51, 'plan3d2'], [0.56, 'axo'], [0.605, 'maquette'],
  [0.665, 'approche'], [0.69, 'pas'], [0.715, 'seuil'], [0.74, 'franchir'], [0.77, 'galerie_s'],
  [0.8, 'galerie_n'], [0.835, 'sejour'], [0.87, 'sejour2'], [0.905, 'repas_s'], [0.95, 'repas'], [1.0, 'repas'],
];
let posCurve, tgtCurve;
function courbes() {
  posCurve = new THREE.CatmullRomCurve3(SHOTS.map((s) => K[s[1]].p), false, 'centripetal');
  tgtCurve = new THREE.CatmullRomCurve3(SHOTS.map((s) => K[s[1]].t), false, 'centripetal');
}
courbes();
const P = new THREE.Vector3(), T = new THREE.Vector3();
function shotAt(p) {
  let i = 0;
  while (i < SHOTS.length - 2 && p > SHOTS[i + 1][0]) i++;
  const [p0, a] = SHOTS[i], [p1, b] = SHOTS[i + 1];
  const local = p1 > p0 ? smooth(range(p, p0, p1)) : 0;
  const u = (i + local) / (SHOTS.length - 1);
  posCurve.getPoint(u, P); tgtCurve.getPoint(u, T);
  return { p: P, t: T, f: K[a].f + (K[b].f - K[a].f) * local };
}

// ------------------------------------------------------------------ film
const beats = $$('.beat').map((el) => ({ el, r: null, on: false }));
const BEATS = {
  hero: [0, 0.03], facade: [0.06, 0.15], plan: [0.265, 0.525], maquette: [0.548, 0.64],
  visite: [0.665, 0.735], final: [0.945, 1.01],
};
for (const b of beats) b.r = BEATS[b.el.dataset.beat];
// étapes du plan, calées sur la construction (build = 0 → 1 entre 0,31 et 0,49), puis la vague de matière
const STEPS = [[0.25, 0.31], [0.31, 0.372], [0.372, 0.4], [0.4, 0.45], [0.45, 0.49], [0.49, 0.53]];
const stepEls = $$('#steps li').map((el) => ({ el, etat: '' }));
const CH = [[0.03, 0.222], [0.222, 0.655], [0.655, 1.0]];   // les trois actes
const chapitres = $('#chapitres');
const chEls = $$('#chapitres a').map((el) => ({ el, on: false, k: -1 }));
const stage = $('#stage');
const scrollHint = $('#scroll-hint');
const compteEl = $('#compte');
let filmP = 0, introDone = false;
const base = { p: new THREE.Vector3(), t: new THREE.Vector3(), f: 33 };
const regard = { yaw: 0, pitch: 0, cy: 0, cp: 0, lache: 0 };      // regard libre (glisser), ramené doucement

const VAGUE0 = 0.49, VAGUE1 = 0.565;          // la vague part de l'olivier : maquette -> matière, papier -> eau
const expo = (p) => 1.04 + 0.5 * smooth(range(p, 0.725, 0.755));     // l'intérieur, plus lumineux
function etat(p) {
  if (!scene) return;
  const down = range(p, 0.222, 0.27);
  // la maquette redevient blanche (la vague se replie sur l'olivier) avant de se démonter : sinon les faces
  // jamais éclairées au précalcul (sous la terre des jardinières, sous un matelas) apparaissaient noires
  const blanc = range(p, 0.223, 0.252);
  const build = p < 0.3 ? 1 - smooth(range(p, 0.249, 0.277)) : range(p, 0.31, 0.49);
  scene.setBuild(build);
  // la couche qui apparaît se distingue : ouvertures (bleu verre), puis aménagement (terre cuite)
  const enPlan = p > 0.3 && p < 0.52;
  scene.setTeintes(enPlan ? smooth(range(build, 0.34, 0.39)) * (1 - smooth(range(build, 0.52, 0.6))) : 0,
    enPlan ? smooth(range(build, 0.48, 0.53)) * (1 - smooth(range(build, 0.84, 0.92))) : 0);
  const vague = smooth(range(p, VAGUE0, VAGUE1));
  const papier = p < 0.4 ? smooth(down) : 1 - smooth(range(p, 0.528, 0.57));
  scene.setGround(1 - papier);
  scene.setOnde(p > 0.4 ? vague : 0);
  if (p > 0.4) scene.setMatiere(vague, Math.sin(Math.PI * range(p, VAGUE0, VAGUE1)) * 0.9);
  else scene.setMatiere(1 - smooth(blanc), Math.sin(Math.PI * blanc) * 0.9);
  scene.setDraw(p < 0.4 ? smooth(range(p, 0.23, 0.285)) : 1);
  scene.setPlanOpacity(p < 0.4 ? smooth(range(p, 0.222, 0.26)) * (1 - 0.8 * range(p, 0.33, 0.38)) : 0.2 * (1 - range(p, 0.48, 0.51)));
  scene.setLift(smooth(range(p, 0.578, 0.61)) * (1 - smooth(range(p, 0.625, 0.66))));
  scene.setPorte(smooth(range(p, 0.69, 0.72)));
  scene.setExposure(expo(p));
  scene.showLabels(p > 0.285 && p < 0.34);
  scene.setClouds(0);
}
// les écritures dans la page se limitent à ce qui change (sinon : recalculs de mise en page à chaque image)
const bascule = (el, c, v) => { if (el.classList.contains(c) !== v) el.classList.toggle(c, v); };
let dernierCompte = -1;
function film_(p) {
  filmP = p;
  if (!introDone) return;
  etat(p);
  const s = shotAt(p);
  base.p.copy(s.p); base.t.copy(s.t); base.f = s.f;
  if (!libre?.actif()) applyCam();
  bascule(stage, 'is-plan', p > 0.25 && p < 0.535);
  bascule(stage, 'is-in', p > 0.725);
  for (const b of beats) { const on = p >= b.r[0] && p <= b.r[1]; if (on !== b.on) { b.on = on; b.el.classList.toggle('on', on); } }
  stepEls.forEach((s, i) => {
    const [a, z] = STEPS[i]; const e = p > z ? 'done' : p >= a ? 'current' : '';
    if (e !== s.etat) { s.etat = e; s.el.classList.toggle('done', e === 'done'); s.el.classList.toggle('current', e === 'current'); }
  });
  bascule(chapitres, 'on', p > 0.03 && p < 0.995);
  chEls.forEach((c, i) => {
    const [a, z] = CH[i]; const on = p >= a && p < z;
    if (on !== c.on) { c.on = on; c.el.classList.toggle('on', on); }
    const k = Math.round(range(p, a, z) * 100) / 100;
    if (k !== c.k) { c.k = k; c.el.style.setProperty('--k', k); }
  });
  bascule(scrollHint, 'off', p > 0.015);
  // compteur de construction : chaque objet posé sur le plan
  if (scene && compteEl && p > 0.24 && p < 0.56) {
    const n = scene.state.posees;
    if (n !== dernierCompte) { dernierCompte = n; compteEl.textContent = n.toLocaleString('fr-FR'); }
  }
  memoriser(p);
  updateHeader();
}
ScrollTrigger.create({ trigger: film, start: 'top top', end: 'bottom bottom', onUpdate: (s) => film_(s.progress) });

// respiration de la caméra (ouverture et maquette) + regard libre
let breath = 0;
const off = new THREE.Vector3(), dir = new THREE.Vector3(), axeY = new THREE.Vector3(0, 1, 0), droite = new THREE.Vector3();
const souffle = (p) => reduced ? 0 : (1 - range(p, 0.03, 0.08)) + range(p, 0.58, 0.61) * (1 - range(p, 0.61, 0.655));
function applyCam() {
  if (!scene) return;
  const k = souffle(filmP);
  off.set(Math.sin(breath * 0.21) * 0.9, Math.sin(breath * 0.13) * 0.25, Math.cos(breath * 0.17) * 0.6).multiplyScalar(k);
  P.copy(base.p).add(off);
  dir.subVectors(base.t, base.p);
  if (regard.cy || regard.cp) {
    dir.applyAxisAngle(axeY, regard.cy);
    droite.crossVectors(dir, axeY).normalize();
    dir.applyAxisAngle(droite, regard.cp);
  }
  T.copy(P).add(dir);
  scene.setCamera(P, T, base.f);
}
if (scene) scene.addTicker((now) => {
  if (!introDone || libre?.actif()) return;
  let bouge = false;
  if (souffle(filmP) > 0) { breath = now / 1000; bouge = true; }
  // le regard revient doucement au cadrage du film quand on lâche
  if (!drag && now - regard.lache > 900) { regard.yaw *= 0.94; regard.pitch *= 0.94; if (Math.abs(regard.yaw) < 1e-3) regard.yaw = 0; if (Math.abs(regard.pitch) < 1e-3) regard.pitch = 0; }
  const ny = regard.cy + (regard.yaw - regard.cy) * 0.14, np = regard.cp + (regard.pitch - regard.cp) * 0.14;
  if (Math.abs(ny - regard.cy) > 1e-5 || Math.abs(np - regard.cp) > 1e-5) { regard.cy = ny; regard.cp = np; bouge = true; }
  if (bouge) applyCam();
});

// glisser sur la scène : regarder autour de soi
let drag = null;
film.addEventListener('pointerdown', (e) => {
  if (!introDone || e.target.closest('a, button, input, select, textarea, label') || (e.pointerType === 'mouse' && e.button !== 0)) return;
  drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  film.classList.add('drag');
});
window.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX; drag.y = e.clientY;
  const interieur = filmP > 0.725;
  regard.yaw = Math.max(-1.3, Math.min(1.3, regard.yaw + dx * (interieur ? 0.0042 : 0.0024)));
  if (e.pointerType === 'mouse') regard.pitch = Math.max(-0.45, Math.min(0.35, regard.pitch + dy * 0.0026));
  $('#look-hint')?.classList.add('vu');
});
const fin = (e) => { if (drag && (!e || e.pointerId === drag.id)) { drag = null; regard.lache = performance.now(); film.classList.remove('drag'); } };
window.addEventListener('pointerup', fin); window.addEventListener('pointercancel', fin);

// la scène ne calcule plus d'images quand le film est hors écran (l'offre se lit sur papier) ;
// jamais pendant l'ouverture, qui dépend de la boucle de rendu
let filmVisible = true;
function majRendu() { if (!introDone) return; scene?.setRunning(filmVisible); stage.style.visibility = filmVisible ? 'visible' : 'hidden'; }
new IntersectionObserver(([e]) => { filmVisible = e.isIntersecting; majRendu(); }, { threshold: 0 }).observe(film);

// ------------------------------------------------------------------ visite libre
const libre = scene ? initVisiteLibre({
  scene, mobile,
  onOuvre: () => { lenis?.stop(); document.documentElement.classList.add('fige'); },
  onFerme: () => {
    document.documentElement.classList.remove('fige'); lenis?.start(); scene.setExposure(expo(filmP)); applyCam();
    // arrivé par un lien partagé : la démonstration commence au début, pas au milieu du film
    if (venuParLien) { venuParLien = false; libelleFermer('Reprendre le récit'); sauter(0, { doux: false }); }
  },
}) : null;
let venuParLien = false;
function libelleFermer(t) { const b = $('[data-libre-fermer]'); if (b?.firstChild) b.firstChild.textContent = t + ' '; }
const P_LIBRE = 0.8;      // la galerie, côté séjour : point de départ de la visite libre
$$('[data-libre]').forEach((b) => b.addEventListener('click', () => {
  if (!libre) return;
  const horsFilm = film.getBoundingClientRect().bottom < innerHeight * 0.9;
  if (filmP < 0.725 || horsFilm) { sauter(filmY(P_LIBRE), { doux: false }); setTimeout(() => libre.ouvrir(), 650); } else libre.ouvrir();
}));

// ------------------------------------------------------------------ en-tête (positions des sections mises en cache)
const hdr = $('#hdr');
const navEls = $$('.nav a');
const navMap = [['demo', 0, 0.655], ['visite', 0.655, 1.01]];
let sections = null;
function mesurerSections() {
  const y = (el) => el.getBoundingClientRect().top + scrollY;
  sections = {
    filmBas: y(film) + film.offsetHeight,
    papier: $$('.paper').filter((el) => !el.hidden).map((el) => [y(el), y(el) + el.offsetHeight]),
    contact: [y($('#contact')), y($('#contact')) + $('#contact').offsetHeight],
    ids: ['projets', 'offre', 'methode', 'contact'].filter((id) => !$('#' + id).hidden).map((id) => [id, y($('#' + id))]),
  };
}
let hdrAttente = false;
function updateHeader() {
  if (hdrAttente) return;
  hdrAttente = true;
  requestAnimationFrame(() => { hdrAttente = false; majHeader(); });
}
let hdrEtat = '';
function majHeader() {
  if (!sections) mesurerSections();
  const sy = lenis ? lenis.scroll : scrollY, y = sy + 40;
  let onPaper = stage.classList.contains('is-plan') && sections.filmBas - sy > innerHeight * 0.5;
  for (const [a, b] of sections.papier) if (a < y && b > y) onPaper = true;
  const onDark = !onPaper && sections.contact[0] < y + 30 && sections.contact[1] > sy;
  let actif = '';
  if (sections.filmBas - sy > innerHeight * 0.5) { for (const [k, a, b] of navMap) if (filmP >= a && filmP < b) actif = k; }
  else for (const [id, top] of sections.ids) if (top - sy < innerHeight * 0.5) actif = id;
  const e = `${onPaper}|${onDark}|${actif}`;
  if (e === hdrEtat) return;
  hdrEtat = e;
  hdr.classList.toggle('on-paper', onPaper);
  hdr.classList.toggle('on-dark', onDark);
  navEls.forEach((a) => a.classList.toggle('active', a.dataset.nav === actif));
}
window.addEventListener('scroll', updateHeader, { passive: true });
addEventListener('resize', () => { sections = null; });
ScrollTrigger.addEventListener('refresh', () => { sections = null; });

// ------------------------------------------------------------------ profil (qualification)
initProfils();

// ------------------------------------------------------------------ ouverture : le plan se dessine dans les nuages
const intro = $('#intro');
const introLine = $('#intro-line');
const LIGNES = [
  ['Vous avez conçu', 'quelque chose d’exceptionnel.'],
  ['Mais l’exceptionnel', 'ne se vend pas tout seul.'],
  ['Alors nous', 'lui donnons vie.'],
];
let ligne = -1;
function dire(i) {
  if (i === ligne) return;
  const premier = ligne < 0;
  ligne = i;
  intro.classList.add('leaving');
  setTimeout(() => {
    introLine.innerHTML = `<span>${LIGNES[i][0]}</span><span>${LIGNES[i][1]}</span>`;
    intro.classList.remove('leaving', 'ready-1');
    requestAnimationFrame(() => requestAnimationFrame(() => intro.classList.add('ready-1')));
  }, premier ? 0 : 560);
}
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
// chaque phrase du manifeste reste le temps d'être lue, quelle que soit la vitesse de chargement
const LECTURE = reduced ? 1400 : 2400;
let passer = null;
const veille = (ms) => new Promise((r) => { const t = setTimeout(r, ms); passer = () => { clearTimeout(t); r(); }; });
// les phrases ne s'affichent qu'une fois la police chargée (pas de changement de police en cours de lecture)
const polices = () => Promise.race([
  Promise.all([document.fonts.load('400 40px "Instrument Serif"'), document.fonts.load('italic 400 40px "Instrument Serif"')]).catch(() => {}),
  attendre(1500),
]);

async function ouverture() {
  scene.setGround(0); scene.setMatiere(0); scene.setDraw(0); scene.setPlanOpacity(1); scene.setExposure(1.04);
  scene.setCamera(K.intro.p, K.intro.t, K.intro.f);
  scene.setClouds(1, 0);
  let loadP = 0, pctAff = -1;
  const duree = reduced ? 300 : 3600;
  const pct = $('#intro-pct'), barre = $('#intro-bar');
  // Le plan se dessine dès l'arrivée, dans les nuages, pendant que la maison se prépare (ce travail est découpé
  // en tranches de quelques ms dans loadHouse). Le temps du dessin avance image par image, d'au plus 1/50 s :
  // si le navigateur est retenu un instant, le trait ralentit au lieu de sauter.
  let tDessin = 0, prec = 0;
  const stopTick = scene.addTicker((now) => {
    tDessin += prec ? Math.min(now - prec, 20) : 0; prec = now;
    scene.setDraw(Math.min(1, tDessin / duree));
    scene.setClouds(1, tDessin / 1000);
    const z = introZoom(introH0 * (1 - 0.08 * smooth(Math.min(1, tDessin / 9000))));
    scene.setCamera(z.p, z.t, K.intro.f);
  });
  const chargement = scene.loadHouse((p) => {
    loadP = Math.max(loadP, Math.min(1, p));
    const v = Math.round(loadP * 100);
    if (v !== pctAff) { pctAff = v; pct.textContent = v; barre.style.transform = `scaleX(${loadP.toFixed(3)})`; }
  }).then((m) => { loadP = 1; return m; });
  chargement.catch(() => {});
  await polices();
  cadrerIntro();
  intro.classList.add('pret');
  if (!skipped) { dire(0); await veille(LECTURE); }
  if (!skipped) { dire(1); await veille(LECTURE); }
  let maison;
  try { maison = await chargement; } finally { stopTick(); }
  pct.textContent = 100; barre.style.transform = 'scaleX(1)';
  scene.setDraw(1);
  scene.setBuild(0); scene.showHouse(true);
  return maison;
}

function descente(skip = false) {
  const from = { p: scene.camera.position.clone(), t: scene.state ? introZoom(scene.camera.position.y).t : K.intro.t.clone() };
  const hero = shotAt(0);
  const mid = { p: V(13, 22, 21), t: V(-0.5, 0, 0.6) };
  const camCurve = new THREE.CatmullRomCurve3([from.p, V(2, 46, 9), mid.p, hero.p.clone()], false, 'centripetal');
  const tgtCurve2 = new THREE.CatmullRomCurve3([from.t, V(0, 0, 0.6), mid.t, hero.t.clone()], false, 'centripetal');
  const st = { c: 1, b: 0, t: 0, g: 0, m: 0, cam: 0, lines: 1 };
  const apply = () => {
    scene.setClouds(st.c, performance.now() / 1000);
    scene.setBuild(st.b, st.t); scene.setGround(st.g); scene.setMatiere(st.m); scene.setPlanOpacity(st.lines);
    const u = smooth(st.cam);
    scene.setCamera(camCurve.getPoint(u), tgtCurve2.getPoint(u), 36 + (hero.f - 36) * u);
  };
  if (!skip) dire(2);
  setTimeout(() => intro.classList.add('done'), skip ? 0 : 1900);
  const tl = gsap.timeline({ onUpdate: apply, onComplete: finish, delay: skip ? 0 : 0.5 });
  tl.to(st, { c: 0, duration: 1.7, ease: 'power2.inOut' }, 0)
    .to(st, { b: 1, duration: 2.0, ease: 'power1.inOut' }, 0.35)
    // la toiture se pose quand la caméra est passée de biais (sa propre descente ralentit déjà à l'arrivée)
    .to(st, { t: 1, duration: 1.15, ease: 'none' }, 2.25)
    .to(st, { lines: 0, duration: 1.0, ease: 'power1.in' }, 1.35)
    .to(st, { g: 1, duration: 1.5, ease: 'power1.inOut' }, 1.7)
    .to(st, { m: 1, duration: 1.5, ease: 'power1.inOut' }, 2.0)
    .to(st, { cam: 1, duration: 4.2, ease: 'none' }, 0);
  if (skip || reduced) tl.progress(1);
  return tl;
}
// ------------------------------------------------------------------ bon retour : reprendre où l'on en était
const CLE_P = 'espaces-avancee';
let avanceeMax = 0;
try { avanceeMax = +localStorage.getItem(CLE_P) || 0; } catch { avanceeMax = 0; }
function memoriser(p) {
  if (!introDone || p < avanceeMax + 0.02) return;
  avanceeMax = p;
  try { localStorage.setItem(CLE_P, String(Math.min(0.98, p))); } catch { /* navigation privée */ }
}
function proposerRetour() {
  let p = 0;
  try { p = +localStorage.getItem(CLE_P) || 0; } catch { p = 0; }
  const bar = $('#retour');
  if (!revenant || !bar || lienInitial) return;
  if (p < 0.08) $('#reprendre').hidden = true;
  bar.hidden = false;
  requestAnimationFrame(() => bar.classList.add('on'));
  const cacher = () => { bar.classList.remove('on'); setTimeout(() => (bar.hidden = true), 500); };
  $('#reprendre').addEventListener('click', (e) => { e.preventDefault(); cacher(); sauter(filmY(p), { doux: false }); });
  $('#retour-fermer').addEventListener('click', cacher);
  bar.querySelector('[data-aller]')?.addEventListener('click', cacher);
  setTimeout(cacher, 15000);
}

function finish() {
  if (introDone) return;
  introDone = true;
  setTimeout(proposerRetour, 900);
  document.body.classList.remove('is-intro');
  intro.classList.add('done');
  setTimeout(() => (intro.style.display = 'none'), 1300);
  setTimeout(() => { if (scene) scene.state.mesure = true; }, 1500);
  // planches des projets décodées pendant un temps calme : prêtes même si l'on y saute depuis le menu
  setTimeout(() => (window.requestIdleCallback || setTimeout)(() => etudes?.precharger(), { timeout: 2000 }), 2500);
  lenis?.start();
  film_(filmP);
  ScrollTrigger.refresh();
  majRendu();
  marquerVenu();
  // lien direct : un point de vue partagé de la visite, ou une section
  if (lienVisite && libre) {
    venuParLien = true; libelleFermer('Voir la démonstration');
    sauter(filmY(P_LIBRE), { doux: false });
    setTimeout(() => libre.ouvrir(lienInitial), 420);
  } else if (/^#(projets|offre|methode|contact)(\/[a-z]+)?$/.test(lienInitial)) {
    let [id, exemple] = lienInitial.slice(1).split('/');
    if ($('#' + id).hidden) id = 'offre';             // section en suspens (#projets) : les liens déjà diffusés mènent à l'offre
    else if (exemple) etudes?.choisir(exemple);
    setTimeout(() => sauter($('#' + id), { doux: false }), 250);
  }
}
let tlDescente = null, skipped = !!lienVisite;     // un point de vue partagé s'ouvre sans le manifeste
function passerIntro() {
  if (introDone) return;
  skipped = true; passer?.();
  intro.classList.add('saute');
  if (tlDescente) tlDescente.progress(1);
}
$('#intro-skip').addEventListener('click', passerIntro);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !introDone) passerIntro(); });

function versionImages(e) {
  if (e) console.error(e);
  document.body.classList.add('sans-3d');
  for (const b of $$('[data-repli]')) b.style.backgroundImage = `url(/assets/v3/repli/${b.dataset.repli}.jpg)`;
  // sans 3D, on ne prétend pas que la page est calculée en direct
  const lede = $('.beat-hero .lede');
  if (lede) { lede.dataset.defaut = lede.dataset.sans3d || lede.innerHTML; if (!document.documentElement.dataset.profil) lede.innerHTML = lede.dataset.defaut; }
  $('#intro-status').textContent = 'Version en images';
  introDone = true;
  document.body.classList.remove('is-intro');
  intro.classList.add('done');
  setTimeout(() => (intro.style.display = 'none'), 900);
  lenis?.start();
  ScrollTrigger.refresh();
}
if (scene) {
  ouverture().then(() => { tlDescente = descente(skipped); }).catch(versionImages);
  document.fonts.ready.then(() => { cadrages(); courbes(); if (introDone) film_(filmP); });
  // téléphone : la barre d'adresse qui apparaît ou disparaît ne change que la hauteur visible, de quelques
  // dizaines de pixels : la scène ne bouge pas (hauteur fixe), on garde donc le cadrage tel quel
  let vueW = innerWidth, vueH = innerHeight;
  addEventListener('resize', () => {
    if (mobile && innerWidth === vueW && Math.abs(innerHeight - vueH) < 160) return;
    vueW = innerWidth; vueH = innerHeight;
    cadrages(); courbes(); if (introDone) film_(filmP);
  });
} else versionImages();

// ------------------------------------------------------------------ révélations et formulaire
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
$$('.reveal').forEach((el) => io.observe(el));
const etudes = initEtudes();

$('#brief').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const d = new FormData(f);
  const lignes = [
    'BRIEF — VOTRE PROJET', '',
    `Vous êtes : ${d.get('profil') || '—'}`, `Formule souhaitée : ${d.get('format') || '—'}`, `Budget envisagé : ${d.get('budget') || '—'}`,
    `Stade : ${d.get('stade') || '—'}`, `Échéance : ${d.get('echeance') || '—'}`, '',
    'En quelques mots :', `${d.get('projet') || ''}`, '', `Contact : ${d.get('email') || ''}`,
  ];
  const url = URL.createObjectURL(new Blob([lignes.join('\n')], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = 'brief-projet.txt'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  f.classList.add('envoye');
  $('#brief-ok').hidden = false;
});
