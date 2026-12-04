// The Petit Train in 3D (src/sim/train.js, train-track.js, train-run.js): its station, its track (an asphalt ribbon
// along the curve, light edges, white stripes on the level crossings), the signs of its observation points, the
// rame (one clone of each vehicle of src/assets/3d/train.glb.json placed by consistPose: wheels turning, front wheels
// steering, the quay-side doors following run.doorsOpen), the passengers seated on the benches and the driver
// (train-driver.glb.json) walking to the cab, getting in, driving, honking and getting out.
//
// Frames. On the map a point is (x, y) in tiles, the 3D x = x T, z = y T. A vehicle's model rolls toward its -X with
// +Z its Droite side: its pivot sits on its front axle turned by modelYaw(dir), so that -X points along the heading
// and +Z to the right of it (the building's side at the quay, QUAY_SIDE). src/sim/train-run.js vehiclePoint is the
// same mapping on the map. People (visitors, driver) face their +Z: a heading `dir` on the map is rotation.y =
// pi / 2 - dir.
//
// The riding visitors are drawn here, not by ParkScene.syncPeople (which skips them): seated on their seat
// (v.ride.seat), or walking between the queue and the boarding point of their wagon while they board or get off
// (quayWalk). The queuing ones stay with the other people.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALANCE } from '../config/balance.js';
import { STATION, VEHICLES, DRIVER, LOCO_AXLE_X, SEATS_TOTAL, WHEELBASE_LOCO } from '../sim/train-model.js';
import { stationLayout, bendAt, boardingWay, alightingWay, STATION_ORIGIN_M } from '../sim/train-track.js';
import { consistPose, vehiclePoint, driverHome } from '../sim/train-run.js';
import { turnOffset, quarterAngle } from '../sim/facing.js';
import { containsTile } from '../sim/enclosure.js';
import { seatBody as seatPerson } from './visiteuse3d.js';
import { SEATED } from '../render/visiteuse.js';

const TILE = 2.5; // metres per tile (the sim's TILE_M)
const deg = (d) => (d * Math.PI) / 180;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ---------------------------------------------------------------- tuning (see the report of task 8)

export const TRACK_WIDTH = 2.2; // m, the asphalt ribbon
const EDGE = 0.14; // m, each light edge
const TRACK_Y = 0.035; // m above the ground
const WHEEL_TRACK = 1.32; // m between the left and the right wheels (Roue_*: z = -+0.66)
// A wheel node (as three.js names it: 'Roue_1_Droite.001' -> 'Roue_1_Droite001'), not the meshes under it
// ('Roue_1_Droite · Caoutchouc' -> 'Roue_1_Droite_·_Caoutchouc', turned -90 degrees about X: never spun themselves).
export const WHEEL_NODE = /^Roue_(\d)_(Droite|Gauche)(\d{3})?$/;
const WHEEL_SPIN = 1; // +1: rotation.z grows as the rame rolls forward (the model rolls toward -X); -1 if they turn backwards
const STEER_SIGN = -1; // Direction_*.rotation.y = STEER_SIGN x angle (a turn toward +y on the map is a turn about -Y)
const SEAT_HIP = 0.1; // m: the hips above the top of a bench
const SEAT_FACING = -Math.PI / 2; // a seated person's rotation.y in its vehicle's frame: facing -X (forward)
const DRIVER_HEIGHT = 1.84;
// The point at u (0..1) of the length of the polyline `way` ({ x, y, h }): { x, y, h, dir, len (all of it, tiles) }.
function alongWay(way, u) {
  const lens = way.slice(1).map((b, i) => Math.hypot(b.x - way[i].x, b.y - way[i].y));
  const len = lens.reduce((a, b) => a + b, 0);
  let d = Math.max(0, Math.min(1, u)) * len, i = 0;
  while (i < lens.length - 1 && d > lens[i]) d -= lens[i++];
  const a = way[i], b = way[i + 1], k = lens[i] ? d / lens[i] : 0;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, h: a.h + (b.h - a.h) * k, dir: Math.atan2(b.y - a.y, b.x - a.x), len };
}
const BOARD_WALK = 0.8; // part of trainBoardSec a boarding passenger walks; then seated
const CAB_RAMP = 0.5; // s for the cab door to open or close around the driver
const CAB_OPEN = { Entering_Car: [-Infinity, 3.6], Exiting_Car: [0.6, 4.6] }; // s of each clip the cab door is open

// The model's yaw (rotation.y) for a heading `dir` on the map: its -X along the heading.
export const modelYaw = (dir) => Math.PI - dir;

// ---------------------------------------------------------------- pure logic

// Ackermann: the steering of the front wheels for a mean angle `steer` (radians, signed like the curvature: > 0
// turning toward +y), `wheelbase` and `track` (m). { inner, outer }, both of the sign of steer, |inner| > |outer|.
export function steerAngles(steer, wheelbase, track) {
  if (!steer) return { inner: 0, outer: 0 };
  const R = wheelbase / Math.tan(Math.abs(steer)); // the radius at the middle of the axle
  const sg = Math.sign(steer);
  return { inner: sg * Math.atan(wheelbase / (R - track / 2)), outer: sg * Math.atan(wheelbase / (R + track / 2)) };
}

