// The Pilferers' banquet, the user's model (models/services/banquet_chapardeurs.glb, in the game as
// src/assets/3d/banquet.glb.json; its rules: src/sim/banquet.js). Measured by scripts/3d/measure-services.mjs, in the
// model's metres: x east, z toward its front (where the path is), y up.
//
// x -7.98..7.95, z -6.81..6.3, 5.84 m high: 7 x 6 tiles. A clearing with six picnic tables of six places (three on
// each side), a place at the end of table 2 with no bench (one eats standing there), an open shelter at the back
// over tables 5 and 6, a drinking fountain on the east, a sorting bin by the entrance, and bronze pilferers (decor).

// the point of the model at the middle of its anchor tile (src/sim/footprint.js): its tiles dx -3..3, dy -3..2 hold
// the whole model; the path tile in front of Entrée (local tile (0, 2))
export const BANQUET_CENTRE = { x: 0, z: 1 };
export const BANQUET_DXS = [-3, -2, -1, 0, 1, 2, 3];
export const BANQUET_DYS = [-3, -2, -1, 0, 1, 2];
export const BANQUET_FOOT = { dx: 0, dy: 3 };

export const BANQUET_POINTS = {
  entry: { x: 0, z: 6.12 }, // Entrée
  aisle: { x: 0, z: 3.2 }, // Allée centrale
  middle: { x: 0, z: 0 }, // Centre
  shelter: { x: 0, z: -1.8 }, // Accès à l'abri
  tri: { x: -2.51, z: 5.43 }, // Tri: the sorting bins
  fountain: { x: 4.74, z: -0.03 }, // Approche_Fontaine
  drink: { x: 5.03, z: -0.33 }, // Position_Boire, facing the basin (Bassin_Eau 5.38, -0.69)
  basin: { x: 5.38, z: -0.69 },
};

// The 36 seats (Place_0t_N1..S3, the bench top 0.49 m up), each with where one steps in front of it
// (Approche_0t_±1_k); one sits facing the table (from its approach toward its seat). Tables 5 and 6 are under the
// shelter (z -5.62..-1.52).
export const BANQUET_SEATS = [
  { table: 1, x: -3.91, y: 0.49, z: 2.51, approach: { x: -3.73, z: 2.09 } },
  { table: 1, x: -3.39, y: 0.49, z: 2.73, approach: { x: -3.21, z: 2.31 } },
  { table: 1, x: -2.88, y: 0.49, z: 2.95, approach: { x: -2.7, z: 2.53 } },
  { table: 1, x: -4.44, y: 0.49, z: 3.77, approach: { x: -4.62, z: 4.19 } },
  { table: 1, x: -3.93, y: 0.49, z: 3.99, approach: { x: -4.11, z: 4.41 } },
  { table: 1, x: -3.41, y: 0.49, z: 4.21, approach: { x: -3.59, z: 4.63 } },
  { table: 2, x: 2.42, y: 0.49, z: 2.73, approach: { x: 2.33, z: 2.29 } },
  { table: 2, x: 2.97, y: 0.49, z: 2.63, approach: { x: 2.88, z: 2.18 } },
  { table: 2, x: 3.52, y: 0.49, z: 2.52, approach: { x: 3.43, z: 2.07 } },
  { table: 2, x: 2.68, y: 0.49, z: 4.08, approach: { x: 2.77, z: 4.53 } },
  { table: 2, x: 3.23, y: 0.49, z: 3.97, approach: { x: 3.32, z: 4.42 } },
  { table: 2, x: 3.78, y: 0.49, z: 3.87, approach: { x: 3.87, z: 4.31 } },
  { table: 3, x: -3.86, y: 0.49, z: -0.23, approach: { x: -4.07, z: -0.63 } },
  { table: 3, x: -3.36, y: 0.49, z: -0.49, approach: { x: -3.58, z: -0.9 } },
  { table: 3, x: -2.87, y: 0.49, z: -0.76, approach: { x: -3.08, z: -1.16 } },
  { table: 3, x: -3.21, y: 0.49, z: 0.98, approach: { x: -3, z: 1.38 } },
  { table: 3, x: -2.72, y: 0.49, z: 0.71, approach: { x: -2.5, z: 1.12 } },
  { table: 3, x: -2.22, y: 0.49, z: 0.45, approach: { x: -2.01, z: 0.85 } },
  { table: 4, x: 3.27, y: 0.49, z: -0.55, approach: { x: 3.51, z: -0.94 } },
  { table: 4, x: 3.75, y: 0.49, z: -0.26, approach: { x: 3.99, z: -0.65 } },
  { table: 4, x: 4.23, y: 0.49, z: 0.03, approach: { x: 4.47, z: -0.36 } },
  { table: 4, x: 2.57, y: 0.49, z: 0.63, approach: { x: 2.33, z: 1.02 } },
  { table: 4, x: 3.05, y: 0.49, z: 0.92, approach: { x: 2.81, z: 1.31 } },
  { table: 4, x: 3.53, y: 0.49, z: 1.21, approach: { x: 3.29, z: 1.6 } },
  { table: 5, x: -3.29, y: 0.49, z: -4.3, approach: { x: -3.2, z: -4.75 } },
  { table: 5, x: -2.74, y: 0.49, z: -4.19, approach: { x: -2.65, z: -4.64 } },
  { table: 5, x: -2.19, y: 0.49, z: -4.09, approach: { x: -2.1, z: -4.53 } },
  { table: 5, x: -3.55, y: 0.49, z: -2.95, approach: { x: -3.64, z: -2.51 } },
  { table: 5, x: -3, y: 0.49, z: -2.85, approach: { x: -3.09, z: -2.4 } },
  { table: 5, x: -2.45, y: 0.49, z: -2.74, approach: { x: -2.54, z: -2.29 } },
  { table: 6, x: 1.58, y: 0.49, z: -4.02, approach: { x: 1.45, z: -4.46 } },
  { table: 6, x: 2.12, y: 0.49, z: -4.19, approach: { x: 1.99, z: -4.62 } },
  { table: 6, x: 2.66, y: 0.49, z: -4.35, approach: { x: 2.52, z: -4.78 } },
  { table: 6, x: 1.98, y: 0.49, z: -2.71, approach: { x: 2.12, z: -2.28 } },
  { table: 6, x: 2.52, y: 0.49, z: -2.87, approach: { x: 2.65, z: -2.44 } },
  { table: 6, x: 3.06, y: 0.49, z: -3.04, approach: { x: 3.19, z: -2.6 } },
];
export const BANQUET_SHELTERED_TABLES = [5, 6];
// the place at the end of table 2 (Place_bout_de_table), no bench: one eats standing, facing the table
export const BANQUET_END = { x: 4.53, z: 3.02, approach: { x: 4.91, z: 2.95 } };
// standing places under the shelter, in the aisle between tables 5 and 6, when it rains
export const BANQUET_SHELTER = [
  { x: -0.9, z: -2.4 }, { x: -0.3, z: -2.4 }, { x: 0.3, z: -2.4 }, { x: 0.9, z: -2.4 },
  { x: -0.9, z: -3.3 }, { x: -0.3, z: -3.3 }, { x: 0.3, z: -3.3 }, { x: 0.9, z: -3.3 },
  { x: -0.6, z: -4.2 }, { x: 0.6, z: -4.2 },
];
