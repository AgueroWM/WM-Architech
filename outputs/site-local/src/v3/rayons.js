// Rayons de soleil et poussière en suspension, à l'intérieur.
// Chaque vitrage ensoleillé définit un volume : le vitrage balayé le long des rayons du soleil (un
// parallélépipède). Les pixels couverts par ce volume, et eux seuls, intègrent la lumière le long du regard.
// Ce qui éclaire un point du volume dépend de l'endroit où son rayon a traversé le vitrage : une petite carte
// d'ensoleillement par vitrage (16 × 16, adoucie), lue dans la carte d'ombres du soleil quand le soleil bouge,
// dit quelle part du vitrage reçoit le soleil (montants, débords de toit, galerie). Le rayon s'arrête aux murs
// de sa pièce (ou des pièces ouvertes sur elle), au sol et au plafond. Sans tirage au hasard : aucun grain.
// Diffusion vers l'avant (Henyey-Greenstein) : les rayons sont plus nets à contre-jour. La poussière : des
// points tirés dans ces mêmes volumes, visibles seulement dans la lumière.
import * as THREE from 'three';

const T = 16;              // carte d'ensoleillement : T × T texels par vitrage
const ZMAX = 4;            // pièces par zone (pièces ouvertes les unes sur les autres)
const PLAFOND = 3.0;

