// The Veillée des légendes (models/veillee/veillee_des_legendes.glb, made by the user, in the game as
// src/assets/3d/veillee.glb.json) and its storyteller (models/veillee/conteuse_veillee_animee.glb, as
// src/assets/3d/veillee-conteuse.glb.json). A clearing in the forest of about 12 x 12 m: a gravel path along its
// west side, six lanterns, three curved rows of benches (8 seats each) facing a stage, and behind the stage a stone
// arch where the spectre of the story shows itself.
//
// Measured by scripts/3d/measure-veillee.mjs, in the model's metres: x east, z toward the benches (+z: the
// audience's side, where the path comes in), y up. Its ground x -6..6, z -6..6 (the tops of its trees a little
// beyond): 5 x 5 tiles of 2.5 m, at VEIL_SCALE.

export const VEIL_CENTRE = { x: 0, z: 0 };
export const VEIL_SCALE = 1;

// Where the path comes in from the park's path and goes out again (Entree_Sortie), then the path itself, from there
// along the west side and in front of the first row to the stage (Nav_Allee_01 .. 11).
export const ENTRY = { x: -4.25, y: 0.06, z: 5.95 };
export const NAV_WAY = [
  { x: -4.25, y: 0.05, z: 6 }, { x: -3.95, y: 0.03, z: 5.19 }, { x: -3.98, y: 0.07, z: 4.23 }, { x: -4.26, y: 0.13, z: 3.23 },
  { x: -4.33, y: 0.14, z: 2.08 }, { x: -4.16, y: 0.1, z: 0.94 }, { x: -3.72, y: 0.07, z: -0.02 }, { x: -2.96, y: 0.06, z: -0.59 },
  { x: -2, y: 0.05, z: -0.86 }, { x: -0.98, y: 0.03, z: -0.96 }, { x: -0.06, y: 0.05, z: -0.99 },
];

// The way into each row of benches, at its west end (Acces_Rangee_01 .. 03).
export const ROW_ACCESS = [{ x: -2.93, y: 0.05, z: -0.19 }, { x: -3.36, y: 0.05, z: 1.09 }, { x: -3.79, y: 0.05, z: 2.37 }];

// The 24 seats (Assise_RR_NN: row RR from the stage, seat NN from the west end), y the top of the bench. The rows
// curve round ROW_FOCUS (behind the arch): one faces it, seated.
export const SEATS = [
  { x: -2.15, y: 0.52, z: 0.35 }, { x: -1.54, y: 0.52, z: 0.57 }, { x: -0.92, y: 0.52, z: 0.71 }, { x: -0.31, y: 0.52, z: 0.78 },
  { x: 0.31, y: 0.52, z: 0.78 }, { x: 0.92, y: 0.52, z: 0.71 }, { x: 1.54, y: 0.52, z: 0.57 }, { x: 2.15, y: 0.52, z: 0.35 },
  { x: -2.52, y: 0.52, z: 1.63 }, { x: -1.8, y: 0.52, z: 1.85 }, { x: -1.08, y: 0.52, z: 1.99 }, { x: -0.36, y: 0.52, z: 2.06 },
  { x: 0.36, y: 0.52, z: 2.06 }, { x: 1.08, y: 0.52, z: 1.99 }, { x: 1.8, y: 0.52, z: 1.85 }, { x: 2.52, y: 0.52, z: 1.63 },
  { x: -2.89, y: 0.52, z: 2.91 }, { x: -2.06, y: 0.52, z: 3.13 }, { x: -1.24, y: 0.52, z: 3.27 }, { x: -0.41, y: 0.52, z: 3.34 },
  { x: 0.41, y: 0.52, z: 3.34 }, { x: 1.24, y: 0.52, z: 3.27 }, { x: 2.06, y: 0.52, z: 3.13 }, { x: 2.89, y: 0.52, z: 2.91 },
];
export const SEATS_PER_ROW = 8;
export const ROW_FOCUS = { x: 0, z: -4.7 }; // the centre of the rows' curves
export const SEAT_FRONT = 0.5; // m: where one walks along a row, in front of its seats (toward ROW_FOCUS)

// The storyteller on the stage (Position_Conteuse, the planks' top), facing the benches (+z); the foot of the
// stage's steps (Acces_Conteuse).
export const TELLER = { x: 0.35, y: 0.45, z: -1.83 };
export const TELLER_ACCESS = { x: 0.35, y: 0.06, z: -0.34 };

// The spectre of the story: it shows itself under the arch (Spectre_Apparition), comes forward over the back of the
// stage (Spectre_Point_Culminant) and fades away by the arch's east pillar (Spectre_Disparition). Each point is the
// middle of its body.
export const SPECTRE = {
  appear: { x: 0.68, y: 1.32, z: -4.52 },
  peak: { x: 1.8, y: 1.61, z: -3.37 },
  vanish: { x: 3.03, y: 1.3, z: -4.42 },
};
export const SPECTRE_HEIGHT = 1.8; // m, drawn

// The lanterns' lights (Point_Lumiere_01 .. 06).
export const LIGHTS = [
  { x: -4.64, y: 1.05, z: 5.1 }, { x: -4.64, y: 1.2, z: 3.2 }, { x: -4.55, y: 1.21, z: 1.23 },
  { x: -3.29, y: 0.99, z: -0.76 }, { x: -1.5, y: 1.05, z: -1.01 }, { x: 2.19, y: 1.05, z: -1.03 },
];

// The storyteller's clips (s). Her book is fixed to her left hand in all of them.
export const TELLER_CLIPS = { IdleBook: 4, LireLeLivre: 3.5, Conter: 3.8, MontrerLeSpectre: 3.3, Saluer: 2.53 };
export const TELLER_HEIGHT = 1.67; // m (as modelled)

// In MontrerLeSpectre she points with her right arm out to her right side (her -x, a little forward: from her
// shoulder (-0.16, 1.31, -0.01) to her index's tip (-0.66, 1.34, 0.07) when it is out, measured on the model): when
// the arm is out (POINT_FROM .. POINT_TO s into it) she is turned so that it points at the spectre's appearing.
export const POINT_DIR = { x: -0.5, z: 0.08 }; // the arm, in her own frame (facing +z)
export const POINT_FROM = 0.9;
export const POINT_TO = 2.5;
export const SPECTRE_AT = 1.0; // s into MontrerLeSpectre: the spectre shows itself

// The story, once all are seated: her clips one after the other. The pointing and the bow, once each.
export const STORY = ['LireLeLivre', 'Conter', 'LireLeLivre', 'Conter', 'LireLeLivre', 'Conter', 'MontrerLeSpectre', 'Conter', 'LireLeLivre', 'Saluer'];
