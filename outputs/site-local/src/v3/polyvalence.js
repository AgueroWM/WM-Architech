// « Tous les projets » : dessins isométriques (2,5D) d'un immeuble, d'un quartier, d'un commerce et des
// espaces communs d'une résidence, générés ici (aucune image à charger, nets à toute taille).
// Repère : x vers la droite et le bas, y vers la gauche et le bas, z vers le haut ; une unité = un mètre.
const C30 = Math.cos(Math.PI / 6), S30 = 0.5;
const P = (x, y, z = 0) => [(x - y) * C30, (x + y) * S30 - z];
const f = (n) => Math.round(n * 100) / 100;
const pts = (l) => l.map(([x, y, z]) => P(x, y, z).map(f).join(',')).join(' ');
const poly = (l, cls) => `<polygon class="${cls}" points="${pts(l)}"/>`;
const ligne = (a, b, cls = 'tr') => { const [x1, y1] = P(...a), [x2, y2] = P(...b); return `<line class="${cls}" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/>`; };

// boîte : dessus et deux faces visibles (x = x1 à droite, y = y1 à gauche)
function boite(x0, y0, z0, dx, dy, dz, cls = '') {
  const x1 = x0 + dx, y1 = y0 + dy, z1 = z0 + dz;
  return poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], 'fg ' + cls)
    + poly([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], 'fd ' + cls)
    + poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], 'fh ' + cls);
}
// sol (rectangle horizontal)
const dalle = (x0, y0, dx, dy, cls, z = 0) => poly([[x0, y0, z], [x0 + dx, y0, z], [x0 + dx, y0 + dy, z], [x0, y0 + dy, z]], cls);
// fenêtres en grille sur une face (face 'x' : plan x = c ; face 'y' : plan y = c)
function baies(face, c, a0, a1, z0, z1, n, etages, cls = 'baie') {
  let s = '';
  const la = (a1 - a0) / n, h = (z1 - z0) / etages;
  for (let e = 0; e < etages; e++) for (let i = 0; i < n; i++) {
    const u0 = a0 + i * la + la * 0.22, u1 = a0 + (i + 1) * la - la * 0.22, v0 = z0 + e * h + h * 0.28, v1 = z0 + (e + 1) * h - h * 0.12;
    const q = face === 'x' ? [[c, u0, v0], [c, u1, v0], [c, u1, v1], [c, u0, v1]] : [[u0, c, v0], [u1, c, v0], [u1, c, v1], [u0, c, v1]];
    s += poly(q, cls);
  }
  return s;
}
// arbre : tronc, ombre au sol, houppier (une sphère se projette en cercle)
function arbre(x, y, h = 6, r = 2) {
  const [cx, cy] = P(x, y, h), [sx, sy] = P(x, y, 0);
  return `<ellipse class="ombre" cx="${f(sx)}" cy="${f(sy)}" rx="${f(1.2247 * r)}" ry="${f(0.707 * r)}"/>`
    + ligne([x, y, 0], [x, y, h - r * 0.7], 'tronc')
    + `<circle class="houppier" cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}"/>`;
}
// immeuble simple : volume, bandeaux d'étages et fenêtres sur les deux faces visibles
function bloc(x0, y0, dx, dy, h, { cls = '', n = 0, etages = Math.round(h / 3) } = {}) {
  const x1 = x0 + dx, y1 = y0 + dy;
  return boite(x0, y0, 0, dx, dy, h, cls)
    + baies('x', x1 + 0.01, y0, y1, 0, h, n || Math.max(2, Math.round(dy / 3)), etages)
    + baies('y', y1 + 0.01, x0, x1, 0, h, n || Math.max(2, Math.round(dx / 3)), etages);
}

// éléments triés du fond vers l'avant (profondeur : x + y au centre), puis enveloppés pour l'animation
function composer(items) {
  return items.sort((a, b) => a.k - b.k).map((it, i) => `<g class="it" style="--i:${i}">${it.s}</g>`).join('');
}
const it = (k, s) => ({ k, s });

