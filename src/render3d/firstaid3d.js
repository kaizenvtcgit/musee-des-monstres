// The Unicorn's first-aid post and the Pilferers' banquet in 3D (src/config/firstaid.js, banquet.js; their rules:
// src/sim/firstaid.js, banquet.js): the user's models on their tiles, turned with them.
//   the post: its two doors open and close (setDoors), its care room's blind comes down and goes up (setStore),
//   its porch lantern glows in the evening (setLit), its removable roof hidden when the camera is near (setRoof);
//   the banquet: as modelled (no clip).
// Also how a patient lies or sits on the care table, and the nurse's white clothes.
import * as THREE from 'three';
import { quarterAngle } from '../sim/facing.js';
import { FIRSTAID_CENTRE, FIRSTAID_CLIPS, FIRSTAID_ROOF, FIRSTAID_LANTERN, FIRSTAID_GLASS, FIRSTAID_POINTS } from '../config/firstaid.js';
import { BANQUET_CENTRE } from '../config/banquet.js';
import { firstAidAnchor, firstAidOf } from '../sim/firstaid.js';
import { banquetAnchor } from '../sim/banquet.js';
import { place, lanterns } from './services3d.js';

// The camera nearer than that (m) to a post: its roof hidden, to see inside.
export const ROOF_HIDE_DIST = 18;
// The nurse: a visitor's model (a woman, dressed), her clothes white.
export const NURSE_MODEL = 'person-women-formal';
const NURSE_CLOTHES = ['Red', 'LimeGreen'];
const WHITE = new THREE.Color(0xf2f2ee);

export function buildFirstAid(model, b, T) {
  const a = firstAidAnchor(b);
  const { g, inner } = place(model.scene, FIRSTAID_CENTRE, a.tx, a.ty, b.rot, T, b.id);
  const mixer = new THREE.AnimationMixer(inner);
  const clip = (name) => {
    const c = model.animations.find((x) => x.name === name);
    if (!c) return null;
    const act = mixer.clipAction(c);
    act.setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = true;
    return act;
  };
  // each played once on a change, the other one stopped (as the toilets' doors)
  const pair = (on, off) => ({ on: clip(on), off: clip(off), state: null });
  const doors = { entry: pair(FIRSTAID_CLIPS.openEntry, FIRSTAID_CLIPS.closeEntry), room: pair(FIRSTAID_CLIPS.openRoom, FIRSTAID_CLIPS.closeRoom) };
  const store = pair(FIRSTAID_CLIPS.storeDown, FIRSTAID_CLIPS.storeUp);
  const set = (p, on) => {
    if (p.state === on) return;
    // (at first: as modelled, closed and up, nothing played)
    const first = p.state === null;
    p.state = on;
    if (first && !on) return;
    const [play, stop] = on ? [p.on, p.off] : [p.off, p.on];
    stop?.stop();
    play?.reset().play();
  };
  g.userData.setDoors = ({ entry, room }) => {
    set(doors.entry, entry === 'open');
    set(doors.room, room === 'open');
  };
  g.userData.setStore = (s) => set(store, s === 'down');
  const roof = inner.getObjectByName(FIRSTAID_ROOF);
  g.userData.setRoof = (visible) => {
    if (roof) roof.visible = visible;
  };
  g.userData.setLit = lanterns(inner, FIRSTAID_GLASS, [FIRSTAID_LANTERN]);
  g.userData.update = (dt) => mixer.update(dt);
  g.userData.setLit(0);
  return g;
}

export function buildBanquet(model, b, T) {
  const a = banquetAnchor(b);
  return place(model.scene, BANQUET_CENTRE, a.tx, a.ty, b.rot, T, b.id).g;
}

// Where a patient is on the care table (world m) and which way (radians, as a body turns): seated on its edge
// facing out toward where one steps up to it, or lying along it, its head toward the back of the post.
export function tablePlace(b, T) {
  const l = firstAidOf(b);
  const t = l.point(FIRSTAID_POINTS.table.x, FIRSTAID_POINTS.table.z);
  const s = l.point(FIRSTAID_POINTS.approach.x, FIRSTAID_POINTS.approach.z);
  return { x: t.x * T, y: FIRSTAID_POINTS.table.y, z: t.y * T, faceOut: Math.atan2(s.x - t.x, s.y - t.y), along: quarterAngle(b.rot ?? 0) };
}

// A body (its group, standing as modelled, `height` m tall) laid on its back along the table, its middle there.
export function layOnTable(obj, p, height) {
  obj.rotation.set(-Math.PI / 2, p.along, 0, 'YXZ');
  // (tilted back, its feet at its origin and its head `height` toward the back: its middle on the table's point)
  obj.position.set(p.x + Math.sin(p.along) * height / 2, p.y + 0.12, p.z + Math.cos(p.along) * height / 2);
}

// The nurse's clothes (her own copies of their materials) white.
export function dressNurse(obj) {
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const out = mats.map((m) => {
      if (!NURSE_CLOTHES.includes(m.name)) return m;
      const c = m.clone();
      c.color.copy(WHITE);
      return c;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
}
