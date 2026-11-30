// The kraken feeding platform in 3D (src/sim/feeding.js): the stone platform with its stairs and pontoon, the
// winch on the pontoon, its chain and the basket of fish it lowers into the basin during a show
// (src/render/feedingshow.js gives where everything is at each instant).
//
// The model (src/assets/3d/feeding.glb.json, models/feeding) has seven roots, each part in the frame of the decor:
// Decor (the platform, +z toward the water, its pontoon on +x), Bati (the winch's frame, standing on y = 0, its
// empties Ancrage_Tambour and Sortie_Chaine), Treuil (drum and cranks, centred on the drum's axis, along x),
// Chaine (Chaine_Suspendue: 1 m hanging from y = 0 down; Chaine_Tambour: wound on the drum), Panier (the basket
// hanging from y = 0, with its fish), Poissons (loose fish, not used) and Portillon (the staff gate over the service
// stairs, its leaf Battant turning round the hinge post).
import * as THREE from 'three';
import { quarterAngle } from '../sim/facing.js';
import { BALANCE } from '../config/balance.js';
import { showPose } from '../render/feedingshow.js';

export const FEEDING_SCALE = 1.19; // the whole model, every part
export const FEEDING_SHIFT = 0.43; // m: the decor moved toward the water in its footprint (the foot of the stairs on its back edge)
// where the winch's frame stands, on the steel plate of the pontoon (decor frame)
const PLATE = new THREE.Vector3(3.13, 0.88, 4.05);
// where the keeper of the show stands: on the pontoon, in front of the winch, facing its cranks (decor frame)
const KEEPER_AT = new THREE.Vector3(3.13, 0.87, 3.2);
// his way there (decor frame): the foot of the service stairs on the path, their top before the staff gate, past the
// gate on the deck (out of the way of its leaf, which sweeps 1.3 m round its hinge), the winch
// (src/render/feedingshow.js keeperRoute)
const KEEPER_ROUTE = [
  new THREE.Vector3(3.08, 0, -3.3), new THREE.Vector3(3.08, 0.7, -1.75), new THREE.Vector3(3.08, 0.87, 0.05), KEEPER_AT,
];
// the staff gate's leaf (models/feeding/kraken_portillon: hinged on the post at x 2.31) swings onto the deck
const GATE_OPEN = Math.PI * 0.47;

// The way the chain goes from the drum to the pulley, along the frame (Bati frame, measured on the model): it leaves
// the front of the wound chain (radius 0.195 round Ancrage_Tambour), climbs just behind the mast (its back face at
// z 0.178), turns over a small guide sheave on top of the mast, runs on the top of the beam (y 1.505) and goes round
// the pulley (Poulie_Mobile, its groove 0.092 round (y 1.425, z 0.913)) down to Sortie_Chaine.
const GUIDE = { y: 1.457, z: 0.175, r: 0.06 }; // the guide sheave on top of the mast (its centre, the chain's radius round it)
const PULLEY = { y: 1.425, z: 0.913, r: 0.092 };
const LEAVE = { y: 0.43, z: -0.08 + 0.195 }; // where the chain leaves the drum (its front, level with the axle)
const LINK = 0.03; // m from one link to the next

// The points of the chain's way, in the Bati frame (x = 0).
function chainPath() {
  const pts = [];
  const line = (y0, z0, y1, z1) => {
    const n = Math.max(1, Math.round(Math.hypot(y1 - y0, z1 - z0) / 0.05));
    for (let i = 0; i < n; i++) pts.push(new THREE.Vector3(0, y0 + ((y1 - y0) * i) / n, z0 + ((z1 - z0) * i) / n));
  };
  // a quarter round a wheel (cy, cz, r) from angle a0 to a1 (0: toward -z, PI/2: up, PI: toward +z)
  const arc = (c, a0, a1) => {
    for (let i = 0; i < 8; i++) {
      const a = a0 + ((a1 - a0) * i) / 8;
      pts.push(new THREE.Vector3(0, c.y + c.r * Math.sin(a), c.z - c.r * Math.cos(a)));
    }
  };
  line(LEAVE.y, LEAVE.z, GUIDE.y, GUIDE.z - GUIDE.r);
  arc(GUIDE, 0, Math.PI / 2);
  line(GUIDE.y + GUIDE.r, GUIDE.z, PULLEY.y + PULLEY.r, PULLEY.z);
  arc(PULLEY, Math.PI / 2, Math.PI);
  pts.push(new THREE.Vector3(0, PULLEY.y, PULLEY.z + PULLEY.r));
  return new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1);
}

