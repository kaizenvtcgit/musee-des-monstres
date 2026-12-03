# Services du parc : toilettes, borne d'eau, refuge de la gargouille et plan de l'entrée

## Pourquoi

Le joueur veut des installations « de service » qui comptent vraiment dans la gestion du parc. Aujourd'hui, les
visiteurs n'ont qu'un seul besoin, la faim, et il ne pleut jamais. On ajoute donc deux besoins (la soif et les
toilettes), des averses, et un plan du parc qui reflète toujours le parc tel qu'il est.

Modèles fournis par l'utilisateur (dans `C:\Users\Ju\Downloads\INFRASTRUCTURES\`) :

- `toilettes_du_parc.glb` : trois cabines (hommes, femmes, accessible), des repères d'attente, des seuils, des
  intérieurs et des lavabos ; les portes s'ouvrent et se ferment (Ouvrir_/Fermer_Hommes, Femmes, Accessible) ; le
  toit est un objet à part (Toiture_Amovible).
- `borne_eau_kelpie.glb` : une borne avec un poste pour boire et un poste pour remplir une gourde ; ses animations
  font couler l'eau (Boire, Remplir_Eau_Fraiche, Remplir_Eau_Temperee).
- `refuge_de_la_gargouille (2).glb` : un abri avec 6 places debout (Attente_Abri_01..06) et 2 bancs de 3 places
  (Assise_Gothique_*). Il a des gargouilles qui crachent l'eau de pluie (Pluie_Active / Pluie_Arret) et 4 lanternes.
- `plan_entree_du_parc (1).glb` : un grimoire sur un pupitre de pierre. Sa page (Surface_Plan, matière
  « Plan_Dynamique ») est faite pour recevoir une image ; il porte un repère « Vous êtes ici » et une place de
  lecture (Lecture_Plan).

## Objectifs

