// The Dragon's zipline in 3D (src/sim/zipline.js): its tower, its platform, the cable between their anchors and the
// trolley riding it, from one model, src/assets/3d/zipline.glb.json (models/zipline/tyrolienne_du_dragon_textures_realistes.glb).
//
// The model holds, side by side in its original setup (20 m of cable): Tour_Depart (the stone tower and its wooden
// outside stairs, one mesh of 9 materials, its anchor Ancrage_Depart on the iron gantry on top), Plateforme_Arrivee
// (its anchor Ancrage_Arrivee on the iron post), Cable_Fixe (that setup's cable: not used, the cable is made here
// between the real anchors), Chariot (its wheels Galet_1 and Galet_2, the rod Suspente and the Harnais hanging
// from it), and the empties Embarquement, Debarquement and Trajet_00..16 (the original path: not used either).
// It has no animation: the trolley is moved here.
//
// The tower's height. Its pieces (each connected part of its mesh) are sorted by height (ZIPLINE_MODEL):
//  - below 1.80 m: the stone plinth, the first flight of stairs and its landing (left);
//  - from 1.80 to 5.41 m, the section: the second flight, the landing on the right, the third flight, the landing on
//    the left, with the stone blocks of the walls (courses of 0.40 m) — it ends where it began, on the left;
//  - above: the last flight, the top floor with its railings and the iron gantry.
// k sections more: the section k + 1 times one above the other, the top raised k x 3.61 m (k = -1: no section, the
// top lowered). The stone core (one plain block 7 m high, behind the blocks) is stretched to match. The steps, landings
// and railings keep their size: only whole flights are added or taken off.
import * as THREE from 'three';
import { ZIPLINE_MODEL, ZIP_T, cableSamples, rideProfile, rideDistanceAt, cableAt, towerDeckHeight } from '../sim/zipline.js';

const CUT1 = ZIPLINE_MODEL.sectionFrom;
const H = ZIPLINE_MODEL.sectionHeight;
const CUT2 = CUT1 + H;
const CABLE_RADIUS = 0.03; // m (a 16 mm cable, drawn a little thicker to be seen from above)
const WHEEL_RADIUS = 0.09; // Galet_1 / Galet_2
const TROLLEY_BELOW = 0.16; // from the top of its wheels (on the cable) down to the trolley's origin
// the cycle of a ride (s): boarding at the tower (the instructor on top gives the signal), the descent, getting off
// on the platform (LAND: the monitrice unhooks the visitor over the reception deck, the visitor walks onto the
// platform), the empty trolley pulled back up, a pause
const BOARD = 5, LAND = 10, BACK_SPEED = 3, PAUSE = 2;

const rootOf = (scene, name) => scene.getObjectByName(name) ?? scene.children.find((c) => c.name.startsWith(`${name}_`));

// The pieces of a mesh: its connected parts (sharing vertices, or vertices at the same place), each with its height.
function pieces(geo) {
  const pos = geo.attributes.position;
  const n = pos.count;
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (x) => { while (parent[x] !== x) x = parent[x] = parent[parent[x]]; return x; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  const at = new Map();
  for (let i = 0; i < n; i++) {
    const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    if (at.has(k)) join(i, at.get(k)); else at.set(k, i);
  }
  const index = geo.index ? geo.index.array : Array.from({ length: n }, (_, i) => i);
  for (let t = 0; t < index.length; t += 3) { join(index[t], index[t + 1]); join(index[t], index[t + 2]); }
  const parts = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const r = find(index[t]);
    if (!parts.has(r)) parts.set(r, { tris: [], lo: Infinity, hi: -Infinity });
    const p = parts.get(r);
    p.tris.push(index[t], index[t + 1], index[t + 2]);
    for (let j = 0; j < 3; j++) { const y = pos.getY(index[t + j]); p.lo = Math.min(p.lo, y); p.hi = Math.max(p.hi, y); }
  }
  for (const p of parts.values()) {
    const mid = (p.lo + p.hi) / 2;
    p.kind = p.hi - p.lo > 3 ? 'stretch' : mid < CUT1 ? 'bottom' : mid < CUT2 ? 'section' : 'top';
  }
  return [...parts.values()];
}

// The height of a point of a 'stretch' piece with k sections more.
const stretchY = (y, k) => (y <= CUT1 ? y : y < CUT2 ? CUT1 + (y - CUT1) * (1 + k) : y + k * H);

