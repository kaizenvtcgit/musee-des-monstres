// The mini-golf of the monsters in 3D (src/sim/minigolf.js): the user's model (src/assets/3d/minigolf.glb.json, from
// models/minigolf), its parts merged by material (a few hundred parts would be as many draws), scaled to its 9 x 7
// tiles and turned with it; and where its cashier (src/assets/3d/minigolf-cashier.glb.json) stands behind the
// counter of its chalet. Its empties (Depart_NN, Coupe_NN, Visiteur_Guichet...) are the points of
// src/config/minigolf.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { quarterAngle } from '../sim/facing.js';
import { GOLF_CENTRE, GOLF_SCALE, GOLF_POINTS, SERVICE_CLIPS } from '../config/minigolf.js';
import { minigolfAnchor, minigolfOf } from '../sim/minigolf.js';

export const CASHIER_MODEL = 'minigolf-cashier';
export const CASHIER_HEIGHT = 1.68 * GOLF_SCALE; // m (as modelled)

const MERGED = new WeakMap(); // model scene -> merged copy

function template(scene) {
  const hit = MERGED.get(scene);
  if (hit) return hit;
  scene.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(scene.matrixWorld).invert();
  const groups = new Map(); // material + attributes -> { material, geos }
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone();
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'tangent', 'color'].includes(k)) geo.deleteAttribute(k);
    // (quantized models: plain floats first, so that all the parts of one material merge, and before being moved:
    // a normalized attribute moved would be clamped to -1 .. 1)
    for (const k of Object.keys(geo.attributes)) {
      const a = geo.attributes[k];
      if (!(a.array instanceof Float32Array) || a.normalized || a.isInterleavedBufferAttribute) {
        const f = new Float32Array(a.count * a.itemSize);
        for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
        geo.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
      }
    }
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, o.matrixWorld));
    const key = `${o.material.uuid}|${Object.keys(geo.attributes).sort().join('+')}|${!!geo.index}`;
    const g = groups.get(key) ?? groups.set(key, { material: o.material, geos: [] }).get(key);
    g.geos.push(geo);
  });
  const model = new THREE.Group();
  for (const { material, geos } of groups.values()) {
    const merged = geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = mesh.receiveShadow = true;
    model.add(mesh);
  }
  MERGED.set(scene, model);
  return model;
}

// (also the Veillée des légendes' clearing: src/render3d/veillee3d.js)
export const mergedModel = template;

// The mini-golf `b` ({ x0, y0, x1, y1, rot }), in metres: one group.
export function buildMinigolf(scene, b, T) {
  const inner = template(scene).clone(true);
  inner.scale.setScalar(GOLF_SCALE);
  inner.position.set(-GOLF_CENTRE.x * GOLF_SCALE, 0, -GOLF_CENTRE.z * GOLF_SCALE);
  const g = new THREE.Group();
  g.add(inner);
  const a = minigolfAnchor(b);
  g.position.set(a.tx * T, 0, a.ty * T);
  g.rotation.y = quarterAngle(b.rot ?? 0);
  g.userData.buildingId = b.id;
  return g;
}

// A point of the model (m) of the mini-golf `b`, in the 3D view (m): { x, y, z }.
export function golfPoint(b, p, T) {
  const w = minigolfOf(b).point(p.x, p.z);
  return { x: w.x * T, y: (p.y ?? 0) * GOLF_SCALE, z: w.y * T };
}

// Where its cashier stands, behind the counter, and the way she faces (toward the window: the model's +z).
export function cashierPlace(b, T) {
  return { ...golfPoint(b, GOLF_POINTS.cashier, T), rot: quarterAngle(b.rot ?? 0) };
}

// The clip of the service at `elapsed` seconds into it (src/config/minigolf.js SERVICE_CLIPS).
export function serviceClip(elapsed) {
  let t = 0;
  for (const c of SERVICE_CLIPS) {
    t += c.sec;
    if (elapsed < t) return c.name;
  }
  return SERVICE_CLIPS[SERVICE_CLIPS.length - 1].name;
}
