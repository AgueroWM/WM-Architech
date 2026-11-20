// Visite libre : on se déplace de point en point DANS la maquette 3D (la caméra glisse réellement
// d'une pièce à l'autre, portes et passages compris), on regarde autour de soi en faisant glisser,
// on touche le sol ou un repère pour avancer, le mini-plan suit la position et le regard.
import * as THREE from 'three';

// repère three.js (x est, z sud ; la rue est côté +z). y : niveau du sol du point
export const NOEUDS = {
  pas: { p: [-2.05, 11.2], y: -0.2, vue: [-2.06, 1.4, 6.9], nom: 'Les pas sur l’eau', liens: ['seuil'] },
  seuil: { p: [-2.06, 7.9], y: -0.02, vue: [-1.8, 1.5, 3], nom: 'Le seuil', liens: ['pas', 'galerie_s'] },
  galerie_s: { p: [-1.65, 5.3], y: 0, vue: [3, 2.2, 2.6], nom: 'La galerie', liens: ['seuil', 'galerie_n', 'patio'] },
  galerie_n: { p: [-2.2, 0.0], y: 0, vue: [-3.4, 1.3, -4.6], nom: 'La galerie', liens: ['galerie_s', 'patio', 'sejour'] },
  patio: { p: [0.4, 4.1], y: 0, vue: [3.4, 2, 1.4], nom: 'Le patio', liens: ['galerie_s', 'galerie_n'] },
  sejour: { p: [-2.6, -2.9], y: 0, vue: [-7.4, 1.1, -4.7], nom: 'Le séjour', liens: ['galerie_n', 'sejour_o', 'repas', 'entree'] },
  sejour_o: { p: [-6.5, -2.7], y: 0, vue: [0.8, 1.2, -3.2], nom: 'Le séjour', liens: ['sejour', 'entree'] },
  entree: { p: [-4.6, -0.1], y: 0, vue: [-4, 1.3, -5.2], nom: 'L’entrée', liens: ['sejour', 'sejour_o', 'chambre'] },
  chambre: { p: [-4.4, 3.6], y: 0, vue: [-7.6, 0.8, 4.2], nom: 'La chambre', liens: ['entree'] },
  repas: { p: [2.8, -2.5], y: 0, vue: [2.2, 1.6, 3], nom: 'La salle à manger', liens: ['sejour', 'cuisine'] },
  cuisine: { p: [6.7, -2.4], y: 0, vue: [3.6, 1.1, -4.5], nom: 'La cuisine', liens: ['repas'] },
};
const OEIL = 1.6;
const V = (n) => new THREE.Vector3(NOEUDS[n].p[0], NOEUDS[n].y + OEIL, NOEUDS[n].p[1]);

function chemin(a, b) {           // plus court chemin (en nombre d'étapes) dans le graphe
  const prev = { [a]: null }, file = [a];
  while (file.length) {
    const n = file.shift();
    if (n === b) break;
    for (const m of NOEUDS[n].liens) if (!(m in prev)) { prev[m] = n; file.push(m); }
  }
  const out = [];
  for (let n = b; n; n = prev[n]) out.unshift(n);
  return out[0] === a ? out : [a, b];
}

// ce que l'on apprend en arrivant à un point (pièce du plan : surface lue dans plan.json)
const FICHES = {
  pas: { d: 'Dalles de pierre posées sur l’eau' },
  seuil: { d: 'Porte pivotante en chêne huilé' },
  galerie_s: { d: 'Galerie vitrée, ouverte sur le patio' },
  galerie_n: { d: 'Galerie vitrée, vers le séjour' },
  patio: { piece: 'Patio', d: 'un olivier au centre' },
  sejour: { piece: 'Sejour', d: 'ouvert sur le patio' },
  sejour_o: { piece: 'Sejour', d: 'fenêtre en bandeau sur l’eau' },
  entree: { piece: 'Entree', d: 'entre séjour et chambre' },
  chambre: { piece: 'Chambre', d: 'au calme, côté ouest' },
  repas: { piece: 'Salle_A_Manger', d: 'face au patio' },
  cuisine: { piece: 'Cuisine', d: 'îlot central, colonnes toute hauteur' },
};

