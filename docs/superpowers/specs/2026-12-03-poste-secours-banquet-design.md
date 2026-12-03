# Poste de secours de la Licorne et banquet des chapardeurs : conception

## Intention

Deux nouveaux bâtiments à poser dans le parc, à partir des modèles que tu as envoyés :

- `poste_secours_de_la_licorne_avec_banc_bois_naturel.glb` : le **poste de secours de la Licorne** ;
- `banquet_des_chapardeurs_v3.glb` : le **banquet des chapardeurs**.

Le poste de secours donne une suite à ce qui arrive aux visiteurs : la frayeur d'une évasion, un petit bobo, un
malaise de fatigue. Le banquet donne un endroit où manger ce qu'on a acheté au snack.

Les deux suivent la façon de faire des services du parc (toilettes, refuge) : un bâtiment à poser au bord d'une
allée, des visiteurs qui y vont d'eux-mêmes, une fiche d'information, et rien d'autre à gérer pour le joueur.

**Ce qu'on ne fait pas :** les nouvelles animations des visiteurs (tu les prépares de ton côté :
docs/animations-visiteurs.md). En attendant, les visiteurs sont debout en `Idle` ou assis avec la pose faite par le
code, comme au refuge.

## Ce que j'ai mesuré dans les modèles

**Poste de secours** : 6,3 × 5,6 m, soit 3 × 3 cases.
- Repères :
  - `Acces_Allee` : l'arrivée de l'allée, devant, un peu à gauche.
  - `Seuil_Entree` : la porte d'entrée.
  - `Attente_Accueil` : l'attente à l'accueil.
  - `Personnel_Accueil` : la place de l'infirmière à l'accueil.
  - `Seuil_Salle_Soins` : la porte de la salle de soins.
  - `Approche_Table_Soins` : l'approche de la table de soins.
  - `Patient_Table_Soins` : la place du patient sur la table, à 84 cm de haut.
- Animations : `Ouvrir_Entree` / `Fermer_Entree`, `Ouvrir_Salle_Soins` / `Fermer_Salle_Soins` (0,9 s chacune), et
  `Descendre_Store_Salle_Soins` / `Remonter_Store_Salle_Soins` (1,2 s).
- Un toit amovible (`Toiture_Amovible`), une lanterne au porche (`Point_Lumiere_Porche`) et un banc dehors.

**Banquet** : 16 × 13 m, soit 7 × 6 cases.
- L'entrée au milieu du devant (`Entrée`), une allée centrale.
- 6 tables de 6 places (`Place_0n_N1..S3`, chacune avec son point d'approche), et une place en bout de table sans banc
  (`Place_bout_de_table`).
- Les tables 5 et 6 (12 places) sont sous l'abri couvert, au fond.
- Une fontaine à boire (`Approche_Fontaine`, `Position_Boire`), un coin de tri des déchets (`Tri`) et l'accès à l'abri.
- Des statues de bronze de chapardeurs (le voleur de pomme, le chapardeur au fromage…) : du décor.
- Aucune animation.

## Le poste de secours

**Pose** : 3 × 3 cases d'herbe, tourné vers une allée. Un bout d'allée est posé devant son entrée s'il n'y en a pas,
comme pour les toilettes. Prix proposé : 2000 pièces. Ouvert jour et nuit.

**Pourquoi un visiteur y va** (tes trois choix) :
- **A. Une frayeur :**
  - Un visiteur qui a fui un monstre échappé va s'y remettre, une fois le monstre rattrapé, au lieu de quitter le parc.
  - Sans poste, il quitte le parc mécontent, comme aujourd'hui.
- **B. Un petit bobo :**
  - Quelques visiteurs (environ 1 sur 12) se font mal à un moment tiré au hasard de leur visite : une chute, une piqûre.
  - S'il y a un poste, ils y vont. Sinon, ils sont moins contents et continuent.
- **C. Un malaise :**
  - Après une longue visite, un visiteur peut avoir un coup de fatigue ou de chaleur (environ 1 sur 3 de ceux qui
    restent longtemps).
  - Même règle que B : au poste s'il y en a un, sinon moins content.

Le visiteur concerné a une bulle « blessé » (une croix de secours) et va au poste le plus proche.

**Les soins**, un patient à la fois :
1. Il attend à l'accueil (`Attente_Accueil`). S'il y a du monde, la file continue vers l'entrée, puis sur l'allée,
   et elle est limitée comme aux toilettes.
2. L'infirmière vient le chercher. Ils passent ensemble la porte de la salle de soins, qui s'ouvre puis se referme.
3. Le patient s'assoit sur la table pour un bobo, ou s'y allonge pour une frayeur ou un malaise.
4. Le store descend. Les soins durent environ 10 secondes ; on ne voit plus rien.
5. Le store remonte. Le patient se relève et sort par les portes, qui s'ouvrent et se ferment. Il repart plus
   content qu'avant son bobo et reprend sa visite.
6. L'infirmière retourne à l'accueil.

Les soins sont gratuits.

**L'infirmière** :
- Une par poste, sans embauche : elle vient avec le bâtiment.
- Elle utilise le modèle « femme habillée » des visiteuses, la tenue repeinte en blanc. Si tu fais un modèle
  d'infirmière plus tard, il suffira de le remplacer.

**Le toit amovible** : il disparaît quand la caméra est proche du poste, pour qu'on voie l'intérieur ; il revient
quand on s'éloigne.

**La lanterne du porche** s'allume le soir, comme celles des toilettes.

**Sa fiche** : la personne en soins, le nombre de personnes en attente, et l'infirmière (à l'accueil ou en soins).

