// Niveau de qualité selon l'appareil. Forçable par l'adresse : ?qualite=haut|moyen|bas|images
// haut  : ordinateur avec carte graphique (reflet net, eau animée en continu, ciel 8k)
// moyen : téléphone récent, ordinateur à processeur graphique intégré (reflet allégé)
// bas   : appareil ancien ou rendu logiciel (reflet très allégé, ou aucun en rendu logiciel)
// images: pas de WebGL 2 -> version en images
// Sur téléphone, la définition ne descend jamais sous 1 : en dessous, l'image devient floue et crénelée.
// prMax : définition maximale ; prMin : plancher de l'adaptation ; reflet : échelle de la texture de reflet.
export const REGLAGES = {
  haut: { prMax: 1.5, prMin: 1.0, reflet: 0.5, msaa: true, ciel: 'ciel_bande.jpg', anime: true, nuages: 60, aniso: 8 },
  moyen: { prMax: 1.5, prMin: 1.0, reflet: 0.36, msaa: true, ciel: 'ciel_bande_m.jpg', anime: false, nuages: 40, aniso: 4 },
  bas: { prMax: 1.25, prMin: 0.85, reflet: 0.25, msaa: true, ciel: 'ciel_bande_m.jpg', anime: false, nuages: 22, aniso: 2 },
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
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const mobile = ios || (coarse && Math.min(screen.width, screen.height) < 900);
  // Safari ne donne ni la mémoire ni le vrai nombre de cœurs : on ne s'y fie que là où ils sont fiables
  const mem = ios ? 8 : navigator.deviceMemory || 8;
  const coeurs = ios ? 8 : navigator.hardwareConcurrency || 8;
  const logiciel = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  // processeurs graphiques réellement anciens (les téléphones récents, même à 4 Go, restent en « moyen »)
  const ancien = /GMA|Intel.*HD Graphics [2-5]\d{2,3}\b|Mali-(T|G[1-5]\d\b)|Adreno.*\b[3-5]\d\d\b|PowerVR|Apple A(8|9|10)\b|Radeon\(TM\) R[2-5]/i.test(gpu);
  // processeurs graphiques intégrés d'ordinateur (définition élevée trop coûteuse)
  const integre = /Intel|Radeon\(TM\) (Vega|Graphics)|AMD Radeon\(TM\) Graphics|Adreno.*X\d/i.test(gpu) && !/Arc/i.test(gpu);
  let tier = mobile ? 'moyen' : integre ? 'moyen' : 'haut';
  if (ancien || mem <= 2 || coeurs <= 2) tier = 'bas';
  if (logiciel) tier = 'bas';
  if (maxTex < 8192 && tier === 'haut') tier = 'moyen';
  if (ORDRE.includes(force)) tier = force;
  return { tier, gpu, maxTex, mobile, logiciel };
}
