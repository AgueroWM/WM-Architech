// Visite intérieure : panoramas équirectangulaires rendus dans Cycles (photoréalistes, précalculés).
// Glisser pour regarder ; repères au sol pour avancer ; fondu enchaîné entre deux pièces.
import * as THREE from 'three';

const BASE = '/assets/visite/';
// Positions en repère three.js (x est, y haut, z sud) — identiques aux caméras Blender (rendus_site.py)
const ST = {
  seuil: { nom: 'Le seuil', sous: 'Galerie couverte', p: [-1.4, 1.55, 4.7], vers: [1.6, 1.5, 0.4], liens: ['patio', 'entree'] },
  patio: { nom: 'Le patio', sous: 'Sous l’olivier', p: [0.4, 1.55, 4.4], vers: [-1, 1.5, -3], liens: ['seuil', 'sejour', 'repas'] },
  entree: { nom: 'L’entrée', sous: 'Distribution', p: [-4.4, 1.55, -0.1], vers: [-4, 1.3, -4.5], liens: ['seuil', 'sejour', 'chambre'] },
  sejour: { nom: 'Le séjour', sous: 'Vers le patio', p: [-2.6, 1.55, -2.7], vers: [2.75, 1.4, 2.6], liens: ['entree', 'patio', 'repas'] },
  repas: { nom: 'Salle à manger', sous: 'Et cuisine', p: [3.0, 1.55, -2.6], vers: [7.5, 1.2, -5], liens: ['sejour', 'patio'] },
  chambre: { nom: 'La chambre', sous: 'Côté jardin', p: [-5.0, 1.55, 3.7], vers: [-7.5, 1.0, 4.1], liens: ['entree'] },
};
const ORDER = ['seuil', 'patio', 'sejour', 'repas', 'entree', 'chambre'];

