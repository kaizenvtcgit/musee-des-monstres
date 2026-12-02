// Measures the mini-golf of the monsters (src/assets/3d/minigolf.glb.json, from models/minigolf/) and prints the
// values of src/config/minigolf.js: its footprint, and its named empties (the visitors' way, the cashier's places),
// in the model's own metres (x east, z south toward the chalet's front, y up). Uses readGltf (measure-train.mjs).
// Usage: node scripts/3d/measure-minigolf.mjs [minigolf.glb.json] [cashier.glb.json]
import { fileURLToPath } from 'node:url';
import { loadModel, clipDurations, r2 } from './measure-train.mjs';

const dir = new URL('../../src/assets/3d/', import.meta.url);
const [golfF, cashierF] = process.argv.length > 2
  ? process.argv.slice(2)
  : ['minigolf.glb.json', 'minigolf-cashier.glb.json'].map((f) => fileURLToPath(new URL(f, dir)));

const m = loadModel(golfF);
const one = (name) => {
  const n = m.nodes.find((x) => x.name === name);
  if (!n) throw new Error(`no node ${name}`);
  return n;
};
const p = (name) => { const [x, y, z] = m.pos(one(name)); return `{ x: ${r2(x)}, y: ${r2(y)}, z: ${r2(z)} }`; };
const box = m.bounds(one('Mini_Golf_Des_Monstres'));
console.log(`// Measured by scripts/3d/measure-minigolf.mjs on ${golfF}`);
console.log(`footprint: x ${r2(box[0][0])}..${r2(box[1][0])}, z ${r2(box[0][2])}..${r2(box[1][2])}, y ${r2(box[0][1])}..${r2(box[1][1])}`);
console.log(`GOLF_CENTRE = { x: ${r2((box[0][0] + box[1][0]) / 2)}, z: ${r2((box[0][2] + box[1][2]) / 2)} }`);
for (const name of ['Entree_Accueil', 'Sortie_Accueil', 'Visiteur_Guichet', 'Employe_Attente', 'Employe_Caisse', 'Employe_Remise_Materiel', 'Employe_Entree', 'Cible_Caisse', 'Cible_Nettoyage_Comptoir']) {
  console.log(`${name}: ${p(name)}`);
}
const holes = [];
for (let i = 1; i <= 12; i++) {
  const k = String(i).padStart(2, '0');
  holes.push(`  { tee: ${p(`Depart_${k}`)}, cup: ${p(`Coupe_${k}`)} },`);
}
console.log(`HOLES = [\n${holes.join('\n')}\n]`);
const nav = m.nodes.filter((n) => /^Navigation_Visiteur_Trou_12_\d+$/.test(n.name)).sort((a, b) => a.name.localeCompare(b.name));
console.log(`HOLE_12_WAY = [${nav.map((n) => p(n.name)).join(', ')}]`);
console.log('cashier clips (s):', Object.entries(clipDurations(cashierF)).map(([k, v]) => `${k} ${r2(v)}`).join(', '));
