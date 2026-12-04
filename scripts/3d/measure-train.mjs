// Measures the Petit Train models (src/assets/3d/train*.glb.json) and prints the values of src/sim/train-model.js.
// Reads the glTF JSON inside the .glb (no three.js), world matrices included, so the quantized (KHR_mesh_quantization)
// models are measured as drawn. Axes of the train model: it rolls toward -X, Z across (axle of the wheels), Y up.
// Usage: node scripts/3d/measure-train.mjs [train.glb.json] [driver.glb.json] [station.glb.json]
//   (default: the three files of src/assets/3d/; a plain .glb is accepted too)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const T = 2.5; // metres per tile
const BENCH_Z = 0.35; // centre of each half of a bench across the wagon: its top lies in z 0.1..0.63 (the mesh bounds, +-0.76, include the legs)
const SEAT_BACK = 0.12; // m: a seated passenger's hips in front of the backrest
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

export function readGltf(file) {
  let buf = readFileSync(file);
  if (file.endsWith('.json')) buf = Buffer.from(JSON.parse(buf.toString()).glb, 'base64');
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file} is not a .glb`);
  const len = buf.readUInt32LE(8);
  let off = 12, json = null, bin = null;
  while (off < len) {
    const n = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    const data = buf.subarray(off + 8, off + 8 + n);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString());
    else if (type === 0x004e4942) bin = data;
    off += 8 + n;
  }
  return { json, bin };
}

// column-major 4x4 helpers
const ident = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mul = (a, b) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
function local(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale || [1, 1, 1];
  const [tx, ty, tz] = n.translation || [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}
export const apply = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];

// A model: nodes with world matrices, parents, and the world-space bounds of the meshes under each node.
export function loadModel(file) {
  const g = readGltf(file);
  const { json } = g;
  const nodes = json.nodes.map((n, i) => ({ i, name: n.name || `#${i}`, n, children: n.children || [], parent: -1, world: ident() }));
  nodes.forEach((n) => n.children.forEach((c) => { nodes[c].parent = n.i; }));
  const visit = (i, pw) => { const n = nodes[i]; n.world = mul(pw, local(n.n)); n.children.forEach((c) => visit(c, n.world)); };
  for (const s of json.scenes[json.scene || 0].nodes) visit(s, ident());
  const meshBox = (n) => { // world AABB of the node's own mesh (all primitives), from the POSITION accessors
    if (n.n.mesh === undefined) return null;
    const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const p of json.meshes[n.n.mesh].primitives) {
      for (const v of readAccessor(g, p.attributes.POSITION)) { // every vertex: a rotated node would inflate its box
        const q = apply(n.world, v);
        for (let d = 0; d < 3; d++) { box[0][d] = Math.min(box[0][d], q[d]); box[1][d] = Math.max(box[1][d], q[d]); }
      }
    }
    return box;
  };
  const byName = (re) => nodes.filter((n) => re.test(n.name));
  // the world x of every vertex of a node's own mesh
  const vertexXs = (n) => json.meshes[n.n.mesh].primitives.flatMap((p) => readAccessor(g, p.attributes.POSITION).map((v) => apply(n.world, v)[0]));
  const pos = (n) => [n.world[12], n.world[13], n.world[14]];
  const descendants = (n) => [n, ...n.children.flatMap((c) => descendants(nodes[c]))];
  // bounds of everything drawn under `n`; `filter(node)` may skip some
  const bounds = (n, filter = () => true) => {
    const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const d of descendants(n)) {
      if (!filter(d)) continue;
      const b = meshBox(d);
      if (b) for (let k = 0; k < 3; k++) { box[0][k] = Math.min(box[0][k], b[0][k]); box[1][k] = Math.max(box[1][k], b[1][k]); }
    }
    return box;
  };
  return { json, nodes, byName, pos, descendants, bounds, meshBox, vertexXs };
}
export const r2 = (v) => Math.round(v * 100) / 100;
export const fmt = (v) => `[${v.map(r2).join(', ')}]`;


