// Maison patio : chargement du GLB cuit dans Blender et préparation pour la mise en scène.
// - lumière précalculée (lightmaps ; couleurs de sommets pour la végétation), aucune lumière dynamique ;
// - matériaux « révélables » : un balayage fait passer la maquette blanche au rendu final (uSweep),
//   avec une ligne lumineuse au front du balayage ;
// - dans le reflet de l'eau (rendu hors écran), la maison est développée en AgX à part, pour rester
//   cohérente avec le ciel photographique déjà développé ;
// - chaque objet garde sa pose d'origine pour l'animation de construction.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const BASE = '/assets/v3/';
export const reveal = {
  sweep: { value: 100 },                                  // > 30 : tout est en matière ; < -30 : tout est blanc
  clay: { value: new THREE.Color('#ebe6dd').convertSRGBToLinear() },
  line: { value: 0 },                                     // intensité de la ligne de balayage
  dir: { value: new THREE.Vector2(0.8, -0.6) },
};
const specRef = { value: 3.0 };
const clayAmb = { value: 4.2 };
// étapes du plan : la couche qui apparaît est teintée (ouvertures, aménagement), puis revient au blanc
const SANS_TEINTE = { value: 0 };
const TEINTE_NEUTRE = { value: new THREE.Color(0, 0, 0) };
export const teintes = {
  baie: { value: 0, couleur: { value: new THREE.Color('#5d8b9c').convertSRGBToLinear() } },
  mobilier: { value: 0, couleur: { value: new THREE.Color('#c27d4f').convertSRGBToLinear() } },
};
// finitions de façade (enduit extérieur) : multiplicateur de couleur de la texture d'enduit
export const FINITIONS = {
  chaux: { nom: 'Enduit à la chaux', couleur: '#ffffff' },
  ocre: { nom: 'Enduit ocre', couleur: '#f0cdaa' },
  perle: { nom: 'Enduit gris perle', couleur: '#d3d8da' },
};

// AgX (copie de three.js) appliqué seulement quand le rendu n'est pas tonemappé par le moteur (reflet)
const AGX_RT = /* glsl */`
#ifndef TONE_MAPPING
vec3 agxApproxRT(vec3 x) { vec3 x2 = x * x; vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
vec3 agxRT(vec3 color) {
  const mat3 S2R = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
  const mat3 R2S = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
  const mat3 INSET = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
  const mat3 OUTSET = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
  color = S2R * color; color = INSET * color; color = max(color, 1e-10); color = log2(color);
  color = (color + 12.47393) / (4.026069 + 12.47393); color = clamp(color, 0.0, 1.0);
  color = agxApproxRT(color); color = OUTSET * color; color = pow(max(vec3(0.0), color), vec3(2.2));
  color = R2S * color; return clamp(color, 0.0, 1.0);
}
#endif
`;
export const expoRT = { value: 1.0 };

export function patchRT(shader) {
  shader.uniforms.uExpoRT = expoRT;
  shader.fragmentShader = 'uniform float uExpoRT;\n' + AGX_RT + shader.fragmentShader.replace('#include <tonemapping_fragment>', `#include <tonemapping_fragment>
    #ifndef TONE_MAPPING
      gl_FragColor.rgb = agxRT(gl_FragColor.rgb * uExpoRT);
    #endif`);
}