- **Soif.** Chaque visiteur a soif une fois pendant sa visite, à un moment tiré au hasard. Il va boire à la source la
  plus proche :
  - à une borne du Kelpie, où c'est gratuit ;
  - ou à un stand de snack, où il achète une boisson (demande de l'utilisateur).

  Tant qu'il n'a pas bu, il est « assoiffé » et sa satisfaction baisse doucement.
- **Toilettes.** Plus tard dans sa visite, il doit aller aux toilettes, une fois. Il va aux plus proches et attend son
  tour devant une cabine. Dans la cabine, la porte s'ouvre et se referme sur lui ; il en ressort, se lave les mains,
  puis repart. Tant qu'il n'y est pas allé, il est « pressé » et sa satisfaction baisse doucement.
- **Pluie.** Une averse tombe de temps en temps : le ciel s'assombrit un peu, la pluie se voit et les gargouilles
  crachent. Les visiteurs qui se promènent près d'un refuge où il reste de la place courent s'y abriter, debout ou
  assis, et repartent quand la pluie s'arrête. Les autres continuent leur visite, mais perdent un peu de satisfaction
  tant qu'il pleut.
- **Plan.** Le joueur pose le grimoire à côté d'une allée.
  - Sa page montre le parc vu du dessus : allées, enclos, bâtiments et eau, avec un point « Vous êtes ici » là où le
    grimoire est posé.
  - La page se redessine dès que le parc change : construction, démolition ou annulation.
  - Les visiteurs qui passent devant s'arrêtent parfois pour le lire, une fois par visite, et en sont un peu plus
    contents.
  - Quand on clique sur le grimoire, sa fiche montre le même plan en grand.
- Les quatre objets s'achètent dans la boutique, se tournent, se démolissent, s'annulent et se sauvegardent comme
  les autres bâtiments. Ils ont une fiche, une aide et des textes en français.

## Hors du projet

- La faim ne change pas.
- Pas de jauges qui montent en continu, et pas de deuxième passage aux toilettes ou à la borne : c'est l'approche A
  choisie par l'utilisateur.
- Pas de son, pas d'employé pour nettoyer les toilettes, pas de gourde dessinée dans la main du visiteur.
- La pluie ne change rien aux attractions en cours : train, mini-golf, labyrinthe et Veillée continuent.

## Ce qui serait un échec

- Des visiteurs qui ne trouvent pas d'abri tournent en rond pendant l'averse, ou restent coincés dans un refuge
  plein ou démoli.
- Deux visiteurs dans la même cabine, ou une porte qui reste ouverte sur un visiteur assis.
- Un plan qui montre l'ancien parc après une modification.
- Un parc sans toilettes ni borne qui devient injouable. La baisse de satisfaction doit se remarquer, pas tout
  ruiner.

## Approches envisagées

- **A. Comme la faim (choisie par l'utilisateur).** Chaque besoin arrive une fois, à un moment tiré au hasard. Le
  visiteur s'en occupe avant ses autres envies ; tant qu'il ne l'a pas fait, son humeur le montre et sa satisfaction
  baisse un peu. C'est cohérent avec la faim et facile à régler.
- **B. Des jauges continues.** Plus réaliste, mais beaucoup de réglages, et il faudrait refaire la faim pareil pour
  que tout reste logique. Écartée.
- **Plan : une seule façon sensée.** On dessine la carte du jeu dans une image, appliquée sur la page du grimoire. Un
  plan fait à la main ne suivrait pas le parc.

## Décidé avec l'utilisateur

- Approche A, avec la pluie et le refuge.
- La soif peut aussi se calmer en achetant une boisson à un stand.
- Le plan s'adapte à toutes les modifications du parc.
- Ordre de travail : toilettes et borne d'eau, puis refuge et pluie, puis plan.

## Mes choix (à corriger si besoin)

- **Le stand de boissons, c'est le snack existant** (gaufres ou grill) : il vend aussi des boissons, moins chères
  qu'un repas (`drinkPrice` 4, à côté de `snackPrice` 8). Le distributeur de billets s'applique comme pour le reste.
- **Moments des besoins :**
  - la soif vient entre 70 et 140 s de visite ;
  - les toilettes entre 150 et 230 s, ou 50 à 80 s après avoir bu, si c'est plus tôt.

  Une visite dure au plus 300 s.
- **Baisse de satisfaction tant que le besoin n'est pas réglé :** 0,004 par seconde pour chaque besoin, et 0,003 par
  seconde sous la pluie sans abri. S'il n'existe ni borne ni snack, un visiteur assoiffé finit par quitter le parc
  plus tôt (sinon il part à 300 s comme aujourd'hui).
- **Les cabines.** Hommes et femmes selon le modèle du visiteur ; la cabine accessible pour tout le monde. Une file
  de 3 au plus devant chaque cabine, sinon le visiteur cherche d'autres toilettes ou attend sur l'allée. Il reste
  6 à 10 s dans la cabine, porte fermée, puis 2 s au lavabo.
- **La borne.** Deux visiteurs à la fois : un au poste « boire », un au poste « gourde » (eau fraîche ou tempérée).
  Les autres attendent sur l'allée, à côté. Elle fait couler l'eau du poste utilisé.
- **Les averses.** Elles sont tirées au hasard avec le générateur de nombres du jeu, pour que tout soit rejouable et
  sauvegardé. Une averse toutes les 4 à 8 minutes, qui dure 40 à 70 s. On peut aussi en avoir le soir. Les
  visiteurs à 8 cases ou moins d'un refuge où il reste de la place y courent. Le refuge accueille 12 personnes :
  6 debout et 6 assises.
- **Le rendu de la pluie.** Des traits de pluie autour de la caméra, une lumière un peu baissée (en plus de la
  baisse du soir) et les gargouilles qui crachent. Pas de nouvelle lumière three.js : chacune forcerait le jeu à tout
  recalculer, comme on l'a vu pour la Veillée.
- **Le plan.** Une image de 512 × 512 points :
  - le fond en couleur parchemin, avec les allées, les enclos à la couleur de leur milieu, les bâtiments, l'eau et
    l'entrée ;
  - le point rouge « Vous êtes ici » ;
  - elle est redessinée quand un compteur de changements du parc augmente.

  Le grimoire occupe une case à côté d'une allée, et la place de lecture est sur cette allée. Un visiteur sur cinq
  qui passe devant s'y arrête 3 s, une fois par visite, et gagne +0,03 de satisfaction.
- **Tailles au sol** (cases de 2,5 m) :
  - toilettes : 3 × 3 cases, l'accès à l'avant ;
  - refuge : 3 × 2 cases, l'entrée à l'avant ;
  - borne : 1 case à côté d'une allée ;
  - plan : 1 case.
- **Prix :** toilettes 1 500, borne 300, refuge 1 200, plan 200.
- **Les modèles.** Copiés dans `models/services/` et compressés avec gltf-transform, en gardant les noms des matières
  et les repères vides comme pour la Veillée. Leurs repères sont mesurés par un script, comme
  `measure-veillee.mjs`.

## Laissé au constructeur

- Le découpage du code : un fichier de règles par service dans `src/sim/`, comme pour la Veillée.
- Les couleurs exactes du plan.
- La façon de cacher le visiteur dans la cabine.
- Les tests : un fichier par service, plus la pluie et le redessin du plan.
- La vérification se fait dans le navigateur intégré, sur une partie de test.
