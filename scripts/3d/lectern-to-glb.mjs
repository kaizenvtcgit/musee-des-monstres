// Converts the information lectern, models/lectern/lod0.glb (CC0, tevy.dev: its geometry compressed with meshopt,
// its textures in KTX2), into a plain .glb the game reads without a WebAssembly decoder: geometry decoded,
// textures as PNG. The lectern stands on y = 0, 0.6 m wide, 1.25 m tall, its sloping top facing +Z.
// Needs, in a scratch folder: npm i @gltf-transform/core@4 @gltf-transform/extensions@4 meshoptimizer
// Usage (from that folder): node <repo>/scripts/3d/lectern-to-glb.mjs <repo>/models/lectern/lod0.glb /tmp/lectern.glb <repo>/node_modules/three
// Then: npx @gltf-transform/cli optimize /tmp/lectern.glb src/assets/3d/lectern.glb --texture-compress webp \
//   --texture-size 512 --compress quantize --simplify false && node scripts/3d/glb-to-json.mjs src/assets/3d/lectern.glb
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
const [, , src, out, three] = process.argv;
// the libraries, from the folder where it is run
const req = createRequire(join(process.cwd(), 'index.js'));
const load = (n) => import(pathToFileURL(req.resolve(n)).href);
const { NodeIO } = await load('@gltf-transform/core');
const { ALL_EXTENSIONS } = await load('@gltf-transform/extensions');
const { MeshoptDecoder } = await load('meshoptimizer');
const code = readFileSync(`${three}/examples/jsm/libs/basis/basis_transcoder.js`, 'utf8');
const BASIS = new Function("require", "__dirname", `${code}; return BASIS;`)(req, process.cwd());
const basis = await BASIS({ wasmBinary: readFileSync(`${three}/examples/jsm/libs/basis/basis_transcoder.wasm`) });
basis.initializeBasis();
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) { const t = Buffer.from(type); const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([l, t, data, c]); }
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src);
for (const tex of doc.getRoot().listTextures()) {
  if (tex.getMimeType() !== 'image/ktx2') continue;
  const f = new basis.KTX2File(new Uint8Array(tex.getImage()));
  if (!f.isValid() || !f.startTranscoding()) throw new Error('ktx2 ' + tex.getName());
  const w = f.getWidth(), h = f.getHeight();
  const dst = new Uint8Array(f.getImageTranscodedSizeInBytes(0, 0, 0, 13));
  if (!f.transcodeImage(dst, 0, 0, 0, 13, 0, -1, -1)) throw new Error('transcode');
  f.close(); f.delete();
  console.log(tex.getName(), w, h);
  tex.setImage(png(w, h, dst)).setMimeType('image/png');
}
for (const e of doc.getRoot().listExtensionsUsed()) if (['EXT_meshopt_compression', 'KHR_texture_basisu'].includes(e.extensionName)) e.dispose();
await io.write(out, doc);
console.log('ok', out);
