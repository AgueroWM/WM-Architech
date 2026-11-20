# Site v3 — état au 20 novembre 2026

Site local : http://127.0.0.1:5173 (`npm run dev` dans `outputs/site-local`). Rien n'est publié.
Versions précédentes : `/version-2.html` (celle notée 7,5/10) et `/version-precedente.html`.

## Ce qui a changé, retour par retour

| Votre retour | Ce que fait la v3 |
| --- | --- |
| On ne comprend pas tout de suite ce que vous faites | L'accueil le dit en une phrase : « Faites ressentir vos projets avant qu'ils existent ». La ligne suivante nomme les trois livrables : images, visites 3D, sites immersifs. |
| La qualification arrive trop tard | Dès l'accueil, « Vous êtes : Architecte · Promoteur · Constructeur · Chef de projet BTP ». Le profil choisi réécrit les phrases clés de la démonstration et met en avant un format « Recommandé pour vous » dans l'offre. Il pré-remplit aussi le brief et reste mémorisé sur l'appareil. |
| Deux chemins dès le début | « Voir la démonstration » ou « Ce que nous ferons pour vous ». Chaque chemin contient l'autre : chaque acte de la démo nomme son livrable et son délai, et chaque format de l'offre montre une image tirée de la démo, avec un lien pour la refaire. |
| Le défilement vers les services traverse tout le site | Au-delà de deux écrans, les liens font un fondu puis un saut direct. On ne déroule plus tout le film. |
| L'accroche publicitaire (« brilliant doesn't sell itself ») | Elle est reprise en manifeste d'ouverture, pendant que le plan se dessine : « Vous avez conçu quelque chose de brillant. / Mais le brillant ne se vend pas tout seul. / Alors nous lui donnons vie. » La fin du film y répond : « C'est ce souvenir qui fait signer. » La qualification dure est assumée avant le formulaire : « Nous ne prenons que quelques projets à la fois. Ceux qui méritent d'être ressentis. » |
| Trop long, trop de texte | Le site tient en 4 actes : L'image, Du plan au volume, La matière, La visite. Ils sont suivis d'une offre courte. La section soleil, la section matière séparée, « Pour qui » et la liste des six services sont supprimées ou fusionnées. |
| Le fond est laid, le sol aussi ; je voulais de l'eau | La maison est posée sur un socle de pierre, sur une eau calme qui s'étend jusqu'à l'horizon. L'eau reflète la maison et les nuages en temps réel. Le ciel est photographique : des cumulus jusqu'à l'horizon, en 8k sur ordinateur. Des pas japonais mènent à la porte. |
| Les arbres et les fleurs ne sont pas beaux | L'olivier vient d'un vrai olivier scanné, allégé pour le web : son vrai tronc, et un feuillage fait de photos de son propre feuillage. Les lavandes et les graminées ont maintenant de vraies tiges et de vrais épis, au lieu de cartes plates. |
| La visite 360, c'est six images | La visite est en vraie 3D. La caméra traverse la porte, qui pivote, puis la galerie, le séjour et la salle à manger. On regarde autour de soi en faisant glisser. « Explorer la maison librement » permet ensuite d'aller de pièce en pièce, en touchant le sol ou un repère, avec un mini-plan. |
| La matière est mal intégrée ; maquette blanche / rendu à élaborer | Cela se passe désormais sur la maison elle-même. On fait glisser pour passer de la maquette blanche à la matière, avec un front lumineux. Les repères matériaux apparaissent au passage, avec des précisions vérifiables : pierre de taille, enduit à la chaux, chêne (lames de 14 cm), zinc à joint debout (pas de 52 cm), travertin. |
| La section des heures est médiocre | Supprimée. |
| La typographie n'est pas continue | Il n'y a plus qu'une seule échelle typographique. Les titres sont en Instrument Serif, avec une partie en italique. Le texte est en Inter Tight. Chaque acte a la même structure : surtitre numéroté, titre, phrase, livrable et délai. |
| Délais indicatifs | Images : 1 à 2 semaines. Visite : 2 à 3 semaines. Expérience : 4 à 6 semaines. Proposition chiffrée sous 48 h. **Ces valeurs sont des propositions à valider.** |
| Lourd, mobile, vieux PC | Il y a quatre niveaux de qualité choisis automatiquement. Les panoramas, les rendus du soleil et les échantillons sont supprimés. La définition baisse d'elle-même si l'appareil peine. Sans WebGL 2, une version en images prend le relais. |

## Audit complet (deuxième passe, 20 novembre)

### Défauts signalés, corrigés et vérifiés en capture
| Défaut | Cause | Correction |
| --- | --- | --- |
| Le squelette HTML s'affiche avant l'ouverture | La feuille de style était injectée par le JavaScript, donc après le premier affichage. | Elle est liée dans l'en-tête de la page : rien ne s'affiche sans style. |
| Après un rafraîchissement, la page reste en fond avec les textes, puis bloque | Le navigateur restaurait la position de défilement sous l'ouverture. La scène se mettait aussi en pause pendant l'ouverture, ce qui la figeait. | La démonstration repart toujours du début. Un bandeau « Bon retour » propose ensuite de reprendre là où l'on était. Les liens directs (`#offre`, `#visite=…`) sont rejoués après l'ouverture. |
| Quand le site charge vite, l'ouverture est tronquée | Chaque phrase était calée sur le chargement. | Chaque phrase a un temps de lecture fixe (3 s). On peut passer l'ouverture avec le bouton ou Échap. |
| Bandes aux angles dans l'accueil | Deux défauts. Des faces de bout de mur se superposaient à la façade voisine (scintillement). Et des bouts de mur en plâtre intérieur prolongeaient une façade en pierre. | Les faces cachées sont retirées au chargement (42). Les bouts de mur visibles prennent la matière de la façade qu'ils prolongent, sans couture (10 angles). |
| Plan : les étapes 2, 3 et 4 se distinguent mal | La vue de dessus écrase les volumes, et tout était du même blanc. | Après le tracé, la caméra passe en vue 3/4, cadrée dans la zone libre. Les ouvertures apparaissent en bleu verre et l'aménagement en terre cuite. Une pastille de la même couleur repère l'étape dans la liste. |