// The turn a seated pose gives a bone (radians about the person's sideways axis), from its name (as three.js names
// them: the visitors' 'UpperLeg.L' is 'UpperLegL'; Mixamo's 'mixamorig:LeftUpLeg' is 'mixamorigLeftUpLeg'), or null.
export function seatTurn(name) {
  if (/UpLeg|UpperLeg/.test(name)) return deg(-85); // the thighs forward
  if (/LowerLeg|(Left|Right)Leg(_\d+)?$/.test(name)) return deg(90); // the knees bent
  if (/Spine(_\d+)?$|Abdomen/.test(name)) return deg(8); // the chest a little forward
  return null;
}

// Seats a person (a spawned visitor's root, facing +Z): hips, knees and chest turned about its own sideways axis,
// once, on its current pose (no animation runs on it afterwards).
export function seatedPose(root) {
  root.updateMatrixWorld(true);
  const bones = [];
  root.traverse((o) => { if ((o.isBone || o.type === 'Bone') && seatTurn(o.name) !== null) bones.push(o); });
  const side = new THREE.Vector3(1, 0, 0).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
  for (const b of bones) {
    const axis = side.clone().applyQuaternion(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    b.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, seatTurn(b.name)));
    b.updateMatrixWorld(true);
  }
}

// Seat k (0 .. SEATS_TOTAL - 1, across the wagons in order): { vehicle (index in VEHICLES), along (m behind its front
// axle), y (the bench top), z (across the model) }.
export function seatPlace(k) {
  let i = ((k % SEATS_TOTAL) + SEATS_TOTAL) % SEATS_TOTAL;
  for (let v = 0; v < VEHICLES.length; v++) {
    const seats = VEHICLES[v].seats;
    if (i < seats.length) return { vehicle: v, along: seats[i].x - VEHICLES[v].axleFront, y: seats[i].y, z: seats[i].z };
    i -= seats.length;
  }
  return null;
}

// Who walks on the quay: in 'boarding' the last one aboard (from the queue to the train), in 'unloading' the next to
// get off (from the train to the access tile); u = how far (run.board / sec). Else null.
export function quayWalk(run, sec) {
  if (!run.passengers?.length) return null;
  const u = clamp01((run.board ?? 0) / sec);
  if (run.phase === 'boarding') return { id: run.passengers[run.passengers.length - 1], boarding: true, u };
  if (run.phase === 'unloading') return { id: run.passengers[0], boarding: false, u };
  return null;
}

// A straight 'curve' along the quay (for a circuit not closed yet: the rame waits there), s = 0 at the entry edge of
// the first quay tile, as buildCurve.
export function quayCurve(train) {
  const q = stationLayout(train.station).quay;
  const dir = Math.atan2(q[1].ty - q[0].ty, q[1].tx - q[0].tx);
  const c = Math.cos(dir), s = Math.sin(dir);
  const x0 = q[0].tx - c / 2, y0 = q[0].ty - s / 2;
  return { length: Infinity, at: (d) => ({ x: x0 + (c * d) / TILE, y: y0 + (s * d) / TILE, dir, curvature: 0 }) };
}

// The driver's clips as measured on train-driver.glb.json (measureRig gives the same from the model once loaded):
// the hips at the start (h0) and at the end (h1) of each clip, from the model's origin (its feet, facing +Z), and
// their yaw (radians, three's: atan2(x, z) of the hips' forward). Entering_Car walks 1.95 m forward and turns a
// quarter left to sit; Exiting_Car stands up and walks 2 m to his left; Driving and Honking_Horn sit at different
// heights.
export const DEFAULT_RIG = {
  Entering_Car: { h0: { x: 0, y: 0.96, z: 0.03 }, h1: { x: -0.14, y: 0.81, z: 1.95 }, yaw0: deg(-5.2), yaw1: deg(91.5) },
  Exiting_Car: { h0: { x: 0, y: 0.81, z: 0.04 }, h1: { x: 1.99, y: 0.96, z: 0.23 }, yaw0: deg(3.2), yaw1: deg(90.7) },
  Driving: { h0: { x: -0.01, y: 0.57, z: 0.03 }, yaw0: deg(-7) },
  Honking_Horn: { h0: { x: 0, y: 0.35, z: 0 }, yaw0: 0 },
};

const rotY = (a, v) => ({ x: v.x * Math.cos(a) + v.z * Math.sin(a), y: v.y, z: -v.x * Math.sin(a) + v.z * Math.cos(a) });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k });

// How far a clip has carried the hips from their start to their end at time t: from samples [{ t, x, z }] of the
// hips, projected on the line start -> end, never going back. A function of t, 0 .. 1 (linear in t when the clip
// hardly moves).
export function progressFromSamples(samples) {
  const a = samples[0], b = samples[samples.length - 1];
  const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
  const dur = b.t - a.t;
  if (L2 < 0.0025 || dur <= 0) return (t) => (dur > 0 ? clamp01((t - a.t) / dur) : 1);
  let best = 0;
  const ps = samples.map((p) => (best = Math.max(best, clamp01(((p.x - a.x) * dx + (p.z - a.z) * dz) / L2))));
  ps[ps.length - 1] = 1;
  return (t) => {
    if (t <= a.t) return 0;
    if (t >= b.t) return 1;
    let k = 0;
    while (samples[k + 1].t < t) k++;
    const f = (t - samples[k].t) / (samples[k + 1].t - samples[k].t);
    return ps[k] + (ps[k + 1] - ps[k]) * f;
  };
}

