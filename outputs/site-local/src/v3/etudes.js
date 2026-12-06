// Tous les projets : planches d'étude. Chaque planche WebP regroupe quatre états du même cadrage
// (2 × 2, ordre de lecture : plan, structure, volumes, lieu habité).
// On passe d'un état à l'autre par un volet net, comme une planche qu'on remplace : jamais de fondu entre
// deux dessins (deux états ne se superposent jamais exactement, le fondu donnait un effet de morphing)
// ni de déformation (l'ancien relief 2,5D « ondulait »). Tout est en CSS : seules des transformations
// bougent, animées par le compositeur sans le fil principal ; les images sont décodées avant d'être
// montrées. Aucun contexte WebGL : arriver dans la section ne coûte rien.
import { PROFILS } from './profil.js';

const ETUDES = {
  immeuble: {
    titre: 'Un immeuble, étage par étage',
    texte: 'Depuis la rue, on lit le retrait de chaque terrasse et la profondeur des loggias. L’acquéreur choisit son étage, puis entre dans son logement.',
    etapes: ['Le plan d’étage', 'Les plateaux', 'Les loggias', 'La façade habitée'],
    pour: 'Promoteurs, bailleurs, architectes, agences', formule: 'Signature ou Immersion',
  },
  musee: {
    titre: 'Un musée, de la nef à la vitrine',
    texte: 'Trois galeries s’ouvrent sur le même parvis. La courbe des charpentes se retrouve dans les baies vitrées&nbsp;: le parcours se lit avant les travaux.',
    etapes: ['Le tracé des galeries', 'Les arcs de charpente', 'Les trois voûtes', 'Le musée achevé'],
    pour: 'Musées, lieux culturels, collectivités, événementiel', formule: 'Signature ou sur mesure',
  },
  parc: {
    titre: 'Un parc, au fil de l’eau',
    texte: 'Le dessin des berges guide la promenade. Le ponton, les allées et les plantations donnent son rythme au parcours.',
    etapes: ['Le plan du paysage', 'Le terrassement', 'Les cheminements', 'Le parc planté'],
    pour: 'Aménageurs, paysagistes, collectivités', formule: 'Signature ou Immersion',
  },
  quartier: {
    titre: 'Un quartier, de la rue à l’îlot',
    texte: 'Les rues dessinent les îlots. Les cours, les angles bâtis et les rez-de-chaussée leur donnent une adresse&nbsp;: on survole, puis on descend jusqu’au logement.',
    etapes: ['Le plan masse', 'Les îlots', 'Les volumes bâtis', 'Le quartier habité'],
    pour: 'Aménageurs, promoteurs, collectivités', formule: 'Immersion',
  },
  commerce: {
    titre: 'Une boutique, de la vitrine au comptoir',
    texte: 'Le plan organise la circulation et la lumière entre les rayonnages. Le client comprend le lieu avant d’y entrer.',
    etapes: ['Le plan de la boutique', 'La structure', 'L’agencement', 'La boutique ouverte'],
    pour: 'Commerces, restaurants, hôtels, showrooms, architectes d’intérieur', formule: 'Essentiel ou Signature',
  },
  communs: {
    titre: 'Les espaces partagés',
    texte: 'Une même cour relie les logements. Depuis les arcades, les habitants rejoignent le bassin et la pergola.',
    etapes: ['Le plan de la cour', 'Les structures', 'Les espaces partagés', 'Le jardin habité'],
    pour: 'Promoteurs, résidences, hôtels, coliving', formule: 'Signature ou Immersion',
  },
};
const POSITIONS = ['0% 0%', '100% 0%', '0% 100%', '100% 100%'];
const VOLET = 760, TENUE = 1000, FONDU = 220;     // millisecondes
const COURBE = 'cubic-bezier(.65, 0, .35, 1)';
const url = (id) => `/assets/etudes/${id}.webp`;
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

