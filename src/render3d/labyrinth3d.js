// The minotaur's labyrinth in 3D (src/sim/labyrinth.js): the user's model (src/assets/3d/labyrinth.glb.json, from
// models/labyrinth), made a hedge labyrinth: its walls raised and clipped boxwood, its paving gravel, its iron
// grilles kept; scaled to its 8 x 7 tiles and turned with it. Its empties (Entree_Visiteurs, Minotaure_Embuscade...) are the points src/config/labyrinth.js uses.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { quarterAngle, turnOffset } from '../sim/facing.js';
import { MAZE_CENTRE, MAZE_SCALE, MAZE_MAP, MAZE_COLS, MAZE_ROWS, MAZE_POINTS, cellX, cellZ } from '../config/labyrinth.js';
import { labyrinthAnchor } from '../sim/labyrinth.js';

const LIFT = 0.05; // m

// How much higher its walls are than in the model (1.45 m there): about 2.65 m once the model is scaled, so that
// one cannot see over them, like a real labyrinth (its grilles as high).
export const WALL_RAISE = 1.9;
const HEDGE_TEX_M = 1.3; // m of hedge per copy of its leaves (src/assets/3d/tex/maze-hedge*, scripts/3d/hedge-texture.py)
const GRAVEL_TEX_M = 2.0; // m of gravel per copy of its texture

// Texture coordinates for a mesh of axis-aligned blocks, in metres of the model: each face takes the two axes it
// lies along (a wall's side: along it and up; a top: x and z), `per` metres for one copy of the texture.
function boxUv(mesh, toRoot, per) {
  const g = mesh.geometry;
  const pos = g.attributes.position, nor = g.attributes.normal;
  if (!pos || !nor) return;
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
  g.setAttribute('uv1', g.attributes.uv); // (the ambient occlusion map reads the same coordinates)
}

// The foot of a hedge in its shade: vertex colours from dark at the ground to full on its top (`top`, m).
function hedgeShade(mesh, toRoot, top) {
  const pos = mesh.geometry.attributes.position;
  const p = new THREE.Vector3();
  const c = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
    const k = 0.45 + 0.55 * THREE.MathUtils.smoothstep(p.y, 0, top);
    c[3 * i] = c[3 * i + 1] = c[3 * i + 2] = k;
  }
  mesh.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

const HEDGE_THICK = 0.55; // m (in the model)
const GRILLE_GAP = 1.3; // m left open in the hedge for each iron grille of the model
const H_HALF = 1.075; // half a cell