// Where the driver is and what he plays. `driver`: train.driver ({ state, t, x, y, horn }); `consist`: consistPose
// (its locomotive first) or the locomotive's pose alone; `doorOpen`: run.doorsOpen. opts.rig: the clips' measures
// (DEFAULT_RIG by default, with `progress(t)` functions when measured); opts.home: where he walks in (driverHome).
// -> { x, y: his body (hips) on the map (tiles); ox, oy, h: where the model's origin goes (tiles, metres up);
// dir: the heading of the model's +Z on the map (null: keep it); clip, clipTime; cabDoor: how open the locomotive's
// quay door is (0..1); visible }.
//   walkingOut / walkingIn: at (driver.x, driver.y), Walk, facing where he goes;
//   entering: his feet on the cab door (DRIVER.door) at t = 0, facing the cab, then on the seat at enterSec;
//   driving: on the seat (DRIVER.seat), facing forward, Driving or Honking_Horn while driver.horn > 0;
//   exiting: from the seat to his feet on the cab door at exitSec.
// The clips carry their own motion (Entering_Car walks 1.95 m, the cab is 1 m deep): the model is moved back along
// as the clip goes, so that his hips start and end where they must.
export function driverTransform(driver, consist, doorOpen = 0, opts = {}) {
  const P = Array.isArray(consist) ? consist[0] : consist;
  const rig = { ...DEFAULT_RIG, ...opts.rig };
  const toMap = (m) => vehiclePoint(P, m.x - LOCO_AXLE_X, m.z);
  const headingOf = (psi) => P.dir - Math.PI / 2 - psi; // a yaw in the locomotive's frame -> a heading on the map
  const door = { x: DRIVER.door.x, y: 0, z: DRIVER.door.z };
  const seat = { x: DRIVER.seat.x, y: DRIVER.seat.y + SEAT_HIP, z: DRIVER.seat.z };
  const doorDist = (at) => { const d = toMap(door); return Math.hypot(d.x - at.x, d.y - at.y) * TILE; };
  const result = (body, origin, psi, clip, clipTime, cab) => {
    const b = toMap(body), o = toMap(origin);
    return { x: b.x, y: b.y, ox: o.x, oy: o.y, h: origin.y, dir: headingOf(psi), clip, clipTime, cabDoor: Math.max(doorOpen, cab), visible: true };
  };
  const cabWindow = (clip, t) => {
    const [a, b] = CAB_OPEN[clip];
    return clamp01(Math.min((t - a) / CAB_RAMP, (b - t) / CAB_RAMP));
  };
  // a clip moving the hips from H0 to H1 (locomotive frame), turned by psi: the model's origin at progress p
  const carry = (r, psi, H0, H1, p) => {
    const o = add(sub(H0, rotY(psi, r.h0)), scale(sub(sub(H1, H0), rotY(psi, sub(r.h1, r.h0))), p));
    return { body: add(H0, scale(sub(H1, H0), p)), origin: o };
  };
  const at = { x: driver.x, y: driver.y };
  switch (driver.state) {
    case 'walkingOut':
    case 'walkingIn': {
      const to = driver.state === 'walkingOut' ? toMap(door) : opts.home ?? null;
      let dir = null;
      if (to && Math.hypot(to.x - at.x, to.y - at.y) > 1e-6) dir = Math.atan2(to.y - at.y, to.x - at.x);
      else if (!to) { const d = toMap(door); if (Math.hypot(at.x - d.x, at.y - d.y) > 1e-6) dir = Math.atan2(at.y - d.y, at.x - d.x); }
      const cab = driver.state === 'walkingOut' ? clamp01((1.6 - doorDist(at)) / 0.8) : 0;
      return { x: at.x, y: at.y, ox: at.x, oy: at.y, h: 0, dir, clip: 'Walk', clipTime: driver.t % DRIVER.walkSec, cabDoor: Math.max(doorOpen, cab), visible: true };
    }
    case 'entering': {
      const r = rig.Entering_Car;
      const t = Math.min(Math.max(driver.t, 0), DRIVER.enterSec);
      const psi = -Math.PI / 2 - r.yaw1; // seated facing forward (-X) at the end
      const p = r.progress ? r.progress(t) : t / DRIVER.enterSec;
      const { body, origin } = carry(r, psi, add(door, rotY(psi, r.h0)), seat, p);
      return result(body, origin, psi, 'Entering_Car', t, cabWindow('Entering_Car', t));
    }
    case 'exiting': {
      const r = rig.Exiting_Car;
      const t = Math.min(Math.max(driver.t, 0), DRIVER.exitSec);
      const psi = -Math.PI / 2 - r.yaw0; // seated facing forward at the start
      const p = r.progress ? r.progress(t) : t / DRIVER.exitSec;
      const { body, origin } = carry(r, psi, seat, add(door, rotY(psi, r.h1)), p);
      return result(body, origin, psi, 'Exiting_Car', t, cabWindow('Exiting_Car', t));
    }
    case 'driving': {
      const horn = (driver.horn ?? 0) > 0;
      const clip = horn ? 'Honking_Horn' : 'Driving';
      const r = rig[clip];
      const psi = -Math.PI / 2 - r.yaw0;
      const t = horn ? Math.max(0, DRIVER.hornSec - driver.horn) : driver.t % DRIVER.drivingSec;
      return result(seat, sub(seat, rotY(psi, r.h0)), psi, clip, t, 0);
    }
    default: // home: in the station
      return { x: at.x, y: at.y, ox: at.x, oy: at.y, h: 0, dir: null, clip: null, clipTime: 0, cabDoor: doorOpen, visible: false };
  }
}

