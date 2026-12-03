# Poste de secours et banquet : plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ajouter au parc le poste de secours de la Licorne (bobos, frayeurs, malaises soignés par une infirmière) et
le banquet des chapardeurs (manger assis ce qu'on a acheté au snack, boire, s'abriter).

**Architecture:** Comme les services du parc : un module de règles par bâtiment dans `src/sim/` (empreinte avec
`footprint()`), branché dans `visitors.js`, `build.js` et `world.js` ; un module 3D dans `src/render3d/` synchronisé
par `ParkScene` ; une fiche, un menu et des textes dans `ui.js` et `fr.js`.

**Tech Stack:** JavaScript (ES modules), three.js, Phaser (scène cachée), vitest, gltf-transform.

**Spec:** docs/superpowers/specs/2026-12-03-poste-secours-banquet-design.md

## Global Constraints

- Textes en français dans `src/i18n/fr.js`. Commentaires du code en anglais, comme le reste du code.
- Modèles compressés avec `optimize in out --compress quantize --palette false --flatten false --prune false --join false`,
  puis convertis par `scripts/3d/glb-to-json.mjs`. Pas de meshopt : le chargeur du jeu n'a pas de décodeur.
- Garder les fins de ligne de chaque fichier : CRLF là où le fichier l'était déjà.
- Rien n'est commité sans que l'utilisateur le demande.
- Les essais dans le navigateur se font avec `?test` dans l'adresse (port 5181), jamais sur la vraie partie.
- Les valeurs à régler (prix, durées, probabilités, bonus) vont dans `src/config/balance.js`.

## Review Focus

1. Une évasion pendant que des visiteurs sont en soins ou à table : ils ne doivent pas fuir à travers les murs, ni
   rester bloqués.
2. Un bâtiment démoli pendant qu'il sert : patients, file, infirmière et convives reprennent leur visite.
3. Une partie sauvegardée puis rechargée au milieu des soins ou d'un repas : rien de bloqué. Une vieille sauvegarde,
   sans ces champs, se charge.
4. Le banquet plein, ou trop loin : le visiteur mange au snack, comme avant.
5. La pluie pendant un repas, et un banquet qui sert de refuge pendant qu'on y mange : les places ne se marchent pas
   dessus.

---

### Task 1: Modèles, mesures, réglages

**Files:**
- Create: `models/services/poste_secours_licorne.glb`, `models/services/banquet_chapardeurs.glb` (copies des originaux)
- Create: `src/assets/3d/poste-secours.glb.json`, `src/assets/3d/banquet.glb.json`
- Modify: `scripts/3d/measure-services.mjs` (ajouter les deux modèles ; les racines `Poste_Premiers_Secours_Licorne`
  et `Le Banquet des Chapardeurs`)
- Create: `src/config/firstaid.js`, `src/config/banquet.js` (repères mesurés, en mètres du modèle)
- Modify: `src/config/balance.js`, `README.md`
- Test: `tests/sim/config.test.js`

**Produces:**
- `FIRSTAID_CENTRE`, `FIRSTAID_FOOT` (la case devant `Acces_Allee`), `FIRSTAID_POINTS` (les 7 repères), `FIRSTAID_CLIPS`
  (portes, store), `FIRSTAID_ROOF` (`'Toiture_Amovible'`), `FIRSTAID_LANTERN`.
- `BANQUET_CENTRE`, `BANQUET_FOOT` (devant `Entrée`), `BANQUET_SEATS` (36 : `{ x, y, z, approach: { x, z }, table,
  sheltered }`, où `sheltered` est vrai pour les tables 5 et 6), `BANQUET_STAND_END` (la place en bout de table),
  `BANQUET_FOUNTAIN` (`approach`, `drink`), `BANQUET_TRI`, `BANQUET_SHELTER` (10 places debout sous l'abri, réparties
  autour de `Accès à l'abri`).
- Dans `BALANCE` :
  - poste de secours : `firstAidCost 2000`, `boboChance 0.08`, `boboFrom 40`, `boboTo 250`, `malaiseAfter 200`,
    `malaiseChance 0.33`, `careSec 10`, `careBonus 0.25`, `hurtDrain 0.15`, `firstAidQueueMax 4` ;
  - banquet : `banquetCost 3000`, `banquetRadius 25`, `banquetEatSec 20`, `banquetBonus 0.1`, `banquetShelter 10`.

- [ ] Copier les modèles, les compresser et les convertir.
- [ ] Mesurer : empreinte, repères, clips. Choisir les cases :
  - poste de secours : 3 × 3 cases ;
  - banquet : 7 × 6 cases ;
  - le pied d'allée de chacun est la case qui contient le repère d'accès, en avançant d'une case vers l'avant.
- [ ] Écrire `firstaid.js` et `banquet.js` avec les valeurs mesurées. Ajouter les réglages.
- [ ] Ajouter à `config.test.js` : 36 places assises, 12 abritées ; chaque repère dans l'empreinte.
- [ ] `npx vitest run tests/sim/config.test.js` doit passer.

### Task 2: Les blessures des visiteurs

