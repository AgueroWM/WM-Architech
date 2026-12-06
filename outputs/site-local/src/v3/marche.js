// Marche libre dans la maquette : la grille calculée dans Blender (nav.png, maille de 5 cm) dit où l'on
// peut poser le pied et à quelle hauteur. On en tire : le dégagement autour de chaque point (distance au
// premier obstacle), les zones atteignables selon la largeur du marcheur (piéton, fauteuil roulant),
// les chemins (A* puis lissage en ligne droite), et la visée du sol depuis l'écran (le regard passe
// au-dessus d'une table basse, à travers une baie vitrée, mais pas à travers un mur).

const PAS_MAX = 0.2;          // marche franchissable à pied (m) : pas sur l'eau → terrasse (18 cm)
export const SEUIL_FAUTEUIL = 0.021;   // ressaut franchissable en fauteuil : 2 cm (grille au centimètre)
const SOL_MIN = -0.25, SOL_MAX = 0.06;
// demi-largeur (m) exigée au centre du marcheur : le dégagement est mesuré de centre de maille à centre de
// maille d'obstacle, soit une demi-maille de plus que la vraie distance ; un passage de largeur W laisse
// au mieux (W + pas) / 2 au milieu. Fauteuil : 0,44 → passage utile d'au moins 0,83 m (porte de 0,90 m).
export const PIETON = 0.22, FAUTEUIL = 0.44, PASSAGE_REQUIS = 0.83;
// largeur de passage réelle (m) à partir du dégagement d'un goulet
export const passage = (deg, pas = 0.05) => Math.max(0, 2 * deg - pas);

export async function chargerGrille(base, image = 'nav.png') {
  const [meta, blob] = await Promise.all([
    fetch(base + 'nav.json').then((r) => r.json()),
    fetch(base + image).then((r) => { if (!r.ok) throw new Error(image + ' ' + r.status); return r.blob(); }),
  ]);
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const { nx, nz } = meta;
  const cv = document.createElement('canvas'); cv.width = nx; cv.height = nz;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(bmp, 0, 0);
  const px = cx.getImageData(0, 0, nx, nz).data;
  bmp.close?.();
  const code = new Uint8Array(nx * nz);
  for (let i = 0; i < nx * nz; i++) code[i] = px[i * 4];
  // calcul découpé en tranches de quelques ms : préparée pendant que l'on fait défiler la page, la grille
  // ne doit jamais retenir une image
  await souffle();
  const g = new Grille(meta, code, true);
  await souffle();
  g.degagement = await edtDoux(g.libre, g.nx, g.nz, g.pas);
  return g;
}
const souffle = () => new Promise((r) => setTimeout(r, 0));

