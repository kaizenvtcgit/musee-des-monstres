// The Petit Train's models (models/train/, lightened into src/assets/3d/train*.glb.json), measured in metres by
// scripts/3d/measure-train.mjs: run it again and copy its output here when a model changes.
//
// The train model rolls toward -X, its wheels turn about Z, Y is up. The rame is measured along that axis from the
// front axle of the locomotive (s = 0, positive toward the rear): `front` / `rear` are the couplers (Attelage_*) of
// each vehicle, which touch their neighbour's; `axleFront` / `axleRear` the wheel pairs (Roue_1_* / Roue_2_*).
// The train is placed in the station's frame turned 180 degrees about the vertical, so that it runs toward +x
// local; its model's Z side (Droite) is then the one away from the station building, and its -Z side (Gauche) the
// one facing it (the building's front, with the sign and the lamps, is the visitors' side, -y local). The doors,
// the boarding points and the passengers are on that side: QUAY_SIDE.

export const QUAY_SIDE = 'Gauche';
const quay = (name) => `Ouvrir_${name}_Porte_${QUAY_SIDE}`;

// The station (models/train/gare_du_petit_train.glb): 8.18 x 4.17 m, 4.1 m high, no animation. 'scale' draws it 1.19
// times larger so it fills w x buildingD tiles; 'd' also counts the quay-track row: the footprint is dy in
// [-(d - 1), 0], dy = 0 the quay track and dy = -1, -2 (buildingD rows) the building. 'stopS': where the front axle of
// the locomotive stops, measured from the entry end of the quay (w x 2.5 = 10 m), so that the rame (RAME: its body in
// s, nose in front of the front axle, 9.13 m long over everything) is centred on it: (10 - 9.13) / 2 - RAME.nose.
// Triangles after lightening: about 73 000 for the train, 26 600 for the driver, 40 000 for the station.
export const STATION = { w: 4, d: 3, scale: 1.19, stopS: 1.2, buildingD: 2 };
export const RAME = { nose: -0.76, rear: 8.37 };

// board: where the boarding point (Embarquement_*) of the quay side is: x along the rame (s), z across the model
// (negative: Gauche). seats: the places of the two side benches (a seat every 0.5 m): x along the rame, y the seat
// top, z across the model. The locomotive's cab (one bench) is the driver's.
export const VEHICLES = [
  {
    name: 'Locomotive', front: -0.41, rear: 2.39, axleFront: 0, axleRear: 1.82,
    doors: { quay: quay('Locomotive') }, board: { x: 1.54, z: -1 }, seats: [],
  },
  {
    name: 'Wagon_01', front: 2.4, rear: 5.3, axleFront: 3.02, axleRear: 4.68,
    doors: { quay: quay('Wagon_01') }, board: { x: 3.85, z: -1.04 },
    seats: [
      { x: 2.97, y: 1.04, z: -0.35 }, { x: 2.97, y: 1.04, z: 0.35 }, { x: 3.56, y: 1.04, z: -0.35 }, { x: 3.56, y: 1.04, z: 0.35 },
      { x: 4.15, y: 1.04, z: -0.35 }, { x: 4.15, y: 1.04, z: 0.35 }, { x: 4.74, y: 1.04, z: -0.35 }, { x: 4.74, y: 1.04, z: 0.35 },
    ],
  },
  {
    name: 'Wagon_02', front: 5.3, rear: 8.2, axleFront: 5.92, axleRear: 7.58,
    doors: { quay: quay('Wagon_02') }, board: { x: 6.75, z: -1.04 },
    seats: [
      { x: 5.87, y: 1.04, z: -0.35 }, { x: 5.87, y: 1.04, z: 0.35 }, { x: 6.46, y: 1.04, z: -0.35 }, { x: 6.46, y: 1.04, z: 0.35 },
      { x: 7.05, y: 1.04, z: -0.35 }, { x: 7.05, y: 1.04, z: 0.35 }, { x: 7.64, y: 1.04, z: -0.35 }, { x: 7.64, y: 1.04, z: 0.35 },
    ],
  },
];
export const WHEEL_RADIUS = 0.35; // the rubber of the wheels (Caoutchouc), half its height
export const WHEELBASE_LOCO = 1.82; // between the two wheel pairs of the locomotive (the front pair steers)
export const SEATS_TOTAL = VEHICLES.reduce((n, v) => n + v.seats.length, 0);

// The driver (models/train/conducteur_ferroviaire.glb, Mixamo rig, 1.84 m): clip lengths in seconds; seat (the
// locomotive's bench) and door (its Embarquement_Cabine_Gauche), in the locomotive's frame (model x, y up, z).
// walkSpeed: from the stride of `Walk` (played on the spot): the feet travel 0.83 m between two steps, two steps per
// 1.03 s cycle: 1.6 m/s.
export const DRIVER = {
  enterSec: 5.5, exitSec: 5.83, hornSec: 3.37, drivingSec: 5.03, walkSec: 1.03, walkSpeed: 1.6,
  seat: { x: 0.95, y: 1.11, z: 0 }, door: { x: 0.61, z: -1 },
};