// A geometry of the tower's mesh with k sections more (see the top of the file).
function towerGeometry(geo, parts, k) {
  const names = Object.keys(geo.attributes);
  const out = Object.fromEntries(names.map((a) => [a, []]));
  const index = [];
  let count = 0;
  const add = (p, dy, stretch) => {
    const map = new Map();
    for (const v of p.tris) {
      let i = map.get(v);
      if (i === undefined) {
        i = count++;
        map.set(v, i);
        for (const a of names) {
          const attr = geo.attributes[a];
          for (let c = 0; c < attr.itemSize; c++) {
            let x = attr.getComponent(v, c);
            if (a === 'position' && c === 1) x = stretch ? stretchY(x, k) : x + dy;
            out[a].push(x);
          }
        }
      }
      index.push(i);
    }
  };
  for (const p of parts) {
    if (p.kind === 'bottom') add(p, 0);
    else if (p.kind === 'stretch') add(p, 0, true);
    else if (p.kind === 'top') add(p, k * H);
    else for (let i = 0; i <= k; i++) add(p, i * H);
  }
  const g = new THREE.BufferGeometry();
  for (const a of names) {
    const src = geo.attributes[a];
    g.setAttribute(a, new THREE.BufferAttribute(new src.array.constructor(out[a]), src.itemSize, src.normalized));
  }
  g.setIndex(index);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// The reception deck (ZIPLINE_MODEL.catchDeck), in the platform's frame: planks like the platform's floor, under the
// end of the cable, at the platform's height, without posts (two rim beams under it).
function makeCatchDeck(platform) {
  const D = ZIPLINE_MODEL.catchDeck;
  // the platform's floor: its mesh whose top is the deck's height and that is the widest
  let floor = null, best = 0;
  platform.updateMatrixWorld(true);
  platform.traverse((o) => {
    if (!o.isMesh) return;
    const b = new THREE.Box3().setFromObject(o);
    const w = (b.max.x - b.min.x) * (b.max.z - b.min.z);
    if (Math.abs(b.max.y - D.h) < 0.03 && w > best) { best = w; floor = o; }
  });
  const src = Array.isArray(floor?.material) ? floor.material[0] : floor?.material;
  const wood = (rx, ry) => {
    const m = src ? src.clone() : new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.85 });
    if (src?.map) {
      m.map = src.map.clone();
      m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping;
      m.map.repeat.set(rx, ry);
      m.map.needsUpdate = true;
    }
    return m;
  };
  const g = new THREE.Group();
  g.name = 'Plancher_Reception';
  const box = (x0, x1, y0, y1, z0, z1, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  };
  const plank = wood(1.5, 1.5), beam = wood(0.25, 2);
  box(D.u0, D.u1, D.h - 0.08, D.h, -D.w, D.w, plank);
  for (const z of [-D.w, D.w - 0.06]) box(D.u0, D.u1, D.h - 0.22, D.h - 0.08, z, z + 0.06, beam);
  box(D.u0, D.u0 + 0.06, D.h - 0.22, D.h - 0.08, -D.w, D.w, beam);
  return g;
}

