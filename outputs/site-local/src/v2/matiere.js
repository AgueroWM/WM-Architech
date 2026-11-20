// « La matière » : quatre échantillons de matériaux scannés éclairés en lumière rasante qui suit le pointeur,
// puis comparaison maquette blanche / rendu final.
import * as THREE from 'three';

const BASE = '/assets/matiere/';
// largeur réelle représentée par chaque échantillon (m) et réglages
const MATS = {
  pierre: { span: 1.1, normal: 1.6, rough: 1.0 },
  travertin: { span: 0.9, normal: 1.4, rough: 1.0 },
  chene: { span: 0.55, normal: 1.2, rough: 1.0 },
  lin: { span: 0.16, normal: 1.8, rough: 1.0 },
};
const TILE = { pierre: 2.1, travertin: 1.5, chene: 1.8, lin: 0.27 };

export function initMatiere({ mobile }) {
  initCompare();
  const host = document.getElementById('swatches');
  const canvas = document.getElementById('swatch-canvas');
  let started = false;
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !started) { started = true; start(); } }, { rootMargin: '60% 0px' }).observe(host);

  function start() {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setScissorTest(true);
    const loader = new THREE.TextureLoader();
    const figs = [...host.querySelectorAll('figure[data-swatch]')];
    const items = figs.map((fig) => {
      const id = fig.dataset.swatch, m = MATS[id];
      const scene = new THREE.Scene();
      const cam = new THREE.PerspectiveCamera(30, 0.75, 0.01, 10);
      cam.position.set(0, 0, 1.0); cam.lookAt(0, 0, 0);
      const h = 2 * Math.tan(THREE.MathUtils.degToRad(15)) * 1.0, w = h * 0.75;
      const rep = m.span / TILE[id];
      const load = (s, color) => loader.loadAsync(`${BASE}${id}_${s}.webp`).then((t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep * h / w); t.anisotropy = 8;
        if (color) t.colorSpace = THREE.SRGBColorSpace; return t;
      });
      const mat = new THREE.MeshStandardMaterial({ roughness: m.rough, metalness: 0 });
      Promise.all([load('col', true), load('nrm'), load('rgh')]).then(([c, n, r]) => {
        mat.map = c; mat.normalMap = n; mat.roughnessMap = r; mat.normalScale.set(m.normal, m.normal); mat.needsUpdate = true; dirty = true;
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.05, h * 1.05), mat);
      scene.add(plane);
      scene.add(new THREE.HemisphereLight('#fff6ea', '#3a332b', 0.85));
      const light = new THREE.PointLight('#ffe2b8', 0.85, 0, 1.2);
      scene.add(light);
      return { fig, scene, cam, light, w, h, target: new THREE.Vector2(0.3, 0.3), cur: new THREE.Vector2(0.3, 0.3), hover: false };
    });
    let dirty = true;
    const pointer = { x: 0, y: 0, in: false };
    host.addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.in = true; });
    host.addEventListener('pointerleave', () => { pointer.in = false; });

    function resize() {
      const r = canvas.getBoundingClientRect();
      renderer.setSize(r.width, r.height, false);
      dirty = true;
    }
    window.addEventListener('resize', resize); resize();
    let visible = false;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(host);
    const t0 = performance.now();
    const loop = (now) => {
      requestAnimationFrame(loop);
      if (!visible) return;
      const cr = canvas.getBoundingClientRect();
      const t = (now - t0) / 1000;
      for (const [i, it] of items.entries()) {
        const r = it.fig.getBoundingClientRect();
        if (pointer.in && pointer.x > r.left - 60 && pointer.x < r.right + 60 && pointer.y > r.top - 60 && pointer.y < r.bottom + 60) {
          it.target.set(((pointer.x - r.left) / r.width - 0.5) * it.w, -((pointer.y - r.top) / r.height - 0.5) * it.h);
        } else {
          // lumière rasante qui glisse lentement d'elle-même
          const a = t * 0.35 + i * 1.7;
          it.target.set(Math.cos(a) * it.w * 0.75, Math.sin(a * 0.8) * it.h * 0.55);
        }
        it.cur.lerp(it.target, 0.08);
        it.light.position.set(it.cur.x, it.cur.y, 0.055);
        const x = r.left - cr.left, y = cr.bottom - r.bottom;
        renderer.setViewport(x, y, r.width, r.height);
        renderer.setScissor(x, y, r.width, r.height);
        it.cam.aspect = r.width / r.height; it.cam.updateProjectionMatrix();
        renderer.render(it.scene, it.cam);
      }
    };
    requestAnimationFrame(loop);
  }
}

function initCompare() {
  const frame = document.getElementById('compare-frame');
  const top = document.getElementById('compare-top');
  const handle = document.getElementById('compare-handle');
  if (!frame) return;
  let v = 50, drag = false, auto = true;
  const set = (x) => {
    v = Math.max(0, Math.min(100, x));
    top.style.clipPath = `inset(0 ${100 - v}% 0 0)`;
    handle.style.left = v + '%';
    handle.setAttribute('aria-valuenow', Math.round(v));
  };
  const fromEvent = (e) => { const r = frame.getBoundingClientRect(); set(((e.clientX - r.left) / r.width) * 100); };
  frame.addEventListener('pointerdown', (e) => { drag = true; auto = false; frame.setPointerCapture(e.pointerId); fromEvent(e); });
  frame.addEventListener('pointermove', (e) => { if (drag) fromEvent(e); });
  frame.addEventListener('pointerup', () => (drag = false));
  handle.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') set(v - 4); else if (e.key === 'ArrowRight') set(v + 4); else return;
    auto = false; e.preventDefault();
  });
  // à l'apparition, le curseur balaie l'image une fois pour montrer le geste
  new IntersectionObserver(([e], o) => {
    if (!e.isIntersecting) return;
    o.disconnect();
    const t0 = performance.now();
    const step = (now) => {
      if (!auto) return;
      const u = Math.min(1, (now - t0) / 2600);
      set(50 + Math.sin(u * Math.PI * 2) * 32 * (1 - u * 0.4));
      if (u < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, { threshold: 0.5 }).observe(frame);
  set(50);
}