function patchShader(shader, lightmapped, teinte = null) {
  shader.uniforms.uSweep = reveal.sweep;
  shader.uniforms.uClay = reveal.clay;
  shader.uniforms.uLine = reveal.line;
  shader.uniforms.uDir = reveal.dir;
  shader.uniforms.uTeinte = teinte || SANS_TEINTE;
  shader.uniforms.uTeinteC = teinte ? teinte.couleur : TEINTE_NEUTRE;
  shader.vertexShader = 'varying vec3 vRevPos;\n' + shader.vertexShader.replace('#include <project_vertex>',
    '#include <project_vertex>\n  vRevPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  let fs = 'uniform float uSweep;\nuniform vec3 uClay;\nuniform float uLine;\nuniform vec2 uDir;\nuniform float uTeinte;\nuniform vec3 uTeinteC;\nvarying vec3 vRevPos;\n' + shader.fragmentShader;
  fs = fs.replace('#include <map_fragment>', `#include <map_fragment>
    float revealD = uSweep - dot(vRevPos.xz, uDir);
    float revealK = smoothstep(-0.6, 0.6, revealD);
    diffuseColor.rgb = mix(uClay, diffuseColor.rgb, revealK);
    diffuseColor.rgb = mix(diffuseColor.rgb, uTeinteC, uTeinte * (1.0 - revealK));`);
  // maquette blanche : pas de métal (un métal sans couleur propre paraîtrait noir), surfaces mates
  fs = fs.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
    metalnessFactor *= revealK;`);
  fs = fs.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
    roughnessFactor = mix(0.82, roughnessFactor, revealK);`);
  fs = fs.replace('#include <opaque_fragment>', `#include <opaque_fragment>
    gl_FragColor.rgb += vec3(1.0, 0.86, 0.68) * uLine * exp(-revealD * revealD * 110.0) * 0.32;`);
  if (lightmapped) {
    shader.uniforms.specRef = specRef;
    shader.uniforms.uClayAmb = clayAmb;
    fs = 'uniform float specRef;\nuniform float uClayAmb;\n' + fs.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #if defined( USE_LIGHTMAP ) && defined( USE_ENVMAP )
        iblIrradiance = vec3( 0.0 );
        radiance *= clamp( dot( lightMapIrradiance, vec3( 0.3333 ) ) / specRef, 0.05, 1.0 ) * mix(0.25, 1.0, revealK);
      #endif
      #ifdef USE_LIGHTMAP
        // maquette blanche : lumière douce et égale (la lumière cuite, toit compris, assombrirait l'intérieur vu d'en haut)
        irradiance = mix(vec3(uClayAmb), irradiance, mix(0.32, 1.0, revealK));
      #endif`);
  }
  shader.fragmentShader = fs;
  patchRT(shader);
}

