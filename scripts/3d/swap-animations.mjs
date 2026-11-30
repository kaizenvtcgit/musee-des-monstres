// Puts the animations of a model just re-animated (in Blender: a .glb) into the compressed copy the game loads
// (src/assets/3d/<name>.glb.json, see glb-to-json.mjs), keeping that copy's light mesh and texture. The skeletons
// must be the same (bones matched by name); the copy's old animations are all replaced.
// Usage: node scripts/3d/swap-animations.mjs src/assets/3d/kraken.glb.json models/kraken.glb
import { readFileSync, writeFileSync } from 'node:fs';

const [target, source] = process.argv.slice(2);
if (!target || !source) throw new Error('usage: swap-animations.mjs <target.glb.json> <source.glb>');

// a .glb: its JSON and its binary chunk
function parse(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a .glb');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen;
  const bin = binStart < buf.length ? buf.subarray(binStart + 8, binStart + 8 + buf.readUInt32LE(binStart)) : Buffer.alloc(0);
  return { json, bin };
}

function pack(json, bin) {
  const pad = (b, fill) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4), fill)]) : b);
  const j = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const b = pad(bin, 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + j.length + 8 + b.length, 8);
  const chunk = (len, type) => { const c = Buffer.alloc(8); c.writeUInt32LE(len, 0); c.writeUInt32LE(type, 4); return c; };
  return Buffer.concat([header, chunk(j.length, 0x4e4f534a), j, chunk(b.length, 0x004e4942), b]);
}

const t = parse(Buffer.from(JSON.parse(readFileSync(target, 'utf8')).glb, 'base64'));
const s = parse(readFileSync(source));

// the bones by name
const nodeOf = new Map(t.json.nodes.map((n, i) => [n.name, i]));
const tj = t.json.skins?.[0]?.joints.map((i) => t.json.nodes[i].name).join();
const sj = s.json.skins?.[0]?.joints.map((i) => s.json.nodes[i].name).join();
if (tj !== sj) throw new Error('the two skeletons differ');

// the old animations go (their data stays in the buffer: unused, a few KB)
t.json.animations = [];
let bin = t.bin;
const copied = new Map(); // source accessor -> target accessor
const copyAccessor = (i) => {
  if (copied.has(i)) return copied.get(i);
  const a = s.json.accessors[i];
  const v = s.json.bufferViews[a.bufferView];
  const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type] * { 5126: 4, 5123: 2, 5122: 2, 5121: 1, 5120: 1 }[a.componentType];
  const stride = v.byteStride || size;
  const start = (v.byteOffset || 0) + (a.byteOffset || 0);
  const data = Buffer.alloc(a.count * size);
  for (let k = 0; k < a.count; k++) s.bin.copy(data, k * size, start + k * stride, start + k * stride + size);
  const offset = Math.ceil(bin.length / 4) * 4;
  bin = Buffer.concat([bin, Buffer.alloc(offset - bin.length), data]);
  t.json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length });
  const { bufferView, byteOffset, ...rest } = a;
  t.json.accessors.push({ ...rest, bufferView: t.json.bufferViews.length - 1 });
  copied.set(i, t.json.accessors.length - 1);
  return copied.get(i);
};
for (const anim of s.json.animations ?? []) {
  const samplers = anim.samplers.map((sm) => ({ ...sm, input: copyAccessor(sm.input), output: copyAccessor(sm.output) }));
  const channels = anim.channels.flatMap((c) => {
    const node = nodeOf.get(s.json.nodes[c.target.node].name);
    return node === undefined ? [] : [{ sampler: c.sampler, target: { node, path: c.target.path } }];
  });
  t.json.animations.push({ name: anim.name, samplers, channels });
}
t.json.buffers[0].byteLength = bin.length;
const out = pack(t.json, bin);
writeFileSync(target, JSON.stringify({ glb: out.toString('base64') }));
console.log(`${target}: ${t.json.animations.map((a) => a.name).join(', ')} (${(out.length / 1024).toFixed(0)} KB)`);
