// Measures the Veillée des légendes (src/assets/3d/veillee.glb.json, from models/veillee/) and its storyteller
// (src/assets/3d/veillee-conteuse.glb.json), and prints the values of src/config/veillee.js: the clearing's footprint
// and its named empties (seats, row accesses, the path, the storyteller's place, the spectre's three points, the
// lanterns' lights), in the model's own metres (x east, z toward the benches, y up), and the storyteller's clips.
// Uses readGltf (measure-train.mjs).
// Usage: node scripts/3d/measure-veillee.mjs [veillee.glb.json] [conteuse.glb.json]
import { fileURLToPath } from 'node:url';
import { loadModel, clipDurations, r2 } from './measure-train.mjs';

const dir = new URL('../../src/assets/3d/', import.meta.url);
const [clearingF, tellerF] = process.argv.length > 2
  ? process.argv.slice(2)
  : ['veillee.glb.json', 'veillee-conteuse.glb.json'].map((f) => fileURLToPath(new URL(f, dir)));

const m = loadModel(clearingF);
const one = (name) => {
  const n = m.nodes.find((x) => x.name === name);
  if (!n) throw new Error(`no node ${name}`);
  return n;
};
const p = (name) => { const [x, y, z] = m.pos(one(name)); return `{ x: ${r2(x)}, y: ${r2(y)}, z: ${r2(z)} }`; };
const all = (re) => m.nodes.filter((n) => re.test(n.name)).sort((a, b) => a.name.localeCompare(b.name));
const box = m.bounds(one('Veillee_des_Legendes'));
console.log(`// Measured by scripts/3d/measure-veillee.mjs on ${clearingF}`);
console.log(`footprint: x ${r2(box[0][0])}..${r2(box[1][0])}, z ${r2(box[0][2])}..${r2(box[1][2])}, y ${r2(box[0][1])}..${r2(box[1][1])}`);
for (const name of ['Entree_Sortie', 'Position_Conteuse', 'Acces_Conteuse', 'Spectre_Apparition', 'Spectre_Point_Culminant', 'Spectre_Disparition']) {
  console.log(`${name}: ${p(name)}`);
}
console.log(`NAV_WAY = [${all(/^Nav_Allee_\d+$/).map((n) => p(n.name)).join(', ')}]`);
console.log(`ROW_ACCESS = [${all(/^Acces_Rangee_\d+$/).map((n) => p(n.name)).join(', ')}]`);
console.log(`SEATS (${all(/^Assise_\d+_\d+$/).length}) = [\n${all(/^Assise_\d+_\d+$/).map((n) => `  ${p(n.name)}, // ${n.name}`).join('\n')}\n]`);
console.log(`LIGHTS = [${all(/^Point_Lumiere_\d+$/).map((n) => p(n.name)).join(', ')}]`);
console.log('storyteller clips (s):', Object.entries(clipDurations(tellerF)).map(([k, v]) => `${k} ${r2(v)}`).join(', '));
