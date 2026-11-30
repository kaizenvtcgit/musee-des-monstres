// The minotaur's labyrinth in 3D (src/sim/labyrinth.js): the user's model (src/assets/3d/labyrinth.glb.json, from
// models/labyrinth), its stone walls, paving, iron grilles and bronze caps, scaled to its 8 x 7 tiles and turned
// with it. Its empties (Entree_Visiteurs, Minotaure_Embuscade...) are the points src/config/labyrinth.js uses.
import * as THREE from 'three';
import { quarterAngle, turnOffset } from '../sim/facing.js';
import { MAZE_CENTRE, MAZE_SCALE } from '../config/labyrinth.js';
import { labyrinthAnchor } from '../sim/labyrinth.js';

const LIFT = 0.05; // m

// The model's materials as they look outdoors: its stone and paving matte and a little darker (made with a glossy 0.4, they would
// mirror the sky and look white), its grilles black iron, its caps bronze. Done once on the loaded model (its
// copies share them).
export function dressLabyrinth(root) {
  root.traverse((o) => {
    const m = o.isMesh ? o.material : null;
    if (!m || m.userData.dressed) return;
    m.userData.dressed = true;
    // (and a little darker: the park's bright sun would bleach its pale limestone)
    if (/Calcaire|Dallage/.test(m.name)) {
      Object.assign(m, { roughness: 0.92, metalness: 0 });
      m.color.multiplyScalar(0.72);
    }
    else if (/Fer/.test(m.name)) Object.assign(m, { roughness: 0.5, metalness: 0.6 });
    else if (/Bronze/.test(m.name)) Object.assign(m, { roughness: 0.45, metalness: 0.8 });
  });
  return root;
}

// The labyrinth `b` from the loaded model `template` (its scene): a group in the world (T m per tile).
export function buildLabyrinth(template, b, T = 2.5) {
  const a = labyrinthAnchor(b);
  // the model's centre on the local (-0.5, 0) of the labyrinth (the middle of its 8 x 7 tiles), turned with it
  const o = turnOffset(-0.5, 0, b.rot ?? 0);
  const outer = new THREE.Group();
  outer.position.set((a.tx + o.dx) * T, 0, (a.ty + o.dy) * T);
  outer.rotation.y = quarterAngle(b.rot ?? 0);
  outer.userData.buildingId = b.id;
  const inner = dressLabyrinth(template).clone(true);
  inner.scale.setScalar(MAZE_SCALE);
  // (its paving 4 cm thick around y = 0: raised just above the lawn, which would show through it)
  inner.position.set(-MAZE_CENTRE.x * MAZE_SCALE, LIFT, -MAZE_CENTRE.z * MAZE_SCALE);
  inner.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.buildingId = b.id;
  });
  outer.add(inner);
  return outer;
}
