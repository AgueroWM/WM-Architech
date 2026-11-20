// Chargement de la maison patio (GLB cuit dans Blender) et réglage des matériaux pour le temps réel.
// La lumière est précalculée : lightmaps (2e canal UV) pour l'architecture et le mobilier,
// couleurs de sommets pour la végétation. Aucune lumière dynamique n'est nécessaire, donc pas d'ombres
// à calculer à chaque image : c'est ce qui garde la scène fluide.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const BASE = '/assets/maison/';
const specRef = { value: 3.0 };

// Surfaces à lightmap : la lumière diffuse vient uniquement de la cuisson (on retire l'éclairage diffus
// de la carte d'environnement, qui aplatirait les intérieurs), et les reflets sont atténués là où
// la lumière cuite est faible (occlusion spéculaire : pas de ciel reflété au fond d'une pièce sombre).
export function patchLightmapped(shader) {
  shader.uniforms.specRef = specRef;
  shader.fragmentShader = 'uniform float specRef;\n' + shader.fragmentShader
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #if defined( USE_LIGHTMAP ) && defined( USE_ENVMAP )
        iblIrradiance = vec3( 0.0 );
        radiance *= clamp( dot( lightMapIrradiance, vec3( 0.3333 ) ) / specRef, 0.05, 1.0 );
      #endif`);
}

export async function chargerMaison(renderer, { onProgress, base = BASE } = {}) {
  const meta = await fetch(base + 'maison.json').then((r) => r.json());
  const texLoader = new THREE.TextureLoader();
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const lmNames = Object.keys(meta.lightmaps);
  const [gltf, envTex, ...lmTex] = await Promise.all([
    loader.loadAsync(base + 'maison-patio.glb', onProgress),
    texLoader.loadAsync(base + 'env_patio.jpg'),
    ...lmNames.map((n) => texLoader.loadAsync(base + n + '.webp')),
  ]);
  const lightmaps = {};
  lmNames.forEach((n, i) => {
    const t = lmTex[i];
    t.flipY = false;               // même convention que les textures glTF
    t.channel = 1;                 // 2e jeu d'UV (TEXCOORD_1)
    t.colorSpace = THREE.SRGBColorSpace; // encodage sRGB appliqué à la cuisson
    t.anisotropy = 4;
    t.generateMipmaps = true;
    lightmaps[n] = t;
  });

  // Environnement de reflets : panorama rendu dans Blender depuis le patio.
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMap = pmrem.fromEquirectangular(envTex).texture;
  pmrem.dispose();

  const K = meta.K;
  const root = gltf.scene;
  const clones = new Map();
  // végétation : cuisson recto + verso (translucidité), d'où un facteur plus bas que K
  const reglages = { lightmap: Math.PI * K, vegetation: K * 0.5, env: 1.0 };
  specRef.value = reglages.lightmap * 0.35;
  const lmMaterials = [], vegMaterials = [], allMaterials = new Set();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const verre = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', metalness: 0, roughness: 0.03, transparent: true, opacity: 0.1,
    envMap, envMapIntensity: 1.4, depthWrite: false, side: THREE.DoubleSide, specularIntensity: 1,
  });
  verre.name = 'Verre';

  root.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = true;
    const ud = o.userData.lightmap || o.userData.vertex_bake ? o.userData : (o.parent?.userData || {});
    const lm = ud.lightmap;
    const veg = !!ud.vertex_bake;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const out = mats.map((m) => {
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[k]) m[k].anisotropy = Math.min(8, maxAniso);
      if (m.name === 'Verre' || o.name.endsWith('_Verre')) return verre;
      if (veg) {
        const key = 'veg:' + m.uuid;
        if (!clones.has(key)) {
          const isCard = !!m.map && (m.alphaTest > 0 || m.transparent || /Feuill|Lavande|Gramin/.test(m.name));
          const b = new THREE.MeshBasicMaterial({
            name: m.name, map: m.map, vertexColors: true, side: isCard ? THREE.DoubleSide : THREE.FrontSide,
            alphaTest: isCard ? 0.5 : 0, transparent: false,
          });
          b.userData.baseColor = new THREE.Color(/Feuill/.test(m.name) ? '#acb392' : '#ffffff').multiplyScalar(reglages.vegetation);
          b.color.copy(b.userData.baseColor);
          vegMaterials.push(b);
          clones.set(key, b);
        }
        return clones.get(key);
      }
      if (/^Rideau/.test(m.name)) {
        const key = 'rideau';
        if (!clones.has(key)) {
          const r = new THREE.MeshBasicMaterial({ name: 'Rideau', map: m.map, color: '#f3ede2', transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false });
          clones.set(key, r);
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
          c.userData.lightmapped = true;
          c.onBeforeCompile = patchLightmapped;
          c.customProgramCacheKey = () => 'maison-lm';
          lmMaterials.push(c);
          clones.set(key, c);
        }
        return clones.get(key);
      }
      m.envMap = envMap;
      m.envMapIntensity = 1.0;
      return m;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
    out.forEach((m) => allMaterials.add(m));
  });

  // Index des groupes et des points de vue (nœuds « Vue_* » / « Cible_* » exportés depuis Blender)
  const byName = (n) => root.getObjectByName(n);
  const pieces = {};
  root.children.forEach((c) => c.children.forEach((g) => { if (g.name.startsWith('Piece_')) pieces[g.name.slice(6)] = g; }));
  root.traverse((g) => { if (g.name.startsWith('Piece_')) pieces[g.name.slice(6)] = g; });
  root.updateMatrixWorld(true);
  const vues = {};
  root.traverse((n) => {
    if (n.name.startsWith('Vue_')) {
      const k = n.name.slice(4);
      const cible = byName('Cible_' + k);
      vues[k] = { oeil: n.getWorldPosition(new THREE.Vector3()), cible: cible ? cible.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3() };
    }
  });

  function setExposition({ lumiere = 1, reflets = 1 } = {}) {
    lmMaterials.forEach((m) => { m.lightMapIntensity = reglages.lightmap * lumiere; m.envMapIntensity = reglages.env * reflets; });
    vegMaterials.forEach((m) => m.color.copy(m.userData.baseColor).multiplyScalar(lumiere));
  }

  return {
    root, envMap, pieces, vues, meta, setExposition,
    toiture: byName('Toiture'),
    groupes: Object.fromEntries(['Structure', 'Toiture', 'Menuiseries', 'Vitrages', 'Exterieur', 'Jardin', 'Eclairage'].map((n) => [n, byName(n)])),
    materiaux: [...allMaterials],
  };
}