// The links of that chain (one instanced mesh, `material`: the hanging chain's), every other one turned a quarter
// round the chain, like the real one; and the guide sheave it runs over (`metal`: the pulley's).
function chainToPulley(material, metal) {
  const group = new THREE.Group();
  const curve = chainPath();
  const n = Math.floor(curve.getLength() / LINK);
  const link = new THREE.TorusGeometry(0.0115, 0.0042, 5, 10);
  link.scale(1, 1.55, 1); // an oval link along y
  const links = new THREE.InstancedMesh(link, material, n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), twist = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0), along = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    curve.getTangentAt(u, along);
    q.setFromUnitVectors(up, along);
    twist.setFromAxisAngle(up, i % 2 ? Math.PI / 2 : 0);
    m.compose(curve.getPointAt(u), q.multiply(twist), new THREE.Vector3(1, 1, 1));
    links.setMatrixAt(i, m);
  }
  links.castShadow = true;
  links.name = 'Chaine_Vers_Poulie';
  group.add(links);
  // the guide sheave: a grooved wheel between two cheeks, on the top of the mast, turning round x
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(GUIDE.r - 0.008, GUIDE.r - 0.008, 0.034, 20).rotateZ(Math.PI / 2), metal);
  const cheek = new THREE.BoxGeometry(0.012, 0.1, 0.13);
  for (const x of [-0.03, 0.03]) {
    const c = new THREE.Mesh(cheek, metal);
    c.position.set(x, GUIDE.y - 0.01, GUIDE.z + 0.02);
    group.add(c);
  }
  wheel.position.set(0, GUIDE.y, GUIDE.z);
  group.add(wheel);
  group.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return group;
}

// The fish in the basket, laid in a heap, each its own way (in the basket's frame, hanging from y = 0, its bottom
// at about -0.56): [x, y, z, turn round y, on which side (0 / PI), tilt]. The model's fish lie on their side,
// their nose toward +x, their middle at x +0.026.
const HEAP = [
  [-0.03, -0.5, 0.04, 0.4, 0, 0.05],
  [0.04, -0.505, -0.01, 2.3, Math.PI, -0.04],
  [-0.01, -0.505, -0.05, -1.2, 0, 0.08],
  [0.01, -0.465, 0.02, -2.6, Math.PI, 0.22],
  [-0.03, -0.46, -0.02, 1.4, 0, -0.25],
  [0.02, -0.425, -0.03, -0.5, Math.PI, 0.35],
];

// The heap of fish (a group to show or hide) from the loose fish `loose` of the model.
function fishHeap(loose) {
  const fish = loose ? loose.children.filter((c) => /^Poisson_/.test(c.name)) : [];
  if (!fish.length) return null;
  const heap = new THREE.Group();
  heap.name = 'Poissons_Tas';
  HEAP.forEach(([x, y, z, yaw, side, tilt], i) => {
    const f = fish[i % fish.length].clone(true);
    f.position.set(0, 0, 0);
    f.rotation.set(0, 0, 0);
    f.scale.copy(fish[i % fish.length].scale);
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.rotation.set(side, yaw, tilt, 'YXZ');
    f.position.x = -0.026; // its middle on the holder
    holder.add(f);
    heap.add(holder);
  });
  return heap;
}

// The root of the model called `name` (the loader may have made the names unique: "Panier_1").
const rootOf = (scene, name) => scene.children.find((c) => c.name === name || c.name.startsWith(`${name}_`));
const childOf = (node, name) => node?.children.find((c) => c.name === name || c.name.startsWith(`${name}_`)) ?? node?.getObjectByName(name);

// What stands in the water goes down to the bottom of the basin (`bottom`, decor frame, the decor still at the
// origin of its model): the piles of the pontoon always, and for a platform standing in the basin (`inWater`) the
// stone it stands on and its lowest steps (what starts at the ground, y ~ 0). Each one is stretched downward, its
// top where it was. (Turned pieces, the braces and the rails, are left as they are.)
function toTheBottom(decor, bottom, inWater) {
  for (const n of [...decor.children]) {
    if (Math.abs(n.quaternion.w) < 0.9999) continue;
    const box = new THREE.Box3().setFromObject(n);
    if (box.isEmpty()) continue;
    const pile = /^Pilotis/.test(n.name);
    if (!pile && !(inWater && box.min.y < 0.05)) continue;
    const s = (box.max.y - bottom) / (box.max.y - box.min.y);
    if (!(s > 1)) continue;
    n.position.y = box.max.y - s * (box.max.y - n.position.y);
    n.scale.y *= s;
  }
}