// What the model gives, ready to build ziplines: built once from the loaded model (its scene).
export function ziplineKit(scene) {
  scene.updateMatrixWorld(true);
  const tower = rootOf(scene, 'Tour_Depart');
  const platform = rootOf(scene, 'Plateforme_Arrivee');
  const trolley = rootOf(scene, 'Chariot');
  const cable = rootOf(scene, 'Cable_Fixe');
  const missing = ['Tour_Depart', 'Plateforme_Arrivee', 'Chariot', 'Galet_1', 'Galet_2', 'Harnais', 'Ancrage_Depart', 'Ancrage_Arrivee']
    .filter((n) => !rootOf(scene, n));
  if (missing.length) console.warn(`zipline model: missing ${missing.join(', ')}`);
  // its anchors where the game expects them (src/sim/zipline.js ZIPLINE_MODEL)
  const local = (name, root) => {
    const o = rootOf(scene, name);
    return o && root ? root.worldToLocal(o.getWorldPosition(new THREE.Vector3())) : null;
  };
  const a = local('Ancrage_Depart', tower), b = local('Ancrage_Arrivee', platform);
  const M = ZIPLINE_MODEL;
  if (a && (Math.abs(a.x - M.towerAnchor.u) > 0.02 || Math.abs(a.y - M.towerAnchor.h) > 0.02)) console.warn('zipline model: Ancrage_Depart moved', a);
  if (b && (Math.abs(b.x - M.platformAnchor.u) > 0.02 || Math.abs(b.y - M.platformAnchor.h) > 0.02)) console.warn('zipline model: Ancrage_Arrivee moved', b);
  // the tower's meshes (one per material), in the tower's frame
  const towerMeshes = [];
  tower?.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(new THREE.Matrix4().copy(tower.matrixWorld).invert().multiply(o.matrixWorld));
    towerMeshes.push({ geo, parts: pieces(geo), material: o.material });
  });
  const platformTpl = platform?.clone(true);
  platformTpl?.position.set(0, 0, 0);
  platformTpl?.add(makeCatchDeck(platformTpl));
  const trolleyTpl = trolley?.clone(true);
  trolleyTpl?.position.set(0, 0, 0);
  let cableMaterial = null;
  cable?.traverse((o) => { if (o.isMesh && !cableMaterial) cableMaterial = o.material; });
  const kit = {
    towerMeshes, platformTpl, trolleyTpl,
    cableMaterial: cableMaterial ?? new THREE.MeshStandardMaterial({ color: 0x5c6066, metalness: 0.8, roughness: 0.4 }),
    geos: new Map(), // k -> geometries of the tower's meshes
  };
  return kit;
}

// The tower with k sections more: a group in its own frame (its foot at the origin, the cable toward +x).
export function makeTower(kit, k, material = null) {
  if (!kit.geos.has(k)) kit.geos.set(k, kit.towerMeshes.map((m) => towerGeometry(m.geo, m.parts, k)));
  const g = new THREE.Group();
  kit.towerMeshes.forEach((m, i) => {
    const mesh = new THREE.Mesh(kit.geos.get(k)[i], material ?? m.material);
    mesh.castShadow = mesh.receiveShadow = !material;
    g.add(mesh);
  });
  return g;
}

// The cable along the curve of the zipline (`geo`: src/sim/zipline.js ziplineGeometry), in the park's frame.
function makeCable(kit, geo, material = null, T = ZIP_T) {
  const pts = cableSamples(geo, 80).map((p) => new THREE.Vector3(p.x * T, p.h, p.y * T));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, CABLE_RADIUS * (material ? 3 : 1), 6), material ?? kit.cableMaterial);
  mesh.castShadow = !material;
  return mesh;
}

// The two structures in the park's frame: the tower on its tile, the platform on its own, both turned toward the
// other (the model's +x along the cable).
function placeAll(group, kit, geo, start, end, T, material = null, towerOnly = false) {
  const yaw = Math.atan2(-geo.d.y, geo.d.x);
  const tower = makeTower(kit, geo.sections, material);
  tower.position.set(start.tx * T, geo.groundStart, start.ty * T);
  tower.rotation.y = yaw;
  group.add(tower);
  if (towerOnly || !kit.platformTpl) return;
  const platform = kit.platformTpl.clone(true);
  if (material) platform.traverse((o) => { if (o.isMesh) { o.material = material; o.castShadow = false; } });
  else platform.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  platform.position.set(end.tx * T, geo.groundEnd, end.ty * T);
  platform.rotation.y = yaw;
  group.add(platform);
  group.add(makeCable(kit, geo, material, T));
}

// Seats a visitor (src/assets/3d/person-*: Quaternius bones) in the harness: thighs forward, knees bent, both hands up
// on the rod. Each bone turned round the visitor's own sideways axis, once (no animation plays on it afterwards).
function sit(root) {
  root.updateMatrixWorld(true);
  const bones = {};
  root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const side = new THREE.Vector3(1, 0, 0).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
  const turn = (name, angle) => {
    const b = bones[name];
    if (!b) return;
    const axis = side.clone().applyQuaternion(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    b.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle));
    b.updateMatrixWorld(true);
  };
  for (const s of ['L', 'R']) {
    turn(`UpperLeg${s}`, -1.45);
    turn(`LowerLeg${s}`, 1.35);
    turn(`UpperArm${s}`, -2.75);
    turn(`LowerArm${s}`, -0.25);
  }
}

// ---------------------------------------------------------------- the landing: the monitrice unhooks the visitor

