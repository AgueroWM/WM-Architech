// Le soleil réel de la maison : position selon la date et l'heure (latitude 43,5° N, Provence),
// couleur et force de la lumière selon sa hauteur (épaisseur d'air traversée), lumière du ciel,
// et poids des rebonds précalculés dans Blender (arc d'équinoxe + position de référence du site).
// Repère three.js : x est, y haut, z sud. Azimut compté depuis le nord, sens horaire.
import * as THREE from 'three';

export const LATITUDE = 43.5;
const rad = THREE.MathUtils.degToRad, deg = THREE.MathUtils.radToDeg;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lisse = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// saisons proposées (jour de l'année) ; la déclinaison suit l'approximation usuelle (± 0,4°)
export const SAISONS = [
  { id: 'hiver', nom: '21 déc.', jour: 355 },
  { id: 'mi', nom: '21 mars', jour: 80 },
  { id: 'ete', nom: '21 juin', jour: 172 },
];
export const declinaison = (jour) => 23.44 * Math.sin(rad((360 / 365) * (jour - 81)));

// position du soleil : heure solaire (12 = midi vrai)
export function position(decl, heure, out = new THREE.Vector3(), lat = LATITUDE) {
  const d = rad(decl), H = rad((heure - 12) * 15), L = rad(lat);
  const sel = Math.sin(L) * Math.sin(d) + Math.cos(L) * Math.cos(d) * Math.cos(H);
  const el = Math.asin(clamp(sel, -1, 1));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(L) - Math.tan(d) * Math.cos(L)) + Math.PI;
  out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  return { dir: out, hauteur: deg(el), azimut: deg(az) };
}
// lever et coucher (heure solaire)
export function jour(decl, lat = LATITUDE) {
  const c = -Math.tan(rad(lat)) * Math.tan(rad(decl));
  const H0 = deg(Math.acos(clamp(c, -1, 1))) / 15;
  return { lever: 12 - H0, coucher: 12 + H0 };
}
export const versDirection = (hauteur, azimut, out = new THREE.Vector3()) =>
  out.set(Math.sin(rad(azimut)) * Math.cos(rad(hauteur)), Math.sin(rad(hauteur)), -Math.cos(rad(azimut)) * Math.cos(rad(hauteur)));

// masse d'air (Kasten et Young) et lumière du soleil, calée sur la lampe de Blender à 27° de hauteur
// (énergie 4, couleur 1 / 0,93 / 0,84) : la même scène que la lumière cuite, à la référence
const masseAir = (e) => 1 / (Math.sin(rad(e)) + 0.50572 * Math.pow(e + 6.07995, -1.6364));
const M_REF = masseAir(27);
const K_AIR = [0.10, 0.133, 0.18];
export function lumiere(hauteur, ref = { energie: 4, couleur: [1, 0.93, 0.84] }, out = new THREE.Color()) {
  const e = Math.max(hauteur, 0.05);
  const m = masseAir(e);
  const disque = lisse(-0.6, 4, hauteur);              // le disque passe sous l'horizon
  const c = ref.couleur.map((v, i) => v * Math.exp(-K_AIR[i] * (m - M_REF)));
  return out.setRGB(c[0], c[1], c[2]).multiplyScalar(ref.energie * disque);
}
// lumière du ciel (facteur et teinte, 1 à la référence) : plus faible et plus chaude quand le soleil est bas
export function ciel(hauteur, out = new THREE.Color()) {
  const s = Math.sin(rad(Math.max(hauteur, 0)));
  const f = clamp(Math.pow(s / Math.sin(rad(27)), 0.55), 0, 1.3) * 0.85 + 0.15 * lisse(-6, 3, hauteur);
  const bas = 1 - lisse(3, 22, hauteur), haut = lisse(35, 70, hauteur);
  out.setRGB(1 + 0.02 * bas - 0.03 * haut, 1 - 0.1 * bas, 1 - 0.2 * bas + 0.05 * haut);
  return out.multiplyScalar(Math.max(f, 0.08));
}

// Poids des rebonds : les clés (arc d'équinoxe) encadrant l'azimut du soleil, plus la clé de référence
// quand le soleil en est proche ; chaque clé est corrigée de la hauteur réelle du soleil (sin h).
// cles : relight.json (dans l'ordre des canaux : 3 par image) ; renvoie 9 poids (3 images × 3 canaux)
export function poidsRebonds(cles, dir, hauteur, azimut, out = new Float32Array(9)) {
  out.fill(0);
  if (!cles?.length || hauteur <= 0) return out;
  const arc = cles.map((c, i) => ({ ...c, i })).filter((c) => c.nom !== 'ref');
  const ref = cles.findIndex((c) => c.nom === 'ref');
  const sh = Math.sin(rad(hauteur));
  // référence : angle entre le soleil et la direction de la clé
  let wRef = 0;
  if (ref >= 0) {
    const r = cles[ref].dir;
    const ang = deg(Math.acos(clamp(dir.x * r[0] + dir.y * r[1] + dir.z * r[2], -1, 1)));
    wRef = 1 - lisse(1.5, 14, ang);
    out[ref] = wRef * clamp(sh / Math.sin(rad(cles[ref].hauteur)), 0, 2);
  }
  // arc : interpolation sur l'azimut (au-delà des extrémités : la clé extrême)
  const a = clamp(azimut, arc[0].azimut, arc[arc.length - 1].azimut);
  let k = 0;
  while (k < arc.length - 2 && a > arc[k + 1].azimut) k++;
  const A = arc[k], B = arc[k + 1];
  const t = clamp((a - A.azimut) / (B.azimut - A.azimut), 0, 1);
  for (const [c, w] of [[A, 1 - t], [B, t]]) out[c.i] += (1 - wRef) * w * clamp(sh / Math.sin(rad(c.hauteur)), 0, 2);
  return out;
}

// heure solaire affichée : « 9 h 30 »
export const libelleHeure = (h) => {
  const m = Math.round(h * 60), hh = Math.floor(m / 60), mm = m % 60;
  return `${hh} h${mm ? ' ' + String(mm).padStart(2, '0') : ''}`;
};

// position du soleil → date (déclinaison) et heure solaire ; jour : le plus proche dans l'automne-hiver
export function inverser(hauteur, azimut, lat = LATITUDE) {
  const e = rad(hauteur), A = rad(azimut), L = rad(lat);
  const sd = Math.sin(L) * Math.sin(e) + Math.cos(L) * Math.cos(e) * Math.cos(A);
  const d = Math.asin(clamp(sd, -1, 1));
  const sH = -Math.sin(A) * Math.cos(e) / Math.cos(d);
  const cH = (Math.sin(e) - Math.sin(L) * sd) / (Math.cos(L) * Math.cos(d));
  const H = Math.atan2(sH, cH);
  const decl = deg(d);
  const a = deg(Math.asin(clamp(decl / 23.44, -1, 1)));          // (360 / 365) · (jour − 81)
  const jour = Math.round(81 + (180 - a) * 365 / 360) % 365;
  return { decl, heure: 12 + deg(H) / 15, jour };
}
// « 21 mars » à partir du jour de l'année
const MOIS = ['janv.', 'févr.', 'mars', 'avril', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export function libelleJour(j) {
  const d = new Date(Date.UTC(2026, 0, 1) + (j - 1) * 86400000);
  return `${d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`;
}
