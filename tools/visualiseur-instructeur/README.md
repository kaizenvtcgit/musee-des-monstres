# Visualiseur de l'instructeur de tyrolienne

Page autonome (three.js depuis jsdelivr) pour regarder l'instructeur de tyrolienne et simuler ses gestes sur la
tyrolienne du jeu, avec la visiteuse et le baudrier.

Ouvrir avec le serveur de dev (`npm run dev`), puis `/tools/visualiseur-instructeur/` (ajouter `#scene` pour la scène).

- **Personnage** : chaque animation Mixamo de l'instructeur sur un disque ; d'autres `.fbx` peuvent y être glissés.
- **Scène tyrolienne**, 7 étapes : accueil, mettre le baudrier (geste fait dans le code : accroupi, il le monte de ses
  genoux à sa taille), montrer le point d'accroche, raccorder la longe, départ, arrivée (jambes relevées, elle lâche
  sur un petit plancher au bout du câble), retirer le baudrier (un 2e instructeur sur la plateforme d'arrivée).

Modèles lus dans `src/assets/3d/` : `instructeur-tyrolienne.glb.json` (Breathing_Idle, Walking, Hand_Raising,
Talking, Pointing, Open_Door_Outwards_1), `baudrier.glb.json` (clips Ouverture/Fermeture_Baudrier,
Baudrier_Reste_Ouvert/Ferme), `zipline.glb.json`, `visiteuse.glb.json`.

Le petit plancher d'arrivée et le 2e instructeur n'existent que dans ce visualiseur, pas encore dans le jeu.
