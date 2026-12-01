# Petit Train du Musée — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** une gare, une boucle tracée case par case et des points d'observation. Une rame (locomotive et deux wagons
sur pneus, plus un conducteur animé) emmène des visiteurs faire le tour des enclos. La satisfaction de chaque passager
dépend de ce qu'il a vu, et le circuit se recharge tel quel après une sauvegarde.

**Architecture:** la simulation reste en logique pure, sans three.js.
- `src/sim/train-model.js` : les mesures des modèles.
- `src/sim/train-track.js` : la gare sur la grille, la validation du tracé et la courbe continue.
- `src/sim/train.js` : la pose et l'état du circuit, la marche de la rame, les passagers et le conducteur.
- La grille reçoit un marqueur `tile.track`, posé à partir de la liste des cases du circuit (comme `markZipline`).
- Les visiteurs ont une nouvelle cible, `train`, et deux nouveaux états, `queuing` et `riding`.
- Le rendu, `src/render3d/train3d.js` (comme `zipline3d.js`), assemble la gare, la bande de voie, la rame, les
  passagers assis et le conducteur, d'après l'état de la simulation.

**Tech Stack:** JavaScript ES modules, Vite, three.js 0.169, Vitest 2.1, `@gltf-transform/cli` (lancé par `npx`
dans le dossier temporaire, seulement pour alléger les modèles).

**Spec:** `docs/superpowers/specs/2026-12-01-petit-train-design.md`

