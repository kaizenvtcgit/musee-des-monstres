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
import { ZIPLINE_MODEL, ZIP_T, cableSamples, rideProfile, rideDistanceAt, cableAt } from '../sim/zipline.js';

const CUT1 = ZIPLINE_MODEL.sectionFrom;
const H = ZIPLINE_MODEL.sectionHeight;
const CUT2 = CUT1 + H;
const CABLE_RADIUS = 0.03; // m (a 16 mm cable, drawn a little thicker to be seen from above)
const WHEEL_RADIUS = 0.09; // Galet_1 / Galet_2
const TROLLEY_BELOW = 0.16; // from the top of its wheels (on the cable) down to the trolley's origin
// the cycle of a ride (s): boarding at the tower, the descent, getting off on the platform, the empty trolley pulled
// back up, a pause
const BOARD = 5, LAND = 4, BACK_SPEED = 3, PAUSE = 2;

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

// A placed zipline `z` (its shape `geo`): { group, update(time) } — update moves its trolley and visitor.
// `person`: a promise of a 3D visitor ({ obj, mixer, actions }) to hang in the harness, or null.
export function buildZipline(kit, z, geo, T = ZIP_T, person = null) {
  const group = new THREE.Group();
  group.userData.buildingId = z.id;
  placeAll(group, kit, geo, z.start, z.end, T);
  const ride = rideProfile(geo);
  const pts = cableSamples(geo, 200);
  const L = pts[pts.length - 1].s;
  const yaw = Math.atan2(-geo.d.y, geo.d.x);
  const trolley = kit.trolleyTpl?.clone(true);
  let rider = null;
  if (trolley) {
    trolley.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    group.add(trolley);
    const harness = trolley.getObjectByName('Harnais');
    person?.then((p) => {
      rider = p;
      // hanging in the harness, its hips in it (its feet BALANCE.ziplineHangDepth under the cable), facing the way down
      p.obj.position.set(0, -1.2, 0);
      p.obj.rotation.y = Math.PI / 2;
      (harness ?? trolley).add(p.obj);
      // its standing pose (the first moment of its idle), then seated
      if (p.actions.Idle) {
        p.actions.Idle.play();
        p.mixer.update(0);
        p.actions.Idle.paused = true;
      }
      sit(p.obj);
    }).catch(() => {});
  }
  const wheels = trolley ? ['Galet_1', 'Galet_2'].map((n) => trolley.getObjectByName(n)).filter(Boolean) : [];
  const rod = trolley?.getObjectByName('Suspente');
  const cycle = BOARD + ride.duration + LAND + L / BACK_SPEED + PAUSE;
  const phase = (Number(String(z.id).replace(/\D/g, '')) * 7.3) % cycle; // ziplines not all in step
  let lastS = 0;
  const update = (time) => {
    if (!trolley) return;
    const c = (time + phase) % cycle;
    let s, loaded;
    if (c < BOARD) { s = 0; loaded = true; } else if (c < BOARD + ride.duration) { s = rideDistanceAt(ride, c - BOARD); loaded = true; } else if (c < BOARD + ride.duration + LAND) { s = L; loaded = true; } else {
      const back = c - BOARD - ride.duration - LAND;
      s = Math.max(0, L - back * BACK_SPEED);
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
    // the visitor rides down and gets off on the platform: the trolley goes back up empty
    if (rider) rider.obj.visible = loaded;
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