// The middle line of the track on the map, [{ x, y }] in tiles, and whether it closes: along the curve every `step`
// metres when the loop is closed, else through the tiles laid (the quay then train.tiles), the bends rounded as
// buildCurve rounds them (a quarter circle from the centre of the tile before to the centre of the tile after).
export function trackLine(train, curve, step = 0.25) {
  if (curve) {
    const n = Math.max(8, Math.ceil(curve.length / step));
    const pts = [];
    for (let k = 0; k < n; k++) { const p = curve.at((k * curve.length) / n); pts.push({ x: p.x, y: p.y }); }
    return { pts, closed: true };
  }
  const L = [...stationLayout(train.station).quay, ...(train.tiles ?? [])];
  const pts = [];
  const pt = (c) => ({ x: c.tx, y: c.ty });
  pts.push({ x: L[0].tx - (L[1].tx - L[0].tx) / 2, y: L[0].ty - (L[1].ty - L[0].ty) / 2 });
  for (let i = 0; i < L.length; i++) {
    const b = i > 0 && i < L.length - 1 ? bendAt(L[i - 1], L[i], L[i + 1]) : null;
    if (!b) { pts.push(pt(L[i])); continue; }
    if (L[i].tight) {
      // tight: half a tile round the corner of its own tile, from the middle of one side to the next
      const p = L[i - 1], q = L[i + 1], o = { x: (p.tx + q.tx) / 2, y: (p.ty + q.ty) / 2 };
      const a0 = Math.atan2((p.ty + L[i].ty) / 2 - o.y, (p.tx + L[i].tx) / 2 - o.x);
      const a1 = Math.atan2((q.ty + L[i].ty) / 2 - o.y, (q.tx + L[i].tx) / 2 - o.x);
      const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
      for (let k = 0; k <= 8; k++) pts.push({ x: o.x + 0.5 * Math.cos(a0 + (da * k) / 8), y: o.y + 0.5 * Math.sin(a0 + (da * k) / 8) });
      continue;
    }
    const c = b.inner;
    const a0 = Math.atan2(L[i - 1].ty - c.ty, L[i - 1].tx - c.tx), a1 = Math.atan2(L[i + 1].ty - c.ty, L[i + 1].tx - c.tx);
    const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
    for (let k = 1; k < 8; k++) pts.push({ x: c.tx + Math.cos(a0 + (da * k) / 8), y: c.ty + Math.sin(a0 + (da * k) / 8) });
  }
  const m = L.length - 1;
  pts.push({ x: L[m].tx + (L[m].tx - L[m - 1].tx) / 2, y: L[m].ty + (L[m].ty - L[m - 1].ty) / 2 });
  return { pts, closed: false };
}

// ---------------------------------------------------------------- the station, the track, the signs

// The station model, `kit` = { scene } of train-station.glb.json (models/train/gare_du_petit_train_refonte.glb), in
// metres, its origin on the ground in the middle of its quay: its quay along X (the rame's wagons toward +X, its
// locomotive toward -X), its track side toward -Z (the edge 'Bordure sur voie'), its ramps, ticket office and signs
// toward +Z (the visitors, -y local). Placed along the quay row of the station { x0, y0, rot }, the edge of its quay
// STATION_TRACK_GAP m from the middle of the track. Its gates (Entree, Embarquement1, Embarquement2, Debarquement) are left out; the rest is
// merged by material (STATION_MERGED): a few hundred parts would be as many draws.
export const STATION_TRACK_GAP = 1.15;
export const STATION_GATES = ['Entree', 'Embarquement1', 'Embarquement2', 'Debarquement'];
const STATION_MERGED = new WeakMap(); // kit.scene -> { model, quayEdge }

function stationTemplate(kit) {
  const hit = STATION_MERGED.get(kit.scene);
  if (hit) return hit;
  const src = kit.scene;
  src.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(src.matrixWorld).invert();
  const gates = new Set();
  for (const name of STATION_GATES) src.getObjectByName(name)?.traverse((o) => gates.add(o));
  const model = new THREE.Group();
  const groups = new Map(); // material + attributes -> { material, geos }
  let quayEdge = null;
  src.traverse((o) => {
    if (!o.isMesh || gates.has(o)) return;
    const m4 = new THREE.Matrix4().multiplyMatrices(toRoot, o.matrixWorld);
    const geo = o.geometry.clone().applyMatrix4(m4);
    if (o.name === 'Bordure sur voie') {
      geo.computeBoundingBox();
      quayEdge = geo.boundingBox.min.z;
    }
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'tangent'].includes(k)) geo.deleteAttribute(k);
    const key = `${o.material.uuid}|${Object.keys(geo.attributes).sort().join('+')}|${!!geo.index}`;
    const g = groups.get(key) ?? groups.set(key, { material: o.material, geos: [] }).get(key);
    g.geos.push(geo);
  });
  for (const { material, geos } of groups.values()) {
    const merged = geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = mesh.receiveShadow = true;
    model.add(mesh);
  }
  // (its gates are not drawn: the rame's own doors open for the passengers)
  const out = { model, quayEdge: quayEdge ?? -2.465 };
  STATION_MERGED.set(kit.scene, out);
  return out;
}