// ---- reading accessors and animations ----
const COMP = { 5120: [1, 'Int8'], 5121: [1, 'UInt8'], 5122: [2, 'Int16LE'], 5123: [2, 'UInt16LE'], 5125: [4, 'UInt32LE'], 5126: [4, 'FloatLE'] };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
export function readAccessor({ json, bin }, idx) {
  const a = json.accessors[idx];
  const [size, kind] = COMP[a.componentType];
  const n = NCOMP[a.type];
  const norm = (v) => (a.normalized ? Math.max(v / NORM[a.componentType], -1) : v);
  const out = [];
  const bv = a.bufferView === undefined ? null : json.bufferViews[a.bufferView]; // none: all zeros (+ sparse overrides)
  const stride = bv ? bv.byteStride || size * n : 0;
  for (let i = 0; i < a.count; i++) {
    const row = [];
    for (let c = 0; c < n; c++) row.push(bv ? norm(bin['read' + kind]((bv.byteOffset || 0) + (a.byteOffset || 0) + i * stride + c * size)) : 0);
    out.push(row);
  }
  if (a.sparse) { // sparse accessor: some elements replaced
    const sp = a.sparse;
    const ib = json.bufferViews[sp.indices.bufferView], vb = json.bufferViews[sp.values.bufferView];
    const [isz, ikind] = COMP[sp.indices.componentType];
    for (let k = 0; k < sp.count; k++) {
      const at = bin['read' + ikind]((ib.byteOffset || 0) + (sp.indices.byteOffset || 0) + k * isz);
      for (let c = 0; c < n; c++) out[at][c] = norm(bin['read' + kind]((vb.byteOffset || 0) + (sp.values.byteOffset || 0) + (k * n + c) * size));
    }
  }
  return n === 1 ? out.map((r) => r[0]) : out;
}
const slerp = (a, b, t) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) { b = b.map((v) => -v); d = -d; }
  let w;
  if (d > 0.9995) w = [1 - t, t];
  else { const th = Math.acos(d), s = Math.sin(th); w = [Math.sin((1 - t) * th) / s, Math.sin(t * th) / s]; }
  const q = a.map((v, i) => v * w[0] + b[i] * w[1]);
  const l = Math.hypot(...q);
  return q.map((v) => v / l);
};
const sample = (times, values, t, path) => {
  if (times.length === 1 || t <= times[0]) return values[0];
  if (t >= times[times.length - 1]) return values[values.length - 1];
  let k = 0;
  while (times[k + 1] < t) k++;
  const u = (t - times[k]) / (times[k + 1] - times[k]);
  return path === 'rotation' ? slerp(values[k], values[k + 1], u) : values[k].map((v, i) => v + (values[k + 1][i] - v) * u);
};

// Duration of each clip: the largest `input` of its samplers.
export function clipDurations(file) {
  const g = readGltf(file);
  const out = {};
  for (const an of g.json.animations || []) {
    out[an.name] = Math.max(...an.samplers.map((s) => Math.max(...readAccessor(g, s.input))));
  }
  return out;
}

// Walk speed from the stride of the "Walk" clip, which plays on the spot: the feet's travel along the walking axis
// (max - min of a foot's position relative to the hips, in the model's own frame) is one step; a cycle holds two.
export function walkSpeed(file) {
  const g = readGltf(file);
  const { json } = g;
  const walk = json.animations.find((a) => a.name === 'Walk');
  const dur = clipDurations(file).Walk;
  const chan = new Map(); // node -> { path: { times, values } }
  for (const c of walk.channels) {
    if (!['translation', 'rotation', 'scale'].includes(c.target.path)) continue;
    const s = walk.samplers[c.sampler];
    if (!chan.has(c.target.node)) chan.set(c.target.node, {});
    chan.get(c.target.node)[c.target.path] = { times: readAccessor(g, s.input), values: readAccessor(g, s.output) };
  }
  const parent = new Array(json.nodes.length).fill(-1);
  json.nodes.forEach((n, i) => (n.children || []).forEach((c) => { parent[c] = i; }));
  const find = (re) => json.nodes.findIndex((n) => re.test(n.name || ''));
  const feet = [find(/LeftFoot/), find(/RightFoot/)];
  const hips = find(/Hips/);
  if (feet.includes(-1) || hips < 0) return null;
  const worldAt = (i, t) => {
    const n = json.nodes[i];
    const ch = chan.get(i) || {};
    const l = local({
      matrix: n.matrix,
      translation: ch.translation ? sample(ch.translation.times, ch.translation.values, t, 'translation') : n.translation,
      rotation: ch.rotation ? sample(ch.rotation.times, ch.rotation.values, t, 'rotation') : n.rotation,
      scale: ch.scale ? sample(ch.scale.times, ch.scale.values, t, 'scale') : n.scale,
    });
    return parent[i] < 0 ? l : mul(worldAt(parent[i], t), l);
  };
  const rel = [[], [], []]; // per axis: the travel of each foot relative to the hips
  const steps = 48;
  for (const f of feet) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < steps; k++) {
      const t = (dur * k) / steps;
      const fw = worldAt(f, t), hw = worldAt(hips, t);
      for (let d = 0; d < 3; d++) { const v = fw[12 + d] - hw[12 + d]; lo[d] = Math.min(lo[d], v); hi[d] = Math.max(hi[d], v); }
    }
    for (let d = 0; d < 3; d++) rel[d].push(hi[d] - lo[d]);
  }
  const axis = [0, 2].sort((a, b) => Math.max(...rel[b]) - Math.max(...rel[a]))[0]; // the horizontal axis with the most travel
  const range = Math.max(...rel[axis]);
  return { axis: 'xyz'[axis], range, dur, speed: (range * 2) / dur };
}