const vert = `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const frag = `
uniform sampler2D tA; uniform sampler2D tB; uniform float k; uniform float dark;
varying vec3 vDir;
#define RECIPROCAL_PI2 0.15915494309189535
#define RECIPROCAL_PI 0.3183098861837907
vec2 eq(vec3 d){ d = normalize(d); return vec2(atan(d.z, d.x) * RECIPROCAL_PI2 + 0.5, asin(clamp(d.y,-1.,1.)) * RECIPROCAL_PI + 0.5); }
void main(){ vec2 uv = eq(vDir); vec3 a = texture2D(tA, uv).rgb; vec3 b = texture2D(tB, uv).rgb; vec3 c = pow(mix(a,b,k), vec3(0.94)) * 1.05; gl_FragColor = vec4(c * (1.0 - dark), 1.0); }`;

export function initVisite({ mobile }) {
  const section = document.getElementById('visite');
  const canvas = document.getElementById('pano');
  let started = false;
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !started) { started = true; start(); } }, { rootMargin: '120% 0px' }).observe(section);

  function start() {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(mobile ? 80 : 68, 1, 0.1, 100);
    const loader = new THREE.TextureLoader();
    const blank = new THREE.DataTexture(new Uint8Array([20, 18, 16, 255]), 1, 1); blank.needsUpdate = true;
    const mat = new THREE.ShaderMaterial({ uniforms: { tA: { value: blank }, tB: { value: blank }, k: { value: 0 }, dark: { value: 0 } }, vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 96, 48), mat));
    const cache = new Map();
    const tex = (id) => {
      if (!cache.has(id)) cache.set(id, loader.loadAsync(BASE + (mobile ? 'm/' : '') + id + '.jpg').then((t) => {
        t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4;   // valeurs sRGB passées telles quelles (rendu Cycles déjà étalonné) t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
        renderer.initTexture(t); return t;
      }));
      return cache.get(id);
    };
    const view = { yaw: 0, pitch: -0.04, fov: camera.fov, scrollYaw: 0, drift: 0 };
    let current = null, busy = false, dirty = true;
    const dirOf = (a, b) => new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const yawOf = (d) => Math.atan2(-d.x, -d.z);   // caméra three.js : regard initial vers -z

    // ------------------------------------------------ boutons de pièces + mini-plan
    const stationsEl = document.getElementById('stations');
    ORDER.forEach((id) => {
      const b = document.createElement('button');
      b.type = 'button'; b.role = 'tab'; b.textContent = ST[id].nom; b.dataset.id = id;
      b.setAttribute('aria-selected', 'false');
      b.addEventListener('click', () => go(id));
      stationsEl.appendChild(b);
    });
    const mini = document.getElementById('minimap');
    let cone = null;
    fetch('/assets/maison/plan.json').then((r) => r.json()).then((d) => {
      const s = 8.6, ox = 11, oz = 9.5;
      const X = (x) => ((x + ox) * s).toFixed(1), Z = (z) => ((z + oz) * s).toFixed(1);
      let p = '';
      for (const loop of d.poche) { p += 'M' + loop.map((v, i) => (i % 2 ? Z(v) : X(v))).reduce((acc, v, i) => acc + (i % 2 ? ',' : (i ? ' L' : '')) + v, '') + 'Z'; }
      let g = '';
      for (let i = 0; i < d.baies.length; i += 4) g += `M${X(d.baies[i])},${Z(d.baies[i + 1])}L${X(d.baies[i + 2])},${Z(d.baies[i + 3])}`;
      let dots = '';
      for (const id of ORDER) { const st = ST[id]; dots += `<circle data-id="${id}" cx="${X(st.p[0])}" cy="${Z(st.p[2])}" r="4.2" fill="#9a5b36" fill-opacity=".35" style="cursor:pointer"/>`; }
      mini.innerHTML = `<svg viewBox="0 0 ${22 * s} ${19 * s}" aria-hidden="true">
        <path d="${g}" stroke="#5f8288" stroke-width=".8" fill="none"/>
        <path d="${p}" fill="#26231f"/>
        <g id="mini-cone"><path d="M0,0 L-15,-34 A37,37 0 0 1 15,-34 Z" fill="#9a5b36" fill-opacity=".28"/><circle r="5.5" fill="#9a5b36" stroke="#fbf8f2" stroke-width="2"/></g>
        ${dots}</svg>`;
      cone = mini.querySelector('#mini-cone');
      mini.querySelectorAll('circle[data-id]').forEach((c) => c.addEventListener('click', () => go(c.dataset.id)));
      mini._xz = (x, z) => [X(x), Z(z)];
      dirty = true;
    });

    // ------------------------------------------------ repères au sol (DOM projetés)
    const hotHost = document.getElementById('pano-hotspots');
    let hots = [];
    function buildHotspots(id) {
      hotHost.innerHTML = '';
      hots = ST[id].liens.map((to) => {
        const b = document.createElement('button');
        b.className = 'hotspot'; b.type = 'button';
        b.innerHTML = `<i></i><span>${ST[to].nom}</span>`;
        b.setAttribute('aria-label', 'Aller vers ' + ST[to].nom);
        b.addEventListener('click', () => go(to));
        hotHost.appendChild(b);
        // repère posé au sol, à 2,4 m dans la direction de la pièce visée (ou moins si elle est proche)
        const d = dirOf(ST[id].p, ST[to].p); d.y = 0;
        const dist = Math.max(2.8, Math.min(d.length() * 0.7, 4.2));
        d.normalize().multiplyScalar(dist); d.y = -1.3;
        return { el: b, dir: d };
      });
    }
    const v = new THREE.Vector3();
    function placeHotspots() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      for (const hs of hots) {
        v.copy(hs.dir).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
        const behind = new THREE.Vector3().copy(hs.dir).applyMatrix4(camera.matrixWorldInverse).z > 0;
        const vis = !behind && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
        hs.el.style.display = vis ? '' : 'none';
        if (vis) { hs.el.style.left = ((v.x + 1) / 2 * w) + 'px'; hs.el.style.top = ((1 - v.y) / 2 * h) + 'px'; }
      }
    }

    // ------------------------------------------------ navigation
    const fade = document.getElementById('pano-fade');
    const roomEl = document.getElementById('pano-room');
    async function go(id, first = false) {
      if (busy || id === current) return;
      busy = true;
      const from = current;
      const t = await tex(id);
      stationsEl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.id === id)));
      roomEl.innerHTML = `${ST[id].nom}<small>${ST[id].sous}</small>`;
      if (first || !from) {
        mat.uniforms.tA.value = t; mat.uniforms.k.value = 0;
        view.yaw = yawOf(dirOf(ST[id].p, ST[id].vers)); view.pitch = -0.04;
        fade.classList.add('clear');
      } else {
        // on tourne vers la pièce visée, on avance (zoom), puis fondu enchaîné
        mat.uniforms.tB.value = t;
        const d = dirOf(ST[from].p, ST[id].p);
        const y0 = view.yaw, y1 = y0 + wrap(yawOf(d) - (y0 + view.scrollYaw + view.drift));
        const t0 = performance.now(), dur = 1100;
        await new Promise((res) => {
          const step = (now) => {
            const u = Math.min(1, (now - t0) / dur), e = u * u * (3 - 2 * u);
            view.yaw = y0 + (y1 - y0) * Math.min(1, e * 1.6);
            view.fov = camera.userData.base - 22 * Math.sin(Math.PI * Math.min(1, u * 1.15) / 2) * (1 - Math.max(0, u - 0.6) / 0.4);
            mat.uniforms.k.value = Math.max(0, Math.min(1, (u - 0.35) / 0.45));
            dirty = true;
            if (u < 1) requestAnimationFrame(step); else res();
          };
          requestAnimationFrame(step);
        });
        mat.uniforms.tA.value = t; mat.uniforms.k.value = 0; view.fov = camera.userData.base;
      }
      current = id;
      buildHotspots(id);
      const [mx, mz] = mini._xz ? mini._xz(ST[id].p[0], ST[id].p[2]) : [0, 0];
      if (cone) cone.dataset.pos = mx + ',' + mz;
      busy = false; dirty = true;
      // préchargement des pièces voisines
      ST[id].liens.forEach((n) => tex(n));
    }
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

    // ------------------------------------------------ regard : glisser (souris, doigt), clavier
    let drag = null;
    const hint = document.getElementById('pano-hint');
    canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch, moved: false }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const k = (camera.fov / canvas.clientHeight) * (Math.PI / 180);
      view.yaw = drag.yaw + (e.clientX - drag.x) * k;
      view.pitch = Math.max(-1.1, Math.min(1.1, drag.pitch + (e.clientY - drag.y) * k));
      if (Math.abs(e.clientX - drag.x) > 4) { drag.moved = true; hint.classList.add('gone'); }
      dirty = true;
    });
    const end = () => { drag = null; };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    canvas.tabIndex = 0;
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') view.yaw += 0.12; else if (e.key === 'ArrowRight') view.yaw -= 0.12; else return;
      e.preventDefault(); dirty = true; hint.classList.add('gone');
    });

    // le défilement dans la section fait tourner doucement le regard
    let scrollP = 0;
    const onScroll = () => {
      const r = section.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
      if (Math.abs(p - scrollP) > 0.0005) { scrollP = p; view.scrollYaw = -p * 1.4; dirty = true; }
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    function resize() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.userData.base = w / h < 0.8 ? 82 : 68;
      view.fov = camera.userData.base; dirty = true;
    }
    window.addEventListener('resize', resize); resize();

    let visible = false;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; dirty = true; }).observe(section);
    let lastInteract = performance.now();
    const loop = (now) => {
      requestAnimationFrame(loop);
      if (!visible) return;
      if (drag || busy) lastInteract = now;
      // dérive lente quand personne ne touche à rien
      if (now - lastInteract > 2500 && !reducedMotion) { view.drift -= 0.00018 * 16; dirty = true; }
      if (!dirty) return;
      dirty = false;
      camera.fov = view.fov; camera.updateProjectionMatrix();
      camera.rotation.set(0, 0, 0); camera.rotation.order = 'YXZ';
      camera.rotation.y = view.yaw + view.scrollYaw + view.drift; camera.rotation.x = view.pitch;
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
      placeHotspots();
      if (cone && current && mini._xz) cone.dataset.pos = mini._xz(ST[current].p[0], ST[current].p[2]).join(',');
      if (cone && cone.dataset.pos) cone.setAttribute('transform', `translate(${cone.dataset.pos}) rotate(${(-(camera.rotation.y) * 180 / Math.PI).toFixed(1)})`);
    };
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(loop);
    go('seuil', true);
  }
}