## Le banquet des chapardeurs

**Pose** : 7 × 6 cases d'herbe, son entrée tournée vers une allée. Un bout d'allée est posé devant l'entrée s'il
n'y en a pas. Prix proposé : 3000 pièces.

**Manger à table** :
- Un visiteur qui vient d'acheter à manger au snack, s'il y a un banquet avec une place libre pas trop loin, va s'y
  asseoir pour manger (environ 20 secondes) au lieu de manger sur place.
- Il entre, va à sa place par son point d'approche, s'assoit et mange.
- Ensuite il se relève, passe au coin de tri jeter ses déchets, et repart.
- Manger à table le rend plus content que manger debout.
- La place en bout de table, sans banc, est une place où l'on mange debout.

**Boire** : sa fontaine compte comme une borne d'eau gratuite, avec un seul poste. Les visiteurs qui ont soif peuvent
y aller.

**La pluie** :
- Ceux qui mangent aux tables 5 et 6, sous l'abri, restent à l'abri.
- Les autres convives finissent de manger sous la pluie.
- Le banquet compte aussi comme un refuge : quand il pleut, les visiteurs proches viennent s'abriter debout sous
  l'abri, jusqu'à 10 personnes.

**Sa fiche** : les places occupées (sur 37), et la fontaine.

## Commun aux deux

- Les deux bâtiments sont dans le menu Mobilier, avec les services du parc, avec leur aide et leur indice de pose.
- Les deux se démolissent normalement, s'annulent (Ctrl+Z) et sont enregistrés dans la sauvegarde.
- Ils apparaissent sur le plan du parc comme les autres bâtiments.
- Les modèles sont compressés comme les autres, avec les mêmes réglages, et leurs repères mesurés par un script.

## Les choix de conception

1. **Comme les services du parc** (choisi) : un module de règles par bâtiment, un module 3D, une fiche. C'est la
   façon de faire du jeu, déjà éprouvée pour les toilettes, la borne et le refuge.
2. Un seul module générique « bâtiment avec des places » pour le refuge, le banquet et le poste : moins de code
   répété, mais il faudrait toucher au refuge et aux toilettes, qui marchent. Écarté pour ne rien casser.

## Laissé à celui qui construit

- Les nombres exacts (prix, durées, probabilités, bonus de contentement), à régler dans `balance.js`.
- Quelle case de l'entrée sert de pied d'allée, d'après les mesures.
- La distance de caméra à laquelle le toit du poste disparaît.
