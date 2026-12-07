# Visualiseur de l'instructeur de tyrolienne

Page autonome (three.js depuis jsdelivr) pour regarder l'instructeur de tyrolienne et simuler ses gestes sur la
tyrolienne du jeu, avec la visiteuse et le baudrier.

Ouvrir avec le serveur de dev (`npm run dev`), puis `/tools/visualiseur-instructeur/` (ajouter `#scene` pour la scène).

- **Personnage** : chaque animation Mixamo de l'instructeur sur un disque ; d'autres `.fbx` peuvent y être glissés.
- **Scène tyrolienne**, 7 étapes : accueil, mettre le baudrier (geste fait dans le code : accroupi, il le monte de ses
  genoux à sa taille), montrer le point d'accroche, raccorder la longe, départ, arrivée (jambes relevées, elle lâche
  sur un petit plancher au bout du câble), retirer le baudrier (la monitrice, sur la plateforme d'arrivée).

Modèles lus dans `src/assets/3d/` : `instructeur-tyrolienne.glb.json` (allégé à 24 000 triangles ; Breathing_Idle, Walking, Hand_Raising,
Talking, Pointing, Open_Door_Outwards_1), `baudrier.glb.json` (clips Ouverture/Fermeture_Baudrier,
Baudrier_Reste_Ouvert/Ferme), `monitrice.glb.json` (la monitrice, allégée aussi, avec les clips de
l'instructeur posés sur son corps), `zipline.glb.json`, `visiteuse.glb.json`.

Dans le jeu (`src/render3d/zipline3d.js`), chaque tyrolienne a aussi son petit plancher d'arrivée sans pieds, l'instructeur en haut
de la tour (il donne le signal du départ) et la monitrice sur la plateforme, qui décroche le passager au-dessus du
plancher.
