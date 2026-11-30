// The minotaur's labyrinth in 3D (src/sim/labyrinth.js): the user's model (src/assets/3d/labyrinth.glb.json, from
// models/labyrinth), made a hedge labyrinth: its walls raised and clipped boxwood, its paving gravel, its iron
// grilles kept; scaled to its 8 x 7 tiles and turned with it. Its empties (Entree_Visiteurs, Minotaure_Embuscade...) are the points src/config/labyrinth.js uses.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { quarterAngle, turnOffset } from '../sim/facing.js';
import { MAZE_CENTRE, MAZE_SCALE, MAZE_MAP, MAZE_COLS, MAZE_ROWS, MAZE_POINTS, cellX, cellZ } from '../config/labyrinth.js';
import { labyrinthAnchor } from '../sim/labyrinth.js';
import { antiTile } from './grounds.js';

const LIFT = 0.05; // m

// How much higher its walls are than in the model (1.45 m there): about 2.65 m once the model is scaled, so that
// one cannot see over them, like a real labyrinth (its grilles as high).
export const WALL_RAISE = 1.9;
const HEDGE_TEX_M = 1.3; // m of hedge per copy of its leaves (src/assets/3d/tex/maze-hedge*, scripts/3d/hedge-texture.py)
const GRAVEL_TEX_M = 2.0; // m of gravel per copy of its texture
const STONE_TEX_M = 2.3; // m of wall per copy of its stones

// Texture coordinates for a mesh of axis-aligned blocks, in metres of the model: each face takes the two axes it
// lies along (a wall's side: along it and up; a top: x and z), `per` metres for one copy of the texture.
// `shift`: each flat face moved along the texture by its own place (where it stands across: two parallel walls,
// or the two sides of one, do not show the same stones).
function boxUv(mesh, toRoot, per, shift = false) {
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
    const top = ay >= ax && ay >= az, side = !top && ax >= az;
    const [u, v] = top ? [p.x, p.z] : side ? [p.z, p.y] : [p.x, p.y];
    const across = shift ? (top ? p.y : side ? p.x : p.z) * (n.x + n.y + n.z > 0 ? 1 : -1.31) : 0;
    uv[2 * i] = (u + across * 2.37) / per;
    uv[2 * i + 1] = (v + across * 1.61) / per;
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
    // and patches of it a little lighter or darker, its top lighter (new growth in the sun)
    const patch = 0.82 + 0.36 * fbm(p.x * 0.45 + 7, p.y * 0.45, p.z * 0.45);
    const k = (0.42 + 0.58 * THREE.MathUtils.smoothstep(p.y, 0, top)) * patch;
    const sun = mesh.geometry.attributes.normal.getY(i) > 0.7 ? 1.12 : 1;
    c[3 * i] = k * sun;
    c[3 * i + 1] = k * sun * 1.02;
    c[3 * i + 2] = k;
  }
  mesh.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

const HEDGE_THICK = 0.55; // m (in the model)
const SPRIGS = 3500; // tufts of leaves over the whole hedge
const GRILLE_GAP = 1.3; // m left open in the hedge for each iron grille of the model
const H_HALF = 1.075; // half a cell

const STONE_THICK = 0.6; // m: the stone walls round the minotaur's corridor
const POST = 0.8; // m across: the pillars on each side of its grilles and of its gate
const GATE_GAP = 1.6; // m: the minotaur's gate in the north wall
const STONE_CAP = 0.12; // m: the flat coping stones on top

