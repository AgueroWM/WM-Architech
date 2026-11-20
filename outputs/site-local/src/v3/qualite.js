// Niveau de qualité selon l'appareil. Forçable par l'adresse : ?qualite=haut|moyen|bas|images
// haut  : ordinateur récent (reflets nets dans l'eau, ondes, définition élevée)
// moyen : téléphone récent, ordinateur modeste (reflets allégés)
// bas   : vieux PC, téléphone d'entrée de gamme, rendu logiciel (pas de reflet calculé, définition réduite)
// images: pas de WebGL 2 -> version en images
export const REGLAGES = {
  haut: { prMax: 1.75, prMin: 1.0, reflet: 0.5, msaa: true, ciel: 'ciel_bande.jpg', ondes: true, nuages: 60, aniso: 8 },
  moyen: { prMax: 1.5, prMin: 0.8, reflet: 0.34, msaa: true, ciel: 'ciel_bande_m.jpg', ondes: true, nuages: 40, aniso: 4 },
  bas: { prMax: 1.0, prMin: 0.6, reflet: 0, msaa: false, ciel: 'ciel_bande_m.jpg', ondes: false, nuages: 22, aniso: 2 },
};
export const ORDRE = ['haut', 'moyen', 'bas'];

export function niveau() {
  const force = new URLSearchParams(location.search).get('qualite');
  let gl = null, gpu = '', maxTex = 4096;
  try {
    const c = document.createElement('canvas');
    gl = c.getContext('webgl2');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
      maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch { gl = null; }
  if (!gl || force === 'images') return { tier: 'images', gpu, maxTex, mobile: false };
  const coarse = matchMedia('(pointer: coarse)').matches;
  const mobile = coarse && Math.min(screen.width, screen.height) < 900;
  const mem = navigator.deviceMemory || 8;
  const coeurs = navigator.hardwareConcurrency || 8;
  const logiciel = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  // processeurs graphiques intégrés anciens ou d'entrée de gamme
  const faible = /Intel.*(HD Graphics|UHD Graphics)(?!.*Xe)|GMA|Mali-(T|G[0-5]\d\b)|Adreno.*\b[3-5]\d\d\b|PowerVR|Apple A(8|9|10|11)\b|Radeon\(TM\) R[2-5]/i.test(gpu);
  let tier = mobile ? 'moyen' : 'haut';
  if (faible || mem <= 4 || coeurs <= 4) tier = tier === 'haut' ? 'moyen' : 'bas';
  if (logiciel || mem <= 2 || coeurs <= 2) tier = 'bas';
  if (maxTex < 8192 && tier === 'haut') tier = 'moyen';
  if (ORDRE.includes(force)) tier = force;
  return { tier, gpu, maxTex, mobile, logiciel };
}
