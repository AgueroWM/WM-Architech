// Maison patio : chargement du GLB cuit dans Blender et préparation pour la mise en scène.
// - lumière du ciel précalculée (lightmaps ; couleurs de sommets pour la végétation) ; le soleil est une
//   lumière temps réel (ombres calculées), ses rebonds sont précalculés pour plusieurs positions et mélangés
//   selon l'heure (lumière « réglable », relight.json). Sans ces images : l'ancienne lumière cuite, soleil compris ;
// - matériaux « révélables » : une vague partie de l'olivier fait passer la maquette blanche au rendu final
//   (uSweep = rayon de la vague), avec une ligne lumineuse au front ;
// - chaque matériau développe (AgX) et encode lui-même sa couleur : la vue et le reflet de l'eau utilisent
//   exactement les mêmes programmes (aucun changement de programme entre les deux rendus) ;
// - chaque objet garde sa pose d'origine pour l'animation de construction.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// Images décodées hors du fil principal (createImageBitmap) : sans cela, chaque grande image (lumière cuite,
// rebonds, ciel 8K) est décodée pendant son envoi au GPU, et l'ouverture se fige un instant à chaque fois.
// Chrome et Edge seulement (Safari et Firefox gardent le chargeur classique, comme GLTFLoader).
const UA = typeof navigator === 'object' ? navigator.userAgent : '';
const BITMAPS = typeof createImageBitmap === 'function' && /Chrome\/|Chromium|Edg\//.test(UA) && !/iP(hone|ad|od)/.test(UA);
// Image d'environnement préfiltrée (reflets). PMREMGenerator compile ses shaders de filtrage au premier
// rendu, de façon bloquante : sous Direct3D (Chrome et Edge sous Windows), près d'une seconde figée pendant
// l'ouverture. On prépare ses cibles et ses matériaux, on les compile en tâche de fond (compileAsync), puis
// on filtre : les programmes sont prêts. Champs internes de three r186 : en cas de doute, chemin habituel.
async function environnement(renderer, tex) {
  const pm = new THREE.PMREMGenerator(renderer);
  try {
    pm._setSize(tex.image.width / 4);
    const cible = pm._allocateTargets();
    pm.compileEquirectangularShader();
    const mats = [pm._equirectMaterial, pm._ggxMaterial, pm._blurMaterial].filter((m) => m?.isMaterial);
    if (mats.length < 2) throw new Error('PMREMGenerator : champs internes absents');
    const sc = new THREE.Scene();
    // même géométrie que les plans du filtrage (attributs position, uv, faceIndex) : sinon une autre variante
    // du programme serait compilée, et la vraie le serait encore au premier rendu
    const geo = pm._lodMeshes?.[0]?.geometry;
    if (!geo) throw new Error('PMREMGenerator : plans absents');
    for (const m of mats) sc.add(new THREE.Mesh(geo, m));
    await renderer.compileAsync(sc, new THREE.OrthographicCamera());
    return pm.fromEquirectangular(tex, cible).texture;
  } catch (e) {
    console.warn('environnement : préparation asynchrone indisponible', e);
    return pm.fromEquirectangular(tex).texture;
  } finally { pm.dispose(); }
}
export async function chargerTexture(url, { flipY = true } = {}) {
  if (!BITMAPS) { const t = await new THREE.TextureLoader().loadAsync(url); t.flipY = flipY; return t; }
  const rep = await fetch(url);
  if (!rep.ok) throw new Error(url + ' : ' + rep.status);
  const options = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  if (flipY) options.imageOrientation = 'flipY';
  const t = new THREE.Texture(await createImageBitmap(await rep.blob(), options));
  t.flipY = false;            // sans effet sur un ImageBitmap : l'orientation est appliquée au décodage
  t.needsUpdate = true;
  return t;
}

