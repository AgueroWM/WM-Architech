// Le monde de la maison : un ciel photographique (cumulus jusqu'à l'horizon) et une eau calme
// qui s'étend à perte de vue, avec le reflet de la maison et des nuages.
// - ciel : bande d'horizon en haute définition (−6° à +66°) + ciel entier basse définition pour le zénith ;
// - eau  : reflet plan calculé dans une texture (tous les niveaux, sauf rendu logiciel), Fresnel,
//          rides lues dans une petite texture (2 lectures par pixel : robuste et léger sur téléphone),
//          brume d'horizon.
// Chaîne de couleur unique (voir scene.js) : chaque matériau développe et encode lui-même sa couleur,
// la vue et le reflet utilisent donc les mêmes programmes. Le reflet est stocké en couleurs d'affichage.
import * as THREE from 'three';

const CIEL_GLSL = /* glsl */`
uniform sampler2D tBande;
uniform sampler2D tBas;
uniform float uRot;
uniform vec3 uCielTeinte;
uniform vec3 uLueurDir;
uniform float uLueur;
#define PI_ 3.141592653589793
// lumière du jour (soleil réglable) : le ciel photographique s'assombrit et se réchauffe quand le soleil
// descend, avec une lueur du côté du soleil ; neutre (1, 0) à la position de référence
vec3 heureCiel(vec3 c, vec3 d, float e) {
  float g = max(dot(d, uLueurDir), 0.0);
  float bas = 1.0 - smoothstep(0.0, 30.0, e);
  return c * uCielTeinte + uLueur * vec3(1.0, 0.62, 0.36) * (pow(g, 6.0) * 0.9 + pow(g, 2.0) * 0.25) * bas;
}
vec3 ciel(vec3 d) {
  d = normalize(d);
  float u = atan(d.z, d.x) / (2.0 * PI_) + 0.5 + uRot;
  float e = asin(clamp(d.y, -1.0, 1.0)) * 57.29577951;
  vec3 lo = texture2D(tBas, vec2(u, e / 180.0 + 0.5)).rgb;
  if (e > 66.0 || e < -6.0) return heureCiel(lo, d, e);
  vec3 hi = texture2D(tBande, vec2(u, (e + 6.0) / 72.0)).rgb;
  float k = smoothstep(58.0, 66.0, e) + 1.0 - smoothstep(-6.0, -3.0, e);
  return heureCiel(mix(hi, lo, clamp(k, 0.0, 1.0)), d, e);
}
`;

// lente dérive des nuages (fraction de tour), partagée par le ciel et l'eau
export const cielRot = { value: 0 };
// teinte du ciel selon l'heure, lueur autour d'un soleil bas (voir scene.js, setSoleil)
export const cielGrade = { teinte: { value: new THREE.Color(1, 1, 1) }, dir: { value: new THREE.Vector3(0, 1, 0) }, lueur: { value: 0 } };
const uniformsGrade = () => ({ uCielTeinte: cielGrade.teinte, uLueurDir: cielGrade.dir, uLueur: cielGrade.lueur });

export function texturesCiel(bande, bas) {
  for (const t of [bande, bas]) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false;           // pas de couture à la jonction 0/360° ; le ciel est toujours agrandi
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.wrapS = THREE.RepeatWrapping;
  }
}