export function buildStation(kit, station, T) {
  const { model } = stationTemplate(kit);
  const inner = model.clone(true);
  const g = new THREE.Group();
  g.add(inner);
  // (turned half a turn: its +X toward -x local, against the running way, its +Z toward -y local)
  g.rotation.y = quarterAngle(station.rot ?? 0) + Math.PI;
  // (the quay edge measured in the model is the -2.465 m STATION_ORIGIN_M counts on: the visitors' ways match it)
  const o = turnOffset((STATION.w - 1) / 2, -STATION_ORIGIN_M / T, station.rot ?? 0);
  g.position.set((station.x0 + o.dx) * T, 0, (station.y0 + o.dy) * T);
  return g;
}

// A strip along the line `pts` (tiles), between the side offsets a and b (m, + to the left of the way: dir + pi/2),
// at height y; uv in metres / rep.
function strip(pts, closed, a, b, y, mat, T, rep = 3) {
  const n = pts.length;
  const pos = [], uv = [], idx = [];
  let len = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const prev = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], next = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let tx = next.x - prev.x, ty = next.y - prev.y;
    const l = Math.hypot(tx, ty) || 1;
    tx /= l; ty /= l;
    const nx = -ty, ny = tx; // to the left on the map (dir + pi/2)
    if (i > 0) len += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) * T;
    for (const off of [a, b]) {
      pos.push(p.x * T + nx * off, y, p.y * T + ny * off);
      uv.push(off / rep, len / rep);
    }
  }
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % n;
    const [a0, b0, a1, b1] = [2 * i, 2 * i + 1, 2 * j, 2 * j + 1];
    idx.push(a0, b0, a1, b0, b1, a1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // facing up whichever way the line turns
  if (geo.attributes.normal.getY(0) < 0) {
    for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  return m;
}

let signTex = null;
function signTexture() {
  if (signTex || typeof document === 'undefined') return signTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = '#efe6cf'; g.fillRect(0, 0, 128, 80);
  g.fillStyle = '#2f5d3a'; g.fillRect(6, 6, 116, 68);
  g.fillStyle = '#efe6cf';
  g.beginPath(); g.ellipse(64, 40, 40, 20, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2f5d3a';
  g.beginPath(); g.arc(64, 40, 13, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#efe6cf';
  g.beginPath(); g.arc(69, 35, 4, 0, Math.PI * 2); g.fill();
  signTex = new THREE.CanvasTexture(c);
  signTex.colorSpace = THREE.SRGBColorSpace;
  return signTex;
}

const MATS = {};
const mat = (key, make) => (MATS[key] ??= make());

// Frees a group of buildTrack once it is replaced: its own geometries (the ribbon and its edges), not the cached
// ones (MATS: the stripes, posts and plates) nor any material (cached, or the asphalt shared with the parking).
export function disposeTrack(g) {
  const shared = new Set(Object.values(MATS));
  g.traverse((o) => {
    if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose();
    if (o.isInstancedMesh) o.dispose(); // (the fences: their instances)
  });
}

// The track of a circuit (ribbon, edges, level crossings) and the signs of its observation points: one group, in
// metres. ctx: { grid, enclosures (iterable), asphalt (material) }.
export function buildTrack(train, curve, T, ctx) {
  const g = new THREE.Group();
  const asphalt = ctx.asphalt ?? mat('asphalt', () => new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.92 }));
  const edge = mat('edge', () => new THREE.MeshStandardMaterial({ color: 0xd9d4c6, roughness: 0.85 }));
  const white = mat('white', () => new THREE.MeshStandardMaterial({ color: 0xf2f2ea, roughness: 0.8 }));
  const { pts, closed } = trackLine(train, curve);
  if (pts.length < 2) return g;
  const w = TRACK_WIDTH / 2;
  g.add(strip(pts, closed, -w, w, TRACK_Y, asphalt, T, 6));
  g.add(strip(pts, closed, w - EDGE, w, TRACK_Y + 0.006, edge, T));
  g.add(strip(pts, closed, -w, -w + EDGE, TRACK_Y + 0.006, edge, T));
  // the level crossings: the track tiles a path crosses (src/sim/grid.js isCrossing), white stripes along the way
  const quay = stationLayout(train.station).quay;
  const loop = [...quay, ...(train.tiles ?? [])];
  const n = loop.length;
  const stripe = mat('stripeGeo', () => new THREE.PlaneGeometry(1.7, 0.3).rotateX(-Math.PI / 2));
  for (let i = quay.length; i < n; i++) {
    const c = loop[i];
    if (!ctx.grid?.isCrossing(c.tx, c.ty)) continue;
    const prev = loop[i - 1], next = loop[(i + 1) % n];
    if (i === n - 1 && !closed) continue; // (its way on is not known yet)
    if (bendAt(prev, c, next)) continue;
    const dir = Math.atan2(next.ty - prev.ty, next.tx - prev.tx);
    for (const off of [-0.75, -0.25, 0.25, 0.75]) {
      const s = new THREE.Mesh(stripe, white);
      s.position.set(c.tx * T - Math.sin(dir) * off, TRACK_Y + 0.008, c.ty * T + Math.cos(dir) * off);
      s.rotation.y = -dir;
      s.receiveShadow = true;
      g.add(s);
    }
  }
  if (ctx.grid) g.add(trackFences(train, T, ctx.grid));
  // the observation points: a small sign on a post at the edge of the track, on the enclosure's side, facing the way
  const post = mat('postGeo', () => new THREE.CylinderGeometry(0.04, 0.05, 1.3, 8).translate(0, 0.65, 0));
  const plate = mat('plateGeo', () => new THREE.BoxGeometry(0.64, 0.4, 0.04));
  const wood = mat('post', () => new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.8 }));
  const face = mat('plate', () => new THREE.MeshStandardMaterial({ map: signTexture(), color: 0xffffff, roughness: 0.7 }));
  const encl = [...(ctx.enclosures ?? [])];
  for (const v of train.viewpoints ?? []) {
    const side = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => encl.some((e) => containsTile(e, v.tx + dx, v.ty + dy))) ?? [0, -1];
    const [nx, ny] = side;
    const d = w + 0.3;
    const sg = new THREE.Group();
    sg.position.set(v.tx * T + nx * d, 0, v.ty * T + ny * d);
    sg.rotation.y = Math.atan2(-nx, -ny); // its face (+Z) toward the track
    const p = new THREE.Mesh(post, wood);
    p.castShadow = true;
    const b = new THREE.Mesh(plate, [wood, wood, wood, wood, face, wood]);
    b.position.y = 1.45;
    b.castShadow = true;
    sg.add(p, b);
    g.add(sg);
  }
  return g;
}

