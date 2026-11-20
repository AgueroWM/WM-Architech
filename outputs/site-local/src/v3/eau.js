// Le monde de la maison : un ciel photographique (cumulus jusqu'à l'horizon) et une eau calme
// qui s'étend à perte de vue, avec le reflet de la maison et des nuages.
// - ciel : bande d'horizon en haute définition (−6° à +66°) + ciel entier basse définition pour le zénith ;
// - eau  : reflet plan calculé dans une texture (niveaux haut/moyen), ou reflet du ciel seul (niveau bas),
//          Fresnel, rides légères, brume d'horizon.
// Les valeurs du ciel sont déjà « développées » (tonemap AgX dans Blender) : ciel, eau et reflet sont donc
// tous en couleurs d'affichage ; la maison est développée à part dans le reflet (voir maison.js).
import * as THREE from 'three';

const CIEL_GLSL = /* glsl */`
uniform sampler2D tBande;
uniform sampler2D tBas;
uniform float uRot;
#define PI_ 3.141592653589793
vec3 ciel(vec3 d) {
  d = normalize(d);
  float u = atan(d.z, d.x) / (2.0 * PI_) + 0.5 + uRot;
  float e = asin(clamp(d.y, -1.0, 1.0)) * 57.29577951;
  vec3 lo = texture2D(tBas, vec2(u, e / 180.0 + 0.5)).rgb;
  if (e > 66.0 || e < -6.0) return lo;
  vec3 hi = texture2D(tBande, vec2(u, (e + 6.0) / 72.0)).rgb;
  float k = smoothstep(58.0, 66.0, e) + 1.0 - smoothstep(-6.0, -3.0, e);
  return mix(hi, lo, clamp(k, 0.0, 1.0));
}
`;

const BRUIT_GLSL = /* glsl */`
vec2 h2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return -1.0 + 2.0 * fract(sin(p) * 43758.5453); }
float gn(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(dot(h2(i), f), dot(h2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
             mix(dot(h2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), dot(h2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x), u.y);
}
vec2 ride(vec2 p) { float h = gn(p); return vec2(gn(p + vec2(0.07, 0.0)) - h, gn(p + vec2(0.0, 0.07)) - h) / 0.07; }
`;

// lente dérive des nuages (fraction de tour), partagée par le ciel et l'eau
export const cielRot = { value: 0 };

export function texturesCiel(bande, bas) {
  for (const t of [bande, bas]) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false;           // pas de couture à la jonction 0/360° ; le ciel est toujours agrandi
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.wrapS = THREE.RepeatWrapping;
  }
}

export function creerCiel(bande, bas, papier) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { tBande: { value: bande }, tBas: { value: bas }, uFade: { value: 1 }, uPapier: { value: papier.clone() }, uRot: cielRot },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = vec4(p.xy, p.w * 0.99999, p.w);
      }`,
    fragmentShader: CIEL_GLSL + /* glsl */`
      uniform float uFade; uniform vec3 uPapier; varying vec3 vDir;
      void main() {
        gl_FragColor = vec4(mix(uPapier, ciel(vDir), uFade), 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -20;
  mesh.onBeforeRender = (r, s, cam) => { mesh.position.copy(cam.position); mesh.updateMatrixWorld(); };
  return mesh;
}

export function creerEau({ renderer, scene, bande, bas, niveau, reglage, papier }) {
  const geo = new THREE.PlaneGeometry(9000, 9000);
  const ondes = reglage.ondes;
  const mat = new THREE.ShaderMaterial({
    defines: ondes ? { ONDES: '' } : {},
    uniforms: {
      tBande: { value: bande }, tBas: { value: bas }, tReflet: { value: null }, uRT: { value: 0 }, uRot: cielRot,
      uTex: { value: new THREE.Matrix4() }, uTemps: { value: 0 }, uFade: { value: 1 },
      uEau: { value: new THREE.Color('#3f5865') }, uR0: { value: 0.3 }, uPapier: { value: papier.clone() },
      uRide: { value: 1 },
    },
    vertexShader: /* glsl */`
      uniform mat4 uTex; varying vec4 vRefl; varying vec3 vMonde;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vMonde = w.xyz;
        vRefl = uTex * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: CIEL_GLSL + BRUIT_GLSL + /* glsl */`
      uniform sampler2D tReflet; uniform float uRT, uTemps, uFade, uR0, uRide;
      uniform vec3 uEau, uPapier;
      varying vec4 vRefl; varying vec3 vMonde;
      void main() {
        vec3 toEye = cameraPosition - vMonde;
        float dist = length(toEye);
        vec3 V = toEye / dist;
        vec2 n = vec2(0.0);
        #ifdef ONDES
          vec2 p = vMonde.xz;
          n = ride(p * 0.42 + uTemps * vec2(0.045, 0.03)) * 0.55 + ride(p * 1.55 - uTemps * vec2(0.03, 0.06)) * 0.28;
          n *= uRide / (1.0 + dist * 0.045);
        #endif
        vec3 refl;
        if (uRT > 0.5) {
          refl = texture2D(tReflet, vRefl.xy / vRefl.w + n * 0.011).rgb;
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
        col = mix(col, hz, smoothstep(180.0, 2600.0, dist) * 0.85);
        gl_FragColor = vec4(mix(uPapier, col, uFade), 1.0);
        #include <colorspace_fragment>
      }`,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = niveau;
  mesh.renderOrder = -15;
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
      rt = new THREE.WebGLRenderTarget(W, H, { samples: reglage.msaa ? 4 : 0, depthBuffer: true, generateMipmaps: false, minFilter: THREE.LinearFilter });
      rt.texture.colorSpace = THREE.SRGBColorSpace;      // 8 bits en sRGB : pas de bandes dans les ombres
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
    setTemps(t) { mat.uniforms.uTemps.value = t; },
    actif: () => !!rt,
  };
}
