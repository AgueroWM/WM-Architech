import './style.css';
import * as THREE from 'three';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { createScene } from './scene.js';
import { initVisite } from './visite.js';
import { initMatiere } from './matiere.js';
import { initSoleil } from './soleil.js';
import { initProgramme } from './programme.js';

gsap.registerPlugin(ScrollTrigger);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const range = (t, a, b) => clamp01((t - a) / (b - a));
const smooth = (x) => x * x * (3 - 2 * x);

// ------------------------------------------------------------------ défilement doux
const lenis = reduced ? null : new Lenis({ lerp: 0.09, smoothWheel: true, wheelMultiplier: 0.9 });
if (lenis) {
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(250, 33);
  lenis.stop();
}
const scrollTo = (target, opts = {}) => (lenis ? lenis.scrollTo(target, { duration: 1.6, ...opts }) : (typeof target === 'number' ? window.scrollTo({ top: target }) : $(target)?.scrollIntoView()));
$$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
  const id = a.getAttribute('href');
  if (id.length < 2) return;
  e.preventDefault();
  if (a.dataset.scrollTo) { const f = $('#film'); scrollTo(f.offsetTop + (f.offsetHeight - innerHeight) * +a.dataset.scrollTo); return; }
  if (id === '#plan-ancre') { const f = $('#film'); scrollTo(f.offsetTop + (f.offsetHeight - innerHeight) * 0.445); return; }
  scrollTo(id);
}));

// ------------------------------------------------------------------ scène
const scene = createScene($('#scene'), { mobile });
window.__scene = scene;

// Plans de caméra du film (repère three.js : x est, y haut, z sud ; la rue est côté +z)
const K = {
  intro: { p: V(0, 84, 4.6), t: V(0, 0, -5.2), f: 36 },
  hero: { p: V(-15.5, 2.5, 22.5), t: V(-4.8, 2.1, 4.2), f: 33 },
  facade: { p: V(4.5, 1.75, 17.5), t: V(-2.4, 1.55, 6.8), f: 36 },
  door: { p: V(-1.4, 1.68, 11.8), t: V(-2.2, 1.6, 6.6), f: 40 },
  over: { p: V(2.2, 3.7, 9.6), t: V(2.6, 1.0, 1.8), f: 42 },
  patio: { p: V(0.0, 1.72, 5.7), t: V(4.2, 1.9, -2.0), f: 44 },
  rise: { p: V(1.5, 17, 9), t: V(0.5, 0, 1), f: 38 },
  top: { p: V(-4.2, 41, 1.6), t: V(-4.2, 0, 0.45), f: 34 },
  axo: { p: V(15.5, 20, 21), t: V(-0.5, 0, 0.5), f: 32 },
  maquette: { p: V(14.5, 12.5, 17.5), t: V(-0.4, 0.6, 0.2), f: 33 },
};
if (mobile) {   // cadrages resserrés pour un écran vertical
  K.hero = { p: V(-17, 3.4, 27), t: V(-3.2, -1.2, 3.5), f: 50 };
  K.facade = { p: V(3, 1.75, 19.5), t: V(-2.4, 0.6, 6.8), f: 50 };
  K.patio = { p: V(-0.4, 1.72, 6.2), t: V(4.2, 1.0, -2.0), f: 58 };
  K.top = { p: V(0, 70, 10.5), t: V(0, 0, 8.6), f: 36 };
  K.axo = { p: V(19, 27, 27), t: V(0, 0, 0.5), f: 36 };
  K.maquette = { p: V(18, 17, 23), t: V(0, 0.6, 0.2), f: 38 };
}
const SHOTS = [
  [0.0, K.hero], [0.05, K.hero], [0.13, K.facade], [0.2, K.door], [0.27, K.over], [0.34, K.patio],
  [0.385, K.rise], [0.42, K.top], [0.7, K.top], [0.84, K.axo], [1.0, K.maquette],
];
const posCurve = new THREE.CatmullRomCurve3(SHOTS.map((s) => s[1].p), false, 'centripetal');
const tgtCurve = new THREE.CatmullRomCurve3(SHOTS.map((s) => s[1].t), false, 'centripetal');
const P = new THREE.Vector3(), T = new THREE.Vector3();
function shotAt(p) {
  let i = 0;
  while (i < SHOTS.length - 2 && p > SHOTS[i + 1][0]) i++;
  const [p0, a] = SHOTS[i], [p1, b] = SHOTS[i + 1];
  const local = p1 > p0 ? smooth(range(p, p0, p1)) : 0;
  const u = (i + local) / (SHOTS.length - 1);
  posCurve.getPoint(u, P); tgtCurve.getPoint(u, T);
  return { p: P, t: T, f: a.f + (b.f - a.f) * local };
}

