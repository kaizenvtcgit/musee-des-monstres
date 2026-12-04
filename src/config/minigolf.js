// The mini-golf of the monsters (models/minigolf/mini_golf_des_monstres.glb, made by the user, in the game as
// src/assets/3d/minigolf.glb.json) and its cashier (models/minigolf/guichetiere_minigolf_animee.glb, as
// src/assets/3d/minigolf-cashier.glb.json). Its 12 themed holes (Trou_01_Sphinx .. Trou_12_Leviathan) climb a hill
// and come down to a pond; its welcome chalet, at its front, has a service window with a counter.
//
// Measured by scripts/3d/measure-minigolf.mjs, in the model's metres: x east, z toward its front (the chalet's
// window, +z), y up. Footprint x 0.91 .. 22.98, z -17.66 .. -0.01: 9 x 7 tiles of 2.5 m once scaled by GOLF_SCALE.

export const GOLF_CENTRE = { x: 11.945, z: -8.835 };
export const GOLF_SCALE = 0.99;

// Where a visitor stands at the service window (Visiteur_Guichet), where it gives back its club after the round
// (Sortie_Accueil), and where the cashier waits behind the counter (Employe_Attente).
export const GOLF_POINTS = {
  window: { x: 8.57, y: 0.34, z: -0.15 },
  giveBack: { x: 9.18, y: 0.19, z: -1.72 },
  cashier: { x: 8.55, y: 0.4, z: -1.43 },
};

// Each hole: its tee (Depart_NN) and its cup (Coupe_NN).
export const HOLES = [
  { tee: { x: 5.42, y: 0.49, z: -2.35 }, cup: { x: 2.83, y: 0.57, z: -4 } },
  { tee: { x: 2.83, y: 0.74, z: -5.65 }, cup: { x: 5.89, y: 1.25, z: -7.3 } },
  { tee: { x: 7.06, y: 1.34, z: -8 }, cup: { x: 6.59, y: 1.61, z: -10.36 } },
  { tee: { x: 5.65, y: 1.72, z: -11.07 }, cup: { x: 4.24, y: 1.58, z: -13.18 } },
  { tee: { x: 5.89, y: 1.85, z: -13.42 }, cup: { x: 8.24, y: 1.89, z: -15.3 } },
  { tee: { x: 9.65, y: 1.83, z: -15.54 }, cup: { x: 12.01, y: 1.55, z: -14.83 } },
  { tee: { x: 13.42, y: 1.36, z: -15.07 }, cup: { x: 15.3, y: 0.93, z: -13.18 } },
  { tee: { x: 16.25, y: 0.89, z: -13.66 }, cup: { x: 18.84, y: 0.68, z: -14.83 } },
  { tee: { x: 20.25, y: 0.61, z: -14.36 }, cup: { x: 20.48, y: 0.46, z: -12.01 } },
  { tee: { x: 20.01, y: 0.37, z: -10.59 }, cup: { x: 21.19, y: 0.29, z: -8 } },
  { tee: { x: 20.48, y: 0.39, z: -6.83 }, cup: { x: 21.19, y: 0.31, z: -4.71 } },
  { tee: { x: 19.78, y: 0.25, z: -3.3 }, cup: { x: 16.25, y: 0.31, z: -2.12 } },
];

// The way round the pond of the last hole and back to the chalet (Navigation_Visiteur_Trou_12_01 .. 15: over its
// footbridge and its island); the cup of hole 12 is beside its 10th point.
export const HOLE_12_WAY = [
  { x: 20.06, y: 0.22, z: -3.36 }, { x: 19.6, y: 0.31, z: -2.59 }, { x: 19.18, y: 0.34, z: -2.13 },
  { x: 19.01, y: 0.34, z: -2.03 }, { x: 18.83, y: 0.34, z: -1.85 }, { x: 18.34, y: 0.34, z: -1.67 },
  { x: 18.2, y: 0.34, z: -1.64 }, { x: 17.54, y: 0.34, z: -1.61 }, { x: 16.84, y: 0.34, z: -1.57 },
  { x: 16.17, y: 0.31, z: -1.88 }, { x: 15.3, y: 0.4, z: -1.53 }, { x: 15.19, y: 0.4, z: -1.43 },
  { x: 15.02, y: 0.34, z: -1.36 }, { x: 9.28, y: 0.26, z: -1.78 }, { x: 9.28, y: 0.27, z: -1.92 },
];
export const HOLE_12_CUP_AT = 9; // index in HOLE_12_WAY