export const BASE = '/assets/v3/';
export const reveal = {
  sweep: { value: 100 },                                  // rayon de la vague (m) : > 20 tout en matière, < 0 tout blanc
  clay: { value: new THREE.Color('#ebe6dd').convertSRGBToLinear() },
  line: { value: 0 },                                     // intensité de la ligne au front de la vague
  centre: { value: new THREE.Vector2(3.01, 2.27) },       // l'olivier du patio
};
const specRef = { value: 3.0 };
const clayAmb = { value: 4.2 };
// lumière réglable : facteur du ciel, rebonds du soleil (3 images × 3 clés par atlas), soleil sur la maquette blanche
export const relight = {
  actif: false,
  cielF: { value: new THREE.Color(1, 1, 1) },
  rebond: { value: new THREE.Color(0, 0, 0) },        // π · KB · lumière du soleil · teinte moyenne des rebonds
  poids: [{ value: new THREE.Vector3() }, { value: new THREE.Vector3() }, { value: new THREE.Vector3() }],
  soleilBlanc: { value: 0.45 },                          // part du soleil direct sur la maquette blanche
  vegIrr: { value: 1 },
  meta: null,
};
// mobilier : disparition (0 présent → 1 effacé), propre aux copies de matériaux du mobilier
export const meubles = { dissout: { value: 0 } };
// maison vide (visite, mobilier effacé) : lumière du ciel et rebonds cuits sans meubles ni lampes, chargés à la
// demande. La lumière du ciel passe en fondu (f) ; les rebonds du soleil basculent quand le mobilier a disparu
// (une seule texture de plus par matériau : le total reste sous les 16 unités de texture des téléphones).
export const vide = { f: { value: 0 }, pret: false, rebonds: false };
// vue maquette, toit ôté : le ciel entre par le haut. Les surfaces sombres (l'intérieur, cuit sous le toit) sont
// relevées, celles déjà claires (dehors, patio) ne bougent pas ; le soleil entre aussi (le toit ne porte plus d'ombre).
// p : gain, puis luminance à partir de laquelle le relevé s'efface, et celle où il a disparu
export const ouvert = { value: 0, p: { value: new THREE.Vector3(2.0, 0.35, 1.8) } };
if (/[?&]debug/.test(location.search)) window.__ouvert = ouvert;
let videEtat = null;
// calque peint sur les sols (visite : zones praticables en fauteuil) ; box = x0, z0, largeur, profondeur (m)
export const calque = { tex: { value: null }, f: { value: 0 }, box: { value: new THREE.Vector4(0, 0, 1, 1) } };
const SANS_DISSOUT = { value: 0 };
const NOIR = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); NOIR.needsUpdate = true;
const VIDE = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); VIDE.needsUpdate = true;
calque.tex.value = VIDE;
// étapes du plan : la couche qui apparaît est teintée (ouvertures, aménagement), puis revient au blanc
const SANS_TEINTE = { value: 0 };
const TEINTE_NEUTRE = { value: new THREE.Color(0, 0, 0) };
// finitions de la visite (peinture des murs, pose du sol), joints du zinc, miroir : uniformes propres à
// chaque matériau cuit, partagés par ses copies ; par défaut sans effet (même programme GPU pour tous)
const nouvelleFin = () => ({ peinture: { value: new THREE.Vector4(0, 0, 0, 0) }, pose: { value: new THREE.Vector4(0, 1, 1, 0) },
  jointC: { value: new THREE.Color(0, 0, 0) }, occ: { value: 1 }, joints: { value: 0 } });
const FIN_NEUTRE = nouvelleFin();
// références lourdes (textures, matériaux) rangées dans userData sans être énumérables : three.js copie
// userData par JSON à chaque clone(), et une texture y est encodée en PNG (getDataURL). Avec les rebonds
// et l'atlas de la maison vide, les copies de matériaux bloquaient la page plus de 30 s au chargement.
const cacher = (ud, cle, valeur) => Object.defineProperty(ud, cle, { value: valeur, writable: true, configurable: true, enumerable: false });
// luminance moyenne (linéaire) de l'enduit intérieur : la peinture garde son grain, à sa propre clarté
const REF_ENDUIT = 0.388;
// sols intérieurs : textures empruntées à d'autres matériaux de la maison, mises à l'échelle du travertin (1,5 m)
export const SOLS = {
  travertin: null,
  chene: { src: 'Chene', echelle: 1.5 / 1.8, rot: Math.PI / 2, couleur: [1.18, 1.1, 1.0], rugo: 0.9, pose: [1, 1.6, 0.19, 0.8], joint: [0.035, 0.02, 0.012] },
  beton: { src: 'Enduit', echelle: 0.22, rot: 0, couleur: [1.45, 2.0, 3.05], rugo: 0.45, relief: 0.3, pose: [0, 1, 1, 0], joint: [0, 0, 0] },
  tomette: { src: 'Terre_Cuite', echelle: 1.5 / 1.0, rot: 0, couleur: [1.02, 1.0, 1.0], rugo: 0.95, garderRugo: true, pose: [2, 0.2, 0.2, 0.75], joint: [0.3, 0.26, 0.21] },
};
export const teintes = {
  baie: { value: 0, couleur: { value: new THREE.Color('#5d8b9c').convertSRGBToLinear() } },
  mobilier: { value: 0, couleur: { value: new THREE.Color('#c27d4f').convertSRGBToLinear() } },
};
// AgX (copie de three.js), appliqué par chaque matériau de la maison
const AGX_RT = /* glsl */`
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
`;
export const expoRT = { value: 1.0 };

