// The park's services, the user's models (models/services/, in the game as src/assets/3d/toilettes, borne-eau,
// refuge and plan-parc .glb.json): the toilets, the Kelpie's drinking fountain, the gargoyle's rain shelter and the
// park map at the entrance.
//
// Measured by scripts/3d/measure-services.mjs, in each model's metres: x east, z toward its front (+z: where the
// path is, where one comes in), y up. CENTRE: the point of the model at the middle of its anchor tile (src/sim/
// footprint.js), so that the model stays inside its tiles.

// ---------------------------------------------------------------- the toilets: 3 x 3 tiles
// x -3.48..3.48, z -2.41..3.25. Three cabins side by side, their doors at the front: men (west), women, accessible
// (east). For each: where one waits (Attente_*), the door's threshold (Seuil_*), just inside (Interieur_*), in front
// of the bowl (Usage_*), the seat (Assise_WC_*) and the washbasin (Lavage_Mains_*, the one beside the cabin).
export const TOILETS_CENTRE = { x: 0, z: 0 };
export const TOILETS_ACCESS = { x: 0, y: 0, z: 3.27 }; // Acces_Allee
export const TOILETS_CABINS = [
  {
    kind: 'men', door: 'Hommes',
    wait: { x: -2.27, z: 2.73 }, threshold: { x: -2.27, z: 2 }, inside: { x: -2.27, z: 1.02 },
    use: { x: -2.27, z: -0.65 }, seat: { x: -2.27, y: 0.42, z: -1.2 }, wash: { x: -2.76, z: 0.74 },
  },
  {
    kind: 'women', door: 'Femmes',
    wait: { x: -0.34, z: 2.73 }, threshold: { x: -0.34, z: 2 }, inside: { x: -0.34, z: 1.02 },
    use: { x: -0.34, z: -0.65 }, seat: { x: -0.34, y: 0.42, z: -1.2 }, wash: { x: -0.83, z: 0.74 },
  },
  {
    kind: 'any', door: 'Accessible',
    wait: { x: 1.94, z: 2.73 }, threshold: { x: 1.94, z: 2 }, inside: { x: 1.94, z: 1.02 },
    use: { x: 1.94, z: -0.65 }, seat: { x: 2.53, y: 0.42, z: -1.2 }, wash: { x: 1.45, z: 0.74 },
  },
];
export const TOILETS_QUEUE_STEP = 0.6; // m between two visitors waiting in line (toward the path)
export const TOILETS_DOOR_SEC = 0.8; // its doors' clips (Ouvrir_* / Fermer_*)
export const TOILETS_GLASS = 'Verre ambré diffusant'; // its lanterns' glass, lit in the evening

// ---------------------------------------------------------------- the drinking fountain: 1 tile
// x -0.76..0.39, z -0.2..0.41, 1.41 m high. It stands at the front edge of its tile, so that its two posts are on
// the path in front of it: one drinks at the spout (Approche_Boire), the other fills a flask in the niche
// (Approche_Gourde).
export const FOUNTAIN_CENTRE = { x: 0, z: -0.85 };
export const FOUNTAIN_POSTS = {
  drink: { x: -0.55, z: 0.77 }, // Approche_Boire
  bottle: { x: -0.05, z: 0.59 }, // Approche_Gourde
};
export const FOUNTAIN_CLIPS = { drink: 'Boire', bottle: 'Remplir_Eau_Fraiche', bottleWarm: 'Remplir_Eau_Temperee' };
export const FOUNTAIN_SEC = { drink: 3, bottle: 5 };
// On a path (src/sim/pathfurniture.js): how far (m) behind the middle of its tile its centre goes, so that its back
// (0.65 m in front of FOUNTAIN_CENTRE) is 0.15 m from the tile's edge, its posts just in front, on that tile.
export const FOUNTAIN_PATH_BACK = 1.25 - 0.15 + 0.65;

// ---------------------------------------------------------------- the rain shelter: 3 x 2 tiles
// x -3.08..3.08, z -1.79..2.17. Open at the front (Entree_Allée); six standing places (Attente_Abri_01..06) and two
// benches of three seats (Assise_Gothique_*); its two gargoyles spout the rain (Pluie_Active / Pluie_Arret).
export const REFUGE_CENTRE = { x: 0, z: -1.06 };
export const REFUGE_ENTRY = { x: 0, y: 0, z: 1.61 };
export const REFUGE_STAND = [
  { x: -0.86, z: 0.52 }, { x: 0, z: 0.52 }, { x: 0.86, z: 0.52 },
  { x: -0.86, z: -0.13 }, { x: 0, z: -0.13 }, { x: 0.86, z: -0.13 },
];
export const REFUGE_SEATS = [
  { x: -1.6, y: 0.5, z: -0.85 }, { x: -1.11, y: 0.5, z: -0.85 }, { x: -0.62, y: 0.5, z: -0.85 },
  { x: 0.62, y: 0.5, z: -0.85 }, { x: 1.11, y: 0.5, z: -0.85 }, { x: 1.6, y: 0.5, z: -0.85 },
];
export const REFUGE_LANTERNS = [
  { x: -2.07, y: 1.88, z: 1.46 }, { x: -2.07, y: 1.88, z: -1.46 }, { x: 2.07, y: 1.88, z: 1.46 }, { x: 2.07, y: 1.88, z: -1.46 },
];
export const REFUGE_GLASS = 'Verre ambré diffusant';
export const REFUGE_CLIPS = { rain: 'Pluie_Active', dry: 'Pluie_Arret' };

// ---------------------------------------------------------------- the park map: 1 tile
// x -1.3..1.3, z -0.65..0.44: a grimoire on a stone lectern, its page (the mesh Surface_Plan, material
// Plan_Dynamique) showing the park. One reads it from the path in front of it (Lecture_Plan).
export const PARK_MAP_CENTRE = { x: 0, z: -0.75 };
export const PARK_MAP_READ = { x: 0, z: 0.99 }; // Lecture_Plan
export const PARK_MAP_MATERIAL = 'Plan_Dynamique';
export const PARK_MAP_SURFACE = 'Surface_Plan';
// On a path (src/sim/pathfurniture.js): how far (m) behind the middle of its tile its centre goes, so that its back
// (0.1 m in front of PARK_MAP_CENTRE) is 0.15 m from the tile's edge; one reads it standing on that tile.
export const PARK_MAP_PATH_BACK = 1.25 - 0.15 + 0.1;
