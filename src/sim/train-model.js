// The Petit Train's models (models/train/, lightened into src/assets/3d/train*.glb.json), measured in metres by
// scripts/3d/measure-train.mjs: run it again and copy its output here when a model changes.
//
// The train model rolls toward -X, its wheels turn about Z, Y is up. The rame is measured along that axis from the
// front axle of the locomotive (s = 0, positive toward the rear): `front` / `rear` are the couplers (Attelage_*) of
// each vehicle, which touch their neighbour's; `axleFront` / `axleRear` the wheel pairs (Roue_1_* / Roue_2_*).
// On the map (x, y = the 3D x, z) the rame at the quay runs toward +x local with the station building on its -y local
// side. Its model is turned about the vertical (src/render3d/train3d.js: rotation.y = pi - heading) so that its -X
// points along the heading: its +Z side (Droite) then faces the building, -Z (Gauche) the other way. The doors and the
// boarding points used are on the building's side: QUAY_SIDE. (The driver's Exiting_Car moves him toward his left,
// seated facing -X: toward +Z, the same side.)
// LOCO_AXLE_X: the model x of the locomotive's front axle (Roue_1_*), the origin of s; the locomotive's node is at
// the model's origin, so DRIVER (in the locomotive's frame) is 'model x - LOCO_AXLE_X' behind that axle.

export const QUAY_SIDE = 'Droite';
export const LOCO_AXLE_X = -0.93;
const quay = (name) => `Ouvrir_${name}_Porte_${QUAY_SIDE}`;

// The station (models/train/gare_du_petit_train_refonte.glb): 9.4 x 5.9 m with its ramps, drawn at its own size (its
// quay 9.4 m long; see buildStation, src/render3d/train3d.js); 'scale' is no longer used. 'd' also counts the quay-track row: the footprint is dy in
// [-(d - 1), 0], dy = 0 the quay track and dy = -1, -2 (buildingD rows) the building. 'stopS': where the front axle of
// the locomotive stops, measured from the entry end of the quay (w x 2.5 = 10 m) in the running direction, so that the
// wagons' doors face the openings of the station's railing (src/sim/train-track.js, STATION_WAYS): the first wagon's
// (board.x 3.85) in front of Embarquement2, 0.70 m from the middle of the quay toward its entry end, so at
// s = 5 - 0.70 = 4.30, stopS = 4.30 + 3.85 = 8.15; the second wagon's then 2.90 m further back, in front of
// Debarquement (3.61). Its body trails behind the front axle along the curve: it spans [stopS - RAME.rear,
// stopS - RAME.nose] (the nose, RAME.nose < 0, in front), 9.13 m long: its tail 0.22 m beyond the quay's entry end.
// Triangles after lightening: about 73 000 for the train, 26 600 for the driver, 40 000 for the station.
export const STATION = { w: 4, d: 3, scale: 1.19, stopS: 8.15, buildingD: 2 };
export const RAME = { nose: -0.76, rear: 8.37 };

// board: where the boarding point (Embarquement_*) of the quay side is: x along the rame (s), z across the model
// (positive: Droite). seats: the places on the benches, two rows across each wagon facing forward (-X), one place on
// each side of the middle: x along the rame (s, the hips 0.12 m in front of the backrest), y the seat top, z across
// the model. The locomotive's cab (one bench) is the driver's.
export const VEHICLES = [
  {
    name: 'Locomotive', front: -0.41, rear: 2.39, axleFront: 0, axleRear: 1.82,
    doors: { quay: quay('Locomotive') }, board: { x: 1.54, z: 1 }, seats: [],
  },
  {
    name: 'Wagon_01', front: 2.4, rear: 5.3, axleFront: 3.02, axleRear: 4.68,
    doors: { quay: quay('Wagon_01') }, board: { x: 3.85, z: 1.04 },
    seats: [{ x: 2.98, y: 1.04, z: -0.35 }, { x: 2.98, y: 1.04, z: 0.35 }, { x: 4.56, y: 1.04, z: -0.35 }, { x: 4.56, y: 1.04, z: 0.35 }],
  },
  {
    name: 'Wagon_02', front: 5.3, rear: 8.2, axleFront: 5.92, axleRear: 7.58,
    doors: { quay: quay('Wagon_02') }, board: { x: 6.75, z: 1.04 },
    seats: [{ x: 5.88, y: 1.04, z: -0.35 }, { x: 5.88, y: 1.04, z: 0.35 }, { x: 7.46, y: 1.04, z: -0.35 }, { x: 7.46, y: 1.04, z: 0.35 }],
  },
];
export const WHEEL_RADIUS = 0.35; // the rubber of the wheels (Caoutchouc), half its height
export const WHEELBASE_LOCO = 1.82; // between the two wheel pairs of the locomotive (the front pair steers)
export const SEATS_TOTAL = VEHICLES.reduce((n, v) => n + v.seats.length, 0);

// The driver (models/train/conducteur_ferroviaire.glb, Mixamo rig, 1.84 m): clip lengths in seconds; seat (the
// locomotive's bench) and door (its Embarquement_Cabine_Droite), in the locomotive's frame (model x, y up, z).
// walkSpeed: from the stride of `Walk` (played on the spot): the feet travel 0.83 m between two steps, two steps per
// 1.03 s cycle: 1.6 m/s.
export const DRIVER = {
  enterSec: 5.5, exitSec: 5.83, hornSec: 3.37, drivingSec: 5.03, walkSec: 1.03, walkSpeed: 1.6,
  seat: { x: 0.95, y: 1.11, z: 0 }, door: { x: 0.61, z: 1 },
};