// Le passage dans le repère du volume (inverse de (A, B, C)) se calcule par sommet, pas par pixel.
const VS = /* glsl */`
attribute vec3 aO; attribute vec3 aA; attribute vec3 aB; attribute vec3 aC; attribute float aI;
varying vec3 vW; flat varying vec3 vO; flat varying vec3 vM0; flat varying vec3 vM1; flat varying vec3 vM2; flat varying int vI;
void main() {
  mat3 Mi = inverse(mat3(aA, aB, aC));
  vO = aO; vM0 = Mi[0]; vM1 = Mi[1]; vM2 = Mi[2]; vI = int(aI + 0.5);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// Aucun « discard » : il désactiverait le test de profondeur anticipé, et les rayons seraient calculés même
// derrière les murs. Les pixels hors du rayon sortent un noir (additif : sans effet).
const FS = (n, nb) => /* glsl */`
uniform sampler2D uMasque; uniform vec4 uZone[${nb * ZMAX}]; uniform float uZn[${nb}];
uniform vec3 uSoleil; uniform vec3 uCouleur; uniform float uDens; uniform float uExpo; uniform float uDedans;
varying vec3 vW; flat varying vec3 vO; flat varying vec3 vM0; flat varying vec3 vM1; flat varying vec3 vM2; flat varying int vI;
void main() {
  gl_FragColor = vec4(0.0);
  vec3 ro = cameraPosition, rd = normalize(vW - ro);
  mat3 Mi = mat3(vM0, vM1, vM2);
  vec3 lo = Mi * (ro - vO), ld = Mi * rd;
  vec3 t0 = -lo / ld, t1 = (1.0 - lo) / ld;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  float ta = max(max(tn.x, tn.y), max(tn.z, 0.0));
  float tb = min(min(tf.x, tf.y), tf.z);
  bool dedans = all(greaterThanEqual(lo, vec3(0.0))) && all(lessThanEqual(lo, vec3(1.0)));
  // deux passes : faces d'entrée (regard venu de l'extérieur du rayon, masquées par les murs) ; faces de
  // sortie quand on se tient dans le rayon (sans test de profondeur : elles passent souvent sous le sol)
  if (uDedans < 0.5) { if (dedans) return; }
  else { if (!dedans) return; ta = 0.0; }
  if (rd.y < -1e-4) tb = min(tb, (0.004 - ro.y) / rd.y);              // le sol
  if (rd.y > 1e-4) tb = min(tb, (${PLAFOND.toFixed(1)} - ro.y) / rd.y);   // le plafond
  // la pièce (ou les pièces ouvertes sur elle) : la marche se limite au trajet du regard dans leurs rectangles
  int nz = int(uZn[vI] + 0.5);
  vec2 rxz = vec2(abs(rd.x) < 1e-5 ? 1e-5 : rd.x, abs(rd.z) < 1e-5 ? 1e-5 : rd.z);
  float zs = 1e9, ze = -1e9;
  for (int k = 0; k < ${ZMAX}; k++) {
    if (k >= nz) break;
    vec4 r = uZone[vI * ${ZMAX} + k];
    vec2 a = (r.xy - ro.xz) / rxz, b = (r.zw - ro.xz) / rxz;
    vec2 lo2 = min(a, b), hi2 = max(a, b);
    float e0 = max(lo2.x, lo2.y), e1 = min(hi2.x, hi2.y);
    if (e1 > e0) { zs = min(zs, e0); ze = max(ze, e1); }
  }
  ta = max(ta, zs); tb = min(tb, ze);
  if (tb <= ta) return;
  float L = tb - ta, acc = 0.0;
  for (int i = 0; i < ${n}; i++) {
    float t = ta + (float(i) + 0.5) / float(${n}) * L;
    vec3 p = ro + rd * t, q = lo + ld * t;
    // plusieurs pièces : le regard peut sortir de l'une et entrer dans l'autre par un mur
    float z = 1.0;
    if (nz > 1) {
      z = 0.0;
      for (int k = 0; k < ${ZMAX}; k++) {
        vec4 r = uZone[vI * ${ZMAX} + k];
        z = max(z, step(r.x, p.x) * step(p.x, r.z) * step(r.y, p.z) * step(p.z, r.w));
      }
    }
    vec2 uv = clamp(q.xy, 0.0, 1.0);
    float m = textureLod(uMasque, vec2((float(vI * ${T}) + 0.5 + uv.x * ${(T - 1).toFixed(1)}) / ${(T * nb).toFixed(1)}, (0.5 + uv.y * ${(T - 1).toFixed(1)}) / ${T.toFixed(1)}), 0.0).r;
    acc += m * z * smoothstep(0.0, 0.06, min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y)));
  }
  acc *= L / float(${n});
  float g = 0.6, c = dot(rd, uSoleil);
  float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5);
  vec3 col = uCouleur * acc * uDens * (0.35 + 0.65 * hg) * uExpo;
  // plafond doux : face au soleil, à travers une grande baie, la lumière ne devient pas un voile laiteux
  gl_FragColor = vec4(0.22 * (1.0 - exp(-col / 0.22)), 1.0);
}`;

// carte d'ensoleillement : texel (i, u, v) = part du soleil qui atteint le vitrage i en (u, v), 6 cm côté pièce
const FS_MASQUE = (nb) => /* glsl */`
uniform sampler2DShadow uOmbre; uniform mat4 uOmbreM;
uniform vec3 uO[${nb}]; uniform vec3 uA[${nb}]; uniform vec3 uB[${nb}]; uniform vec3 uN[${nb}];
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  int i = px.x / ${T};
  vec2 uv = vec2(float(px.x - i * ${T}), float(px.y)) / ${(T - 1).toFixed(1)};
  float s = 0.0;
  for (int a = 0; a < 4; a++) for (int b = 0; b < 4; b++) {
    vec2 w = clamp(uv + (vec2(a, b) - 1.5) / ${(4 * (T - 1)).toFixed(1)}, 0.0, 1.0);
    vec3 p = uO[i] + uA[i] * w.x + uB[i] * w.y + uN[i] * 0.06;
    vec4 c = uOmbreM * vec4(p, 1.0);
    s += texture(uOmbre, vec3(c.xy, c.z - 0.001));
  }
  gl_FragColor = vec4(vec3(s / 16.0), 1.0);
}`;

// La poussière lit la carte d'ensoleillement (texture ordinaire), pas la carte d'ombres : une lecture
// d'ombre avec comparaison dans un vertex shader ne se compile pas sous Direct3D 11 (Chrome et Edge sous
// Windows, via ANGLE) ; le contexte WebGL est alors perdu et la page reste blanche.
const VS_P = (nb) => /* glsl */`
attribute vec3 aO; attribute vec3 aA; attribute vec3 aB; attribute vec3 aC; attribute vec4 aG; attribute float aI;
uniform float uT; uniform float uTaille; uniform sampler2D uMasque; uniform vec4 uZone[${nb * ZMAX}]; uniform vec3 uSoleil;
varying float vI;
void main() {
  vec3 q = fract(aG.xyz + vec3(0.011, -0.007, 0.009) * uT * (0.4 + aG.w) + 0.015 * vec3(sin(uT * 0.6 + aG.w * 31.0), cos(uT * 0.45 + aG.w * 17.0), sin(uT * 0.5 + aG.w * 7.0)));
  vec3 p = aO + aA * q.x + aB * q.y + aC * q.z;
  int i = int(aI + 0.5);
  float z = 0.0;
  for (int k = 0; k < ${ZMAX}; k++) {
    vec4 r = uZone[i * ${ZMAX} + k];
    z = max(z, step(r.x, p.x) * step(p.x, r.z) * step(r.y, p.z) * step(p.z, r.w));
  }
  float lit = z * textureLod(uMasque, vec2((float(i * ${T}) + 0.5 + q.x * ${(T - 1).toFixed(1)}) / ${(T * nb).toFixed(1)}, (0.5 + q.y * ${(T - 1).toFixed(1)}) / ${T.toFixed(1)}), 0.0).r;
  float bord = smoothstep(0.0, 0.12, min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y)));
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float c = dot(normalize(p - cameraPosition), uSoleil);
  vI = lit * bord * step(0.02, p.y) * step(p.y, ${PLAFOND.toFixed(1)}) * (0.55 + 0.45 * sin(uT * 1.7 + aG.w * 40.0)) * (0.4 + 1.4 * pow(max(c, 0.0), 4.0));
  gl_Position = projectionMatrix * mv;
  gl_PointSize = vI < 0.01 ? 0.0 : clamp(uTaille * (0.6 + aG.w) / max(0.25, -mv.z), 1.0, 6.0);
}`;
const FS_P = /* glsl */`
uniform vec3 uCouleur; uniform float uExpo;
varying float vI;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a = exp(-dot(c, c) * 16.0) * vI;
  gl_FragColor = vec4(uCouleur * a * 0.55 * uExpo, 1.0);
}`;

// pièces ouvertes les unes sur les autres : arête commune que les murs du plan couvrent à moins de moitié
function zones(plan) {
  const P = plan.pieces.filter((p) => p.id !== 'Patio');
  const segs = [];
  for (let i = 0; i + 3 < plan.murs.length; i += 4) segs.push(plan.murs.slice(i, i + 4));
  const parent = P.map((_, i) => i);
  const racine = (i) => (parent[i] === i ? i : (parent[i] = racine(parent[i])));
  for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) {
    const A = P[a].rect, B = P[b].rect;
    for (const ax of [0, 1]) {                     // 0 : arête à x constant ; 1 : à z constant
      const le = ax === 0 ? 1 : 0;
      for (const ea of [A[ax], A[ax + 2]]) for (const eb of [B[ax], B[ax + 2]]) {
        if (Math.abs(ea - eb) > 0.2) continue;
        const s0 = Math.max(A[le], B[le]), s1 = Math.min(A[le + 2], B[le + 2]);
        if (s1 - s0 < 0.4) continue;
        const iv = [];
        for (const [x0, z0, x1, z1] of segs) {
          const c0 = ax === 0 ? x0 : z0, c1 = ax === 0 ? x1 : z1, l0 = ax === 0 ? z0 : x0, l1 = ax === 0 ? z1 : x1;
          if (Math.abs(c0 - c1) < 0.05 && Math.abs(c0 - (ea + eb) / 2) < 0.25) iv.push([Math.max(s0, Math.min(l0, l1)), Math.min(s1, Math.max(l0, l1))]);
        }
        iv.sort((p, q) => p[0] - q[0]);
        let couvert = 0, cur = -1e9;
        for (const [p, q] of iv) { if (q <= cur) continue; couvert += q - Math.max(p, cur); cur = q; }
        if (couvert / (s1 - s0) < 0.5) parent[racine(a)] = racine(b);
      }
    }
  }
  return (id) => {
    const i = P.findIndex((p) => p.id === id);
    return P.filter((_, k) => racine(k) === racine(i)).map((p) => p.rect);
  };
}

// carreaux de verre (boîtes minces) → rectangles : origine, largeur, hauteur, normale côté pièce, zone
function carreaux(verres, plan) {
  const pieces = plan.pieces.filter((p) => p.id !== 'Patio');
  const piece = (x, z) => pieces.find((p) => x > p.rect[0] && x < p.rect[2] && z > p.rect[1] && z < p.rect[3]);
  const zoneDe = zones(plan);
  const out = [], box = new THREE.Box3();
  for (const o of verres) {
    o.geometry.computeBoundingBox();
    box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    const s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    if (s.y < 0.3) continue;
    const axeX = s.x < s.z;                  // carreau mince en x : il regarde vers ±x
    if (Math.min(s.x, s.z) > 0.12 || Math.max(s.x, s.z) < 0.25) continue;
    const n = axeX ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const pp = piece(c.x + n.x * 0.7, c.z + n.z * 0.7), pm = piece(c.x - n.x * 0.7, c.z - n.z * 0.7);
    const p = pp || pm;
    if (!p || (pp && pm)) continue;          // vitrage intérieur (entre deux pièces) : pas de soleil direct
    const O = new THREE.Vector3(axeX ? c.x : box.min.x, box.min.y, axeX ? box.min.z : c.z);
    const A = axeX ? new THREE.Vector3(0, 0, s.z) : new THREE.Vector3(s.x, 0, 0);
    const zone = zoneDe(p.id).slice(0, ZMAX).map((r) => [r[0] - 0.03, r[1] - 0.03, r[2] + 0.03, r[3] + 0.03]);
    out.push({ O, A, B: new THREE.Vector3(0, s.y, 0), nIn: n.multiplyScalar(pp ? 1 : -1), zone, nom: o.name });
  }
  return out;
}

export function creerRayons({ verres, plan, soleil, mobile, echantillons = 16, energieRef = 4, densite = 1 }) {
  const vitres = carreaux(verres, plan);
  const nb = Math.max(1, vitres.length);
  const group = new THREE.Group();
  group.name = 'Rayons';
  group.visible = false;

  // carte d'ensoleillement des vitrages
  const masque = new THREE.WebGLRenderTarget(T * nb, T, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const uOmbre = { value: null }, uOmbreM = { value: soleil.shadow.matrix };
  const vec = (k) => vitres.map((v) => v[k].clone()).concat(Array.from({ length: nb - vitres.length }, () => new THREE.Vector3()));
  const matM = new THREE.ShaderMaterial({
    uniforms: { uOmbre, uOmbreM, uO: { value: vec('O') }, uA: { value: vec('A') }, uB: { value: vec('B') }, uN: { value: vec('nIn') } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FS_MASQUE(nb), depthTest: false, depthWrite: false, toneMapped: false,
  });
  const ecranM = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), matM);
  ecranM.frustumCulled = false;
  const sceneM = new THREE.Scene(); sceneM.add(ecranM);
  const camM = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const zonesU = [];
  for (let i = 0; i < nb; i++) for (let k = 0; k < ZMAX; k++) {
    const r = vitres[i]?.zone[k];
    zonesU.push(r ? new THREE.Vector4(r[0], r[1], r[2], r[3]) : new THREE.Vector4(1e9, 1e9, -1e9, -1e9));
  }
  const commun = { uSoleil: { value: new THREE.Vector3(0, 1, 0) }, uCouleur: { value: new THREE.Color() }, uExpo: { value: 1 } };
  const dens = { value: 0.11 * densite };
  const zonesN = Array.from({ length: nb }, (_, i) => vitres[i]?.zone.length || 0);
  const uniV = (dedans) => ({ ...commun, uMasque: { value: masque.texture }, uZone: { value: zonesU }, uZn: { value: zonesN }, uDens: dens, uDedans: { value: dedans } });
  const optV = { vertexShader: VS, fragmentShader: FS(echantillons, nb), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
  const matV = new THREE.ShaderMaterial({ ...optV, uniforms: uniV(0), side: THREE.FrontSide, depthTest: true });
  const matD = new THREE.ShaderMaterial({ ...optV, uniforms: uniV(1), side: THREE.BackSide, depthTest: false });
  const matP = new THREE.ShaderMaterial({
    uniforms: { ...commun, uMasque: { value: masque.texture }, uZone: { value: zonesU }, uT: { value: 0 }, uTaille: { value: 4 } },
    vertexShader: VS_P(nb), fragmentShader: FS_P,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  // la passe « dedans » (sans test de profondeur, elle couvre l'écran) ne dessine que les volumes où se
  // tient la caméra : sa géométrie partage les sommets des volumes, avec son propre index
  const geoV = new THREE.BufferGeometry(), geoD = new THREE.BufferGeometry(), geoP = new THREE.BufferGeometry();
  const volumes = new THREE.Mesh(geoV, matV), dedans = new THREE.Mesh(geoD, matD), poussiere = new THREE.Points(geoP, matP);
  for (const o of [volumes, dedans, poussiere]) o.frustumCulled = false;
  volumes.renderOrder = 20; dedans.renderOrder = 20; poussiere.renderOrder = 21;
  group.add(volumes, dedans, poussiere);
  const PAR = mobile ? 26 : 70;          // grains de poussière par vitrage
  const graines = new Float32Array(nb * PAR * 4).map(() => Math.random());
  // 6 faces du parallélépipède (sommet k = O + A·bit0 + B·bit1 + C·bit2), 12 triangles par vitrage ; dans un
  // repère direct, cet ordre les tourne vers l'intérieur
  const FACES = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  let actifs = 0, masqueDu = true;

  // tampons alloués une fois pour toutes (tous les vitrages) et réécrits sur place : le soleil bouge à chaque
  // image pendant « la journée », recréer les tampons laisserait la mémoire de la carte graphique enfler
  const NV = nb * 36, NP = nb * PAR;
  const attr = (g, nom, n, k) => { const a = new THREE.BufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(nom, a); return a.array; };
  const V = { position: attr(geoV, 'position', NV, 3), aO: attr(geoV, 'aO', NV, 3), aA: attr(geoV, 'aA', NV, 3), aB: attr(geoV, 'aB', NV, 3), aC: attr(geoV, 'aC', NV, 3), aI: attr(geoV, 'aI', NV, 1) };
  const P = { aO: attr(geoP, 'aO', NP, 3), aA: attr(geoP, 'aA', NP, 3), aB: attr(geoP, 'aB', NP, 3), aC: attr(geoP, 'aC', NP, 3) };
  attr(geoP, 'position', NP, 3);
  geoP.setAttribute('aG', new THREE.BufferAttribute(graines, 4));
  geoP.setAttribute('aI', new THREE.BufferAttribute(new Float32Array(NP).map((_, j) => Math.floor(j / PAR)), 1));
  for (const [nom, a] of Object.entries(geoV.attributes)) geoD.setAttribute(nom, a);
  const indexD = new THREE.BufferAttribute(new Uint16Array(NV), 1);
  indexD.setUsage(THREE.DynamicDrawUsage);
  geoD.setIndex(indexD); geoD.setDrawRange(0, 0);
  const vols = [];          // volumes actifs : premier sommet, origine, passage au repère du volume
  let dedansCle = '';
  const qCam = new THREE.Vector3();
  function majDedans(cam) {
    let cle = '';
    for (const v of vols) {
      qCam.copy(cam).sub(v.O).applyMatrix3(v.Mi);
      if (qCam.x > -0.05 && qCam.x < 1.05 && qCam.y > -0.05 && qCam.y < 1.05 && qCam.z > -0.05 && qCam.z < 1.05) cle += v.debut + ',';
    }
    if (cle === dedansCle) return;
    dedansCle = cle;
    let n = 0;
    for (const d of cle.split(',').filter(Boolean)) for (let k = 0; k < 36; k++) indexD.array[n++] = +d + k;
    indexD.clearUpdateRanges(); indexD.addUpdateRange(0, n); indexD.needsUpdate = true;
    geoD.setDrawRange(0, n);
    dedans.visible = n > 0;
  }
  const boites = [], frustum = new THREE.Frustum(), mvp = new THREE.Matrix4();
  const C = new THREE.Vector3(), coins = Array.from({ length: 8 }, () => new THREE.Vector3());
  const allume = new Uint8Array(nb);
  const ecrire = (arr, i, v) => { arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z; };
  function maj(dir, couleur, hauteur) {
    commun.uSoleil.value.copy(dir);
    // couleur de la lumière : la brume et la poussière suivent le soleil (plus chaude, plus faible au couchant)
    commun.uCouleur.value.copy(couleur).multiplyScalar(THREE.MathUtils.smoothstep(hauteur, 1.5, 9) / energieRef);
    boites.length = 0; vols.length = 0; dedansCle = '-';
    let nv = 0;
    actifs = 0; allume.fill(0);
    if (hauteur > 1.5) vitres.forEach((v, i) => {
      // le soleil doit entrer : il éclaire la face extérieure du vitrage
      if (-(dir.x * v.nIn.x + dir.z * v.nIn.z) < 0.03) return;
      const L = Math.min(14, (v.O.y + v.B.y + 0.05) / Math.max(0.05, dir.y));
      C.copy(dir).multiplyScalar(-L);
      for (let k = 0; k < 8; k++) coins[k].copy(v.O).addScaledVector(v.A, k & 1).addScaledVector(v.B, (k >> 1) & 1).addScaledVector(C, (k >> 2) & 1);
      boites.push(new THREE.Box3().setFromPoints(coins));
      // faces tournées vers l'extérieur : leur ordre dépend de l'orientation du repère (A, B, C)
      const dehors = v.A.clone().cross(v.B).dot(C) < 0;
      vols.push({ debut: nv, O: v.O, Mi: new THREE.Matrix3().set(v.A.x, v.B.x, C.x, v.A.y, v.B.y, C.y, v.A.z, v.B.z, C.z).invert() });
      for (const f of FACES) for (const k of dehors ? [f[0], f[1], f[2], f[0], f[2], f[3]] : [f[0], f[2], f[1], f[0], f[3], f[2]]) {
        ecrire(V.position, nv, coins[k]); ecrire(V.aO, nv, v.O); ecrire(V.aA, nv, v.A); ecrire(V.aB, nv, v.B); ecrire(V.aC, nv, C);
        V.aI[nv] = i;
        nv++;
      }
      // grains : ceux du vitrage i (leurs graines restent les mêmes d'un soleil à l'autre)
      for (let k = 0; k < PAR; k++) {
        const j = i * PAR + k;
        ecrire(P.aO, j, v.O); ecrire(P.aA, j, v.A); ecrire(P.aB, j, v.B); ecrire(P.aC, j, C);
      }
      allume[i] = 1;
      actifs++;
    });
    // vitrages à l'ombre : leurs grains envoyés sous le sol (ils ne s'allument pas)
    for (let i = 0; i < nb; i++) if (!allume[i]) for (let k = 0; k < PAR; k++) P.aO[(i * PAR + k) * 3 + 1] = -50;
    for (const [g, n] of [[geoV, nv], [geoP, NP]]) {
      for (const a of Object.values(g.attributes)) if (a.usage === THREE.DynamicDrawUsage) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
      g.setDrawRange(0, n);
    }
    masqueDu = true;
  }
  return {
    group, carreaux: vitres.map((v) => v.nom),
    maj,
    get masqueDu() { return masqueDu; },
    // carte d'ensoleillement des vitrages, lue dans la carte d'ombres actuelle (à refaire quand elle change)
    calculerMasque(renderer) {
      if (!uOmbre.value) return;
      const avant = renderer.getRenderTarget();
      renderer.setRenderTarget(masque);
      renderer.render(sceneM, camM);
      renderer.setRenderTarget(avant);
      masqueDu = false;
    },
    redemanderMasque() { masqueDu = true; },
    // visible : à l'intérieur, soleil levé, carte d'ombres prête
    regler({ visible, t, expo, cam }) {
      uOmbre.value = soleil.shadow.map?.depthTexture || null;
      group.visible = !!(visible && actifs && uOmbre.value);
      if (group.visible && cam) majDedans(cam);
      matP.uniforms.uT.value = t;
      commun.uExpo.value = expo;
    },
    // un rayon est-il dans le champ ? (la poussière ne s'anime que s'il y a quelque chose à voir)
    enVue(camera) {
      if (!group.visible) return false;
      frustum.setFromProjectionMatrix(mvp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      return boites.some((b) => frustum.intersectsBox(b));
    },
    tailleEcran(hPx, fov) { matP.uniforms.uTaille.value = 0.0035 * hPx / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2)); },
  };
}
