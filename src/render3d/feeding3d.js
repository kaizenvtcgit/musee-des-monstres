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
  const fish = panier ? childOf(panier, 'Poissons') : null;
  // (the loose fish would only fall into the water when the kraken catches the basket: left out)
  if (loose) loose.visible = false;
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
    if (treuil) treuil.rotation.x = pose.crankAngle; // (paying out: the top of the drum turns toward the water)
    hang.scale.set(1, Math.max(1e-3, L / len0), 1);
    if (panier) panier.position.y = -L;
    if (fish) fish.visible = pose.fish;
    return pose;
  }
  update(null, Math.max(0.5, exitY));
  return { group: outer, update, exitY, keeper, route, setGate };
}