// The hedge of the labyrinth, one piece, from its plan (src/config/labyrinth.js MAZE_MAP), in the model's frame:
// a clipped block along each wall of the plan (rounded edges, overlapping at the corners), a gap where the model
// has its iron grilles, its three ways in left open (the visitors' entrance and exit, the minotaur's gate).
export function hedgeGeometry(height) {
  const xb = (i) => (i < MAZE_COLS ? cellX(i) - H_HALF : cellX(MAZE_COLS - 1) + H_HALF); // boundary left of column i
  const zb = (j) => (j === 0 ? cellZ(0) - 1.25 : j < MAZE_ROWS ? cellZ(j) - H_HALF : cellZ(MAZE_ROWS - 1) + H_HALF);
  const open = new Set([
    `h,${MAZE_POINTS.visitorsIn.cell[0]},${MAZE_ROWS}`, // south of (0, 7)
    `v,${MAZE_COLS},${MAZE_POINTS.visitorsOut.cell[1]}`, // east of (8, 1)
    `h,${MAZE_POINTS.minotaurIn.cell[0]},0`, // north of (8, 0)
  ]);
  const parts = [];
  const block = (x0, z0, x1, z1) => {
    const lx = Math.abs(x1 - x0) + HEDGE_THICK, lz = Math.abs(z1 - z0) + HEDGE_THICK;
    const g = new RoundedBoxGeometry(lx, height, lz, 2, 0.14);
    g.translate((x0 + x1) / 2, height / 2, (z0 + z1) / 2);
    parts.push(g);
  };
  for (let j = 0; j <= MAZE_ROWS; j++) {
    const line = MAZE_MAP[2 * j];
    for (let i = 0; i < MAZE_COLS; i++) {
      const c = line.slice(3 * i + 1, 3 * i + 3);
      if (c === '  ' || open.has(`h,${i},${j}`)) continue;
      const z = zb(j), x0 = xb(i), x1 = xb(i + 1);
      if (c === 'GG') {
        const mid = (x0 + x1) / 2;
        block(x0, z, mid - GRILLE_GAP / 2 - HEDGE_THICK / 2, z);
        block(mid + GRILLE_GAP / 2 + HEDGE_THICK / 2, z, x1, z);
      } else block(x0, z, x1, z);
    }
  }
  for (let j = 0; j < MAZE_ROWS; j++) {
    const line = MAZE_MAP[2 * j + 1];
    for (let i = 0; i <= MAZE_COLS; i++) {
      if (line[3 * i] !== '|' || open.has(`v,${i},${j}`)) continue;
      block(xb(i), zb(j), xb(i), zb(j + 1));
    }
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  for (const p of parts) p.dispose();
  return g;
}

// Readies the loaded model once (its copies share it): a hedge labyrinth. Its walls a clipped boxwood hedge built
// from its plan (hedgeGeometry, as high as its walls raised by WALL_RAISE), their feet in shade; its paving made light gravel; its iron grilles
// kept, its bronze caps (on stone pillars) left out. `tex(name, colour?)`: the park's texture loader (none: the
// model's own colours, matte).
export function dressLabyrinth(root, tex) {
  if (root.userData.dressed) return root;
  root.userData.dressed = true;
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  // higher walls: every part but the paving stretched upward from the ground
  for (const o of meshes) {
    const name = o.material?.name ?? '';
    if (/Dallage/.test(name)) continue;
    o.position.y *= WALL_RAISE;
    o.scale.y *= WALL_RAISE;
  }
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const look = (kind) => (tex ? {
    map: tex(`maze-${kind}`), normalMap: tex(`maze-${kind}-n`, false), roughnessMap: tex(`maze-${kind}-r`, false),
    aoMap: tex(`maze-${kind}-r`, false),
  } : {});
  const hedge = new THREE.MeshStandardMaterial({
    name: 'Haie', color: tex ? 0xffffff : 0x2f5a22, roughness: 1, metalness: 0, vertexColors: true,
    aoMapIntensity: 1, normalScale: new THREE.Vector2(1.6, 1.6), ...look('hedge'),
  });
  const gravel = new THREE.MeshStandardMaterial({
    name: 'Gravier', color: tex ? 0xb4aa96 : 0xa09680, roughness: 1, metalness: 0,
    aoMapIntensity: 0.8, ...look('gravel'),
  });
  const top = 1.45 * WALL_RAISE;
  // the hedge, built from the plan (the model's stone walls and pillars left out: their blocks would show)
  const wall = new THREE.Mesh(hedgeGeometry(top), hedge);
  wall.name = 'Haie';
  boxUv(wall, new THREE.Matrix4(), HEDGE_TEX_M);
  hedgeShade(wall, new THREE.Matrix4(), top);
  root.add(wall);
  for (const o of meshes) {
    const name = o.material?.name ?? '';
    const toRoot = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld);
    if (/Calcaire/.test(name)) {
      o.visible = false;
    } else if (/Dallage/.test(name)) {
      boxUv(o, toRoot, GRAVEL_TEX_M);
      o.material = gravel;
    } else if (/Fer/.test(name)) Object.assign(o.material, { roughness: 0.5, metalness: 0.6 });
    else if (/Bronze/.test(name)) o.visible = false;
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