export function initVisiteLibre({ scene, mobile, onOuvre, onFerme }) {
  const root = document.getElementById('libre');
  const surf = document.getElementById('libre-surface');
  const spots = document.getElementById('libre-spots');
  const titre = document.getElementById('libre-titre');
  const info = document.getElementById('libre-info');
  const carte = document.getElementById('libre-carte');
  const aide = document.getElementById('libre-aide');
  const toast = document.getElementById('libre-toast');
  let surfaces = {};
  scene.planReady.then((d) => { for (const p of d.pieces) surfaces[p.id] = p.m2; majFiche(); });
  function majFiche() {
    const f = FICHES[cur] || {};
    const m2 = f.piece && surfaces[f.piece] ? `${String(surfaces[f.piece]).replace('.', ',')} m² · ` : '';
    info.textContent = m2 + (f.d || '');
  }
  let actif = false, cur = 'galerie_n', yaw = 0, pitch = -0.04, fov = mobile ? 72 : 60;
  let anim = null, stopTick = null, stopProj = null, interaction = false;
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), dirTmp = new THREE.Vector3();
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();

  // ---------------------------------------------------------------- repères au sol (voisins du point actuel)
  const spotEls = {};
  for (const [k, n] of Object.entries(NOEUDS)) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'spot'; b.innerHTML = `<i></i><span>${n.nom}</span>`;
    b.setAttribute('aria-label', 'Aller vers ' + n.nom.replace('’', '\''));
    b.addEventListener('click', (e) => { e.stopPropagation(); aller(k); });
    spots.appendChild(b); spotEls[k] = b;
  }
  const pp = {};
  function placer() {
    if (!actif) return;
    const voisins = anim ? [] : NOEUDS[cur].liens;
    for (const [k, el] of Object.entries(spotEls)) {
      const on = voisins.includes(k);
      if (!on) { el.classList.remove('on'); continue; }
      const n = NOEUDS[k];
      const w = new THREE.Vector3(n.p[0], n.y + 0.02, n.p[1]);
      const d = w.distanceTo(pos);
      // repère au sol, ramené à 4 m au plus pour rester dans le champ
      if (d > 4.2) w.sub(pos).setY(0).setLength(4.0).add(pos).setY(n.y + 0.02);
      const s = scene.project(w, pp);
      const vis = s && s.x > 30 && s.x < innerWidth - 30 && s.y > 80 && s.y < innerHeight - 40;
      el.classList.toggle('on', !!vis);
      if (vis) el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -50%) scale(${Math.max(0.62, Math.min(1.1, 2.6 / Math.max(1, d))).toFixed(2)})`;
    }
  }

  // ---------------------------------------------------------------- mini-plan
  let svgDot = null, svgCone = null;
  scene.planReady.then((d) => {
    const [x0, z0, x1, z1] = [-10.6, -8.6, 10.6, 13.6];
    const sx = (x) => ((x - x0) / (x1 - x0) * 212).toFixed(1), sz = (z) => ((z - z0) / (z1 - z0) * 222).toFixed(1);
    let s = `<svg viewBox="0 0 212 222" role="img" aria-label="Plan de la maison et position">`;
    s += `<rect x="${sx(-10.4)}" y="${sz(-8.4)}" width="${(20.8 / (x1 - x0) * 212).toFixed(1)}" height="${(16.8 / (z1 - z0) * 222).toFixed(1)}" fill="#e3dccf"/>`;
    for (const p of d.pieces) {
      const [a, b, c, e] = p.rect;
      s += `<rect class="mm-piece" data-piece="${p.id}" x="${sx(a)}" y="${sz(b)}" width="${(sx(c) - sx(a)).toFixed(1)}" height="${(sz(e) - sz(b)).toFixed(1)}"><title>${p.nom}</title></rect>`;
    }
    s += '<path d="';
    for (let i = 0; i < d.murs.length; i += 4) s += `M${sx(d.murs[i])} ${sz(d.murs[i + 1])}L${sx(d.murs[i + 2])} ${sz(d.murs[i + 3])}`;
    s += '" stroke="#26231f" stroke-width="1.1" fill="none"/>';
    for (const [k, n] of Object.entries(NOEUDS)) s += `<circle class="mm-noeud" data-n="${k}" cx="${sx(n.p[0])}" cy="${sz(n.p[1])}" r="3.4"/>`;
    s += '<path class="mm-cone" d=""/><circle class="mm-moi" r="4.2"/></svg>';
    carte.innerHTML = s;
    svgDot = carte.querySelector('.mm-moi'); svgCone = carte.querySelector('.mm-cone');
    carte.querySelectorAll('.mm-noeud').forEach((c) => c.addEventListener('click', () => aller(c.dataset.n)));
    carte.querySelectorAll('.mm-piece').forEach((r) => r.addEventListener('click', () => {
      const id = r.dataset.piece;
      const cible = { Sejour: 'sejour', Salle_A_Manger: 'repas', Cuisine: 'cuisine', Chambre: 'chambre', Entree: 'entree', Patio: 'patio', Salle_De_Bain: 'entree', Bureau: 'patio' }[id];
      if (cible) aller(cible);
    }));
    carte.dataset.sx = JSON.stringify([x0, z0, x1, z1]);
  });
  function majCarte() {
    if (!svgDot) return;
    const [x0, z0, x1, z1] = JSON.parse(carte.dataset.sx);
    const X = (pos.x - x0) / (x1 - x0) * 212, Z = (pos.z - z0) / (z1 - z0) * 222;
    svgDot.setAttribute('cx', X.toFixed(1)); svgDot.setAttribute('cy', Z.toFixed(1));
    const a = Math.atan2(-Math.cos(yaw), -Math.sin(yaw)), w = THREE.MathUtils.degToRad(fov * 0.75), L = 26;
    const p1 = [X + Math.cos(a - w / 2) * L, Z + Math.sin(a - w / 2) * L], p2 = [X + Math.cos(a + w / 2) * L, Z + Math.sin(a + w / 2) * L];
    svgCone.setAttribute('d', `M${X.toFixed(1)} ${Z.toFixed(1)}L${p1[0].toFixed(1)} ${p1[1].toFixed(1)}A${L} ${L} 0 0 1 ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}Z`);
    carte.querySelectorAll('.mm-noeud').forEach((c) => c.classList.toggle('ici', c.dataset.n === cur));
  }

  // ---------------------------------------------------------------- caméra
  function appliquer() {
    dirTmp.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    tgt.copy(pos).add(dirTmp);
    scene.setCamera(pos, tgt, fov);
    majCarte();
  }
  function aller(k) {
    if (!actif || k === cur && !anim) return;
    const route = chemin(cur, k);
    const pts = [pos.clone(), ...route.slice(1).map(V)];
    if (pts.length === 2) pts.splice(1, 0, pts[0].clone().lerp(pts[1], 0.5));
    const courbe = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const L = courbe.getLength();
    const yaw0 = yaw;
    // regard d'arrivée : la vue choisie pour ce point (ce qu'un architecte montrerait en entrant)
    const n = NOEUDS[k], arrivee = V(k);
    const vx = n.vue ? n.vue[0] - arrivee.x : 0, vy = n.vue ? n.vue[1] - arrivee.y : 0, vz = n.vue ? n.vue[2] - arrivee.z : -1;
    const yawFin = Math.atan2(-vx, -vz), pitchFin = Math.atan2(vy, Math.hypot(vx, vz));
    anim = { courbe, t0: performance.now(), dur: Math.min(3600, Math.max(900, L * 430)), yaw0, pitch0: pitch, yawFin, pitchFin, dest: k };
    cur = k;
    titre.textContent = NOEUDS[k].nom;
    majFiche();
    vu();
  }
  function tick(now) {
    if (!anim) return;
    const u = Math.min(1, (now - anim.t0) / anim.dur);
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    anim.courbe.getPointAt(e, pos);
    // le regard suit la marche, puis se pose dans la direction d'arrivée
    const tg = anim.courbe.getTangentAt(Math.min(0.999, e + 0.02));
    const yawMarche = Math.atan2(-tg.x, -tg.z);
    const ecart = (a, b) => { const d = a - b; return Math.atan2(Math.sin(d), Math.cos(d)); };
    const k = Math.sin(Math.min(1, u * 1.4) * Math.PI / 2);          // on tourne d'abord vers la marche…
    const yawM = anim.yaw0 + ecart(yawMarche, anim.yaw0) * k;
    const k2 = THREE.MathUtils.smootherstep(u, 0.5, 1);               // …puis vers la vue d'arrivée
    yaw = yawM + ecart(anim.yawFin, yawM) * k2;
    pitch = (anim.pitch0 * (1 - k) - 0.05 * k) * (1 - k2) + anim.pitchFin * k2;
    appliquer();
    if (u >= 1) anim = null;
  }
  function vu() { if (!interaction) { interaction = true; aide.classList.add('vu'); } }

  // ---------------------------------------------------------------- gestes
  let drag = null;
  surf.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false }; surf.setPointerCapture(e.pointerId); });
  surf.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 5) drag.moved = true;
    if (!drag.moved || anim) return;
    const k = (mobile ? 0.0062 : 0.0042) * (fov / 60);
    yaw += dx * k; pitch = Math.max(-0.75, Math.min(0.6, pitch + dy * k * 0.8));
    vu(); appliquer();
  });
  surf.addEventListener('pointerup', (e) => {
    if (drag && !drag.moved) {      // toucher le sol : aller au point le plus proche de l'endroit visé
      const m = scene.state.maison;
      ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
      ray.setFromCamera(ndc, scene.camera);
      const cibles = [...(m?.sols || []), ...(m?.socle || []).map((p) => p.o)];
      const hit = ray.intersectObjects(cibles, false)[0];
      if (hit) {
        let best = null, bd = 1e9;
        for (const [k, n] of Object.entries(NOEUDS)) {
          const d = Math.hypot(n.p[0] - hit.point.x, n.p[1] - hit.point.z);
          if (d < bd) { bd = d; best = k; }
        }
        if (best && bd < 5) aller(best);
      }
    }
    drag = null;
  });
  surf.addEventListener('wheel', (e) => { if (!actif) return; e.preventDefault(); fov = Math.max(38, Math.min(80, fov + Math.sign(e.deltaY) * 3)); appliquer(); }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (!actif) return;
    if (e.key === 'Escape') { fermer(); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { yaw += (e.key === 'ArrowLeft' ? 1 : -1) * 0.12; appliquer(); vu(); e.preventDefault(); }
    if (e.key === 'ArrowUp' && !anim) {   // avancer vers le voisin le plus en face
      let best = null, bs = -2;
      const f = new THREE.Vector2(-Math.sin(yaw), -Math.cos(yaw));
      for (const k of NOEUDS[cur].liens) {
        const n = NOEUDS[k]; const v = new THREE.Vector2(n.p[0] - pos.x, n.p[1] - pos.z).normalize();
        const s = v.dot(f); if (s > bs) { bs = s; best = k; }
      }
      if (best && bs > 0.2) aller(best);
      e.preventDefault();
    }
  });
  root.querySelector('[data-libre-fermer]').addEventListener('click', () => fermer());

  // ---------------------------------------------------------------- partager ce point de vue (un lien qui rouvre la maison ici)
  let toastT = 0;
  function dire(txt) {
    toast.textContent = txt; toast.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => toast.classList.remove('on'), 4200);
  }
  document.getElementById('libre-partager').addEventListener('click', async () => {
    const lien = `${location.origin}${location.pathname}#visite=${cur},${yaw.toFixed(2)},${pitch.toFixed(2)}`;
    let copie = false;
    try { await navigator.clipboard.writeText(lien); copie = true; } catch { copie = false; }
    if (!copie && navigator.share) { try { await navigator.share({ title: 'WM Architech · ' + NOEUDS[cur].nom, url: lien }); return; } catch { /* annulé */ } }
    dire(copie ? 'Lien copié. Celui qui l’ouvre arrive ici, face à cette vue.' : lien);
  });

  // ---------------------------------------------------------------- ouverture / fermeture
  // depuis : nœud de départ imposé (lien partagé) ; vue : regard imposé { yaw, pitch }
  function ouvrir(depuis = null, vue = null) {
    if (actif) return;
    actif = true;
    const c = scene.camera;
    pos.copy(c.position);
    c.getWorldDirection(dirTmp);
    yaw = Math.atan2(-dirTmp.x, -dirTmp.z); pitch = Math.asin(Math.max(-1, Math.min(1, dirTmp.y)));
    fov = depuis ? (mobile ? 72 : 60) : c.fov;
    // point de départ : le nœud demandé, sinon le plus proche de la caméra
    let best = 'galerie_n', bd = 1e9;
    if (depuis && NOEUDS[depuis]) {
      best = depuis; bd = 0;
      pos.copy(V(depuis));
      if (vue && Number.isFinite(vue.yaw)) { yaw = vue.yaw; pitch = Math.max(-0.75, Math.min(0.6, vue.pitch || 0)); }
      else { const n = NOEUDS[depuis]; const vx = n.vue[0] - pos.x, vy = n.vue[1] - pos.y, vz = n.vue[2] - pos.z; yaw = Math.atan2(-vx, -vz); pitch = Math.atan2(vy, Math.hypot(vx, vz)); }
    } else {
      for (const [k, n] of Object.entries(NOEUDS)) { const d = Math.hypot(n.p[0] - pos.x, n.p[1] - pos.z); if (d < bd) { bd = d; best = k; } }
    }
    cur = best;
    titre.textContent = NOEUDS[cur].nom;
    majFiche();
    root.hidden = false;
    requestAnimationFrame(() => { root.classList.add('on'); root.querySelector('[data-libre-fermer]').focus({ preventScroll: true }); });
    document.body.classList.add('libre-on');
    stopTick = scene.addTicker(tick);
    stopProj = scene.addProjecteur(placer);
    if (bd > 0.3) { const k = cur; cur = '__'; NOEUDS.__ = { p: [pos.x, pos.z], y: pos.y - OEIL, nom: '', liens: [k] }; aller(k); delete NOEUDS.__; }
    else appliquer();
    onOuvre?.();
  }
  function fermer() {
    if (!actif) return;
    actif = false; anim = null;
    root.classList.remove('on');
    setTimeout(() => { if (!actif) root.hidden = true; }, 400);
    document.body.classList.remove('libre-on');
    stopTick?.(); stopProj?.();
    for (const el of Object.values(spotEls)) el.classList.remove('on');
    onFerme?.();
  }
  return { ouvrir, fermer, actif: () => actif };
}