export async function chargerMaison(renderer, { onProgress, base = BASE, aniso = 8, leger = false } = {}) {
  const meta = await fetch(base + 'maison.json').then((r) => r.json());
  const texLoader = new THREE.TextureLoader();
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const lmNames = Object.keys(meta.lightmaps);
  const progress = { glb: 0, rest: 0 };
  const report = () => onProgress?.(progress.glb * 0.8 + progress.rest * 0.2);
  let done = 0;
  const count = (p) => p.then((v) => { done++; progress.rest = done / (lmNames.length + 1); report(); return v; });
  const [gltf, envTex, ...lmTex] = await Promise.all([
    loader.loadAsync(base + (leger ? 'maison-patio-m.glb' : 'maison-patio.glb'), (e) => { if (e.total) { progress.glb = e.loaded / e.total; report(); } }),
    count(texLoader.loadAsync(base + 'env_patio.jpg')),
    ...lmNames.map((n) => count(texLoader.loadAsync(base + n + (leger ? '_m' : '') + '.webp'))),
  ]);
  const lightmaps = {};
  lmNames.forEach((n, i) => {
    const t = lmTex[i];
    t.flipY = false; t.channel = 1; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(4, aniso);
    lightmaps[n] = t;
  });
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMap = pmrem.fromEquirectangular(envTex).texture;
  pmrem.dispose(); envTex.dispose();

  const K = meta.K;
  const reglages = { lightmap: Math.PI * K, vegetation: K * 0.5, env: 1.0 };
  specRef.value = reglages.lightmap * 0.35;
  const maxAniso = Math.min(aniso, renderer.capabilities.getMaxAnisotropy());
  const root = gltf.scene;
  const clones = new Map();
  const lmMaterials = [], vegMaterials = [], fadeMaterials = [];

  const verre = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', metalness: 0, roughness: 0.03, transparent: true, opacity: 0.1,
    envMap, envMapIntensity: 1.4, depthWrite: false, side: THREE.DoubleSide,
  });
  verre.onBeforeCompile = patchRT;
  fadeMaterials.push(verre);

  const voilages = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    // un objet Blender à plusieurs matériaux devient un groupe de maillages : les extras sont sur le groupe
    const ud = o.userData.lightmap || o.userData.vertex_bake ? o.userData : (o.parent?.userData || {});
    o.userData = { ...ud, ...o.userData };
    const lm = ud.lightmap;
    const veg = !!ud.vertex_bake;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    // voilages : de simples plans translucides, sans lumière, qui ressemblaient à des défauts (retirés)
    if (mats.some((m) => /^Rideau/.test(m.name))) { voilages.push(o); return; }
    const out = mats.map((m) => {
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[k]) m[k].anisotropy = maxAniso;
      if (m.name === 'Verre' || o.name.endsWith('_Verre')) return verre;
      if (veg) {
        const key = 'veg:' + m.uuid;
        if (!clones.has(key)) {
          const card = !!m.map && (m.alphaTest > 0 || m.transparent || /Feuill|Lavande$|Graminees/.test(m.name));
          const b = new THREE.MeshBasicMaterial({
            name: m.name, map: m.map, vertexColors: true, side: THREE.DoubleSide,
            alphaTest: card ? 0.5 : 0, alphaToCoverage: card && renderer.getContext().getContextAttributes().antialias,
          });
          // couleur : texture (feuillage, écorce) ou teinte unie du matériau (tiges, épis, brins)
          const base = m.map ? new THREE.Color(m.name === 'Feuilles_Olivier' ? '#acb392' : '#ffffff') : m.color.clone();
          b.userData.baseColor = base.multiplyScalar(reglages.vegetation * (/Feuilles_Olivier_Scan/.test(m.name) ? 1.18 : 1));
          b.color.copy(b.userData.baseColor);
          b.onBeforeCompile = (s) => patchShader(s, false);
          b.customProgramCacheKey = () => 'maison-veg' + (card ? '-c' : '');
          vegMaterials.push(b); clones.set(key, b);
        }
        return clones.get(key);
      }
      if (lm && lightmaps[lm]) {
        const key = lm + ':' + m.uuid;
        if (!clones.has(key)) {
          const c = m.clone();
          c.lightMap = lightmaps[lm];
          c.lightMapIntensity = reglages.lightmap;
          c.envMap = envMap;
          c.envMapIntensity = reglages.env;
          c.onBeforeCompile = (s) => patchShader(s, true);
          c.customProgramCacheKey = () => 'maison-lm';
          lmMaterials.push(c); clones.set(key, c);
        }
        return clones.get(key);
      }
      m.envMap = envMap; m.envMapIntensity = 1.0;
      m.onBeforeCompile = (s) => patchShader(s, false);
      return m;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
  for (const o of voilages) o.removeFromParent();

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
    if (/^(Socle|Pas_Sur_Eau)/.test(nm)) kind = 'socle';
    else if (g === 'Structure') kind = 'mur';
    else if (g === 'Toiture') kind = 'toit';
    else if (g === 'Menuiseries' || g === 'Vitrages' || /^(Baie|Fenetre|Porte)/.test(nm) || nm.endsWith('_Verre')) kind = 'baie';
    else if (/^Sol_|^Patio_Dallage/.test(nm)) kind = 'sol';
    else if (g === 'Jardin' || g === 'Exterieur' || o.userData.vertex_bake) kind = 'jardin';
    else if (g === 'Eclairage') kind = 'mobilier';
    const pw = o.parent.getWorldPosition(new THREE.Vector3()).y;
    parts.push({ o, kind, nom: nm, piece: g.startsWith('Piece_') ? g.slice(6) : g, base: box.min.y - pw, top: box.max.y - pw,
      pos0: o.position.clone(), scale0: o.scale.clone(), rot0: o.rotation.clone(), cx: (box.min.x + box.max.x) / 2, cz: (box.min.z + box.max.z) / 2 });
  });
  const retires = nettoyerAbouts(parts);

  // teintes d'étape : ouvertures et aménagement reçoivent une copie de leur matériau (même programme GPU,
  // seule la teinte diffère) ; la maison fusionnée garde les matériaux d'origine (userData.mat0)
  const copies = new Map();
  for (const p of parts) {
    const t = teintes[p.kind];
    const m = p.o.material;
    if (!t || Array.isArray(m) || m === verre || vegMaterials.includes(m) || !m.onBeforeCompile) continue;
    const cle = m.uuid + ':' + p.kind;
    if (!copies.has(cle)) {
      const c = m.clone();
      const lm = lmMaterials.includes(m), key = m.customProgramCacheKey();
      c.onBeforeCompile = (s) => patchShader(s, lm, t);
      c.customProgramCacheKey = () => key;
      copies.set(cle, c);
    }
    p.o.userData.mat0 = m;
    p.o.material = copies.get(cle);
  }
  // enduit extérieur : les finitions changent sa teinte (originaux et copies)
  const enduits = new Set();
  root.traverse((o) => { if (o.isMesh) for (const mt of [].concat(o.material, o.userData.mat0 || [])) if (mt?.name === 'Enduit') enduits.add(mt); });
  for (const mt of copies.values()) if (mt.name === 'Enduit') enduits.add(mt);
  console.info('maquette nettoyée', { faces_cachees_retirees: retires, voilages: voilages.length, enduits: enduits.size });

  const sols = parts.filter((p) => p.kind === 'sol').map((p) => p.o);
  const porte = byName('Porte_Entree_Pivotante');
  return { root, envMap, parts, meta, lmMaterials, vegMaterials, fadeMaterials, reglages, sols, porte, toiture: byName('Toiture'), verre, enduits: [...enduits] };
}

