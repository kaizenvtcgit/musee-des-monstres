// Gathers the seven models of the kraken feeding platform (models/feeding/*.glb, made by the user) into one .glb:
// the seven scenes go under seven root nodes (Decor, Bati, Treuil, Chaine, Panier, Poissons, Portillon) and the original nodes keep
// their names below them (Tambour, Manivelle_Gauche, Sortie_Chaine, Poisson_01...). No transform is applied: the game
// assembles and animates the parts by node name. Materials with the same name are merged. No texture in these models.
// Needs, in a scratch folder: npm i @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 @gltf-transform/cli@4
// Usage (from that folder): node <repo>/scripts/3d/feeding-to-glb.mjs <repo>/models/feeding /tmp/feeding-all.glb
// Then: npx @gltf-transform/cli optimize /tmp/feeding-all.glb <repo>/src/assets/3d/feeding.glb --compress quantize \
//   --simplify false --join false --flatten false --instance false --palette false --prune false \
//   && node scripts/3d/glb-to-json.mjs src/assets/3d/feeding.glb
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [, , dir, out] = process.argv;
// the libraries, from the folder where it is run
const req = createRequire(join(process.cwd(), 'index.js'));
const load = (n) => import(pathToFileURL(req.resolve(n)).href);
const { NodeIO, Document } = await load('@gltf-transform/core');
const { ALL_EXTENSIONS } = await load('@gltf-transform/extensions');
const { mergeDocuments } = await load('@gltf-transform/functions');
const PARTS = [
  ['Decor', 'kraken_decor_fixe'], ['Bati', 'kraken_bati_treuil'], ['Treuil', 'kraken_manivelles_tambour'],
  ['Chaine', 'kraken_chaine_metal'], ['Panier', 'kraken_panier_metal'], ['Poissons', 'kraken_poissons'],
  ['Portillon', 'kraken_portillon'], // the staff gate over the service stairs (its leaf: Battant, the pivot)
];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene('Feeding');
const materials = new Map();
for (const [root, file] of PARTS) {
  const src = await io.read(`${dir}/${file}.glb`);
  const map = mergeDocuments(doc, src); // copies everything of src into doc, returns the source -> copy map
  const node = doc.createNode(root);
  scene.addChild(node);
  const srcScene = src.getRoot().listScenes()[0];
  for (const child of srcScene.listChildren()) node.addChild(map.get(child));
}
for (const s of doc.getRoot().listScenes()) if (s !== scene) s.dispose();
// a single buffer (a .glb has only one), and one material per name
for (const acc of doc.getRoot().listAccessors()) acc.setBuffer(buffer);
for (const b of doc.getRoot().listBuffers()) if (b !== buffer) b.dispose();
for (const mat of doc.getRoot().listMaterials()) {
  const first = materials.get(mat.getName());
  if (!first) { materials.set(mat.getName(), mat); continue; }
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) if (prim.getMaterial() === mat) prim.setMaterial(first);
  mat.dispose();
}
doc.getRoot().setDefaultScene(scene);
await io.write(out, doc);
console.log(`${out}: ${doc.getRoot().listNodes().length} nodes, ${doc.getRoot().listMaterials().length} materials`);
