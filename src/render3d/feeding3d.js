// The kraken feeding platform in 3D (src/sim/feeding.js): the stone platform with its stairs and pontoon, the
// winch on the pontoon, its chain and the basket of fish it lowers into the basin during a show
// (src/render/feedingshow.js gives where everything is at each instant).
//
// The model (src/assets/3d/feeding.glb.json, models/feeding) has seven roots, each part in the frame of the decor:
// Decor (the platform, +z toward the water, its pontoon on +x), Bati (the winch's frame, standing on y = 0, its
// empties Ancrage_Tambour and Sortie_Chaine), Treuil (drum and cranks, centred on the drum's axis, along x),
// Chaine (Chaine_Suspendue, Chaine_Tambour: only their metal is used, the chain is made link by link in
// src/render3d/winch-chain.js), Panier (the basket hanging from y = 0, its fish all lying the same way: replaced by
// a heap of the loose fish), Poissons (three loose fish) and Portillon (the staff gate over the service
// stairs, its leaf Battant turning round the hinge post).
import * as THREE from 'three';
import { quarterAngle } from '../sim/facing.js';
import { BALANCE } from '../config/balance.js';
import { showPose } from '../render/feedingshow.js';
import { buildWinchChain } from './winch-chain.js';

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
  const hanging = chaine?.getObjectByName('Chaine_Suspendue');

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
  // the drum and its cranks on their anchor
  if (treuil && anchor) {
    treuil.position.set(0, 0, 0);
    anchor.add(treuil);
  }
  // the basket under the pulley where the chain leaves it
  if (exit && panier) {
    panier.position.set(0, 0, 0);
    exit.add(panier);
  }
  // the chain, link by link, from the drum round which it is wound to the basket (src/render3d/winch-chain.js):
  // made for the basin's depth on the first update, in the metal of the model's chain (whose meshes are left out)
  const chainMat = hanging?.material ?? new THREE.MeshStandardMaterial({ color: 0x444a50, metalness: 0.8, roughness: 0.4 });
  const pulley = bati?.getObjectByName('Poulie_Mobile');
  let winch = null, winchMax = 0;
  function chainFor(maxOut) {
    if (winch && maxOut <= winchMax) return winch;
    if (winch) {
      winch.group.removeFromParent();
      winch.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    }
    winchMax = maxOut + 0.05;
    winch = buildWinchChain(chainMat, pulley?.material ?? chainMat, winchMax, { drum: treuil, pulley });
    bati?.add(winch.group);
    return winch;
  }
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
    // the links slide along the chain's way, the drum and the wheels turn with them
    chainFor(Math.max(L, drop / FEEDING_SCALE)).update(L);
    if (panier) panier.position.y = -L;
    if (fish) fish.visible = pose.fish;
    return pose;
  }
  update(null, Math.max(0.5, exitY));
  return { group: outer, update, exitY, keeper, route, setGate };
}

