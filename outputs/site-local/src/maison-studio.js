// Studio de contrôle du modèle 3D : orbite extérieure, visite pièce par pièce, toiture amovible, mesures de performance.
// URL : /maison-studio.html  (paramètres : ?vue=Sejour&toit=0&stats=1)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { chargerMaison } from './maison/charger-maison.js';

const params = new URLSearchParams(location.search);
const host = document.querySelector('#scene');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('capture') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
host.append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 400);

// Ciel en dégradé (léger, sans texture)
const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec3 d; void main(){
    float h = d.y;
    vec3 zen = vec3(.33,.52,.78), hor = vec3(.86,.85,.80), gro = vec3(.52,.49,.44);
    vec3 c = h > 0. ? mix(hor, zen, pow(h, .55)) : mix(hor, gro, pow(-h, .35));
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
  }`,
}));
scene.add(sky);

const $ = (s) => document.querySelector(s);
const status = $('#statut');
const maison = await chargerMaison(renderer, {
  onProgress: (e) => { if (e.total) status.textContent = `Chargement ${Math.round((e.loaded / e.total) * 100)} %`; },
});
scene.add(maison.root);
scene.environment = maison.envMap;
status.textContent = '';

// --------------------------------------------------------- caméra : orbite + visite
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 0.4;
controls.maxDistance = 80;
const LABELS = {
  Ensemble: 'Vue d’ensemble', Facade_Entree: 'Façade d’entrée', Patio: 'Le patio', Entree: 'L’entrée', Sejour: 'Le séjour',
  Salle_A_Manger: 'La salle à manger', Cuisine: 'La cuisine', Chambre: 'La chambre', Salle_De_Bain: 'La salle de bain',
  Bureau: 'Le bureau', Depuis_Le_Sejour: 'Du séjour vers le patio',
};
const ORDER = Object.keys(LABELS).filter((k) => maison.vues[k]);
const nav = $('#vues');
let anim = null, current = null;
function goTo(name, instant = false) {
  const v = maison.vues[name];
  if (!v) return;
  current = name;
  const interior = !['Ensemble', 'Facade_Entree'].includes(name);
  camera.fov = interior ? 62 : 40;
  camera.updateProjectionMatrix();
  // en intérieur, la cible est rapprochée : l'orbite devient un « regard autour de soi »
  const dir = v.cible.clone().sub(v.oeil);
  const target = interior ? v.oeil.clone().add(dir.normalize().multiplyScalar(0.6)) : v.cible.clone();
  controls.minDistance = interior ? 0.6 : 3;
  controls.maxDistance = interior ? 0.6 : 80;
  if (instant) { camera.position.copy(v.oeil); controls.target.copy(target); controls.update(); }
  else anim = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1: v.oeil.clone(), t1: target };
  nav.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vue === name)));
}
ORDER.forEach((k) => {
  const b = document.createElement('button');
  b.dataset.vue = k; b.textContent = LABELS[k];
  b.onclick = () => goTo(k);
  nav.append(b);
});

// --------------------------------------------------------- toiture amovible et pièces
let roofTarget = params.get('toit') === '0' ? 1 : 0, roof = roofTarget;
const roofBtn = $('#toit');
const syncRoof = () => { roofBtn.setAttribute('aria-pressed', String(roofTarget === 1)); roofBtn.textContent = roofTarget ? 'Reposer la toiture' : 'Soulever la toiture'; };
roofBtn.onclick = () => { roofTarget = roofTarget ? 0 : 1; syncRoof(); };
syncRoof();
$('#lumiere').oninput = (e) => maison.setExposition({ lumiere: Number(e.target.value) / 100 });

// --------------------------------------------------------- boucle de rendu + mesures
function resize() {
  renderer.setSize(host.clientWidth, host.clientHeight);
  camera.aspect = host.clientWidth / host.clientHeight;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(host);
resize();
goTo(params.get('vue') || 'Ensemble', true);

const stats = $('#mesures');
let frames = 0, acc = 0, last = performance.now(), fps = 0;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (anim) {
    anim.t = Math.min(1, anim.t + dt / 1.6);
    const k = ease(anim.t);
    camera.position.lerpVectors(anim.p0, anim.p1, k);
    controls.target.lerpVectors(anim.t0, anim.t1, k);
    if (anim.t >= 1) anim = null;
  }
  roof += (roofTarget - roof) * (1 - Math.exp(-dt * 4));
  if (maison.toiture) { maison.toiture.position.y = roof * 7; maison.toiture.visible = roof < 0.98; }
  controls.update();
  renderer.render(scene, camera);
  frames++; acc += dt;
  if (acc > 0.5) {
    fps = Math.round(frames / acc); frames = 0; acc = 0;
    const i = renderer.info.render;
    stats.textContent = `${fps} i/s · ${i.calls} appels · ${(i.triangles / 1000).toFixed(0)} k triangles`;
  }
});
window.__maison = { ready: true, goTo, maison, renderer, camera };
