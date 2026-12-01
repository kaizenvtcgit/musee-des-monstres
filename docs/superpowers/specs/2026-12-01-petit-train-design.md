# Petit Train du Musée — conception

## Pourquoi
Le Petit Train est **la première attraction avec passagers** du musée. Les visiteurs font la queue à la gare, montent
dans des wagons panoramiques fermés et découvrent **plusieurs enclos en un seul tour**. Pour le joueur, l'intérêt est de
**composer un circuit** qui met en valeur ses monstres, et de l'agrandir au fil de la partie. Un trajet bien placé, qui
longe les enclos et ralentit devant les plus beaux, doit rapporter plus qu'une longue boucle qui passe loin de tout.

## Ce qui est décidé (avec l'utilisateur)
- **Gare + boucle.** Le joueur pose la gare de départ, puis trace une boucle qui revient à cette gare. Le train
  **roule sur pneus**, sans rails, sur un **itinéraire dédié**, hors des enclos.
- **Points d'observation** posés par le joueur près des enclos : le train y **ralentit**. On embarque et on débarque
  **seulement à la gare**.
- **Messages clairs** si le circuit est incomplet ou impraticable.
- **Évasion** d'un monstre près de l'itinéraire : les départs sont **suspendus**. La rame en circulation rejoint un
  **point protégé**, si le trajet jusqu'à lui est dégagé.
- **Un tour** : file d'attente, montée côté quai, tour, descente au retour. **Une seule rame** en V1, avec une
  **capacité réglable**.
- **La satisfaction** dépend des créatures **réellement observées** pendant le tour.
- **Portes côté quai** : elles ne s'ouvrent qu'à l'arrêt et se referment avant le départ. **Roues** : elles tournent
  selon le déplacement, les roues avant braquent, et les deux wagons **suivent la trajectoire** de la locomotive dans
  les virages.
