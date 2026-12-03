# Musée des Monstres

Prototype d'un jeu de gestion dans le navigateur : construis un musée de monstres vivants, envoie des expéditions chercher des œufs, rends les visiteurs heureux… et rattrape les monstres qui s'évadent.

## Lancer le jeu

Il faut [Node.js](https://nodejs.org) (version 20 ou plus).

```powershell
npm install
```

```powershell
npm run dev
```

Puis ouvre l'adresse affichée (http://localhost:5180).

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | Lance le jeu en mode développement |
| http://localhost:5180/?test | **Mode test** : argent illimité, et une partie de test sauvegardée à part (ta vraie partie n'est pas touchée). N'existe qu'en développement, jamais dans la version publiée |
| `npm test` | Lance les tests automatiques des règles du jeu |
| `npm run build` | Crée la version à publier dans le dossier `dist/` |
| `npm run preview` | Ouvre la version publiable pour la vérifier |
| `node scripts/balance-sim.js` | Simule 15 minutes de jeu pour régler l'équilibre |
| `node scripts/render-model/render-decor.mjs` | Refait les décorations d'enclos et les abris : le fichier 3D `src/assets/3d/decor.glb.json` et leurs icônes des menus (modèles Poly Haven téléchargés automatiquement, ou fabriqués dans `scripts/render-model/decor.html`). Il faut d'abord `npm install --no-save playwright` puis `npx playwright install chromium` |
| `node scripts/render-model/render-ground.mjs` | Refait les icônes des sols (allée, habitats) à partir de textures photo, téléchargées automatiquement |
| `node scripts/3d/glb-to-json.mjs fichier.glb` | Emballe un modèle `.glb` dans un `.glb.json` (voir « Modèles 3D ») |
| `node scripts/3d/atm-to-glb.cjs` | Refait le distributeur de billets (`src/assets/3d/atm.glb.json`) à partir de `models/parking/` (détails en tête du script) |
| `node scripts/3d/feeding-to-glb.mjs` | Réunit les six modèles de la plateforme de nourrissage du kraken (`models/feeding/`) en un `.glb`, puis `src/assets/3d/feeding.glb.json` (détails en tête du script) |
| `node scripts/3d/cars-to-glb.cjs` | Refait les voitures du parking (`src/assets/3d/cars.glb.json`) à partir de `models/cars/*.fbx` (détails en tête du script) |
| `node scripts/3d/measure-train.mjs` | Mesure les trois modèles du petit train (`src/assets/3d/train*.glb.json`, allégés depuis `models/train/` avec `gltf-transform optimize` sans aplatir ni fusionner les nœuds) et affiche les valeurs de `src/sim/train-model.js` |
| `node scripts/3d/measure-minigolf.mjs` | Mesure le mini-golf des monstres et sa guichetière (`src/assets/3d/minigolf*.glb.json`, depuis `models/minigolf/`) et affiche les repères de `src/config/minigolf.js` (départs, trous, guichet, retour des clubs) |
| `node scripts/3d/measure-veillee.mjs` | Mesure la Veillée des légendes et sa conteuse (`src/assets/3d/veillee*.glb.json`, depuis `models/veillee/`) et affiche les repères de `src/config/veillee.js` (sentier, accès des rangées, 24 places, conteuse, spectre, lanternes) et la durée des clips |
| `node scripts/3d/measure-services.mjs` | Mesure les services du parc (toilettes, borne d'eau du Kelpie, refuge de la gargouille, plan de l'entrée, poste de secours de la Licorne, banquet des chapardeurs : `src/assets/3d/{toilettes,borne-eau,refuge,plan-parc,poste-secours,banquet}.glb.json`, depuis `models/services/`) et affiche leurs repères pour `src/config/services.js`, `firstaid.js` et `banquet.js` et la durée de leurs clips |

## Comment jouer

Le parc est en 3D, vu du dessus.

**Caméra**

- **Clic droit maintenu** : tourner la vue librement (et l'incliner en montant / descendant la souris).
- **Molette** : zoomer.
- **Clic molette maintenu**, ou **glisser avec l'outil Sélection**, ou **Z Q S D / W A S D / flèches** : se déplacer
  (Maj : plus vite).
- **Écran tactile** : un doigt pour se déplacer (ou pour utiliser l'outil choisi), deux doigts pour zoomer et tourner.
- **🚶 Marche à pied** (barre du haut) : se promener dans le musée comme un visiteur, à la première personne
  (Z Q S D ou flèches pour marcher, Maj pour courir, la souris pour regarder ; sur écran tactile, pouce gauche
  pour marcher et pouce droit pour regarder). **🗺️ Vue du dessus** ou **Échap** pour revenir.

**Outils** (barre du bas) : le clic gauche utilise l'outil sur la case visée, quel que soit l'angle de la caméra ;
un aperçu montre les cases (vert : possible, rouge : impossible). **Échap** revient à la Sélection.

**Orienter ce qu'on pose** (stands, boutique, mobilier, pupitre, distributeur, abris, plateforme, labyrinthe) : on
voit le vrai modèle en transparence là où il ira, déjà tourné (teinté de rouge s'il ne peut pas aller là). Pour le
tourner : **appuyer** sur la case où le poser, **glisser** vers le côté où il doit regarder (haut, bas, gauche ou
droite), **relâcher**. Un simple clic le pose comme il vient (un stand face à l'allée). Le sens choisi est gardé
pour les suivants ; **R** ou le bouton **Tourner** marchent aussi.

- **Sélection** : clic sur un monstre, un visiteur, un gardien, un bâtiment ou un enclos pour ouvrir sa fiche.
  Clique sur la **tente** (base d'expédition) pour lancer une expédition, puis sur l'**incubateur** pour placer le
  monstre né (on voit les œufs dedans, qui brillent et bougent à l'approche de l'éclosion).
- **Allée** : un petit menu s'ouvre juste au-dessus du bouton :
  - **Allée** : glisser pour tracer, tout droit.
  - **Pont** : partir d'une allée, glisser case par case au-dessus d'un enclos, relâcher de l'autre côté. Une
    passerelle en bois (planches patinées, garde-corps à croix de Saint-André, grosses poutres) sur des piles de
    pierre, un escalier à chaque bout (`src/render3d/bridge3d.js`).
  - **Tunnel** : glisser tout droit à travers un bassin, un tube de verre passe dessous (aussi : touche **U** avec
    l'outil Allée).
- **Enclos** : choisir l'habitat, puis glisser un rectangle. Deux enclos voisins du même habitat fusionnent.
- **Mobilier** : un menu où l'on choisit quoi poser sur l'herbe, près des allées : banc, poubelle, lampadaire, pot
  de plante, arbuste, jardinière, rochers (100 pièces, rendent les visiteurs heureux autour), le distributeur de
  billets (400 pièces : les visiteurs qui passent devant dépensent ensuite 25 % de plus au snack et à la boutique)
  et le pupitre d'information.
- **Tyrolienne du dragon** (menu Activités, 3 000 pièces) : une tour de pierre à escalier extérieur, un câble et une
  plateforme d'arrivée, posés en **deux clics** sur l'herbe : la tour, puis l'arrivée. Entre les deux, l'aperçu montre
  la plateforme, le câble et la hauteur de la tour recalculée à chaque mouvement (vert : possible ; rouge, avec la
  raison : trop proche, trop loin, tour trop haute, pas assez de place sous le câble…). **Échap** reprend la tour sans
  rien construire ni payer. La tour monte par sections entières (une volée d'escalier dans chaque sens, 3,61 m) :
  d'autant plus haut que l'arrivée est loin, ou plus haute qu'elle. Un visiteur assis dans le harnais descend, puis le
  chariot remonte à vide. Les visiteurs à moins de 5 cases du câble aiment regarder (comme une décoration). Clic
  dessus : sa fiche (hauteur, longueur, pente, durée de la descente, démolition).
- **Décoration** : 3 décorations par habitat à placer dans un enclos du bon habitat
  (monstres plus heureux, visiteurs plus attirés ; les 4 premières comptent), et l'**abri** : antre volcanique,
  grotte sous-marine, mausolée, tertre moussu ou caverne de glace, sur 2 × 2 cases d'un enclos d'au moins 6 cases.
  Le monstre s'y réfugie de temps en temps (plus souvent s'il est stressé) : il se repose à l'entrée, ou s'y cache.
  Il y est plus heureux, mais caché il n'attire plus les visiteurs.
- **Snack** (un menu : les Gaufres du Kraken ou le Grill du Dragon), **Souvenirs** (la Fabrique à Monstres) : les
  visiteurs y dépensent leur argent.
- **Parking** (1 500 pièces, un seul) : à poser sur l'herbe devant l'entrée, entre le parc et la route (pas devant le
  portail). Les visiteurs viennent 30 % plus souvent, en voiture : elle arrive par la route, se gare, ses passagers
  (1 à 3) marchent jusqu'à l'entrée, et quand ils sont tous revenus elle sort en marche arrière et repart. La
  barrière de la voie d'accès se lève devant chaque voiture, à côté de la guérite et de son gardien. Plein
  (11 places), les visiteurs arrivent à pied comme avant. Clic dessus : sa fiche (places occupées, démolition).
- **Activités** : un menu avec les grandes attractions.
  - **Nourrissage du kraken** (2 000 pièces) : une plateforme au bord d'un bassin, son escalier sur une allée.
    Toutes les 3 minutes, un soigneur descend un panier de poissons au treuil et le kraken vient le chercher ; les
    visiteurs des environs montent regarder, chacun à sa place le long de la rambarde.
  - **Labyrinthe du minotaure** (6 000 pièces) : un labyrinthe de haies sur 8 × 7 cases d'herbe. Devant son entrée
    et sa sortie (en vert dans l'aperçu), un bout d'allée est posé avec lui s'il n'y en a pas (10 pièces chacun) :
    il reste à le relier aux allées du parc. Les visiteurs le parcourent
    une fois par visite (parfois en se trompant de chemin, entre ses hautes haies de buis) et en ressortent plus
    contents. Le couloir du fond,
    derrière ses deux grilles de fer, attend le minotaure : il effraiera les visiteurs sans pouvoir les atteindre.
- **Gardien** : rattrape les monstres évadés (un « ! » au-dessus de sa tête pendant la poursuite).
- **Démolir** : retire une allée, un enclos, un bâtiment ou une décoration.

**Le reste**

- **Habitats** : chaque monstre peut vivre dans 3 habitats (ex. le dragonnet : lave, champ de cendres, canyon de
  basalte). Varier les habitats fait monter la réputation ; certains (abysses, grotte de cristal) attirent davantage.
- Les monstres vivent leur vie : ils flânent, regardent autour d'eux, s'étirent, font la sieste, menacent quand ils
  sont malheureux. Un monstre malheureux s'évade : clique dessus pour l'attraper, ou embauche des gardiens.
- Les bulles au-dessus des têtes disent l'humeur (cœur : ravi, points : s'ennuie, pomme : a faim, « ! » rouge : a peur).
- Le parc fait **64 × 60 cases** (160 × 150 m), l'entrée au milieu de son bord sud. Une partie commencée quand il
  ne faisait que 40 × 40 s'ouvre dans le grand parc, déplacée au milieu de son bord sud (`growSave`,
  `src/sim/save.js`) : tout y est à sa place, et il y a de la place tout autour pour s'agrandir.
- La partie est **sauvegardée automatiquement** dans le navigateur (toutes les 20 secondes et quand on quitte la
  page) et reprend à la réouverture. Le bouton **Nouvelle partie** (deux clics) efface la sauvegarde.
- Sur un ordinateur modeste ou un téléphone, l'image s'allège toute seule si le jeu ralentit (moins de pixels,
  puis ombres réduites, puis sans ombres).

## Organisation du code

- `src/sim/` : toutes les règles du jeu (sans affichage), testées dans `tests/sim/`.
- `src/sim/save.js` : transforme une partie en données (et l'inverse) ; `src/save/storage.js` : l'enregistre dans le navigateur.
- `src/sim/zipline.js` : la tyrolienne du dragon : hauteur de la tour, courbe du câble (la même pour le dessin, la
  vérification et le chariot), place sous le visiteur suspendu, descente du chariot (testés dans
  `tests/sim/zipline.test.js`). Réglages dans `balance.js` (`ziplineTargetSlope`, distances, sections, flèche…).
- `src/sim/parking.js` : le parking, ses voitures et leurs trajets (testés dans `tests/sim/parking.test.js`).
- `src/sim/labyrinth.js` : le labyrinthe du minotaure (pose, parcours des visiteurs) ; son plan (murs, grilles,
  points du modèle) est dans `src/config/labyrinth.js`, sa 3D dans `src/render3d/labyrinth3d.js`.
- `src/render3d/` : ce qu'on voit, en 3D (three.js).
  - `park-scene.js` : le parc (sol, allées, murs, bâtiments, forêt), reconstruit quand il change ; les monstres et
    les personnes ; le choix de ce qui est sous le pointeur ; les bulles ; les portraits des fiches.
  - `scenery.js` : les objets répétés, dessinés par instanciation (décorations, abris, arbres, mobilier du jardin).
  - `park3d.js` : la vue du dessus (caméra, outils), la bascule vers la marche à pied, la qualité adaptée à
    l'appareil, les sons entendus depuis la caméra.
  - `visit.js` : la marche à pied.
  - `zipline3d.js` : la tyrolienne : la tour découpée en sections et rehaussée, le câble entre les ancrages, le
    chariot animé (galets qui tournent, harnais vertical, visiteur assis), l'aperçu pendant la pose.
  - `parking3d.js` : la route, le parking et ses voitures (roues qui tournent, peintures variées).
- `src/render/GameScene.js` : une scène Phaser **cachée** qui fait tourner le jeu (rien n'y est dessiné) : elle
  avance la simulation, décide ce que fait chaque monstre (flâner, se reposer, une action, une sieste…) et joue son
  animation (sur une texture vide) ; la vue 3D joue le clip du même nom, au même moment. Elle porte aussi les outils
  (par case : `toolDown` / `toolMove` / `toolUp`).
- `src/render/sprites.js` : les animations (vitesses, comportements par espèce dans `MONSTER_FX`) ; leur nombre
  d'images est dans `src/config/anim-frames.json`, les instants des sons (pas, coups…) dans `src/config/anim-events/`.
- `src/render/ui.js` : l'interface (HTML, par-dessus la 3D) ; `src/render/sound.js` : les sons, synthétisés.
- `src/config/balance.js` : tous les chiffres à régler (prix, vitesses, probabilités).
- `src/i18n/fr.js` : tous les textes du jeu.

## Modèles 3D

- `src/assets/3d/*.glb.json` : copies allégées des monstres (`models/*.glb`), des bâtiments, de 5 personnages
  Quaternius, des décorations d'enclos (`decor.glb.json`) et du mobilier du parc (`props.glb.json`), emballées dans
  du JSON par `scripts/3d/glb-to-json.mjs` (certains hébergeurs ne servent pas les .glb). Pas de compression
  « meshopt » ni Draco : elles demandent du WebAssembly, que certaines pages intégrées interdisent.
- Pour en refaire un : `npx @gltf-transform/cli optimize in.glb out.glb --texture-compress webp --texture-size 1024
  --compress quantize --simplify-ratio 0.5 --simplify-error 0.002` (ajouter `--prune false` s'il contient des nœuds
  vides utiles, comme les `EggSlot` de l'incubateur), puis le script ci-dessus.
- `props.glb.json` : une scène nommée par objet (`entranceGate`, `firTree`, `pineTree`, `pineTreeLow` — le pin très
  simplifié des arbres lointains —, `parkBench`, `streetLamp`, `trashCan`, `pottedPlant`, `shrub`, `planterBox`).
- `shelters.glb.json` : les 5 abris (`shelter-lava`, `-water`, `-forest`, `-ice`, `-dark`), modelés dans Blender
  (`models/blender/musee-decors.blend`, scène `MuseeShelters`) pour 3 × 3 cases, leurs matières précalculées en
  textures (couleur, relief, lueur), avec une vraie grotte creusée où le monstre entre. Le jeu les met à l'échelle
  de leur monstre (`SHELTER_MODEL_SCALE`, `src/render/shelterpath.js`).
  L'abri du kraken n'est plus celui-là : c'est une grotte marine sculptée par le jeu (`src/render3d/seacave.js`) :
  une roche escarpée (une forme décrite par une distance, bosselée et hérissée d'arêtes par du bruit, transformée en
  surface par « marching cubes »), percée d'une arche qui plonge dans l'eau, en roche de bord de mer feuilletée
  (ambientCG Rock022, plaquée selon ses trois faces), mouillée et verdie d'algues au ras de l'eau, plus claire sur le
  dessus, noire au fond de la grotte, avec des algues pendantes (`tex/seacave-kelp.webp`, dessinées par
  `scripts/3d/kelp-texture.py`), des coquillages et de l'écume à son pied.
- `expedition-interior.glb.json` : l'aménagement de la tente d'expédition (plancher, table, lits de camp,
  caisses, œuf dans la paille, lampe), fait dans Blender (scène `TentInterior`) dans le repère du modèle de la tente,
  placé avec elle (`placeModel`, paramètre `inside`).
- `src/assets/3d/tex/` : textures de sol (ambientCG, CC0) en 1024 px, une par habitat : couleur (`nom.webp`), relief
  (`nom-n.webp`) et `nom-r.webp` (R = occlusion, G = rugosité) ; les murs en 512 px. Sur téléphone ou petit processeur,
  le jeu les réduit à 512 px au chargement. `src/render3d/grounds.js` casse la répétition (la texture mêlée à une copie
  tournée et agrandie selon un bruit, teinte qui varie doucement), fond les bords des allées dans la pelouse, ombre le
  pied des murs et sème de petits détails selon l'habitat (touffes d'herbe, cailloux, braises, plaques de neige).
  L'enclos de lave est de la roche volcanique sombre (texture du basalte) où la lave ne coule que dans des rigoles
  sinueuses et quelques mares, creusées dans la roche bosselée (`lavaChannels` : un bruit déformé dessine les chemins,
  la lave y coule et rougeoie).
  Les autres enclos secs ont aussi leur relief et leur caractère (`src/render3d/terrain.js`, table `RELIEF`) : le sol
  est découpé en carreaux de 25 cm (`reliefGeometry`) que le shader soulève ou creuse selon l'habitat, en s'effaçant
  contre les murs, et un second aspect s'y mêle selon le même bruit : forêt bosselée et tapis de mousse, cimetière à
  l'herbe sèche, sol sombre avec flaques luisantes, congères et plaques de glace lisse, toundra où la terre perce sous
  la neige, sommet enneigé aux crêtes rocheuses, dunes de cendre, colonnes de basalte hexagonales, ruines envahies
  d'herbe, roche du cristal parcourue de veines lumineuses. Les petits détails (touffes, cailloux) suivent le relief.
- `labyrinth.glb.json` : le labyrinthe du minotaure (`models/labyrinth/labyrinthe_minotaure_complexe.glb`, modelé par
  l'auteur du jeu), 9 × 8 cellules de 2,15 m, mis à 0,964 pour tenir sur 8 × 7 cases. Ses nœuds vides
  (`Entree_Visiteurs`, `Sortie_Visiteurs`, `Entree_Minotaure`, `Attente_Minotaure`, `Minotaure_Embuscade`,
  `Public_Embuscade`, `Minotaure_Final`, `Public_Final`) sont repris dans `src/config/labyrinth.js`. Le jeu en fait un
  labyrinthe de haies : une haie de buis taillée de 2,65 m (on ne voit pas par-dessus), construite d'un seul tenant
  à partir de son plan (`hedgeGeometry`, `src/render3d/labyrinth3d.js`) puis bosselée comme une taille à la main
  (`clip`), plus claire par plaques et sur le dessus, hérissée de touffes de feuilles (`hedgeSprigs`,
  `tex/maze-hedge-sprig.webp`), les murs de pierre du modèle cachés ; ses
  dalles deviennent une allée de gravier ; ses grilles de fer restent. Tout autour du couloir du minotaure (le mur qui le sépare du
  labyrinthe, son mur nord avec sa porte, ses deux bouts), les murs sont en pierre, plus solides (`mazeWalls`,
  `stoneGeometry` : pierres irrégulières `tex/maze-wall*`, décalées face par face pour que deux murs
  parallèles ne montrent pas les mêmes pierres, nuancées par plaques comme les sols (`antiTile`), piliers de part et d'autre des grilles et de la porte, couvertines sur le dessus) ; les haies qui y
  arrivent s'arrêtent contre la pierre. La texture de la
  haie (`tex/maze-hedge*`) est composée par `python3 scripts/3d/hedge-texture.py` à partir de vraies feuilles
  photographiées (ambientCG LeafSet022 et LeafSet024) : des milliers, tournées et empilées en profondeur, avec leur
  relief, les creux sombres entre elles ; le gravier vient aussi d'ambientCG. Refait par
  `npx @gltf-transform/cli optimize … --compress quantize --simplify false --join false --flatten false --instance
  false --palette false --prune false`, puis `glb-to-json.mjs`.
- Les personnes ne sont pas dans `models/` (trop lourdes) : les originaux sont les dossiers glTF « Individual
  Characters » des packs [Ultimate Modular Men](https://quaternius.com/packs/ultimatemodularcharacters.html)
  et [Ultimate Modular Women](https://quaternius.com/packs/ultimatemodularwomen.html).

- `zipline.glb.json` : la tyrolienne du dragon (`models/zipline/tyrolienne_du_dragon_textures_realistes.glb`,
  emballé tel quel par `scripts/3d/glb-to-json.mjs`). Le jeu en prend `Tour_Depart`, `Plateforme_Arrivee`, `Chariot`
  (avec `Galet_1`, `Galet_2`, `Suspente`, `Harnais`), et vérifie `Ancrage_Depart` / `Ancrage_Arrivee` ; il refait le câble
  (`Cable_Fixe` n'est pas affiché) et ignore `Trajet_00`…`Trajet_16`, `Embarquement`, `Debarquement` (montage
  d'origine). La tour est un seul maillage : le jeu le découpe en pièces et les trie par hauteur (sous 1,80 m : socle,
  1ʳᵉ volée et palier ; de 1,80 à 5,41 m : la section répétée, 2ᵉ et 3ᵉ volées avec leurs paliers et les pierres ; au-dessus :
  dernière volée, plancher, portique). Le noyau de pierre (un bloc de 7 m caché derrière les pierres) est étiré.
  Si on change le modèle, garder ces repères ou mettre à jour `ZIPLINE_MODEL` (`src/sim/zipline.js`).

## Crédits

- Monstres (dragonnet, kraken, spectre, golem, yéti), stands, Fabrique à Monstres, incubateur, base d'expédition :
  modèles 3D du projet (`models/`).
- Décorations d'enclos : modèles 3D de [Poly Haven](https://polyhaven.com) (licence CC0), ou fabriqués dans
  `scripts/render-model/decor.html`.
- Tyrolienne du dragon : modèle 3D fait pour le projet (`models/zipline/`).
- Mobilier et arbres du parc (`src/assets/3d/props.glb.json`) : portail `large_iron_gate`, sapins `fir_sapling` et
  `pine_sapling_small`, banc `painted_wooden_bench`, lampadaire `street_lamp_01`, poubelle `metal_trash_can`,
  arbuste `shrub_03`, pot `potted_plant_02`, jardinière `planter_box_01`, de [Poly Haven](https://polyhaven.com)
  (licence CC0), allégés avec gltf-transform.
- Sols : textures photo de [ambientCG](https://ambientcg.com) (licence CC0) — pelouse Grass004, allées PavingStones070, enclos Lava003, Tiles093, Ground068, Snow013, Ground110, Ground111, Ground071, PavingStones138, Rock012, Snow015, Snow008A ; abri du kraken : roche Rock022 ; ponts : planches Planks040, bois Wood049 ; labyrinthe : gravier Gravel023, pierres du mur du minotaure Bricks100, et la haie composée par `scripts/3d/hedge-texture.py` avec les feuilles photographiées LeafSet022 et LeafSet024.
- Visiteurs et gardiens : packs « Ultimate Modular Men / Women » de [Quaternius](https://quaternius.com) (licence CC0).
- Voitures du parking : « [Cars Pack](https://quaternius.com/packs/cars.html) » de Quaternius (licence CC0),
  originaux dans `models/cars/`.
- Barrière et guérite du parking : modèles faits pour le projet (`models/parking/barriere_parking_musee.glb`, avec ses
  animations « Ouverture » et « Fermeture », et `models/parking/guerite_musee_amenagee.glb`), allégés avec
  gltf-transform en `parking-barrier.glb.json` et `parking-booth.glb.json` (garder `--prune false` pour le repère
  `Position_Gardien`).
- Distributeur de billets : modèle fourni pour le projet (`models/parking/ATM.fbx` et ses textures), refait en
  `src/assets/3d/atm.glb.json` par `scripts/3d/atm-to-glb.cjs` (textures 512 px).
- Bibliothèques : [three.js](https://threejs.org) (3D) et [Phaser](https://phaser.io) (boucle de jeu), licence MIT.
- `docs/` : document de conception et plan de construction.

## Modèles 3D : défauts connus

- **Golem** (`models/golem.glb`) :
  - *Walk* est animée à l'envers (le pied d'appui avance) : la vue 3D la joue à l'envers, ce qui donne une vraie
    marche sans glissement (vitesse 0,45 case / s, mesurée sur la foulée).
  - *GroundSlam* : les poings s'arrêtent à environ 0,4 unité au-dessus du sol (hauteur des genoux) ; les effets
    d'impact sont placés au sol, sous les poings. À corriger dans le fichier 3D (accroupissement plus profond).
  - *ChestBeat* : les poings ne touchent pas le torse (ils restent écartés, à 0,93 unité contre 0,96 au repos). À
    corriger dans le fichier 3D.
  - *Turn Left / Turn Right* ne sont pas utilisés : la vue 3D tourne le modèle vers sa direction.
- **Yéti** (`models/yeti.glb`) :
  - Les mains sont **soudées aux cuisses** dans le maillage, et des sommets des flancs suivent les bras : bras levés
    (*Stretch*, *Happy*, *Threat*…), une membrane de peau se forme sous les aisselles. La correction est à faire dans
    le fichier 3D : séparer les mains des cuisses et revoir les poids des aisselles.
  - *Turn Left / Turn Right* ne sont pas utilisés : la vue 3D tourne le modèle vers sa direction.
  - Sa fourrure en coques (*shell fur*), qui était cuite dans les anciennes images 2D, n'existe pas (encore) en 3D.
