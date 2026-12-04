// The mini-golf ball (models/minigolf/golf-ball-v1-lod0.glb) as a plain .glb the game can read: the file packs its
// mesh with meshopt and its textures as KTX2 (Basis), which the game has no decoder for (src/render3d/visit.js).
// Its mesh unpacked (three.js's own meshopt decoder, in JS), its quantized positions and normals turned back into
// metres and floats, at its true size (4.3 cm across); its textures left out (their dimples are too small to be seen
// from the park's camera): a white, glossy ball.
// Usage: node scripts/3d/golfball-to-glb.mjs, then node scripts/3d/glb-to-json.mjs src/assets/3d/golf-ball.glb
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const SRC = 'models/minigolf/golf-ball-v1-lod0.glb';
const OUT = 'src/assets/3d/golf-ball.glb';

const glb = readFileSync(SRC);
const jlen = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + jlen));
const bin = glb.subarray(20 + jlen + 8);
await MeshoptDecoder.ready;

// a buffer view, unpacked
function view(i) {
  const v = gltf.bufferViews[i];
  const m = v.extensions?.EXT_meshopt_compression;
  if (!m) return new Uint8Array(bin.buffer, bin.byteOffset + (v.byteOffset ?? 0), v.byteLength);
  const out = new Uint8Array(m.count * m.byteStride);
  const src = new Uint8Array(bin.buffer, bin.byteOffset + (m.byteOffset ?? 0), m.byteLength);
  MeshoptDecoder.decodeGltfBuffer(out, m.count, m.byteStride, src, m.mode, m.filter ?? 'NONE');
  return out;
}
// an accessor's values as floats (normalized integers brought back to -1..1), `n` per item
function floats(i, n) {
  const a = gltf.accessors[i];
  const v = gltf.bufferViews[a.bufferView];
  const bytes = view(a.bufferView);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const stride = v.byteStride ?? v.extensions?.EXT_meshopt_compression?.byteStride;
  const size = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5126: 4 }[a.componentType];
  const read = {
    5120: (o) => Math.max(dv.getInt8(o) / 127, -1), 5122: (o) => Math.max(dv.getInt16(o, true) / 32767, -1),
    5121: (o) => dv.getUint8(o) / 255, 5123: (o) => dv.getUint16(o, true) / 65535, 5126: (o) => dv.getFloat32(o, true),
  }[a.componentType];
  const out = new Float32Array(a.count * n);
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = read((a.byteOffset ?? 0) + k * stride + c * size);
  return out;
}

const prim = gltf.meshes[0].primitives[0];
const scale = gltf.nodes.find((n) => n.mesh === 0)?.scale ?? [1, 1, 1];
const pos = floats(prim.attributes.POSITION, 3);
for (let k = 0; k < pos.length; k++) pos[k] *= scale[k % 3];
const nor = floats(prim.attributes.NORMAL, 3);
for (let k = 0; k < nor.length; k += 3) {
  const l = Math.hypot(nor[k], nor[k + 1], nor[k + 2]) || 1;
  nor[k] /= l; nor[k + 1] /= l; nor[k + 2] /= l;
}
const ia = gltf.accessors[prim.indices];
const ib = view(ia.bufferView);
const idx = new Uint16Array(ib.buffer.slice(ib.byteOffset, ib.byteOffset + ia.count * 2));

const min = [0, 1, 2].map((c) => Math.min(...pos.filter((_, k) => k % 3 === c)));
const max = [0, 1, 2].map((c) => Math.max(...pos.filter((_, k) => k % 3 === c)));
const parts = [Buffer.from(idx.buffer), Buffer.from(pos.buffer), Buffer.from(nor.buffer)];
const offs = [];
let at = 0;
for (const p of parts) { offs.push(at); at += Math.ceil(p.length / 4) * 4; }
const body = Buffer.alloc(at);
parts.forEach((p, i) => p.copy(body, offs[i]));
const out = {
  asset: { version: '2.0', generator: 'scripts/3d/golfball-to-glb.mjs' },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'GolfBall', mesh: 0 }],
  meshes: [{ name: 'golf-ball', primitives: [{ attributes: { POSITION: 1, NORMAL: 2 }, indices: 0, material: 0 }] }],
  materials: [{ name: 'golf_ball', pbrMetallicRoughness: { baseColorFactor: [0.95, 0.95, 0.93, 1], metallicFactor: 0, roughnessFactor: 0.35 } }],
  buffers: [{ byteLength: body.length }],
  bufferViews: parts.map((p, i) => ({ buffer: 0, byteOffset: offs[i], byteLength: p.length, target: i ? 34962 : 34963 })),
  accessors: [
    { bufferView: 0, componentType: 5123, count: idx.length, type: 'SCALAR' },
    { bufferView: 1, componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max },
    { bufferView: 2, componentType: 5126, count: nor.length / 3, type: 'VEC3' },
  ],
};
let js = Buffer.from(JSON.stringify(out));
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const head = Buffer.alloc(20);
head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + body.length, 8);
head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
const bh = Buffer.alloc(8);
bh.writeUInt32LE(body.length, 0); bh.writeUInt32LE(0x004e4942, 4);
writeFileSync(OUT, Buffer.concat([head, js, bh, body]));
console.log(`${OUT}: ${pos.length / 3} points, ${idx.length / 3} triangles, ${(max[0] - min[0]) * 100} cm across`);