// sortie : exposition + AgX + encodage sRGB (le moteur, lui, ne développe ni n'encode rien : voir scene.js)
export function patchRT(shader) {
  shader.uniforms.uExpoRT = expoRT;
  shader.fragmentShader = 'uniform float uExpoRT;\n' + AGX_RT + shader.fragmentShader.replace('#include <colorspace_fragment>', `
    gl_FragColor.rgb = agxRT(gl_FragColor.rgb * uExpoRT);
    gl_FragColor = sRGBTransferOETF(gl_FragColor);`);
}

// options : teinte (étapes du plan), rb ([3 textures] de rebonds de l'atlas), meuble (copie du mobilier),
// v (atlas qui a sa version « maison vide » : { lm, rb } uniformes partagés, échangeables)
function patchShader(shader, lightmapped, teinte = null, { rb = null, meuble = false, v = null, fin = null } = {}) {
  const F = fin || FIN_NEUTRE;
  Object.assign(shader.uniforms, { uPeinture: F.peinture, uPose: F.pose, uJointC: F.jointC, uFinOcc: F.occ, uJoints: F.joints });
  shader.uniforms.uSweep = reveal.sweep;
  shader.uniforms.uClay = reveal.clay;
  shader.uniforms.uLine = reveal.line;
  shader.uniforms.uCentre = reveal.centre;
  shader.uniforms.uTeinte = teinte || SANS_TEINTE;
  shader.uniforms.uTeinteC = teinte ? teinte.couleur : TEINTE_NEUTRE;
  shader.vertexShader = 'varying vec3 vRevPos;\n' + shader.vertexShader.replace('#include <project_vertex>',
    '#include <project_vertex>\n  vRevPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  let fs = 'uniform vec4 uPeinture;\nuniform vec4 uPose;\nuniform vec3 uJointC;\nuniform float uFinOcc;\nuniform float uJoints;\nuniform float uSweep;\nuniform vec3 uClay;\nuniform float uLine;\nuniform vec2 uCentre;\nuniform float uTeinte;\nuniform vec3 uTeinteC;\nvarying vec3 vRevPos;\n' + shader.fragmentShader;
  // mobilier effacé à la demande (visite) : coupe horizontale du haut vers le bas, liseré chaud
  // (programme séparé : le « discard » ne pénalise que le mobilier)
  if (meuble) {
    shader.uniforms.uDissout = meubles.dissout;
    fs = '#define MEUBLE\nuniform float uDissout;\nfloat dsBord = 0.0;\n' + fs;
  }
  fs = fs.replace('#include <map_fragment>', `#include <map_fragment>
    // peinture : la teinte choisie remplace celle de l'enduit, son grain (écart à la clarté moyenne) reste
    if (uPeinture.a > 0.0) {
      float pL = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      diffuseColor.rgb = mix(diffuseColor.rgb, uPeinture.rgb * (pL / ${REF_ENDUIT.toFixed(3)}), uPeinture.a);
    }
    // pose du sol : lames décalées d'une demi-longueur (x = 1) ou carreaux (x = 2) ; joints filtrés (ils
    // s'effacent au loin au lieu de scintiller), légère variation de teinte d'une pièce à l'autre
    if (uPose.x > 0.0) {
      float psR = floor(vRevPos.z / uPose.z);
      float psU = vRevPos.x / uPose.y + (uPose.x < 1.5 ? 0.5 * mod(psR, 2.0) + 0.37 * mod(psR, 3.0) : 0.0);
      float psDx = abs(fract(psU + 0.5) - 0.5) * uPose.y;
      float psDz = abs(fract(vRevPos.z / uPose.z + 0.5) - 0.5) * uPose.z;
      vec2 psW = max(fwidth(vRevPos.xz), vec2(1e-4));
      float psJ = max(1.0 - smoothstep(0.0012 - psW.x, 0.0012 + psW.x, psDx), 1.0 - smoothstep(0.0012 - psW.y, 0.0012 + psW.y, psDz));
      psJ *= 1.0 - smoothstep(0.006, 0.03, max(psW.x, psW.y));
      float psV = fract(sin(dot(vec2(floor(psU), psR), vec2(12.9898, 78.233))) * 43758.5453);
      diffuseColor.rgb *= 0.9 + 0.2 * psV;
      diffuseColor.rgb = mix(diffuseColor.rgb, uJointC, psJ * uPose.w);
    }
    // joints debout du zinc (tous les 52 cm) : dessinés et filtrés ; en relief, plus fins qu'un pixel vus de
    // loin, ils scintillaient. Un côté éclairé, un côté dans l'ombre ; au loin, la teinte moyenne
    if (uJoints > 0.5) {
      vec3 jtN = cross(dFdx(vRevPos), dFdy(vRevPos));
      if (abs(jtN.y) > 0.8 * length(jtN)) {
        float jtX = (vRevPos.x + 9.1) / 0.52;
        float jtF = (jtX - floor(jtX + 0.5)) * 0.52;
        float jtW = max(fwidth(vRevPos.x), 1e-4);
        float jtC = clamp((jtF + 0.012) / jtW + 0.5, 0.0, 1.0) - clamp(jtF / jtW + 0.5, 0.0, 1.0);
        float jtO = clamp(jtF / jtW + 0.5, 0.0, 1.0) - clamp((jtF - 0.012) / jtW + 0.5, 0.0, 1.0);
        diffuseColor.rgb *= 1.0 + (1.0 - smoothstep(0.05, 0.22, jtW)) * (0.9 * jtC - 0.55 * jtO);
      }
    }
    float revealD = uSweep - length(vRevPos.xz - uCentre);
    // front de la vague large et doux : un front net faisait, sur le zinc sombre du toit, une ellipse noire
    // qui s'étendait (on aurait dit un défaut d'affichage)
    float revealK = smoothstep(-2.4, 2.4, revealD);
    diffuseColor.rgb = mix(uClay, diffuseColor.rgb, revealK);
    diffuseColor.rgb = mix(diffuseColor.rgb, uTeinteC, uTeinte * (1.0 - revealK));
    #ifdef MEUBLE
      // un plan de coupe horizontal descend (retrait) ou remonte (retour), souligné d'un trait chaud fin :
      // l'ancienne dissolution par cubes de 4,5 cm devenait, vue de loin, un semis de points brillants
      if (uDissout > 0.0) {
        float dsV = clamp(1.0 - vRevPos.y / 2.3, 0.0, 1.0);
        float dsT = uDissout * 1.08 - 0.04;
        if (dsV < dsT) discard;
        dsBord = 1.0 - smoothstep(0.0, 0.01 + 1.5 * max(fwidth(dsV), 1e-4), dsV - dsT);
      }
    #endif`);
  // maquette blanche : pas de métal (un métal sans couleur propre paraîtrait noir), surfaces mates
  fs = fs.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
    metalnessFactor *= revealK;`);
  fs = fs.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
    roughnessFactor = mix(0.82, roughnessFactor, revealK);`);
  // anticrénelage des reflets : là où la normale (carte de relief comprise) varie plus vite qu'un pixel, la
  // surface devient un peu plus mate au lieu de scintiller (bois, toiture à joints debout, pierre au loin)
  fs = fs.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    #ifdef STANDARD
      { vec3 saU = dFdx(normal), saV = dFdy(normal);
        float saK = min(0.5 * (dot(saU, saU) + dot(saV, saV)), 0.18);
        roughnessFactor = sqrt(min(roughnessFactor * roughnessFactor + saK, 1.0)); }
    #endif`);
  fs = fs.replace('#include <opaque_fragment>', `#include <opaque_fragment>
    gl_FragColor.rgb += vec3(1.0, 0.86, 0.68) * uLine * exp(-revealD * revealD * 0.6) * 0.12;
    #ifdef MEUBLE
      gl_FragColor.rgb += vec3(1.0, 0.78, 0.5) * dsBord * 0.55;
    #endif`);
  if (relight.actif) {
    // soleil direct atténué sur la maquette blanche (lecture des volumes sans éblouir)
    shader.uniforms.uSoleilBlanc = relight.soleilBlanc;
    fs = 'uniform float uSoleilBlanc;\n' + fs.replace('#include <aomap_fragment>', `#include <aomap_fragment>
      reflectedLight.directDiffuse *= mix(uSoleilBlanc, 1.0, revealK);
      reflectedLight.directSpecular *= mix(uSoleilBlanc, 1.0, revealK);`);
  }
  if (lightmapped) {
    shader.uniforms.uCalque = calque.tex; shader.uniforms.uCalqueF = calque.f; shader.uniforms.uCalqueBox = calque.box;
    fs = 'uniform sampler2D uCalque;\nuniform float uCalqueF;\nuniform vec4 uCalqueBox;\n' + fs.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      if (uCalqueF > 0.0) {
        vec3 cqN = cross(dFdx(vRevPos), dFdy(vRevPos));
        float cqH = abs(cqN.y) / max(length(cqN), 1e-8);
        vec4 cq = texture2D(uCalque, (vRevPos.xz - uCalqueBox.xy) / uCalqueBox.zw);
        float cqA = cq.a * uCalqueF * smoothstep(0.86, 0.96, cqH) * (1.0 - smoothstep(0.12, 0.2, vRevPos.y));
        float cqL = max(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.05);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, cq.rgb * (cqL * 1.5 + 0.03), cqA);
      }`);
    shader.uniforms.specRef = specRef;
    shader.uniforms.uClayAmb = clayAmb;
    let rl = '';
    if (relight.actif) {
      // lumière du ciel (cuite, réglée selon l'heure) + rebonds du soleil (clés précalculées, pondérées)
      const rbU = v ? v.rb : [0, 1, 2].map((k) => ({ value: rb?.[k] || NOIR }));
      Object.assign(shader.uniforms, {
        uCielF: relight.cielF, uRebond: relight.rebond,
        uRbW0: relight.poids[0], uRbW1: relight.poids[1], uRbW2: relight.poids[2],
        uRb0: rbU[0], uRb1: rbU[1], uRb2: rbU[2],
      });
      fs = 'uniform vec3 uCielF;\nuniform vec3 uRebond;\nuniform vec3 uRbW0;\nuniform vec3 uRbW1;\nuniform vec3 uRbW2;\nuniform sampler2D uRb0;\nuniform sampler2D uRb1;\nuniform sampler2D uRb2;\n' + fs;
      // maison vide : fondu de la lumière du ciel (le mobilier, lui, disparaît : pas besoin de sa version vide)
      if (v && !meuble) {
        shader.uniforms.uLmV = v.lm; shader.uniforms.uVide = vide.f;
        fs = '#define VIDE\nuniform sampler2D uLmV;\nuniform float uVide;\n' + fs;
      }
      rl = `
      #ifdef USE_LIGHTMAP
        #ifdef VIDE
          if (uVide > 0.0) irradiance += (texture2D(uLmV, vLightMapUv).rgb - lightMapTexel.rgb) * (lightMapIntensity * uVide);
        #endif
        irradiance *= uCielF;
        float rbL = dot(texture2D(uRb0, vLightMapUv).rgb, uRbW0) + dot(texture2D(uRb1, vLightMapUv).rgb, uRbW1) + dot(texture2D(uRb2, vLightMapUv).rgb, uRbW2);
        irradiance += rbL * uRebond;
      #endif`;
    }
    shader.uniforms.uOuvert = ouvert; shader.uniforms.uOuvertP = ouvert.p;
    fs = 'uniform float specRef;\nuniform float uClayAmb;\nuniform float uOuvert;\nuniform vec3 uOuvertP;\n' + fs.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>${rl}
      #ifdef USE_LIGHTMAP
        if (uOuvert > 0.0) {
          float ouL = dot(irradiance, vec3(0.2126, 0.7152, 0.0722));
          irradiance *= 1.0 + uOuvert * uOuvertP.x * (1.0 - smoothstep(uOuvertP.y, uOuvertP.z, ouL));
        }
      #endif
      #if defined( USE_LIGHTMAP ) && defined( USE_ENVMAP )
        iblIrradiance = vec3( 0.0 );
        radiance *= mix(1.0, clamp( dot( irradiance, vec3( 0.3333 ) ) / specRef, 0.05, 1.0 ), uFinOcc) * mix(0.25, 1.0, revealK);
      #endif
      #ifdef USE_LIGHTMAP
        // maquette blanche : lumière douce et égale (la lumière cuite, toit compris, assombrirait l'intérieur vu d'en haut)
        irradiance = mix(vec3(uClayAmb), irradiance, mix(0.32, 1.0, revealK));
      #endif`);
  }
  shader.fragmentShader = fs;
  patchRT(shader);
}