### Défauts trouvés pendant l'audit
- **Patio → plan** : en se démontant, la maquette montrait des taches noires (terre des jardinières, dessous des matelas, jamais éclairés au précalcul). Désormais la maison redevient blanche au passage de la ligne lumineuse, puis le toit s'envole et elle se démonte.
- **Plan → matière** : une longue phase de brume grise sur la maquette blanche. Le ciel et la matière arrivent maintenant ensemble.
- Métaux noirs en maquette blanche. Voilages des fenêtres en draps blancs (retirés). Intérieur trop sombre. Les chiffres du plan affichaient « 0 m² ». Le texte « Le séjour » restait affiché sur la salle à manger.
- En-tête illisible sur la section contact sombre.
- Sur téléphone : le plan touchait le bord de l'écran, les étiquettes de pièces se chevauchaient, et l'aide de la visite libre s'étirait en grand ovale.
- Cartes de l'offre : les délais n'étaient pas alignés d'une carte à l'autre.

### Ajouts pour la vente
- **Essayez l'enduit** (acte matière) : chaux, ocre ou gris perle. Toute la maquette suit et le repère se renomme. C'est l'usage réel d'un acquéreur ou d'un client qui choisit ses finitions. Le texte change selon le profil choisi.
- **Visite libre** : chaque pièce affiche sa fiche (surface tirée du plan, une phrase). Le bouton « Partager cette vue » copie un lien qui rouvre la maison dans la même pièce, face à la même vue : c'est la preuve concrète du « simple lien ». Un appel « Cette visite, pour votre projet » mène à l'offre. Quelqu'un qui arrive par un lien partagé repart au début de la démonstration en fermant la visite.
- **Offre** : trois bénéfices (Comprendre, Se projeter, Décider) et trois garanties (validation à chaque étape, confidentialité, le projet change donc la maquette suit).
- **Méthode** : trois étapes, et une foire aux questions sur les objections d'achat (téléphone et 4G, usage en annonces et QR code, prix, engagement).
- **Contact** : un encadré « Après votre envoi » en trois temps, pour lever l'inquiétude au moment d'envoyer.
- Pas de calculateur de retour sur investissement ni de chiffres inventés : rien qui ne puisse être prouvé.

## Positionnement face aux studios existants (recherche rapide)

Les studios qui ciblent les promoteurs, par exemple [Maverick Frame](https://maverickframe.com/fr/solutions/rendu-3d-immobilier-marque-blanche/), [Vizion Studio](https://www.sortlist.co.uk/agency/vizion-studio) ou [Yantram](https://yantramstudio.com/interactive-website-design/), vendent surtout des images et des films pour la vente sur plan. Certains proposent des plateformes de vente interactives : plan masse, lots, prix.

Les visites en temps réel du marché passent souvent par Unreal Engine, comme chez [ArchiCGI](https://archicgi.com/immersive-3d-tours/) ou [ZeroLight](https://zerolight.com/industries/architecture-real-estate-visualisation) : lourdes, ou diffusées en streaming.

La place libre est celle d'une expérience web légère. Elle s'ouvre par un simple lien, sur un téléphone, et réunit dans une seule maquette l'image, le plan, la matière et la visite. C'est ce que la démonstration prouve en se montrant elle-même.

## À valider par vous (engagements commerciaux)
- Les délais indicatifs de chaque format, et la « proposition chiffrée sous 48 h ».
- « Deux séries de retouches incluses ».
- « Accord de confidentialité signé sur simple demande ».
- « Nous ne prenons que quelques projets à la fois ».
- « Sans engagement » et « Si elle ne vous convient pas, vous ne nous devez rien ».
- FAQ : « moins de 4 Mo » sur téléphone (mesuré : 3,3 Mo), le QR code à imprimer, l'usage en annonces.
- Format Expérience : « Lots, plan masse et finitions au choix (programmes) » et « Mise en ligne et suivi ».
- Le nom « espaces. », toujours provisoire.

## Mesures (version de production, Chrome, RTX 3050 portable)
- **Ordinateur** (niveau « haut ») : 5,2 Mo chargés avant interaction (maison 4,0 Mo, ciel 8k 0,34 Mo), 114 à 120 images/s sur tout le film, plafonnées par l'écran.
- **Téléphone simulé** (390 × 844, processeur ralenti 4 fois, niveau « moyen ») : 3,3 Mo chargés. Le film tourne entre 33 et 75 images/s, reflets compris.
- **Sans carte graphique** (rendu logiciel SwiftShader) : le site fonctionne, passe tout seul en niveau « bas » et reste navigable.
- La maison immobile est fusionnée : 50 appels de dessin au lieu de 249. Elle compte 103 000 triangles, contre 171 000 en v2.

## Limites connues
- Pas encore testé sur un vrai téléphone. Pour le faire sur le même Wi-Fi : `npm run dev -- --host`, puis ouvrir l'adresse « Network » affichée.
- Le dossier `public/` contient encore d'anciens fichiers lourds (`maison-source.glb` 30 Mo, `pavilion.glb`…) que la page ne charge pas. À supprimer avant toute mise en ligne, avec votre accord.
- Un dossier vide `C:\rendus\apercu_eau` a été créé par erreur lors d'un rendu. Vous pouvez le supprimer.
