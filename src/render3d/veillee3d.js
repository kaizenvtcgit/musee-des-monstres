// The Veillée des légendes in 3D (src/sim/veillee.js): the user's clearing (src/assets/3d/veillee.glb.json, from
// models/veillee), its parts merged by material (src/render3d/minigolf3d.js mergedModel), on its 5 x 5 tiles and
// turned with them; its six lanterns, lit in the evening (their glass glowing, a halo round each and a pool of
// light on the ground under it: no light of three.js is added, which would rebuild every material of the park);
// and the places of its storyteller (src/assets/3d/veillee-conteuse.glb.json) and of the spectre of the story,
// moved by ParkScene.syncVeillees.
import * as THREE from 'three';
import { quarterAngle } from '../sim/facing.js';
import { VEIL_CENTRE, VEIL_SCALE, LIGHTS, TELLER } from '../config/veillee.js';
import { veilleeAnchor, veilleeOf, POINT_YAW } from '../sim/veillee.js';
import { mergedModel } from './minigolf3d.js';

export const TELLER_MODEL = 'veillee-conteuse';
export const SEAT_HIP = 0.1; // m: a seated visitor's hips above the top of its bench (as in the Petit Train)
export const SEAT_BACK = 0.08; // m: and a little behind the seat's middle (its back to the backrest)
const LANTERN_GLASS = 'Diffuseur ambré'; // the lanterns' glass (its emissive strength 3.7, as modelled)

let glowTex = null;
// A soft round glow (white in the middle, clear at the edge), for the halos and the pools of light.
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  r.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

// The clearing `b` ({ x0, y0, x1, y1, rot }), in metres: one group; group.userData.setLit(0 .. 1) lights its
// lanterns.
export function buildVeillee(scene, b, T) {
  const inner = mergedModel(scene).clone(true);
  inner.scale.setScalar(VEIL_SCALE);
  inner.position.set(-VEIL_CENTRE.x * VEIL_SCALE, 0, -VEIL_CENTRE.z * VEIL_SCALE);
  // its own lanterns' glass (the merged model's materials are shared by every clearing)
  const glass = [];
  inner.traverse((o) => {
    if (!o.isMesh || o.material?.name !== LANTERN_GLASS) return;
    o.material = o.material.clone();
    glass.push({ m: o.material, on: o.material.emissiveIntensity || 1, color: o.material.emissive.clone() });
  });
  const halos = [], pools = [];
  const amber = new THREE.Color(0xffb25a);
  for (const p of LIGHTS) {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: amber, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    halo.position.set(p.x, p.y, p.z);
    halo.scale.setScalar(1.3);
    halo.renderOrder = 2;
    halos.push(halo);
    inner.add(halo);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), new THREE.MeshBasicMaterial({ map: glowTexture(), color: amber, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4 }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(p.x, 0.36, p.z); // (just over the clearing's ground, which rises to 0.34)
    pool.renderOrder = 1;
    pools.push(pool);
    inner.add(pool);
  }
  const g = new THREE.Group();
  g.add(inner);
  const a = veilleeAnchor(b);
  g.position.set(a.tx * T, 0, a.ty * T);
  g.rotation.y = quarterAngle(b.rot ?? 0);
  g.userData.buildingId = b.id;
  let lit = -1;
  g.userData.setLit = (k) => {
    if (Math.abs(k - lit) < 0.004) return;
    lit = k;
    for (const x of glass) {
      x.m.emissiveIntensity = x.on * (0.04 + 0.96 * k);
      x.m.emissive.copy(x.color).multiplyScalar(0.3 + 0.7 * k);
    }
    for (const h of halos) { h.material.opacity = 0.75 * k; h.visible = k > 0.01; }
    for (const p of pools) { p.material.opacity = 0.35 * k; p.visible = k > 0.01; }
  };
  g.userData.setLit(0);
  return g;
}

// A point of the model (m) of the clearing `b`, in the 3D view (m): { x, y, z }.
export function veilleePoint(b, p, T) {
  const w = veilleeOf(b).point(p.x, p.z);
  return { x: w.x * T, y: (p.y ?? 0) * VEIL_SCALE, z: w.y * T };
}

// Where its storyteller stands on the stage, and the way she faces: toward the benches (the model's +z), turned
// by `turn` (0 .. 1) of POINT_YAW to point at the arch.
export function tellerPlace(b, T, turn = 0) {
  return { ...veilleePoint(b, TELLER, T), rot: quarterAngle(b.rot ?? 0) + POINT_YAW * turn };
}

// The yaw (3D, radians) of something of the clearing facing its benches.
export const audienceYaw = (b) => quarterAngle(b.rot ?? 0);
