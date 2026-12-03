// The Unicorn's first-aid post, the user's model (models/services/poste_secours_licorne.glb, in the game as
// src/assets/3d/poste-secours.glb.json; its rules: src/sim/firstaid.js). Measured by scripts/3d/measure-services.mjs,
// in the model's metres: x east, z toward its front (where the path is), y up.
//
// x -3.14..3.14, z -2.18..3.38, 4.07 m high: 3 x 3 tiles. The waiting room on the west (the entrance door, the
// reception desk), the care room on the east (its door, the table, a blind over its window). A removable roof
// (Toiture_Amovible), a lantern over the porch.

// the point of the model at the middle of its anchor tile (src/sim/footprint.js)
export const FIRSTAID_CENTRE = { x: 0, z: 0.6 };
// its tiles round the anchor, and the path tile in front of Acces_Allee (local tile (-1, 1))
export const FIRSTAID_DXS = [-1, 0, 1];
export const FIRSTAID_DYS = [-1, 0, 1];
export const FIRSTAID_FOOT = { dx: -1, dy: 2 };

export const FIRSTAID_POINTS = {
  access: { x: -1.28, z: 3.36 }, // Acces_Allee: where the path comes in
  entry: { x: -1.28, z: 2 }, // Seuil_Entree: the entrance door
  wait: { x: -1.28, z: 0.38 }, // Attente_Accueil: the first one waiting
  nurse: { x: -1.48, z: -1.18 }, // Personnel_Accueil: the nurse at the desk
  room: { x: 0.38, z: 0.89 }, // Seuil_Salle_Soins: the care room's door
  approach: { x: 1.25, z: -0.6 }, // Approche_Table_Soins: beside the table
  table: { x: 1.84, y: 0.84, z: -0.66 }, // Patient_Table_Soins: on the table
};
// the queue, first to last: at the desk, in the doorway, on the porch (then on the path tile in front)
export const FIRSTAID_QUEUE = ['wait', 'entry', 'access'];

export const FIRSTAID_CLIPS = {
  openEntry: 'Ouvrir_Entree', closeEntry: 'Fermer_Entree', openRoom: 'Ouvrir_Salle_Soins', closeRoom: 'Fermer_Salle_Soins',
  storeDown: 'Descendre_Store_Salle_Soins', storeUp: 'Remonter_Store_Salle_Soins',
};
export const FIRSTAID_DOOR_SEC = 0.87;
export const FIRSTAID_STORE_SEC = 1.17;
export const FIRSTAID_ROOF = 'Toiture_Amovible';
export const FIRSTAID_LANTERN = { x: 0, y: 2.38, z: 2.83 }; // Point_Lumiere_Porche
export const FIRSTAID_GLASS = 'Lanterne ambrée';