export async function chargerMaison(renderer, { onProgress, base = BASE, aniso = 8, leger = false, reglable = true } = {}) {
  const meta = await fetch(base + 'maison.json').then((r) => r.json());
  // lumière réglable (soleil temps réel) si les images du ciel seul et des rebonds existent
  const rl = reglable && meta.relight ? meta.relight : null;
  relight.actif = !!rl; relight.meta = rl;
  const texLoader = new THREE.TextureLoader();
  // décompression de la géométrie dans des fils séparés : d'un bloc sur le fil principal, 30 ms de plan figé
  if (!MeshoptDecoder.__fils) { MeshoptDecoder.useWorkers(Math.max(1, Math.min(2, (navigator.hardwareConcurrency || 2) - 1))); MeshoptDecoder.__fils = true; }
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const lmNames = Object.keys(meta.lightmaps);
  const rbNames = rl ? Object.keys(rl.rebonds).filter((n) => rl.rebonds[n] > 0) : [];
  const nImages = rl ? Math.ceil(rl.cles.length / 3) : 0;
  const progress = { glb: 0, rest: 0 };
  const report = () => onProgress?.(progress.glb * 0.8 + progress.rest * 0.2);
  let done = 0;
  const total = lmNames.length + 1 + rbNames.length * nImages;
  const count = (p) => p.then((v) => { done++; progress.rest = done / total; report(); return v; });
  const sfx = leger ? '_m' : '';
  // la lumière réglable a son propre GLB (végétation : couleurs de sommets du ciel seul)
  const glb = (rl?.glb || 'maison-patio') + (leger ? '-m' : '') + '.glb';
  const [gltf, envTex, ...lmTex] = await Promise.all([
    loader.loadAsync(base + glb, (e) => { if (e.total) { progress.glb = e.loaded / e.total; report(); } }),
    count(texLoader.loadAsync(base + 'env_patio.jpg')),
    ...lmNames.map((n) => count(chargerTexture(base + n + (rl ? '_ciel' : '') + sfx + '.webp', { flipY: false }))),
    ...rbNames.flatMap((n) => Array.from({ length: nImages }, (_, k) => count(chargerTexture(base + 'rb_' + n + '_' + k + sfx + '.webp', { flipY: false })))),
  ]);
  const lightmaps = {}, rebonds = {};
  lmNames.forEach((n, i) => {
    const t = lmTex[i];
    t.flipY = false; t.channel = 1; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(4, aniso);
    lightmaps[n] = t;
  });
  rbNames.forEach((n, i) => {
    rebonds[n] = lmTex.slice(lmNames.length + i * nImages, lmNames.length + (i + 1) * nImages);
    for (const t of rebonds[n]) { t.flipY = false; t.channel = 1; t.colorSpace = THREE.SRGBColorSpace; }
  });
  // maison vide : uniformes partagés par atlas (au départ, les images de la maison meublée : rien ne change
  // tant que les images vides ne sont pas chargées)
  const videAtlas = {};
  vide.pret = false; vide.rebonds = false; vide.f.value = 0;
  if (rl?.vide?.length) {
    for (const n of rl.vide) {
      if (!lightmaps[n] || !rebonds[n]) continue;
      videAtlas[n] = { lm: { value: lightmaps[n] }, rb: rebonds[n].map((t) => ({ value: t })), rbMeuble: rebonds[n], rbVide: null };
    }
  }
  videEtat = Object.keys(videAtlas).length ? { renderer, base, sfx, aniso, atlas: videAtlas, promesse: null } : null;
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.colorSpace = THREE.SRGBColorSpace;
  const envMap = await environnement(renderer, envTex);
  envTex.dispose();

  const K = meta.K;
  const reglages = { lightmap: Math.PI * K, vegetation: K * 0.5, env: 1.0 };
  specRef.value = reglages.lightmap * (rl ? 0.22 : 0.35);
  relight.vegIrr.value = Math.PI * reglages.vegetation;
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
          const Mat = rl ? THREE.MeshLambertMaterial : THREE.MeshBasicMaterial;
          // feuilles découpées sans « alpha to coverage » : il bordait chaque feuille d'un liseré clair (olivier
          // givré en couleur, piqué de points blancs en maquette blanche) ; sans lui, feuillage net et plus profond
          const b = new Mat({
            name: m.name, map: m.map, vertexColors: true, side: THREE.DoubleSide,
            alphaTest: card ? 0.5 : 0,
          });
          // couleur : texture (feuillage, écorce) ou teinte unie du matériau (tiges, épis, brins)
          const base = m.map ? new THREE.Color(m.name === 'Feuilles_Olivier' ? '#acb392' : '#ffffff') : m.color.clone();
          // lumière réglable : la couleur de sommet devient l'éclairement du ciel, le soleil s'ajoute en temps réel
          b.userData.baseColor = base.multiplyScalar((rl ? 1 : reglages.vegetation) * (/Feuilles_Olivier_Scan/.test(m.name) ? 1.18 : 1));
          b.color.copy(b.userData.baseColor);
          b.onBeforeCompile = (s) => { if (rl) patchVegetal(s, card); patchShader(s, false); };
          b.customProgramCacheKey = () => 'maison-veg' + (card ? '-c' : '') + (rl ? '-r' : '');
          vegMaterials.push(b); clones.set(key, b);
        }
        return clones.get(key);
      }
      if (lm && lightmaps[lm]) {
        const solInt = /^Sol_/.test(o.name);
        const key = lm + ':' + m.uuid + (solInt ? ':int' : '');
        if (!clones.has(key)) {
          const c = m.clone();
          const fin = nouvelleFin();
          if (m.name === 'Zinc') fin.joints.value = 1;
          // miroir : reflet du ciel atténué, sans l'assombrissement des reflets par la lumière cuite (un métal
          // poli n'a pas de lumière diffuse : la glace paraissait un disque noir)
          // (reflet un peu adouci : l'image d'environnement, 1024 × 512, se voyait en gros pixels dans une glace parfaite)
          // la lumière cuite d'un métal est noire (Blender cuit la part diffuse) : la glace reçoit une faible lueur
          // de pièce intérieure, sous le reflet de l'environnement (sinon : un disque noir)
          if (m.name === 'Miroir') { fin.occ.value = 0.2; c.roughness = 0.12; c.emissive.setRGB(0.03, 0.025, 0.019); }
          c.userData.fin = fin; c.userData.solInt = solInt;
          c.lightMap = lightmaps[lm];
          c.lightMapIntensity = reglages.lightmap;
          c.envMap = envMap;
          c.envMapIntensity = m.name === 'Miroir' ? 0.62 : reglages.env;
          const rb = rebonds[lm] || null, v = videAtlas[lm] || null;
          c.onBeforeCompile = (s) => patchShader(s, true, null, { rb, v, fin });
          c.customProgramCacheKey = () => 'maison-lm' + (v ? '-v' : '');
          cacher(c.userData, 'rb', rb); cacher(c.userData, 'vide', v);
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
  // spots encastrés dans le plafond : ils suivent la toiture (soulevée ou ôtée en vue maquette, ils
  // flottaient seuls au-dessus des pièces comme de petits points noirs)
  const spots = byName('Spots_Encastres'), toit = byName('Toiture');
  if (spots && toit) { toit.attach(spots); root.updateMatrixWorld(true); }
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
      const lm = lmMaterials.includes(m), key = m.customProgramCacheKey(), rb = m.userData.rb || null, v = m.userData.vide || null;
      const fin = m.userData.fin || null;
      c.onBeforeCompile = (s) => patchShader(s, lm, t, { rb, v, fin });
      c.customProgramCacheKey = () => key;
      copies.set(cle, c);
    }
    cacher(p.o.userData, 'mat0', m);
    p.o.material = copies.get(cle);
  }
  console.info('maquette nettoyée', { faces_cachees_retirees: retires, voilages: voilages.length });

  const sols = parts.filter((p) => p.kind === 'sol').map((p) => p.o);
  const porte = byName('Porte_Entree_Pivotante');
  // copies des matériaux du mobilier (dissolution) et de la toiture (vue maquette : toit invisible mais
  // toujours porteur d'ombre) : même rendu, réglages propres
  const copiesMeuble = new Map(), copiesToit = new Map();
  const copier = (cache, m, opts, suffixe) => {
    if (!m || Array.isArray(m) || m === verre || !m.onBeforeCompile) return m;
    if (!cache.has(m.uuid)) {
      const c = m.clone();
      const lm = lmMaterials.includes(m), key = m.customProgramCacheKey(), rb = m.userData.rb || null, v = m.userData.vide || null, fin = m.userData.fin || null;
      c.onBeforeCompile = vegMaterials.includes(m) ? m.onBeforeCompile : (s) => patchShader(s, lm, null, { rb, v, fin, ...opts });
      c.customProgramCacheKey = () => key + (vegMaterials.includes(m) ? '' : suffixe);
      c.userData = { ...m.userData }; cacher(c.userData, 'source', m);
      cache.set(m.uuid, c);
    }
    return cache.get(m.uuid);
  };
  const copieMeuble = (m) => copier(copiesMeuble, m, { meuble: true }, '-meuble');
  const copieToit = (m) => copier(copiesToit, m, {}, '');
  // finitions : la peinture passe par l'uniforme de l'enduit (partagé par toutes ses copies) ; le sol change
  // de textures sur chaque matériau des sols intérieurs (copies d'étape comprises, retrouvées par leur drapeau)
  const enduit = lmMaterials.find((x) => x.name === 'Enduit_Interieur');
  const solInt = lmMaterials.find((x) => x.userData.solInt);
  const sources = Object.fromEntries(lmMaterials.map((x) => [x.name, x]));
  const texSol = new Map(), sol0 = new WeakMap();
  function peindre(lin) {
    if (!enduit) return;
    if (lin) enduit.userData.fin.peinture.value.set(lin.r, lin.g, lin.b, 1); else enduit.userData.fin.peinture.value.set(0, 0, 0, 0);
  }
  function poserSol(id, materiaux) {
    if (!solInt) return;
    const d = SOLS[id] || null, src = d && sources[d.src];
    const tex = (t, k) => {
      if (!t) return null;
      const cle = id + ':' + k;
      if (!texSol.has(cle)) {
        const c = t.clone();
        c.repeat.set(d.echelle, d.echelle); c.rotation = d.rot; c.wrapS = c.wrapT = THREE.RepeatWrapping;
        texSol.set(cle, c);
      }
      return texSol.get(cle);
    };
    for (const mt of materiaux) {
      if (!sol0.has(mt)) sol0.set(mt, { map: mt.map, normalMap: mt.normalMap, roughnessMap: mt.roughnessMap, color: mt.color.clone(), roughness: mt.roughness, normalScale: mt.normalScale.clone() });
      const o = sol0.get(mt);
      mt.normalScale.copy(o.normalScale);
      if (!src) { Object.assign(mt, { map: o.map, normalMap: o.normalMap, roughnessMap: o.roughnessMap, roughness: o.roughness }); mt.color.copy(o.color); continue; }
      mt.normalScale.multiplyScalar(d.relief ?? 1);
      mt.map = tex(src.map, 'map') || o.map;
      mt.normalMap = tex(src.normalMap, 'nrm') || o.normalMap;
      mt.roughnessMap = d.garderRugo ? o.roughnessMap : tex(src.roughnessMap, 'rgh') || o.roughnessMap;
      mt.roughness = (src.roughnessMap && !d.garderRugo ? 1 : src.roughness) * d.rugo;
      mt.color.copy(src.color).multiply(new THREE.Color(...d.couleur));
    }
    const f = solInt.userData.fin;
    if (d) { f.pose.value.set(...d.pose); f.jointC.value.setRGB(...d.joint); } else f.pose.value.set(0, 1, 1, 0);
  }
  return { root, envMap, parts, meta, lmMaterials, vegMaterials, fadeMaterials, reglages, sols, porte, toiture: byName('Toiture'), verre,
    copieMeuble, copieToit, relight: rl, peindre, poserSol };
}