export function initEtudes() {
  const section = document.querySelector('#projets');
  if (!section || section.hidden) return null;          // section en suspens : rien n'est chargé
  const onglets = [...section.querySelectorAll('[data-etude]')];
  const figure = section.querySelector('.etude');
  const cadre = figure.querySelector('.etude-image');
  const base = cadre.querySelector('.etude-scene > .etude-calque');
  const volet = cadre.querySelector('.etude-volet');
  const dessus = volet.querySelector('.etude-calque');
  const attente = cadre.querySelector('.etude-attente');
  const numero = figure.querySelector('.etude-num'), legende = figure.querySelector('.etude-etape');
  const pas = [...figure.querySelectorAll('[data-pas]')];
  const rejouer = figure.querySelector('.etude-rejouer');
  const texte = section.querySelector('.etude-texte');
  const reduit = matchMedia('(prefers-reduced-motion: reduce)');

  let projet = PROFILS[document.documentElement.dataset.profil]?.projet || onglets[0].dataset.etude;
  let charge = null;                       // projet dont la planche est en place
  let choisiParVisiteur = false, enVue = false, dejaJoue = false;
  let etape = 0, jeu = 0, requete = 0, finir = null;

  // ---------------------------------------------------------------- images : décodées avant affichage
  const decodees = new Map();
  function decoder(id) {
    if (!decodees.has(id)) {
      const im = new Image();
      im.decoding = 'async';
      im.src = url(id);
      decodees.set(id, im.decode().then(() => im, (e) => { decodees.delete(id); throw e; }));
    }
    return decodees.get(id);
  }

  // ---------------------------------------------------------------- légende et frise des étapes
  function legender(i) {
    const d = ETUDES[projet];
    numero.textContent = `0${i + 1} / 04`;
    legende.textContent = d.etapes[i];
    cadre.setAttribute('aria-label', `${d.titre} · ${d.etapes[i]}`);
    pas.forEach((b, j) => {
      b.setAttribute('aria-current', j === i ? 'step' : 'false');
      b.toggleAttribute('data-fait', j <= i);
    });
  }

  // ---------------------------------------------------------------- passage à l'état i
  // le volet (calque du dessus, dans un cadre qui coupe) glisse de gauche à droite pendant que son
  // contenu glisse en sens inverse : le dessin reste immobile, seule la limite avance
  function poser(i) { base.style.backgroundPosition = POSITIONS[i]; etape = i; }
  function montrer(i, { anime = true } = {}) {
    finir?.();
    i = Math.max(0, Math.min(3, i));
    if (i === etape) { legender(i); return Promise.resolve(); }
    legender(i);
    if (!anime || reduit.matches || !enVue) { poser(i); return Promise.resolve(); }
    const sens = i > etape ? 1 : -1;
    dessus.style.backgroundPosition = POSITIONS[i];
    volet.classList.toggle('arriere', sens < 0);
    volet.style.transition = dessus.style.transition = 'none';
    volet.style.transform = `translateX(${-sens * 100}%)`;
    dessus.style.transform = `translateX(${sens * 100}%)`;
    getComputedStyle(volet).transform;     // point de départ pris en compte avant la transition
    volet.style.transition = dessus.style.transition = `transform ${VOLET}ms ${COURBE}`;
    volet.style.transform = dessus.style.transform = 'translateX(0)';
    return new Promise((fin) => {
      const minuterie = setTimeout(() => finir?.(), VOLET + 40);
      finir = () => {
        clearTimeout(minuterie);
        finir = null;
        poser(i);
        volet.style.transition = dessus.style.transition = 'none';
        volet.style.transform = 'translateX(-101%)';
        dessus.style.transform = 'none';
        fin();
      };
    });
  }

  // ---------------------------------------------------------------- construction : plan, structure, volumes, lieu
  async function jouer() {
    const n = ++jeu;
    dejaJoue = true;
    if (reduit.matches) { montrer(3, { anime: false }); return; }
    if (etape !== 0) { await montrer(0); if (n !== jeu) return; }
    for (let i = 1; i <= 3; i++) {
      await attendre(i === 1 ? 600 : TENUE);
      if (n !== jeu) return;
      if (!enVue) { montrer(3, { anime: false }); return; }   // plus à l'écran : on montre le lieu achevé
      await montrer(i);
      if (n !== jeu) return;
    }
  }
  function arreter() { jeu++; }

  // ---------------------------------------------------------------- chargement d'une planche
  async function charger(id, { rejouer = false } = {}) {
    const demande = ++requete;
    arreter();
    finir?.();
    figure.setAttribute('aria-busy', 'true');
    const premiere = !charge;
    figure.classList.remove('prete');                     // fondu de sortie de l'ancienne planche
    try {
      await Promise.all([decoder(id), premiere ? null : attendre(FONDU)]);
      if (demande !== requete) return;
      base.style.backgroundImage = dessus.style.backgroundImage = `url("${url(id)}")`;
      charge = id;
      attente.textContent = '';
      // à l'écran : la construction se joue (une fois, ou à chaque changement d'exemple) ; sinon la planche
      // attend sur le plan, ou sur le lieu achevé si elle a déjà été jouée
      const jouerMaintenant = enVue && !reduit.matches && (rejouer || !dejaJoue);
      const depart = jouerMaintenant ? 0 : (dejaJoue || reduit.matches ? 3 : 0);
      poser(depart); legender(depart);
      figure.classList.add('prete');
      if (jouerMaintenant) jouer();
    } catch {
      if (demande === requete) attente.textContent = 'Le dessin n’a pas pu être chargé.';
    } finally {
      if (demande === requete) figure.setAttribute('aria-busy', 'false');
    }
  }

  // ---------------------------------------------------------------- onglets
  function choisir(id, { focus = false, auto = false } = {}) {
    if (!ETUDES[id]) return;
    if (!auto) choisiParVisiteur = true;
    projet = id;
    let actif = null;
    for (const b of onglets) {
      const oui = b.dataset.etude === id;
      b.setAttribute('aria-selected', String(oui));
      b.tabIndex = oui ? 0 : -1;
      if (oui) actif = b;
    }
    if (focus) actif.focus();
    const d = ETUDES[id];
    const ecrire = () => {
      texte.querySelector('h3').textContent = d.titre;
      texte.querySelector('p').innerHTML = d.texte;
      texte.querySelector('[data-champ="pour"]').textContent = d.pour;
      texte.querySelector('[data-champ="formule"]').textContent = d.formule;
      texte.setAttribute('aria-labelledby', actif.id);
      texte.classList.remove('change');
    };
    if (reduit.matches || auto) ecrire(); else { texte.classList.add('change'); setTimeout(ecrire, 180); }
    pas.forEach((b, i) => b.setAttribute('aria-label', `${i + 1}. ${d.etapes[i]}`));
    if (requete && charge !== id) charger(id, { rejouer: true });     // une planche est en place ou en route
    else if (charge === id) legender(etape);
  }
  onglets.forEach((b, i) => {
    b.addEventListener('click', () => choisir(b.dataset.etude));
    b.addEventListener('pointerenter', () => { decoder(b.dataset.etude).catch(() => {}); }, { once: true });
    b.addEventListener('keydown', (e) => {
      const j = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: onglets.length - 1 }[e.key];
      if (j === undefined) return;
      e.preventDefault();
      choisir(onglets[(j + onglets.length) % onglets.length].dataset.etude, { focus: true });
    });
  });
  pas.forEach((b, i) => b.addEventListener('click', () => { arreter(); montrer(i); }));
  rejouer.addEventListener('click', jouer);

  // ---------------------------------------------------------------- visibilité : prête avant d'arriver, jouée à l'arrivée
  function precharger() {
    if (!requete) charger(projet);
  }
  new IntersectionObserver(([e]) => { if (e.isIntersecting) precharger(); }, { rootMargin: '1200px 0px' }).observe(section);
  new IntersectionObserver(([e]) => {
    const avant = enVue;
    enVue = e.isIntersecting && e.intersectionRatio >= .35;
    if (enVue && !avant) {
      if (charge === projet && !dejaJoue) jouer();
      (window.requestIdleCallback || setTimeout)(() => {
        const k = onglets.findIndex((b) => b.dataset.etude === projet);
        decoder(onglets[(k + 1) % onglets.length].dataset.etude).catch(() => {});
      });
    }
  }, { threshold: [0, .35] }).observe(cadre);

  // le profil choisi plus haut propose l'exemple le plus proche, tant que le visiteur n'a rien choisi
  document.addEventListener('profil', (e) => {
    const p = e.detail?.projet;
    if (p && !choisiParVisiteur && p !== projet) { dejaJoue = false; choisir(p, { auto: true }); }
  });
  choisir(projet, { auto: true });
  legender(0);
  // precharger : appelé à la fin de l'ouverture (temps calme), pour que la section soit prête même
  // quand on y arrive d'un saut (menu, lien direct)
  return { choisir: (id) => choisir(id), precharger, ids: Object.keys(ETUDES) };
}
