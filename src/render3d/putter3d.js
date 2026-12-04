// The mini-golf putter (src/assets/3d/putter.glb.json, from models/minigolf/mini-golf-putter.fbx by
// scripts/3d/putter-to-glb.py) in a golfer's right hand: hung on the hand's bone, so that it follows the arm.
// The model: its grip at the origin, the shaft down (-y), the face of the head along x, its length along z.
// When to hold it: src/sim/minigolf.js holdsPutter.
import * as THREE from 'three';

export const PUTTER_MODEL = 'putter';
// the ball (src/assets/3d/golf-ball.glb.json, from models/minigolf/golf-ball-v1-lod0.glb by
// scripts/3d/golfball-to-glb.mjs): 4.3 cm across, its centre at the origin
export const BALL_MODEL = 'golf-ball';
export const BALL_RADIUS = 0.0213;

// The right hand's bone, as three.js names it: the 40-animation visitor's Mixamo rig ("mixamorig:RightHand"), the
// Quaternius visitors' ("Wrist.R"). Its own y runs along the hand, toward the fingers.
const HAND = /^(mixamorigRightHand|WristR)$/;
// where the hand closes on the grip: this far from the wrist along the hand (m)
const GRIP = 0.07;

// How it is held, in the body's frame (it faces +z, its left is +x): `clip` the pose it is measured in, `down` the
// way the shaft goes from the hand, `face` the way the face of the head looks.
// carry: hanging by the right leg, a little out and forward, the face ahead; putt: at the address of the Golf Putt
// clip, both hands at the grip, the head down in front of her feet, the face toward the hole (the clip turns her
// side-on to it).
export const PUTTER_POSES = {
  carry: { clip: 'Idle', down: [-0.18, -1, 0.12], face: [0, 0, 1] },
  putt: { clip: 'Golf Putt', down: [0.05, -1, 0.3], face: [0, 0, 1] },
};

export function handBone(root) {
  let hand = null;
  root.traverse((o) => { if (!hand && o.isBone && HAND.test(o.name)) hand = o; });
  return hand;
}

// The putter's turn in the hand (a quaternion in the bone's frame) for the pose the body is in now (its mixer just
// updated): its shaft along `down`, its face along `face`.
function gripFor(obj, hand, { down, face }) {
  obj.updateMatrixWorld(true);
  const inHand = obj.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(hand.getWorldQuaternion(new THREE.Quaternion()));
  const y = new THREE.Vector3(...down).normalize().negate();
  const x = new THREE.Vector3(...face);
  x.addScaledVector(y, -x.dot(y)).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  const want = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  return inHand.invert().multiply(want);
}

// How a model holds it (measured once on a copy of its own: `e` as spawned, not drawn): { carry, putt (the turns in
// the hand; putt is carry's for a model without the clip), scale (of the hand's bone, world over local) }, or null
// for a model with no right hand found.
export function measureGrips(e) {
  const hand = handBone(e.obj);
  if (!hand) return null;
  const turns = {};
  for (const [name, pose] of Object.entries(PUTTER_POSES)) {
    const a = e.actions[pose.clip];
    if (!a) continue;
    for (const o of Object.values(e.actions)) o.stop();
    a.reset().play();
    e.mixer.update(0);
    turns[name] = gripFor(e.obj, hand, pose);
  }
  if (!turns.carry) return null;
  turns.putt ??= turns.carry;
  e.obj.updateMatrixWorld(true);
  const scale = hand.getWorldScale(new THREE.Vector3()).x / e.obj.getWorldScale(new THREE.Vector3()).x;
  return { ...turns, scale };
}

// Puts a putter in a body's right hand (`want`), or takes it away; turned as its clip of now wants (`grips`:
// measureGrips of its model; `model`: the putter's loaded scene).
export function holdPutter(e, want, grips, model) {
  if (!want || !grips || !model) {
    if (e.putter) { e.putter.removeFromParent(); e.putter = null; }
    return;
  }
  if (!e.putter) {
    const hand = handBone(e.obj);
    if (!hand) return;
    e.putter = model.clone(true);
    e.putter.scale.setScalar(1 / grips.scale);
    e.putter.position.set(0, GRIP / grips.scale, 0);
    hand.add(e.putter);
  }
  e.putter.quaternion.copy(e.current === PUTTER_POSES.putt.clip ? grips.putt : grips.carry);
}

// Where the ball lies against the face of a body's putter now (world, m: its x and z; null without one): its face
// at x = 0, the ball's radius ahead of it.
const HEAD = new THREE.Vector3(0.022, -0.8, 0);
export function putterHead(e) {
  if (!e.putter) return null;
  e.putter.updateWorldMatrix(true, false);
  const p = e.putter.localToWorld(HEAD.clone());
  return { x: p.x, z: p.z };
}
