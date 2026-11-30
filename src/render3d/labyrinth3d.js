// The minotaur's labyrinth in 3D (src/sim/labyrinth.js): the user's model (src/assets/3d/labyrinth.glb.json, from
// models/labyrinth), its stone walls (raised, and in photo textures), paving, iron grilles and bronze caps, scaled
// to its 8 x 7 tiles and turned with it. Its empties (Entree_Visiteurs, Minotaure_Embuscade...) are the points src/config/labyrinth.js uses.
import * as THREE from 'three';
import { quarterAngle, turnOffset } from '../sim/facing.js';
import { MAZE_CENTRE, MAZE_SCALE } from '../config/labyrinth.js';
import { labyrinthAnchor } from '../sim/labyrinth.js';

const LIFT = 0.05; // m

// How much higher its walls are than in the model (1.45 m there): about 2.65 m once the model is scaled, so that
// one cannot see over them, like a real labyrinth (its grilles as high, its bronze caps on their tops).
export const WALL_RAISE = 1.9;
const WALL_TEX_M = 2.2; // m of wall per copy of its stone texture
const FLOOR_TEX_M = 3.6; // m of paving per copy of its flagstones

// Texture coordinates for a mesh of axis-aligned blocks, in metres of the model: each face takes the two axes it
// lies along (a wall's side: along it and up; a top: x and z), `per` metres for one copy of the texture.
function boxUv(mesh, root, per) {
  const g = mesh.geometry;
  const pos = g.attributes.position, nor = g.attributes.normal;
  if (!pos || !nor) return;
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const nm = new THREE.Matrix3().getNormalMatrix(toRoot);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
    n.fromBufferAttribute(nor, i).applyMatrix3(nm);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    const [u, v] = ay >= ax && ay >= az ? [p.x, p.z] : ax >= az ? [p.z, p.y] : [p.x, p.y];
    uv[2 * i] = u / per;
    uv[2 * i + 1] = v / per;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// Readies the loaded model once (its copies share it): its walls, grilles and caps raised (WALL_RAISE), its stone
// walls and its paving dressed in photo textures (`tex(name, colour?)`: the park's texture loader; old stone
// courses, src/assets/3d/tex/maze-wall*, and limestone flagstones, maze-floor*), matte, each of the model's
// shades kept as a slight tint; its grilles black iron, its caps bronze.
export function dressLabyrinth(root, tex) {
  if (root.userData.dressed) return root;
  root.userData.dressed = true;
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  // higher walls: every part but the paving stretched upward from the ground (the caps only lifted)
  for (const o of meshes) {
    const name = o.material?.name ?? '';
    if (/Dallage/.test(name)) continue;
    o.position.y *= WALL_RAISE;
    if (!/Bronze/.test(name)) o.scale.y *= WALL_RAISE;
  }
  const look = (kind) => (tex ? {
    map: tex(`maze-${kind}`), normalMap: tex(`maze-${kind}-n`, false), roughnessMap: tex(`maze-${kind}-r`, false),
    aoMap: tex(`maze-${kind}-r`, false),
  } : {});
  const shared = new Map(); // one material per shade
  for (const o of meshes) {
    const m = o.material;
    const name = m?.name ?? '';
    const stone = /Calcaire/.test(name), floor = /Dallage/.test(name);
    if (stone || floor) {
      boxUv(o, root, stone ? WALL_TEX_M : FLOOR_TEX_M);
      if (!shared.has(name)) {
        // the model's shade (about 0.3) as a tint around white, so that its courses still differ a little
        const tint = m.color.clone().multiplyScalar(stone ? 2.6 : 2.3);
        tint.r = Math.min(tint.r, 1.1); tint.g = Math.min(tint.g, 1.1); tint.b = Math.min(tint.b, 1.1);
        const mat = new THREE.MeshStandardMaterial({
          name, color: new THREE.Color(1, 1, 1).lerp(tint, 0.35), roughness: 1, metalness: 0,
          aoMapIntensity: 0.8, normalScale: new THREE.Vector2(1.2, 1.2), ...look(stone ? 'wall' : 'floor'),
        });
        shared.set(name, mat);
      }
      o.material = shared.get(name);
      // (the ambient occlusion map reads the same coordinates)
      o.geometry.setAttribute('uv1', o.geometry.attributes.uv);
    } else if (/Fer/.test(name)) Object.assign(m, { roughness: 0.5, metalness: 0.6 });
    else if (/Bronze/.test(name)) Object.assign(m, { roughness: 0.45, metalness: 0.8 });
  }
  return root;
}

// The labyrinth `b` from the loaded model `template` (its scene): a group in the world (T m per tile).
export function buildLabyrinth(template, b, T = 2.5, tex = null) {
  const a = labyrinthAnchor(b);
  // the model's centre on the local (-0.5, 0) of the labyrinth (the middle of its 8 x 7 tiles), turned with it
  const o = turnOffset(-0.5, 0, b.rot ?? 0);
  const outer = new THREE.Group();
  outer.position.set((a.tx + o.dx) * T, 0, (a.ty + o.dy) * T);
  outer.rotation.y = quarterAngle(b.rot ?? 0);
  outer.userData.buildingId = b.id;
  const inner = dressLabyrinth(template, tex).clone(true);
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