// images de la maison vide (une seule fois ; envoyées au processeur graphique dès réception, pour que le
// premier fondu ne saccade pas). Renvoie false si la lumière réglable ou ces images manquent.
export function chargerVide() {
  if (!videEtat) return Promise.resolve(false);
  if (!videEtat.promesse) {
    const { renderer, base, sfx, aniso, atlas } = videEtat;
    const prep = (t, rb) => {
      t.flipY = false; t.channel = 1; t.colorSpace = THREE.SRGBColorSpace;
      if (!rb) t.anisotropy = Math.min(4, aniso);
      renderer.initTexture(t);
      return t;
    };
    videEtat.promesse = Promise.all(Object.entries(atlas).map(async ([n, a]) => {
      const [lm, ...rbs] = await Promise.all([
        chargerTexture(base + n + '_ciel_vide' + sfx + '.webp', { flipY: false }),
        ...a.rb.map((_, k) => chargerTexture(base + 'rbv_' + n + '_' + k + sfx + '.webp', { flipY: false })),
      ]);
      return () => { a.lm.value = prep(lm, false); a.rbVide = rbs.map((t) => prep(t, true)); };
    })).then((poser) => { poser.forEach((f) => f()); vide.pret = true; return true; })
      .catch((e) => { console.warn('maison vide indisponible', e); videEtat.promesse = null; return false; });
  }
  return videEtat.promesse;
}
// rebonds du soleil de la maison vide (true) ou meublée (false)
export function rebondsVide(on) {
  on = !!on && vide.pret;
  if (!videEtat || vide.rebonds === on) return;
  vide.rebonds = on;
  for (const a of Object.values(videEtat.atlas)) a.rb.forEach((u, k) => { u.value = on ? a.rbVide[k] : a.rbMeuble[k]; });
}