// Texture de rides périodique : somme d'ondes à vecteurs d'onde entiers (raccord parfait), pente stockée en RG.
// Calculée une fois, au calme (preparerRides, pendant que la maison se télécharge), puis réutilisée.
let rides = null;
export function preparerRides() { return (rides ??= textureRides()); }
function textureRides(taille = 128) {
  const N = taille, data = new Uint8Array(N * N * 4);
  let s = 12345;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const ondes = [];
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2, f = 2 + Math.floor(rnd() * 9);
    const kx = Math.round(Math.cos(a) * f), ky = Math.round(Math.sin(a) * f);
    if (!kx && !ky) continue;
    ondes.push([kx, ky, rnd() * Math.PI * 2, 1 / Math.hypot(kx, ky)]);
  }
  // vecteurs d'onde entiers et N puissance de 2 : l'angle ne prend que N valeurs (table), la phase se
  // sépare (cos(a + ph) = cos a cos ph − sin a sin ph). Même résultat, sans 800 000 appels à cos (32 ms
  // d'un seul tenant pendant que le plan se dessine)
  const cosT = new Float32Array(N), sinT = new Float32Array(N);
  for (let i = 0; i < N; i++) { cosT[i] = Math.cos(2 * Math.PI * i / N); sinT[i] = Math.sin(2 * Math.PI * i / N); }
  const n = ondes.length, KX = new Int32Array(n), KY = new Int32Array(n), CP = new Float32Array(n), SP = new Float32Array(n);
  ondes.forEach(([kx, ky, ph, amp], w) => { KX[w] = kx; KY[w] = ky; CP[w] = Math.cos(ph) * amp; SP[w] = Math.sin(ph) * amp; });
  const masque = N - 1;
  let max = 0;
  const gx = new Float32Array(N * N), gy = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let dx = 0, dy = 0;
    for (let w = 0; w < n; w++) {
      const k = (KX[w] * x + KY[w] * y) & masque;
      const c = cosT[k] * CP[w] - sinT[k] * SP[w];
      dx += c * KX[w]; dy += c * KY[w];
    }
    const i = y * N + x;
    gx[i] = dx; gy[i] = dy;
    if (dx > max) max = dx; else if (-dx > max) max = -dx;
    if (dy > max) max = dy; else if (-dy > max) max = -dy;
  }
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = Math.round(127.5 + 127 * gx[i] / max);
    data[i * 4 + 1] = Math.round(127.5 + 127 * gy[i] / max);
    data[i * 4 + 2] = 128; data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function creerCiel(bande, bas, papier) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { tBande: { value: bande }, tBas: { value: bas }, uFade: { value: 1 }, uPapier: { value: papier.clone() }, uRot: cielRot, ...uniformsGrade() },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = vec4(p.xy, p.w, p.w);      // tout au fond : ne passe que là où rien n'est dessiné
      }`,
    fragmentShader: CIEL_GLSL + /* glsl */`
      uniform float uFade; uniform vec3 uPapier; varying vec3 vDir;
      void main() {
        // sous l'horizon (au-delà du bout de l'eau, vu de haut) : la couleur exacte de l'horizon,
        // celle vers laquelle l'eau se fond au loin : aucun raccord visible
        vec3 d = normalize(vDir); d.y = max(d.y, 0.002);
        gl_FragColor = sRGBTransferOETF(vec4(mix(uPapier, ciel(d), uFade), 1.0));
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: true, toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat);
  mesh.frustumCulled = false;
  // dessiné après la maison et l'eau (profondeur au fond de la scène) : seuls les pixels de ciel réellement
  // visibles sont calculés, pas ceux qu'un mur ou l'eau recouvrent
  mesh.renderOrder = 50;
  mesh.onBeforeRender = (r, s, cam) => { mesh.position.copy(cam.position); mesh.updateMatrixWorld(); };
  return mesh;
}

