# Pupitres d'information devant les enclos — conception

## Pourquoi
Comme dans un vrai zoo, un pupitre devant l'enclos présente le monstre qui y vit : de vraies caractéristiques,
un ton sérieux avec une petite touche d'humour. Il habille l'allée et donne aux visiteurs une raison de s'arrêter.

## Ce qui est décidé (avec l'utilisateur)
- **Posé à la main** : un objet du menu Mobilier, avec un prix (150 €), comme le banc ou le distributeur.
- **Le modèle** : celui fourni par l'utilisateur (`lod0.glb`, pupitre de musée en métal sombre, CC0, tevy.dev).
- **Le ton des textes** : sérieux, de vraies caractéristiques, une petite touche d'humour (surtout dans l'anecdote).

## Mes choix (à corriger si besoin)
- **Où** : sur une case d'herbe libre qui touche un côté d'un enclos **et** une allée (sinon case rouge,
  raison « Le pupitre doit toucher un enclos et une allée »). Il se tourne tout seul vers l'allée et peut être
  tourné comme les autres meubles. Il présente l'enclos qu'il touche (le premier trouvé s'il en touche deux).
- **En 3D** : le modèle fourni, et sur son plateau incliné une affiche dessinée par le jeu (canvas) : bande de la
  couleur de l'habitat, nom du monstre, quelques lignes (taille, poids, régime). Enclos vide : « Bientôt ici… ».
  L'affiche change d'elle-même quand le monstre de l'enclos change.
- **Fiche au clic** : comme la fiche d'un enclos — nom, habitats, taille, poids, régime, longévité, comportement,
  « Le savais-tu ? ».
- **Visiteurs** : quand un visiteur va voir un enclos qui a un pupitre, une fois sur deux il choisit la case
  d'allée devant le pupitre. S'il regarde l'enclos depuis une case qui touche un pupitre de cet enclos, il le lit :
  satisfaction +0,05 et il reste 25 % plus longtemps. Réglages dans `balance.js` (`lecternCost`,
  `lecternSatisfaction`, `lecternWatch`, `lecternPreference`).

## Approches envisagées
- **A. Pupitre dessiné par le code** (comme le pont) : cohérent, mais l'utilisateur a fourni un modèle.
- **B. Modèle 3D** — retenu, avec le modèle de l'utilisateur. Il est compressé (meshopt + textures KTX2), ce que
  le jeu ne lit pas sans décodeur WebAssembly (exclu exprès, voir `scripts/3d/glb-to-json.mjs`). Il est donc
  converti une fois en .glb ordinaire (géométrie décodée, textures PNG puis WebP) par un script
  `scripts/3d/lectern-to-glb.mjs`, puis emballé en `src/assets/3d/lectern.glb.json`. Le fichier source va dans
  `models/lectern/lod0.glb`.

## Construction
- `src/sim/lectern.js` : quel enclos un pupitre présente, si une case convient, si un visiteur le lit.
- `src/sim/build.js` : nouveau type de bâtiment `lectern` (1 case, tournable, règle de placement).
- `src/sim/visitors.js` : choix de la case devant le pupitre, bonus de lecture.
- `src/config/species.js` : rien ; les textes des fiches sont dans `src/i18n/fr.js` (`lectern.<espèce>.*`).
- `src/render3d/lectern3d.js` : charge le modèle, pose l'affiche (canvas) sur le plateau ; appelé depuis
  `park-scene.js` (construction, clic).
- `src/render/ui.js` : entrée dans le menu Mobilier, fiche au clic.
- Tests Vitest : placement (touche un enclos et une allée), enclos présenté, bonus du visiteur, sauvegarde.

## Hors sujet
- Pas de pose automatique, pas de textes écrits par le joueur, pas de nouvelle espèce.

## Textes des fiches (proposés)
- **Dragonnet** — 1,2 m (queue comprise), 2 m d'envergure, 35 kg. Carnivore : petits reptiles, poissons des lacs
  chauds ; avale des pierres volcaniques qui l'aident à digérer. Vit 80 ans. Territorial, il crache des flammes
  jusqu'à 3 m quand il se sent menacé. *Le savais-tu ?* Ses écailles supportent 1 200 °C. Ses soigneurs, non :
  merci de ne pas l'énerver.
- **Kraken de poche** — 2,5 m tentacules déployés, 60 kg. Crabes, poissons et coquillages, qu'il ouvre avec ses
  ventouses. Vit 40 ans. Curieux et très intelligent, il change de couleur selon son humeur. *Le savais-tu ?* Il a
  trois cœurs, et un vrai talent pour l'évasion : son bassin a un couvercle vissé.
- **Spectre** — 1,7 m (variable), moins de 100 g. Se nourrit de la lumière des bougies et de l'électricité des
  orages. Âge inconnu : le plus vieux connu aurait 300 ans. Nocturne et timide, il traverse les murs.
  *Le savais-tu ?* Il traverse les murs, mais jamais sans frapper.
- **Golem de mousse** — 2,4 m, 1,8 tonne. Eau de pluie et sels minéraux, absorbés par sa mousse. Vit plusieurs
  siècles. Placide, il peut rester immobile des semaines. *Le savais-tu ?* Des oiseaux nichent sur ses épaules :
  il évite de hausser les épaules.
- **Yéti** — 2,3 m, 250 kg. Omnivore : lichens, baies, poissons des torrents glacés. Vit 70 ans. Sociable, il
  aime la compagnie des visiteurs. *Le savais-tu ?* Sa fourrure le protège jusqu'à −50 °C ; en été, il fait la
  sieste dans la neige.

## Ajout : sur les allées (demandé ensuite par l'utilisateur)
Le distributeur et le pupitre se posent aussi **sur une case d'allée**, sans la bloquer (`src/sim/pathfurniture.js`) :
ils ne prennent pas la case (`onPath: true`, pas d'occupant), se rangent à son bord (dos au côté qui n'est pas de
l'allée ; le pupitre dos à l'enclos qu'il longe) et les visiteurs passent devant. Le pupitre sur l'allée doit
longer un enclos ; on le lit depuis sa case et les cases qui la touchent. Démolir la case l'enlève d'abord.