// The landing's moments (s after the trolley stops over the reception deck). The monitrice (a Mixamo rig: Walking,
// Breathing_Idle, Talking) comes from her place on the platform to the visitor's side, raises her hands to the
// harness and unhooks the visitor, who drops onto the deck, stands, then walks onto the platform while the monitrice
// goes back to her place.
const STAFF = { walkIn: [0, 2.2], reach: [2.2, 2.8], drop: 3.8, letGo: [3.8, 4.3], walkBack: [4.4, 6.6], herWalk: [5.0, 8.6], talk: [6.6, 9.6] };
const STAFF_SPOT = { u: -0.45, w: -0.95 }; // the monitrice's place on the platform (u, w: m in its frame), out of the way
const STAFF_BESIDE = { du: 0.35, w: -0.55 }; // by the visitor on the deck: a little toward the platform, on her side
const HER_OFF = { u: 1.2, w: 0 }; // where she walks to on the platform before leaving it (hidden then)
// where she hangs, then lands (u in the platform's frame): under the trolley's stop, her hips a little ahead of it
const HER_U = ZIPLINE_MODEL.platformAnchor.u - ZIPLINE_MODEL.rideStopBack + 0.25;
const ease = (k) => k * k * (3 - 2 * k);
const span = (t, [a, b]) => Math.max(0, Math.min(1, (t - a) / (b - a)));

// A rotation (world) given to a bone, its children following.
function turnWorld(bone, q) {
  const world = bone.getWorldQuaternion(new THREE.Quaternion());
  const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parent.invert().multiply(q.clone().multiply(world)));
  bone.updateMatrixWorld(true);
}
// Two-bone inverse kinematics: upper -> lower -> end reaching `target`, the middle joint bent toward `pole`.
function twoBone(upper, lower, end, target, pole) {
  const V = () => new THREE.Vector3();
  const a = upper.getWorldPosition(V()), b = lower.getWorldPosition(V()), c = end.getWorldPosition(V());
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
  const toT = target.clone().sub(a);
  const d = THREE.MathUtils.clamp(toT.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const dir = toT.normalize();
  const perp = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir)));
  if (perp.lengthSq() < 1e-8) return;
  perp.normalize();
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const bWant = a.clone().addScaledVector(dir, l1 * cosA).addScaledVector(perp, l1 * sinA);
  turnWorld(upper, new THREE.Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), bWant.sub(a).normalize()));
  const b2 = lower.getWorldPosition(V()), c2 = end.getWorldPosition(V());
  turnWorld(lower, new THREE.Quaternion().setFromUnitVectors(c2.sub(b2).normalize(), a.clone().addScaledVector(dir, d).sub(b2).normalize()));
}

// A Mixamo clip kept on the spot (its hips not moving forward): the instructor is moved by the code.
function inPlace(clip) {
  const c = clip.clone();
  for (const t of c.tracks) {
    if (!/Hips\.position$/.test(t.name)) continue;
    const v = t.values, x0 = v[0], z0 = v[2];
    for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
  }
  return c;
}

// Her feet brought to the ends of her shins. (Their bones, Foot.L/R, hang from the rig's root, not from her legs, as
// does the IK of the model they came with: turning her legs leaves them where they were, her shoes stretched.) Their
// place under each shin is kept from her standing pose (`e.feet`, measured once by `measureFeet`).
function measureFeet(e) {
  e.obj.updateMatrixWorld(true);
  e.feet = ['L', 'R'].map((s) => {
    const foot = e.obj.getObjectByName(`Foot${s}`), shin = e.obj.getObjectByName(`LowerLeg${s}`);
    return foot && shin ? { foot, shin, rel: shin.matrixWorld.clone().invert().multiply(foot.matrixWorld) } : null;
  }).filter(Boolean);
}
function followFeet(e) {
  for (const { foot, shin, rel } of e.feet ?? []) {
    shin.updateMatrixWorld(true);
    const m = foot.parent.matrixWorld.clone().invert().multiply(shin.matrixWorld).multiply(rel);
    m.decompose(foot.position, foot.quaternion, foot.scale);
    foot.updateMatrixWorld(true);
  }
}

