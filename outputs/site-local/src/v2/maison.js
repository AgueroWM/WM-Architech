// Maison patio : chargement du GLB cuit dans Blender et préparation pour la mise en scène.
// - lumière précalculée (lightmaps, couleurs de sommets pour la végétation), aucune lumière dynamique ;
// - matériaux « révélables » : un balayage fait passer la maquette blanche au rendu final (uSweep) ;
// - chaque objet garde sa pose d'origine pour l'animation de construction.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const BASE = '/assets/maison/';
export const reveal = {
  sweep: { value: 100 },                                  // > 30 : tout est en matière ; < -30 : tout est blanc
  clay: { value: new THREE.Color('#e9e3d9').convertSRGBToLinear() },
};
const specRef = { value: 3.0 };

function patchShader(shader, lightmapped) {
  shader.uniforms.uSweep = reveal.sweep;
  shader.uniforms.uClay = reveal.clay;
  shader.vertexShader = 'varying vec3 vRevPos;\n' + shader.vertexShader.replace('#include <project_vertex>',
    '#include <project_vertex>\n  vRevPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  let fs = 'uniform float uSweep;\nuniform vec3 uClay;\nvarying vec3 vRevPos;\n' + shader.fragmentShader;
  fs = fs.replace('#include <map_fragment>', `#include <map_fragment>
    float revealK = smoothstep(-1.5, 1.5, uSweep - dot(vRevPos.xz, vec2(0.8, -0.6)));
    diffuseColor.rgb = mix(uClay, diffuseColor.rgb, revealK);`);
  if (lightmapped) {
    shader.uniforms.specRef = specRef;
    fs = 'uniform float specRef;\n' + fs.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #if defined( USE_LIGHTMAP ) && defined( USE_ENVMAP )
        iblIrradiance = vec3( 0.0 );
        radiance *= clamp( dot( lightMapIrradiance, vec3( 0.3333 ) ) / specRef, 0.05, 1.0 ) * mix(0.25, 1.0, revealK);
      #endif`);
  }
  shader.fragmentShader = fs;
}

export async function chargerMaison(renderer, { onProgress, base = BASE } = {}) {
  const meta = await fetch(base + 'maison.json').then((r) => r.json());
  const texLoader = new THREE.TextureLoader();
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const lmNames = Object.keys(meta.lightmaps);
  const progress = { glb: 0, rest: 0 };
  const report = () => onProgress?.(progress.glb * 0.75 + progress.rest * 0.25);
  let done = 0;
  const count = (p) => p.then((v) => { done++; progress.rest = done / (lmNames.length + 2); report(); return v; });
  const [gltf, envTex, skyTex, ...lmTex] = await Promise.all([
    loader.loadAsync(base + 'maison-patio.glb', (e) => { if (e.total) { progress.glb = e.loaded / e.total; report(); } }),
    count(texLoader.loadAsync(base + 'env_patio.jpg')),
    count(texLoader.loadAsync(base + 'ciel.jpg')),
    ...lmNames.map((n) => count(texLoader.loadAsync(base + n + '.webp'))),
  ]);
  const lightmaps = {};
  lmNames.forEach((n, i) => {
    const t = lmTex[i];
    t.flipY = false; t.channel = 1; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    lightmaps[n] = t;
  });
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMap = pmrem.fromEquirectangular(envTex).texture;
  pmrem.dispose();
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  skyTex.colorSpace = THREE.SRGBColorSpace;
  skyTex.anisotropy = 4;

  const K = meta.K;
  const reglages = { lightmap: Math.PI * K, vegetation: K * 0.5, env: 1.0 };
  specRef.value = reglages.lightmap * 0.35;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const root = gltf.scene;
  const clones = new Map();
  const lmMaterials = [], vegMaterials = [], fadeMaterials = [];

  const verre = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', metalness: 0, roughness: 0.03, transparent: true, opacity: 0.1,
    envMap, envMapIntensity: 1.4, depthWrite: false, side: THREE.DoubleSide,
  });
  fadeMaterials.push(verre);

  root.traverse((o) => {
    if (!o.isMesh) return;
    // un objet Blender à plusieurs matériaux devient un groupe de maillages : les extras sont sur le groupe
    const ud = o.userData.lightmap || o.userData.vertex_bake || o.userData.terrain ? o.userData : (o.parent?.userData || {});
    o.userData = { ...ud, ...o.userData };
    const lm = ud.lightmap;
    const veg = !!ud.vertex_bake;
    const terrain = !!ud.terrain;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const out = mats.map((m) => {
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[k]) m[k].anisotropy = Math.min(8, maxAniso);
      if (m.name === 'Verre' || o.name.endsWith('_Verre')) return verre;
      if (veg) {
        const key = 'veg:' + m.uuid;
        if (!clones.has(key)) {
          const isCard = !!m.map && (m.alphaTest > 0 || m.transparent || /Feuill|Lavande|Gramin/.test(m.name));
          const b = new THREE.MeshBasicMaterial({ name: m.name, map: m.map, vertexColors: true, side: isCard ? THREE.DoubleSide : THREE.FrontSide, alphaTest: isCard ? 0.5 : 0 });
          b.userData.baseColor = new THREE.Color(/Feuill/.test(m.name) ? '#acb392' : '#ffffff').multiplyScalar(reglages.vegetation);
          b.color.copy(b.userData.baseColor);
          b.onBeforeCompile = (s) => patchShader(s, false);
          b.customProgramCacheKey = () => 'maison-veg';
          vegMaterials.push(b); clones.set(key, b);
        }
        return clones.get(key);
      }
      if (/^Rideau/.test(m.name)) {
        if (!clones.has('rideau')) {
          const r = new THREE.MeshBasicMaterial({ name: 'Rideau', map: m.map, color: '#f3ede2', transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false });
          clones.set('rideau', r); fadeMaterials.push(r);
        }
        return clones.get('rideau');
      }
      if (lm && lightmaps[lm]) {
        const key = lm + ':' + m.uuid + (terrain ? ':t' : '');
        if (!clones.has(key)) {
          const c = m.clone();
          c.lightMap = lightmaps[lm];
          c.lightMapIntensity = reglages.lightmap;
          c.envMap = envMap;
          c.envMapIntensity = reglages.env;
          c.onBeforeCompile = (s) => patchShader(s, true);
          c.customProgramCacheKey = () => 'maison-lm';
          if (terrain) {        // bord du terrain fondu dans le sol photographique (alpha des sommets)
            c.vertexColors = true; c.transparent = true; c.depthWrite = false;
            c.envMapIntensity = 0.2;
            fadeMaterials.push(c);
          }
          lmMaterials.push(c); clones.set(key, c);
        }
        return clones.get(key);
      }
      m.envMap = envMap; m.envMapIntensity = 1.0;
      m.onBeforeCompile = (s) => patchShader(s, false);
      return m;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
    if (terrain) {
      // fondu du bord (calculé ici : l'export glTF ne transmet pas l'alpha des sommets du terrain)
      o.renderOrder = -1;
      o.updateMatrixWorld(true);
      const pos = o.geometry.attributes.position, col = new Float32Array(pos.count * 4), v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        const a = 1 - Math.min(1, Math.max(0, (Math.hypot(v.x, v.z) - 15) / 19));
        col.set([1, 1, 1, a * a * (3 - 2 * a)], i * 4);
      }
      o.geometry.setAttribute('color', new THREE.BufferAttribute(col, 4));
    }
  });

  // groupes, pièces et points de vue
  root.updateMatrixWorld(true);
  const byName = (n) => root.getObjectByName(n);
  const groupe = (o) => { let p = o; while (p.parent && p.parent !== root && p.parent.name !== 'Maison_Patio') p = p.parent; return p.name; };
  const parts = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const box = new THREE.Box3().setFromObject(o);
    const g = groupe(o);
    let kind = 'mobilier';
    const nm = /_\d+$/.test(o.name) && o.parent && o.parent.name === o.name.replace(/_\d+$/, '') ? o.parent.name : o.name;
    if (o.userData.terrain) kind = 'terrain';
    else if (g === 'Structure') kind = 'mur';
    else if (g === 'Toiture') kind = 'toit';
    else if (g === 'Menuiseries' || g === 'Vitrages' || /^(Baie|Fenetre|Porte)/.test(nm) || nm.endsWith('_Verre')) kind = 'baie';
    else if (/^Sol_|^Patio_Dallage/.test(nm)) kind = 'sol';
    else if (g === 'Jardin' || g === 'Exterieur' || o.userData.vertex_bake) kind = 'jardin';
    else if (g === 'Eclairage') kind = 'mobilier';
    const pw = o.parent.getWorldPosition(new THREE.Vector3()).y;
    parts.push({ o, kind, piece: g.startsWith('Piece_') ? g.slice(6) : g, base: box.min.y - pw, top: box.max.y - pw,
      pos0: o.position.clone(), scale0: o.scale.clone(), cx: (box.min.x + box.max.x) / 2, cz: (box.min.z + box.max.z) / 2 });
  });
  const vues = {};
  root.traverse((n) => {
    if (n.name.startsWith('Vue_')) {
      const k = n.name.slice(4); const c = byName('Cible_' + k);
      vues[k] = { oeil: n.getWorldPosition(new THREE.Vector3()), cible: c ? c.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3() };
    }
  });

  return { root, envMap, skyTex, parts, vues, meta, lmMaterials, vegMaterials, fadeMaterials, reglages, toiture: byName('Toiture') };
}