// ------------------------------------------------------------------ film : extérieur → plan → maquette
const beats = $$('.beat');
const BEATS = { hero: [0, 0.045], facade: [0.095, 0.2], patio: [0.265, 0.355], plan: [0.415, 0.785], lumiere: [0.8, 0.885], maquette: [0.905, 1.01] };
const STEPS = [[0.4, 0.47], [0.47, 0.53], [0.53, 0.565], [0.565, 0.7], [0.7, 0.78], [0.78, 0.885]];
const stepEls = $$('#steps li');
const stage = $('#stage');
let filmP = 0, introDone = false;
function film(p) {
  filmP = p;
  if (!introDone) return;
  const s = shotAt(p);
  base.p.copy(s.p); base.t.copy(s.t); base.f = s.f;
  applyCam();
  // la maison redevient plan (0,36 → 0,42), puis se reconstruit (0,47 → 0,78), puis reçoit matière et lumière
  const down = range(p, 0.36, 0.42);
  const build = p < 0.45 ? 1 - smooth(down) : range(p, 0.47, 0.78);
  scene.setBuild(build);
  const paperK = p < 0.6 ? smooth(down) : 1 - smooth(range(p, 0.78, 0.86));
  scene.setGround(1 - paperK);
  scene.setMatiere(p < 0.6 ? 1 - smooth(down) : smooth(range(p, 0.78, 0.87)));
  scene.setDraw(p < 0.6 ? smooth(range(p, 0.365, 0.43)) : 1);
  scene.setPlanOpacity(p < 0.6 ? smooth(range(p, 0.36, 0.4)) * (1 - 0.8 * range(p, 0.49, 0.56)) : 0.2 * (1 - range(p, 0.76, 0.82)));
  scene.setLift(smooth(range(p, 0.9, 0.98)));
  scene.showLabels(p > 0.425 && p < 0.53);
  const isPlan = p > 0.395 && p < 0.79;
  stage.classList.toggle('is-plan', isPlan);
  for (const b of beats) { const [a, z] = BEATS[b.dataset.beat]; b.classList.toggle('on', p >= a && p <= z); }
  stepEls.forEach((el, i) => {
    const [a, z] = STEPS[i];
    el.classList.toggle('done', p > z);
    el.classList.toggle('current', p >= a && p <= z);
  });
  $('#film-bar').style.height = (p * 100).toFixed(1) + '%';
  $('#scroll-hint').style.opacity = p < 0.02 ? 1 : 0;
  updateHeader();
}
ScrollTrigger.create({ trigger: '#film', start: 'top top', end: 'bottom bottom', onUpdate: (s) => film(s.progress) });
// respiration de la caméra : un mouvement très lent quand le visiteur ne fait pas défiler
const base = { p: new THREE.Vector3(), t: new THREE.Vector3(), f: 33 };
let breath = 0;
const off = new THREE.Vector3();
function applyCam() {
  const k = (1 - range(filmP, 0.04, 0.09)) + range(filmP, 0.93, 1);   // ouverture et maquette finale
  off.set(Math.sin(breath * 0.21) * 0.9, Math.sin(breath * 0.13) * 0.25, Math.cos(breath * 0.17) * 0.6).multiplyScalar(k);
  scene.setCamera(P.copy(base.p).add(off), base.t, base.f);
}
if (!reduced) scene.addTicker((now) => {
  if (!introDone) return;
  const k = (1 - range(filmP, 0.04, 0.09)) + range(filmP, 0.93, 1);
  if (k <= 0) return;
  breath = now / 1000;
  applyCam();
});
// faits chiffrés : comptage à l'apparition de l'étape « plan »
let counted = false;
ScrollTrigger.create({ trigger: '#film', start: 'top top', end: 'bottom bottom', onUpdate: (s) => {
  if (!counted && s.progress > 0.44) {
    counted = true;
    $$('[data-count]').forEach((el) => gsap.to({ v: 0 }, { v: +el.dataset.count, duration: 1.6, ease: 'power2.out', onUpdate() { el.textContent = Math.round(this.targets()[0].v); } }));
  }
} });
// la scène 3D ne calcule plus d'images quand le film est hors écran
new IntersectionObserver(([e]) => { scene.setRunning(e.isIntersecting); stage.style.visibility = e.isIntersecting ? 'visible' : 'hidden'; }, { threshold: 0 }).observe($('#film'));