// The fences between the track and the paths beside it (all but the level crossings): on each side of a track tile
// that touches a path walked on, white rails on dark posts, so that nobody goes on the track. One group, instanced.
const FENCE = { h: 1.0, rails: [0.45, 0.85], post: 0.08, rail: 0.05 };
export function trackFences(train, T, grid) {
  const edges = [];
  for (const c of train.tiles ?? []) {
    if (!grid.inBounds(c.tx, c.ty) || grid.isCrossing(c.tx, c.ty)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (grid.isFootpath(c.tx + dx, c.ty + dy)) edges.push({ c, dx, dy });
  }
  const g = new THREE.Group();
  if (!edges.length) return g;
  const railGeo = mat('fenceRailGeo', () => new THREE.BoxGeometry(1, FENCE.rail, FENCE.rail));
  const postGeo = mat('fencePostGeo', () => new THREE.BoxGeometry(FENCE.post, FENCE.h, FENCE.post).translate(0, FENCE.h / 2, 0));
  const railMat = mat('fenceRail', () => new THREE.MeshStandardMaterial({ color: 0xf0efe8, roughness: 0.6 }));
  const postMat = mat('fencePost', () => new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.7 }));
  const rails = new THREE.InstancedMesh(railGeo, railMat, edges.length * FENCE.rails.length);
  const posts = new Map(); // (shared by two edges meeting there)
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  let i = 0;
  for (const { c, dx, dy } of edges) {
    // the edge between the track tile and the path: across (dx, dy), T long
    const x = (c.tx + dx / 2) * T, z = (c.ty + dy / 2) * T;
    q.setFromAxisAngle(up, dx ? Math.PI / 2 : 0);
    for (const h of FENCE.rails) rails.setMatrixAt(i++, m4.compose(new THREE.Vector3(x, h, z), q, new THREE.Vector3(T, 1, 1)));
    const ax = dx ? 0 : 1, az = dx ? 1 : 0;
    for (const k of [-0.5, 0, 0.5]) {
      const px = x + ax * k * T, pz = z + az * k * T;
      posts.set(`${px.toFixed(2)},${pz.toFixed(2)}`, [px, pz]);
    }
  }
  const postMesh = new THREE.InstancedMesh(postGeo, postMat, posts.size);
  let j = 0;
  for (const [px, pz] of posts.values()) postMesh.setMatrixAt(j++, m4.makeTranslation(px, 0, pz));
  for (const mesh of [rails, postMesh]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}

// ---------------------------------------------------------------- the driver's clips, measured

// The hips of a spawned driver ({ obj, mixer, actions }) through each of his clips: the rig of driverTransform.
// Measured with the model at the origin, before it is placed. null when the model has no hips bone.
export function measureRig(e) {
  let hips = null;
  e.obj.traverse((o) => { if (!hips && o.isBone && /Hips/.test(o.name)) hips = o; });
  if (!hips) return null;
  const rig = {};
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), f = new THREE.Vector3();
  e.obj.updateMatrixWorld(true);
  for (const name of Object.keys(DEFAULT_RIG)) {
    const act = e.actions[name];
    if (!act) continue;
    for (const a of Object.values(e.actions)) a.stop();
    act.play();
    act.paused = true;
    const dur = act.getClip().duration;
    const samples = [];
    for (let k = 0; k <= 24; k++) {
      act.time = (dur * k) / 24 * 0.9999;
      e.mixer.update(0);
      e.obj.updateMatrixWorld(true);
      hips.getWorldPosition(v);
      hips.getWorldQuaternion(q);
      f.set(0, 0, 1).applyQuaternion(q);
      samples.push({ t: (dur * k) / 24, x: v.x, y: v.y, z: v.z, yaw: Math.atan2(f.x, f.z) });
    }
    act.stop();
    const a = samples[0], b = samples[samples.length - 1];
    rig[name] = {
      h0: { x: a.x, y: a.y, z: a.z }, h1: { x: b.x, y: b.y, z: b.z }, yaw0: a.yaw, yaw1: b.yaw,
      progress: progressFromSamples(samples), // (in the clip's seconds: DRIVER.enterSec and exitSec are its lengths)
    };
  }
  return rig;
}

