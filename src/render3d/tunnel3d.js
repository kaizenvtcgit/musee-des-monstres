// The tunnels under the water basins (src/sim/tunnel.js), as built in the 3D park (src/render3d/park-scene.js):
// a glass tube lying at the bottom of a pit dug under the basin (the pit itself is drawn with the water, in
// buildGround), metal arches at every joint, a lit stone floor; at each end a flight of steps going down from
// the path, between two walls, and a stone face closing the pit around the mouth of the tube.
import * as THREE from 'three';
import { BALANCE } from '../config/balance.js';

export const TUBE_RADIUS = 1.12; // m: its vault, on straight glass walls
export const TUBE_WALL = 1.3; // m: the straight walls (the top of the glass 2.42 m above the floor)

// The tunnels of the world, in one group (empty when there is none).
export function buildTunnels(world, T) {
  const group = new THREE.Group();
  const tunnels = [...world.builder.tunnels.values()];
  if (!tunnels.length) return group;
  const F = BALANCE.tunnelFloor, R = TUBE_RADIUS, HW = TUBE_WALL, V = F + HW, BASE = F - 0.2, STEPS = 16;
  const glass = new THREE.MeshPhysicalMaterial({
    // barely there: seen through the water from above it must not look like walls of light
    color: 0x9fd2dc, transparent: true, opacity: 0.1, roughness: 0.15, metalness: 0, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 0.25,
  });
  const parapet = new THREE.MeshPhysicalMaterial({ color: 0xcfeff5, transparent: true, opacity: 0.32, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false });
  const metal = new THREE.MeshStandardMaterial({ color: 0x3c4a52, metalness: 0.7, roughness: 0.35 });
  const floor = new THREE.MeshStandardMaterial({ color: 0xb9b2a4, roughness: 0.8 });
  const step = new THREE.MeshStandardMaterial({ color: 0xa39c8e, roughness: 0.85 });
  const wall = new THREE.MeshStandardMaterial({ color: 0x5d6466, roughness: 0.95, side: THREE.DoubleSide });
  const glow = new THREE.MeshStandardMaterial({ color: 0x0d3040, emissive: 0x6fdcff, emissiveIntensity: 1.6 });
  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  // geometry laid along x (alongX) or z
  const orient = (geo, alongX) => (alongX ? geo : geo.rotateY(Math.PI / 2));

  for (const t of tunnels) {
    const alongX = t.ramps[0].dx !== 0;
    const inTube = (tx, ty) => t.tube.some((c) => c.tx === tx && c.ty === ty);
    for (const { tx, ty } of t.tube) {
      const x = tx * T, z = ty * T;
      // the floor, with a light strip on each side
      box(alongX ? T : T * 0.96, 0.2, alongX ? T * 0.96 : T, floor, x, F - 0.1, z);
      for (const s of [-1, 1]) {
        const o = s * (R - 0.16);
        box(alongX ? T : 0.08, 0.03, alongX ? 0.08 : T, glow, alongX ? x : x + o, F + 0.02, alongX ? z + o : z);
      }
      // the glass: two straight walls, half a cylinder over them (axis along the tunnel)
      const half = new THREE.CylinderGeometry(R, R, T, 40, 1, true, 0, Math.PI).rotateZ(Math.PI / 2);
      const g = new THREE.Mesh(orient(half, alongX), glass);
      g.position.set(x, V, z);
      g.renderOrder = 3;
      group.add(g);
      for (const s of [-1, 1]) {
        const pane = new THREE.Mesh(orient(new THREE.PlaneGeometry(T, HW).translate(0, HW / 2, 0), alongX), glass);
        pane.position.set(alongX ? x : x + s * R, F, alongX ? z + s * R : z);
        pane.renderOrder = 3;
        group.add(pane);
      }
      // a metal arch at the joint with the tile before (and one at the far end of the tube)
      const ends = [[-0.5, true], [0.5, !inTube(tx + (alongX ? 1 : 0), ty + (alongX ? 0 : 1))]];
      for (const [u, draw] of ends) {
        if (!draw) continue;
        const ax = x + (alongX ? u * T : 0), az = z + (alongX ? 0 : u * T);
        const arch = new THREE.Mesh(orient(new THREE.TorusGeometry(R + 0.03, 0.06, 6, 28, Math.PI).rotateY(Math.PI / 2), alongX), metal);
        arch.position.set(ax, V, az);
        group.add(arch);
        for (const s of [-1, 1]) box(0.12, HW, 0.12, metal, alongX ? ax : ax + s * (R + 0.03), F + HW / 2, alongX ? az + s * (R + 0.03) : az);
      }
    }
    // the ramps: steps down from the path to the floor of the tube, between two walls topped by a glass parapet
    for (const r of t.ramps) {
      const x = r.tx * T, z = r.ty * T;
      for (let i = 0; i < STEPS; i++) {
        const u = -0.5 + (i + 0.5) / STEPS; // along the ramp, towards the tube
        const top = (F * i) / (STEPS - 1);
        const h = top - BASE;
        box(r.dx ? T / STEPS : T * 0.9, h, r.dx ? T * 0.9 : T / STEPS, step, x + r.dx * u * T, BASE + h / 2, z + r.dy * u * T);
      }
      for (const s of [-1, 1]) {
        const ox = r.dy ? s * T * 0.47 : 0, oz = r.dx ? s * T * 0.47 : 0;
        const H = -BASE;
        box(r.dx ? T : 0.15, H, r.dx ? 0.15 : T, wall, x + ox, BASE + H / 2, z + oz);
        box(r.dx ? T : 0.04, 0.9, r.dx ? 0.04 : T, parapet, x + ox, 0.45, z + oz).renderOrder = 3;
        box(r.dx ? T : 0.07, 0.06, r.dx ? 0.07 : T, metal, x + ox, 0.93, z + oz);
      }
      // the stone face at the basin edge, around the mouth of the tube
      const face = new THREE.Shape();
      face.moveTo(-T / 2, BASE);
      face.lineTo(T / 2, BASE);
      face.lineTo(T / 2, 0);
      face.lineTo(-T / 2, 0);
      face.closePath();
      const mouth = new THREE.Path();
      mouth.moveTo(R, BASE + 0.01);
      mouth.lineTo(R, V);
      mouth.absarc(0, V, R, 0, Math.PI, false);
      mouth.lineTo(-R, BASE + 0.01);
      mouth.lineTo(R, BASE + 0.01);
      face.holes.push(mouth);
      // the shape is drawn across x (its normal along z): turned for a tunnel along x
      const fg = new THREE.ShapeGeometry(face, 24);
      if (r.dx) fg.rotateY(Math.PI / 2);
      const f = new THREE.Mesh(fg, wall);
      f.position.set((r.tx + r.dx * 0.5) * T, 0, (r.ty + r.dy * 0.5) * T);
      group.add(f);
      // a heavier arch framing the mouth
      const frame = new THREE.Mesh(new THREE.TorusGeometry(R + 0.06, 0.11, 6, 28, Math.PI), metal);
      if (r.dx) frame.geometry.rotateY(Math.PI / 2);
      const mx = (r.tx + r.dx * 0.5) * T, mz = (r.ty + r.dy * 0.5) * T;
      frame.position.set(mx, V, mz);
      group.add(frame);
      for (const s of [-1, 1]) box(0.2, HW, 0.2, metal, r.dx ? mx : mx + s * (R + 0.06), F + HW / 2, r.dx ? mz + s * (R + 0.06) : mz);
    }
  }
  return group;
}