export function creerEau({ renderer, scene, bande, bas, niveau, reglage, papier, centre }) {
  const geo = new THREE.PlaneGeometry(9000, 9000);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      tBande: { value: bande }, tBas: { value: bas }, tReflet: { value: null }, tRides: { value: preparerRides() },
      uRT: { value: 0 }, uRot: cielRot,
      uTex: { value: new THREE.Matrix4() }, uTemps: { value: 0 }, uFade: { value: 1 },
      uEau: { value: new THREE.Color('#3f5865') }, uR0: { value: 0.3 }, uPapier: { value: papier.clone() },
      uRide: { value: 1 }, uCentre: { value: centre.clone() }, uRayon: { value: -10 },
      ...uniformsGrade(),
    },
    vertexShader: /* glsl */`
      uniform mat4 uTex; varying vec4 vRefl; varying vec3 vMonde;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vMonde = w.xyz;
        vRefl = uTex * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: CIEL_GLSL + /* glsl */`
      uniform sampler2D tReflet, tRides; uniform float uRT, uTemps, uFade, uR0, uRide, uRayon;
      uniform vec3 uEau, uPapier; uniform vec2 uCentre;
      varying vec4 vRefl; varying vec3 vMonde;
      void main() {
        vec3 toEye = cameraPosition - vMonde;
        float dist = length(toEye);
        vec3 V = toEye / dist;
        // rides : deux échelles qui dérivent lentement, atténuées au loin (les mipmaps les lissent)
        vec2 p = vMonde.xz;
        vec2 n = (texture2D(tRides, p * 0.043 + uTemps * vec2(0.0045, 0.003)).rg - 0.5) * 2.6
               + (texture2D(tRides, p * 0.137 + vec2(0.37, 0.11) - uTemps * vec2(0.004, 0.0075)).rg - 0.5) * 1.4;
        n *= uRide / (1.0 + dist * 0.045);
        vec3 refl;
        if (uRT > 0.5) {
          refl = sRGBTransferEOTF(texture2D(tReflet, vRefl.xy / vRefl.w + n * 0.011)).rgb;
        } else {
          refl = ciel(reflect(-V, normalize(vec3(n.x * 0.5, 1.0, n.y * 0.5))));
          // sans reflet calculé : une ombre douce au pied du socle ancre la maison sur l'eau
          vec2 q = abs(vMonde.xz) - vec2(10.4, 8.4);
          float dSocle = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
          refl *= mix(0.42, 1.0, smoothstep(0.0, 4.0, dSocle));
        }
        float cosT = clamp(V.y, 0.0, 1.0);
        float F = uR0 + (1.0 - uR0) * pow(1.0 - cosT, 5.0);
        vec3 col = mix(uEau, refl, F);
        // brume : au loin, l'eau se fond dans la ligne d'horizon du ciel
        vec3 hz = ciel(vec3(-V.x, 0.002, -V.z));
        col = mix(col, hz, smoothstep(180.0, 2600.0, dist) * 0.85 + smoothstep(2300.0, 3150.0, dist) * 0.15);
        // le papier devient eau : une vague part de l'olivier (uRayon), puis tout le reste suit (uFade)
        // front net quand la vague est petite, de plus en plus doux en s'éloignant (pas d'anneau visible à la fin)
        float onde = 1.0 - smoothstep(uRayon - 2.5 - max(uRayon, 0.0) * 0.4, uRayon, length(vMonde.xz - uCentre));
        float k = max(uFade, onde);
        gl_FragColor = sRGBTransferOETF(vec4(mix(uPapier, col, k), 1.0));
      }`,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = niveau;
  mesh.renderOrder = 40;          // après la maison : l'eau cachée par le socle et les murs n'est pas calculée
  mesh.updateMatrixWorld();

  // ------------------------------------------------------------------ reflet plan (d'après three/addons Reflector)
  let rt = null;
  const cible = { w: 0, h: 0 };
  const vcam = new THREE.PerspectiveCamera();
  const normal = new THREE.Vector3(), planPos = new THREE.Vector3(), camPos = new THREE.Vector3();
  const rotM = new THREE.Matrix4(), regard = new THREE.Vector3(), vue = new THREE.Vector3(), tgt = new THREE.Vector3();
  const plan = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  let echelle = reglage.reflet;

  function taille(w, h) {
    if (!echelle) { if (rt) { rt.dispose(); rt = null; } mat.uniforms.uRT.value = 0; return; }
    const W = Math.max(64, Math.round(w * echelle)), H = Math.max(64, Math.round(h * echelle));
    if (rt && cible.w === W && cible.h === H) return;
    cible.w = W; cible.h = H;
    if (!rt) {
      // couleurs d'affichage sur 8 bits (pas de bandes) ; même chaîne de couleur que l'écran
      rt = new THREE.WebGLRenderTarget(W, H, { samples: reglage.msaa ? 4 : 0, depthBuffer: true, generateMipmaps: false, minFilter: THREE.LinearFilter });
      mat.uniforms.tReflet.value = rt.texture;
    } else rt.setSize(W, H);
    mat.uniforms.uRT.value = 1;
  }

  // calcule le reflet pour la caméra donnée ; masque : objets à cacher pendant le rendu du reflet
  function reflet(camera, masque = []) {
    if (!rt || !mesh.visible) return false;
    planPos.setFromMatrixPosition(mesh.matrixWorld);
    camPos.setFromMatrixPosition(camera.matrixWorld);
    rotM.extractRotation(mesh.matrixWorld);
    normal.set(0, 0, 1).applyMatrix4(rotM);
    vue.subVectors(planPos, camPos);
    if (vue.dot(normal) > 0) return false;           // caméra sous l'eau : pas de reflet
    vue.reflect(normal).negate().add(planPos);
    rotM.extractRotation(camera.matrixWorld);
    regard.set(0, 0, -1).applyMatrix4(rotM).add(camPos);
    tgt.subVectors(planPos, regard).reflect(normal).negate().add(planPos);
    vcam.position.copy(vue);
    vcam.up.set(0, 1, 0).applyMatrix4(rotM).reflect(normal);
    vcam.lookAt(tgt);
    vcam.far = camera.far; vcam.near = camera.near;
    vcam.updateMatrixWorld();
    vcam.projectionMatrix.copy(camera.projectionMatrix);
    mat.uniforms.uTex.value.copy(BIAS).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse).multiply(mesh.matrixWorld);
    // plan de coupe oblique : rien de ce qui est sous l'eau n'apparaît dans le reflet
    plan.setFromNormalAndCoplanarPoint(normal, planPos).applyMatrix4(vcam.matrixWorldInverse);
    clip.set(plan.normal.x, plan.normal.y, plan.normal.z, plan.constant);
    const pm = vcam.projectionMatrix.elements;
    q.x = (Math.sign(clip.x) + pm[8]) / pm[0];
    q.y = (Math.sign(clip.y) + pm[9]) / pm[5];
    q.z = -1.0;
    q.w = (1.0 + pm[10]) / pm[14];
    clip.multiplyScalar(2.0 / clip.dot(q));
    pm[2] = clip.x; pm[6] = clip.y; pm[10] = clip.z + 1.0 - 0.003; pm[14] = clip.w;
    vcam.projectionMatrixInverse.copy(vcam.projectionMatrix).invert();

    mesh.visible = false;
    const caches = masque.filter((o) => o.visible);
    for (const o of caches) o.visible = false;
    const avant = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.state.buffers.depth.setMask(true);
    renderer.clear();
    renderer.render(scene, vcam);
    renderer.setRenderTarget(avant);
    for (const o of caches) o.visible = true;
    mesh.visible = true;
    return true;
  }

  return {
    mesh, mat,
    taille, reflet,
    setEchelle(e, w, h) { echelle = e; taille(w, h); },
    // reflet calculé (true) ou reflet du ciel seul (false, ex. vu de l'intérieur où le reflet n'est pas recalculé)
    setModeRT(on) { mat.uniforms.uRT.value = on && rt ? 1 : 0; },
    setFade(f) { mat.uniforms.uFade.value = f; },
    setOnde(r) { mat.uniforms.uRayon.value = r; },
    setTemps(t) { mat.uniforms.uTemps.value = t; },
    actif: () => !!rt,
  };
}