// ------------------------------------------------------------------ l'immeuble, étage par étage
const NIV = 6, HE = 3.1, LX = 16, LY = 11;
function immeuble() {
  const items = [];
  items.push(it(-100, dalle(-7, -5, 34, 26, 'sol') + dalle(-7, 13.5, 34, 3, 'trottoir') + dalle(18.5, -5, 3, 26, 'trottoir')));
  for (const [x, y] of [[20, 15], [24, 2], [24, 9], [-3, 15], [5, 15]]) items.push(it(x + y, arbre(x, y, 6.5, 2.1)));
  let etages = '';
  for (let e = 0; e < NIV; e++) {
    const z = e * HE;
    let g = boite(0, 0, z, LX, LY, HE, e === 0 ? 'rdc' : '');
    g += baies('x', LX + 0.01, 0, LY, z, z + HE, 4, 1) + baies('y', LY + 0.01, 0, LX, z, z + HE, 6, 1, e === 0 ? 'baie vitrine' : 'baie');
    // balcons sur la façade y (étages)
    if (e > 0) for (const bx of [1.2, 6.6, 12]) g += boite(bx, LY, z, 2.8, 1.3, 0.16, 'balcon') + ligne([bx, LY + 1.3, z + 1.05], [bx + 2.8, LY + 1.3, z + 1.05], 'garde');
    // plan du plateau, sur le dessus de l'étage (visible quand les étages au-dessus se soulèvent)
    const zt = z + HE + 0.02;
    let plan = dalle(0.3, 0.3, LX - 0.6, LY - 0.6, 'plancher', zt) + dalle(8.3, 5.9, 7.4, 4.8, 'lot', zt);
    for (const [a, b] of [[[0.3, 5, zt], [LX - 0.3, 5, zt]], [[0.3, 6, zt], [LX - 0.3, 6, zt]], [[4.2, 0.3, zt], [4.2, 5, zt]], [[8.3, 0.3, zt], [8.3, 5, zt]], [[12, 0.3, zt], [12, 5, zt]], [[5.4, 6, zt], [5.4, LY - 0.3, zt]], [[8.3, 6, zt], [8.3, LY - 0.3, zt]], [[11.6, 6, zt], [11.6, LY - 0.3, zt]], [[11.6, 8.4, zt], [LX - 0.3, 8.4, zt]]]) plan += ligne(a, b, 'cloison');
    plan += boite(9, 6.8, zt, 1.8, 0.9, 0.45, 'meuble') + boite(12.4, 9, zt, 1.6, 1.9, 0.5, 'meuble');
    g += `<g class="plan">${plan}</g>`;
    etages += `<g class="etage" data-etage="${e}">${g}</g>`;
  }
  items.push(it(LX / 2 + LY / 2, etages));
  return composer(items);
}

// ------------------------------------------------------------------ le quartier, vu du ciel
function quartier() {
  const items = [];
  let sol = dalle(-4, -4, 74, 62, 'sol') + dalle(-4, 24, 74, 7, 'rue') + dalle(34, -4, 7, 62, 'rue');
  for (let x = -2; x < 70; x += 4) sol += ligne([x, 27.5, 0.01], [x + 2, 27.5, 0.01], 'axe');
  for (let y = -2; y < 58; y += 4) sol += ligne([37.5, y, 0.01], [37.5, y + 2, 0.01], 'axe');
  sol += dalle(15, 46, 16, 9, 'gazon') + dalle(-2, 33, 15, 2, 'trottoir');
  items.push(it(-100, sol));
  const blocs = [[2, 2, 14, 10, 18], [21, 2, 9, 17, 12], [45, 3, 18, 9, 21], [45, 12, 8, 8, 9], [2, 35, 9, 16, 15], [15, 35, 15, 8, 12]];
  for (const [x, y, dx, dy, h] of blocs) items.push(it(x + dx / 2 + y + dy / 2, bloc(x, y, dx, dy, h)));
  // le programme : lots disponibles en couleur
  items.push(it(53 + 42, bloc(46, 35, 14, 7, 15, { cls: 'prog' }) + bloc(46, 45, 14, 8, 12, { cls: 'prog' })));
  for (let x = 0; x < 34; x += 6) { items.push(it(x + 22, arbre(x, 22.5, 5.5, 1.6))); items.push(it(x + 33, arbre(x + 3, 32.8, 5.5, 1.6))); }
  for (let y = 0; y < 58; y += 6) { items.push(it(y + 32, arbre(32.5, y, 5.5, 1.6))); items.push(it(y + 43, arbre(42.5, y + 3, 5.5, 1.6))); }
  for (const [x, y] of [[18, 49], [23, 52], [28, 48], [26, 53.5]]) items.push(it(x + y, arbre(x, y, 6.5, 2.2)));
  return composer(items);
}

