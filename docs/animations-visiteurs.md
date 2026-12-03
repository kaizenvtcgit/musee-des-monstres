# Les animations des visiteurs

Deux tableaux, rangés par activité dans l'ordre où les faire :
- **Tableau 1 :** les animations **sans accessoire** (le visiteur seul) ;
- **Tableau 2 :** les animations **avec un objet** qui apparaît dans sa main ou devant lui.

Une animation qui sert à plusieurs activités n'est écrite qu'une fois, dans la première activité où elle sert. Les
activités suivantes la rappellent dans la ligne « Déjà faites », sans la refaire.

**Déjà dans le jeu** (rien à faire) : `Idle` (attendre), `Walk` (marcher), `Run` (courir), `Wave` (saluer).

« Boucle » : se répète tant que le visiteur fait la chose. « Une fois » : se joue une fois, puis il passe à la suite.

Priorités :
- ★★★ : remplace un « bricolage » visible aujourd'hui (par exemple le visiteur assis d'un coup, sans transition),
  ou est indispensable à un nouveau bâtiment.
- ★★ : rend une activité bien plus vivante.
- ★ : bonus.

---

## Tableau 1 : sans accessoire

### 1. Partout dans le parc (se déplacer, attendre, humeurs)

| N° | Animation | Ce qu'il fait | Boucle / une fois | Priorité |
|---|---|---|---|---|
| 1 | `Idle_Queue` | attend dans une file : tape du pied, regarde devant lui | boucle | ★★ |
| 2 | `Idle_Look` | regarde autour de lui (variante d'attente, pour que tout le monde ne bouge pas pareil) | boucle | ★ |
| 3 | `Walk_Tired` | marche lentement, épaules basses (visiteur qui s'ennuie, qui repart déçu) | boucle | ★ |
| 4 | `Bored` | bâille, soupire | une fois | ★ |
| 5 | `Hungry` | se tient le ventre | une fois | ★ |
| 6 | `Thirsty` | s'évente avec la main, s'essuie le front | une fois | ★ |
| 7 | `Cheer` | saute de joie, bras en l'air | une fois | ★ |
| 8 | `Scared` | sursaute, recule, se protège avec les bras (un monstre s'échappe, juste avant de courir) | une fois | ★★ |

### 2. Enclos et spectacle de nourrissage

| N° | Animation | Ce qu'il fait | Boucle / une fois | Priorité |
|---|---|---|---|---|
| 9 | `Point` | montre un monstre du doigt | une fois | ★★ |
| 10 | `Clap` | applaudit (fin du spectacle de nourrissage) | une fois | ★★ |

Déjà faites : `Wave`, `Cheer`, `Scared`.

### 3. Pupitres des enclos et plan du parc

| N° | Animation | Ce qu'il fait | Boucle / une fois | Priorité |
|---|---|---|---|---|
| 11 | `Read` | penche la tête, main au menton, suit le texte du doigt | boucle | ★★ |

### 4. Borne d'eau du Kelpie

| N° | Animation | Ce qu'il fait | Boucle / une fois | Priorité |
|---|---|---|---|---|
| 12 | `Drink_Fountain` | se penche sur le jet et boit (environ 3 s) | une fois | ★★★ |

Déjà faite : `Idle_Queue` (attendre son tour).

### 5. Toilettes

| N° | Animation | Ce qu'il fait | Boucle / une fois | Priorité |
|---|---|---|---|---|
| 13 | `Walk_Hurry` | marche pressée, un peu tortillée | boucle | ★ |
| 14 | `Idle_Pressed` | attend en se tortillant, jambes croisées | boucle | ★★ |
| 15 | `Door_Open` | pousse une porte et entre | une fois | ★★ |

### 6. Refuge de la gargouille (pluie)

| N° | Animation | Ce qu'il fait | Boucle / une fois | Priorité |
|---|---|---|---|---|
| 16 | `Run_Rain` | court, les mains sur la tête | boucle | ★★ |
| 17 | `Idle_Shelter` | debout à l'abri, se frotte les bras, secoue l'eau | boucle | ★★ |
| 18 | `Sit_Down` | s'assoit sur un banc (hanches à environ 45 cm à la fin) | une fois | ★★★ |
| 19 | `Sit_Idle` | assis, attend | boucle | ★★★ |
| 20 | `Sit_Up` | se relève | une fois | ★★★ |
| 21 | `Sit_Talk` | assis, discute avec des gestes des mains | boucle | ★ |

### 7. Veillée des légendes

| N° | Animation | Ce qu'il fait | Boucle / une fois | Priorité |
|---|---|---|---|---|
| 22 | `Sit_Listen` | assis, écoute la conteuse, hoche la tête | boucle | ★★ |
| 23 | `Sit_Clap` | applaudit assis (fin du conte) | une fois | ★★ |

Déjà faites : `Sit_Down`, `Sit_Idle`, `Sit_Up`.

### 8. Petit train

| N° | Animation | Ce qu'il fait | Boucle / une fois | Priorité |
|---|---|---|---|---|
| 24 | `Sit_Wave` | fait coucou aux monstres, assis | une fois | ★ |

Déjà faites : `Idle_Queue`, `Sit_Down`, `Sit_Idle`, `Sit_Up`.

### 9. Mini-golf

| N° | Animation | Ce qu'il fait | Boucle / une fois | Priorité |
|---|---|---|---|---|
| 25 | `Golf_Happy` | petit poing serré de joie après un trou | une fois | ★ |

Déjà faites : `Idle_Queue`, `Clap`. Le reste du golf se fait avec le putter : voir le tableau 2.

### 10. Labyrinthe

| N° | Animation | Ce qu'il fait | Boucle / une fois | Priorité |
|---|---|---|---|---|
| 26 | `Lost` | regarde à gauche et à droite, se gratte la tête (à un carrefour) | une fois | ★★ |

### 11. Tyrolienne

| N° | Animation | Ce qu'il fait | Boucle / une fois | Priorité |
|---|---|---|---|---|
| 27 | `Zip_Hang` | suspendu dans le harnais, jambes qui pendent, mains sur les sangles (le harnais fait partie de la tyrolienne) | boucle | ★★★ |
| 28 | `Zip_Yell` | bras écartés, crie de joie | une fois | ★ |

### 12. Poste de secours de la Licorne

Le patient attend à l'accueil, puis entre dans la salle de soins avec l'infirmière. Il s'assoit ou s'allonge sur la
table de soins, puis le store se baisse : on ne voit plus rien, donc pas d'autre animation.

| N° | Animation | Ce qu'il fait | Boucle / une fois | Priorité |
|---|---|---|---|---|
| 29 | `Lie_Down` | s'allonge sur la table de soins | une fois | ★★★ |

Déjà faites : `Idle_Queue` (attendre à l'accueil), `Door_Open`, `Sit_Down` (s'asseoir sur la table, au lieu de s'allonger).

### 13. Banquet des chapardeurs

Déjà faites : `Sit_Down`, `Sit_Idle`, `Sit_Up`, `Sit_Talk`, `Drink_Fountain` (la fontaine du banquet). Le repas se
fait avec des objets : voir le tableau 2.

---

## Tableau 2 : avec un objet

Pour chaque objet, deux façons de faire :
- soit il est dans le modèle, attaché à la main droite (`Wrist.R`) et caché quand il ne sert pas ;
- soit tu le fournis à part, et c'est moi qui l'accroche à la main.

### 1. Partout dans le parc

| N° | Animation | Ce qu'il fait | Objet qui apparaît | Boucle / une fois | Priorité |
|---|---|---|---|---|---|
| 30 | `Photo` | sort son téléphone et prend une photo d'un monstre | téléphone | une fois | ★ |

### 2. Snack et boutique de souvenirs

| N° | Animation | Ce qu'il fait | Objet qui apparaît | Boucle / une fois | Priorité |
|---|---|---|---|---|---|
| 31 | `Pay` | tend de l'argent ou une carte au vendeur | billet ou carte | une fois | ★★ |
| 32 | `Take_Food` | prend sa nourriture | gaufre (stand du Kraken) ou brochette (grill du Dragon) | une fois | ★★ |
| 33 | `Eat_Standing` | mange debout | la même nourriture | boucle | ★ |
| 34 | `Drink_Cup` | boit sa boisson | gobelet | une fois | ★ |
| 35 | `Take_Souvenir` | prend son souvenir | petit sac ou peluche | une fois | ★ |

### 3. Borne d'eau du Kelpie

| N° | Animation | Ce qu'il fait | Objet qui apparaît | Boucle / une fois | Priorité |
|---|---|---|---|---|---|
| 36 | `Fill_Bottle` | tient sa gourde sous le robinet, puis la referme (environ 5 s) | gourde | une fois | ★★★ |

### 4. Mini-golf

| N° | Animation | Ce qu'il fait | Objet qui apparaît | Boucle / une fois | Priorité |
|---|---|---|---|---|---|
| 37 | `Golf_Take` | prend sa balle et son putter au guichet | balle et putter | une fois | ★★ |
| 38 | `Golf_Aim` | se place et vise | putter (balle posée au sol) | boucle | ★★★ |
| 39 | `Golf_Putt` | tape la balle | putter | une fois | ★★★ |
| 40 | `Golf_PickUp` | se baisse et ramasse la balle dans le trou | putter et balle | une fois | ★★ |
| 41 | `Golf_Give` | rend le putter au guichet | putter | une fois | ★★ |

Pendant tout le parcours, le visiteur garde son putter à la main, y compris quand il marche entre deux trous.

### 5. Banquet des chapardeurs

| N° | Animation | Ce qu'il fait | Objet qui apparaît | Boucle / une fois | Priorité |
|---|---|---|---|---|---|
| 42 | `Walk_Tray` | marche jusqu'à sa place en portant un plateau | plateau avec assiette | boucle | ★★ |
| 43 | `Sit_Eat` | mange à table | fourchette (l'assiette est posée sur la table) | boucle | ★★★ |
| 44 | `Sit_Drink` | boit à table | chope | une fois | ★★ |
| 45 | `Throw_Trash` | jette ses déchets au tri en repartant | papier ou déchets du repas | une fois | ★★ |

---

## Le minimum pour commencer

1. `Sit_Down`, `Sit_Idle`, `Sit_Up` (n° 18 à 20) : refuge, veillée, petit train, poste de secours, banquet.
2. `Drink_Fountain` (n° 12) et `Fill_Bottle` (n° 36) : la borne d'eau.
3. `Idle_Queue` (n° 1) : toutes les files d'attente.
4. `Zip_Hang` (n° 27) : la tyrolienne.
5. `Lie_Down` (n° 29) : le poste de secours.
6. `Golf_Aim` et `Golf_Putt` (n° 38 et 39) : le mini-golf.
7. `Sit_Eat` (n° 43) : le banquet.

## Pour que les animations marchent directement dans le jeu

- Même squelette que les visiteurs actuels : `Root, Body, Hips, Abdomen, Torso, Chest, Neck, Head`,
  `Shoulder / UpperArm / LowerArm / Wrist` (.L et .R), les doigts (`Index, Middle, Ring, Pinky, Thumb`) et
  `UpperLeg / LowerLeg / Foot` (.L et .R).
- Le même nom de clip sur les 4 modèles : homme décontracté, femme décontractée, homme en costume, femme habillée.
- Animations sur place : le jeu déplace lui-même le visiteur. Seules exceptions : s'asseoir et s'allonger.
- Une boucle finit dans la même pose qu'au début.
