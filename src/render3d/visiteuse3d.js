// The 40-animation visitor in the 3D park (her clip choices: src/render/visiteuse.js): her clips made ready once
// loaded, and a seated body for the benches, the train, the banquet and the care table.
import * as THREE from 'three';
import { HOLD_IN_PLACE, ONCE } from '../render/visiteuse.js';
import { seatedPose } from './train3d.js';

export const VISITEUSE = 'visiteuse';

// The test mode's choice (src/render/ui.js): every visitor drawn as her (true), or the usual mix (false).
// `ids`: the visitors drawn as her whatever the choice (the test visitor sent to places).
export const visiteuseTest = { all: false, ids: new Set() };

// Her clips as loaded (shared by all her copies): the hips of HOLD_IN_PLACE held over her feet (across and forward:
// x and z of the hips' track, which is in her rig's frame, y up).
export function prepareVisiteuse(animations) {
  for (const clip of animations) {
    if (!HOLD_IN_PLACE.includes(clip.name)) continue;
    const tr = clip.tracks.find((t) => /Hips\.position$/.test(t.name));
    if (!tr) continue;
    const v = tr.values, x0 = v[0], z0 = v[2];
    for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
  }
}

// A new copy of her (spawned: { obj, mixer, actions }): the clips played once held at their end.
export function setUpVisiteuse(e) {
  for (const name of ONCE) {
    const a = e.actions[name];
    if (a) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
  }
  return e;
}

// Seats a spawned person, facing +z at the origin: her own seated clip when she has it (`clip`, playing: update its
// mixer each frame), else the Idle pose frozen and bent (train3d.js seatedPose). Returns { hipsY, hipX, hipZ (her
// hips from the origin, m, before she is turned), animated }; hipX and hipZ are 0 for a bent pose (as before).
export function seatBody(e, clip) {
  for (const a of Object.values(e.actions)) a.stop();
  e.current = null;
  e.obj.position.set(0, 0, 0);
  e.obj.rotation.set(0, 0, 0);
  const animated = !!(clip && e.actions[clip]);
  if (animated) {
    e.actions[clip].reset().play();
    e.current = clip;
    e.mixer.update(0);
  } else {
    if (e.actions.Idle) {
      e.actions.Idle.reset().play();
      e.mixer.update(0);
      e.actions.Idle.paused = true;
    }
    seatedPose(e.obj);
  }
  let hips = null;
  e.obj.traverse((o) => { if (!hips && o.isBone && /Hips/.test(o.name)) hips = o; });
  e.obj.updateMatrixWorld(true);
  const h = hips ? hips.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 0.5, 0);
  return { hipsY: h.y, hipX: animated ? h.x : 0, hipZ: animated ? h.z : 0, animated };
}

// Another seated clip for a seated body (the same height: all her seated clips have her hips on the seat).
export function seatedClip(e, clip) {
  if (!clip || e.current === clip || !e.actions[clip]) return;
  const next = e.actions[clip];
  next.reset().play();
  if (e.current) e.actions[e.current]?.crossFadeTo(next, 0.4, false);
  e.current = clip;
}

// Puts a seated body (seatBody's `s`) with its hips at (x, hipY, z) less the usual seat setback, turned by `yaw`:
// obj at (x, y, z) as for the others, shifted so that her own hips land where theirs do.
export function placeSeated(obj, s, x, y, z, yaw) {
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  obj.position.set(x - (s.hipX * c + s.hipZ * sn), y - s.hipsY, z - (-s.hipX * sn + s.hipZ * c));
  obj.rotation.y = yaw;
}