// ------------------------------------------------------------------ le commerce, de la rue au comptoir
function commerce() {
  const items = [], LXc = 18, LYc = 12, H = 4.2;
  items.push(it(-100, dalle(-5, -5, 31, 28, 'sol') + dalle(-5, LYc, 31, 4, 'trottoir') + dalle(-5, LYc + 4, 31, 7, 'rue') + dalle(LXc, -5, 4, 21, 'trottoir')));
  // intérieur : murs du fond (faces intérieures), sol, mobilier
  let int = poly([[0, 0, 0], [0, LYc, 0], [0, LYc, H], [0, 0, H]], 'mur-int') + poly([[0, 0, 0], [LXc, 0, 0], [LXc, 0, H], [0, 0, H]], 'mur-int2')
    + dalle(0, 0, LXc, LYc, 'parquet', 0.02);
  for (let y = 1; y < 11; y += 2.5) int += boite(0.2, y, 0, 0.6, 2.2, 2.4, 'etagere') + ligne([0.8, y, 0.8], [0.8, y + 2.2, 0.8]) + ligne([0.8, y, 1.6], [0.8, y + 2.2, 1.6]);
  for (let x = 2; x < 16; x += 3.2) int += boite(x, 0.2, 0, 2.6, 0.6, 2.4, 'etagere');
  int += boite(3.5, 3, 0, 6, 1.2, 1.1, 'comptoir') + boite(11, 5.5, 0, 1.8, 1.1, 0.85, 'table') + boite(13.6, 8.2, 0, 1.8, 1.1, 0.85, 'table') + boite(7, 8.5, 0, 1.8, 1.1, 0.85, 'table');
  for (const [x, y] of [[5, 3.6], [8, 3.6], [12, 6], [14.5, 8.7]]) { const [cx, cy] = P(x, y, 3.1); int += ligne([x, y, H], [x, y, 3.25]) + `<circle class="lampe" cx="${f(cx)}" cy="${f(cy)}" r="0.32"/>`; }
  items.push(it(0, int));
  // vitrines (verre sur les deux façades), store et enseigne
  let av = '';
  for (let y = 0; y <= LYc + 0.01; y += LYc / 4) av += ligne([LXc, y, 0], [LXc, y, H], 'montant');
  for (let x = 0; x <= LXc + 0.01; x += LXc / 6) av += ligne([x, LYc, 0], [x, LYc, H], 'montant');
  av += poly([[LXc, 0, 0], [LXc, LYc, 0], [LXc, LYc, H], [LXc, 0, H]], 'verre') + poly([[0, LYc, 0], [LXc, LYc, 0], [LXc, LYc, H], [0, LYc, H]], 'verre');
  av += ligne([0, LYc, H], [LXc, LYc, H], 'tr') + ligne([LXc, 0, H], [LXc, LYc, H], 'tr') + ligne([LXc, LYc, 0], [LXc, LYc, H], 'tr');
  av += poly([[1.5, LYc, 3.9], [16.5, LYc, 3.9], [16.5, LYc + 1.7, 3.2], [1.5, LYc + 1.7, 3.2]], 'store');
  av += poly([[LXc, 2, 3.75], [LXc, 7, 3.75], [LXc, 7, 4.15], [LXc, 2, 4.15]], 'enseigne');
  // étages au-dessus, en filigrane
  av += boite(0, 0, H, LXc, LYc, 9.3, 'fil') + baies('x', LXc + 0.01, 0, LYc, H, H + 9.3, 4, 3, 'baie fil') + baies('y', LYc + 0.01, 0, LXc, H, H + 9.3, 6, 3, 'baie fil');
  items.push(it(50, av));
  for (const [x, y] of [[3, LYc + 2.8], [11, LYc + 2.8], [20, 3], [20, 10]]) items.push(it(x + y + 40, arbre(x, y, 6, 1.9)));
  return composer(items);
}