## Global Constraints
- Une case = 2,5 m (`T` / `ZIP_T`). Les positions de la simulation sont en cases (x = tx, y = ty au centre d'une case),
  les longueurs de la courbe en mètres.
- **Une seule gare et une seule rame** en V1. `SAVE_VERSION` reste à 1 : une sauvegarde sans `builder.trains` se
  charge sans circuit.
- Les réglages vont dans `src/config/balance.js`, avec ces valeurs de départ : `trainStationCost: 4000`,
  `trainTrackCost: 25`, `trainViewpointCost: 150`, `trainTicketPrice: 8`, `trainQueueMax: 12`, `trainMaxWaitSec: 25`,
  `trainBoardSec: 1.2` (par passager, à la montée comme à la descente), `trainDoorSec: 1.5`, `trainSpeed: 3`,
  `trainCurveSpeed: 1.5`, `trainViewSpeed: 0.7` (m/s), `trainAccel: 0.8` (m/s², en accélération comme au freinage),
  `trainCrossingLookAhead: 6` (m), `trainViewRadius: 3` (cases), `trainSeenMinSec: 2`, `trainSatisfaction: 0.5`,
  `trainSeenCap: 40` (le total vu qui donne toute la satisfaction), `trainBoredomPerSec: 0.004`,
  `trainDangerRadius: 4` (cases), `trainScare: 0.15`, `trainStatsKept: 5` (derniers tours affichés).
- **Règles du tracé**, avec leurs raisons (clés `reason`) :
  - `trackNotFree` : la case n'est ni de l'herbe libre ni une allée nue (enclos, bâtiment, pont, tunnel, plateforme,
    mobilier d'allée, case de la gare).
  - `trackCrossesItself`
  - `trackCornerTooTight` : la 4ᵉ case d'un virage est un enclos ou un bâtiment.
  - `trackBendsTooClose` : deux virages sur des cases voisines. Un virage va du centre de la case d'avant au centre de
    la case d'après, donc il faut au moins une case droite entre deux virages.
  - `trackNotFromEnd` : le tronçon ne part pas du bout libre.
  - `trackBusy` : la rame n'est pas à quai.
  - `trackClosed` : la boucle est déjà fermée.
  - `noStation`
  - `hasStation`
  - `viewpointNotStraight`
  - `viewpointNoEnclosure`
- **Textes** en français dans `src/i18n/fr.js`. Le test `tests/sim/i18n-coverage.test.js` vérifie que chaque raison a
  son texte (`reason.<clé>`).
- Pas de décodeur WebAssembly dans le jeu : glb ordinaire, emballé en `.glb.json` (`scripts/3d/glb-to-json.mjs`).
- Garder les fins de ligne existantes des fichiers modifiés. Ne committer que les fichiers de la tâche, sans push.
  `models/blender/` (non suivi) n'est pas à nous : on n'y touche pas.

## Repère de la gare (à utiliser partout)
Dans son propre repère, la gare a son **quai le long de la rangée locale dy = 0**, et le train y roule vers **+x
local**. `rot` (0 à 3 quarts de tour, comme `facing.js` `turnOffset(dx, dy, rot)`) passe au monde. L'ancre `(x0, y0)`
est la case cliquée, qui est la case locale (0, 0).
- **Empreinte** : dx ∈ [0, W−1] et dy ∈ [−(D−1), 0], avec `W = STATION.w` et `D = STATION.d`, mesurés à la tâche 1
  (attendu : 4 × 3).
- **Quai** : les cases (dx, 0), pour dx de 0 à W−1, dans l'ordre de marche. **Sortie** : (W, 0), la première case du
  tracé. **Entrée** : (−1, 0), la dernière case du tracé ; on y arrive en allant vers +x local.
- **Côté visiteurs** : la rangée dy = −(D−1). Sa case d'accès est (1, −D) ; elle doit être une allée (même règle que
  `touchesPath`). Les points d'embarquement sont du côté −y local de la rame, donc côté quai.
- **Arrêt à quai** : la rame s'arrête quand l'essieu avant de la locomotive est à `STATION.stopS` mètres du début du
  quai (mesuré à la tâche 1, pour que la rame tienne sur le quai).

## Review Focus
- **Enclos agrandi ou posé sur la 4ᵉ case d'un virage déjà tracé** : la pose est refusée pendant un tour
  (`trackBusy`). Rame à quai, elle est acceptée, et le circuit passe à « impraticable » avec la case fautive. Rien ne
  plante et aucun visiteur ne reste « dans le train » (test à la tâche 3).
- **Allée tracée sur une case de voie, ou voie tracée sur une allée** : la case devient un passage à niveau. Elle reste
  marchable, et `findPath` la traverse (test à la tâche 3).
- **Sauvegarde en plein tour, rechargée** : la rame reprend au même `s`, les passagers sont toujours `riding`, et
  personne ne reste coincé si la gare a disparu entre-temps (test à la tâche 7).
- **Visiteur supprimé** (parti, ou partie rechargée sans lui) alors que son id est dans `run.passengers` ou dans la
  file : il est ignoré, sans erreur (test à la tâche 5).
- **Gare démolie pendant que des visiteurs font la queue** : ils reprennent leur visite et personne ne garde la cible
  `train` (test à la tâche 5).

---

### Task 1: Les modèles, allégés et mesurés

**Files:**
- Create : `models/train/gare_du_petit_train.glb`, `models/train/petit_train_du_musee.glb` et
  `models/train/conducteur_ferroviaire.glb`, copiés depuis `C:\Users\Ju\Downloads\` (`gare_du_petit_train.glb`,
  `petit_train_du_musee.glb`, `conducteur_ferroviaire_anime (6).glb`).
- Create : `src/assets/3d/train-station.glb.json`, `src/assets/3d/train.glb.json`, `src/assets/3d/train-driver.glb.json`.
- Create : `scripts/3d/measure-train.mjs` et `src/sim/train-model.js`.
- Modify : `README.md`, une ligne par commande, comme pour les autres scripts 3D.
- Test : `tests/sim/train-model.test.js`.

**Interfaces:**
- Produces, dans `src/sim/train-model.js` (les valeurs sont recopiées depuis la sortie de `measure-train.mjs`) :
  - `STATION = { w, d, scale, stopS }`
  - `VEHICLES = [{ name: 'Locomotive'|'Wagon_01'|'Wagon_02', front, rear, axleFront, axleRear, doors: { quay: '<nom
    du clip>' }, board: { x, z }, seats: [{ x, y, z }] }]` : distances en m le long de la rame, depuis l'essieu avant
    de la locomotive (positif vers l'arrière).
  - `WHEEL_RADIUS` et `WHEELBASE_LOCO` (m).
  - `DRIVER = { enterSec, exitSec, hornSec, walkSpeed, seat: { x, y, z }, door: { x, z } }` : en m, dans le repère de
    la locomotive. `walkSpeed` en m/s, d'après la foulée de `Walk`.
  - `SEATS_TOTAL` : la somme des places des wagons. La cabine de la locomotive est réservée au conducteur.

- [ ] **Step 1 : alléger et convertir.** Dans le dossier temporaire :
  - `npx @gltf-transform/cli optimize <train> train.glb --simplify true --simplify-ratio 0.25 --compress quantize`.
    Vérifier que les noms des nœuds `Roue_*`, `Direction_*`, `Attelage_*`, `Embarquement_*` et `*_Porte_*`, ainsi
    que les 6 clips, sont toujours là.
  - `npx @gltf-transform/cli optimize <conducteur> driver.glb --texture-compress webp --texture-size 1024 --compress
    quantize --simplify false`.
  - La gare : `--compress quantize` seulement.
  - Copier les fichiers en `src/assets/3d/{train,train-driver,train-station}.glb`, puis lancer
    `node scripts/3d/glb-to-json.mjs` dessus. Attendu : `train.glb.json` sous 2,5 Mo, `train-driver.glb.json` sous
    4 Mo.
- [ ] **Step 2 : écrire `scripts/3d/measure-train.mjs <train.glb> <driver.glb> <station.glb>`.** Il lit le JSON des
  .glb (sans three.js) et affiche les valeurs de `train-model.js`.
  - Positions monde des nœuds `Roue_*`, `Attelage_*`, `Embarquement_*` et de leurs véhicules.
  - Rayon des roues : la demi-hauteur des bornes du maillage `Caoutchouc`.
  - Places : les centres des banquettes du matériau `Bois des banquettes` de chaque wagon, une place tous les 0,5 m.
  - Durée de chaque clip du conducteur (le maximum des `input` de ses samplers).
  - Empreinte de la gare : `W` et `D` = l'arrondi supérieur de ses dimensions × `scale` / 2,5 ; `scale` = la plus
    grande échelle qui fait tenir le modèle dans W × D cases.
  - `stopS` : la longueur du quai moins la longueur de la rame, divisée par 2.
  - Le côté du quai, celui où les `Embarquement_*Droite/Gauche` donnent sur la voie.
- [ ] **Step 3 : écrire `tests/sim/train-model.test.js`.**
  - `VEHICLES.length === 3`.
  - Pour chaque véhicule : `rear > front` et `axleRear > axleFront`.
  - Chaque véhicule commence derrière le précédent (`VEHICLES[i].front >= VEHICLES[i-1].rear - 0.05`, les attelages
    se touchent).
  - `SEATS_TOTAL >= 4`.
  - `STATION.w * 2.5 >= VEHICLES[2].rear + 0.5`.
  - `DRIVER.enterSec > 0`.
  - Chaque `.glb.json` se décode (magic `glTF`) et contient les noms des nœuds utilisés.
- [ ] **Step 4 : lancer** `npx vitest run tests/sim/train-model.test.js`. Attendu : PASS.
- [ ] **Step 5 : commit** `Petit train : modèles allégés et mesures`.

### Task 2: La gare sur la grille et la courbe de la voie (logique pure)

**Files:**
- Create : `src/sim/train-track.js`.
- Test : `tests/sim/train-track.test.js`.

**Interfaces:**
- Consumes : `STATION` (tâche 1) et `turnOffset` (`src/sim/facing.js`).
- Produces :
  - `stationLayout({ x0, y0, rot }) → { tiles: [{tx,ty}], quay: [{tx,ty}] (ordre de marche), exit: {tx,ty},
    entry: {tx,ty}, access: {tx,ty}, queue: [{x,y}] (positions en cases, le long du côté visiteurs) }`.
  - `bendAt(prev, cur, next) → null | { inner: {tx,ty} }` : `inner = cur − (cur − prev) + (next − cur)`.
  - `checkTrace(grid, builder, train, trace) → { ok, reason?, bad?: {tx,ty} }`, avec les règles des Global
    Constraints, sur `train.tiles` suivi de `trace`. Un `trace[0]` égal au dernier tile de `train.tiles` (ou à
    `exit`, si `tiles` est vide) est ignoré.
  - `isClosed(train) → boolean` : le dernier tile est `entry`, et l'avant-dernier n'est pas aligné de façon à y entrer
    à contresens.
  - `buildCurve(train) → { length, at(s) → { x, y, dir, curvature } }`. Les coordonnées sont en cases, `dir` est un
    angle en radians dans le plan de la grille (0 = +x, π/2 = +y), et `s` est pris modulo `length`. Le point s = 0
    est le début du quai.
  - `tileAtS(curve, s) → {tx,ty}` et `sOfTile(curve, tile) → number` (le s du centre de la case).

- [ ] **Step 1 : écrire les tests.**
  - `stationLayout` avec rot 0 : `quay` va de (x0, y0) à (x0+W−1, y0) ; `exit` est (x0+W, y0) et `entry`
    (x0−1, y0). Avec rot 1, les mêmes cases tournées par `turnOffset`.
  - `checkTrace` refuse :
    - une case d'enclos (`trackNotFree`) ;
    - un virage dont la 4ᵉ case est un enclos (`trackCornerTooTight`, avec `bad` = la case du virage) ;
    - deux virages voisins (`trackBendsTooClose`) ;
    - un retour sur une case du tracé (`trackCrossesItself`) ;
    - un tronçon qui ne part pas du bout (`trackNotFromEnd`).

    Il accepte une allée nue (passage à niveau) et un virage dont la 4ᵉ case est une allée.
  - Une boucle rectangulaire de la sortie à l'entrée (gare en (10,10), rot 0) donne `isClosed === true`. Sans sa
    dernière case, `false`.
  - `buildCurve` sur cette boucle :
    - `length` = (nombre de cases droites) × 2,5 + (nombre de virages) × (π/2 × 2,5 − 2 × 2,5) + la longueur du quai ;
      autrement dit, chaque virage remplace 2 demi-cases par un quart de cercle de rayon 2,5 m.
    - `at(0)` est au début du quai, avec `dir` = la direction du quai.
    - Au milieu d'un virage, `|curvature| ≈ 1/2.5` (à 1e-6) ; sur une droite, `curvature === 0`.
    - `at(s)` est continu : écart < 0,05 case entre s et s+0,1 sur toute la boucle.
    - `tileAtS(curve, sOfTile(curve, t))` redonne t.
- [ ] **Step 2 : lancer** `npx vitest run tests/sim/train-track.test.js`. Attendu : FAIL (module absent).
- [ ] **Step 3 : implémenter `src/sim/train-track.js`.** La courbe se construit en segments : une droite d'une case
  pleine sans virage à ses bords, une demi-case de droite là où le virage voisin l'a mangée, et un arc de 90° de
  rayon 1 case centré sur `inner` pour chaque virage. `at(s)` fait une recherche dichotomique sur les longueurs
  cumulées.
- [ ] **Step 4 : lancer** les tests. Attendu : PASS.
- [ ] **Step 5 : commit** `Petit train : gare sur la grille, tracé et courbe`.

### Task 3: Pose, voie, points d'observation et état du circuit (Builder)

**Files:**
- Create : `src/sim/train.js` (partie construction).
- Modify :
  - `src/sim/grid.js` : le champ `track: null` dans chaque tile ; `isWalkable` accepte `path` + `track` (passage à
    niveau) ; une nouvelle méthode `setTrack(tx, ty, id)`.
  - `src/sim/build.js` :
    - `this.trains = new Map()` ;
    - méthodes `placeStation(tx, ty, rot)`, `extendTrack(id, trace)`, `placeViewpoint(tx, ty)` et
      `removeTrain(id)` ;
    - dans `demolish` : une case de voie avant l'allée ; une case de la gare = `removeTrain` ;
    - dans `placeEnclosure`, `placeBuilding`, `placeDecor` et `placePath` : refus `trackBusy` si la case touche le
      circuit (voie ou 4ᵉ case d'un virage) et que la rame n'est pas à quai. `placePath` sur une case de voie est
      accepté (passage à niveau).
- Test : `tests/sim/train-build.test.js`.

**Interfaces:**
- Consumes : la tâche 2 en entier.
- Produces (dans `src/sim/train.js`) :
  - `createTrain(id, station, price)`, qui renvoie l'objet du circuit : `{ id, station: {x0,y0,rot}, tiles: [], viewpoints: [], capacity:
    SEATS_TOTAL, ticketPrice: BALANCE.trainTicketPrice, price, queue: [], run: { phase: 'idle', s: 0, speed: 0,
    t: 0, passengers: [], doorsOpen: 0 }, driver: { state: 'home', t: 0, x: 0, y: 0 }, stats: [], status:
    'incomplete', bad: [] }`.
  - `markTrain(grid, train, on = true)` : `occupant` = id sur les cases de la gare, `track` = id sur `tiles`.
  - `trainStatus(builder, train, monsters) → { status: 'incomplete'|'blocked'|'suspended'|'running', bad: [{tx,ty,
    reason}] }`. Quand la boucle est fermée, ses cases sont re-vérifiées avec les règles de `checkTrace`.
  - `atQuay(train) → boolean` : `run.phase` vaut `'idle'`, `'boarding'`, `'unloading'` ou `'doors'`.
  - `builder.trainAt(tx, ty) → train | null`.

- [ ] **Step 1 : écrire les tests** (monde `rich()` comme dans `tests/sim/zipline.test.js`).
  - `placeStation` paie `trainStationCost` et marque les cases ; une deuxième gare est refusée (`hasStation`) ; sans
    allée sur `access`, elle est refusée (`stationNoPath`, à ajouter aux raisons).
  - `extendTrack` paie `trainTrackCost` par nouvelle case ; deux tronçons successifs ferment la boucle et le statut
    passe de `incomplete` à `running`.
  - Démolir une case de voie à quai la rembourse (× `demolishRefund`) et repasse en `incomplete`. Pendant un tour
    (`run.phase = 'running'`), le refus est `trackBusy` et rien ne change.
  - Une allée posée sur une case de voie : `ground === 'path'`, `track` gardé, `isWalkable` vrai, et `findPath`
    traverse la voie.
  - Un enclos posé, rame à quai, sur la 4ᵉ case d'un virage d'une boucle fermée : le statut passe à `blocked`, avec
    `bad` qui contient la case du virage et la raison `trackCornerTooTight`.
  - `placeViewpoint` est refusé sur une case de virage (`viewpointNotStraight`) et loin de tout enclos
    (`viewpointNoEnclosure`), et accepté contre un enclos. Démolir sa case de voie l'enlève.
  - Démolir une case de la gare enlève tout : la gare, la voie et les points, avec un remboursement de (gare + voie +
    points) × `demolishRefund`.
- [ ] **Step 2 : lancer.** Attendu : FAIL.
- [ ] **Step 3 : implémenter**, en suivant `placeZipline` / `removeZipline` pour la forme des retours
  (`{ ok, id }` ou `fail(reason)`).
- [ ] **Step 4 : lancer** ces tests, puis `npx vitest run` en entier : rien d'autre ne doit casser (grid, build,
  pathfinding).
- [ ] **Step 5 : commit** `Petit train : pose de la gare, de la voie et des points d'observation`.

### Task 4: La marche de la rame

**Files:**
- Modify : `src/sim/train.js` (partie marche).
- Modify : `src/sim/world.js`. Dans `#step`, `updateTrains(this.ctx, dt, this.events)`, juste avant la boucle des
  visiteurs. Le `ctx` reçoit `trains` (la Map du builder).
- Test : `tests/sim/train-run.test.js`.

**Interfaces:**
- Consumes : `buildCurve`, `trainStatus`, `atQuay`, `VEHICLES`, `DRIVER`.
- Produces :
  - `updateTrains(ctx, dt, events)`, qui fait avancer chaque circuit.
  - `run.phase` suit le cycle `'idle' → 'doors' (ouverture) → 'unloading' → 'boarding' → 'doors' (fermeture) →
    'departing' (klaxon, DRIVER.hornSec) → 'running' → (arrivée à stopS) 'idle'`. S'y ajoutent `'holding'` (arrêt en
    pleine voie : passage occupé, danger devant) et `'toStation'` (alerte, retour sans arrêt aux points).
  - `run.doorsOpen` ∈ [0, 1] (0 = fermées), qui varie en `trainDoorSec`.
  - `targetSpeed(train, curve, s, ctx) → m/s` : le minimum de `trainSpeed`, de `trainCurveSpeed` si
    `curvature ≠ 0` dans les 3 m devant, de `trainViewSpeed` sur la case d'un point d'observation ou une case voisine
    sur la voie, de 0 devant un passage occupé à moins de `trainCrossingLookAhead` m, et du freinage pour s'arrêter
    pile à `stopS` au retour.
  - `consistPose(curve, s) → [{ name, x, y, dir, wheelTurn, steer? }]` : les essieux avant et arrière de chaque
    véhicule sont placés sur la courbe à `s − axleFront` et `s − axleRear`, et le véhicule est orienté de l'un vers
    l'autre. `steer` (locomotive) = `atan(WHEELBASE_LOCO × curvature)` sous l'essieu avant, puis Ackermann pour la
    roue intérieure et la roue extérieure dans le rendu.
  - `crossingBusy(ctx, tx, ty) → boolean` : vrai si une partie de la rame (de l'avant de la locomotive à l'arrière
    du dernier wagon, plus 2 m devant) couvre la case. Dans `src/sim/visitors.js`, `canEnter` refuse d'entrer sur une
    telle case : le visiteur attend sur la case d'avant, sans replanifier. Test : un visiteur qui va traverser
    pendant que la rame est engagée reste sur sa case, puis traverse après le passage.
  - Les événements poussés dans `events` : `{ type: 'trainHorn', id }` (départ, passage occupé) et
    `{ type: 'trainDeparted' | 'trainArrived', id }`.

- [ ] **Step 1 : écrire les tests** (boucle fermée de la tâche 3, rame vide forcée au départ en mettant
  `run.phase = 'departing'`).
  - La rame fait un tour complet et revient en `idle` à `stopS` (à 0,05 m près), en un temps compris entre
    `longueur / trainSpeed` et `longueur / trainViewSpeed`.
  - Sa vitesse ne dépasse jamais `trainCurveSpeed + 1e-6` au milieu d'un virage, ni `trainViewSpeed + 1e-6` sur la
    case d'un point d'observation.
  - Un visiteur posé sur un passage à niveau 4 m devant : la rame s'arrête avant (`phase 'holding'`, l'essieu avant ne
    dépasse pas le bord de la case), un événement `trainHorn` est émis, puis la rame repart quand le visiteur s'en va.
  - `consistPose` dans un virage : chaque essieu est sur la courbe (sa distance au centre `inner` vaut 1 case ± 1e-6),
    et les wagons suivent la trace de la locomotive : `consistPose(s)[2]` à l'instant t est au même point que
    `consistPose(s')[0]` quand `s' = s − (écart des essieux)`.
  - Les portes ne sont ouvertes (`doorsOpen > 0`) qu'en `idle`, `doors`, `unloading` ou `boarding` : on le vérifie à
    chaque pas d'un tour complet.
- [ ] **Step 2 : lancer.** Attendu : FAIL.
- [ ] **Step 3 : implémenter.** On intègre `speed` vers `targetSpeed` à ± `trainAccel`, puis `s += speed × dt`. Pour
  le freinage, on anticipe chaque limite de vitesse devant (`v² = v_lim² + 2·a·d`).
- [ ] **Step 4 : lancer** ces tests, puis la suite complète.
- [ ] **Step 5 : commit** `Petit train : marche de la rame, virages, passages à niveau`.

### Task 5: Les passagers : file, embarquement, ce qu'ils voient

**Files:**
- Modify :
  - `src/sim/visitors.js` : la cible `train` dans `chooseTarget` ; les états `queuing` et `riding`, mis à part dans
    `updateVisitor` (ni marche ni ennui) ; `enclosureAppeal` est exporté.
  - `src/sim/train.js` : la file, l'embarquement, la descente, le calcul de ce qui est vu et les stats.
- Test : `tests/sim/train-riders.test.js`.

**Interfaces:**
- Consumes : la tâche 4 (phases), `enclosureAppeal` et `appeal`.
- Produces :
  - `trainOption(ctx) → { train, w } | null`. Le circuit est proposé s'il est `running`, si la file a moins de
    `trainQueueMax` personnes et si `access` est atteignable. Son poids `w = trainValue(train, ctx) + 0.5`, où
    `trainValue` est la somme des `enclosureAppeal` des enclos à moins de `trainViewRadius` cases d'une case de voie.
    Un visiteur ne le prend qu'une fois (`v.rodeTrain`).
  - L'arrivée sur `access` : `v.state = 'queuing'`, et l'id du visiteur est ajouté à `train.queue`.
  - Le passager à bord : `v.ride = { trainId, seat, seen: {} (monsterId → secondes), total, bored }`, avec
    `v.state = 'riding'`.
  - Le billet (`train.ticketPrice`) est encaissé à la montée. Le passager prend la place `run.passengers.length`.
  - `seenStep(train, curve, ctx, dt)`, à chaque pas en `running`, `holding` ou `toStation`. Pour chaque enclos dont
    une case est à moins de `trainViewRadius` cases de la position de la locomotive, à la distance d (en cases) :
    `ride.total += enclosureAppeal × (1 − d / (trainViewRadius + 1)) × dt`, et chaque monstre `enclosed` non caché
    reçoit `seen[id] += dt`. Si aucun enclos n'est en vue, `ride.bored += dt`.
  - La descente : `gain = trainSatisfaction × min(1, ride.total / trainSeenCap) − trainBoredomPerSec × ride.bored`,
    et `v.satisfaction = clamp(v.satisfaction + gain, 0, 1)`. On note aussi `v.visited++`. Le visiteur repart de
    `access`, en `walking`, sans cible. Les stats reçoivent `{ riders, monstersSeen (seen ≥ trainSeenMinSec), avgGain }`
    (on garde les `trainStatsKept` derniers tours).

- [ ] **Step 1 : écrire les tests.**
  - Un monde avec gare, boucle et enclos à monstres : un visiteur dont la cible est forcée sur `train` arrive en
    `queuing`. Au tour suivant, il est `riding`, et l'argent a augmenté de `ticketPrice`. Au retour, il est `walking`
    sur `access` avec une satisfaction modifiée, et `stats[0].riders === 1`.
  - Le départ se fait plein (capacity = 2, deux visiteurs en file : départ sans attendre) ou après
    `trainMaxWaitSec` avec un seul passager. Sans passager, la rame reste en `idle`.
  - Valeur : une même boucle, avec des points d'observation et longeant un enclos, donne un `gain` plus grand qu'une
    boucle deux fois plus longue qui passe à 5 cases de tout enclos (où le gain est ≤ 0).
  - Un monstre caché dans son abri (`shelter === 'inside'`) n'est pas compté dans `seen`.
  - Un id de passager ou de file sans visiteur (supprimé) est ignoré sans erreur.
  - Démolir la gare avec 3 visiteurs en file : tous repassent `walking`, sans cible `train` ; s'il y avait des
    passagers à bord, ils sont reposés sur la case `access` d'origine, ou à l'entrée du parc si elle n'est plus une
    allée.
- [ ] **Step 2 : lancer.** Attendu : FAIL.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 : lancer** ces tests, puis la suite complète (`tests/sim/visitors.test.js` doit rester vert).
- [ ] **Step 5 : commit** `Petit train : file d'attente, passagers et ce qu'ils voient`.

### Task 6: L'alerte au monstre et le conducteur

**Files:**
- Modify : `src/sim/train.js`.
- Test : `tests/sim/train-safety.test.js`.

**Interfaces:**
- Consumes : la tâche 4 et `monster.state === 'escaped'`, avec `monster.tile`.
- Produces :
  - `dangerTiles(train, ctx) → Set('tx,ty')` : les cases de voie (et de la gare) à moins de `trainDangerRadius` d'un
    monstre évadé.
  - En `suspended` :
    - aucun départ, et la file reste en place ;
    - en route, si aucune case de `dangerTiles` n'est entre la rame et la fin de la boucle, `phase = 'toStation'` :
      la rame va à quai sans ralentir aux points d'observation, et les portes restent fermées jusqu'à la fin de
      l'alerte ;
    - sinon `phase = 'holding'` (avec une décélération à `trainAccel`), et la rame repart dès que c'est dégagé ;
    - chaque passager perd `trainScare` une seule fois par alerte ;
    - un événement `{ type: 'trainSuspended' | 'trainResumed', id }` est émis.
  - `driver.state` suit le cycle `'home' → 'walkingOut' → 'entering' (DRIVER.enterSec) → 'driving' → 'exiting'
    (DRIVER.exitSec) → 'walkingIn' → 'home'`. `driver.x` et `driver.y` (en cases) sont mis à jour pendant les marches,
    à `DRIVER.walkSpeed`, entre la porte de la gare (`access` côté intérieur) et la porte de cabine de la rame à
    quai.
    - On passe en `walkingOut` quand le statut devient `running` et que le conducteur est en `home`. La rame ne part
      que si `driver.state === 'driving'`.
    - On passe en `exiting` quand le statut devient `incomplete` ou `blocked` et que la rame est à quai.
    - En `suspended`, le conducteur reste en `driving`.
    - `driver.horn` est le temps restant de `Honking_Horn` après un `trainHorn`.

- [ ] **Step 1 : écrire les tests.**
  - Un monstre évadé près d'une case devant la rame en route : `holding` ; il est attrapé : la rame repart.
  - Un monstre évadé près d'une case derrière la rame : `toStation`, aucun ralentissement aux points d'observation,
    arrivée à quai, portes fermées (`doorsOpen === 0`) tant que dure l'alerte, puis ouverture et descente quand elle
    finit.
  - Pas de départ pendant l'alerte, même avec la rame pleine.
  - La satisfaction des passagers baisse de `trainScare` exactement une fois par alerte.
  - Conducteur : la boucle se ferme, il passe par `walkingOut`, `entering` et `driving` ; le premier départ n'a lieu
    qu'en `driving` ; la boucle s'ouvre, rame à quai : `exiting`, `walkingIn` et `home`. En `walkingOut`, il avance
    d'au plus `DRIVER.walkSpeed × dt / 2.5` case par pas.
- [ ] **Step 2 : lancer.** Attendu : FAIL.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 : lancer** ces tests, puis la suite complète.
- [ ] **Step 5 : commit** `Petit train : alerte au monstre et conducteur`.

### Task 7: Sauvegarde

**Files:**
- Modify : `src/sim/save.js` (`builder.trains` est sérialisé ; au chargement : `markTrain`, puis
  `trainStatus` est recalculé ; la courbe n'est pas sauvegardée).
- Modify : `src/sim/train.js`, au besoin `restoreTrain(world, train)` pour retrouver les passagers et la file.
- Test : `tests/sim/train-save.test.js`.

**Interfaces:**
- Consumes : `markTrain`, `trainStatus` et `buildCurve`.
- Produces : un aller-retour `serializeWorld` → `JSON.parse(JSON.stringify(...))` → `deserializeWorld` qui conserve
  `tiles`, `viewpoints`, `capacity`, `ticketPrice`, `run` (phase, s, speed, passengers), `driver`, `queue` et
  `stats`.

- [ ] **Step 1 : écrire les tests.**
  - Une boucle fermée, deux passagers en `running` au milieu du tour. Après l'aller-retour, on retrouve les mêmes
    `tiles`, `run.s` (à 1e-9) et `run.phase`, les passagers en `riding` avec leur `ride`, les marqueurs `track` et
    `occupant` de la grille, et le même statut `running`.
  - Après 200 pas de `tick(0.1)` sur le monde rechargé, les passagers sont redescendus (`walking`) et
    `stats.length === 1`.
  - Une sauvegarde sans `builder.trains` (on supprime la clé) se charge, avec `trains.size === 0`.
  - Une sauvegarde dont un passager n'est plus dans `visitors` se charge, et la rame finit son tour sans erreur.
- [ ] **Step 2 : lancer.** Attendu : FAIL.
- [ ] **Step 3 : implémenter**, comme les ziplines (`clone([...w.builder.trains.values()])`).
- [ ] **Step 4 : lancer** ces tests, puis la suite complète (`tests/sim/save.test.js` doit rester vert).
- [ ] **Step 5 : commit** `Petit train : sauvegarde et rechargement`.

### Task 8: Le train en 3D

**Files:**
- Create : `src/render3d/train3d.js`.
- Modify : `src/render3d/park-scene.js` :
  - le chargement des trois modèles (`this.model('train')`, `'train-driver'` et `'train-station'`) ;
  - la construction et la reconstruction quand `grid.version` change, comme les ziplines (vers la ligne 742) ;
  - `update(time, dt)` à chaque image (vers la ligne 1740) ;
  - l'aperçu de pose (vers la ligne 1716).
- Modify : `src/render3d/visit.js`, si la liste des modèles y est déclarée.
- Test : `tests/render/train-pose.test.js`, pour la logique pure exportée.

**Interfaces:**
- Consumes : `stationLayout`, `buildCurve`, `consistPose`, `VEHICLES`, `DRIVER`, `STATION` et l'état `run` et `driver`
  de chaque circuit.
- Produces :
  - `buildTrain3d(kits, train, T, spawnPerson) → { group, update(train, curve, dt, events) }`.
  - `seatedPose(skeleton)`, qui plie les hanches (`*UpLeg`, −85°), les genoux (`*Leg`, +90°) et le buste (`Spine`,
    +8°) d'un visiteur, sans animation.
  - `steerAngles(steer, wheelbase, track) → { inner, outer }` (Ackermann, logique pure, testée).
  - `driverTransform(driver, consistPose, doorOpen) → { x, y, dir, clip, clipTime }` (logique pure, testée) :
    - `walkingOut` et `walkingIn` : position = `driver.x`/`driver.y`, cap = direction de la marche, clip `Walk` ;
    - `entering` : position = la porte de cabine de la locomotive (`DRIVER.door`, en repère loco), cap tourné vers la
      porte, clip `Entering_Car` à `driver.t` ;
    - `driving` : le siège (`DRIVER.seat`), avec `Honking_Horn` si `driver.horn > 0`, sinon `Driving` ;
    - `exiting` : `Exiting_Car` à `driver.t`.

- [ ] **Step 1 : écrire les tests de la logique pure.**
  - `steerAngles(0.3, …)` : `inner > outer > 0` ; `steerAngles(0, …)` donne 0 et 0.
  - `driverTransform` en `entering` à t = 0 : le pied est à moins de 0,1 m de la porte (`DRIVER.door` mis dans le
    repère monde de `consistPose[0]`) ; à t = `enterSec`, la position est celle du siège.
  - `driverTransform` en `walkingOut` : clip `Walk`.
- [ ] **Step 2 : lancer.** Attendu : FAIL.
- [ ] **Step 3 : implémenter `train3d.js`.**
  - **La gare** : le modèle à l'échelle `STATION.scale`, centré sur son empreinte et tourné selon `rot`.
  - **La voie** : une bande de 2,2 m de large qui suit `buildCurve` (un pas de 0,25 m), avec la texture asphalte de
    `parking3d.js`, deux bordures claires, et des bandes blanches sur les passages à niveau.
  - **Les points d'observation** : un petit panneau sur pied (cylindre et plaque) au bord de la voie, côté enclos.
  - **La rame** : un clone par véhicule, placé et orienté par `consistPose`. Les roues `Roue_*` tournent
    (`rotation.z -= wheelTurn`), les `Direction_*` braquent (`steerAngles`), et les clips de portes côté quai suivent
    `run.doorsOpen` (`action.time = doorsOpen × clip.duration`, `paused`).
  - **Les passagers** : `spawnPerson` (modèles des visiteurs), avec `seatedPose`, posés sur `VEHICLES[i].seats[k]`.
    Pendant `boarding` et `unloading`, le passager en cours est interpolé entre `queue[j]` et
    `Embarquement_*` côté quai.
  - **Le conducteur** : le modèle `train-driver` à 1,84 m. Son clip et sa position viennent de `driverTransform`, et
    `Walk` n'a aucun déplacement racine (le jeu le déplace).
- [ ] **Step 4 : lancer** les tests, puis `npm run build`. Attendu : aucune erreur.
- [ ] **Step 5 : vérifier dans l'aperçu** (`preview_start`, configuration de `.claude/launch.json`, mode test). Une
  gare et une boucle sont posées par la console (`world.builder.placeStation`/`extendTrack`). Capture d'écran d'un
  virage : les wagons suivent la locomotive sans traverser de mur, et les roues avant braquent. Puis le conducteur qui
  monte : ses pieds ne glissent pas, et il passe par la porte. Si l'alignement est faux, on corrige les décalages de
  `DRIVER` (tâche 1) ou de `driverTransform`, et on relance les tests.
- [ ] **Step 6 : commit** `Petit train : rendu 3D de la gare, de la voie, de la rame et du conducteur`.

### Task 9: Outils, fiche de la gare et textes

**Files:**
- Modify :
  - `src/render/GameScene.js` :
    - outils `trainStation` (un clic, rotation : ajouter à `ROTATABLE`), `trainTrack` (glisser comme `bridge`, avec
      `traceToward` ; au relâcher, `extendTrack`) et `trainViewpoint` (un clic) ;
    - l'aperçu de chaque outil, avec la raison et le prix ;
    - la sélection d'une case de gare ou de voie ouvre la fiche `{ kind: 'train', id }` ;
    - les événements `trainHorn`, `trainSuspended` et `trainResumed` : sons et bandeau.
  - `src/render/ui.js` : un menu « Petit train » (les trois outils, prix : `trainStationCost`, `trainTrackCost` par
    case, `trainViewpointCost`). La fiche `trainCard` contient :
    - le statut, avec son texte et, si `incomplete`, un bouton « Voir le bout de la voie » qui centre la caméra
      dessus ;
    - la longueur en m et le nombre de points d'observation ;
    - la capacité (− / +, de 1 à `SEATS_TOTAL`) et le prix du billet (− / +, de 0 à 30) ;
    - la file, puis les derniers tours (passagers, monstres vus, gain moyen en %) ;
    - un avertissement si des enclos ou des bâtiments ne sont plus reliés à l'entrée (« Tracez une allée par-dessus la
      voie pour créer un passage à niveau ») ;
    - le bouton de démolition.
  - `src/i18n/fr.js` : toutes les clés (`tool.trainStation`, `train.status.incomplete` et les autres statuts, les
    `reason.*` des Global Constraints plus `stationNoPath`, et les textes de la fiche).
  - `src/config/balance.js` : les réglages des Global Constraints (s'ils n'ont pas déjà été ajoutés au fil des
    tâches).
- Test : `tests/sim/i18n-coverage.test.js` (existant, doit rester vert), plus un test de `GameScene` s'il y a un
  modèle de test pour les outils. Sinon, vérification dans l'aperçu.

**Interfaces:**
- Consumes : toutes les fonctions du Builder (tâche 3), `trainStatus`, `stationLayout` et `checkTrace` pour l'aperçu.
- Produces : `world.setTrainCapacity(id, n)` et `world.setTrainTicket(id, p)`, avec des bornes, comme
  `setTicketPrice`.

- [ ] **Step 1 : écrire le test** de `setTrainCapacity` et `setTrainTicket` (bornes) dans
  `tests/sim/train-build.test.js`, et compléter l'i18n.
- [ ] **Step 2 : implémenter** les outils, la fiche et les textes.
- [ ] **Step 3 : lancer** `npx vitest run` (tout) et `npm run build`. Attendu : PASS, aucune erreur.
- [ ] **Step 4 : commit** `Petit train : outils, fiche de la gare et textes`.

### Task 10: Vérification en jeu, d'un bout à l'autre

**Files:** aucun, sauf les corrections que la vérification fait apparaître (chacune avec son test quand c'est de la
logique de simulation).

- [ ] **Step 1 : dans l'aperçu**, uniquement avec les outils du jeu (pas la console) :
  - poser la gare près d'une allée ;
  - tracer la boucle en deux tronçons, en passant sur une allée (passage à niveau) et le long de deux enclos ;
  - vérifier la fiche « Circuit incomplet » entre les deux tronçons, puis « En service » ;
  - poser deux points d'observation ;
  - essayer un virage contre un enclos : la case doit être rouge, avec « Virage trop serré contre l'enclos ».
- [ ] **Step 2 : suivre un tour.** On regarde un visiteur faire la queue, puis la montée (portes côté quai ouvertes à
  l'arrêt seulement), le klaxon au départ, le ralentissement aux points, l'arrêt et le klaxon devant un passage
  occupé, et la descente. La satisfaction et l'argent doivent bouger, et la fiche doit afficher le tour. Prendre des
  captures d'écran.
- [ ] **Step 3 : provoquer une évasion** près de la voie pendant un tour (mode test). On vérifie le bandeau
  « suspendu », la rame qui rejoint la gare ou s'arrête, et l'absence de départ, puis la reprise.
- [ ] **Step 4 : sauvegarder** pendant un tour, recharger la page et charger la partie. On vérifie que le circuit, la
  rame (au même endroit), les passagers et le conducteur sont bien là, et que le tour se termine normalement.
- [ ] **Step 5 :** lancer `npx vitest run` et `npm run build` une dernière fois, puis faire un commit des corrections
  éventuelles.