**Files:**
- Create: `src/sim/injury.js`
- Modify: `src/sim/visitors.js` (mood `'hurt'`, la fuite vers le poste, le malaise)
- Modify: `src/render/bubbles.js` (`bubble-hurt` : croix de secours)
- Test: `tests/sim/injury.test.js`, `tests/render/bubbles.test.js`

**Interfaces:**
- `initInjury(v, rng)` : à l'entrée, `v.boboAt` vaut un âge tiré entre `boboFrom` et `boboTo` avec la probabilité
  `boboChance`, sinon `null`.
- `updateInjury(v, ctx, dt)` :
  - à `v.boboAt`, `v.hurt = { kind: 'bobo', since: age }` ;
  - une seule fois après `malaiseAfter`, avec la probabilité `malaiseChance` : `v.hurt = { kind: 'malaise' }`.
- `hurtTarget(v, ctx)` : le poste le plus proche dont le pied est une allée (`nearestService`), ou `null`.
  - Sans poste : la satisfaction baisse de `hurtDrain`, `v.hurt` est effacé et le visiteur continue.
- La fuite : `scare()` met `v.hurt = { kind: 'fright' }`. Dans `chooseTarget`, un visiteur en fuite va au poste le
  plus proche s'il y en a un, sinon à la sortie (comme avant).
  - Ruling à noter au journal : le spec dit « une fois le monstre rattrapé » ; on court directement au poste, qui est
    un lieu sûr. C'est plus simple et se voit mieux.
- L'humeur : `v.hurt` donne le mood `'hurt'` (après `'scared'` tant qu'il fuit).
- Un visiteur blessé choisit le poste avant tout autre besoin (`needTarget`).

**Tests :**
- un bobo arrive à `boboAt` ;
- sans poste, le visiteur perd `hurtDrain` et continue sa visite ;
- avec un poste, un visiteur en fuite y court au lieu de la sortie ;
- `hasBubble('bubble-hurt')`.

### Task 3: Le poste de secours (règles)

**Files:**
- Create: `src/sim/firstaid.js`
- Modify: `src/sim/build.js` (`BUILDING_DEFS.firstAid` ; `placeBuilding` avec `#placeFootprint('firstAid', …, () =>
  ({ care: newCare() }))`)