export class Grille {
  constructor(meta, code, differe = false) {    // differe : dégagement calculé à part (edtDoux)
    Object.assign(this, { x0: meta.x0, z0: meta.z0, pas: meta.pas, nx: meta.nx, nz: meta.nz, code });
    const N = this.nx * this.nz;
    this.sol = new Float32Array(N).fill(NaN);       // hauteur du sol libre
    this.haut = new Float32Array(N);                 // obstacle : hauteur de son dessus (m au-dessus du sol)
    this.verre = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const v = code[i];
      if (v >= 1 && v <= 150) this.sol[i] = (v - 101) / 100;
      else if (v >= 151 && v <= 250) this.haut[i] = (v - 150) * 0.03;
      else if (v === 251) { this.verre[i] = 1; this.haut[i] = 2.6; }
    }
    this.combler();
    this.libre = new Uint8Array(N);
    for (let i = 0; i < N; i++) { const y = this.sol[i]; this.libre[i] = y >= SOL_MIN && y <= SOL_MAX ? 1 : 0; }
    if (!differe) this.degagement = edt(this.libre, this.nx, this.nz, this.pas);
    this.atteint = new Map();
  }
  // pas japonais : l'eau entre deux dalles (≤ 60 cm, dans le sens de la marche nord-sud) se franchit
  combler() {
    const { nx, nz, sol } = this, MAXI = Math.round(0.6 / this.pas);
    for (let i = 0; i < nx; i++) {
      let j = 0;
      while (j < nz) {
        if (!Number.isNaN(sol[j * nx + i]) || j === 0) { j++; continue; }
        let k = j; while (k < nz && Number.isNaN(sol[k * nx + i]) && this.code[k * nx + i] === 0) k++;
        const a = sol[(j - 1) * nx + i], b = k < nz ? sol[k * nx + i] : NaN;
        if (k - j <= MAXI && k < nz && this.code[k * nx + i] !== 0 && Math.abs(a - b) <= PAS_MAX + 0.01 && a < -0.01 && b < -0.01) {
          for (let m = j; m < k; m++) sol[m * nx + i] = Math.min(a, b);
        }
        j = k + 1;
      }
    }
  }
  idx(x, z) {
    const i = Math.floor((x - this.x0) / this.pas), j = Math.floor((z - this.z0) / this.pas);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  centre(k, out = {}) { out.x = this.x0 + (k % this.nx + 0.5) * this.pas; out.z = this.z0 + (Math.floor(k / this.nx) + 0.5) * this.pas; return out; }
  // hauteur du sol (lissée entre mailles voisines libres)
  hauteur(x, z, defaut = 0) {
    const k = this.idx(x, z);
    if (k < 0) return defaut;
    const y = this.sol[k];
    return Number.isNaN(y) ? defaut : y;
  }
  // zones atteignables pour une demi-largeur r, depuis un point de départ (propagation, marches ≤ pasMax)
  zone(r, depart, pasMax = PAS_MAX) {
    const cle = r.toFixed(2) + '|' + pasMax;
    if (this.atteint.has(cle)) return this.atteint.get(cle);
    const { nx, nz, degagement, sol } = this, N = nx * nz;
    const ok = new Uint8Array(N);
    const k0 = this.proche(depart.x, depart.z, r, null);
    if (k0 < 0) { this.atteint.set(cle, ok); return ok; }
    const file = new Int32Array(N); let a = 0, b = 0;
    file[b++] = k0; ok[k0] = 1;
    while (a < b) {
      const k = file[a++], i = k % nx, j = (k / nx) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const q = jj * nx + ii;
        if (ok[q] || degagement[q] < r || Math.abs(sol[q] - sol[k]) > pasMax) continue;
        ok[q] = 1; file[b++] = q;
      }
    }
    this.atteint.set(cle, ok);
    return ok;
  }
  // maille praticable la plus proche (rayon de recherche 2,5 m) ; zone : masque d'atteignabilité
  proche(x, z, r, zone, rayon = 2.5) {
    const k0 = this.idx(x, z);
    const ok = (k) => k >= 0 && this.degagement[k] >= r && (!zone || zone[k]);
    if (ok(k0)) return k0;
    const { nx, nz, pas } = this;
    const i0 = Math.floor((x - this.x0) / pas), j0 = Math.floor((z - this.z0) / pas);
    const R = Math.ceil(rayon / pas);
    let best = -1, bd = Infinity;
    for (let d = 1; d <= R && best < 0; d++) {
      for (let j = j0 - d; j <= j0 + d; j++) for (let i = i0 - d; i <= i0 + d; i++) {
        if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== d || i < 0 || j < 0 || i >= nx || j >= nz) continue;
        const k = j * nx + i;
        if (!ok(k)) continue;
        const dd = (i - i0) ** 2 + (j - j0) ** 2;
        if (dd < bd) { bd = dd; best = k; }
      }
    }
    return best;
  }
  praticable(x, z, r, zone) { const k = this.idx(x, z); return k >= 0 && this.degagement[k] >= r && (!zone || !!zone[k]); }
  // ligne droite praticable entre deux points (échantillons tous les 2,5 cm)
  voit(ax, az, bx, bz, r, zone) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / (this.pas * 0.5)));
    for (let s = 0; s <= n; s++) if (!this.praticable(ax + (bx - ax) * s / n, az + (bz - az) * s / n, r, zone)) return false;
    return true;
  }
  // chemin le plus court (A*, 8 voisins), puis lissé : liste de points {x, z}
  chemin(ax, az, bx, bz, r, zone, pasMax = PAS_MAX) {
    const { nx, nz, degagement, sol } = this;
    const s = this.proche(ax, az, r, zone, 1.2), t = this.proche(bx, bz, r, zone, 3);
    if (s < 0 || t < 0) return null;
    if (s === t) return [this.centre(t)];
    const N = nx * nz;
    // tampons réutilisés d'une recherche à l'autre (téléphone : pas d'allocations de plusieurs Mo par toucher)
    if (!this._g) { this._g = new Float32Array(N); this._de = new Int32Array(N); this._ferme = new Uint8Array(N); this._tas = new Tas(N * 4); }
    const g = this._g.fill(Infinity), de = this._de.fill(-1), ferme = this._ferme.fill(0);
    const tas = this._tas; tas.n = 0;
    const ti = t % nx, tj = (t / nx) | 0;
    const h = (k) => { const dx = Math.abs(k % nx - ti), dz = Math.abs(((k / nx) | 0) - tj); return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz); };
    g[s] = 0; tas.pousser(s, h(s));
    let trouve = false, n = 0;
    while (tas.n) {
      const k = tas.extraire();
      if (k === t) { trouve = true; break; }
      if (ferme[k]) continue;
      ferme[k] = 1; n++;
      const i = k % nx, j = (k / nx) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const q = jj * nx + ii;
        if (ferme[q] || degagement[q] < r || (zone && !zone[q]) || Math.abs(sol[q] - sol[k]) > pasMax) continue;
        // on préfère rester loin des murs (chemins plus naturels, au milieu des passages)
        const cout = (di && dj ? 1.4142 : 1) * (1 + 0.6 / (1 + 8 * Math.max(0, degagement[q] - r)));
        const ng = g[k] + cout;
        if (ng < g[q]) { g[q] = ng; de[q] = k; tas.pousser(q, ng + h(q)); }
      }
    }
    if (!trouve) return null;
    const brut = [];
    for (let k = t; k >= 0; k = de[k]) brut.push(k);
    brut.reverse();
    // lissage : du point courant, aller au plus loin en ligne droite
    const P = brut.map((k) => this.centre(k));
    P[0] = { x: ax, z: az };
    const out = [P[0]];
    let a = 0;
    while (a < P.length - 1) {
      let b = P.length - 1;
      while (b > a + 1 && !this.voit(P[a].x, P[a].z, P[b].x, P[b].z, r * 0.98, zone)) b--;
      out.push(P[b]); a = b;
    }
    return out;
  }
  // goulets : pour chaque maille, le plus large passage par lequel on peut l'atteindre depuis le départ
  // (chemin dont le dégagement minimal est le plus grand ; marches ≤ pasMax) ; 0 : inaccessible
  largeurs(depart, pasMax = PAS_MAX) {
    const cle = 'L|' + pasMax;
    if (this.atteint.has(cle)) return this.atteint.get(cle);
    const { nx, nz, degagement, sol } = this, N = nx * nz;
    const val = new Float32Array(N), fait = new Uint8Array(N);
    if (!this._tas) this._tas = new Tas(N * 4);
    const tas = this._tas; tas.n = 0;          // même tas que la recherche de chemin
    const k0 = this.proche(depart.x, depart.z, PIETON, null);
    if (k0 >= 0) { val[k0] = degagement[k0]; tas.pousser(k0, -val[k0]); }
    while (tas.n) {
      const k = tas.extraire();
      if (fait[k]) continue;
      fait[k] = 1;
      const i = k % nx, j = (k / nx) | 0, vk = val[k];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const q = jj * nx + ii;
        if (fait[q] || !(degagement[q] > 0) || !(Math.abs(sol[q] - sol[k]) <= pasMax)) continue;
        const c = Math.min(vk, degagement[q]);
        if (c > val[q]) { val[q] = c; tas.pousser(q, -c); }
      }
    }
    this.atteint.set(cle, val);
    return val;
  }
  // surface balayée : mailles de sol à moins de r d'un centre atteignable (ce que le corps ou le fauteuil
  // couvre réellement, jusqu'au pied des murs) ; distance exacte, en mètres
  couverture(zone, r) {
    const N = this.nx * this.nz, hors = new Uint8Array(N);
    for (let i = 0; i < N; i++) hors[i] = zone[i] ? 0 : 1;
    const d = edt(hors, this.nx, this.nz, this.pas), out = new Uint8Array(N);
    for (let i = 0; i < N; i++) out[i] = this.libre[i] && d[i] <= r + this.pas * 0.5 ? 1 : 0;
    return out;
  }
  // surface de sol dégagé (m²) dans un rectangle [x0, z0, x1, z1] : mailles libres, hors obstacles
  surface(rect) {
    const [a, b, c, e] = rect, p = this.pas;
    let n = 0;
    for (let j = Math.max(0, Math.floor((b - this.z0) / p)); j < Math.min(this.nz, Math.ceil((e - this.z0) / p)); j++)
      for (let i = Math.max(0, Math.floor((a - this.x0) / p)); i < Math.min(this.nx, Math.ceil((c - this.x0) / p)); i++)
        if (this.libre[j * this.nx + i]) n++;
    return n * p * p;
  }
  // plus grand dégagement atteint dans un rectangle (cercle de giration) : { k, r } ou null
  plusLarge(rect, zone) {
    const [a, b, c, e] = rect, p = this.pas;
    let best = -1, br = 0;
    for (let j = Math.max(0, Math.floor((b - this.z0) / p)); j < Math.min(this.nz, Math.ceil((e - this.z0) / p)); j++)
      for (let i = Math.max(0, Math.floor((a - this.x0) / p)); i < Math.min(this.nx, Math.ceil((c - this.x0) / p)); i++) {
        const k = j * this.nx + i;
        if (zone && !zone[k]) continue;
        if (this.degagement[k] > br) { br = this.degagement[k]; best = k; }
      }
    return best < 0 ? null : { k: best, r: br };
  }
  // visée depuis l'écran : premier sol touché par le rayon (o, d), en passant au-dessus des obstacles bas
  // et à travers le verre ; renvoie { x, y, z, mur } ou null
  viser(o, d, max = 60) {
    const h = Math.hypot(d.x, d.z);
    if (h < 1e-6) {                                   // regard vertical
      if (d.y >= 0) return null;
      const y = this.hauteur(o.x, o.z, NaN);
      return Number.isNaN(y) ? null : { x: o.x, y, z: o.z, mur: false };
    }
    const pasT = this.pas * 0.5 / h;                   // 2,5 cm à l'horizontale
    let t = 0;
    // entrée dans l'emprise (caméra au-dessus de la maquette, loin)
    for (let n = 0; n < 6000 && t < max; n++, t += pasT) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y < -0.6) return null;                      // sous l'eau
      const k = this.idx(x, z);
      if (k < 0) { if (d.y >= 0 && y > 4) return null; continue; }
      const s = this.sol[k];
      if (!Number.isNaN(s)) { if (y <= s) return { x, y: s, z, mur: false }; continue; }
      if (this.verre[k]) continue;
      const hh = this.haut[k];
      if (hh > 0 && y <= hh + 0.02) return { x, y, z, mur: true };
      if (this.code[k] === 0 && y <= -0.42) return null;   // l'eau
    }
    return null;
  }
}