// Végétation sous lumière réglable : la couleur de sommet (cuite, ciel seul) est un éclairement, pas une
// couleur ; le soleil temps réel éclaire les feuilles des deux côtés (translucidité) et projette leurs ombres.
function patchVegetal(shader, carte) {
  shader.uniforms.uVegIrr = relight.vegIrr;
  shader.uniforms.uCielFV = relight.cielF;
  shader.uniforms.uClayAmb = clayAmb;
  let fs = 'uniform float uVegIrr;\nuniform vec3 uCielFV;\nuniform float uClayAmb;\n' + shader.fragmentShader;
  fs = fs.replace('#include <color_fragment>', '');
  // maquette blanche : feuilles épaissies (les trous entre les cartes laissaient voir le sol, en gris)
  if (carte) fs = fs.replace('#include <alphatest_fragment>', `diffuseColor.a = min(1.0, diffuseColor.a * mix(1.9, 1.0, revealK));
    #include <alphatest_fragment>`);
  fs = fs.replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment.replace(
    'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
    carte ? 'float dotNL = 0.3 + 0.45 * abs( dot( geometryNormal, directLight.direction ) );'
      : 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) * 0.8 + 0.2 );'));
  fs = fs.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
    #ifdef USE_COLOR
      irradiance += vColor.rgb * uVegIrr * uCielFV;
    #endif
    // maquette blanche : un feuillage d'un seul ton, éclairé comme les murs et à peine plus clair en haut,
    // comme un arbre de maquette en mousse. Ni soleil ni ombres propres : chaque carte avait les siennes,
    // l'arbre devenait une boule piquée de gris qui scintillait pendant l'ouverture
    irradiance = mix(vec3(uClayAmb * (0.86 + 0.2 * clamp(vRevPos.y / 5.0, 0.0, 1.0))), irradiance, revealK);
    reflectedLight.directDiffuse *= revealK;`);
  shader.fragmentShader = fs;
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
