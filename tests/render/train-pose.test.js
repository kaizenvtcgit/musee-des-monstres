import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { DRIVER, LOCO_AXLE_X, VEHICLES, SEATS_TOTAL, STATION } from '../../src/sim/train-model.js';
import { vehiclePoint, cabDoor, consistPose } from '../../src/sim/train-run.js';
import { createTrain } from '../../src/sim/train.js';
import {
  steerAngles, driverTransform, seatedPose, seatTurn, seatPlace, quayWalk, modelYaw, quayCurve, DEFAULT_RIG,
  progressFromSamples, trackLine, WHEEL_NODE,
} from '../../src/render3d/train3d.js';

const T = 2.5;
const near = (a, b, tol) => Math.hypot(a.x - b.x, a.y - b.y) * T < tol; // tiles -> metres

// a locomotive at (10, 12) heading +x (the station at rot 0: the building at -y)
const LOCO = { name: 'Locomotive', x: 10, y: 12, dir: 0, wheelTurn: 0, steer: 0 };
const doorAt = (p) => vehiclePoint(p, DRIVER.door.x - LOCO_AXLE_X, DRIVER.door.z);
const seatAt = (p) => vehiclePoint(p, DRIVER.seat.x - LOCO_AXLE_X, DRIVER.seat.z);

describe('vehiclePoint and the model frame', () => {
  it('model +X goes back along the heading, model +Z (the quay side) toward the building (-y at rot 0)', () => {
    const back = vehiclePoint(LOCO, 2.5, 0);
    expect(back.x).toBeCloseTo(9);
    expect(back.y).toBeCloseTo(12);
    const side = vehiclePoint(LOCO, 0, 2.5);
    expect(side.x).toBeCloseTo(10);
    expect(side.y).toBeCloseTo(11);
  });

  it('matches the 3D pivot: position on the axle, rotation.y = modelYaw(dir)', () => {
    for (const dir of [0, 0.7, Math.PI / 2, -2.2]) {
      const p = { x: 3, y: 4, dir };
      const pivot = new THREE.Object3D();
      pivot.position.set(p.x * T, 0, p.y * T);
      pivot.rotation.y = modelYaw(dir);
      pivot.updateMatrixWorld(true);
      const w = pivot.localToWorld(new THREE.Vector3(1.3, 0, -0.8));
      const q = vehiclePoint(p, 1.3, -0.8);
      expect(w.x / T).toBeCloseTo(q.x);
      expect(w.z / T).toBeCloseTo(q.y);
      // and the model's -X (its front) points along the heading
      const f = pivot.localToWorld(new THREE.Vector3(-1, 0, 0)).sub(pivot.position);
      expect(Math.atan2(f.z, f.x)).toBeCloseTo(Math.atan2(Math.sin(dir), Math.cos(dir)));
    }
  });

  it('the sim walks the driver to the cab door of the model, on the building side', () => {
    const train = createTrain('train1', { x0: 10, y0: 12, rot: 0 }, 0);
    const p = consistPose(quayCurve(train), STATION.stopS, 0)[0];
    const d = cabDoor(train);
    expect(near(d, doorAt(p), 0.01)).toBe(true);
    expect(d.y).toBeLessThan(12); // the building's side
  });
});

describe('seats', () => {
  it('every seat index has a place in a wagon, on its benches', () => {
    expect(SEATS_TOTAL).toBe(8);
    const seen = new Set();
    for (let k = 0; k < SEATS_TOTAL; k++) {
      const s = seatPlace(k);
      expect(s.vehicle).toBeGreaterThan(0);
      const v = VEHICLES[s.vehicle];
      expect(s.along + v.axleFront).toBeGreaterThan(v.front);
      expect(s.along + v.axleFront).toBeLessThan(v.rear);
      seen.add(`${s.vehicle}:${s.along}:${s.z}`);
    }
    expect(seen.size).toBe(SEATS_TOTAL);
    expect(seatPlace(0).vehicle).toBe(1);
    expect(seatPlace(SEATS_TOTAL - 1).vehicle).toBe(2);
  });
});

