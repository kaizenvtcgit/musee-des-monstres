# Souterrains sous les bassins — design

## Pourquoi

Pouvoir faire passer une allée **sous un bassin** (celui du kraken surtout) dans un **tunnel vitré**, comme dans les grands
aquariums : les visiteurs voient la pieuvre et ses tentacules au-dessus d'eux. C'est un raccourci et le meilleur point de vue du parc.

## Objectifs

- Un **mode « Souterrain »** dans l'outil Allée : un bouton dans le menu de l'outil, ou la touche **U**, l'allume et l'éteint.
  L'aperçu est bleuté quand il est allumé.
- On trace **en ligne droite** comme une allée (appuyer, glisser, relâcher), d'une allée ou de l'herbe d'un côté du bassin à l'autre côté.
- Une **rampe** à chaque bout (la case juste avant le bassin), descendant depuis l'allée : seul accès, comme l'escalier d'un pont.
- Au-dessus, rien ne change : monstres, décorations, abris restent dans le bassin.
- Les visiteurs l'empruntent comme une allée et peuvent **s'y arrêter pour regarder le bassin**, avec un bonus de satisfaction.
- Le **kraken vient de temps en temps au-dessus du tube** quand des visiteurs y sont.

## Hors sujet

- Pas de souterrain sous un enclos sec (lave, forêt, glace, ténèbres) : **seulement les bassins** (famille d'habitat `water` : eau, récif, abysses).
- Pas de tracé en virage (ligne droite, comme l'outil Allée).
- Pas de tunnel et de pont sur la même case, pas de souterrains qui se croisent.

## Ce qui serait un échec

- Un souterrain posé en traçant une allée normale (le mode doit être visible et explicite).
- Un tunnel qui sort du bassin, ou dont les visiteurs ne peuvent pas sortir.
- Le kraken qui traverse le verre de façon visible ; un tunnel qu'on ne voit pas depuis la vue normale.
- Une ancienne sauvegarde qui ne se charge plus.

## Approches envisagées

1. **Souterrain à part, sur le modèle des ponts** — **choisie** : marque `tunnel` sur la case, `builder.tunnels`, rampes comme les escaliers ;
   ne touche pas au code des ponts. Un peu de logique en double.
2. Ponts et tunnels fusionnés en « passages » à hauteur ± : moins de doublons mais refonte risquée des ponts et de leurs sauvegardes. Écartée.
3. Un étage souterrain de grille : trop lourd. Écartée.

## Comment ça marche

### Données (`src/sim/tunnel.js`, `grid.js`, `build.js`)

- Case : nouveau champ `tunnel` (id ou null) sur les cases de bassin traversées, et `ramp` (id) sur les deux cases de rampe.
- `builder.tunnels` : id → `{ id, tube: [{tx,ty}], ramps: [{tx,ty,dx,dy}], price }`.
- `checkTunnel(grid, builder, start, end)` : ligne droite ; au moins une case de bassin ; toutes les cases d'enclos du tracé dans des bassins
  (sinon `tunnelNotWater`) ; bouts hors enclos sur allée ou herbe libre ; pas de pont ni d'autre tunnel ; pied des rampes libre ou allée.
  Entre deux bassins, les cases d'herbe passent aussi en souterrain (la rampe ne remonte qu'aux bouts) — *choix du constructeur : on refuse
  plutôt un tracé qui sort du bassin au milieu (`tunnelBlocked`), plus simple et lisible.*
- Prix : `BALANCE.tunnelCostPerTile` = 80 par case sous le bassin, plus le prix d'allée pour les cases d'herbe.
- `grid.canStep` : on n'entre ou ne sort d'un tube que depuis son tube ou sa rampe ; une case `tunnel` est marchable même si son occupant est un enclos.
- Sauvegarde : chaque case `[ground, occupant, bridge, tunnel]` ; `builder.tunnels` enregistré ; une ancienne sauvegarde se charge sans souterrain.

### Visiteurs

- Trajets : case `tunnel` marchable comme un pont (pathfinding + `canEnter`), changement de niveau seulement par la rampe.
- Les cases de tunnel comptent dans `accessTiles` du bassin ; regarder depuis un tunnel : `+BALANCE.tunnelViewBonus` (50 %).

### Démolir

- Démolir sur un tube ou une rampe enlève tout le souterrain (remboursé) ; les allées des bouts restent.
- Démolir un bassin enlève d'abord ses souterrains. Changer un bassin en habitat sec : *choix du constructeur : refusé tant qu'un souterrain passe dessous.*

### Vue 3D (`park-scene.js`)

- Sous les cases du tube, le bassin est creusé en fosse (fond vers -3,4 m) ; le tube vitré (demi-cylindre de verre transparent sur un sol
  de pierre, arceaux métalliques) est posé au fond, son sommet sous la surface de l'eau (-0,12 m).
- Les rampes descendent de l'allée jusqu'au sol du tube, entre deux murets.
- Les visiteurs dans le tunnel sont dessinés à la hauteur du sol du tube (`personHeight` étendu) ; ils descendent et montent par les rampes.
- L'eau de surface reste ; on voit le tube à travers (eau assez transparente au-dessus de la fosse).

### Kraken

- Quand des visiteurs sont dans un tunnel de son bassin, le kraken choisit de temps en temps (≈ 1 fois sur 3 quand il choisit où aller)
  une case au-dessus du tube comme but de promenade, et s'y attarde un peu.

## Laissé au constructeur

- Aspect exact du verre, des arceaux et des rampes ; profondeur précise de la fosse.
- Fréquence exacte de la visite du kraken, prix et bonus (à ajuster en jouant).
- Textes français (`fr.js`).
