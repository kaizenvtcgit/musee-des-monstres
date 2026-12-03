// The park's services in 3D (src/config/services.js; their rules: src/sim/toilets.js, fountain.js, refuge.js,
// parkmap.js): the user's models on their tiles, turned with them, each with its own clips (an AnimationMixer of its
// own, moved by userData.update(dt), ParkScene.syncServices):
//   the toilets: their three doors open and close (setDoors), their lanterns' glass glows in the evening (setLit);
//   the drinking fountain: its water runs at the post in use (setFlow);
//   the rain shelter: its gargoyles spout the rain while it rains (setRain), its lanterns lit in the evening.
// No light of three.js is added (it would rebuild every material of the park): the glass glows, with a halo.
import * as THREE from 'three';
import { quarterAngle } from '../sim/facing.js';
import { fountainOffset } from '../sim/fountain.js';
import {
  TOILETS_CENTRE, TOILETS_CABINS, TOILETS_GLASS, FOUNTAIN_CENTRE, FOUNTAIN_CLIPS, REFUGE_CENTRE, REFUGE_GLASS,
  REFUGE_CLIPS, REFUGE_LANTERNS,
} from '../config/services.js';
import { toiletsAnchor } from '../sim/toilets.js';
import { refugeOf } from '../sim/refuge.js';
import { glowTexture } from './veillee3d.js';

const AMBER = new THREE.Color(0xffb25a);

// The model in a group: its CENTRE at the group's origin; the group on (ax, ay) (tiles), turned by rot.
export function place(scene, centre, ax, ay, rot, T, id) {
  const inner = scene.clone(true);
  inner.position.set(-centre.x, 0, -centre.z);
  inner.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = true;
  });
  const g = new THREE.Group();
  g.add(inner);
  g.position.set(ax * T, 0, ay * T);
  g.rotation.y = quarterAngle(rot ?? 0);
  g.userData.buildingId = id;
  return { g, inner };
}

// Its glass of that material (its own copy) glowing amber in the evening, with a halo at each of `lamps` (model m).
export function lanterns(inner, glassName, lamps = []) {
  const glass = [];
  inner.traverse((o) => {
    if (!o.isMesh || o.material?.name !== glassName) return;
    o.material = o.material.clone();
    glass.push(o.material);
  });
  const halos = lamps.map((p) => {
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: AMBER, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    h.position.set(p.x, p.y, p.z);
    h.scale.setScalar(1.1);
    h.renderOrder = 2;
    inner.add(h);
    return h;
  });
  let lit = -1;
  return (k) => {
    if (Math.abs(k - lit) < 0.004) return;
    lit = k;
    for (const m of glass) {
      m.emissive.copy(AMBER);
      m.emissiveIntensity = 0.05 + 2.2 * k;
    }
    for (const h of halos) {
      h.material.opacity = 0.7 * k;
      h.visible = k > 0.01;
    }
  };
}

// The toilets `b` (3 x 3 tiles).
export function buildToilets(model, b, T) {
  const a = toiletsAnchor(b);
  const { g, inner } = place(model.scene, TOILETS_CENTRE, a.tx, a.ty, b.rot, T, b.id);
  const mixer = new THREE.AnimationMixer(inner);
  const clip = (name) => {
    const c = model.animations.find((x) => x.name === name);
    if (!c) return null;
    const act = mixer.clipAction(c);
    act.setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = true;
    return act;
  };
  const doors = TOILETS_CABINS.map((c) => ({ open: clip(`Ouvrir_${c.door}`), close: clip(`Fermer_${c.door}`), state: 'closed' }));
  g.userData.setDoors = (states) => {
    states.forEach((s, i) => {
      const d = doors[i];
      if (!d || s === d.state) return;
      d.state = s;
      const [play, stop] = s === 'open' ? [d.open, d.close] : [d.close, d.open];
      stop?.stop();
      play?.reset().play();
    });
  };
  g.userData.setLit = lanterns(inner, TOILETS_GLASS);
  g.userData.update = (dt) => mixer.update(dt);
  g.userData.setLit(0);
  return g;
}

// The drinking fountain `b` (1 tile, at its front edge).
export function buildFountain(model, b, T, rot) {
  // (on a path, src/sim/pathfurniture.js: at the edge of its tile, the path left free)
  const o = fountainOffset(b);
  const { g, inner } = place(model.scene, FOUNTAIN_CENTRE, b.x0 + o.dx, b.y0 + o.dy, rot, T, b.id);
  const mixer = new THREE.AnimationMixer(inner);
  const jets = { drink: inner.getObjectByName('Jet_Boire'), bottle: inner.getObjectByName('Jet_Gourde') };
  const act = (name) => {
    const c = model.animations.find((x) => x.name === name);
    return c ? mixer.clipAction(c) : null;
  };
  const acts = { drink: act(FOUNTAIN_CLIPS.drink), bottle: act(FOUNTAIN_CLIPS.bottle), bottleWarm: act(FOUNTAIN_CLIPS.bottleWarm) };
  const on = { drink: null, bottle: null };
  // flows = { drink: false | true, bottle: false | 'warm' | true }
  g.userData.setFlow = (flows) => {
    for (const k of ['drink', 'bottle']) {
      const want = !flows[k] ? null : k === 'bottle' && flows[k] === 'warm' ? 'bottleWarm' : k;
      if (want === on[k]) continue;
      if (on[k]) acts[on[k]]?.stop();
      on[k] = want;
      if (want) acts[want]?.reset().play();
      if (jets[k]) jets[k].visible = !!want;
    }
  };
  g.userData.setFlow({ drink: false, bottle: false });
  if (jets.drink) jets.drink.visible = false;
  if (jets.bottle) jets.bottle.visible = false;
  g.userData.update = (dt) => mixer.update(dt);
  return g;
}

// The rain shelter `b` (3 x 2 tiles).
export function buildRefuge(model, b, T) {
  const l = refugeOf(b);
  // (the model's centre at the anchor: the point (0, 0) of its own frame)
  const o = l.point(REFUGE_CENTRE.x, REFUGE_CENTRE.z);
  const { g, inner } = place(model.scene, REFUGE_CENTRE, o.x, o.y, b.rot, T, b.id);
  const mixer = new THREE.AnimationMixer(inner);
  const rainClip = model.animations.find((x) => x.name === REFUGE_CLIPS.rain);
  const rainAct = rainClip ? mixer.clipAction(rainClip) : null;
  // the water of the rain (its drops, the gargoyles' spouts and splashes): seen only while it rains
  const water = ['Eau_Affichage', 'Ecoulements_de_pluie'].map((n) => inner.getObjectByName(n)).filter(Boolean);
  let raining = null;
  g.userData.setRain = (r) => {
    if (r === raining) return;
    raining = r;
    for (const w of water) w.visible = r;
    if (r) rainAct?.reset().play();
    else rainAct?.stop();
  };
  g.userData.setRain(false);
  g.userData.setLit = lanterns(inner, REFUGE_GLASS, REFUGE_LANTERNS);
  g.userData.setLit(0);
  g.userData.update = (dt) => {
    if (raining) mixer.update(dt);
  };
  return g;
}
