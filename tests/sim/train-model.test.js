import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { STATION, RAME, VEHICLES, SEATS_TOTAL, DRIVER, WHEEL_RADIUS, QUAY_SIDE } from '../../src/sim/train-model.js';

// the glTF JSON of a .glb.json (base64 of the .glb inside)
function gltf(name) {
  const buf = Buffer.from(JSON.parse(readFileSync(new URL(`../../src/assets/3d/${name}.glb.json`, import.meta.url), 'utf8')).glb, 'base64');
  expect(buf.toString('latin1', 0, 4)).toBe('glTF');
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + len));
}
const names = (g) => g.nodes.map((n) => n.name || '');
const has = (list, prefix) => list.some((n) => n === prefix || n.startsWith(`${prefix}.`) || n.startsWith(`${prefix} `));

describe('train model measures', () => {
  it('three vehicles, front to rear', () => {
    expect(VEHICLES.length).toBe(3);
    for (const v of VEHICLES) {
      expect(v.rear).toBeGreaterThan(v.front);
      expect(v.axleRear).toBeGreaterThan(v.axleFront);
      expect(v.doors.quay).toContain(QUAY_SIDE);
    }
    for (let i = 1; i < 3; i++) expect(VEHICLES[i].front).toBeGreaterThanOrEqual(VEHICLES[i - 1].rear - 0.05);
  });
  it('seats, station and driver', () => {
    expect(SEATS_TOTAL).toBeGreaterThanOrEqual(4);
    expect(STATION.w * 2.5).toBeGreaterThanOrEqual(VEHICLES[2].rear + 0.5);
    // the body along the curve, behind the front axle: [stopS - rear, stopS - nose], about on the quay
    const tail = STATION.stopS - RAME.rear, nose = STATION.stopS - RAME.nose;
    expect(tail).toBeGreaterThanOrEqual(-0.5);
    expect(nose).toBeLessThanOrEqual(STATION.w * 2.5);
    // the wagons' doors in front of the station's openings (Embarquement2, Debarquement): metres from the middle of
    // the quay toward its entry end
    const door = (i) => STATION.w * 2.5 / 2 - (STATION.stopS - VEHICLES[i].board.x);
    expect(door(1)).toBeCloseTo(0.7, 1);
    expect(door(2)).toBeCloseTo(3.61, 1);
    expect(STATION.d).toBe(STATION.buildingD + 1);
    expect(DRIVER.enterSec).toBeGreaterThan(0);
    expect(DRIVER.walkSpeed).toBeGreaterThan(0);
    expect(WHEEL_RADIUS).toBeGreaterThan(0);
  });
});

describe('train models', () => {
  it('the train keeps its named nodes and its six door clips', () => {
    const g = gltf('train');
    const n = names(g);
    for (const p of ['Petit_Train_du_Musee', 'Locomotive', 'Wagon_01', 'Wagon_02', 'Roue_1_Droite', 'Roue_2_Gauche', 'Direction_Droite',
      'Direction_Gauche', 'Attelage_Avant', 'Attelage_Arriere', 'Embarquement_Cabine_Droite', 'Embarquement_Cabine_Gauche',
      'Embarquement_Droite', 'Embarquement_Gauche']) expect(has(n, p), p).toBe(true);
    const clips = g.animations.map((a) => a.name);
    for (const v of VEHICLES) for (const side of ['Droite', 'Gauche']) expect(clips).toContain(`Ouvrir_${v.name}_Porte_${side}`);
    expect(clips.length).toBe(6);
  });
  it('the driver keeps his clips and bones', () => {
    const g = gltf('train-driver');
    expect(g.animations.map((a) => a.name).sort()).toEqual(['Driving', 'Entering_Car', 'Exiting_Car', 'Honking_Horn', 'Walk']);
    expect(names(g).some((x) => x.startsWith('mixamorig'))).toBe(true);
  });
  it('the station decodes', () => {
    expect(gltf('train-station').meshes.length).toBeGreaterThan(0);
  });
});
