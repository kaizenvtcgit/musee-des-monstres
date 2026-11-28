# Souterrains sous les bassins — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un mode « Souterrain » de l'outil Allée qui pose un tunnel vitré en ligne droite sous un bassin, emprunté par les visiteurs, avec le kraken qui vient au-dessus.

**Architecture:** Calqué sur les ponts (`src/sim/bridge.js`) sans les toucher : `src/sim/tunnel.js` (vérification, hauteur des personnes), champs de case `tunnel` / `ramp`, `builder.tunnels`. La vue 3D creuse une fosse sous le tube, pose un tube de verre et un escalier à chaque bout.

**Tech Stack:** JS (ES modules), Vite, three.js, Phaser (scène cachée), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-28-souterrains-design.md`

## Global Constraints

- Seulement sous des enclos dont `HABITAT_FAMILY[habitat] === 'water'`.
- Tracé en ligne droite (`straightLine`, `src/render/pathline.js`).
- `BALANCE.tunnelCostPerTile = 80`, `BALANCE.tunnelViewBonus = 0.5`, `BALANCE.tunnelFloor = -3.4` (m, sol du tube).
- Textes en français dans `src/i18n/fr.js`. Ne pas toucher aux changements non committés de l'utilisateur ; ne rien committer sans demander.

## Review Focus

- Un visiteur dans le tube quand on démolit le souterrain : remonté à la rampe la plus proche (test dans Task 1).
- Une allée qui longe le bassin et passe sur une case de rampe sans descendre : reste en surface (test `personDepth`).
- Ancienne sauvegarde (cases à 3 valeurs, pas de `tunnels`) : se charge (test save).
- Un pont et un tunnel sur la même case : refusé dans les deux sens (tests).
- Changer l'habitat d'un bassin traversé en habitat sec : refusé, si cette action existe.

---

### Task 1: Simulation (pose, marche, démolition, sauvegarde)

**Files:** Create `src/sim/tunnel.js`, `tests/sim/tunnel.test.js` ; Modify `src/sim/grid.js`, `build.js`, `pathfinding.js`, `visitors.js`, `save.js`, `world.js`, `src/config/balance.js`.

**Interfaces (produces):**
- `checkTunnel(grid, builder, start, end)` → `{ ok, tube, ramps:[{tx,ty,dx,dy}], paths, cost }` ou `{ ok:false, reason, bad }` ; raisons `tunnelTooShort`, `tunnelNoWater`, `tunnelNotWater`, `tunnelEnds`, `tunnelBlocked`.
  Le tube = cases d'enclos du tracé (contiguës), rampes = case juste avant / après, pieds = case au-delà.
- `personDepth(tunnels, p, prevH)` → hauteur (≤ 0) pour la vue 3D, comme `personHeight`.
- `builder.placeTunnel(start, end)`, `removeTunnel(id)`, `tunnelAt(tx, ty)`, `builder.tunnels`, `builder.onTunnelRemoved`.
- Grille : `tile.tunnel`, `tile.ramp`, `setTunnel`, `setRamp`, `isTunnel` ; `canStep` et `isWalkable` traitent tunnel/rampe comme pont/escalier.

- [ ] Tests : pose valide (tube, rampes, prix 80/case + allées), refus sous enclos sec, refus sur pont, chemin des visiteurs à travers le tube, entrée seulement par la rampe, `accessTiles` contient les cases du tube, bonus de regard, démolition (tout le tunnel, remboursement, visiteur remonté), démolir le bassin enlève le tunnel, sauvegarde aller-retour + ancienne sauvegarde.
- [ ] Implémenter, `npx vitest run` vert.

### Task 2: Outil Allée, mode souterrain

**Files:** `src/render/GameScene.js`, `src/render/ui.js`, `src/render/ui.css`, `src/i18n/fr.js`.

- [ ] `this.tool.under` (bouton « Souterrain » dans le menu de l'outil Allée, touche U) ; aperçu de `checkTunnel` (vert / rouge, prix), pose au relâché via `placeTunnel`.

### Task 3: Vue 3D

**Files:** `src/render3d/park-scene.js` (+ `src/render3d/tunnel3d.js` pour la géométrie).

- [ ] Fosse sous les cases du tube (fond à `tunnelFloor`, parois), tube de verre (arceaux), escaliers dans un trou de l'allée aux rampes, eau plus claire au-dessus ; `heightOf` utilise `personDepth` ; reconstruit quand la grille change.

### Task 4: Kraken curieux

**Files:** `src/render/wander.js`, `src/render/GameScene.js`, `tests/render/wander.test.js`.

- [ ] `w.lure` (point ou null) : à la fin d'un repos, 1 fois sur 3, le but est ce point (ramené dans les limites). GameScene le fixe pour un monstre qui nage quand des visiteurs sont dans un tube de son bassin. Test dans `wander.test.js`.

### Task 5: Vérification

- [ ] `npx vitest run` ; en jeu (`?test`) poser un tunnel sous le bassin du kraken, voir des visiteurs le traverser, capture depuis le tube.