// Her shins raised (radians round her sideways axis, from her seated pose): her feet kept over the reception deck as
// she comes in. `e.tuck`: how much is turned now.
function tuck(e, angle) {
  const d = angle - (e.tuck ?? 0);
  if (Math.abs(d) < 1e-4) return;
  e.obj.updateMatrixWorld(true);
  const side = new THREE.Vector3(1, 0, 0).applyQuaternion(e.obj.getWorldQuaternion(new THREE.Quaternion()));
  // (her thighs raised a little too, her shins most)
  for (const [name, k] of [['UpperLeg', 0.35], ['LowerLeg', 1]]) {
    for (const s of ['L', 'R']) {
      const b = e.obj.getObjectByName(`${name}${s}`);
      if (!b) continue;
      const axis = side.clone().applyQuaternion(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
      b.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, d * k));
      b.updateMatrixWorld(true);
    }
  }
  followFeet(e);
  e.tuck = angle;
}

// The instructor on top of the tower (u, w: m in its frame; on its floor, a little before the gantry, out of the
// way), and his moments while she boards (s from the start of the cycle): he explains, then gives the signal.
const TOP_SPOT = { u: 1.2, w: -0.95, floor: 0.08 }; // (its planks: 8 cm over the floor as modelled)
const TOP = { talk: [0.3, 3.0], signal: 3.0 };