describe('steerAngles (Ackermann)', () => {
  it('turns the inner wheel more than the outer one, both the way of the turn', () => {
    const a = steerAngles(0.3, 1.82, 1.32);
    expect(a.inner).toBeGreaterThan(a.outer);
    expect(a.outer).toBeGreaterThan(0);
    const b = steerAngles(-0.3, 1.82, 1.32);
    expect(b.inner).toBeCloseTo(-a.inner);
    expect(b.outer).toBeCloseTo(-a.outer);
  });
  it('straight: both 0', () => {
    expect(steerAngles(0, 1.82, 1.32)).toEqual({ inner: 0, outer: 0 });
  });
});

describe('driverTransform', () => {
  const consist = [LOCO];
  const drv = (state, t, more = {}) => ({ state, t, x: 0, y: 0, horn: 0, ...more });

  it('entering at t = 0: his feet on the cab door, his body there too, facing the cab', () => {
    const r = driverTransform(drv('entering', 0), consist, 0);
    expect(near({ x: r.ox, y: r.oy }, doorAt(LOCO), 0.1)).toBe(true);
    expect(near(r, doorAt(LOCO), 0.1)).toBe(true);
    expect(r.h).toBeCloseTo(0);
    expect(r.clip).toBe('Entering_Car');
    expect(r.clipTime).toBe(0);
    // facing the train (toward +y from the building's side), give or take the clip's own turn
    expect(Math.abs(Math.sin(r.dir - Math.PI / 2))).toBeLessThan(0.2);
    expect(Math.cos(r.dir - Math.PI / 2)).toBeGreaterThan(0.9);
    expect(r.cabDoor).toBeGreaterThan(0);
  });

  it('entering at t = enterSec: on the seat', () => {
    const r = driverTransform(drv('entering', DRIVER.enterSec), consist, 0);
    expect(near(r, seatAt(LOCO), 0.01)).toBe(true);
    expect(r.clipTime).toBeCloseTo(DRIVER.enterSec);
  });

  it('the same with no root motion in the clips (the default the tests of the brief assume)', () => {
    const flat = { Entering_Car: { h0: { x: 0, y: 0.9, z: 0 }, h1: { x: 0, y: 0.6, z: 0 }, yaw0: 0, yaw1: 0 } };
    const a = driverTransform(drv('entering', 0), consist, 0, { rig: flat });
    expect(near(a, doorAt(LOCO), 0.1)).toBe(true);
    const b = driverTransform(drv('entering', DRIVER.enterSec), consist, 0, { rig: flat });
    expect(near(b, seatAt(LOCO), 0.01)).toBe(true);
    expect(near({ x: b.ox, y: b.oy }, seatAt(LOCO), 0.01)).toBe(true);
  });

  it('driving: on the seat facing forward, Driving or Honking_Horn', () => {
    const r = driverTransform(drv('driving', 7.2), consist, 0);
    expect(r.clip).toBe('Driving');
    expect(r.clipTime).toBeCloseTo(7.2 % DRIVER.drivingSec);
    expect(near(r, seatAt(LOCO), 0.01)).toBe(true);
    const h = driverTransform(drv('driving', 7.2, { horn: 1 }), consist, 0);
    expect(h.clip).toBe('Honking_Horn');
    expect(h.clipTime).toBeCloseTo(DRIVER.hornSec - 1);
    // the hips on the seat: the origin of the model lower than the seat by the clip's hip height
    const hips = DEFAULT_RIG.Driving.h0.y;
    expect(r.h + hips).toBeCloseTo(DRIVER.seat.y + 0.1);
  });

  it('exiting: from the seat to his feet on the cab door', () => {
    const a = driverTransform(drv('exiting', 0), consist, 0);
    expect(a.clip).toBe('Exiting_Car');
    expect(near(a, seatAt(LOCO), 0.01)).toBe(true);
    const b = driverTransform(drv('exiting', DRIVER.exitSec), consist, 0);
    expect(near({ x: b.ox, y: b.oy }, doorAt(LOCO), 0.01)).toBe(true);
    expect(b.h).toBeCloseTo(0);
  });

  it('the seated clips keep the same body facing from one to the next (no turn at the switch)', () => {
    const endEnter = driverTransform(drv('entering', DRIVER.enterSec), consist, 0);
    const driving = driverTransform(drv('driving', 0), consist, 0);
    const startExit = driverTransform(drv('exiting', 0), consist, 0);
    // body facing = object facing - the clip's hip yaw (grid angles turn the other way from three's yaw)
    const body = (r, yaw) => r.dir - yaw;
    const fwd = LOCO.dir;
    for (const [r, yaw] of [[endEnter, DEFAULT_RIG.Entering_Car.yaw1], [driving, DEFAULT_RIG.Driving.yaw0], [startExit, DEFAULT_RIG.Exiting_Car.yaw0]]) {
      expect(Math.cos(body(r, yaw) - fwd)).toBeCloseTo(1, 5);
    }
  });

  it('walkingOut: Walk, at his own position, facing the cab door', () => {
    const d = { x: 11, y: 9 };
    const r = driverTransform(drv('walkingOut', 0.3, d), consist, 0);
    expect(r.clip).toBe('Walk');
    expect(r.x).toBe(11);
    expect(r.y).toBe(9);
    expect(r.ox).toBe(11);
    expect(r.h).toBe(0);
    const to = doorAt(LOCO);
    expect(r.dir).toBeCloseTo(Math.atan2(to.y - 9, to.x - 11));
    expect(r.visible).toBe(true);
  });

  it('walkingIn: Walk toward home; home: not drawn', () => {
    const r = driverTransform(drv('walkingIn', 0.3, { x: 11, y: 11 }), consist, 0, { home: { x: 11, y: 9 } });
    expect(r.clip).toBe('Walk');
    expect(r.dir).toBeCloseTo(-Math.PI / 2);
    expect(driverTransform(drv('home', 0), consist, 0).visible).toBe(false);
  });

  it('the cab door opens for him, and with the quay doors', () => {
    expect(driverTransform(drv('driving', 1), consist, 0).cabDoor).toBe(0);
    expect(driverTransform(drv('driving', 1), consist, 0.6).cabDoor).toBeCloseTo(0.6);
    expect(driverTransform(drv('entering', 1.5), consist, 0).cabDoor).toBe(1);
    expect(driverTransform(drv('entering', DRIVER.enterSec), consist, 0).cabDoor).toBe(0);
    expect(driverTransform(drv('exiting', 2.5), consist, 0).cabDoor).toBe(1);
  });
});