// ---- the report ----
if (process.argv[1] && process.argv[1].endsWith('measure-train.mjs')) {
  const dir = new URL('../../src/assets/3d/', import.meta.url);
  const [trainF, driverF, stationF] = process.argv.length > 2
    ? process.argv.slice(2)
    : ['train.glb.json', 'train-driver.glb.json', 'train-station.glb.json'].map((f) => fileURLToPath(new URL(f, dir)));
  const m = loadModel(trainF);
  const backrestXs = (n) => m.vertexXs(n);
  const one = (re) => { const l = m.byName(re); if (!l.length) throw new Error(`no node ${re}`); return l[0]; };
  const find = (re, root) => m.descendants(root).find((n) => re.test(n.name));
  const loco = one(/^Locomotive$/);
  const vehicles = [loco, one(/^Wagon_01$/), one(/^Wagon_02$/)];
  const x0 = m.pos(find(/^Roue_1_Droite$/, loco))[0]; // front axle of the locomotive: the origin of s
  const s = (x) => x - x0; // the train rolls toward -X, so s grows toward the rear
  const wheel = find(/^Roue_1_Droite$/, loco);
  const rubber = m.descendants(wheel).filter((n) => /Caoutchouc/.test(n.name)).map(m.meshBox).find((b) => b);
  const radius = (rubber[1][1] - rubber[0][1]) / 2;
  const trainBox = m.bounds(one(/^Petit_Train_du_Musee$/));
  const trainLength = trainBox[1][0] - trainBox[0][0];
  console.log(`// Measured by scripts/3d/measure-train.mjs on ${trainF}`);
  console.log(`// whole train: x ${r2(trainBox[0][0])}..${r2(trainBox[1][0])} (${r2(trainLength)} m), z ${r2(trainBox[0][2])}..${r2(trainBox[1][2])}, height ${r2(trainBox[1][1])}`);
  const nose = trainBox[0][0] - x0, tail = trainBox[1][0] - x0; // the body's ends in s (the nose is in front of the front axle: s < 0)
  console.log(`RAME = { nose: ${r2(nose)}, rear: ${r2(tail)} }`);
  console.log(`WHEEL_RADIUS = ${r2(radius)}`);
  console.log(`LOCO_AXLE_X = ${r2(x0)}  // model x of the front axle (s = 0), the locomotive's node being at the origin`);
  const lw = [find(/^Roue_1_Droite$/, loco), find(/^Roue_2_Droite$/, loco)].map((n) => m.pos(n)[0]);
  console.log(`WHEELBASE_LOCO = ${r2(lw[1] - lw[0])}`);
  // The quay side: on the map (x east, y south = the 3D z) the station's building is on the left of the rame
  // running along +x local (-y local). Turned to run that way (rotation.y = pi about the vertical: the model rolls
  // toward -X), the model's +Z side goes to -y: Droite (z > 0) faces the building. (Exiting_Car moves the driver
  // toward his left, seated facing -X: toward +Z too.)
  const QUAY = 'Droite';
  console.log(`QUAY_SIDE = '${QUAY}'`);
  const vehs = vehicles.map((v) => {
    const wheelsAt = [1, 2].map((k) => s(m.pos(find(new RegExp(`^Roue_${k}_Droite`), v))[0]));
    const front = s(m.pos(find(/^Attelage_Avant/, v))[0]);
    const rear = s(m.pos(find(/^Attelage_Arriere/, v))[0]);
    const board = find(new RegExp(v === loco ? `^Embarquement_Cabine_${QUAY}` : `^Embarquement_${QUAY}`), v);
    const bb = m.meshBox(find(/Bois des banquettes/, v));
    const seats = [];
    if (v !== loco) {
      // rows of benches across the wagon, facing forward (-X), each with its backrest behind it (Bois des dossiers:
      // one cluster of x per row) and one place on each side of the middle gap; the hips SEAT_BACK in front of it
      const xs = backrestXs(find(/Bois des dossiers/, v)).sort((a, b) => a - b);
      const rows = [];
      for (const x of xs) if (!rows.length || x - rows[rows.length - 1].max > 0.3) rows.push({ min: x, max: x }); else rows[rows.length - 1].max = x;
      for (const r of rows) for (const z of [-BENCH_Z, BENCH_Z]) seats.push({ x: s(r.min - SEAT_BACK), y: bb[1][1], z });
    }
    return { name: v.name, front, rear, axleFront: wheelsAt[0], axleRear: wheelsAt[1], board: { x: s(m.pos(board)[0]), z: m.pos(board)[2] }, seats, bench: bb };
  });
  for (const v of vehs) {
    console.log(`{ name: '${v.name}', front: ${r2(v.front)}, rear: ${r2(v.rear)}, axleFront: ${r2(v.axleFront)}, axleRear: ${r2(v.axleRear)},`);
    console.log(`  board: { x: ${r2(v.board.x)}, z: ${r2(v.board.z)} }, seats: ${v.seats.length}  // bench x ${r2(s(v.bench[0][0]))}..${r2(s(v.bench[1][0]))}, z ${r2(v.bench[0][2])}..${r2(v.bench[1][2])}, top ${r2(v.bench[1][1])}`);
    console.log('  ' + v.seats.map((q) => `{ x: ${r2(q.x)}, y: ${r2(q.y)}, z: ${r2(q.z)} }`).join(', '));
  }
  const cab = vehs[0].bench;
  const door = m.pos(find(new RegExp(`^Embarquement_Cabine_${QUAY}`), loco));
  console.log(`cab seat (loco frame, model x/z): x ${r2((cab[0][0] + cab[1][0]) / 2)}, y ${r2(cab[1][1])}, z ${r2((cab[0][2] + cab[1][2]) / 2)}; door: x ${r2(door[0])}, z ${r2(door[2])}`);

  const clips = clipDurations(driverF);
  console.log('driver clips (s):', Object.entries(clips).map(([k, v]) => `${k} ${r2(v)}`).join(', '));
  const w = walkSpeed(driverF);
  console.log(w ? `walk: foot travel ${r2(w.range)} m along ${w.axis} per step, cycle ${r2(w.dur)} s -> walkSpeed ${r2(w.speed)} m/s` : 'walk: feet not found, use 1.4 m/s');

  const st = loadModel(stationF);
  const all = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const n of st.nodes) { const b = st.meshBox(n); if (b) for (let k = 0; k < 3; k++) { all[0][k] = Math.min(all[0][k], b[0][k]); all[1][k] = Math.max(all[1][k], b[1][k]); } }
  const dx = all[1][0] - all[0][0], dz = all[1][2] - all[0][2];
  const W = Math.ceil(dx / T), D = Math.ceil(dz / T);
  const scale = Math.floor(Math.min((W * T) / dx, (D * T) / dz) * 100) / 100;
  const w2 = Math.ceil((dx * scale) / T), d2 = Math.ceil((dz * scale) / T);
  console.log(`station: ${r2(dx)} x ${r2(dz)} m, height ${r2(all[1][1])}; at scale 1: ${W} x ${D} tiles; scale ${scale} -> ${w2} x ${d2} tiles`);
  console.log(`STATION = { w: ${w2}, d: ${d2 + 1}, scale: ${scale}, stopS: ${r2(w2 * T - (w2 * T - trainLength) / 2 + nose)}, buildingD: ${d2} }  // d = buildingD + 1 (the quay-track row); quay ${w2 * T} m, rame ${r2(trainLength)} m centred`);
}