// The way the ball rolls on each hole, from its tee to its cup (scripts/3d/measure-golf-lanes.mjs): on its lane only,
// round its borders and its obstacles (each bend a point; the length of each way after it).
export const HOLE_BALL_WAYS = [
  [{ x: 5.42, y: 0.48, z: -2.35 }, { x: 3.38, y: 0.55, z: -3.45 }, { x: 2.83, y: 0.58, z: -4 }], // 3.1 m
  [{ x: 2.83, y: 0.73, z: -5.64 }, { x: 4.79, y: 1.17, z: -7.12 }, { x: 5.89, y: 1.26, z: -7.3 }], // 3.56 m
  [{ x: 7.07, y: 1.33, z: -8.01 }, { x: 7.87, y: 1.32, z: -8.87 }, { x: 7.09, y: 1.54, z: -10.09 }, { x: 6.59, y: 1.61, z: -10.36 }], // 3.19 m
  [{ x: 5.65, y: 1.71, z: -11.07 }, { x: 4.15, y: 1.68, z: -12.09 }, { x: 4.24, y: 1.57, z: -13.18 }], // 2.91 m
  [{ x: 5.88, y: 1.84, z: -13.42 }, { x: 6.26, y: 1.85, z: -14.42 }, { x: 8.24, y: 1.88, z: -15.3 }], // 3.24 m
  [{ x: 9.66, y: 1.82, z: -15.54 }, { x: 10.78, y: 1.8, z: -14.36 }, { x: 12.01, y: 1.56, z: -14.83 }], // 2.94 m
  [{ x: 13.41, y: 1.35, z: -15.07 }, { x: 14.51, y: 1.01, z: -13.35 }, { x: 15.3, y: 0.88, z: -13.18 }], // 2.85 m
  [{ x: 16.24, y: 0.88, z: -13.66 }, { x: 17.1, y: 0.83, z: -14.94 }, { x: 18.84, y: 0.67, z: -14.83 }], // 3.28 m
  [{ x: 20.25, y: 0.6, z: -14.37 }, { x: 21.15, y: 0.48, z: -13.45 }, { x: 20.48, y: 0.47, z: -12.01 }], // 2.87 m
  [{ x: 20.01, y: 0.36, z: -10.6 }, { x: 21.15, y: 0.32, z: -9.36 }, { x: 21.19, y: 0.29, z: -8 }], // 3.04 m
  [{ x: 20.48, y: 0.38, z: -6.83 }, { x: 19.94, y: 0.35, z: -5.49 }, { x: 20.84, y: 0.32, z: -4.85 }, { x: 21.19, y: 0.31, z: -4.71 }], // 2.92 m
  [{ x: 19.78, y: 0.24, z: -3.3 }, { x: 16.92, y: 0.27, z: -2.48 }, { x: 16.25, y: 0.25, z: -2.12 }], // 3.74 m
];

// From the service window round the chalet's west corner to the first tee; from where the club is given back to
// the park's path (the chalet's east path, Parc_Repere_Pieton_01, then the front).
export const TO_FIRST_TEE = [{ x: 5.25, y: 0.3, z: -0.35 }];
export const TO_EXIT = [{ x: 10.93, y: 0.24, z: -1.38 }, { x: 11.6, y: 0.2, z: -0.3 }];

// The cashier's clips (s), played in this order while a visitor is served at the window; CollectEquipment when one
// gives its club back.
export const SERVICE_CLIPS = [
  { name: 'Greeting', sec: 1.97 },
  { name: 'CashRegister', sec: 2.27 },
  { name: 'GiveBallAndScorecard', sec: 2.5 },
  { name: 'GivePutter', sec: 2.6 },
];
export const SERVICE_SEC = SERVICE_CLIPS.reduce((s, c) => s + c.sec, 0);
export const GIVE_BACK_SEC = 2.6;