describe('seatedPose', () => {
  // a little skeleton facing +z: hips, spine, thigh, shin
  function rig(names) {
    const root = new THREE.Group();
    const bones = names.map((n) => Object.assign(new THREE.Bone(), { name: n }));
    const [hips, spine, upL, loL, upR, loR] = bones;
    root.add(hips);
    hips.add(spine, upL, upR);
    upL.add(loL);
    upR.add(loR);
    upL.position.set(0.1, -0.05, 0); loL.position.set(0, -0.45, 0);
    upR.position.set(-0.1, -0.05, 0); loR.position.set(0, -0.45, 0);
    return { root, bones };
  }
  const tip = (bone, len = 0.45) => bone.localToWorld(new THREE.Vector3(0, -len, 0));

  for (const names of [
    ['Hips', 'Abdomen', 'UpperLegL', 'LowerLegL', 'UpperLegR', 'LowerLegR'], // the visitors (Quaternius, as three names them)
    ['mixamorigHips', 'mixamorigSpine', 'mixamorigLeftUpLeg', 'mixamorigLeftLeg', 'mixamorigRightUpLeg', 'mixamorigRightLeg'],
  ]) {
    it(`thighs forward, shins down, a little bent forward (${names[0]})`, () => {
      const { root, bones } = rig(names);
      seatedPose(root);
      root.updateMatrixWorld(true);
      const [, spine, upL, loL] = bones;
      const knee = tip(upL).sub(upL.getWorldPosition(new THREE.Vector3()));
      expect(knee.z).toBeGreaterThan(0.4); // the thigh forward (+z)
      expect(Math.abs(knee.y)).toBeLessThan(0.1);
      const foot = tip(loL).sub(loL.getWorldPosition(new THREE.Vector3()));
      expect(foot.y).toBeLessThan(-0.4); // the shin down
      const up = spine.localToWorld(new THREE.Vector3(0, 1, 0)).sub(spine.getWorldPosition(new THREE.Vector3()));
      expect(up.z).toBeGreaterThan(0.05); // leaning forward
      expect(up.z).toBeLessThan(0.3);
    });
  }

  it('names the bones it turns', () => {
    expect(seatTurn('UpperLegL')).toBeCloseTo((-85 * Math.PI) / 180);
    expect(seatTurn('mixamorigRightUpLeg_52')).toBeCloseTo((-85 * Math.PI) / 180);
    expect(seatTurn('LowerLegR')).toBeCloseTo(Math.PI / 2);
    expect(seatTurn('mixamorigLeftLeg_47')).toBeCloseTo(Math.PI / 2);
    expect(seatTurn('mixamorigSpine_44')).toBeCloseTo((8 * Math.PI) / 180);
    expect(seatTurn('mixamorigSpine1_43')).toBe(null);
    expect(seatTurn('Foot.L')).toBe(null);
    expect(seatTurn('LeftToeBase')).toBe(null);
  });
});