// ------------------------------------------------------------------ les espaces communs d'une résidence
function communs() {
  const items = [];
  let sol = dalle(-4, -4, 64, 58, 'sol') + dalle(-4, 44, 64, 6, 'rue') + dalle(12, 12, 32, 30, 'gazon');
  sol += dalle(26.5, 12, 3, 32, 'allee') + dalle(12, 26, 32, 2.6, 'allee') + dalle(15.4, 15.4, 9.2, 7.7, 'plage') + dalle(16, 16, 8, 6.5, 'eau', 0.02);
  items.push(it(-100, sol));
  items.push(it(7 + 23, bloc(2, 2, 10, 40, 12)));
  items.push(it(28 + 7, bloc(12, 2, 32, 10, 15)));
  // toit-terrasse partagé sur l'aile du fond : platelage et pergola
  let toit = dalle(16, 3, 22, 7.5, 'terrasse', 15.02);
  for (let x = 17; x <= 37.1; x += 4) toit += ligne([x, 4, 15], [x, 4, 17.6], 'poteau') + ligne([x, 9.5, 15], [x, 9.5, 17.6], 'poteau');
  toit += poly([[17, 4, 17.6], [37, 4, 17.6], [37, 9.5, 17.6], [17, 9.5, 17.6]], 'pergola');
  for (let x = 17; x <= 37.1; x += 1) toit += ligne([x, 4, 17.62], [x, 9.5, 17.62], 'lame');
  items.push(it(36, toit));
  // aile est : devant tout ce qui est dans la cour (un tri par le centre la placerait trop tôt)
  items.push(it(200, bloc(44, 2, 10, 40, 12)));
  for (const [x, y, h, r] of [[14.5, 31, 7, 2.3], [20, 36, 6, 2], [34, 18, 7.5, 2.5], [40, 33, 6.5, 2.1], [33, 38, 6, 1.9], [15, 40, 5, 1.6]]) items.push(it(x + y, arbre(x, y, h, r)));
  for (const [x, y] of [[23, 29], [31, 29], [36, 24.5]]) items.push(it(x + y, boite(x, y, 0, 1.8, 0.5, 0.45, 'banc')));
  for (let x = 0; x < 58; x += 7) items.push(it(300 + x, arbre(x, 46.5, 5, 1.5)));
  return composer(items);
}

const SCENES = { immeuble, quartier, commerce, communs };

export function initPolyvalence() {
  const racine = document.querySelector('#projets');
  if (!racine) return;
  const onglets = [...racine.querySelectorAll('[role="tab"]')];
  const textes = [...racine.querySelectorAll('[role="tabpanel"]')];
  const vue = racine.querySelector('.poly-dessin');
  const etagesUI = racine.querySelector('.poly-etages');
  const cache = new Map();
  let actuel = null, etage = 3;
  const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function svg(id) {
    if (!cache.has(id)) {
      const corps = SCENES[id]();
      // cadrage : boîte englobante des points dessinés
      const nums = [...corps.matchAll(/points="([^"]+)"/g)].flatMap((m) => m[1].split(' ').map((p) => p.split(',').map(Number)));
      const xs = nums.map((p) => p[0]), ys = nums.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys) - (id === 'immeuble' ? 8 : 2), y1 = Math.max(...ys);
      const m = (x1 - x0) * 0.03;
      cache.set(id, `<svg viewBox="${f(x0 - m)} ${f(y0 - m)} ${f(x1 - x0 + 2 * m)} ${f(y1 - y0 + 2 * m)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${corps}</svg>`);
    }
    return cache.get(id);
  }
  function choisirEtage(e) {
    etage = e;
    vue.querySelectorAll('.etage').forEach((g) => {
      const n = +g.dataset.etage;
      g.classList.toggle('choisi', n === e);
      g.classList.toggle('leve', n > e);
    });
    etagesUI?.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.etage === e)));
  }
  function montrer(id, focus = false) {
    if (id === actuel) return;
    actuel = id;
    onglets.forEach((o) => { const on = o.dataset.projet === id; o.setAttribute('aria-selected', String(on)); o.tabIndex = on ? 0 : -1; if (on && focus) o.focus(); });
    textes.forEach((t) => { t.hidden = t.dataset.projet !== id; });
    vue.innerHTML = svg(id);
    vue.setAttribute('aria-label', racine.querySelector(`[role="tabpanel"][data-projet="${id}"] h3`)?.textContent || '');
    vue.dataset.projet = id;
    if (etagesUI) etagesUI.hidden = id !== 'immeuble';
    if (id === 'immeuble') choisirEtage(etage);
    // construction : les éléments apparaissent du fond vers l'avant
    vue.classList.remove('joue');
    if (!reduit) { void vue.offsetWidth; vue.classList.add('joue'); }
  }
  onglets.forEach((o, i) => {
    o.addEventListener('click', () => montrer(o.dataset.projet));
    o.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); montrer(onglets[e.key === 'Home' ? 0 : onglets.length - 1].dataset.projet, true); return; }
      if (!d) return;
      e.preventDefault();
      montrer(onglets[(i + d + onglets.length) % onglets.length].dataset.projet, true);
    });
  });
  etagesUI?.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => choisirEtage(+b.dataset.etage)));
  // premier dessin quand la section approche (rien n'est calculé avant)
  // un promoteur voit d'abord le programme entier ; les autres profils, l'immeuble
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); montrer(document.documentElement.dataset.profil === 'promoteur' ? 'quartier' : 'immeuble'); } }, { rootMargin: '200px 0px' });
  io.observe(racine);
}