// distance euclidienne exacte (Felzenszwalb) à la première maille non libre, en mètres
function edt(libre, nx, nz, pas) {
  const it = edtPas(libre, nx, nz, pas);
  let r; while (!(r = it.next()).done);
  return r.value;
}
async function edtDoux(libre, nx, nz, pas) {
  const it = edtPas(libre, nx, nz, pas);
  let t = performance.now(), r;
  while (!(r = it.next()).done) if (performance.now() - t > 6) { await souffle(); t = performance.now(); }
  return r.value;
}
function* edtPas(libre, nx, nz, pas) {
  const INF = 1e12, N = nx * nz;
  const f = new Float64Array(Math.max(nx, nz)), dd = new Float64Array(Math.max(nx, nz));
  const v = new Int32Array(Math.max(nx, nz)), zz = new Float64Array(Math.max(nx, nz) + 1);
  const g = new Float64Array(N);
  for (let i = 0; i < N; i++) g[i] = libre[i] ? INF : 0;
  const passe = (n, lire, ecrire) => {
    for (let q = 0; q < n; q++) f[q] = lire(q);
    let k = 0; v[0] = 0; zz[0] = -INF; zz[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= zz[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; zz[k] = s; zz[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (zz[k + 1] < q) k++; dd[q] = (q - v[k]) ** 2 + f[v[k]]; }
    for (let q = 0; q < n; q++) ecrire(q, dd[q]);
  };
  for (let i = 0; i < nx; i++) { passe(nz, (q) => g[q * nx + i], (q, val) => { g[q * nx + i] = val; }); if ((i & 15) === 15) yield; }
  for (let j = 0; j < nz; j++) { passe(nx, (q) => g[j * nx + q], (q, val) => { g[j * nx + q] = val; }); if ((j & 15) === 15) yield; }
  const out = new Float32Array(N);
  for (let i = 0; i < N; i++) out[i] = Math.sqrt(g[i]) * pas;
  return out;
}

// tas binaire (file de priorité) sur des indices de mailles
class Tas {
  constructor(n) { this.k = new Int32Array(n); this.p = new Float32Array(n); this.n = 0; }
  pousser(k, p) {
    if (this.n >= this.k.length) return;
    let i = this.n++;
    while (i > 0) { const m = (i - 1) >> 1; if (this.p[m] <= p) break; this.k[i] = this.k[m]; this.p[i] = this.p[m]; i = m; }
    this.k[i] = k; this.p[i] = p;
  }
  extraire() {
    const r = this.k[0], dk = this.k[--this.n], dp = this.p[this.n];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1; if (c >= this.n) break;
      if (c + 1 < this.n && this.p[c + 1] < this.p[c]) c++;
      if (this.p[c] >= dp) break;
      this.k[i] = this.k[c]; this.p[i] = this.p[c]; i = c;
    }
    this.k[i] = dk; this.p[i] = dp;
    return r;
  }
}
