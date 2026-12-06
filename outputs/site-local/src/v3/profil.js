// Qualification : « Vous êtes… ». Le profil choisi adapte les phrases clés de la démonstration
// et de l'offre (formule recommandée, exemple de projet), et pré-remplit le brief. Mémorisé sur l'appareil.
// Lien direct pour une campagne : ?pour=promoteur (clés ci-dessous, ou un alias de ALIAS).
// Une clé absente d'un profil garde le texte par défaut de la page.
export const PROFILS = {
  architecte: {
    label: 'Architecte',
    hero: 'Vos plans deviennent un lieu qu’on visite.',
    facade: 'Une image qui défend votre parti pris, devant un jury, une mairie ou un client.',
    plan: 'Vous gardez la main&nbsp;: chaque cote, chaque cadrage, chaque matériau est validé avec vous.',
    visite: 'Votre client se promène dans le projet avant de signer. Les revirements arrivent maintenant, pas sur le chantier.',
    offre: 'Pour un concours, un permis ou un client qui hésite, nous recommandons Signature&nbsp;: le projet complet, dedans comme dehors, et la visite qui le fait comprendre en deux minutes.',
    final: 'Votre client ne retiendra pas la surface du séjour. Il retiendra ce qu’il a ressenti en y entrant.',
    reco: 'signature', projet: 'immeuble',
  },
  interieur: {
    label: 'Architecte d’intérieur', court: 'Archi. d’intérieur',
    hero: 'Votre client entre dans son futur intérieur avant le premier devis.',
    facade: 'La matière telle qu’elle sera&nbsp;: le grain du bois, la lumière sur l’enduit, le tissu au soleil du soir.',
    plan: 'De votre plan d’aménagement à un intérieur exact, meuble par meuble.',
    visite: 'Votre client change une finition, cache un meuble, revient le soir même. Les hésitations se règlent ici, pas sur le chantier.',
    offre: 'Pour un appartement, une suite ou une boutique, nous recommandons Essentiel&nbsp;: le lieu à visiter d’un lien, et les images pour le présenter.',
    final: 'Votre client ne retient pas une planche de tendances. Il retient le moment où il s’est senti chez lui.',
    reco: 'essentiel', projet: 'commerce',
  },
  promoteur: {
    label: 'Promoteur',
    hero: 'Vos acquéreurs visitent leur logement dès le lancement commercial.',
    facade: 'La façade qui fait la plaquette, le panneau de chantier et l’annonce en ligne.',
    plan: 'Chaque lot, chaque surface, chaque orientation&nbsp;: exacts, et lisibles par un acquéreur.',
    visite: 'Une visite par typologie, ouverte d’un simple lien. Vos acquéreurs la montrent à leurs proches, et reviennent.',
    offre: 'Pour un lancement commercial, nous recommandons Immersion&nbsp;: un site comme celui-ci, à votre nom, avec vos lots, pour vendre sur plan.',
    final: 'Un acquéreur ne retient pas une fiche de lot. Il retient le moment où il s’est vu vivre là.',
    reco: 'immersion', projet: 'immeuble',
  },
  agence: {
    label: 'Agence immobilière',
    hero: 'Un bien sur plan ou à rénover se visite comme s’il était fini.',
    facade: 'L’image qui fait cliquer sur l’annonce, et que la visite confirme.',
    plan: 'Des plans que tout le monde sait lire&nbsp;: chaque pièce, chaque surface, chaque orientation.',
    visite: 'Un lien dans l’annonce, et le bien se visite à toute heure. Sur place, vous ne recevez plus que les acheteurs décidés.',
    offre: 'Pour un bien d’exception ou un programme neuf, nous recommandons Essentiel&nbsp;: le bien à visiter d’un lien, et les images de l’annonce.',
    final: 'Un acheteur ne retient pas une annonce. Il retient le bien où il s’est déjà vu vivre.',
    reco: 'essentiel', projet: 'immeuble',
  },
  hotel: {
    label: 'Hôtel, restaurant, commerce', court: 'Hôtel, commerce',
    hero: 'Vos clients découvrent le lieu avant l’ouverture.',
    facade: 'La façade, la salle, la chambre&nbsp;: l’image qui donne envie de pousser la porte.',
    plan: 'Du plan d’agencement au lieu ouvert&nbsp;: circulation, comptoir, lumière, chaque choix validé avant les travaux.',
    visite: 'Partenaires, équipes, futurs clients&nbsp;: chacun visite le lieu d’un lien, avant même la fin du chantier.',
    offre: 'Pour un établissement, nous recommandons Signature&nbsp;: le lieu complet, dedans comme dehors, de jour comme de soir.',
    final: 'Un client ne retient pas un plan d’agencement. Il retient l’envie de revenir.',
    reco: 'signature', projet: 'commerce',
  },
  culture: {
    label: 'Musée, culture, événement', court: 'Culture, événement',
    hero: 'Le parcours se visite avant d’exister.',
    facade: 'Le parvis, les salles, la lumière sur les œuvres&nbsp;: une image pour convaincre, puis pour annoncer.',
    plan: 'Le parcours, salle par salle&nbsp;: chaque circulation, chaque point de vue validé avant les travaux.',
    visite: 'Partenaires, élus, futurs visiteurs&nbsp;: chacun parcourt le lieu d’un simple lien, en français comme en anglais.',
    offre: 'Pour un lieu culturel, nous recommandons Signature. Pour un parcours complet ou un événement, parlons d’un budget sur mesure.',
    final: 'Un visiteur ne retient pas un plan de salle. Il retient ce qu’il a ressenti en entrant.',
    reco: 'signature', projet: 'musee',
  },
  amenageur: {
    label: 'Aménageur, collectivité', court: 'Aménageur',
    hero: 'Le quartier se survole, puis se parcourt.',
    facade: 'Le quartier tel qu’on le verra depuis la rue, à hauteur d’habitant.',
    plan: 'Du plan masse aux îlots&nbsp;: chaque rue, chaque bâtiment, chaque espace planté à sa place.',
    visite: 'Habitants, élus, opérateurs&nbsp;: chacun comprend le projet en le parcourant, sans savoir lire un plan.',
    offre: 'Pour une opération d’aménagement, nous recommandons Immersion&nbsp;: tout le quartier à parcourir, bâtiment par bâtiment.',
    final: 'Personne ne retient un plan masse. On retient la rue où l’on s’est promené.',
    reco: 'immersion', projet: 'quartier',
  },
  particulier: {
    label: 'Particulier, location saisonnière', court: 'Particulier',
    hero: 'Votre maison, visitée finie avant les travaux.',
    facade: 'Votre maison telle qu’elle sera, avec ses vrais matériaux, à la bonne heure.',
    plan: 'De vos plans, même dessinés à la main, à une maison exacte.',
    visite: 'Vous changez une couleur, cachez un meuble, mesurez un passage. Les décisions se prennent avant les travaux.',
    offre: 'Pour une maison, un appartement ou une location, nous recommandons Essentiel&nbsp;: le lieu à visiter d’un lien, et les images pour le montrer.',
    final: 'On ne retient pas un devis. On retient la maison où l’on s’est déjà vu vivre.',
    reco: 'essentiel',
  },
  constructeur: {
    label: 'Constructeur',
    hero: 'Votre client voit sa maison finie avant la première pierre.',
    facade: 'Votre client reconnaît sa future maison au premier coup d’œil, avec ses vrais matériaux.',
    plan: 'De votre plan de vente à une maquette exacte, sans ressaisie de votre côté.',
    visite: 'Il refait le tour de sa maison sur son téléphone, le soir même du rendez-vous. Et il rappelle.',
    offre: 'Pour signer plus vite, nous recommandons Essentiel&nbsp;: votre client visite sa maison avant de s’engager.',
    final: 'Votre client ne retient pas un devis. Il retient la maison qu’il a déjà visitée.',
    reco: 'essentiel',
  },
  btp: {
    label: 'Industrie, BTP',
    hero: 'Une même maquette pour le client, l’architecte et les entreprises.',
    facade: 'Tout le monde valide la même image, avant le premier devis.',
    plan: 'Une maquette de référence pour aligner maîtrise d’ouvrage, bureau d’études et entreprises.',
    visite: 'Les choix se font dans la visite, pas en réunion&nbsp;: moins d’allers-retours, moins de reprises.',
    offre: 'Pour un bâtiment, Signature aligne tout le monde sur une référence commune. Pour un site industriel complet, parlons d’un budget sur mesure.',
    final: 'Les équipes ne retiennent pas un compte rendu. Elles retiennent ce qu’elles ont vu ensemble.',
    reco: 'surmesure',
  },
};
// anciennes clés et raccourcis de campagne
const ALIAS = { chef: 'btp', industrie: 'btp', musee: 'culture', evenement: 'culture', hotellerie: 'hotel', commerce: 'hotel', restaurant: 'hotel', airbnb: 'particulier', collectivite: 'amenageur', agent: 'agence' };
export const cle = (p) => (PROFILS[p] ? p : ALIAS[p] && PROFILS[ALIAS[p]] ? ALIAS[p] : '');

