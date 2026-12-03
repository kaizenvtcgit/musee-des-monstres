# Services du parc — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objectif :** soif, toilettes et averses pour les visiteurs, avec la borne du Kelpie, les toilettes, le refuge de la
gargouille et un plan du parc qui se redessine tout seul.

**Architecture :**
- Chaque service a ses propres règles dans `src/sim/` : la place qu'il occupe, ses postes et le comportement des
  visiteurs qui l'utilisent. Elles suivent le même modèle que `src/sim/veillee.js`.
- `visitors.js` ne fait qu'aiguiller vers ces fichiers.
- Le rendu se fait dans `src/render3d/`, comme pour la Veillée.

**Outils :** JavaScript (modules ES), three.js, Phaser (simulation cachée), vitest, gltf-transform pour la
compression des modèles.

**Description du projet :** `docs/superpowers/specs/2026-12-03-services-du-parc-design.md`.

## Contraintes globales

- Toutes les valeurs à régler vont dans `src/config/balance.js` :

  | Réglage | Valeur |
  |---|---|
  | `toiletsCost` | 1500 |
  | `fountainCost` | 300 |
  | `refugeCost` | 1200 |
  | `parkMapCost` | 200 |
  | `drinkPrice` | 4 |
  | `thirstFrom`, `thirstTo` (s) | 70, 140 |
  | `toiletFrom`, `toiletTo` (s) | 150, 230 |
  | `toiletAfterDrinkFrom`, `toiletAfterDrinkTo` (s) | 50, 80 |
  | `needDrainPerSec` | 0.004 |
  | `rainDrainPerSec` | 0.003 |
  | `toiletQueueMax` | 3 |
  | `toiletStallSec` | [6, 10] |
  | `toiletWashSec` | 2 |
  | `rainEverySec` | [240, 480] |
  | `rainSec` | [40, 70] |
  | `refugeRadius` (cases) | 8 |
  | `parkMapReadChance` | 0.2 |
  | `parkMapReadSec` | 3 |
  | `parkMapSatisfaction` | 0.03 |

- Tous les tirages au hasard passent par `ctx.rng`, jamais par `Math.random`, pour que la partie soit rejouable.
- Tout ce qui doit survivre à une sauvegarde est sauvegardé :
  - le temps (`world.weather`) ;
  - les files et cabines des toilettes ;
  - les places du refuge ;
  - les besoins des visiteurs.
- Une vieille sauvegarde, sans ces champs, se charge toujours.
- Les textes du jeu sont en français, dans `src/i18n/fr.js` ; le test `i18n-coverage` doit passer.
- Aucune nouvelle `THREE.Light` : les vitres brillent avec une matière émissive, comme pour la Veillée.
- Pour compresser les modèles :

  ```
  npx gltf-transform optimize <in> <out> --palette false --flatten false --prune false
  ```

  On vérifie ensuite que les noms des repères et des matières utilisées par le code sont toujours là.
- On ne commite rien sans que l'utilisateur le demande : les étapes « commit » ci-dessous sont remplacées par
  `npx vitest run` vert.

## Points à surveiller

Ce sont les problèmes que le projet laisse prévoir, du plus probable au moins probable. Un test vérifie chacun d'eux :

1. **On démolit un service pendant qu'il est utilisé** (toilettes, borne ou refuge). Les visiteurs qui y sont, ou en
   file, repartent sur l'allée et marchent normalement. Aucun ne reste figé ou caché.
2. **On charge une sauvegarde en pleine averse, ou avec quelqu'un dans une cabine.** Tout reprend, ou se termine
   proprement : une porte n'est pas ouverte sans personne, et personne n'est invisible pour toujours.
3. **Le parc n'a ni borne ni snack.** Le visiteur assoiffé ne tourne pas en rond : il continue sa visite, sa
   satisfaction baisse, et il part au plus tard à `MAX_AGE_SEC`.