- Modify: `src/sim/visitors.js` (`arrive` pour `target.kind === 'firstAid'` ; l'état `'firstAid'` ; exclu de `scare()`)
- Modify: `src/sim/world.js` (`updateFirstAids(ctx, dt)`), `src/sim/save.js` (rien de plus si `b.care` est sérialisé
  avec le bâtiment ; à vérifier)
- Test: `tests/sim/firstaid.test.js`

**Interfaces:**
- `firstAidLayout`, `firstAidOf`, `checkFirstAid`, `autoFirstAidRot`, `firstAidTile(grid, b)`, avec la raison
  d'échec `'firstAidNoPath'`.
- `b.care = { queue: [ids], patient: id | null, phase: 'idle' | 'fetch' | 'toRoom' | 'onTable' | 'store' |
  'care' | 'storeUp' | 'out' | 'back', t, doors: { entry, room } ('open' | 'closed'), store ('up' | 'down'),
  nurse: { x, y, face } }`, en tuiles du monde.
- `joinFirstAid(v, ctx, b)` : le visiteur entre dans la file (place selon son rang : `Attente_Accueil`, puis vers
  `Seuil_Entree`, puis l'allée). Refusé si la file dépasse `firstAidQueueMax`.
- `updateFirstAidVisitor(v, ctx, dt)` : le visiteur suit la phase du poste. Sur la table, `v.care = { pose: 'sit' |
  'lie' }` : `'sit'` pour un bobo, `'lie'` pour une frayeur ou un malaise. Pendant `'care'`, il est caché.
- `updateFirstAids(ctx, dt)` : la machine à états de chaque poste.
  - L'infirmière va chercher le premier de la file, l'accompagne par la porte de la salle (qui s'ouvre puis se
    ferme) jusqu'à la table, et la porte se ferme.
  - Le store descend (1,2 s), puis les soins durent `careSec`, puis le store remonte.
  - Le patient sort : `v.hurt = null`, satisfaction `+careBonus`, il reprend sa visite. L'infirmière retourne à
    l'accueil.
- Les patients dont le visiteur a quitté le parc sont libérés au passage, comme `placesOf`.
- Démolition : les visiteurs encore dedans reprennent leur visite, comme pour les toilettes.

**Tests :**
- deux blessés : un seul sur la table à la fois, l'autre attend ;
- la phase passe par la descente du store, puis les soins, puis la remontée ;
- après les soins, `hurt` est effacé et la satisfaction a augmenté ;
- frayeur → `'lie'`, bobo → `'sit'` ;
- poste démoli pendant les soins : le patient reprend sa visite ;
- sauvegarde puis rechargement en plein soins : les soins se terminent.

### Task 4: Le banquet (règles)

**Files:**
- Create: `src/sim/banquet.js`
- Modify: `src/sim/build.js` (`BUILDING_DEFS.banquet`, `#placeFootprint('banquet', …, () => ({ seats: newSeats(),
  fountain: null, shelter: newShelter() }))`)
- Modify: `src/sim/visitors.js` :
  - après l'achat au snack (`v.ate = true`), `goEat(v, ctx)` envoie au banquet libre le plus proche, dans
    `banquetRadius`, au lieu de rester en `'shopping'` ;
  - la soif : `THIRST_SERVICES` gagne `'banquet'` (sa fontaine) ;
  - l'état `'banquet'`.
- Modify: `src/sim/refuge.js` : `seekShelter` prend aussi les banquets qui ont des places d'abri libres.
- Test: `tests/sim/banquet.test.js`

**Interfaces:**
- `banquetLayout`, `banquetOf`, `checkBanquet`, `autoBanquetRot`, `banquetTile(grid, b)`, avec la raison d'échec
  `'banquetNoPath'`.
- `b.seats` (37 ids ou `null`), `b.fountain` (id ou `null`), `b.shelter` (10 ids ou `null`) ; libérés au passage
  comme `placesOf`.
- `v.feast = { id, seat, phase: 'in' | 'sit' | 'eat' | 'tri' | 'out' | 'drink' | 'shelter', t }`.
  - Pour manger : entrée, approche de la place, assis (`seat < 36`) ou debout (37e place), `banquetEatSec`, puis le
    tri, la sortie, et satisfaction `+banquetBonus`.
  - Pour boire : approche de la fontaine, boire (`FOUNTAIN_SEC.drink`), puis `drink(v)`.
  - Pour s'abriter : une place sous l'abri, jusqu'à la fin de la pluie.
- La pluie : `rainDrain` épargne un convive assis à une place `sheltered`.

**Tests :**
- après un achat au snack, le visiteur s'assoit au banquet, mange, passe au tri, puis repart plus content ;
- banquet plein : il mange au snack comme avant ;
- la fontaine du banquet étanche la soif ;
- sous la pluie, un convive des tables 5 ou 6 ne perd rien ; les visiteurs proches viennent sous l'abri, au plus 10 ;
- banquet démoli pendant un repas : le convive reprend sa visite.

### Task 5: La 3D

**Files:**
- Create: `src/render3d/firstaid3d.js`, `src/render3d/banquet3d.js`
- Modify: `src/render3d/park-scene.js`

**Interfaces:**
- `buildFirstAid(model, b, T)` → un groupe avec :
  - `userData.setDoors({ entry, room })`, `setStore('up' | 'down')`, `setLit(dark)` (la lanterne du porche),
    `setRoof(visible)`, `update(dt)` ;
  - les clips joués une fois chacun, comme les portes des toilettes.
- `buildBanquet(model, b, T)` → un groupe ; `userData.setFlow(drinking)` montre le jet de la fontaine s'il existe
  dans le modèle (`Sortie_Eau`, `Sommet_Jet` : à vérifier ; sinon, rien).
- Dans `ParkScene` :
  - `addBuilding` pour `firstAid` (modèle `poste-secours`) et `banquet` (modèle `banquet`) ;
  - `syncServices` : portes, store, lanterne ; le toit caché quand la caméra est à moins de 18 m du poste ;
  - l'infirmière : une figure par poste, modèle `person-women-formal`, ses vêtements teintés en blanc, `Walk` ou
    `Idle` selon `b.care.nurse` ;
  - les patients : assis sur la table avec `seatedPose`, ou allongés (le corps couché à la hauteur de
    `Patient_Table_Soins`), cachés pendant `'care'` ;
  - les convives : assis avec `seatedPose`, comme au refuge ;
  - la course vers le poste en `Run` pour une frayeur ;
  - le portrait des deux bâtiments.

### Task 6: Menus, fiches, textes

**Files:**
- Modify: `src/render/ui.js` (`SERVICES` gagne `'firstAid'` et `'banquet'` ; leurs prix, leur aide ; leurs fiches)
- Modify: `src/render/GameScene.js` (pose, rotation automatique, fantôme, comme les toilettes)
- Modify: `src/i18n/fr.js` :
  - `furniture.*`, `building.*`, `*.help`, `*.hint`, `error.firstAidNoPath`, `error.banquetNoPath` ;
  - l'humeur `visitor.mood.hurt` (« Blessé ») ;
  - les textes des fiches : `firstAid.patient`, `firstAid.queue`, `firstAid.nurse.*`, `banquet.seats`,
    `banquet.fountain`.
- Modify: `src/sim/parkmap.js` (rien de plus si ces deux bâtiments sont des bâtiments ordinaires sur le plan : à
  vérifier)

### Task 7: Vérification

- [ ] `npx vitest run` : tous les tests passent.
- [ ] Dans le navigateur (`?test`), poser un poste et un banquet, puis vérifier :
  - un bobo forcé est soigné : portes, store, infirmière, toit qui disparaît de près ;
  - une évasion forcée envoie les visiteurs au poste ;
  - un visiteur affamé mange assis au banquet puis passe au tri ;
  - la pluie remplit l'abri du banquet ;
  - aucune erreur dans la console.
- [ ] Notes de passation dans le dossier des notes partagées, et journal tenu à jour.