// ------------------------------------------------------------------ en-tête
const hdr = $('#hdr');
const paperSections = $$('.paper');
function updateHeader() {
  const y = innerHeight * 0.04 + 30;
  let onPaper = stage.classList.contains('is-plan') && $('#film').getBoundingClientRect().bottom > innerHeight * 0.5;
  for (const s of paperSections) { const r = s.getBoundingClientRect(); if (r.top < y && r.bottom > y) onPaper = true; }
  hdr.classList.toggle('on-paper', onPaper);
}
window.addEventListener('scroll', updateHeader, { passive: true });
const navMap = { film: '#film', visite: '#visite', matiere: '#matiere', lumiere: '#lumiere', 'pour-qui': '#pour-qui', services: '#services' };
for (const [k, sel] of Object.entries(navMap)) {
  ScrollTrigger.create({ trigger: sel, start: 'top 50%', end: 'bottom 50%', onToggle: (s) => {
    if (!s.isActive) return;
    $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === k || (k === 'film' && a.dataset.nav === 'plan' && filmP > 0.4)));
  } });
}

// ------------------------------------------------------------------ ouverture
const intro = $('#intro');
const introLine = $('#intro-line');
async function ouverture() {
  scene.setGround(0); scene.setMatiere(0); scene.setDraw(0); scene.setPlanOpacity(1);
  scene.setCamera(K.intro.p, K.intro.t, K.intro.f);
  scene.setClouds(1);
  requestAnimationFrame(() => intro.classList.add('ready-1'));
  const t0 = performance.now();
  let loadP = 0, drawP = 0, finished = false;
  const minDraw = reduced ? 300 : 2800;
  const stopTick = scene.addTicker((now) => {
    if (finished) return;
    const time = (now - t0);
    const tp = Math.min(1, time / minDraw);
    drawP = Math.min(tp, Math.max(loadP, tp * 0.85));
    scene.setDraw(drawP);
    scene.setClouds(1, time / 1000);
    const y = 84 - 8 * smooth(tp);
    scene.setCamera(V(K.intro.p.x, y, K.intro.p.z), K.intro.t, K.intro.f);
    const pct = Math.round(Math.min(loadP, 1) * 100);
    $('#intro-pct').textContent = pct; $('#intro-bar').style.width = pct + '%';
  });
  let maison;
  try { maison = await scene.loadHouse((p) => { loadP = p; }); } finally { finished = true; stopTick(); }
  loadP = 1; finished = false;
  const stopTick2 = scene.addTicker((now) => {
    const tp = Math.min(1, (now - t0) / minDraw);
    drawP = Math.min(1, Math.max(drawP + 0.012, tp)); scene.setDraw(drawP); scene.setClouds(1, (now - t0) / 1000);
    scene.setCamera(V(K.intro.p.x, 84 - 8 * smooth(tp), K.intro.p.z), K.intro.t, K.intro.f);
    $('#intro-pct').textContent = 100; $('#intro-bar').style.width = '100%';
  });
  await new Promise((r) => { const w = () => (drawP >= 0.999 ? r() : requestAnimationFrame(w)); w(); });
  stopTick2();
  scene.setBuild(0); scene.showHouse(true);
  return maison;
}