// A placed zipline `z` (its shape `geo`): { group, update(time) } — update moves its trolley, its visitor and its
// two instructors. `person`: a promise of a 3D visitor ({ obj, mixer, actions }) to hang in the harness, or null;
// `staff`: a promise of the monitrice of its platform (a Mixamo rig, same shape), or null; `topStaff`: the
// instructor on top of its tower (the same), or null.
export function buildZipline(kit, z, geo, T = ZIP_T, person = null, staff = null, topStaff = null) {
  const group = new THREE.Group();
  group.userData.buildingId = z.id;
  placeAll(group, kit, geo, z.start, z.end, T);
  const ride = rideProfile(geo);
  const pts = cableSamples(geo, 200);
  const L = pts[pts.length - 1].s;
  const Lstop = Math.max(0, L - ZIPLINE_MODEL.rideStopBack); // (the drawn ride ends over the reception deck)
  const yaw = Math.atan2(-geo.d.y, geo.d.x);
  // a point of the platform's frame (u along the cable, w across, h up from its ground) in the park's
  const onPlatform = (u, w, h = ZIPLINE_MODEL.catchDeck.h) => new THREE.Vector3(
    z.end.tx * T + u * geo.d.x + w * geo.n.x, geo.groundEnd + h, z.end.ty * T + u * geo.d.y + w * geo.n.y);
  const toward = (from, to) => Math.atan2(to.x - from.x, to.z - from.z); // a body's yaw (its +z) facing `to`
  const trolley = kit.trolleyTpl?.clone(true);
  let rider = null, harness = null, seated = false;
  // her in the harness, seated (its standing pose, the first moment of its idle, then sit)
  const seat = () => {
    if (!rider) return;
    rider.obj.position.set(0, -1.2, 0);
    rider.obj.rotation.set(0, Math.PI / 2, 0);
    (harness ?? trolley).add(rider.obj);
    rider.mixer.stopAllAction();
    rider.current = null;
    if (rider.actions.Idle) {
      rider.actions.Idle.reset().play();
      rider.mixer.update(0);
      rider.actions.Idle.paused = true;
    }
    // her standing pose kept, to stand again once unhooked (her clips leave the bones they do not move as they are)
    if (!rider.rest) {
      rider.rest = [];
      rider.obj.traverse((o) => { if (o.isBone) rider.rest.push([o, o.quaternion.clone(), o.position.clone()]); });
      measureFeet(rider);
    } else for (const [b, q, at] of rider.rest) { b.quaternion.copy(q); b.position.copy(at); }
    sit(rider.obj);
    followFeet(rider);
    rider.tuck = 0;
    seated = true;
  };
  const stand = () => {
    for (const [b, q, at] of rider.rest ?? []) { b.quaternion.copy(q); b.position.copy(at); }
    rider.tuck = 0;
    group.attach(rider.obj);
    seated = false;
  };
  const playOn = (e, name, fade = 0.3) => {
    if (!e || e.current === name || !e.actions[name]) return;
    const next = e.actions[name];
    next.reset().play();
    next.paused = false;
    if (e.current) e.actions[e.current].crossFadeTo(next, fade, false);
    e.current = name;
  };
  if (trolley) {
    trolley.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    group.add(trolley);
    harness = trolley.getObjectByName('Harnais');
    person?.then((p) => {
      rider = p;
      seat();
    }).catch(() => {});
  }
  let boss = null; // the monitrice of the platform
  staff?.then((e) => {
    const walk = e.actions.Walking?.getClip();
    if (walk) e.actions.Walking = e.mixer.clipAction(inPlace(walk));
    e.arms = ['Left', 'Right'].map((s) => ['Arm', 'ForeArm', 'Hand'].map((n) => e.obj.getObjectByName(`mixamorig${s}${n}`)));
    group.add(e.obj);
    boss = e;
  }).catch(() => {});
  let top = null; // the instructor on top of the tower
  topStaff?.then((e) => {
    for (const n of ['Hand_Raising', 'Talking']) if (e.actions[n]) { e.actions[n].setLoop(THREE.LoopOnce, 1); e.actions[n].clampWhenFinished = true; }
    const t = TOP_SPOT;
    e.obj.position.set(z.start.tx * T + t.u * geo.d.x + t.w * geo.n.x, geo.groundStart + towerDeckHeight(geo.sections) + t.floor, z.start.ty * T + t.u * geo.d.y + t.w * geo.n.y);
    group.add(e.obj);
    top = e;
  }).catch(() => {});
  const wheels = trolley ? ['Galet_1', 'Galet_2'].map((n) => trolley.getObjectByName(n)).filter(Boolean) : [];
  const rod = trolley?.getObjectByName('Suspente');
  const cycle = BOARD + ride.duration + LAND + Lstop / BACK_SPEED + PAUSE;
  const phase = (Number(String(z.id).replace(/\D/g, '')) * 7.3) % cycle; // ziplines not all in step
  let lastS = 0, lastTime = null;
  const update = (time) => {
    if (!trolley) return;
    const dt = lastTime === null ? 0 : Math.max(0, Math.min(0.2, time - lastTime));
    lastTime = time;
    const c = (time + phase) % cycle;
    const landT = c - BOARD - ride.duration; // in the landing: 0..LAND
    let s, loaded;
    if (c < BOARD) { s = 0; loaded = true; } else if (landT < 0) { s = rideDistanceAt(ride, c - BOARD) * (Lstop / L); loaded = true; } else if (landT < LAND) { s = Lstop; loaded = true; } else {
      s = Math.max(0, Lstop - (landT - LAND) * BACK_SPEED);
      loaded = false;
    }
    const p = cableAt(pts, s);
    trolley.position.set(p.x * T, p.h - TROLLEY_BELOW, p.y * T);
    // along the cable: turned toward the platform, tilted with the slope; its rod and harness hang straight down
    trolley.rotation.set(0, yaw, -p.pitch, 'YXZ');
    if (rod) rod.rotation.z = p.pitch;
    // the wheels roll on the cable
    const ds = s - lastS;
    for (const w of wheels) w.rotation.z -= ds / WHEEL_RADIUS;
    lastS = s;
    // where she lets go: under the trolley's stop, on the deck
    const herU = HER_U;
    const dropAt = onPlatform(herU, 0);
    // the visitor: seated in the harness for the ride, then on her feet once unhooked, then gone
    if (rider) {
      const off = landT >= 0 && landT < LAND && landT >= STAFF.drop;
      if (!off && !seated) seat();
      if (off) {
        if (seated) { stand(); rider.from = rider.obj.position.clone(); }
        const k = span(landT, STAFF.herWalk);
        const drop = ease(Math.min(1, (landT - STAFF.drop) / 0.35));
        const end = onPlatform(HER_OFF.u, HER_OFF.w);
        if (k <= 0) rider.obj.position.lerpVectors(rider.from, dropAt, drop);
        else rider.obj.position.lerpVectors(dropAt, end, k);
        rider.obj.rotation.set(0, toward(dropAt, end), 0);
        playOn(rider, k > 0 && k < 1 ? 'Walk' : 'Idle', 0.25);
        rider.mixer.update(dt);
      }
      // her shins raised over the last metres, until she is unhooked
      if (seated) tuck(rider, -1.1 * ease(Math.max(0, Math.min(1, (s - (Lstop - 4)) / 2.5))) * (loaded ? 1 : 0));
      rider.obj.visible = loaded && !(landT >= STAFF.herWalk[1]);
    }
    // the monitrice: waits at her place, comes to the visitor's side, unhooks her, goes back and tells her the way out
    if (boss) {
      const home = onPlatform(STAFF_SPOT.u, STAFF_SPOT.w);
      const by = onPlatform(herU + STAFF_BESIDE.du, STAFF_BESIDE.w);
      const t = landT >= 0 && landT < LAND ? landT : -1;
      let at = home, face = toward(home, dropAt), clip = 'Breathing_Idle';
      if (t >= 0) {
        const kin = span(t, STAFF.walkIn), kout = span(t, STAFF.walkBack);
        if (t < STAFF.walkIn[1]) { at = home.clone().lerp(by, kin); face = toward(home, by); clip = 'Walking'; }
        else if (t < STAFF.walkBack[0]) { at = by; face = toward(by, dropAt); }
        else if (t < STAFF.walkBack[1]) { at = by.clone().lerp(home, kout); face = toward(by, home); clip = 'Walking'; }
        else { face = toward(home, rider?.obj.position ?? dropAt); clip = t < STAFF.talk[1] ? 'Talking' : 'Breathing_Idle'; }
      }
      boss.obj.position.copy(at);
      boss.obj.rotation.set(0, face, 0);
      playOn(boss, clip, 0.3);
      boss.mixer.update(dt);
      // his hands up to her harness, at her hips, while he unhooks her
      const reach = t < 0 ? 0 : t < STAFF.reach[1] ? ease(span(t, STAFF.reach)) : t < STAFF.letGo[0] ? 1 : 1 - ease(span(t, STAFF.letGo));
      const hips = rider?.obj.getObjectByName('Hips');
      if (reach > 0.001 && hips && boss.arms.every((a) => a.every(Boolean))) {
        boss.obj.updateMatrixWorld(true);
        const q = boss.obj.getWorldQuaternion(new THREE.Quaternion());
        const side = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
        const goal = hips.getWorldPosition(new THREE.Vector3());
        boss.arms.forEach(([arm, fore, hand], i) => {
          const out = i === 0 ? 1 : -1;
          const target = goal.clone().addScaledVector(side, 0.09 * out);
          const now = hand.getWorldPosition(new THREE.Vector3());
          twoBone(arm, fore, hand, now.lerp(target, reach), new THREE.Vector3(0, -1, 0).addScaledVector(side, 0.8 * out));
        });
      }
    }
    // the instructor on top: turned to her while she boards, talks, gives the signal, then watches her go down
    if (top) {
      const at = top.obj.position;
      const her = trolley.getWorldPosition(new THREE.Vector3());
      const look = c < BOARD + 2 ? her : new THREE.Vector3(z.end.tx * T, at.y, z.end.ty * T);
      top.obj.rotation.set(0, toward(at, look), 0);
      const clip = c < TOP.talk[0] ? 'Breathing_Idle' : c < TOP.talk[1] ? 'Talking' : c < BOARD + 2 ? 'Hand_Raising' : 'Breathing_Idle';
      if (clip !== top.current) {
        playOn(top, clip, 0.3);
        if (clip !== 'Breathing_Idle') top.actions[clip].reset().play();
      }
      top.mixer.update(dt);
    }
  };
  update(0);
  return { group, update, ride };
}

