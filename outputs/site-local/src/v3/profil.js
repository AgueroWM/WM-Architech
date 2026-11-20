// Qualification : « Vous êtes… ». Le profil choisi adapte les phrases clés de la démonstration
// et de l'offre (format recommandé, exemples), et pré-remplit le brief. Mémorisé sur l'appareil.
export const PROFILS = {
  architecte: {
    label: 'Architecte',
    matiere: 'Comparez vos variantes en direct, devant le client ou le jury : faites glisser, puis essayez un enduit. La décision se prend sur la maquette.',
    hero: 'Concours, permis, client qui hésite : faites voir ce que vous voyez déjà. Vos plans deviennent une maison qu’on visite.',
    facade: 'Une image qui défend votre parti pris, devant un jury, une mairie ou un client.',
    plan: 'Vous gardez la main : chaque cote, chaque cadrage, chaque matériau est validé avec vous.',
    visite: 'Votre client se promène dans le projet avant de signer. Les revirements arrivent maintenant, pas sur le chantier.',
    offre: 'Pour un concours, un permis ou un client qui hésite, nous recommandons la visite : elle fait comprendre un projet en deux minutes.',
    final: 'Votre client ne retiendra pas la surface du séjour. Il retiendra ce qu’il a ressenti en y entrant, et c’est ce qui lui fera dire oui.',
    reco: 'visite',
  },
  promoteur: {
    label: 'Promoteur',
    matiere: 'Vos acquéreurs choisissent leurs finitions dans la maquette, sans plaquette à réimprimer. Faites glisser, puis essayez un enduit.',
    hero: 'Vendez sur plan : vos acquéreurs visitent leur futur logement dès le lancement commercial, depuis leur téléphone.',
    facade: 'La façade qui fait la plaquette, le panneau de chantier et l’annonce en ligne.',
    plan: 'Chaque lot, chaque surface, chaque orientation : exacts, et lisibles par un acquéreur.',
    visite: 'Une visite par typologie, ouverte depuis un simple lien. Vos acquéreurs la montrent à leurs proches, et reviennent.',
    offre: 'Pour un lancement commercial, nous recommandons l’expérience complète : un site comme celui-ci, à votre nom, pour vendre sur plan.',
    final: 'Un acquéreur ne retient pas une fiche de lot. Il retient le moment où il s’est vu vivre là. Ce moment-là se vend.',
    reco: 'experience',
  },
  constructeur: {
    label: 'Constructeur',
    matiere: 'Votre client choisit son enduit avec vous, sur sa propre maison, avant le premier devis. Faites glisser, puis essayez.',
    hero: 'Votre client voit sa maison finie avant la première pierre. Il signe plus vite, et sans mauvaise surprise.',
    facade: 'Votre client reconnaît sa future maison au premier coup d’œil, avec ses vrais matériaux.',
    plan: 'De votre plan de vente à une maquette exacte, sans ressaisie de votre côté.',
    visite: 'Il refait le tour de sa maison sur son téléphone, le soir même du rendez-vous. Et il rappelle.',
    offre: 'Pour signer plus vite, nous recommandons les images et la visite : votre client voit et parcourt sa maison avant de s’engager.',
    final: 'Votre client ne retient pas un devis. Il retient la maison qu’il a déjà visitée. C’est elle qu’il signe.',
    reco: 'images',
  },
  chef: {
    label: 'Chef de projet BTP',
    matiere: 'Les variantes se tranchent sur la maquette, pas en réunion. Faites glisser, puis comparez les enduits.',
    hero: 'Une seule image partagée par le client, l’architecte et les entreprises : les arbitrages se font avant le chantier, pas pendant.',
    facade: 'Tout le monde valide la même image, avant le premier devis.',
    plan: 'Une maquette de référence pour aligner maîtrise d’ouvrage, bureau d’études et entreprises.',
    visite: 'Les choix se font dans la visite, pas en réunion : moins d’allers-retours, moins de reprises.',
    offre: 'Pour aligner tout le monde avant le chantier, nous recommandons la visite : une référence commune, ouverte depuis un simple lien.',
    final: 'Les équipes ne retiennent pas un compte rendu. Elles retiennent ce qu’elles ont vu ensemble, et les décisions suivent.',
    reco: 'visite',
  },
};

const CLE = 'espaces-profil';
export function lireProfil() { try { return localStorage.getItem(CLE) || ''; } catch { return ''; } }
function ecrireProfil(p) { try { localStorage.setItem(CLE, p); } catch { /* navigation privée */ } }
export function dejaVenu() { try { return localStorage.getItem('espaces-vu') === '1'; } catch { return false; } }
export function marquerVenu() { try { localStorage.setItem('espaces-vu', '1'); } catch { /* rien */ } }

// applique le profil à tous les éléments [data-p="cle"] (texte par défaut conservé dans data-defaut)
export function appliquerProfil(p, { animer = true } = {}) {
  const d = PROFILS[p];
  document.documentElement.dataset.profil = d ? p : '';
  for (const el of document.querySelectorAll('[data-p]')) {
    if (!('defaut' in el.dataset)) el.dataset.defaut = el.innerHTML;
    const txt = d && d[el.dataset.p] ? d[el.dataset.p] : el.dataset.defaut;
    if (el.innerHTML === txt) continue;
    if (animer && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.classList.add('p-out');
      setTimeout(() => { el.innerHTML = txt; el.classList.remove('p-out'); }, 220);
    } else el.innerHTML = txt;
  }
  for (const b of document.querySelectorAll('[data-profil-choix]')) b.setAttribute('aria-pressed', String(b.dataset.profilChoix === p));
  for (const c of document.querySelectorAll('[data-format]')) c.classList.toggle('reco', !!d && d.reco === c.dataset.format);
  const sel = document.querySelector('#brief [name="profil"]');
  if (sel && d) sel.value = d.label;
  ecrireProfil(d ? p : '');
}

export function initProfils(onChange) {
  for (const b of document.querySelectorAll('[data-profil-choix]')) {
    b.addEventListener('click', () => {
      const p = b.dataset.profilChoix;
      const actuel = document.documentElement.dataset.profil;
      appliquerProfil(actuel === p ? '' : p);
      onChange?.(document.documentElement.dataset.profil);
    });
  }
  const p = lireProfil();
  appliquerProfil(PROFILS[p] ? p : '', { animer: false });
}