// Plays clip `name` of a spawned body at `time` (nothing else, no blending).
function pose(e, name, time) {
  const act = name && e.actions[name];
  if (!act) return;
  if (e.current !== name) {
    for (const a of Object.values(e.actions)) if (a !== act) a.stop();
    act.reset().play();
    act.paused = true;
    e.current = name;
  }
  act.time = Math.min(time, act.getClip().duration * 0.9999);
  e.mixer.update(0);
}

// ---------------------------------------------------------------- the rame and its people

// The rame of a circuit: `kits` = { train: { scene, animations } of train.glb.json, driver: a spawned driver
// ({ obj, mixer, actions }) or null }; spawnPerson(visitorId) -> Promise of a spawned visitor. -> { group,
// update(train, curve, dt, events, ctx), dispose() }; ctx: { visitors (by id: Map) }. `curve`: buildCurve(train), or
// null while the loop is open (the rame waits along the quay).
// The locomotive's steering wheel (part of its 'Acier noirci' mesh) stands 0.27 m right of the driver's seat and
// 0.31 m beyond his hands: moved once per model in front of him (z = 0), its column slanted toward him (its top moved
// back, its foot only across), so that his hands of Driving hold it.
const WHEEL_FIXED = new WeakSet();
function centreSteeringWheel(scene) {
  if (WHEEL_FIXED.has(scene)) return;
  WHEEL_FIXED.add(scene);
  const loco = scene.getObjectByName('Locomotive');
  const mesh = loco?.children.find((o) => o.isMesh && /Acier.noirci/.test(o.name));
  if (!mesh) return;
  mesh.updateMatrix();
  const m = mesh.matrix, inv = m.clone().invert(), pos = mesh.geometry.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m);
    if (v.x < 0.25 || v.x > 0.7 || v.z < 0.05 || v.z > 0.5 || v.y < 1.0 || v.y > 1.62) continue;
    v.z -= 0.275;
    if (v.y > 1.3) v.x += 0.31;
    v.applyMatrix4(inv);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  mesh.geometry.computeBoundingSphere();
}