// The preview while placing: the tower (and the platform and cable once the tower is placed), see-through, green
// where it can go, red where not. Rebuilt only when what it shows changes.
export class ZiplineGhost {
  constructor(parent) {
    this.parent = parent;
    this.group = null;
    this.key = null;
    this.mats = {
      ok: new THREE.MeshBasicMaterial({ color: 0x52b788, transparent: true, opacity: 0.45, depthWrite: false, fog: false }),
      bad: new THREE.MeshBasicMaterial({ color: 0xe63946, transparent: true, opacity: 0.45, depthWrite: false, fog: false }),
    };
  }

  // `cells.zipline` of GameScene.ziplineGhost ({ geometry, ok, towerOnly }), or null to hide it.
  show(kit, info, T = ZIP_T) {
    const key = info && kit ? JSON.stringify([info.ok, !!info.towerOnly, info.geometry.A, info.geometry.B, info.geometry.sections]) : null;
    if (key === this.key) return;
    this.key = key;
    if (this.group) {
      this.parent.remove(this.group);
      this.group.traverse((o) => { if (o.isMesh && o.geometry.type === 'TubeGeometry') o.geometry.dispose(); });
      this.group = null;
    }
    if (!key) return;
    const g = info.geometry;
    this.group = new THREE.Group();
    this.group.renderOrder = 6;
    placeAll(this.group, kit, g, g.start, g.end, T, info.ok ? this.mats.ok : this.mats.bad, !!info.towerOnly);
    this.parent.add(this.group);
  }
}