// Where the walls of the labyrinth go, from its plan (src/config/labyrinth.js MAZE_MAP), in the model's frame:
// stone all round the minotaur's corridor (its first row: the wall between it and the maze with the iron grilles,
// its north wall with the minotaur's gate, its two ends), hedge everywhere else. A hedge that comes to a stone wall
// stops against it. { stones: [{ axis, at, from, to, gaps: [[a, b]] }], hedges: [{ x0, z0, x1, z1 }] (their
// footprints), rects: the stone walls' footprints }.
export function mazeWalls() {
  const xb = (i) => (i < MAZE_COLS ? cellX(i) - H_HALF : cellX(MAZE_COLS - 1) + H_HALF); // boundary left of column i
  const zb = (j) => (j === 0 ? cellZ(0) - 1.25 : j < MAZE_ROWS ? cellZ(j) - H_HALF : cellZ(MAZE_ROWS - 1) + H_HALF);
  const half = STONE_THICK / 2;
  const left = xb(0) - half, right = xb(MAZE_COLS) + half;
  const grilles = [];
  for (let i = 0; i < MAZE_COLS; i++) {
    if (MAZE_MAP[2].slice(3 * i + 1, 3 * i + 3) === 'GG') grilles.push([cellX(i) - GRILLE_GAP / 2, cellX(i) + GRILLE_GAP / 2]);
  }
  const gate = cellX(MAZE_POINTS.minotaurIn.cell[0]);
  const stones = [
    { axis: 'x', at: zb(1), from: left, to: right, gaps: grilles }, // between the corridor and the maze
    { axis: 'x', at: zb(0), from: left, to: right, gaps: [[gate - GATE_GAP / 2, gate + GATE_GAP / 2]] }, // north
    { axis: 'z', at: xb(0), from: zb(0), to: zb(1), gaps: [] }, // its west end
    { axis: 'z', at: xb(MAZE_COLS), from: zb(0), to: zb(1), gaps: [] }, // its east end
  ];
  const rects = stones.map((w) => (w.axis === 'x'
    ? { x0: w.from, x1: w.to, z0: w.at - half, z1: w.at + half }
    : { x0: w.at - half, x1: w.at + half, z0: w.from, z1: w.to }));
  const open = new Set([
    `h,${MAZE_POINTS.visitorsIn.cell[0]},${MAZE_ROWS}`, // south of (0, 7)
    `v,${MAZE_COLS},${MAZE_POINTS.visitorsOut.cell[1]}`, // east of (8, 1)
  ]);
  const hedges = [];
  const t = HEDGE_THICK / 2;
  // a hedge's footprint, cut short where it comes into a stone wall
  const hedge = (x0, z0, x1, z1) => {
    let f = { x0: Math.min(x0, x1) - t, x1: Math.max(x0, x1) + t, z0: Math.min(z0, z1) - t, z1: Math.max(z0, z1) + t };
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    for (const r of rects) {
      if (f.x0 >= r.x1 || f.x1 <= r.x0 || f.z0 >= r.z1 || f.z1 <= r.z0) continue;
      if (alongX) f = (r.x0 + r.x1) / 2 < (f.x0 + f.x1) / 2 ? { ...f, x0: r.x1 } : { ...f, x1: r.x0 };
      else f = (r.z0 + r.z1) / 2 < (f.z0 + f.z1) / 2 ? { ...f, z0: r.z1 } : { ...f, z1: r.z0 };
    }
    if (f.x1 - f.x0 > 0.05 && f.z1 - f.z0 > 0.05) hedges.push(f);
  };
  for (let j = 2; j <= MAZE_ROWS; j++) {
    const line = MAZE_MAP[2 * j];
    for (let i = 0; i < MAZE_COLS; i++) {
      const c = line.slice(3 * i + 1, 3 * i + 3);
      if (c !== '  ' && !open.has(`h,${i},${j}`)) hedge(xb(i), zb(j), xb(i + 1), zb(j));
    }
  }
  for (let j = 1; j < MAZE_ROWS; j++) {
    const line = MAZE_MAP[2 * j + 1];
    for (let i = 0; i <= MAZE_COLS; i++) {
      if (line[3 * i] === '|' && !open.has(`v,${i},${j}`)) hedge(xb(i), zb(j), xb(i), zb(j + 1));
    }
  }
  return { stones, hedges, rects };
}

// How far a point (x, z) is from the nearest stone wall's footprint (m; 0 inside one).
const stoneDistance = (rects, x, z) => Math.min(...rects.map((r) => Math.hypot(
  Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1))));

// The hedge, one piece: a clipped block on each hedge footprint of mazeWalls (rounded edges, overlapping at the
// corners), its surface bulging (see clip) but never into the stone walls.
export function hedgeGeometry(height, walls = mazeWalls()) {
  const parts = walls.hedges.map((f) => {
    const lx = f.x1 - f.x0, lz = f.z1 - f.z0;
    // finely divided (about every 20 cm), so that its surface can bulge
    const seg = Math.min(14, Math.max(4, Math.ceil(Math.max(lx, height, lz) / 0.2)));
    const g = new RoundedBoxGeometry(lx, height, lz, seg, 0.2);
    g.translate((f.x0 + f.x1) / 2, height / 2, (f.z0 + f.z1) / 2);
    g.deleteAttribute('uv');
    return g;
  });
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return clip(merged, (p) => THREE.MathUtils.smoothstep(stoneDistance(walls.rects, p.x, p.z), 0.05, 0.45));
}

