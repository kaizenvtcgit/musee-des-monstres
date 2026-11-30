# Plateforme de nourrissage du kraken — conception

## Pourquoi
Comme les repas de phoques ou de pieuvres dans un vrai aquarium, le nourrissage du kraken devient **un spectacle** que
les visiteurs viennent regarder. Le joueur construit une plateforme au bord du bassin. À heure fixe, un soigneur tourne
le treuil, un panier de poissons descend au bout d'une chaîne, et le kraken remonte pour l'attraper. Les visiteurs
montent sur la plateforme pour regarder. Le spectacle les rend plus heureux et nourrit vraiment le kraken.

## Ce qui est décidé (avec l'utilisateur)
- **Un spectacle pour les visiteurs.**
- **Il démarre tout seul, à heure fixe** (pas de bouton, pas de soigneur à embaucher).
- **Il nourrit vraiment le kraken** : sa faim retombe à zéro.
- **Les visiteurs montent sur la plateforme** (approche 1, voir plus bas) et regardent depuis la rambarde.
- **Les modèles 3D sont ceux de l'utilisateur**, dans `C:\Users\Ju\Downloads\nourrisage kraken\` (sans animation :
  le jeu les assemble et les anime) :
  - `plateforme/kraken_decor_fixe.glb` : plateforme en pierre (8,4 × 3,2 m, plancher à 0,87 m), rambarde, deux
    lanternes, deux escaliers du même côté (−Z : « Marche publique » x −2,27…0,27 et « Marche de service »
    x 2,51…3,65, jusqu'à z = −2,46), et un ponton sur pilotis qui avance de 3 m du côté +Z (x 2,26…4,0,
    jusqu'à z = 4,66). Au bout du ponton, une « Platine fixe » (centre ≈ x 3,13, y 0,88, z 4,05).
  - `kraken_bati_treuil/kraken_bati_treuil.glb` : le bâti (posé sur y = 0), la `Poulie_Mobile`, et deux points
    d'accroche vides : `Ancrage_Tambour` (0 ; 0,43 ; −0,08) et `Sortie_Chaine` (0 ; 1,42 ; 1,0).
  - `kraken_manivelles_tambour/…glb` : `Tambour`, `Manivelle_Gauche`, `Manivelle_Droite` (axe de rotation : X,
    centrés sur l'origine).
  - `kraken_chaine_metal/…glb` : `Chaine_Suspendue` (1 m, de y = 0 vers le bas) et `Chaine_Tambour` (enroulée,
    centrée sur l'origine).
  - `kraken_panier_metal/…glb` : `Panier` (accroché en y = 0, pend jusqu'à −0,59) et `Poissons` dedans.
  - `kraken_poissons/…glb` : trois poissons séparés (`Poisson_01..03`), posés comme dans le panier.

## Mes choix (à corriger si besoin)
- **Taille sur la grille** : 4 × 2 cases de terre ferme (une case = 2,5 m). Le modèle est agrandi pour remplir les
  4 cases (× 1,19 : 8,4 m → 10 m ; plancher à ≈ 1,03 m). La pierre et les escaliers tiennent dans les 2 cases de
  profondeur. Le ponton (≈ 3,6 m une fois agrandi) **dépasse au-dessus du bassin** sans prendre de case à l'enclos :
  les cases d'eau restent au kraken, qui nage dessous.
- **Où on peut la poser** : sur 4 × 2 cases d'herbe libres. Un grand côté doit longer, sur toute sa longueur, un
  enclos d'eau. La case devant l'escalier public, sur l'autre grand côté, doit être une allée. Sinon les cases sont
  rouges, avec la raison (« La plateforme doit longer un bassin », « L'escalier doit donner sur une allée »). Il ne
  peut y avoir qu'une plateforme par enclos d'eau. Elle se tourne d'elle-même, ponton vers l'eau. Si le bassin est
  des deux côtés, on peut la tourner comme les autres bâtiments.
- **Prix** : 2 000 € (`feedingShowCost` dans `balance.js`).
- **Menu** : dans le menu Mobilier, à côté du pupitre.
- **Cadence** : un spectacle toutes les 3 minutes de jeu (`feedingShowEverySec: 180`). Une annonce apparaît
  30 secondes avant (« Nourrissage du kraken dans 30 s ! »), puis le spectacle dure environ 25 secondes.
- **Conditions** : il faut au moins un kraken dans le bassin (pas un kraken évadé ni réfugié dans son abri). Sinon
  le spectacle est sauté sans message, et le prochain est prévu 3 minutes plus tard. Il coûte `feedCost` (20 €) par
  kraken nourri, comme un soigneur. Si l'argent manque, il est annulé avec un message.
- **Visiteurs** : à l'annonce, chaque visiteur qui se promène à moins de `feedingShowRadius` (≈ 12 cases) va sur la
  plateforme (`feedingShowAttract` : 70 % d'entre eux). Ceux qui sont déjà en train de regarder un autre enclos ou
  d'acheter quelque chose finissent d'abord. Sur la plateforme, ils se placent à la rambarde côté bassin et
  regardent jusqu'à la fin, puis repartent. Satisfaction gagnée : `feedingShowSatisfaction` (+0,3, six fois un
  pupitre). Hors spectacle, la plateforme est un point de vue sur le bassin, comme un pont (petit bonus
  `feedingDeckViewBonus` : +0,15).
- **Marcher sur la plateforme** : les 4 × 2 cases deviennent un sol où l'on marche, à la hauteur du plancher. On n'y
  monte et on n'en descend que par l'escalier public (les visiteurs) ou l'escalier de service (le soigneur du
  spectacle), comme sur un pont. Le ponton ne se visite pas : seul le soigneur y va. La marche à pied du joueur
  (première personne) suit la même hauteur.
- **Le spectacle, pas à pas** (environ 25 s, `src/render/feedingshow.js`, logique pure et testable) :
  1. Un soigneur (le modèle des soigneurs, animation `Idle`) apparaît au pied du treuil. C'est un personnage de
     spectacle, pas un soigneur embauché, et il ne coûte rien de plus.
  2. Les manivelles et le tambour tournent. La chaîne enroulée tourne avec le tambour, et la chaîne qui pend
     s'allonge (on étire `Chaine_Suspendue` en hauteur). Le panier plein descend depuis `Sortie_Chaine` jusqu'à
     la surface de l'eau (≈ 6 s).
  3. Le kraken nage jusque sous le bout du ponton et remonte à la surface (il est forcé à rester en haut, comme
     quand il va dans son abri : `stepDiver(..., { surface: true })`). Il joue `Tentacle Wiggle` ≈ 3 s, puis les
     poissons disparaissent du panier. C'est à ce moment que le kraken est nourri.
  4. Le panier vide remonte (≈ 6 s), les manivelles tournent dans l'autre sens, le soigneur disparaît, et le kraken
     replonge comme d'habitude.
  S'il y a plusieurs krakens dans le bassin, un seul vient au panier, mais tous sont nourris.
- **Fiche au clic** : le nom, l'enclos servi, le compte à rebours jusqu'au prochain spectacle (ou la raison
  pour laquelle il n'aura pas lieu : pas de kraken, pas assez d'argent), et le nombre de spectateurs du dernier
  spectacle.
- **Sauvegarde** : la plateforme (position, sens) et le temps restant avant le prochain spectacle. Un spectacle en
  cours n'est pas sauvegardé : au chargement, il recommence au prochain horaire.

## La grille du bassin (décidé avec l'utilisateur)
Le long des 4 cases que longe la plateforme, la grille du bassin (muret + poteaux + barreaux, `RAIL_TOP` 2,45 m dans
`park-scene.js`) est **enlevée**. Le muret de pierre et la rambarde de la plateforme la remplacent : le ponton passe
sans rien traverser, et les spectateurs voient le bassin sans grille devant eux. Si on démolit la plateforme, la
grille revient.

## Précisions après relecture (mes choix)
- **Escaliers** : ils sont dans l'empreinte, sur la rangée arrière (≈ 1,2 m de marches sur une case de 2,5 m). La
  hauteur d'une personne se calcule selon sa position exacte (et pas selon la case) : 0 au pied des marches, plancher
  au sommet. On entre sur la case de l'escalier public depuis l'allée devant elle, et seulement par là.
- **Ponton au-dessus de l'eau** : il faut au moins 2 cases d'eau de profondeur sous le ponton (sinon il traverserait
  le mur d'en face). Ces cases ne doivent avoir ni pont, ni abri, ni décoration d'enclos. Sinon : cases rouges,
  « Le ponton n'a pas assez d'eau devant lui ».
- **Argent** : 20 € par kraken présent dans le bassin. S'il n'y a pas assez pour tous, on nourrit ceux qu'on peut
  payer. Le spectacle n'est annulé que si on ne peut en nourrir aucun.
- **Point de vue hors spectacle** : `feedingDeckViewBonus` est un **multiplicateur** de l'attrait de l'enclos
  (comme `bridgeViewBonus`) : 0,15.
- **Soigneur du spectacle** : il apparaît directement près du treuil et ne marche pas. L'escalier de service est
  seulement un décor. Les soigneurs embauchés ne montent pas sur la plateforme.
- **Ce qui est à construire (et pas seulement à réutiliser)** : les fonctions des ponts (`personHeight`,
  `bridgeHeightAt`) ont une hauteur fixe de 3,9 m et ne lisent que `builder.bridges`. Il faut une nouvelle source
  de hauteur (≈ 1,03 m, rampe sur l'escalier), branchée dans `heightOf` de `park-scene.js`. Il faut aussi un
  marqueur de case (`platform`, comme `bridge`/`tunnel`) reconnu par `isWalkable`, `canStep`, `findPath`,
  `findNearest` et `visit.js`. La marche à pied du joueur (`visit.js`) ne sait que descendre (tunnels) : il faut
  lui apprendre à monter. Enfin, `build.js` n'a que des bâtiments carrés : il faut gérer un bâtiment 4 × 2
  tournable, et l'aperçu de placement qui va avec.

## Approches envisagées
- **1. Les visiteurs montent sur la plateforme** — **retenue par l'utilisateur.** C'est la plus vivante et elle
  montre vraiment le modèle. Elle réutilise ce que les ponts savent déjà faire : marcher en hauteur et ne monter
  que par l'escalier (`grid.canStep`, `personHeight` dans `src/sim/bridge.js`, `src/sim/pathfinding.js`).
- **2. La plateforme n'est qu'un décor**, et les visiteurs regardent depuis les allées autour : plus simple, mais
  ils resteraient au pied des marches sans jamais monter.
- (écartée) **Modèle d'un seul bloc avec des animations faites dans Blender** : les pièces arrivent sans animation,
  et la longueur de la chaîne dépend de la profondeur de l'eau. Le code doit donc de toute façon piloter le tambour,
  la chaîne et le panier.

## Les modèles dans le jeu
- Les six fichiers sont copiés dans `models/feeding/`. Un script `scripts/3d/feeding-to-glb.mjs` les réunit en un
  seul `.glb` (noms des nœuds gardés), réglé comme les autres (`--compress quantize`, sans meshopt ni KTX2 : le jeu
  n'a pas de décodeur WebAssembly), puis l'emballe en `src/assets/3d/feeding.glb.json` avec
  `scripts/3d/glb-to-json.mjs`. Il faut une ligne dans le tableau des commandes du README.
- L'assemblage se fait dans `src/render3d/feeding3d.js` : le bâti posé sur la platine, le tambour et les manivelles
  sur `Ancrage_Tambour`, la chaîne et le panier sous `Sortie_Chaine`. Les petites pièces gardent leur taille réelle
  (on n'agrandit que la plateforme), ou on agrandit l'ensemble si c'est plus joli : à décider en regardant.

## Construction
- `src/sim/feeding.js` : si 4 × 2 cases conviennent (longer un bassin, escalier sur une allée, une seule par
  bassin), le sens, les cases d'escalier, l'horaire (compte à rebours, annonce, début, fin), le nourrissage.
- `src/sim/build.js` : nouveau type de bâtiment `feedingPlatform` (4 × 2, tournable, règle de placement).
- `src/sim/grid.js` / `src/sim/pathfinding.js` : les cases de la plateforme sont praticables en hauteur, avec
  l'entrée seulement par les escaliers (comme `bridge`).
- `src/sim/visitors.js` : aller au spectacle à l'annonce, se placer à la rambarde, bonus de satisfaction.
- `src/sim/world.js`, `src/sim/save.js` : l'horaire tourne avec le temps du jeu, et la sauvegarde.
- `src/render/feedingshow.js` : la chronologie du spectacle (où sont le panier, le tambour, les poissons, le kraken
  à chaque instant). Fonctions pures, testées.
- `src/render/dive.js` / `src/render/wander.js` : le kraken va sous le ponton et reste en surface pendant le repas.
- `src/render3d/feeding3d.js`, appelé depuis `park-scene.js` : modèle, assemblage, animation.
- `src/render/ui.js`, `src/i18n/fr.js` : entrée du menu, fiche, annonce.
- `src/config/balance.js` : `feedingShowCost`, `feedingShowEverySec`, `feedingShowWarnSec`, `feedingShowRadius`,
  `feedingShowAttract`, `feedingShowSatisfaction`, `feedingDeckViewBonus`.
- Tests Vitest : placement (bassin, allée, une par bassin, sens), marche (entrée seulement par l'escalier, hauteur),
  horaire (annonce, sauté sans kraken, annulé sans argent), nourrissage (faim à 0, coût), visiteurs attirés et
  bonus, sauvegarde et rechargement, chronologie du spectacle.

## Hors sujet
- Pas de spectacle pour les autres monstres.
- Pas de bouton pour lancer le spectacle, et pas de soigneur à affecter.
- Pas de nouvelle animation pour le kraken ou le soigneur (on utilise celles qui existent).
- Pas de nouveaux sons (on pourra en ajouter plus tard).

## À éviter (ce qui ferait rater la fonctionnalité même si elle marche)
- Des visiteurs qui traversent la rambarde, flottent ou s'enfoncent dans le plancher.
- Un panier ou une chaîne qui traverse le kraken, le ponton, ou un tunnel vitré sous le bassin.
- Un kraken qui n'est jamais nourri parce que le spectacle est sauté sans que le joueur le voie (la fiche doit dire
  pourquoi).

## Ajout : pose dans le bassin (demandé ensuite par l'utilisateur)
Il fallait laisser 2 rangées d'herbe entre l'allée et le bassin, ce qui était pénible. Maintenant, si l'allée longe
directement la clôture, la plateforme se pose **dans le bassin**, sur ses deux premières rangées d'eau, avec ses
escaliers sur l'allée (`inWater` sur le bâtiment). Ses cases restent celles du bassin. Le kraken contourne son socle,
et on ne peut rien poser dessous (abri, décoration, pont). Démolir la case enlève d'abord la plateforme, et démolir
le bassin l'enlève aussi. La clôture côté allée ne s'ouvre qu'au pied des deux escaliers. Il faut au moins 4 rangées
d'eau dans ce sens, pour le ponton. La pose sur l'herbe reste possible quand il y a la place.

## Ajout : portillon du personnel (demandé ensuite par l'utilisateur)
L'escalier public sert aux visiteurs. L'escalier de service est réservé au personnel : un portillon en fer noir, dans
le style de la rambarde, ferme son ouverture en haut des marches. Il a été modélisé dans Blender :
`models/feeding/kraken_portillon.blend` et `.glb`, avec le battant `Battant` qui pivote sur le poteau de gauche ; il
est ajouté au fichier du jeu comme 7e partie, `Portillon`. Le soigneur du spectacle arrive par l'allée 10 s avant le
début, monte l'escalier de service, ouvre le portillon, passe, le referme derrière lui et va au treuil. Après le
spectacle, il fait le chemin inverse. La chronologie est donnée par `keeperRoute`/`keeperTime`
(`src/render/feedingshow.js`), et les points de son chemin sont définis dans `src/render3d/feeding3d.js`.