- **Tracé case par case**, comme les allées et les ponts. Un virage tient dans les 3 cases d'un coin d'allée normal,
  avec un rayon d'une case (2,5 m) et un braquage d'environ 36°. Le flanc intérieur des wagons mord d'environ 50 cm sur
  le coin de la **4ᵉ case**, à l'intérieur du virage. **Cette case ne peut donc pas être un enclos ni un bâtiment**
  (elle peut être de l'herbe, une allée ou de la voie). Sinon, la case est rouge, avec le message « Virage trop serré
  contre l'enclos ». En ligne droite, la voie peut longer un mur d'enclos.
- **Modèles de l'utilisateur** (dans `C:\Users\Ju\Downloads\`) :
  - `gare_du_petit_train.glb` (les deux copies sont identiques) : quai en pierre et en chêne, zinc vert, laiton,
    émail crème, verre ambré. 20 maillages, environ 40 000 triangles, environ 8,2 × 6,7 m au sol et 7 m de haut. Sans
    animation.
  - `petit_train_du_musee.glb` : `Petit_Train_du_Musee` regroupe `Locomotive`, `Wagon_01` et `Wagon_02`, soit environ
    9 m de long et 2 m de large. Chaque véhicule a ses `Attelage_Avant` / `Attelage_Arriere` et ses roues
    `Roue_n_Droite/Gauche`, avec un axe en Z (le train avance en −X). La locomotive a des pivots de braquage
    (`Direction_Droite` / `Direction_Gauche`, qui portent `Roue_1_*`) et les points `Embarquement_Cabine_Droite/Gauche`.
    Chaque wagon a ses points `Embarquement_Droite/Gauche`. Six animations de portes :
    `Ouvrir_{Locomotive,Wagon_01,Wagon_02}_Porte_{Droite,Gauche}`. Banquettes en bois. Environ 119 000 triangles.
  - `conducteur_ferroviaire_anime (6).glb` (la dernière version) : squelette Mixamo, 1,84 m, 5 animations :
    `Walk` (marche sur place), `Entering_Car`, `Driving`, `Honking_Horn`, `Exiting_Car`. 17 Mo, environ 26 000
    triangles, 3 textures PNG.
- **Animations du conducteur** : `Walk` pour rejoindre la cabine (c'est le jeu qui le déplace), `Entering_Car` pour
  monter, `Driving` pendant le tour, `Honking_Horn` au klaxon, `Exiting_Car` pour descendre. Elles sont alignées sur la
  porte, le siège et le volant.
- **On réutilise** les systèmes de construction, de visiteurs et de sauvegarde existants.
- **On vérifie en jeu** un cycle complet, de la pose de la gare au retour des visiteurs, puis le rechargement du
  circuit après une sauvegarde.

## Approches envisagées
1. **Une couche « voie » sur la grille** (retenue). Chaque case garde son sol (`grass`, ou `path` pour un passage à
   niveau) et reçoit un champ `track` : l'id du circuit. Le circuit garde la liste ordonnée de ses cases et, au
   chargement, il remarque la grille (comme `markZipline` / `markPlatform`). On réutilise le tracé case par case des
   ponts (`traceToward`), le calcul de l'attrait des enclos (`enclosureAppeal`) et la sauvegarde, **sans changer
   `SAVE_VERSION`** : une ancienne sauvegarde n'a simplement pas de circuit.
2. **Un nouveau sol `track`**. Écarté : une case ne pourrait plus être à la fois allée et voie, donc les passages à
   niveau seraient des cas particuliers partout, et le format des cases sauvegardées changerait.
3. **Une voie libre, en courbes, hors grille**. Écartée par l'utilisateur, qui veut un tracé case par case, compatible
   avec des enclos serrés.

## Ce que fait le jeu

### La gare
- **Taille** : un rectangle de cases qui couvre le modèle (environ 4 × 3 cases, 10 × 7,5 m, à confirmer sur le modèle,
  le constructeur choisit l'échelle). Un de ses grands côtés est le **quai**. Il contient une **voie de quai droite
  d'au moins 4 cases**, assez pour la rame de 9 m, qui fait partie du circuit : c'est son début et sa fin. Le côté
  opposé est l'**entrée des visiteurs** et doit toucher une allée, comme les autres bâtiments (`touchesPath`). Le sens
  de marche du train est fixe : il entre par un bout du quai et ressort par l'autre.
- **Pose** : comme un bâtiment, sur des cases d'herbe libres, avec rotation (`ROTATABLE`). Prix : `trainStationCost`.
  **Une seule gare** en V1. Le bouton de la gare est grisé dès qu'elle existe.
- **La file d'attente** est dessinée sur les cases de la gare, côté visiteurs, le long du quai : les visiteurs y
  attendent en rang. Sa longueur est limitée (`trainQueueMax`). Quand la file est pleine, le train n'est plus proposé
  comme destination.

### La voie
- **Tracé** : on part de la sortie du quai et on trace case par case, en glisser-déposer comme un pont, en
  **plusieurs coups** si on veut. Chaque nouveau tronçon doit repartir du **bout libre** de la voie. La boucle est
  **fermée** quand le dernier tronçon atteint l'entrée du quai, dans le bon sens. Prix par case : `trainTrackCost`.
- **Où on peut poser une case de voie** : sur l'herbe libre, ou sur une allée (elle devient un **passage à niveau**).
  Jamais dans un enclos, sur un bâtiment, une décoration, un pont, un tunnel, une plateforme ou du mobilier d'allée.
  La voie ne se croise pas elle-même. Un virage est refusé si sa 4ᵉ case (voir plus haut) est un enclos ou un
  bâtiment. Un demi-tour sur place est refusé.
- **Passage à niveau** : la case reste une allée. Les visiteurs y passent, et le dessin montre la voie par-dessus
  l'allée, avec un marquage au sol. Quand le train arrive à moins de `trainCrossingLookAhead` d'un passage occupé par
  un visiteur, il ralentit puis s'arrête avant. Le conducteur **klaxonne** (`Honking_Horn`) et le train repart quand le
  passage est libre. Les visiteurs ne s'arrêtent pas sur un passage où le train est engagé : ils attendent sur la case
  d'avant.
- **On peut tracer une allée sur la voie** : la case devient un passage à niveau.
- **Pendant un tour** (choix du constructeur de la conception) : tant que la rame n'est pas à quai, on ne peut ni
  démolir une case de voie, ni poser ou agrandir quelque chose qui rendrait une case invalide (par exemple un enclos
  sur la 4ᵉ case d'un virage). L'aperçu est rouge avec « Attendez le retour du petit train ». Ainsi, la rame ne se
  retrouve jamais coupée de la gare, et il n'y a pas besoin de faire descendre des passagers en pleine voie.
- **Passages à niveau autorisés partout** sur la voie, virages compris, sauf sur la voie de quai (à l'intérieur de la
  gare). Une boucle ne peut donc pas enfermer une partie du parc : il suffit de tracer une allée par-dessus la voie.
- **Agrandir ou modifier** : le bulldozer enlève une case de voie (remboursée comme une allée). La boucle s'ouvre, le
  circuit devient **incomplet**, et le joueur retrace le tronçon manquant. On ne peut pas enlever les cases de voie de
  la gare : elles partent avec la gare. Démolir la gare enlève tout le circuit, points d'observation compris, avec le
  remboursement habituel.
- **États du circuit** (affichés dans le panneau de la gare et en survol) :
  - **Incomplet** : boucle ouverte. On voit en surbrillance le bout libre de la voie et le message « Circuit
    incomplet : reliez la voie à l'entrée du quai ».
  - **Impraticable** : la boucle est fermée, mais une case est devenue invalide après coup (par exemple un enclos
    agrandi qui mord un virage). Les cases fautives s'affichent en rouge avec leur raison.
  - **Suspendu** : un monstre s'est évadé près de la voie.
  - **En service.**
  Hors service, la rame reste ou revient à quai, et les départs n'ont pas lieu.

### Les points d'observation
- Ils se posent sur une case de voie **droite** qui longe un enclos (au moins un côté de la case touche un enclos).
  Prix : `trainViewpointCost`. Ils sont dessinés comme un petit panneau au bord de la voie : le constructeur peut le
  dessiner en code, il n'y a pas de modèle fourni.
- **Le train ralentit** à `trainViewSpeed` sur la case du point et sur la case de chaque côté.
- Ils n'enlèvent pas la voie et partent avec la case de voie qui les porte.

### Le tour
- **Choix des visiteurs** : quand le circuit est **en service** et que la file n'est pas pleine, la gare entre dans
  les destinations de `chooseTarget`. Son poids reflète la valeur du circuit (la somme de l'attrait des enclos
  qu'il longe, calculée quand le circuit change), et elle compte comme une visite (`visited`).
- **Billet** : `trainTicketPrice` encaissé au moment où le visiteur monte.
- **Départ** : la rame part quand elle est pleine (la `capacity` choisie), ou `trainMaxWaitSec` après la montée du
  premier passager. Sans passager, elle reste à quai.
- **Séquence à quai** : la rame s'arrête, les portes **côté quai** s'ouvrent (l'animation de chaque porte, jouée vers
  l'avant), les passagers descendent, puis ceux de la file montent un par un, chacun vers le point `Embarquement_*` de
  son véhicule. Les portes se referment (l'animation jouée à l'envers), le conducteur klaxonne, et la rame part.
- **Pendant le tour**, les passagers sont « dans le train » : ils ne marchent pas et sont dessinés assis sur les
  banquettes. **La pose assise est fabriquée dans le jeu** (décidé avec l'utilisateur) : sur le squelette des modèles
  de visiteurs (`person-*.glb.json`), qui n'ont pas d'animation assise, on plie les hanches et les genoux (et un peu le
  buste). C'est une pose fixe, sans mouvement, calée sur la hauteur des banquettes. Leur nombre de places vient du modèle, et la capacité réglable va de 1 à ce nombre. Le constructeur
  compte les places sur les banquettes.
- **Vitesses** : `trainSpeed` (environ 3 m/s) en ligne droite, `trainCurveSpeed` (environ 1,5 m/s) dans les virages,
  `trainViewSpeed` (environ 0,7 m/s) aux points d'observation. Le train accélère et freine en douceur.
- **Retour** : la rame s'arrête à quai et les passagers descendent du côté quai. Ils ressortent par l'entrée visiteurs
  de la gare et reprennent leur visite.

### Ce que les passagers voient (la satisfaction)
- À chaque pas de simulation, pour chaque enclos à moins de `trainViewRadius` cases du train (en partant de la case où
  il se trouve), on ajoute l'attrait de l'enclos (`enclosureAppeal`, qui compte déjà les monstres cachés dans leur
  abri, les décorations et l'habitat), **multiplié par le temps passé**, et **pondéré par la distance** (pleine valeur
  sur une case qui touche l'enclos, moins à mesure qu'on s'éloigne). Rouler lentement devant un enclos rapporte donc
  plus.
- On retient aussi **les monstres distincts vus**. Chaque monstre vu pendant au moins `trainSeenMinSec` compte.
- **À la descente**, la satisfaction gagnée est `trainSatisfaction` × une fonction croissante et plafonnée du total vu.
  Elle est **diminuée par l'ennui** : chaque seconde passée sans enclos en vue coûte `trainBoredomPerSec`. Ainsi, une
  longue boucle loin des enclos peut donner moins qu'un court circuit bien placé.
- Le panneau de la gare affiche les **derniers tours** : passagers, monstres vus, satisfaction moyenne. Le joueur voit
  ainsi si son tracé marche.

### Évasion d'un monstre
- **Danger** : un monstre `escaped` à moins de `trainDangerRadius` cases d'une case de voie (ou de la gare). Les
  **départs sont suspendus** tant qu'il dure, avec un message « Petit train suspendu : monstre en liberté ». La file
  d'attente ne se vide pas, mais personne n'embarque.
- **La rame en circulation** cherche le prochain **point protégé** devant elle, dans le sens de marche. **En V1, il n'y
  en a qu'un : la gare.** Elle y va si aucune case de voie entre elle et la gare n'est en danger, puis elle attend à
  quai, portes fermées, et les passagers ne descendent qu'à la fin de l'alerte. Si le trajet n'est pas dégagé, **elle
  s'arrête là où elle est**, portes fermées : les wagons sont fermés, les passagers restent à l'abri. Elle repart quand
  le danger est passé. Elle ne recule jamais.
- Les passagers ne fuient pas (ils sont à l'abri), mais ils perdent un peu de satisfaction (`trainScare`).

### Le conducteur
- **Il vit à la gare.** Quand le circuit passe **en service** pour la première fois (ou y repasse après avoir été
  incomplet ou impraticable), il sort de la gare. **Pendant une suspension (monstre évadé), il reste dans la cabine**
  (`Driving`) : c'est lui qui conduit la rame jusqu'au point protégé ou qui l'arrête. Il **marche** (`Walk` en boucle, le jeu le déplace à la
  vitesse de sa foulée) jusqu'au point `Embarquement_Cabine` côté quai, se tourne vers la porte, la porte de la
  locomotive s'ouvre, il joue `Entering_Car` et se retrouve sur le siège. La porte se referme. Il joue ensuite
  `Driving` en boucle pendant le service, aussi à quai.
- **Klaxon** (`Honking_Horn`, joué une fois puis retour à `Driving`) : au départ de la gare, et devant un passage à
  niveau occupé.
- Quand le circuit **sort de service** (incomplet ou impraticable), la rame revient à quai, s'il le peut. Le
  conducteur joue `Exiting_Car`, puis **marche** jusqu'à la gare et disparaît dedans.
- **Alignements** à régler par le constructeur : le pied du conducteur sur `Embarquement_Cabine` au début
  d'`Entering_Car`, son bassin sur le siège et ses mains sur le volant à la fin, la porte ouverte pendant la montée.
  Il peut décaler, tourner ou caler l'animation sur les nœuds de la locomotive.

### Le mouvement de la rame
- La voie devient **une courbe continue** : des droites passant au centre des cases, des arcs de rayon d'une case dans
  les virages, et le quai droit. Elle est paramétrée par la distance parcourue `s` (en mètres) et se referme sur
  elle-même.
- La rame a une position `s` (celle de l'essieu arrière de la locomotive) et une vitesse. **Chaque essieu de chaque
  véhicule** est placé sur la courbe à sa propre distance derrière l'essieu de tête (les écarts viennent des nœuds
  `Roue_*` et `Attelage_*` du modèle). Chaque véhicule est orienté de son essieu arrière vers son essieu avant. Les
  wagons **suivent ainsi exactement la trajectoire** de la locomotive.
- **Roues** : rotation = distance parcourue / rayon de la roue, mesuré sur le modèle. **Braquage** des roues avant de
  la locomotive (`Direction_*`) : l'angle `atan(empattement / rayon de la courbe)` sous l'essieu avant, avec un angle
  différent pour la roue intérieure et la roue extérieure (Ackermann).
- **Le quai** : la rame s'arrête avec ses portes devant les places de la file.

### Sauvegarde
- `builder.trains` (une `Map`, comme `ziplines`) : `{ id, station: { x0, y0, rot }, tiles: [{tx, ty}] (dans l'ordre
  depuis la sortie du quai), viewpoints: [{tx, ty}], closed, capacity, price, run: { s, speed, phase, phaseT, doors,
  passengers: [visitorId], driver: { state, t, pos } }, stats }`.
- Au chargement, `markTrain` remarque `track` (et la gare, comme un bâtiment) sur la grille à partir de `tiles` et
  recalcule la courbe. Un tour en cours **reprend là où il était** : les passagers sont dans `run.passengers`, et les
  visiteurs ont un état `riding` qui ne marche pas. Les anciennes sauvegardes n'ont pas de `trains`, donc pas de
  circuit.
- On reste en `SAVE_VERSION` 1.

### Le rendu et les modèles
- Les trois modèles sont convertis en `.glb.json` (`scripts/3d/glb-to-json.mjs`), comme les autres, et chargés par
  `visit.js`. **On les allège** : le train vise environ 30 000 triangles, le conducteur des textures de 1024 px en
  WebP, et la gare reste telle quelle si les performances le permettent. Il faut garder intacts les noms des nœuds
  utilisés (roues, directions, attelages, points d'embarquement, portes, os du conducteur) et les animations.
- Un nouveau module `src/render3d/train3d.js` (comme `zipline3d.js`) dessine la gare, la voie (une bande de bitume ou
  de pavés qui suit la courbe, avec ses bordures et le marquage des passages à niveau), les panneaux des points
  d'observation, la rame, les passagers assis et le conducteur.

### L'interface
- Un menu « Petit train » dans la barre de construction, avec trois outils : **Gare**, **Voie** et **Point
  d'observation**. Chaque outil montre l'aperçu vert ou rouge habituel, avec la raison et le prix.
- **Panneau de la gare** (quand on la sélectionne) : l'état du circuit, sa longueur, le nombre de points
  d'observation, un réglage de **capacité** (de 1 au nombre de places), le **prix du billet** (de base
  `trainTicketPrice`, réglable comme le prix d'entrée), la file d'attente et les derniers tours.
- Les textes vont dans `src/i18n/fr.js`.

### Réglages (balance.js)
`trainStationCost`, `trainTrackCost`, `trainViewpointCost`, `trainTicketPrice`, `trainQueueMax`, `trainMaxWaitSec`,
`trainSpeed`, `trainCurveSpeed`, `trainViewSpeed`, `trainCrossingLookAhead`, `trainViewRadius`, `trainSeenMinSec`,
`trainSatisfaction`, `trainBoredomPerSec`, `trainDangerRadius`, `trainScare`. Le constructeur choisit des valeurs de
départ cohérentes avec la tyrolienne (3 000 €) et le pupitre, puis les ajuste avec `scripts/balance-sim.js`.

## Hors du périmètre (V1)
- Plusieurs rames, plusieurs gares, des gares intermédiaires et des aiguillages.
- Des points protégés autres que la gare.
- Des visiteurs qui descendent en route.
- La marche arrière du train.

## Ce qui serait un échec, même si ça marche
- Une rame dont les wagons glissent en travers, coupent les virages ou traversent un mur d'enclos.
- Des portes qui s'ouvrent pendant que le train roule, ou du mauvais côté.
- Des pieds du conducteur qui glissent pendant `Walk`, ou un conducteur qui monte « à côté » de la porte.
- Des visiteurs coincés d'un côté de la boucle sans que le joueur comprenne qu'il lui suffit de tracer une allée
  par-dessus la voie (le panneau de la gare le signale quand des enclos ou des bâtiments ne sont plus reliés à
  l'entrée).
- Un circuit qui disparaît ou change après un rechargement.
- Un parc qui rame à cause du poids des modèles.

## Laissé au constructeur
L'échelle exacte de la gare et son empreinte en cases ; le nombre de places ; les écarts entre les essieux ; les
valeurs de départ des réglages ; la forme exacte de la fonction de satisfaction (croissante, plafonnée, avec un coût
d'ennui) ; le dessin de la voie et des panneaux ; la façon d'alléger les modèles ; le découpage du code entre
`src/sim/train.js` et `src/render3d/train3d.js`.

## Vérification
En jeu (aperçu du navigateur et mode test) : poser la gare, tracer une boucle avec un passage à niveau et deux points
d'observation, voir les messages « incomplet » puis « en service », regarder un visiteur faire la queue, monter, faire
le tour et descendre, avec l'argent encaissé et la satisfaction mise à jour. Provoquer une évasion près de la voie
pendant un tour. Sauvegarder pendant un tour, recharger, et vérifier que le circuit, la rame, les passagers et le
conducteur sont là où ils étaient. Ajouter des tests unitaires (`tests/`) pour la validation du tracé, la fermeture de
la boucle, la courbe, le suivi des wagons, le calcul de ce qui est vu et la sauvegarde.