export function buildTrain3d(kits, train, T, spawnPerson) {
  centreSteeringWheel(kits.train.scene);
  const group = new THREE.Group();
  const holder = new THREE.Group(); // the vehicles' pivots: the door clips' root
  group.add(holder);
  const src = kits.train.scene.clone(true);
  src.updateMatrixWorld(true);
  const vehicles = VEHICLES.map((v) => {
    const node = src.getObjectByName(v.name);
    if (!node) return null;
    let axle = null;
    node.traverse((o) => { if (!axle && WHEEL_NODE.exec(o.name)?.[1] === '1') axle = o; });
    const ax = axle ? node.worldToLocal(axle.getWorldPosition(new THREE.Vector3())).x : 0;
    const pivot = new THREE.Group();
    node.removeFromParent();
    node.position.set(-ax, 0, 0);
    pivot.add(node);
    holder.add(pivot);
    node.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    const wheels = [];
    node.traverse((o) => { if (WHEEL_NODE.test(o.name)) wheels.push({ o, z0: o.rotation.z }); });
    const steer = {};
    for (const side of ['Droite', 'Gauche']) {
      const d = node.getObjectByName(`Direction_${side}`);
      if (d) steer[side] = { o: d, y0: d.rotation.y };
    }
    return { pivot, wheels, steer };
  });
  const mixer = new THREE.AnimationMixer(holder);
  const doors = VEHICLES.map((v) => {
    const clip = kits.train.animations.find((c) => c.name === v.doors.quay);
    if (!clip) return null;
    const act = mixer.clipAction(clip);
    act.setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = true;
    act.play();
    act.paused = true;
    return { act, dur: clip.duration };
  });

  // the driver
  const driver = kits.driver ?? null;
  let rig = null;
  if (driver) {
    rig = measureRig(driver);
    group.add(driver.obj);
    driver.obj.visible = false;
  }

  // the passengers: id -> { e (once spawned), state: 'seat' | 'walk', hipsY }
  const people = new Map();
  let spawnFailed = false;
  // seated: the Idle pose bent, or the 40-animation visitor's own seated clip (src/render3d/visiteuse3d.js)
  const seatBody = (p) => {
    p.seat = seatPerson(p.e, SEATED.train);
    p.hipsY = p.seat.hipsY;
    p.state = 'seat';
  };
  const walkBody = (p) => {
    const e = p.e;
    if (p.state === 'walk') return;
    for (const a of Object.values(e.actions)) a.stop();
    e.current = 'Walk';
    e.actions.Walk?.reset().play();
    p.state = 'walk';
  };

  const v3 = new THREE.Vector3();
  const update = (tr, curve, dt, events = [], ctx = {}) => { // eslint-disable-line no-unused-vars
    const run = tr.run;
    const poses = consistPose(curve ?? quayCurve(tr), run.s, run.odo ?? 0);
    poses.forEach((p, i) => {
      const veh = vehicles[i];
      if (!veh) return;
      veh.pivot.position.set(p.x * T, 0, p.y * T);
      veh.pivot.rotation.y = modelYaw(p.dir);
      for (const w of veh.wheels) w.o.rotation.z = w.z0 + WHEEL_SPIN * p.wheelTurn;
      if (p.steer !== undefined && (veh.steer.Droite || veh.steer.Gauche)) {
        const { inner, outer } = steerAngles(p.steer, WHEELBASE_LOCO, WHEEL_TRACK);
        // turning toward +y on the map the inner side is the left (dir + pi/2): the model's -Z, Gauche
        const left = p.steer >= 0 ? inner : outer, right = p.steer >= 0 ? outer : inner;
        if (veh.steer.Gauche) veh.steer.Gauche.o.rotation.y = veh.steer.Gauche.y0 + STEER_SIGN * left;
        if (veh.steer.Droite) veh.steer.Droite.o.rotation.y = veh.steer.Droite.y0 + STEER_SIGN * right;
      }
    });
    holder.updateMatrixWorld(true);

    // the driver
    const dt3 = driver ? driverTransform(tr.driver, poses, run.doorsOpen ?? 0, { rig, home: driverHome(tr) }) : null;
    if (driver) {
      driver.obj.visible = dt3.visible;
      if (dt3.visible) {
        driver.obj.position.set(dt3.ox * T, dt3.h, dt3.oy * T);
        if (dt3.dir !== null) driver.obj.rotation.y = Math.PI / 2 - dt3.dir;
        pose(driver, dt3.clip, dt3.clipTime);
      }
    }

    // the doors on the quay side: the wagons' (the locomotive's stays shut: no passenger there)
    doors.forEach((d, i) => {
      if (!d) return;
      const open = i === 0 ? 0 : run.doorsOpen ?? 0;
      d.act.time = clamp01(open) * d.dur * 0.999;
    });
    mixer.update(0);

    // the passengers: seated, or walking to / from their wagon
    const walk = quayWalk(run, BALANCE.trainBoardSec);
    const ids = new Set(run.passengers);
    for (const id of ids) {
      let p = people.get(id);
      if (!p) {
        p = { e: null, state: null, hipsY: 0.5 };
        people.set(id, p);
        spawnPerson(id).then((e) => {
          if (people.get(id) !== p) return;
          p.e = e;
          group.add(e.obj);
        }).catch((err) => {
          p.failed = true;
          if (!spawnFailed) console.error(err); // (once: every passenger would say the same)
          spawnFailed = true;
        });
      }
      if (!p.e) continue;
      const v = ctx.visitors?.get(id);
      const k = Math.min(v?.ride?.seat ?? run.passengers.indexOf(id), SEATS_TOTAL - 1); // (older states: 16 seats)
      const sp = seatPlace(k);
      const veh = vehicles[sp.vehicle];
      const P = poses[sp.vehicle];
      const board = VEHICLES[sp.vehicle].board;
      const boardAt = vehiclePoint(P, board.x - VEHICLES[sp.vehicle].axleFront, board.z);
      // (walking: along the station's ways, through the openings of its railings)
      let way = null, u = 0;
      if (walk?.id === id) {
        if (walk.boarding && walk.u < BOARD_WALK) { way = boardingWay(tr.station, boardAt); u = walk.u / BOARD_WALK; }
        else if (!walk.boarding) { way = alightingWay(tr.station, boardAt); u = walk.u; }
      }
      const e = p.e;
      if (way) {
        walkBody(p);
        const at = alongWay(way, u);
        e.obj.position.set(at.x * T, at.h, at.y * T);
        e.obj.rotation.set(0, Math.PI / 2 - at.dir, 0);
        const span = BALANCE.trainBoardSec * (walk.boarding ? BOARD_WALK : 1);
        const speed = (at.len * T) / span;
        e.mixer.update(dt * Math.max(0.5, Math.min(3, speed / 1.4)));
      } else {
        if (p.state !== 'seat') seatBody(p);
        if (!veh) continue;
        v3.set(sp.along, sp.y + SEAT_HIP - p.hipsY, sp.z);
        veh.pivot.localToWorld(v3);
        const yaw = veh.pivot.rotation.y + SEAT_FACING;
        // (her own hips, off her feet in her seated clip, where the others' are)
        const { hipX = 0, hipZ = 0, animated } = p.seat ?? {};
        e.obj.position.set(v3.x - (hipX * Math.cos(yaw) + hipZ * Math.sin(yaw)), v3.y, v3.z - (-hipX * Math.sin(yaw) + hipZ * Math.cos(yaw)));
        e.obj.rotation.set(0, yaw, 0);
        if (animated) e.mixer.update(dt);
      }
    }
    for (const [id, p] of people) {
      if (ids.has(id)) continue;
      if (p.e) group.remove(p.e.obj);
      people.delete(id);
    }
  };

  const dispose = () => {
    mixer.stopAllAction();
    for (const p of people.values()) if (p.e) group.remove(p.e.obj);
    people.clear();
    group.removeFromParent();
  };
  return { group, update, dispose };
}
