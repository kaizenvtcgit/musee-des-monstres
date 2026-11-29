# Plateforme de nourrissage du kraken — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** une plateforme 4 × 2 posée au bord d'un bassin, sur laquelle les visiteurs montent, et où un spectacle de nourrissage du kraken a lieu tout seul toutes les 3 minutes (treuil, chaîne, panier, kraken qui remonte), qui nourrit vraiment le kraken.

**Architecture:** nouveau type de bâtiment `feedingPlatform` (dans `builder.buildings`, cases occupées + marqueur `tile.platform`). Toute la géométrie de la grille (cases, porte, pied, cases d'eau, point du panier) et l'horaire du spectacle sont dans `src/sim/feeding.js`, en logique pure. La marche en hauteur reprend le principe des ponts : un marqueur de case, `canStep`, et une hauteur calculée selon la position exacte. La chronologie visuelle (`src/render/feedingshow.js`) est pure elle aussi. Le rendu (`src/render3d/feeding3d.js`) assemble les modèles de l'utilisateur et les anime d'après cette chronologie.

**Tech Stack:** JavaScript ES modules, Vite, three.js, Vitest, `@gltf-transform` (dans un dossier temporaire, seulement pour le script de conversion).

**Spec:** `docs/superpowers/specs/2026-11-29-plateforme-nourrissage-kraken-design.md`

## Global Constraints
- Réglages dans `src/config/balance.js` : `feedingShowCost: 2000`, `feedingShowEverySec: 180`, `feedingShowWarnSec: 30`, `feedingShowSec: 25`, `feedingShowFeedAt: 13` (secondes après le début : le kraken attrape le panier), `feedingShowRadius: 12` (cases), `feedingShowAttract: 0.7`, `feedingShowSatisfaction: 0.3`, `feedingDeckViewBonus: 0.15` (multiplicateur, comme `bridgeViewBonus`), `feedingDeckHeight: 1.035` (m, plancher 0,87 × 1,19), `feedingStairDepth: 0.43` (tuile : longueur des marches 1,07 m / 2,5 m). Coût du repas : `BALANCE.feedCost` (20 €) par kraken.
- Modèle agrandi uniformément × 1,19 (toutes les pièces). Décalage du décor dans l'empreinte : +0,43 m vers l'eau (le bas des marches tombe sur le bord arrière).
- Textes en français dans `src/i18n/fr.js` (le test `tests/sim/i18n-coverage.test.js` vérifie les clés).
- Pas de décodeur WebAssembly dans le jeu : glb ordinaire, emballé en `.glb.json` (`scripts/3d/glb-to-json.mjs`).
- Garder les fins de ligne existantes (CRLF) des fichiers modifiés. Ne pas toucher aux autres modifications non commitées du dépôt (il y en a beaucoup). Ne committer que les fichiers de la tâche ; pas de push.

## Repère de la plateforme (à utiliser partout)
Dans son propre repère, la plateforme « regarde » +y (le bassin est en +y), comme `facing.js` (rot 0 = +y ; `turnOffset(dx, dy, rot)` passe au monde). L'ancre `(tx, ty)` est la case cliquée = case locale (0, 0).
- **Cases** : dx ∈ {−2, −1, 0, 1}, dy ∈ {−1, 0}. Rangée avant dy = 0 (contre l'eau), rangée arrière dy = −1 (escaliers).
- **Porte** (escalier public) : locale (−1, −1). **Pied** (allée devant la porte) : (−1, −2). Direction porte → pied : (0, −1).
- **Bassin** : les 4 cases (dx, 1) doivent être un même enclos d'eau. **Sous le ponton** : (1, 1) et (1, 2), du même enclos, sans pont, sans abri, sans décoration.
- **Point du panier** (où pend la chaîne, en tuiles locales) : `BASKET_LOCAL = { dx: 0.99, dy: 2.08 }`. Le centre du modèle est en locale (−0.5, −0.5).

## Review Focus
- Bassin qui fusionne avec un autre, ou démoli : la plateforme reste. Son enclos se retrouve par la case (0, 1) à chaque fois, jamais par un identifiant gardé. Si le bassin est démoli, il n'y a plus de spectacle et la fiche dit pourquoi (test dans la tâche 4).
- Visiteur sur la plateforme quand elle est démolie : il est reposé au pied, sans rester coincé sur l'herbe (test dans la tâche 3).
- Partie sauvegardée en plein spectacle puis rechargée : pas de spectacle « bloqué », pas de visiteur qui regarde éternellement (test dans la tâche 4).
- Kraken réfugié dans son abri ou évadé au moment du spectacle : pas de repas et pas de facture pour lui (test dans la tâche 4).
- Visiteur qui longe l'allée devant la porte sans monter : il reste au sol (hauteur 0 hors des cases de la plateforme ; test dans la tâche 3).

---

### Task 1: Modèles 3D réunis en un fichier

**Files:**
- Create: `models/feeding/` (copie des six .glb de `C:\Users\Ju\Downloads\nourrisage kraken\` : `kraken_decor_fixe.glb`, `kraken_bati_treuil.glb`, `kraken_manivelles_tambour.glb`, `kraken_chaine_metal.glb`, `kraken_panier_metal.glb`, `kraken_poissons.glb`), `scripts/3d/feeding-to-glb.mjs`, `src/assets/3d/feeding.glb.json`
- Modify: `README.md` (une ligne dans le tableau des commandes, comme `atm-to-glb.cjs`)

**Interfaces — Produces:** `feeding.glb.json` dont la scène a six nœuds racines, nommés `Decor`, `Bati`, `Treuil`, `Chaine`, `Panier`, `Poissons`. Les nœuds d'origine sont gardés dessous avec leurs noms (`Tambour`, `Manivelle_Gauche`, `Manivelle_Droite`, `Poulie_Mobile`, `Ancrage_Tambour`, `Sortie_Chaine`, `Chaine_Suspendue`, `Chaine_Tambour`, `Panier`, `Poissons`, `Poisson_01..03`). Aucune transformation n'est appliquée : l'assemblage se fait au rendu.

- [ ] **Step 1 :** écrire `scripts/3d/feeding-to-glb.mjs` (en tête : à quoi il sert et comment le lancer, comme `lectern-to-glb.mjs`). Il lit les six fichiers avec `@gltf-transform/core` (`NodeIO`), fusionne leurs scènes sous six nœuds racines (noms ci-dessus), fusionne les matériaux de même nom (`Chêne 0`, `Fer noir`, `Laiton`…), puis écrit `out.glb`.
- [ ] **Step 2 :** lancer dans un dossier temporaire (`npm i @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/cli@4`), puis `npx @gltf-transform/cli optimize out.glb src/assets/3d/feeding.glb --compress quantize --simplify false --texture-compress false`, puis `node scripts/3d/glb-to-json.mjs src/assets/3d/feeding.glb`.
  Attendu : `feeding.glb.json` < 1,5 Mo, et le `inspect` (lister les nœuds du JSON) montre les six racines et `Sortie_Chaine` à (0 ; 1,42 ; 1,0).
- [ ] **Step 3 :** commit (`models/feeding`, script, `.glb.json`, README).

### Task 2: Pose de la plateforme (simulation)

**Files:**
- Create: `src/sim/feeding.js`, `tests/sim/feeding.test.js`
- Modify: `src/config/balance.js` (toutes les valeurs des Global Constraints), `src/sim/grid.js` (champs `platform: null`, `door: null` dans chaque case), `src/sim/build.js` (BUILDING_DEFS, placeBuilding, demolish, `onPlatformRemoved`), `src/sim/save.js` (chargement)

**Interfaces — Produces (`src/sim/feeding.js`) :**
- `platformLayout(tx, ty, rot) -> { tiles: [{tx,ty}] (8), front: [{tx,ty}] (4), back: [...] (4), door: {tx,ty}, foot: {tx,ty}, doorDir: {dx,dy}, water: [{tx,ty}] (4), pontoon: [{tx,ty}] (2), basket: {x,y}, rect: {x0,y0,x1,y1} }` (en coordonnées du monde, avec le repère ci-dessus).
- `checkPlatform(builder, tx, ty, rot) -> { ok: true, layout, enclosureId } | { ok: false, reason, bad: [{tx,ty}] }`. Raisons, dans cet ordre : `outOfBounds`, `occupied` (une des 8 cases n'est pas `grid.isFree`), `platformNoBasin` (les 4 cases `water` ne sont pas un même enclos dont `HABITAT_FAMILY[habitat] === 'water'`), `platformTaken` (une autre `feedingPlatform` sert déjà cet enclos), `platformShallow` (une case `pontoon` hors de l'enclos, ou avec pont, abri ou décoration), `platformNoPath` (le pied n'est pas `grid.isPath`, ou il est occupé).
- `autoPlatformRot(builder, tx, ty) -> 0..3 | null` : le premier rot (0, 1, 2, 3) pour lequel `checkPlatform` réussit, sinon le premier pour lequel seule la raison `platformNoPath` reste (pour l'aperçu rouge), sinon `null`.
- `platformEnclosure(builder, b) -> enclosure | null` : l'enclos sous la case locale (0, 1).
- `placeBuilding('feedingPlatform', tx, ty, { rot })` : sans `rot`, utilise `autoPlatformRot`. Le bâtiment créé est `{ id: 'feedingPlatform<N>', type, x0, y0, x1, y1 (= layout.rect), price, fixed: false, rot, nextShowIn: BALANCE.feedingShowEverySec, showT: null, lastSpectators: 0, status: 'ok' }`. Il remplit les 8 cases (occupant), y met `tile.platform = id`, et `tile.door = doorDir` sur la porte. La plateforme n'est **pas** dans `ROTATABLE_BUILDINGS` : son sens est choisi à la pose (choix noté dans la spec : « tournable si le bassin est des deux côtés » devient « R change le sens pendant la pose »).
- `demolish` sur une de ses cases : efface `platform`/`door` des 8 cases, rembourse comme un bâtiment, puis appelle `this.onPlatformRemoved(b)`.
- `deserializeWorld` : remet `platform: null, door: null` sur chaque case, puis les repose pour chaque bâtiment `feedingPlatform`. Il remet aussi `showT = null` (un spectacle en cours n'est pas repris).

- [ ] **Step 1 : tests qui échouent** (`tests/sim/feeding.test.js`, monde de test comme `tests/sim/lectern.test.js` : grille 20 × 20, allée en y = 9 (x 0..15), bassin d'eau x 2..9, y 12..15, plateforme ancrée en (5, 11), rot 0 ; ce même monde sert aux tâches 3 et 4)
  - `platformLayout(5, 11, 0)` : `tiles` couvre x 3..6, y 10..11 ; `door` (4, 10), `foot` (4, 9), `doorDir` (0, −1) ; `water` x 3..6, y 12 ; `pontoon` (6, 12), (6, 13) ; `basket` ≈ { x: 5.99, y: 13.08 }.
  - `platformLayout(…, 1)` est le même tourné d'un quart de tour (`turnOffset`), 2 × 4.
  - `checkPlatform` : ok au bon endroit, et l'argent baisse de 2 000 à la pose. Les raisons, chacune avec son monde : `occupied`, `platformNoBasin` (bassin de forêt), `platformTaken` (deuxième plateforme sur le même bassin), `platformShallow` (bassin de 1 case de profondeur sous le ponton, puis un pont dessus), `platformNoPath` (pas d'allée au pied).
  - `autoPlatformRot` donne 0 dans le monde de test, et `null` loin de tout bassin.
  - Démolir une case : les 8 cases redeviennent libres (`platform` null), remboursement `2000 * demolishRefund`.
  - Sauvegarde puis chargement (`serializeWorld`/`deserializeWorld` sur `createInitialWorld()`) : les marqueurs `platform` et `door` sont revenus, et `showT === null`.
- [ ] **Step 2 :** `npx vitest run tests/sim/feeding.test.js` → échec (module absent).
- [ ] **Step 3 :** implémenter `src/sim/feeding.js` (pose seulement), les changements de `grid.js`, `build.js`, `save.js` et `balance.js`. Ajouter dans `fr.js` les raisons `error.platformNoBasin` (« La plateforme doit longer un bassin »), `error.platformTaken` (« Ce bassin a déjà sa plateforme »), `error.platformShallow` (« Le ponton n'a pas assez d'eau devant lui »), `error.platformNoPath` (« L'escalier doit donner sur une allée »).
- [ ] **Step 4 :** `npx vitest run` → tout passe (y compris les anciens tests de grille et de sauvegarde).
- [ ] **Step 5 :** commit.

### Task 3: Marcher sur la plateforme

**Files:**
- Modify: `src/sim/grid.js` (`canStep`, `isWalkable`), `src/sim/pathfinding.js` (`findPath` : `walkable`, `findNearest`), `src/sim/feeding.js`, `src/sim/build.js` (`accessTiles`), `src/sim/visitors.js` (`arrive` : multiplicateur de vue), `src/sim/world.js` (`onPlatformRemoved`)
- Test: `tests/sim/feeding.test.js`, `tests/sim/grid.test.js`

**Interfaces — Produces:**
- `grid.canStep` : `platform` compte comme `bridge`/`tunnel` (`ca = a.bridge ?? a.tunnel ?? a.platform ?? null`). On entre sur une plateforme ou on en sort seulement entre la porte (`tile.door`) et la case `porte + door`. On ne passe jamais d'une plateforme à une autre.
- `isWalkable`, `findPath`, `findNearest` : une case `platform` est praticable (comme `bridge`).
- `platformHeightAt(builder, x, y) -> mètres` (dans `feeding.js`, x et y en tuiles, centres sur les entiers). Hors des cases d'une plateforme, 0. Sur la porte, `feedingDeckHeight * clamp((u + 0.5) / feedingStairDepth, 0, 1)`, où `u` est la distance au centre de la case dans le sens opposé à `door` (−0,5 au bord du pied). Ailleurs sur la plateforme, `feedingDeckHeight`.
- `accessTiles(enclosureId)` contient les cases de la rangée avant d'une plateforme qui touchent cet enclos.
- `arrive` d'un visiteur sur une case `platform` : `view = 1 + BALANCE.feedingDeckViewBonus`.
- `world.builder.onPlatformRemoved(b)` : qui est sur les 8 cases est reposé au pied (`pos`, `tile`, `path = null`), comme `onBridgeRemoved`.

- [ ] **Step 1 : tests qui échouent**
  - `findPath` du pied à la case (6, 11) passe par la porte (4, 10), et ne passe jamais par une autre case de la rangée arrière depuis l'allée.
  - `canStep(3, 9, 3, 10) === false` (de l'allée vers la rangée arrière hors porte), et `canStep(4, 9, 4, 10) === true`.
  - `canStep(3, 11, 3, 12) === false` (de la plateforme vers le bassin).
  - `platformHeightAt` : 0 en (4, 9) et en (4, 9.49) ; ≈ 0 en (4, 9.5) ; `feedingDeckHeight` en (4, 10) (centre de la porte, au-delà des marches) et en (6, 11) ; ≈ la moitié en (4, 9.5 + 0.215).
  - `accessTiles(bassin)` contient (3..6, 11) ; un visiteur qui arrive en (5, 11) gagne `(total / 50) * 1.15`.
  - Démolir la plateforme avec un visiteur en (5, 11) dans `createInitialWorld()` : il se retrouve au pied.
- [ ] **Step 2 :** `npx vitest run tests/sim` → échecs attendus.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** `npx vitest run` → tout passe.
- [ ] **Step 5 :** commit.

### Task 4: L'horaire du spectacle, le repas et les spectateurs (simulation)

**Files:**
- Modify: `src/sim/feeding.js`, `src/sim/world.js` (`#step` appelle `updateFeedingShows`), `src/sim/visitors.js` (cible `show`)
- Test: `tests/sim/feeding.test.js`

**Interfaces — Produces:**
- `updateFeedingShows(ctx, dt, events)` (dans `feeding.js`, appelé chaque pas par `World#step` avec `this.ctx` et `this.events` ; `ctx` doit donner `builder`, `monsters`, `wallet`, `rng` et `visitors` : ajouter `visitors` à `World.ctx` s'il n'y est pas). Pour chaque `feedingPlatform` `b` :
  - Pas de spectacle en cours : `b.nextShowIn -= dt`. Quand il passe sous `feedingShowWarnSec` (une seule fois par cycle), on regarde `showKrakens(ctx, b)`, c'est-à-dire les monstres de `platformEnclosure`, de l'espèce `kraken`, `state === 'enclosed'` et `shelter !== 'inside'`. S'il n'y en a pas : `b.status = 'noKraken'`, `b.nextShowIn = feedingShowEverySec`, rien d'autre. Sinon : `b.status = 'ok'`, l'événement `{ type: 'feedingSoon', id }`, et l'appel des visiteurs (voir plus bas).
  - À `nextShowIn <= 0` : si `ctx.wallet.money < feedCost`, alors `b.status = 'noMoney'`, l'événement `feedingCancelled`, les spectateurs sont libérés (`timer = 0`) et `nextShowIn = feedingShowEverySec`. Sinon `b.showT = 0` et l'événement `feedingStart`.
  - Pendant le spectacle : `b.showT += dt`. En passant `feedingShowFeedAt`, chaque kraken de `showKrakens` est nourri (`feed`) tant que `wallet.spend(feedCost)` réussit, puis l'événement `{ type: 'feedingFed', id, n }`. À `feedingShowSec` : chaque visiteur `watching` dont la cible est `{ kind: 'show', id }` gagne `feedingShowSatisfaction` (plafond 1) et repart. `b.lastSpectators` reçoit leur nombre, `b.showT = null`, `b.nextShowIn = feedingShowEverySec`, et l'événement `feedingEnd`.
- `showState(b) -> { phase: 'wait' | 'soon' | 'show', t, left }` (pour l'interface et le rendu).
- Visiteurs : à `feedingSoon`, chaque visiteur à moins de `feedingShowRadius` (distance euclidienne en tuiles), avec `ctx.rng() < feedingShowAttract`, reçoit `v.showCall = id`. Un visiteur `walking` part tout de suite, avec la cible `{ kind: 'show', id, tile }` (`tile` tirée parmi `layout.front`) et `path = null`. Un visiteur `watching`/`shopping` part quand il redevient `walking`, si le spectacle n'est pas fini. À l'arrivée : `state = 'watching'`, et `timer` = le temps jusqu'à la fin du spectacle (`nextShowIn + feedingShowSec`, ou `feedingShowSec - showT`) + 1 s. Un visiteur qui arrive après la fin ne regarde pas : il oublie `showCall`.

- [ ] **Step 1 : tests qui échouent** (avancer le temps par `updateFeedingShows(ctx, 0.1, events)` en boucle)
  - Sans kraken : pas d'événement `feedingSoon`, `status === 'noKraken'`, `nextShowIn` revient à 180.
  - Avec un kraken affamé (`hunger: 80`) : `feedingSoon` à 150 s, `feedingStart` à 180 s, faim 0 et argent −20 à 180 + 13 s, `feedingEnd` à 180 + 25 s.
  - Kraken `shelter: 'inside'` : il n'est pas nourri ni compté.
  - Deux krakens et 25 € : un seul nourri. 10 € au moment du début : `feedingCancelled`, `status === 'noMoney'`.
  - Un visiteur à 5 cases, `rng` forcé à 0 : il va sur une case de `front`, regarde, puis gagne +0,3 à la fin, et `lastSpectators === 1`. Un visiteur à 20 cases ne vient pas.
  - Bassin démoli (le kraken déplacé ailleurs) : `platformEnclosure` est null, `status === 'noKraken'`, aucune erreur.
  - Sauvegarde pendant `showT = 10`, puis chargement : `showT === null`, les visiteurs `show` repartent (leur `timer` ne dépasse pas `feedingShowSec`).
- [ ] **Step 2 :** `npx vitest run tests/sim/feeding.test.js` → échecs.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** `npx vitest run` → tout passe.
- [ ] **Step 5 :** commit.

### Task 5: La chronologie du spectacle (rendu, logique pure)

**Files:**
- Create: `src/render/feedingshow.js`, `tests/render/feedingshow.test.js`

**Interfaces — Produces:** `showPose(t, drop) -> { chainLen, basketY, crankAngle, fish: boolean, keeper: boolean, krakenGoal: boolean, krakenSurface: boolean, wiggle: boolean }`. `t` est le temps du spectacle (s, `b.showT`), ou `null` s'il n'y a pas de spectacle. `drop` est la descente, en mètres, de `Sortie_Chaine` jusqu'à la surface de l'eau.
Phases (les secondes s'additionnent jusqu'à `feedingShowSec` = 25) : `0–1` le soigneur apparaît ; `1–7` descente ; `7–10` attente, le kraken arrive ; `10–13` `wiggle` ; à 13 les poissons disparaissent (= `feedingShowFeedAt`) ; `13–19` remontée ; `19–25` le soigneur reste, puis disparaît à 25.
- `chainLen` : 0,3 m au repos, puis linéaire jusqu'à `drop` en fin de descente, et pareil en sens inverse pendant la remontée. `basketY = -chainLen`.
- `crankAngle` : `chainLen / 0.18` rad (rayon du tambour 0,18 m). La chaîne s'enroule vraiment, et le sens s'inverse tout seul à la remontée.
- `krakenGoal` vaut vrai de 1 à 16 s, `krakenSurface` de 1 à 19 s, `wiggle` de 10 à 13 s. `fish` vaut vrai avant 13 s. `keeper` vaut vrai de 0 à 25 s.

- [ ] **Step 1 :** tests (avec `drop = 3`) : `showPose(null)` = repos (chaîne 0,3, poissons visibles, ni soigneur ni kraken appelé) ; `t = 7` → `chainLen === 3` ; `t = 4` → `chainLen ≈ 1.65` (à mi-chemin entre 0,3 et 3) ; `t = 12.9` → `fish`, `t = 13.1` → pas `fish` ; `t = 19` → `chainLen ≈ 0.3` ; `crankAngle(19) ≈ crankAngle(0)` ; `wiggle` seulement entre 10 et 13. Au repos, le panier est de nouveau plein (rechargé hors champ).
- [ ] **Step 2 :** `npx vitest run tests/render/feedingshow.test.js` → échec.
- [ ] **Step 3 :** implémenter (`FEEDING_PHASES` exporté, valeurs ci-dessus).
- [ ] **Step 4 :** `npx vitest run` → tout passe.
- [ ] **Step 5 :** commit.

### Task 6: La plateforme en 3D, le kraken et la pose

**Files:**
- Create: `src/render3d/feeding3d.js`
- Modify: `src/render3d/park-scene.js` (construction des bâtiments ~l. 657, murets ~l. 500, `heightOf` ~l. 628, monstres ~l. 1270, personnages du spectacle), `src/render/GameScene.js` (outil `feedingPlatform` : aperçu 4 × 2 vert/rouge avec `checkPlatform`, pose, touche R qui fait tourner `tool.rot` ; le kraken va au panier), `src/render3d/visit.js` (marche à pied)

**Interfaces — Consumes:** `platformLayout`, `checkPlatform`, `autoPlatformRot`, `platformEnclosure`, `platformHeightAt`, `showState` (tâches 2–4) ; `showPose` (tâche 5).
**Produces:** `buildFeedingPlatform(template, b, layout) -> { group, update(t, drop) }` dans `feeding3d.js`.
- Assemblage (repère du décor, × 1,19 pour l'ensemble, décalé de +0,43 m vers l'eau, centré sur la locale (−0.5, −0.5), tourné par `quarterAngle(b.rot)`) : `Bati` posé sur la platine (x 3,13, y 0,88, z 4,05 du décor), avec son +Z vers l'eau ; `Treuil` sur `Ancrage_Tambour` ; `Chaine` (`Chaine_Tambour` sur l'ancrage, `Chaine_Suspendue` sous `Sortie_Chaine`, étirée en y à `chainLen`) ; `Panier` et `Poissons` au bout de la chaîne. Les poissons séparés (`Poisson_01..03`) ne servent qu'à la chute dans l'eau, à 13 s (facultatif : on peut s'en passer si ce n'est pas joli).
- `update` : `Tambour`, `Manivelle_*` et `Chaine_Tambour` tournent de `crankAngle` autour de X. `drop` = hauteur monde de `Sortie_Chaine` − niveau de l'eau du bassin.
- Murets : pas de segment de muret ni de grille du bassin sur les côtés de case entre `water` et `front` d'une plateforme. Le muret revient quand la plateforme est démolie (le tracé est refait à chaque changement de `grid.version`).
- `heightOf(p)` : si `tile.platform` sous la personne, `platformHeightAt` ; sinon comme avant.
- Soigneur du spectacle : un personnage `KEEPER_MODEL` (`Idle`) devant le treuil quand `pose.keeper`, tourné vers les manivelles.
- Kraken : pour le premier kraken `enclosed` de `platformEnclosure` pendant un spectacle, `entry.w.goal` = `layout.basket`, ramené dans les `bounds` de l'enclos, et `rest = 0`, tant que `krakenGoal`. `stepDiver(..., { surface: true })` tant que `krakenSurface`. On pousse une action `{ kind: 'wiggle' }` dans `entry.actionQueue` quand `wiggle` commence (même mécanisme que les autres clips, `GameScene.js` ~l. 182–232).
- `visit.js` : une case `platform` est praticable si l'on y entre par la porte, avec la même règle que `canStep`, point par point comme pour les rampes. La caméra monte de `platformHeightAt`.

- [ ] **Step 1 :** implémenter `feeding3d.js` et le branchement dans `park-scene.js`.
- [ ] **Step 2 :** implémenter l'outil dans `GameScene.js` (aperçu, pose, R) et le kraken.
- [ ] **Step 3 :** implémenter `visit.js`.
- [ ] **Step 4 :** `npx vitest run` → tout passe (les tests existants de `wander`, `dive` et `visit-tunnel` aussi).
- [ ] **Step 5 : vérifier dans le jeu** (`npm run dev`, `http://localhost:5180/?test`). Poser un bassin avec un kraken, une allée, puis la plateforme. Vérifier :
  - l'aperçu passe du rouge au vert, et R tourne la plateforme ;
  - les marches sont à la bonne place et donnent sur l'allée ;
  - le ponton passe au-dessus de l'eau, sans grille qui le traverse ;
  - les visiteurs montent par l'escalier, sans flotter ni s'enfoncer ;
  - le spectacle se joue en entier (pour gagner du temps, mettre `nextShowIn` à 35 dans la console) : manivelles, chaîne, panier, kraken qui remonte et agite ses tentacules, poissons qui disparaissent ;
  - la marche à pied monte sur la plateforme.
  Prendre des captures.
- [ ] **Step 6 :** commit.

### Task 7: Menu, fiche et annonces

**Files:**
- Modify: `src/render/ui.js` (FURNITURE, prix et aide, `setTool({ type: 'feedingPlatform' })`, fiche `feedingCard`, toasts), `src/i18n/fr.js`, `src/render3d/park-scene.js` (icône du menu : `thingPortrait('feedingPlatform')`, comme `lectern`)

**Interfaces — Consumes:** `showState`, `platformEnclosure`, `b.status`, `b.lastSpectators`, événements `feedingSoon` / `feedingStart` / `feedingCancelled`.

- [ ] **Step 1 :** entrée « Plateforme de nourrissage » dans le menu Mobilier, après le pupitre (prix 2 000 €). Aide : « Au bord d'un bassin, l'escalier sur une allée. Toutes les 3 minutes, un spectacle de nourrissage du kraken attire les visiteurs. » Indice de l'outil : « R pour tourner ».
- [ ] **Step 2 :** fiche au clic. Elle montre le nom, le bassin servi (ou « Plus de bassin »), le prochain spectacle (« dans 1 min 20 », « dans 12 s ! » ou « en cours »), la raison s'il n'aura pas lieu (`status` : « Pas de kraken dans le bassin », « Pas assez d'argent pour le repas ») et « Spectateurs au dernier spectacle : N ».
- [ ] **Step 3 :** toasts. `feedingSoon` → « Nourrissage du kraken dans 30 s ! » (`good`) ; `feedingCancelled` → « Nourrissage du kraken annulé : pas assez d'argent » (`error`).
- [ ] **Step 4 :** `npx vitest run` → tout passe (dont `i18n-coverage`).
- [ ] **Step 5 : vérifier dans le jeu.** Ouvrir le menu, la fiche et le toast (captures).
- [ ] **Step 6 :** commit.