export function appliquerFinition(m, nom) {
  const f = FINITIONS[nom] || FINITIONS.chaux;
  const c = new THREE.Color(f.couleur);
  for (const mt of m?.enduits || []) mt.color.copy(c);
  return f;
}

// Murs : à chaque angle et à chaque jonction, l'about d'un mur (sa face de bout, en plâtre intérieur) se
// retrouvait exactement dans le plan de la face de l'autre mur : les deux faces se disputaient l'affichage
// (bande grise lisse aux angles). Les faces de bout entièrement contenues dans un autre mur sont retirées.
function nettoyerAbouts(parts) {
  const murs = parts.filter((p) => p.kind === 'mur' && p.o.geometry.index);
  const boites = new Map();
  for (const p of murs) {
    const b = new THREE.Box3().setFromObject(p.o);
    if (boites.has(p.nom)) boites.get(p.nom).union(b); else boites.set(p.nom, b);
  }
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3();
  const mn = new THREE.Vector3(), mx = new THREE.Vector3();
  const EPS = 0.004;
  let retires = 0;
  for (const p of murs) {
    const o = p.o, g = o.geometry, pos = g.attributes.position, idx = g.index.array;
    const box = boites.get(p.nom);
    const long = (box.max.x - box.min.x) >= (box.max.z - box.min.z) ? 'x' : 'z';
    const autres = [...boites].filter(([k]) => k !== p.nom).map(([, b]) => b);
    const garde = [];
    for (let i = 0; i < idx.length; i += 3) {
      A.fromBufferAttribute(pos, idx[i]).applyMatrix4(o.matrixWorld);
      B.fromBufferAttribute(pos, idx[i + 1]).applyMatrix4(o.matrixWorld);
      C.fromBufferAttribute(pos, idx[i + 2]).applyMatrix4(o.matrixWorld);
      n.subVectors(B, A).cross(e.subVectors(C, A));
      let cache = false;
      const L = n.length();
      if (L > 1e-12) {
        n.divideScalar(L);
        const axe = Math.abs(n.x) > 0.95 ? 'x' : Math.abs(n.z) > 0.95 ? 'z' : '';
        if (axe === long) {          // face de bout (perpendiculaire à la longueur du mur)
          mn.copy(A).min(B).min(C); mx.copy(A).max(B).max(C);
          cache = autres.some((b) => mn.x >= b.min.x - EPS && mx.x <= b.max.x + EPS && mn.y >= b.min.y - EPS
            && mx.y <= b.max.y + EPS && mn.z >= b.min.z - EPS && mx.z <= b.max.z + EPS);
        }
      }
      if (cache) retires++; else garde.push(idx[i], idx[i + 1], idx[i + 2]);
    }
    if (garde.length < idx.length) g.setIndex(garde);
  }
  return retires;
}