describe('quayWalk', () => {
  const run = (phase, passengers, board) => ({ phase, passengers, board });
  it('boarding: the last one aboard walks to the train, then sits', () => {
    expect(quayWalk(run('boarding', ['a', 'b'], 0.6), 1.2)).toEqual({ id: 'b', boarding: true, u: 0.5 });
    expect(quayWalk(run('boarding', ['a', 'b'], 1.2), 1.2).u).toBe(1);
  });
  it('unloading: the next to get off walks out', () => {
    expect(quayWalk(run('unloading', ['a', 'b'], 0.3), 1.2)).toEqual({ id: 'a', boarding: false, u: 0.25 });
  });
  it('otherwise nobody', () => {
    expect(quayWalk(run('running', ['a'], 0), 1.2)).toBe(null);
    expect(quayWalk(run('boarding', [], 0.5), 1.2)).toBe(null);
  });
});

describe('progressFromSamples', () => {
  it('follows the hips along the line start -> end, never back', () => {
    const p = progressFromSamples([{ t: 0, x: 0, z: 0 }, { t: 1, x: 0, z: 1.5 }, { t: 2, x: 0.1, z: 1.2 }, { t: 3, x: 0, z: 2 }]);
    expect(p(0)).toBe(0);
    expect(p(1)).toBeCloseTo(0.75);
    expect(p(2)).toBeCloseTo(0.75);
    expect(p(3)).toBe(1);
    expect(p(9)).toBe(1);
  });
  it('linear when the clip stays in place', () => {
    const p = progressFromSamples([{ t: 0, x: 0, z: 0 }, { t: 2, x: 0, z: 0.01 }]);
    expect(p(1)).toBeCloseTo(0.5);
  });
});

describe('trackLine', () => {
  it('an open track: from the entry edge of the quay through the tiles, the bend rounded on a tile radius', () => {
    const train = { station: { x0: 10, y0: 12, rot: 0 }, tiles: [{ tx: 14, ty: 12 }, { tx: 15, ty: 12 }, { tx: 15, ty: 13 }] };
    const { pts, closed } = trackLine(train, null);
    expect(closed).toBe(false);
    expect(pts[0]).toEqual({ x: 9.5, y: 12 });
    expect(pts[pts.length - 1]).toEqual({ x: 15, y: 13.5 });
    // the bend at (15, 12): points at one tile from (14, 13)
    const arc = pts.filter((p) => p.x > 14.01 && p.y > 12.01 && p.y < 12.99);
    expect(arc.length).toBeGreaterThan(3);
    for (const p of arc) expect(Math.hypot(p.x - 14, p.y - 13)).toBeCloseTo(1);
  });
});

describe('the wheels of the real model', () => {
  it('WHEEL_NODE matches the 12 wheel nodes (as GLTFLoader names them), none of the meshes under them', () => {
    const buf = Buffer.from(JSON.parse(readFileSync(new URL('../../src/assets/3d/train.glb.json', import.meta.url), 'utf8')).glb, 'base64');
    const json = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)));
    const names = json.nodes.map((n) => THREE.PropertyBinding.sanitizeNodeName(n.name ?? ''));
    const hit = names.map((n, i) => (WHEEL_NODE.test(n) ? i : -1)).filter((i) => i >= 0);
    expect(hit.length).toBe(12);
    // a wheel's children (its rubber, rim...) also start with Roue_n_*: never taken
    const kids = hit.flatMap((i) => json.nodes[i].children ?? []);
    expect(kids.length).toBeGreaterThan(0);
    for (const k of kids) expect(WHEEL_NODE.test(names[k])).toBe(false);
    expect(names.some((n) => /^Roue_1_Droite001$/.test(n))).toBe(true);
  });
});
