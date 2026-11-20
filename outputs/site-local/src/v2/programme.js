// Exemple de plan masse interactif (programme fictif, clairement signalé comme exemple).
const LOTS = [
  { id: 'A', t: 'T4', m2: 112, jardin: 340, etat: 'Disponible' },
  { id: 'B', t: 'T5', m2: 141, jardin: 420, etat: 'Réservé' },
  { id: 'C', t: 'T4', m2: 118, jardin: 310, etat: 'Disponible' },
  { id: 'D', t: 'T3', m2: 86, jardin: 220, etat: 'Disponible' },
  { id: 'E', t: 'T5', m2: 141, jardin: 460, etat: 'Vendu' },
  { id: 'F', t: 'T4', m2: 112, jardin: 300, etat: 'Disponible' },
];
const COL = { Disponible: '#cdb79a', Réservé: '#b9a99a', Vendu: '#a69f94' };

export function initProgramme() {
  const host = document.getElementById('programme');
  if (!host) return;
  // maison en L (empreinte simplifiée de la maison patio), dans un repère 0..10
  const house = 'M1.5,1.5 h7 v2.6 h-4.4 v4.4 h-2.6 Z';
  let lots = '';
  LOTS.forEach((l, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 18 + col * 92 + (row ? 14 : 0), y = 26 + row * 108;
    const rot = row ? -4 : 3;
    lots += `<g class="lot" data-i="${i}" transform="translate(${x} ${y}) rotate(${rot} 40 45)" tabindex="0" role="button" aria-label="Lot ${l.id}, ${l.t}, ${l.m2} m², ${l.etat}">
      <rect class="lot-bg" width="80" height="90" rx="2" fill="${COL[l.etat]}" fill-opacity=".35" stroke="#1d1b18" stroke-opacity=".35" stroke-width=".8"/>
      <path d="${house}" transform="translate(18 20) scale(4.4)" fill="#efe9df" stroke="#1d1b18" stroke-width=".25"/>
      <circle cx="${48 + (i % 2) * 6}" cy="${52}" r="7" fill="#8f9772" fill-opacity=".55"/>
      <text x="6" y="84" font-size="9" font-family="Inter Tight Variable, sans-serif" fill="#1d1b18" letter-spacing=".08em">LOT ${l.id}</text>
    </g>`;
  });
  host.innerHTML = `<svg viewBox="0 0 320 250" role="img" aria-label="Plan masse d’exemple : six lots">
    <rect width="320" height="250" fill="#e3dccf"/>
    <path d="M0 128 C 90 122, 210 136, 320 126" stroke="#f4efe6" stroke-width="16" fill="none"/>
    <path d="M0 128 C 90 122, 210 136, 320 126" stroke="#1d1b18" stroke-opacity=".2" stroke-width=".6" stroke-dasharray="4 4" fill="none"/>
    ${lots}
    <g transform="translate(296 22)"><path d="M0 -10 L4 4 L0 1 L-4 4 Z" fill="#1d1b18"/><text y="16" font-size="8" text-anchor="middle" font-family="Inter Tight Variable, sans-serif">N</text></g>
  </svg><span class="prog-badge">Exemple</span><div class="prog-info" id="prog-info"><span>Survolez un lot</span><b></b></div>`;
  const info = host.querySelector('#prog-info');
  const show = (i) => {
    const l = LOTS[i];
    info.innerHTML = `<span><b>Lot ${l.id}</b> · ${l.t} · ${l.m2} m² · jardin ${l.jardin} m²</span><b>${l.etat}</b>`;
    host.querySelectorAll('.lot-bg').forEach((r, j) => r.setAttribute('fill-opacity', j === i ? '.9' : '.35'));
  };
  host.querySelectorAll('.lot').forEach((g) => {
    const i = +g.dataset.i;
    g.addEventListener('mouseenter', () => show(i));
    g.addEventListener('focus', () => show(i));
    g.addEventListener('click', () => show(i));
  });
  show(0);
}