const CLE = 'espaces-profil';
export function lireProfil() { try { return cle(localStorage.getItem(CLE) || ''); } catch { return ''; } }
function ecrireProfil(p) { try { localStorage.setItem(CLE, p); } catch { /* navigation privée */ } }
export function dejaVenu() { try { return localStorage.getItem('espaces-vu') === '1'; } catch { return false; } }
export function marquerVenu() { try { localStorage.setItem('espaces-vu', '1'); } catch { /* rien */ } }
// ?pour=… dans l'adresse (lien de campagne) : prioritaire sur le profil mémorisé
export function profilDuLien() {
  try { return cle((new URLSearchParams(location.search).get('pour') || '').toLowerCase()); } catch { return ''; }
}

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
  for (const c of document.querySelectorAll('[data-offre]')) c.classList.toggle('reco', !!d && d.reco === c.dataset.offre);
  const sel = document.querySelector('#brief [name="profil"]');
  if (sel && d) sel.value = d.label;
  ecrireProfil(d ? p : '');
  document.dispatchEvent(new CustomEvent('profil', { detail: d ? { cle: p, ...d } : null }));
}

export function initProfils(onChange) {
  for (const b of document.querySelectorAll('[data-profil-choix]')) {
    const d = PROFILS[b.dataset.profilChoix];
    if (d && !b.textContent.trim()) b.textContent = d.court || d.label;
    b.addEventListener('click', () => {
      const p = b.dataset.profilChoix;
      const actuel = document.documentElement.dataset.profil;
      appliquerProfil(actuel === p ? '' : p);
      onChange?.(document.documentElement.dataset.profil);
    });
  }
  const sel = document.querySelector('#brief [name="profil"]');
  if (sel && sel.options.length < 3) {
    for (const d of Object.values(PROFILS)) sel.add(new Option(d.label));
    sel.add(new Option('Autre'));
  }
  const p = profilDuLien() || lireProfil();
  appliquerProfil(p, { animer: false });
}