// The stone walls of mazeWalls, sturdier than a hedge: as high as the hedges, their openings (the grilles, the
// minotaur's gate) framed by square pillars a little higher, each wall and pillar with a flat coping stone on top.
export function stoneGeometry(height, walls = mazeWalls()) {
  const parts = [];
  // a box from a to b along the wall, w across it, h high from y0
  const box = (w, a, b, across, h, y0 = 0) => {
    const g = w.axis === 'x' ? new THREE.BoxGeometry(b - a, h, across) : new THREE.BoxGeometry(across, h, b - a);
    if (w.axis === 'x') g.translate((a + b) / 2, y0 + h / 2, w.at);
    else g.translate(w.at, y0 + h / 2, (a + b) / 2);
    parts.push(g);
  };
  for (const w of walls.stones) {
    const runs = [];
    let from = w.from;
    for (const [a, b] of w.gaps) {
      runs.push([from, a - POST]);
      from = b + POST;
    }
    runs.push([from, w.to]);
    for (const [a, b] of runs) {
      if (b - a < 0.05) continue;
      box(w, a, b, STONE_THICK, height - STONE_CAP);
      box(w, a - 0.04, b + 0.04, STONE_THICK + 0.1, STONE_CAP, height - STONE_CAP);
    }
    for (const [a, b] of w.gaps) {
      for (const [p0, p1] of [[a - POST, a], [b, b + POST]]) {
        box(w, p0, p1, POST, height + 0.15);
        box(w, p0 - 0.06, p1 + 0.06, POST + 0.12, STONE_CAP + 0.02, height + 0.15);
      }
    }
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  for (const p of parts) p.dispose();
  g.deleteAttribute('uv');
  return g;
}

// Value noise in 3D (0 .. 1), smooth, from a position in metres.
function noise3(x, y, z) {
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const h = (i, j, k) => {
    const n = Math.sin((fx + i) * 127.1 + (fy + j) * 311.7 + (fz + k) * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const sx = x - fx, sy = y - fy, sz = z - fz;
  const u = sx * sx * (3 - 2 * sx), v = sy * sy * (3 - 2 * sy), w = sz * sz * (3 - 2 * sz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(h(0, 0, 0), h(1, 0, 0), u), l(h(0, 1, 0), h(1, 1, 0), u), v),
    l(l(h(0, 0, 1), h(1, 0, 1), u), l(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
const fbm = (x, y, z) => 0.55 * noise3(x, y, z) + 0.3 * noise3(x * 2.1, y * 2.1, z * 2.1) + 0.15 * noise3(x * 4.3, y * 4.3, z * 4.3);

// A hedge clipped by hand: its blocks welded, then each point pushed in or out along its normal (bulges about a
// metre wide, smaller lumps), its normals made again so that the light shows them.
// `free(p)` (0 .. 1): how freely it may bulge there (0 next to a stone wall, so as never to go into it).
function clip(geo, free = () => 1) {
  const g = mergeVertices(geo, 1e-3);
  geo.dispose();
  const pos = g.attributes.position, nor = g.attributes.normal;
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    if (p.y < 0.02) continue; // (its foot on the ground)
    const d = (fbm(p.x * 0.9, p.y * 0.9, p.z * 0.9) - 0.5) * 0.3 + (noise3(p.x * 4, p.y * 4, p.z * 4) - 0.5) * 0.07;
    p.addScaledVector(n, d * free(p));
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  return g;
}

// Tufts of leaves sticking out of the hedge (`geo`: its surface), `count` of them, area for area: each a pair of
// crossed leafy cards (src/assets/3d/tex/maze-hedge-sprig.webp, scripts/3d/hedge-texture.py) leaning out of it.
export function hedgeSprigs(geo, count, material, rng = Math.random) {
  const pos = geo.attributes.position, idx = geo.index;
  const tri = idx ? idx.count / 3 : pos.count / 3;
  const at = (k) => (idx ? idx.getX(k) : k);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const areas = new Float32Array(tri);
  let total = 0;
  for (let t = 0; t < tri; t++) {
    a.fromBufferAttribute(pos, at(3 * t)); b.fromBufferAttribute(pos, at(3 * t + 1)); c.fromBufferAttribute(pos, at(3 * t + 2));
    total += b.sub(a).cross(c.sub(a)).length() / 2;
    areas[t] = total;
  }
  const card = new THREE.PlaneGeometry(1, 1).translate(0, 0.42, 0);
  const cross = mergeGeometries([card, card.clone().rotateY(Math.PI / 2)]);
  const mesh = new THREE.InstancedMesh(cross, material, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), spin = new THREE.Quaternion();
  const n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    // a triangle, as likely as it is large, and a point on it
    const r = rng() * total;
    let lo = 0, hi = tri - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (areas[mid] < r) lo = mid + 1; else hi = mid; }
    a.fromBufferAttribute(pos, at(3 * lo)); b.fromBufferAttribute(pos, at(3 * lo + 1)); c.fromBufferAttribute(pos, at(3 * lo + 2));
    let u = rng(), v = rng();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    p.copy(a).addScaledVector(b.clone().sub(a), u).addScaledVector(c.clone().sub(a), v);
    n.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
    if (p.y < 0.25) { i--; continue; } // (none at its very foot)
    // out of the surface, leaning a little toward the sky, turned at random round it
    n.lerp(up, 0.25).normalize();
    q.setFromUnitVectors(up, n);
    spin.setFromAxisAngle(up, rng() * Math.PI);
    q.multiply(spin);
    const s = 0.25 + rng() * 0.25;
    p.addScaledVector(n, -0.06);
    m.compose(p, q, sc.set(s, s, s));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, col.setRGB(0.66, 0.72, 0.64).multiplyScalar(0.8 + rng() * 0.4));
  }
  card.dispose();
  return mesh;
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
    name: 'Haie', color: tex ? 0x8c9c7c : 0x2f5a22, roughness: 1, metalness: 0, vertexColors: true,
    aoMapIntensity: 1, normalScale: new THREE.Vector2(2.2, 2.2), ...look('hedge'),
  });
  const gravel = new THREE.MeshStandardMaterial({
    name: 'Gravier', color: tex ? 0xb4aa96 : 0xa09680, roughness: 1, metalness: 0,
    aoMapIntensity: 0.8, ...look('gravel'),
  });
  const top = 1.45 * WALL_RAISE;
  // the hedge, built from the plan (the model's stone walls and pillars left out: their blocks would show)
  const walls = mazeWalls();
  const wall = new THREE.Mesh(hedgeGeometry(top, walls), hedge);
  wall.name = 'Haie';
  boxUv(wall, new THREE.Matrix4(), HEDGE_TEX_M);
  hedgeShade(wall, new THREE.Matrix4(), top);
  root.add(wall);
  // the stone walls round the minotaur's corridor (irregular stones: tex/maze-wall*, ambientCG Bricks100), sturdier
  // than a hedge
  const stoneMat = new THREE.MeshStandardMaterial({
    name: 'Pierre', color: tex ? 0xd8d0c0 : 0x9a8c74, roughness: 1, metalness: 0, aoMapIntensity: 0.9,
    normalScale: new THREE.Vector2(1.4, 1.4), ...look('wall'),
  });
  // (its stones shaded in patches, as the grounds are, src/render3d/grounds.js; not mixed with a turned copy of
  // themselves, which would tilt the courses)
  if (tex) antiTile(stoneMat, 0, false, STONE_TEX_M * 4);
  const stone = new THREE.Mesh(stoneGeometry(top, walls), stoneMat);
  stone.name = 'Mur_Minotaure';
  boxUv(stone, new THREE.Matrix4(), STONE_TEX_M, true);
  root.add(stone);
  // and its tufts sticking out (fewer on modest devices: tex says so with lowTex)
  if (tex) {
    const sprig = new THREE.MeshStandardMaterial({
      name: 'Brins', map: tex('maze-hedge-sprig'), color: 0xa4b498, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8,
    });
    let seed = 1;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const tufts = hedgeSprigs(wall.geometry, SPRIGS, sprig, rng);
    tufts.name = 'Brins';
    tufts.receiveShadow = true;
    root.add(tufts);
  }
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