4. **Un visiteur a besoin de deux choses à la fois** (la soif et les toilettes), ou l'averse arrive pendant qu'il
   attend aux toilettes. Il ne s'occupe que d'une chose à la fois. Il garde sa place dans la file, et la pluie
   n'interrompt que les visiteurs qui marchent ou qui regardent.
5. **On annule une construction (Ctrl+Z) ou on démolit.** Le plan change de version et se redessine sans l'objet
   enlevé.

---

### Tâche 1 : modèles, repères mesurés

**Fichiers :**
- Créer :
  - `models/services/` : copies des 4 GLB ; le plan est renommé `plan_entree_du_parc.glb`, le refuge
    `refuge_de_la_gargouille.glb`.
  - `src/assets/3d/toilettes.glb.json`, `borne-eau.glb.json`, `refuge.glb.json`, `plan-parc.glb.json`, dans le même
    format que `veillee.glb.json`.
  - `scripts/3d/measure-services.mjs`, sur le modèle de `measure-veillee.mjs`.
  - `src/config/services.js`.
- Modifier : `README.md` (une ligne sur `measure-services`).

**Interfaces :**
- Produit (`src/config/services.js`) : des coordonnées en mètres du modèle, avec x à l'est, z vers l'avant
  (l'allée) et y vers le haut.
  - `TOILETS = { access, cabins: [{ kind: 'men'|'women'|'any', wait, threshold, inside, use, seat, wash, door: 'Hommes'|'Femmes'|'Accessible' }] }`
    - Les 3 cabines, de l'ouest à l'est. Leurs repères sont `Attente_*`, `Seuil_*`, `Interieur_*`, `Usage_*`,
      `Assise_WC_*` et `Lavage_Mains_*`.
    - Les lavabos vont dans cet ordre : Hommes → 1, Femmes → 2, Accessible → 3.
  - `FOUNTAIN = { drink: { approach, at }, bottle: { approach, at } }`.
  - `REFUGE = { entry, stand: [6], seats: [6], exits: [2], lanterns: [4] }`.
    - `seats` vient des `Assise_Gothique_*` posés dans le monde : position du banc + position de l'assise.
  - `PARK_MAP = { read, here }`, tirés de `Lecture_Plan` et `Repere_Vous_Etes_Ici`.
  - Les noms de matières utilisés par le rendu :
    - `MAP_MATERIAL = 'Plan_Dynamique'` ;
    - `GLASS_TOILETS = 'Verre ambré diffusant'` ;
    - `GLASS_REFUGE = 'Verre ambré diffusant'`.

- [ ] **Étape 1 :** copier les GLB, puis écrire `measure-services.mjs`. Il affiche les repères des 4 modèles, leur
  emprise au sol et la liste des matières.
- [ ] **Étape 2 :** compresser avec la commande des contraintes globales, puis convertir en `.glb.json` comme pour la
  Veillée.
  - Relancer `measure-services` sur les fichiers compressés.
  - Les repères doivent être identiques au centimètre près.
  - Les noms `Plan_Dynamique`, `Surface_Plan`, `Verre ambré diffusant`, `Pluie_Active`, `Pluie_Arret`,
    `Ouvrir_Hommes`, etc. doivent toujours exister.
- [ ] **Étape 3 :** écrire `src/config/services.js` avec les valeurs mesurées.
- [ ] **Étape 4 :** `npx vitest run tests/sim/config.test.js`. Attendu : PASS.

### Tâche 2 : les besoins (soif, toilettes) et la boisson au snack

**Fichiers :**
- Créer : `src/sim/needs.js`, `tests/sim/needs.test.js`.
- Modifier :
  - `src/sim/visitors.js` : dans `createVisitor`, `updateMood`, `chooseTarget` et `arrive` (cas `snack`).
  - `src/config/balance.js`.

**Interfaces :**
- Produit (`src/sim/needs.js`) :
  - `initNeeds(v, rng)` : pose `v.needs = { thirstAt, toiletAt, drank: false, relieved: false }`.
  - `needOf(v)` : renvoie `'thirst' | 'toilet' | null`, c'est-à-dire le besoin actif le plus ancien.
  - `drink(v, ctx)` : met `drank = true` et rapproche `toiletAt` à `age + toiletAfterDrink` si c'est plus tôt.
  - `relieve(v)` : met `relieved = true`.
  - `needDrain(v, dt)` : la satisfaction baisse de `needDrainPerSec` par besoin actif.
  - `nearestService(ctx, v, types)` : renvoie `{ b, tile } | null`. C'est le bâtiment le plus proche, à vol
    d'oiseau, parmi `types`, qui touche une allée.
- Un visiteur d'une vieille sauvegarde, sans `needs`, reçoit `initNeeds` à sa première mise à jour.
- Nouvelles humeurs : `'thirsty'` et `'pressed'`. Elles passent après `'scared'` et avant `'hungry'`.

- [ ] **Étape 1 : écrire les tests qui échouent** (`tests/sim/needs.test.js`)
  - `initNeeds` : `thirstAt` est dans [70, 140] et `toiletAt` dans [150, 230], avec un `rng` fixe.
  - `needOf` : `null` à `age` 10 ; `'thirst'` à `age` = `thirstAt` ; `'toilet'` après `drink` et 80 s.
  - Un visiteur assoiffé dans un monde avec un snack sur une allée :
    - il le prend pour cible, `target.kind === 'snack'` et `target.drink === true` ;
    - à l'arrivée, le portefeuille gagne 4, `needs.drank === true` et `v.ate` ne change pas.
  - Dans un monde sans borne ni snack, sur 300 s simulées :
    - la satisfaction a baissé ;
    - l'humeur est `'thirsty'` ;
    - le visiteur finit `'leaving'` ou `'gone'` (point à surveiller 3).
- [ ] **Étape 2 :** `npx vitest run tests/sim/needs.test.js`. Attendu : FAIL (module absent).
- [ ] **Étape 3 :** implémenter `needs.js` et le brancher dans `visitors.js`.
  - Dans `chooseTarget`, le besoin passe avant la faim et les attractions.
  - Pour la soif, les cibles sont `fountain` ou `snack`, la plus proche :
    - au snack, `arrive` encaisse `drinkPrice × bonus du distributeur` ;
    - à la borne, il passe par `joinFountain` (tâche 3).
  - Pour les toilettes, il passe par `joinToilets` (tâche 4).
  - Sans aucun service, il ne choisit rien de spécial et continue sa visite.
  - Si un besoin dure depuis 120 s sans être réglé, le visiteur quitte le parc (`state` passe à `'leaving'`). C'est le
    départ plus tôt prévu par la description.
- [ ] **Étape 4 :** `npx vitest run`. Attendu : tout passe, y compris `visitors.test.js`, qui est inchangé.

### Tâche 3 : la borne du Kelpie

**Fichiers :**
- Créer : `src/sim/fountain.js`, `tests/sim/fountain.test.js`.
- Modifier :
  - `src/sim/build.js` : `BUILDING_DEFS.fountain = { size: 1, price: BALANCE.fountainCost }`, et `'fountain'` dans
    `ROTATABLE_BUILDINGS`.
  - `src/sim/visitors.js`.

**Interfaces :**
- Consomme : `drink` (tâche 2) et `FOUNTAIN` (tâche 1).
- Produit :
  - `fountainSpots(b)` : renvoie `{ drink: {x,y}, bottle: {x,y} }` en cases, selon la rotation du bâtiment (sa face
    vers l'allée).
  - `joinFountain(v, ctx, b)` : renvoie un booléen. Le visiteur passe à l'état `'fountain'` avec
    `v.fount = { post: 'drink'|'bottle'|null, t }`. Un visiteur sans poste libre attend sur sa case d'accès.
  - `updateFountainVisitor(v, ctx, dt)` : le visiteur boit 3 s au poste « boire », ou 5 s au poste « gourde » ;
    ensuite il appelle `drink` et repart (`state` à `'walking'`).
  - `b.posts = { drink: visitorId|null, bottle: visitorId|null }` : pour la borne, ce que l'on voit est ce que le
    rendu lit.
  - `leaveFountain(ctx, b)` : appelé à la démolition.

- [ ] **Étape 1 :** écrire les tests.
  - Trois visiteurs arrivent : deux postes sont occupés et le troisième attend.
  - Le premier qui finit libère son poste, et le troisième le prend.
  - Après la démolition, plus aucun visiteur n'est à l'état `'fountain'` (point à surveiller 1).
- [ ] **Étape 2 :** lancer les tests. Attendu : FAIL.
- [ ] **Étape 3 :** implémenter. `#demolish` appelle `onServiceRemoved(b)`, défini dans `World` comme
  `onTrainRemoved`. Ce rappel remet les visiteurs concernés à l'état `'walking'`, sur leur case d'accès.
- [ ] **Étape 4 :** `npx vitest run`. Attendu : PASS.

### Tâche 4 : les toilettes

**Fichiers :**
- Créer : `src/sim/toilets.js`, `tests/sim/toilets.test.js`.
- Modifier : `src/sim/build.js` (`#placeToilets`, une copie de `#placeVeillee`), `src/sim/visitors.js` et
  `src/sim/save.js`.

**Interfaces :**
- Consomme : `relieve` (tâche 2) et `TOILETS` (tâche 1).
- Produit :
  - `toiletsLayout(tx, ty, rot)` : renvoie `{ tiles, foot, rect, point(x,z) }`, avec la même forme que
    `veilleeLayout`.
    - L'emprise fait 3 × 3 cases.
    - `foot` est la case devant `TOILETS.access`.
  - `checkToilets(builder, tx, ty, rot)` et `autoToiletsRot(builder, tx, ty)`. En cas d'échec, la raison est
    `'toiletsNoPath'`.
  - `newCabins()` : renvoie `[{ who: null, queue: [], door: 'closed'|'open', t: 0 }] × 3`.
  - `cabinFor(b, v)` : choisit une cabine selon `visitorKind(v)`.
    - Si la cabine de son genre a moins de `toiletQueueMax` personnes en attente, c'est elle.
    - Sinon, la cabine accessible, aux mêmes conditions.
    - Sinon, `null`.
  - `visitorKind(v)` : renvoie `'men'` pour `v.variant` 0 ou 2, et `'women'` pour 1 ou 3. C'est le même ordre que
    `VISITOR_MODELS` dans `park-scene.js`, et un commentaire dans les deux fichiers le rappelle.
  - `joinToilets(v, ctx, b)` : renvoie un booléen. Le visiteur passe à l'état `'toilets'` avec
    `v.loo = { cabin, phase: 'queue'|'in'|'stall'|'out'|'wash'|'leave', t, h }` et `v.route`.
  - `updateToiletsVisitor(v, ctx, dt)`, puis `updateToilets(ctx, dt, events)`, qui gère les portes et la file.
  - `toiletsView(b)` : renvoie `{ doors: ['open'|'closed' × 3] }` pour le rendu.
  - `releaseToilets(ctx, b)` : à la démolition et au chargement d'une sauvegarde.
- Le déroulé pour un visiteur :
  1. Il attend dans la file, sur `wait`.
  2. La porte s'ouvre, il marche jusqu'à `threshold`, puis `inside`, puis `use`.
  3. La porte se ferme et il est caché, phase `'stall'`, pendant `toiletStallSec`.
  4. La porte s'ouvre, il sort jusqu'à `wash` et se lave les mains pendant `toiletWashSec`. La porte se ferme.
  5. Il repart par `access`, `relieve(v)` est appelé, et il passe à `'walking'`.

- [ ] **Étape 1 :** écrire les tests.
  - La pose sur une allée réussit, et le message `toiletsNoPath` apparaît sans allée devant.
  - 5 visiteurs « hommes » arrivent : une seule personne à la fois dans la cabine hommes, à aucun moment deux.
    - Le premier qui ne trouve pas de place va à la cabine accessible.
  - Pendant la phase `'stall'`, la porte est `'closed'`.
  - Démolition en plein usage : tout le monde est `'walking'` et visible (point à surveiller 1).
  - Sauvegarde puis chargement avec quelqu'un en phase `'stall'` : après 15 s, il est ressorti, et la porte est
    fermée (point à surveiller 2).
  - Pendant qu'il attend aux toilettes, le visiteur assoiffé ne quitte pas la file (point à surveiller 4).
- [ ] **Étape 2 :** lancer les tests. Attendu : FAIL.
- [ ] **Étape 3 :** implémenter. Dans `save.js`, au chargement, appeler `releaseToilets` sur les toilettes dont un
  visiteur a disparu.
- [ ] **Étape 4 :** `npx vitest run`. Attendu : PASS.

### Tâche 5 : la pluie et le refuge

**Fichiers :**
- Créer : `src/sim/weather.js`, `src/sim/refuge.js`, `tests/sim/weather.test.js`, `tests/sim/refuge.test.js`.
- Modifier : `src/sim/world.js` (`this.weather`, `ctx.raining`, mise à jour), `src/sim/save.js`,
  `src/sim/build.js` (`#placeRefuge`) et `src/sim/visitors.js`.

**Interfaces :**
- `newWeather(rng)` : renvoie `{ next: s avant la prochaine averse, left: 0 }`.
- `updateWeather(w, dt, rng, events)` : émet `rainStart` et `rainEnd`, et renvoie `raining` (un booléen).
- `rainAmount(w)` : renvoie une valeur de 0 à 1, qui monte et descend en 3 s, pour le rendu.
- `refugeLayout(tx, ty, rot)` : même forme que les autres, emprise 3 × 2, `foot` devant `REFUGE.entry`, raison
  d'échec `'refugeNoPath'`.
- `checkRefuge(builder, tx, ty, rot)` et `autoRefugeRot(builder, tx, ty)`.
- `b.places = [visitorId|null] × 12` : 6 places debout, puis 6 assises.
- `seekShelter(ctx)` : à chaque `rainStart`, puis toutes les 2 s pendant l'averse.
  - Les visiteurs à l'état `'walking'` ou `'watching'`, à `refugeRadius` cases ou moins d'un refuge avec une place
    libre, y courent : état `'sheltering'`, `v.shelter = { id, place, phase: 'in'|'wait'|'out' }`.
  - Leur cible et leur chemin en cours sont oubliés.
- `updateRefugeVisitor(v, ctx, dt)` : à `rainEnd`, passe à `phase 'out'`, sort par `entry`, puis repasse à
  `'walking'`.
- `rainDrain(v, ctx, dt)` : pendant la pluie, hors d'un abri et hors d'une attraction couverte (train, toilettes,
  refuge), retire `rainDrainPerSec`.
- `releaseRefuge(ctx, b)`.

- [ ] **Étape 1 :** écrire les tests.
  - Avec un `rng` fixe, la première averse arrive entre 240 et 480 s et dure entre 40 et 70 s.
  - `world.weather` survit à une sauvegarde puis un chargement.
  - 15 visiteurs proches pendant une averse : 12 places prises, sans doublon. Les 3 autres continuent leur visite et
    perdent de la satisfaction.
  - À la fin de la pluie, plus personne n'est à l'état `'sheltering'` 10 s après.
  - Démolition pendant l'averse : tout le monde repart (point à surveiller 1).
  - Un visiteur en file aux toilettes n'est pas pris par la pluie (point à surveiller 4).
- [ ] **Étape 2 :** lancer les tests. Attendu : FAIL.
- [ ] **Étape 3 :** implémenter.
- [ ] **Étape 4 :** `npx vitest run`. Attendu : PASS.

### Tâche 6 : le plan du parc (côté règles)

**Fichiers :**
- Créer : `src/sim/parkmap.js`, `tests/sim/parkmap.test.js`.
- Modifier : `src/sim/build.js` (`BUILDING_DEFS.parkMap = { size: 1, price }`, ajouté à `ROTATABLE_BUILDINGS`) et
  `src/sim/visitors.js` (dans `move`, juste après `takeCash`).

**Interfaces :**
- `parkMapKey(world)` : renvoie une chaîne qui change à chaque modification du parc. Elle vaut
  `grid.version + ':' + builder.buildings.size + ':' + builder.enclosures.size`.
  - On vérifie d'abord que `grid.version` est bien incrémenté à chaque pose, démolition et annulation ; sinon, on
    l'ajoute dans le `Builder`.
- `parkMapCells(world)` : renvoie `{ w, h, cells: Uint8Array }`. Les codes sont 0 herbe, 1 allée, 2 enclos, 3 eau
  (enclos `aquatic` ou bassin), 4 bâtiment, 5 entrée et 6 voie du train. Chaque enclos a aussi son milieu :
  `habitats: Map(index -> habitat)`.
- `parkMapHere(b)` : renvoie `{ x, y }` en cases, la position du repère « Vous êtes ici ».
- `readParkMap(v, ctx)` :
  - il agit une fois par visite (`v.readMap`), quand le visiteur marche sur la case de lecture d'un plan ;
  - avec la probabilité `parkMapReadChance`, le visiteur passe à `'watching'` pendant `parkMapReadSec` et gagne
    `parkMapSatisfaction`.

- [ ] **Étape 1 :** écrire les tests.
  - `parkMapCells` d'un petit monde : les allées et l'enclos sont aux bons endroits.
  - Poser une allée change `parkMapKey`. Annuler avec `undo` le change aussi, et la case redevient de l'herbe (point
    à surveiller 5).
  - Démolir un snack : sa case n'est plus un bâtiment.
  - Avec `rng` → 0, un visiteur qui passe lit le plan une seule fois.
- [ ] **Étape 2 :** lancer les tests. Attendu : FAIL.
- [ ] **Étape 3 :** implémenter.
- [ ] **Étape 4 :** `npx vitest run`. Attendu : PASS.

### Tâche 7 : rendu et interface des toilettes et de la borne

**Fichiers :**
- Créer : `src/render3d/services3d.js`.
- Modifier : `src/render3d/park-scene.js`, `src/render/GameScene.js`, `src/render/ui.js`, `src/i18n/fr.js`.

**Interfaces :**
- `buildToilets(scene, b, T)` : renvoie un groupe, avec `userData.setDoors(['open'|'closed' × 3])`. Il joue
  `Ouvrir_*` ou `Fermer_*` une seule fois à chaque changement, et ses vitres s'allument le soir (`setLit`).
- `buildFountain(scene, b, T)` : renvoie un groupe, avec `userData.setFlow({ drink: bool, bottle: bool })`. Il joue
  `Boire` ou `Remplir_Eau_Fraiche` en boucle tant que le poste est occupé ; sinon l'eau est cachée.
- `syncServices(dt)` dans `park-scene.js` :
  - un visiteur en phase `'stall'` n'est pas dessiné ;
  - les autres sont dessinés par `syncPeople`, avec une hauteur venant de `v.loo.h` ;
  - pendant `'wash'` et au poste de la borne, le visiteur est tourné vers le lavabo ou la borne.
- Dans `ui.js` :
  - boutique, aide et prix ;
  - fiche des toilettes : 3 cabines « libre » / « occupée » et le nombre en file ;
  - fiche de la borne : postes occupés ;
  - humeurs « Assoiffé » et « Pressé » dans la fiche visiteur.
- Dans `GameScene.js` : `place`, `ROTATABLE`, l'aperçu fantôme et `big` pour les toilettes, comme pour la Veillée.

- [ ] **Étape 1 :** écrire les textes dans `fr.js`, puis `npx vitest run tests/sim/i18n-coverage.test.js`. Attendu :
  PASS.
- [ ] **Étape 2 :** écrire le rendu et l'interface.
- [ ] **Étape 3 :** dans le navigateur (configuration `musee-5181`, `?test`, images forcées à la main comme pour la
  Veillée), poser des toilettes et une borne, avancer le temps et vérifier :
  - au plus une personne par cabine ;
  - la porte s'ouvre et se ferme ;
  - le visiteur est invisible dans la cabine ;
  - l'eau coule à la borne ;
  - aucune erreur dans la console.

### Tâche 8 : rendu de la pluie et du refuge

**Fichiers :**
- Créer : `src/render3d/rain3d.js`.
- Modifier : `src/render3d/services3d.js` (`buildRefuge`), `src/render3d/park-scene.js` (la lumière, dans
  `daylight()`), `ui.js` et `fr.js`.

**Interfaces :**
- `createRain(s3)` : renvoie `{ update(dt, amount, focus), dispose() }`. Ce sont environ 1500 traits
  (`LineSegments`) qui tombent autour du point visé par la caméra, dans un cube de 40 m, avec une opacité selon
  `amount`.
- `daylight()` : la lumière et le brouillard tiennent compte de `max(dark, 0.45 × rainAmount)`, et le brouillard se
  rapproche pendant l'averse.
- `buildRefuge(scene, b, T)` : renvoie un groupe, avec `userData.setRain(bool)` (boucle `Pluie_Active` ou
  `Pluie_Arret`) et `userData.setLit(bool)`.
- Les visiteurs assis dans le refuge utilisent `seatedPose`, comme à la Veillée ; ceux qui sont debout utilisent
  `Idle`.
- Dans l'interface : une petite icône de pluie dans la barre du haut pendant l'averse, et la fiche du refuge
  (places occupées sur 12).

- [ ] **Étape 1 :** écrire le rendu.
- [ ] **Étape 2 :** dans le navigateur, déclencher une averse (`world.weather.next = 0`) près d'un refuge et
  vérifier :
  - les traits de pluie ;
  - les gargouilles qui crachent ;
  - les visiteurs qui courent à l'abri, assis sur les bancs sans flotter, puis qui repartent ;
  - aucune erreur.

### Tâche 9 : rendu du plan

**Fichiers :**
- Créer : `src/render3d/parkmap3d.js`.
- Modifier : `park-scene.js`, `ui.js`, `fr.js`.

**Interfaces :**
- `drawParkMap(ctx2d, cells, here, size)` : dessine sur un canvas 512 × 512.
  - Le fond est parchemin `#e9dcb8`.
  - Les allées sont `#a8874f`, les enclos de la couleur de leur milieu, l'eau `#4f8fb0`, les bâtiments `#6b4f3a` et
    la voie du train `#555`.
  - Le point « Vous êtes ici » est rouge `#c0392b` et entouré.
  - Le plan est centré et à l'échelle du parc.
- `buildParkMap(scene, b, T)` : renvoie un groupe. La matière `Plan_Dynamique` reçoit une `CanvasTexture` (dans
  l'espace sRGB, les UV du modèle conservés) et le groupe a `userData.redraw(cells)`.
- `park-scene.js` redessine tous les plans quand `parkMapKey(world)` change, au plus une fois toutes les 0,5 s.
- La fiche du plan dans `ui.js` montre le même canvas en grand.

- [ ] **Étape 1 :** écrire le rendu.
- [ ] **Étape 2 :** dans le navigateur, poser un plan, puis construire une allée et un enclos :
  - la page du grimoire change ;
  - après Ctrl+Z, elle revient ;
  - le point « Vous êtes ici » est au bon endroit ;
  - le texte n'est pas à l'envers (vérifié sur une capture rapprochée).

### Tâche 10 : vérification d'ensemble

- [ ] `npx vitest run` : tout passe.
- [ ] Dans le navigateur, une partie de test avec les 4 objets, sur 600 s de jeu dont une averse et un soir :
  - aucune erreur dans la console ;
  - les visiteurs boivent, vont aux toilettes et s'abritent ;
  - le plan suit les changements.
- [ ] Mettre à jour la note de passation `side-session-notes/.../veillee.md`, ou en créer une `services.md`.
