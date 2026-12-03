// Measures the park's services (src/assets/3d/toilettes, borne-eau, refuge, plan-parc, poste-secours and banquet .glb.json, from
// models/services/) and prints the values of src/config/services.js: each model's footprint and its named empties
// (where the visitors wait, stand, sit, drink, read), in the model's own metres (x east, z toward its front, where
// the path is, y up), and its clips. Uses readGltf (measure-train.mjs).
// Usage: node scripts/3d/measure-services.mjs [dir with the four .glb.json]
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { loadModel, clipDurations, r2 } from './measure-train.mjs';

const dir = process.argv[2] ?? fileURLToPath(new URL('../../src/assets/3d/', import.meta.url));
const MODELS = { toilettes: 'Toilettes_du_Parc', 'borne-eau': 'Borne_Eau_Potable_Kelpie', refuge: 'Refuge_de_la_Gargouille', 'plan-parc': 'Plan_Entree_Parc',
  'poste-secours': 'Poste_Premiers_Secours_Licorne', banquet: 'Le Banquet des Chapardeurs' };

for (const [file, root] of Object.entries(MODELS)) {
  const f = join(dir, `${file}.glb.json`);
  const m = loadModel(f);
  const one = (name) => {
    const n = m.nodes.find((x) => x.name === name);
    if (!n) throw new Error(`${file}: no node ${name}`);
    return n;
  };
  const box = m.bounds(one(root));
  console.log(`== ${file} (${f})`);
  console.log(`footprint: x ${r2(box[0][0])}..${r2(box[1][0])}, z ${r2(box[0][2])}..${r2(box[1][2])}, y ${r2(box[0][1])}..${r2(box[1][1])}`);
  // every empty (no mesh, no child with a mesh of its own name): the markers
  for (const n of m.nodes) {
    if (n.n.mesh !== undefined || n.children.length) continue;
    const [x, y, z] = m.pos(n);
    console.log(`  ${n.name}: { x: ${r2(x)}, y: ${r2(y)}, z: ${r2(z)} }`);
  }
  console.log('  materials:', m.json.materials.map((x) => x.name).join(', '));
  const clips = clipDurations(f);
  if (Object.keys(clips).length) console.log('  clips (s):', Object.entries(clips).map(([k, v]) => `${k} ${r2(v)}`).join(', '));
}