// The platform `b` (its `layout`: src/sim/feeding.js layoutOf) from the loaded model `template` (its scene):
// { group, update(t, drop) -> the pose, exitY: how high the chain leaves the winch (m), keeper: { x, y, z, rot } }.
// `t`: seconds into the show (null: none), `drop`: from where the chain leaves the winch down to the water (m).
// `bottom`: how deep the basin is (m, its floor), where the piles of the pontoon stand.
export function buildFeedingPlatform(template, b, layout, T = 2.5, bottom = -4.2) {
  const scene = template.clone(true);
  scene.updateMatrixWorld(true);
  const decor = rootOf(scene, 'Decor'), bati = rootOf(scene, 'Bati'), treuil = rootOf(scene, 'Treuil');
  const chaine = rootOf(scene, 'Chaine'), panier = rootOf(scene, 'Panier'), loose = rootOf(scene, 'Poissons');
  const anchor = bati?.getObjectByName('Ancrage_Tambour'), exit = bati?.getObjectByName('Sortie_Chaine');
  const hanging = chaine?.getObjectByName('Chaine_Suspendue'), wound = chaine?.getObjectByName('Chaine_Tambour');
  // the hanging chain's length in the model (1 m), measured before it is moved (its root at the origin)
  const hb = hanging ? new THREE.Box3().setFromObject(hanging) : null;
  const len0 = hb && !hb.isEmpty() ? Math.max(1e-3, hb.max.y - hb.min.y) : 1;

  // its centre on the local (-0.5, -0.5) of the platform (the middle of its 4 x 2 tiles), turned with it
  const outer = new THREE.Group();
  const { x0, y0, x1, y1 } = layout.rect;
  outer.position.set(((x0 + x1) / 2) * T, 0, ((y0 + y1) / 2) * T);
  outer.rotation.y = quarterAngle(b.rot ?? 0);
  outer.userData.buildingId = b.id;
  const inner = new THREE.Group();
  inner.scale.setScalar(FEEDING_SCALE);
  inner.position.z = FEEDING_SHIFT;
  outer.add(inner);
  if (decor) {
    toTheBottom(decor, bottom / FEEDING_SCALE, !!b.inWater);
    inner.add(decor);
  }
  if (bati) {
    bati.position.copy(PLATE); // its +z toward the water, like the decor's
    inner.add(bati);
  }
  // the drum and its cranks on their anchor, the chain wound on the drum turning with them
  if (treuil && anchor) {
    treuil.position.set(0, 0, 0);
    anchor.add(treuil);
    if (wound) treuil.add(wound);
  }
  // under the pulley where the chain leaves: the hanging chain (stretched to its length) and the basket at its end
  const hang = new THREE.Group();
  if (exit) {
    exit.add(hang);
    if (hanging) hang.add(hanging);
    if (panier) {
      panier.position.set(0, 0, 0);
      exit.add(panier);
    }
  }
  // the chain from the drum to the pulley, along the frame (the same metal as the hanging chain and the pulley)
  const chainMat = hanging?.material ?? new THREE.MeshStandardMaterial({ color: 0x444a50, metalness: 0.8, roughness: 0.4 });
  const pulley = bati?.getObjectByName('Poulie_Mobile');
  if (bati) bati.add(chainToPulley(chainMat, pulley?.material ?? chainMat));
  // the fish in the basket, in a heap rather than the model's, all lying the same way
  const modelFish = panier ? childOf(panier, 'Poissons') : null;
  const fish = (panier && fishHeap(loose)) || modelFish;
  if (fish !== modelFish) {
    if (modelFish) modelFish.visible = false;
    panier.add(fish);
  }
  loose?.removeFromParent();
  chaine?.removeFromParent();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = true;
  });

  // the staff gate over the service stairs, in place in the decor's frame; its leaf turns round its hinge
  const gate = rootOf(scene, 'Portillon');
  const leaf = gate ? childOf(gate, 'Battant') : null;
  if (gate) inner.add(gate);
  const leafRest = leaf ? leaf.rotation.y : 0;

  outer.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const exitY = exit ? exit.getWorldPosition(v).y : FEEDING_SCALE * (PLATE.y + 1.425);
  inner.localToWorld(v.copy(KEEPER_AT));
  const keeper = { x: v.x, y: BALANCE.feedingDeckHeight, z: v.z, rot: quarterAngle(b.rot ?? 0) };
  // the keeper's way (src/render/feedingshow.js keeperRoute), in the world
  const route = KEEPER_ROUTE.map((p) => inner.localToWorld(p.clone()));

  // How open the staff gate is, 0 (shut) .. 1 (open onto the deck, almost a quarter turn).
  function setGate(f) {
    if (leaf) leaf.rotation.y = leafRest - Math.max(0, Math.min(1, f)) * GATE_OPEN;
  }

  function update(t, drop) {
    const pose = showPose(t, drop);
    const L = pose.chainLen / FEEDING_SCALE; // in the model
    // (paying out: the chain leaves the front of the drum going up, so its front turns up, its top away from the water)
    if (treuil) treuil.rotation.x = -pose.crankAngle;
    hang.scale.set(1, Math.max(1e-3, L / len0), 1);
    if (panier) panier.position.y = -L;
    if (fish) fish.visible = pose.fish;
    return pose;
  }
  update(null, Math.max(0.5, exitY));
  return { group: outer, update, exitY, keeper, route, setGate };
}