function descente(skip = false) {
  const from = { p: camera().position.clone(), t: K.intro.t.clone() };
  const hero = shotAt(0);
  const mid = { p: V(13, 22, 21), t: V(-0.5, 0, 0.6) };
  const camCurve = new THREE.CatmullRomCurve3([from.p, V(2, 46, 9), mid.p, hero.p.clone()], false, 'centripetal');
  const tgtCurve2 = new THREE.CatmullRomCurve3([from.t, V(0, 0, 0.6), mid.t, hero.t.clone()], false, 'centripetal');
  const st = { c: 1, b: 0, g: 0, m: 0, cam: 0, lines: 1 };
  const apply = () => {
    scene.setClouds(st.c, performance.now() / 1000);
    scene.setBuild(st.b); scene.setGround(st.g); scene.setMatiere(st.m); scene.setPlanOpacity(st.lines);
    const u = smooth(st.cam);
    scene.setCamera(camCurve.getPoint(u), tgtCurve2.getPoint(u), 36 + (hero.f - 36) * u);
  };
  intro.classList.add('leaving');
  setTimeout(() => {
    introLine.innerHTML = '<span>Et devient</span> <span>un lieu.</span>';
    intro.classList.remove('leaving'); intro.classList.remove('ready-1');
    requestAnimationFrame(() => requestAnimationFrame(() => intro.classList.add('ready-1')));
  }, 700);
  const tl = gsap.timeline({ onUpdate: apply, onComplete: finish });
  tl.to(st, { c: 0, duration: 2.0, ease: 'power2.inOut' }, 0)
    .to(st, { b: 1, duration: 2.4, ease: 'power1.inOut' }, 0.4)
    .to(st, { lines: 0, duration: 1.2, ease: 'power1.in' }, 1.6)
    .to(st, { g: 1, duration: 1.6, ease: 'power1.inOut' }, 2.2)
    .to(st, { m: 1, duration: 1.8, ease: 'power1.inOut' }, 2.4)
    .to(st, { cam: 1, duration: 5.2, ease: 'none' }, 0);
  setTimeout(() => intro.classList.add('done'), 3600);
  if (skip || reduced) tl.progress(1);
  return tl;
}
const camera = () => scene.camera;
function finish() {
  introDone = true;
  document.body.classList.remove('is-intro');
  intro.classList.add('done');
  setTimeout(() => (intro.style.display = 'none'), 1300);
  lenis?.start();
  film(filmP);
  ScrollTrigger.refresh();
}
let tlDescente = null, skipped = false;
$('#intro-skip').addEventListener('click', () => { skipped = true; if (tlDescente) tlDescente.progress(1); });
ouverture().then(() => { tlDescente = descente(skipped); }).catch((e) => {
  console.error(e);
  // repli : image fixe du projet à la place de la scène 3D
  $('#intro-status').innerHTML = 'Version en images<b id="intro-pct" hidden></b>';
  stage.style.background = 'url(/assets/matiere/projet.jpg) center / cover';
  $('#scene').style.visibility = 'hidden';
  finish();
});

// ------------------------------------------------------------------ autres sections
initVisite({ mobile });
initMatiere({ mobile });
initSoleil({ mobile });
initProgramme();

// révélations
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
$$('.sec-head, .case, .forts article, .svc-list li, .method, .formats, .faq, .compare, .contact-inner').forEach((el) => { el.classList.add('reveal'); io.observe(el); });

// brief de contact : téléchargé sur l'appareil, aucun envoi
$('#brief').addEventListener('submit', (e) => {
  e.preventDefault();
  const d = new FormData(e.currentTarget);
  const text = `MON PROJET\n\nJe souhaite présenter : ${d.get('objet')}\nActivité : ${d.get('activite')}\n\nLe projet :\n${d.get('projet')}\n`;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = 'mon-projet.txt'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
