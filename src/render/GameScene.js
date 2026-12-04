import Phaser from 'phaser';
import { generateTextures, monsterTextureKey } from './textures.js';
import {
  preloadSprites, directionIndex, createAnimations, hasAnimation, hasFlyAnimation, hasThreatAnimation, idleActions,
  visitorLook, hasPerson, personDirection, monsterFx, MONSTER_EVENTS,
} from './sprites.js';
import { createWanderer, stepWander, findFreeSpot, enclosureBounds, inBounds } from './wander.js';
import { eventSounds } from './monsterfx.js';
import { widePath, pathLineCost } from './pathline.js';
import { UndoStack } from '../sim/undo.js';
import { shelterSpots, stepShelterVisit, shelterRadius } from './shelterpath.js';
import { canStepOver, reachTiles } from './stepover.js';
import { enclosurePrice, shelterSize } from '../sim/build.js';
import { t as tr } from '../i18n/index.js';
import { faceToPath } from '../sim/facing.js';
import { traceToward, checkBridge, pierTiles } from '../sim/bridge.js';
import { checkTunnel } from '../sim/tunnel.js';
import { BALANCE } from '../config/balance.js';
import { Sounds } from './sound.js';
import { fireBreathDir } from './firebreath.js';
import { ENCLOSURE_DECOR } from '../config/decor.js';
import { HABITAT_FAMILY, habitatFits } from '../config/species.js';
import { rectsOf, containsTile } from '../sim/enclosure.js';
import { capacity } from '../sim/breeding.js';
import { lecternSpotOk } from '../sim/lectern.js';
import { goesOnPath, pathSpotOk, pathFacing } from '../sim/pathfurniture.js';
import { canPlaceParking, parkingTiles, parkingRow, isOnParking, PARKING_W } from '../sim/parking.js';
import { checkPlatform, platformLayout, autoPlatformRot, layoutOf } from '../sim/feeding.js';
import { checkLabyrinth, labyrinthLayout, autoLabyrinthRot } from '../sim/labyrinth.js';
import { checkMinigolf, minigolfLayout, autoMinigolfRot } from '../sim/minigolf.js';
import { checkVeillee, veilleeLayout, autoVeilleeRot } from '../sim/veillee.js';
import { checkToilets, toiletsLayout, autoToiletsRot } from '../sim/toilets.js';
import { checkRefuge, refugeLayout, autoRefugeRot } from '../sim/refuge.js';
import { checkFirstAid, firstAidLayout, autoFirstAidRot } from '../sim/firstaid.js';
import { checkBanquet, banquetLayout, autoBanquetRot } from '../sim/banquet.js';
import { showKraken, FEEDING_PHASES } from './feedingshow.js';
import { checkZipline, ziplineGeometry, groundAltitude } from '../sim/zipline.js';
import { stationLayout, checkTrace, isClosed, buildCurve, trackCutCorners } from '../sim/train-track.js';
import { atQuay } from '../sim/train.js';

// The car park tool: the car park is centred on the pointed column (it always sits against the park).
const parkingX = (tile) => Math.round(tile.tx - (PARKING_W - 1) / 2);

// Room the decorations take for the monsters walking around them (tile units); the shelter's room and the
// walk into its cave: src/render/shelterpath.js.
const DECOR_RADIUS = 0.32;
// How long a happy visitor waves (game seconds).
const WAVE_SECONDS = 2.1;
// Game seconds of plain idling between two idle actions (wing flap, look around...).
const IDLE_ACTION_GAP = [4, 12];
// Footprint of each monster on the ground (tile units), used to keep them from overlapping.
const MONSTER_RADIUS = { dragonnet: 0.6, kraken: 0.6, spectre: 0.4, golem: 0.45, yeti: 0.45 };
const fmtCost = (n) => Math.round(n).toLocaleString('fr-FR');
const PIER_RADIUS = 0.2; // tiles: a bridge pier is 0.55 m across, a tile 2.5 m

// The hidden scene that runs the game (Phaser drives the frames): it ticks the World, decides what every
// monster, visitor and keeper does and plays (a Phaser animation on an empty texture: its key and progress
// are what the 3D view shows, src/render3d/park-scene.js), their mood bubbles, the sounds, and the tools
// (by tile: toolDown / toolMove / toolUp, called by the 3D view). The current tool is set by the DOM UI
// through setTool(). Nothing of it is drawn.
export class GameScene extends Phaser.Scene {
  constructor(world, ui) {
    super('game');
    this.world = world;
    this.undo = new UndoStack(world); // the last constructions and demolitions, taken back by Ctrl+Z (src/sim/undo.js)
    this.ui = ui;
    this.tool = { type: 'select' };
  }

  preload() {
    preloadSprites(this);
  }

  create() {
    generateTextures(this);
    createAnimations(this);
    this.sys.setVisible(false);
    this.entitySprites = new Map(); // id -> { sprite, bubbleKey, kind, dir, w (where it strolls)... }
    this.sounds = new Sounds(this); // synthesized sound effects (src/render/sound.js)
    this.ui.bindScene(this);
  }

  setTool(tool) {
    this.tool = tool;
    this.dragStart = null;
    this.pathStart = null;
    this.ziplineStart = null;
    this.trackTrace = null;
    this.orient = null;
  }

  // Escape: calls off the zipline whose tower was placed, if any (true), before leaving the tool.
  toolEscape() {
    if (this.tool.type !== 'zipline' || !this.ziplineStart) return false;
    this.ziplineStart = null;
    this.ui.hint(tr('zipline.hintStart'));
    return true;
  }

  // ---- frame ------------------------------------------------------------

  update(time, delta) {
    this.world.tick(Math.min(delta / 1000, 1));
    for (const e of this.world.events.splice(0)) {
      this.eventSound(e);
      this.ui.onEvent(e);
    }
    this.syncEntities(time, Math.min(delta / 1000, 0.1) * this.world.speed);
    this.ui.update();
  }

  // The sounds of the Petit Train's events (their banners: ui.onEvent): the horn where the rame is, a bell when it
  // stops for an escaped monster.
  eventSound(e) {
    if (!['trainHorn', 'trainSuspended', 'trainResumed'].includes(e.type)) return;
    const train = this.world.builder.trains.get(e.id);
    if (!train) return;
    const q = stationLayout(train.station).quay;
    let at = { x: (q[0].tx + q[q.length - 1].tx) / 2, y: (q[0].ty + q[q.length - 1].ty) / 2 };
    const curve = buildCurve(train);
    if (curve) {
      const p = curve.at(train.run.s);
      at = { x: p.x, y: p.y };
    }
    this.sounds.play(e.type === 'trainSuspended' ? 'bell' : 'horn', at);
  }

  // Stroll of an enclosed monster (src/render/wander.js): walk to a free spot,
  // rest, repeat, never through another monster of the same enclosure. Returns the drawn position.
  wanderInEnclosure(m, entry, e, dt) {
    const r = MONSTER_RADIUS[m.speciesId] ?? 0.5;
    // where it may stand with nothing of it through the walls (its size in the 3D view), and for an L-shaped
    // (merged) enclosure, which points are really inside
    // (and out of the corners cut across for the Petit Train)
    if (this.cutsAt !== this.world.grid.version) {
      this.cutsAt = this.world.grid.version;
      this.cuts = trackCutCorners(this.world.builder);
    }
    const bounds = enclosureBounds(rectsOf(e), reachTiles(m.speciesId), this.cuts.filter((c) => c.id === e.id));
    const others = [];
    for (const id of e.monsterIds) {
      if (id === m.id) continue;
      const o = this.entitySprites.get(id);
      if (o && o.w && o.wEnc === e.id) others.push(o.w);
    }
    // decorations are obstacles, except the ones low for its size, which it steps over (src/render/stepover.js)
    const fx = monsterFx(m.speciesId);
    for (const d of e.decor ?? []) if (!canStepOver(d.type, m.speciesId, !!fx.floats)) others.push({ x: d.tx, y: d.ty, r: DECOR_RADIUS });
    const sh = e.shelter;
    const shN = shelterSize(sh), shHalf = (shN - 1) / 2;
    if (sh) others.push({ x: sh.tx + shHalf, y: sh.ty + shHalf, r: shelterRadius(sh, shN) });
    // the stone piers of the bridges over it
    const decorAt = (tx, ty) => (e.decor ?? []).some((d) => d.tx === tx && d.ty === ty);
    for (const b of this.world.builder.bridges.values()) {
      for (const p of pierTiles(b, decorAt)) if (containsTile(e, p.tx, p.ty)) others.push({ x: p.tx, y: p.ty, r: PIER_RADIUS });
    }
    // the stone base of a feeding platform standing in it (src/sim/feeding.js)
    for (const b of this.world.builder.buildings.values()) {
      if (b.type !== 'feedingPlatform' || !b.inWater) continue;
      for (const c of layoutOf(b).tiles) if (containsTile(e, c.tx, c.ty)) others.push({ x: c.tx, y: c.ty, r: 0.7 });
    }
    // its enclosure was just merged into this one: it keeps walking from where it is
    if (entry.w && entry.wEnc !== e.id && !this.world.builder.enclosures.has(entry.wEnc)) entry.wEnc = e.id;
    if (!entry.w || entry.wEnc !== e.id) {
      entry.wEnc = e.id;
      entry.w = createWanderer(findFreeSpot(bounds, others, r, Math.random), r, { speed: fx.walkSpeed, pause: fx.restRange });
      entry.w.rest = Math.random() * 3;
    }
    entry.atShelter = false;
    entry.sv ??= { stage: null };
    if (sh && (m.shelter || entry.sv.stage)) {
      // taking refuge for real (src/render/shelterpath.js): around the rock, in front of the cave,
      // straight in, rest at the mouth or deep inside; then out again, facing the viewer
      const w = entry.w;
      entry.sv.x = w.x; entry.sv.y = w.y;
      const visit = stepShelterVisit(entry.sv, shelterSpots(sh, shN), m.shelter, w.speed ?? 0.7, dt);
      w.x = entry.sv.x; w.y = entry.sv.y;
      entry.atShelter = visit.atRest;
      if (entry.sv.stage) {
        w.goal = null;
        w.rest = 1 + Math.random(); // when it comes out, a short pause before walking away
        return { x: w.x, y: w.y };
      }
    } else entry.sv.stage = null;
    // an uneven gait (the golem): its speed follows the frame of its walk, so its feet stay planted
    if (fx.walkPulse && !entry.running) {
      const a = entry.sprite?.anims;
      const i = a?.isPlaying && a.currentAnim?.key.includes('-walk-') ? a.currentFrame.index - 1 : -1;
      entry.w.speed = fx.walkSpeed * (fx.walkPulse[i] ?? 1);
    }
    // too close to the walls (an old save, a smaller enclosure, back from its shelter): it walks back in
    const ww = entry.w;
    if (!ww.goal && !entry.actionQueue?.length && !inBounds(bounds, ww.x, ww.y)) {
      ww.goal = bounds.inside
        ? findFreeSpot(bounds, others, r, Math.random)
        : { x: Math.max(bounds.minX, Math.min(bounds.maxX, ww.x)), y: Math.max(bounds.minY, Math.min(bounds.maxY, ww.y)) };
      ww.rest = 0;
    }
    // curious: visitors in a tunnel under its basin draw it over the glass now and then (src/sim/tunnel.js)
    entry.w.lure = this.tunnelLure(e);
    // called to the basket of a feeding show (src/render/feedingshow.js): straight to it, no resting on the way
    const show = this.feedShows?.get(m.id);
    if (show?.pose.krakenGoal) {
      const { x: bx, y: by } = show.basket;
      entry.w.goal = { x: Math.max(bounds.minX, Math.min(bounds.maxX, bx)), y: Math.max(bounds.minY, Math.min(bounds.maxY, by)) };
      entry.w.rest = 0;
    }
    const goal = entry.w.goal;
    stepWander(entry.w, others, bounds, dt, Math.random);
    // a new stroll: now and then a run (monsters with a run animation)
    if (fx.runChance && entry.w.goal && entry.w.goal !== goal) {
      entry.running = Math.random() < fx.runChance;
      entry.w.speed = entry.running ? fx.runSpeed : fx.walkSpeed;
    }
    if (!entry.w.goal) entry.running = false;
    return { x: entry.w.x, y: entry.w.y };
  }

  // Where a visitor stands in a tunnel under this enclosure (tile units), or null.
  tunnelLure(e) {
    const { builder, visitors } = this.world;
    if (!builder.tunnels.size) return null;
    for (const t of builder.tunnels.values()) {
      if (!t.tube.some((c) => containsTile(e, c.tx, c.ty))) continue;
      const v = visitors.find((p) => t.tube.some((c) => c.tx === p.tile.tx && c.ty === p.tile.ty) && containsTile(e, p.tile.tx, p.tile.ty));
      if (v) return { x: v.tile.tx, y: v.tile.ty };
    }
    return null;
  }

  // Now and then, a resting animated monster does something (flap its wings, look around...), then goes
  // back to its idle loop; never the same thing twice in a row. Some monsters (MONSTER_FX) may also stand
  // perfectly still for a while ("statue"), take a nap (sit down, sleep, wake up), or show their anger when
  // unhappy. `anim`: the animation set ("kraken" or "kraken_water"). Returns the kind to play, or null.
  pickIdleAction(anim, entry, dt, m) {
    const fx = monsterFx(anim);
    let actions = idleActions(this, anim);
    if (fx.angry && m && m.happiness < fx.angry.below) {
      actions = [...actions, ...fx.angry.kinds.map((kind) => ({ kind, duration: this.animDuration(anim, kind) })).filter((a) => a.duration)];
    }
    if (!actions.length && !fx.statue && !fx.sleep) return null;
    const gap = fx.actionGap ?? IDLE_ACTION_GAP;
    if (entry.actionQueue?.length) {
      const head = entry.actionQueue[0];
      head.left -= dt;
      if (head.left > 0) {
        entry.actionProgress = 1 - head.left / head.total;
        return head.kind;
      }
      entry.actionQueue.shift();
      entry.actionProgress = 0;
      if (entry.actionQueue.length) return entry.actionQueue[0].kind;
      entry.actionIn = gap[0] + Math.random() * (gap[1] - gap[0]);
      return null;
    }
    if (entry.actionIn == null) entry.actionIn = Math.random() * gap[1];
    entry.actionIn -= dt;
    if (entry.actionIn > 0) return null;
    const step = (kind, total) => ({ kind, total, left: total });
    let queue;
    const fireDir = fx.fireBreath && m && entry.w && entry.lastAction !== 'firebreath' && Math.random() < fx.fireBreath.chance
      ? fireBreathDir(this.world.builder.enclosures.get(m.enclosureId), entry.w.x, entry.w.y, entry.dir ?? 0) : null;
    if (fireDir != null) {
      // a breath of fire, toward where the flames stay inside its enclosure
      entry.dir = fireDir;
      queue = [step('firebreath', fx.fireBreath.seconds)];
      entry.lastAction = 'firebreath';
      this.sounds.play('flame', { x: entry.w.x, y: entry.w.y });
    } else if (fx.sleep && entry.lastAction !== 'sleep' && Math.random() < fx.sleep.chance) {
      const [a, b] = fx.sleep.loops;
      const loops = a + Math.floor(Math.random() * (b - a + 1));
      const wake = this.animDuration(anim, 'wakeup');
      queue = [step('sitdown', wake), step('sleep', loops * this.animDuration(anim, 'sleep')), step('wakeup', wake)];
      if (fx.sleep.stretchAfter && this.animDuration(anim, 'stretch')) queue.push(step('stretch', this.animDuration(anim, 'stretch')));
      entry.lastAction = 'sleep';
    } else if (fx.statue && entry.lastAction !== 'statue' && Math.random() < 0.3) {
      queue = [step('statue', fx.statue[0] + Math.random() * (fx.statue[1] - fx.statue[0]))];
      entry.lastAction = 'statue';
    } else if (actions.length) {
      let choices = actions.length > 1 ? actions.filter((a) => a.kind !== entry.lastAction) : actions;
      // watched by visitors: it shows off (if it likes company)
      if (fx.visitorKinds && m && this.watchersOf(m.enclosureId) >= 2 && Math.random() < 0.6) {
        const fav = choices.filter((a) => fx.visitorKinds.includes(a.kind));
        if (fav.length) choices = fav;
      }
      const a = choices[Math.floor(Math.random() * choices.length)];
      queue = [step(a.kind, a.duration)];
      entry.lastAction = a.kind;
    } else {
      entry.actionIn = gap[0];
      return null;
    }
    entry.actionQueue = queue;
    entry.actionProgress = 0;
    // stay put until it is over
    if (entry.w) entry.w.rest = Math.max(entry.w.rest, queue.reduce((t, q) => t + q.total, 0) + 0.2);
    return queue[0].kind;
  }

  // Visitors watching an enclosure right now.
  watchersOf(enclosureId) {
    let n = 0;
    for (const v of this.world.visitors) if (v.state === 'watching' && v.target?.id === enclosureId) n++;
    return n;
  }

  // Length of one loop of an animation, in game seconds (0 if there is none).
  animDuration(anim, kind) {
    const a = this.anims.get(`${anim}-${kind}-d0`);
    return a ? a.frames.length / a.frameRate : 0;
  }

  // Sounds on the moments of the animation (a foot landing, a slam...), from the events file of the species.
  animationEvents(entry, anim, sheetKind, at, enc) {
    const s = entry.sprite;
    const evs = MONSTER_EVENTS[anim]?.[sheetKind]?.events;
    if (!evs || !s.anims.currentAnim) return;
    const key = s.anims.currentAnim.key, idx = s.anims.currentFrame.index - 1;
    if (key === entry.evKey && idx === entry.evIdx) return;
    entry.evKey = key;
    entry.evIdx = idx;
    // snow underfoot (and on its fur) only in a snowy enclosure
    const opts = { cold: !!monsterFx(anim).cold, snowy: !!enc && HABITAT_FAMILY[enc.habitat] === 'ice' };
    for (const e of evs) {
      if (e.f !== idx) continue;
      for (const [sound, gain] of eventSounds(e.type, opts)) this.sounds.play(sound, at, gain);
    }
  }

  // What every monster, visitor and keeper does now: where it strolls, which animation it plays (and in
  // which of the 8 directions), its mood bubble; also when a monster hides in its shelter (hideK: 0 hidden).
  syncEntities(time, dt = 0) {
    const { world } = this;
    // real seconds, for easing (never negative: the game clock can go back, and the easing would diverge)
    const dtReal = Math.max(0, Math.min(0.1, (time - (this.lastSyncTime ?? time)) / 1000));
    this.lastSyncTime = time;
    const alive = new Set();
    // the krakens called to the basket of a feeding show (src/render/feedingshow.js): monster id -> { b, basket, pose, t }
    this.feedShows = new Map();
    for (const b of world.builder.buildings.values()) {
      if (b.type !== 'feedingPlatform') continue;
      const k = showKraken(world.builder, world.monsters, b);
      if (k && !this.feedShows.has(k.monster.id)) this.feedShows.set(k.monster.id, { b, basket: layoutOf(b).basket, pose: k.pose, t: k.t });
    }

    for (const m of world.monsters.values()) {
      if (m.state === 'stored') continue;
      alive.add(m.id);
      const animated = hasAnimation(this, m.speciesId);
      const entry = this.entry(m.id, 'monster', monsterTextureKey(m));
      let x = m.pos.x, y = m.pos.y;
      const enc = m.state === 'enclosed' ? world.builder.enclosures.get(m.enclosureId) : null;
      // a habitat version of the animations if there is one ("kraken_water": swimming in its pool)
      // (by habitat family: the kraken swims in the lagoon, the reef and the abyss alike)
      const habitatAnim = enc && `${m.speciesId}_${HABITAT_FAMILY[enc.habitat]}`;
      const anim = animated && habitatAnim && hasAnimation(this, habitatAnim) ? habitatAnim : m.speciesId;
      const fx = animated ? monsterFx(m.speciesId) : {};
      let sheetKind = null;
      if (enc) {
        ({ x, y } = this.wanderInEnclosure(m, entry, enc, dt));
        // under the basket of a feeding show, it wiggles its tentacles until it catches it (again if a stroll
        // or a turn cut it short)
        const show = this.feedShows.get(m.id);
        const wiggle = animated && show?.pose.wiggle && this.animDuration(anim, 'wiggle');
        if (wiggle && entry.actionQueue?.[0]?.kind !== 'wiggle' && FEEDING_PHASES.feedAt - show.t > 0.4) {
          entry.actionQueue = [{ kind: 'wiggle', total: wiggle, left: wiggle }];
          entry.actionProgress = 0;
        }
      } else {
        entry.w = null;
      }
      // turn toward the walking direction (tile-space movement since last frame)
      const mdx = x - (entry.lastTX ?? x), mdy = y - (entry.lastTY ?? y);
      entry.lastTX = x;
      entry.lastTY = y;
      const moving = Math.hypot(mdx, mdy) > 0.0015;
      if (moving) entry.walkUntil = time + 250; // short grace so tiny stops don't flicker to idle
      if (moving) entry.dir = directionIndex(mdx, mdy);
      if (animated) {
        const walking = time < (entry.walkUntil || 0);
        let kind = walking ? (m.state === 'escaped' && hasFlyAnimation(this, m.speciesId) ? 'fly' : 'walk') : 'idle';
        if (walking && ((m.state === 'escaped' && fx.escapedMove) || entry.running)) kind = fx.escapedMove ?? 'run';
        if (walking) {
          entry.actionQueue = null;
          entry.escKind = null;
        } else if (m.shelter && entry.atShelter) {
          // in its shelter, facing out: asleep at the entrance (or just resting), or hidden inside
          entry.dir = 0;
          kind = m.shelter === 'entrance' && this.anims.exists(`${anim}-sleep-d0`) ? 'sleep' : 'idle';
          entry.actionQueue = null;
        } else if (m.state === 'escaped' && fx.escapedKinds) {
          // each time it stops while escaped, it picks one of its threatening moves
          entry.escKind ??= fx.escapedKinds[Math.floor(Math.random() * fx.escapedKinds.length)];
          kind = entry.escKind;
          entry.actionQueue = null;
        } else if (m.state === 'escaped' && hasThreatAnimation(this, m.speciesId)) {
          kind = 'threat';
          entry.actionQueue = null;
        } else kind = this.pickIdleAction(anim, entry, dt, m) || kind;
        // the breath of fire is drawn by the 3D view over the idle animation (src/render/firebreath.js)
        entry.fireBreath = kind === 'firebreath' ? entry.actionProgress ?? 0 : null;
        // standing perfectly still: the idle pose, frozen
        sheetKind = kind === 'statue' || kind === 'firebreath' ? 'idle' : kind;
        const key = `${anim}-${sheetKind}-d${entry.dir}`;
        const cur = entry.sprite.anims.currentAnim;
        if (!cur || cur.key !== key) {
          // keep the stride going when only the direction changes
          const sameKind = cur && cur.key.includes(`-${kind}-`);
          entry.sprite.play({ key, startFrame: sameKind ? entry.sprite.anims.currentFrame.index - 1 : 0 });
        }
        entry.sprite.anims.timeScale = kind === 'statue' ? 0.0001 : world.speed || 0.0001;
      }
      // hidden in its shelter: it fades into the dark
      const hidden = m.shelter === 'inside' && entry.atShelter ? 0 : 1;
      const k0 = Number.isFinite(entry.hideK) ? entry.hideK : 1;
      entry.hideK = Math.max(0, Math.min(1, k0 + (hidden - k0) * (1 - Math.exp(-dtReal * 4))));
      if ((fx.heavy || fx.cold) && sheetKind) this.animationEvents(entry, anim, sheetKind, { x, y }, enc);
      entry.bubbleKey = m.state === 'escaped' ? 'bubble-scared' : null;
    }

    for (const v of world.visitors) {
      alive.add(v.id);
      const entry = this.entry(v.id, 'visitor', `visitor-${v.variant}`);
      // happy in front of a monster: wave once, then just watch
      entry.watchT = v.state === 'watching' ? (entry.watchT ?? 0) + dt : null;
      const still = v.state === 'watching' && v.mood === 'happy' && entry.watchT < WAVE_SECONDS ? 'wave' : 'idle';
      this.animatePerson(entry, visitorLook(v), v.pos, time, v.state === 'fleeing' ? 'run' : 'walk', still);
      let bubble = null;
      if (v.mood !== 'happy') bubble = `bubble-${v.mood}`;
      else if (v.state === 'watching') bubble = 'bubble-happy';
      entry.bubbleKey = bubble;
    }

    for (const k of world.keepers) {
      alive.add(k.id);
      const entry = this.entry(k.id, 'keeper', 'keeper');
      this.animatePerson(entry, 'person-keeper', k.pos, time, k.state === 'chasing' ? 'run' : 'walk', 'idle');
    }

    for (const [id, entry] of this.entitySprites) {
      if (alive.has(id)) continue;
      entry.sprite.destroy();
      this.entitySprites.delete(id);
    }
  }

  // A visitor or keeper: the animation `look` ("person-visitor3") plays `moving` while it moves, `still` when
  // it stands, in the direction of the path (4 directions).
  animatePerson(entry, look, pos, time, moving, still) {
    const dx = pos.x - (entry.lastTX ?? pos.x), dy = pos.y - (entry.lastTY ?? pos.y);
    entry.lastTX = pos.x;
    entry.lastTY = pos.y;
    if (!hasPerson(this, look)) return;
    if (Math.hypot(dx, dy) > 0.001) {
      entry.walkUntil = time + 200; // short grace so tiny stops don't flicker to idle
      entry.dir = personDirection(dx, dy);
    }
    const kind = time < (entry.walkUntil || 0) ? moving : still;
    const key = `${look}-${this.anims.exists(`${look}-${kind}-d0`) ? kind : 'idle'}-d${entry.dir}`;
    const cur = entry.sprite.anims.currentAnim;
    if (!cur || cur.key !== key) {
      const sameKind = cur && cur.key.slice(0, -3) === key.slice(0, -3);
      entry.sprite.play({ key, startFrame: sameKind ? entry.sprite.anims.currentFrame.index - 1 : 0 });
    }
    entry.sprite.anims.timeScale = this.world.speed || 0.0001;
  }

  entry(id, kind, texture) {
    let e = this.entitySprites.get(id);
    if (!e) {
      const sprite = this.add.sprite(0, 0, texture).setVisible(false);
      e = { sprite, bubbleKey: null, kind, dir: 0 };
      this.entitySprites.set(id, e);
    }
    return e;
  }

  // ---- tools, by tile ---------------------------------------------------
  // Used by the 3D view (src/render3d/park3d.js), which finds the tile under the pointer.
  // toolMove and toolUp return the tiles of the placement preview: [{ tx, ty, ok }].

  // left button pressed on a tile
  toolDown(tile) {
    // something that can be turned: put where pressed, turned toward where the pointer is dragged (see toolMove)
    if (GameScene.ROTATABLE.has(this.tool.type)) this.orient = { at: tile, rot: null };
    if (this.tool.type === 'enclosure' || this.tool.type === 'demolish') this.dragStart = tile;
    if (this.tool.type === 'path') this.pathStart = tile; // a straight path, laid when let go
    if (this.tool.type === 'bridge') this.bridgeTrace = [{ tx: tile.tx, ty: tile.ty }]; // drawn tile by tile
    if (this.tool.type === 'trainTrack') this.trackTrace = this.trackStart(tile); // drawn tile by tile, from its end
  }

  // pointer over a tile (`leftDown`: the left button is held). The start of a path being dragged is kept
  // until the button is let go (toolUp) or the drag called off (toolCancel): the 3D view also calls this
  // right after toolDown, with leftDown false.
  toolMove(tile, leftDown) {
    if (this.tool.type === 'bridge' && leftDown && this.bridgeTrace) this.bridgeTrace = traceToward(this.bridgeTrace, tile);
    if (this.tool.type === 'trainTrack' && leftDown && this.trackTrace) this.trackTrace = traceToward(this.trackTrace, tile);
    if (this.orient && leftDown) {
      // dragged off the tile pressed: it faces that way (the side the pointer is on, up, down, left or right)
      const dx = tile.tx - this.orient.at.tx, dy = tile.ty - this.orient.at.ty;
      if (dx || dy) this.orient.rot = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 3 : 1) : dy > 0 ? 0 : 2;
      return this.ghostCells(this.orient.at);
    }
    return this.ghostCells(tile);
  }

  // the tool's drag was let go (no click): forget its start
  toolCancel() {
    this.orient = null;
    this.dragStart = null;
    this.pathStart = null;
    this.bridgeTrace = null;
    this.trackTrace = null;
    this.ui.hint(null);
  }

  // left button released (a click); `hit`: what the 3D view found under the pointer (see selectAt)
  toolUp(tile, hit) {
    const o = this.orient;
    this.orient = null;
    // what it builds or demolishes can be taken back (Ctrl+Z)
    const click = (at) => (this.tool.type === 'select' ? this.handleClick(at, hit) : this.undo.record(() => this.handleClick(at, hit)));
    if (o) {
      // placed where it was pressed; a turn chosen by dragging is kept for the next ones (like R)
      if (o.rot != null) this.tool.rot = o.rot;
      return click(o.at);
    }
    return click(tile);
  }

  // Takes back the last construction or demolition (Ctrl+Z, the Undo button); false when there is none.
  undoLast() {
    this.toolCancel();
    if (!this.undo.undo()) {
      this.ui.error('nothingToUndo');
      return false;
    }
    this.ui.select(null); // (what was selected may be gone)
    this.ui.toast(tr('undo.done'), 'good');
    return true;
  }

  // The tiles of the demolition rectangle dragged from `start` to `end`.
  demolishRect(start, end) {
    const x0 = Math.min(start.tx, end.tx), x1 = Math.max(start.tx, end.tx);
    const y0 = Math.min(start.ty, end.ty), y1 = Math.max(start.ty, end.ty);
    const cells = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (this.world.grid.inBounds(x, y)) cells.push({ tx: x, ty: y });
    return cells;
  }

  // Something to demolish on this tile (the tile itself, or something standing on it).
  hasSomething(tx, ty) {
    const t = this.world.grid.getTile(tx, ty);
    return !!t && (!!t.occupant || t.ground === 'path' || !!t.track || !!t.bridge || !!t.platform || isOnParking(this.world.parking, tx, ty));
  }

  report(result) {
    if (!result.ok) this.ui.error(result.reason);
    return result;
  }

  // Lays the straight path previewed while dragging (src/render/pathline.js), on release, 1 to 3 tiles wide.
  // Tiles that are already paths are skipped; only the first refusal is reported.
  placePathLine(start, end) {
    let reported = false;
    for (const c of widePath(start, end, this.tool.width ?? 1)) {
      if (this.world.grid.isPath(c.tx, c.ty)) continue;
      const r = this.world.builder.placePath(c.tx, c.ty);
      if (!r.ok && !reported && r.reason !== 'outOfBounds') {
        this.report(r);
        reported = true;
      }
    }
  }

  handleClick(tile, hit) {
    const { world } = this;
    const b = world.builder;
    switch (this.tool.type) {
      case 'path':
        // underground mode (src/sim/tunnel.js): a tunnel under a basin instead of a path
        if (this.pathStart && this.tool.under) this.report(b.placeTunnel(this.pathStart, tile));
        else if (this.pathStart) this.placePathLine(this.pathStart, tile);
        this.pathStart = null;
        this.ui.hint(null);
        break;
      case 'bridge':
        if (this.bridgeTrace) this.report(b.placeBridge(traceToward(this.bridgeTrace, tile)));
        this.bridgeTrace = null;
        this.ui.hint(null);
        break;
      case 'enclosure': {
        if (this.dragStart) this.report(b.placeEnclosure(this.dragStart.tx, this.dragStart.ty, tile.tx, tile.ty, this.tool.habitat));
        this.dragStart = null;
        break;
      }
      case 'decor':
        this.report(b.placeDecor(tile.tx, tile.ty, this.tool.decor, this.tool.rot));
        break;
      case 'shelter':
        this.report(b.placeShelter(tile.tx, tile.ty, this.tool.rot ?? 0));
        break;
      case 'zipline': {
        // two clicks: the tower's tile, then the platform's (src/sim/zipline.js); nothing is built nor paid until
        // the second one is valid, and an invalid one keeps the tower where it is
        if (!this.ziplineStart) {
          if (!world.grid.inBounds(tile.tx, tile.ty)) break;
          if (!world.grid.isFree(tile.tx, tile.ty)) { this.ui.error('occupied'); break; }
          this.ziplineStart = { tx: tile.tx, ty: tile.ty };
          break;
        }
        const r = this.report(b.placeZipline(this.ziplineStart, tile));
        if (r.ok) {
          this.ziplineStart = null;
          this.ui.setTool({ type: 'select' });
          this.ui.select({ kind: 'zipline', id: r.id });
        }
        break;
      }
      case 'trainStation': {
        // the Petit Train's station (src/sim/train-track.js stationLayout); then on to its track
        const r = this.report(b.placeStation(tile.tx, tile.ty, this.placeTurns(tile)));
        if (r.ok) {
          this.ui.toast(tr('train.stationPlaced'), 'good');
          this.ui.setTool({ type: 'trainTrack' });
        }
        break;
      }
      case 'trainTrack': {
        // the stretch dragged from the free end of the track, laid (and paid) when let go
        const train = this.theTrain();
        const trace = this.trackTrace ? traceToward(this.trackTrace, tile) : null;
        this.trackTrace = null;
        if (!train) {
          this.ui.error('noStation');
          break;
        }
        if (!trace || (!this.newTrackTiles(train, trace) && !isClosed(train))) break;
        const r = this.report(b.extendTrack(train.id, trace));
        if (r.ok && isClosed(train)) {
          // the loop is closed: the circuit's card, with its state
          this.ui.toast(tr('train.loopClosed'), 'good');
          this.ui.setTool({ type: 'select' });
          this.ui.select({ kind: 'train', id: train.id });
        }
        break;
      }
      case 'trainViewpoint':
        this.report(b.placeViewpoint(tile.tx, tile.ty));
        break;
      case 'feedingPlatform':
        // the kraken feeding platform (src/sim/feeding.js), anchored on the clicked tile
        this.report(b.placeBuilding('feedingPlatform', tile.tx, tile.ty, { rot: this.placeTurns(tile) }));
        break;
      case 'labyrinth':
        // the minotaur's labyrinth (src/sim/labyrinth.js), anchored on the clicked tile
        this.report(b.placeBuilding('labyrinth', tile.tx, tile.ty, { rot: this.placeTurns(tile) }));
        break;
      case 'minigolf':
        // the mini-golf of the monsters (src/sim/minigolf.js), anchored on the clicked tile
        this.report(b.placeBuilding('minigolf', tile.tx, tile.ty, { rot: this.placeTurns(tile) }));
        break;
      case 'veillee':
        // the Veillée des légendes (src/sim/veillee.js), anchored on the clicked tile
        this.report(b.placeBuilding('veillee', tile.tx, tile.ty, { rot: this.placeTurns(tile) }));
        break;
      case 'toilets':
      case 'refuge':
      case 'firstAid':
      case 'banquet':
        // the toilets, the rain shelter, the first-aid post, the banquet (src/sim/toilets.js, refuge.js, firstaid.js,
        // banquet.js), anchored on the clicked tile
        this.report(b.placeBuilding(this.tool.type, tile.tx, tile.ty, { rot: this.placeTurns(tile) }));
        break;
      case 'fountain':
      case 'parkMap':
      case 'decoration':
      case 'snack':
      case 'souvenir':
      case 'atm':
      case 'lectern':
        this.report(b.placeBuilding(this.tool.type, tile.tx, tile.ty, { variant: this.tool.variant, look: this.tool.look, rot: this.placeTurns(tile) }));
        break;
      case 'assignKeeper': {
        // the keeper chosen in the Staff menu looks after the clicked enclosure
        const enclosureId = world.grid.getTile(tile.tx, tile.ty)?.occupant;
        if (!b.enclosures.has(enclosureId)) {
          this.ui.error('pickEnclosure');
          break;
        }
        if (this.report(world.assignKeeper(this.tool.keeperId, enclosureId)).ok) {
          this.ui.setTool({ type: 'select' });
          this.ui.select({ kind: 'staff' });
        }
        break;
      }
      case 'demolish': {
        const area = this.dragStart ? this.demolishRect(this.dragStart, tile) : [tile];
        this.dragStart = null;
        if (area.length === 1) {
          if (isOnParking(world.parking, tile.tx, tile.ty)) this.report(world.demolishParking());
          else this.report(b.demolish(tile.tx, tile.ty));
          break;
        }
        // a rectangle dragged: everything in it, tile by tile; a refusal is told only when nothing could go
        let done = 0, refused = null;
        for (const c of area) {
          if (!this.hasSomething(c.tx, c.ty)) continue;
          const r = isOnParking(world.parking, c.tx, c.ty) ? world.demolishParking() : b.demolish(c.tx, c.ty);
          if (r.ok) done++;
          else if (r.reason !== 'nothing') refused ??= r;
        }
        if (!done && refused) this.report(refused);
        this.ui.hint(null);
        break;
      }
      case 'parking':
        if (this.report(world.placeParking(parkingX(tile))).ok) {
          this.ui.setTool({ type: 'select' });
          this.ui.select({ kind: 'parking' });
        }
        break;
      case 'placeMonster': {
        const t = world.grid.getTile(tile.tx, tile.ty);
        const enc = t && t.occupant && b.enclosures.get(t.occupant);
        if (!enc) {
          this.ui.error('wrongHabitat');
          break;
        }
        if (this.report(world.placeStoredMonster(this.tool.monsterId, enc.id)).ok) {
          this.ui.setTool({ type: 'select' });
          this.ui.select({ kind: 'monster', id: this.tool.monsterId });
        }
        break;
      }
      case 'select':
        this.selectAt(tile, hit);
        break;
      default:
        break;
    }
    return this.ghostCells(tile);
  }

  // `hit`: what the 3D view found under the pointer: { entity: { id, kind } | null, buildingId | null }.
  selectAt(tile, hit = { entity: null, buildingId: null }) {
    const { world } = this;
    // people and monsters first (escaped monsters are clickable to catch them)
    const best = hit.entity;
    if (best && best.kind === 'monster') {
      const m = world.monsters.get(best.id);
      if (m && m.state === 'escaped') {
        world.catchMonster(m.id);
        this.ui.onEvent({ type: 'caught', speciesId: m.speciesId });
        return;
      }
      this.ui.select({ kind: 'monster', id: best.id });
      return;
    }
    if (best && (best.kind === 'visitor' || best.kind === 'keeper')) {
      this.ui.select({ kind: best.kind, id: best.id });
      return;
    }
    // a zipline: its tower, cable or platform
    const zip = hit.buildingId && world.builder.ziplines.get(hit.buildingId);
    if (zip) {
      this.ui.select({ kind: 'zipline', id: zip.id });
      return;
    }
    // the Petit Train: its station (its track: by the tile, below)
    if (hit.buildingId && world.builder.trains.has(hit.buildingId)) {
      this.ui.select({ kind: 'train', id: hit.buildingId });
      return;
    }
    if (hit.buildingId) {
      const bld = world.builder.buildings.get(hit.buildingId);
      if (bld) {
        this.ui.select({ kind: 'building', id: bld.id, type: bld.type });
        return;
      }
    }
    // the car park (outside the park, in front of the entrance)
    if (isOnParking(world.parking, tile.tx, tile.ty)) {
      this.ui.select({ kind: 'parking' });
      return;
    }
    const t = world.grid.getTile(tile.tx, tile.ty);
    // a tile of the station or of the track (a level crossing too)
    const train = t && world.builder.trainAt(tile.tx, tile.ty);
    if (train) {
      this.ui.select({ kind: 'train', id: train.id });
      return;
    }
    if (!t || !t.occupant) {
      this.ui.select(null);
      return;
    }
    const enc = world.builder.enclosures.get(t.occupant);
    if (enc) {
      this.ui.select({ kind: 'enclosure', id: enc.id });
      return;
    }
    if (world.builder.ziplines.has(t.occupant)) {
      this.ui.select({ kind: 'zipline', id: t.occupant });
      return;
    }
    const bld = world.builder.buildings.get(t.occupant);
    if (bld) this.ui.select({ kind: 'building', id: bld.id, type: bld.type });
  }

  // ---- orientation of what is placed (src/sim/facing.js): R or the "Tourner" button turns it a quarter turn

  // Tools whose thing can be turned.
  static ROTATABLE = new Set(['snack', 'souvenir', 'decoration', 'decor', 'shelter', 'lectern', 'atm', 'feedingPlatform', 'labyrinth', 'minigolf', 'veillee', 'trainStation', 'toilets', 'refuge', 'fountain', 'parkMap', 'firstAid', 'banquet']);

  // The turn it will be placed with on this tile: the one chosen, else as it comes (a stand faces the path,
  // a shelter's mouth +y; a decoration has none: null, as it comes).
  placeTurns(tile) {
    if (this.orient?.rot != null) return this.orient.rot;
    if (this.tool.rot != null) return this.tool.rot;
    // the feeding platform: the way that fits the basin and the path there (src/sim/feeding.js)
    if (this.tool.type === 'feedingPlatform') return (tile && autoPlatformRot(this.world.builder, tile.tx, tile.ty)) ?? 0;
    // the labyrinth: the first way whose entrance and exit both find a path there (src/sim/labyrinth.js)
    if (this.tool.type === 'labyrinth') return tile ? autoLabyrinthRot(this.world.builder, tile.tx, tile.ty) : 0;
    // the mini-golf: the same, its window and its exit on a path (src/sim/minigolf.js)
    if (this.tool.type === 'minigolf') return tile ? autoMinigolfRot(this.world.builder, tile.tx, tile.ty) : 0;
    // the Veillée des légendes: the same, its path's way in on a path (src/sim/veillee.js)
    if (this.tool.type === 'veillee') return tile ? autoVeilleeRot(this.world.builder, tile.tx, tile.ty) : 0;
    // the toilets, the rain shelter: the same (src/sim/toilets.js, refuge.js)
    if (this.tool.type === 'toilets') return tile ? autoToiletsRot(this.world.builder, tile.tx, tile.ty) : 0;
    if (this.tool.type === 'refuge') return tile ? autoRefugeRot(this.world.builder, tile.tx, tile.ty) : 0;
    if (this.tool.type === 'firstAid') return tile ? autoFirstAidRot(this.world.builder, tile.tx, tile.ty) : 0;
    if (this.tool.type === 'banquet') return tile ? autoBanquetRot(this.world.builder, tile.tx, tile.ty) : 0;
    // the train's station: the first way it can go there (its entrance on a path), else as it comes
    if (this.tool.type === 'trainStation') {
      return (tile && [0, 1, 2, 3].find((q) => this.world.builder.checkStation(tile.tx, tile.ty, q).ok)) ?? 0;
    }
    // the cash machine, a lectern, a bench... on a path: its back to the edge it stands at (src/sim/pathfurniture.js)
    if (tile && goesOnPath(this.tool.type, this.tool.look) && this.world.grid.isPath(tile.tx, tile.ty)) return pathFacing(this.world.builder, this.tool.type, tile.tx, tile.ty);
    if (['snack', 'souvenir', 'lectern', 'fountain', 'parkMap'].includes(this.tool.type)) return tile ? faceToPath(this.world.grid, tile.tx, tile.ty, tile.tx, tile.ty) : 0;
    if (this.tool.type === 'shelter') return 0;
    return null;
  }

  // The turn after a quarter turn more (from the one it would have on the last pointed tile).
  nextTurns() {
    return ((this.placeTurns(this.lastTile) ?? 0) + 1) % 4;
  }

  // The price of the path or enclosure being dragged, in the hint (red when too expensive).
  showCost(text, cost) {
    this.ui.hint(text, !this.world.wallet.canAfford(cost));
  }

  // The tiles of the placement preview (green `ok`: the tool can be used there), drawn by the 3D view;
  // `cells.arrow`: where the thing will face ({ x, y, q, size }: centre in tiles, quarter turns, tiles across).
  ghostCells(tile) {
    this.lastTile = tile;
    const cells = this.ghostTiles(tile);
    if (GameScene.ROTATABLE.has(this.tool.type) && this.world.grid.inBounds(tile.tx, tile.ty)) {
      const q = this.placeTurns(tile);
      const n = this.tool.type === 'shelter' ? BALANCE.shelterSize : 1;
      const big = ['feedingPlatform', 'labyrinth', 'minigolf', 'veillee', 'trainStation', 'toilets', 'refuge', 'firstAid', 'banquet'].includes(this.tool.type);
      if (q != null && !big) cells.arrow = { x: tile.tx + (n - 1) / 2, y: tile.ty + (n - 1) / 2, q, size: n };
      cells.preview = this.previewOf(tile, q, cells);
    }
    return cells;
  }

  // The zipline being placed: before the first click, its tower on the pointed tile; then the tower where it was
  // clicked, the platform on the pointed tile, the cable between them and the tower's height worked out again,
  // green (or red with the reason, its faulty tiles red). `cells.zipline`: what the 3D view draws.
  ziplineGhost(tile, cells) {
    const { grid, builder } = this.world;
    const diamondAt = (tx, ty, ok) => { if (grid.inBounds(tx, ty)) cells.push({ tx, ty, ok }); };
    if (!this.ziplineStart) {
      // (no platform yet: the tower turned toward +x)
      const g = ziplineGeometry(tile, { tx: tile.tx + 8, ty: tile.ty }, 0, groundAltitude(builder, tile.tx, tile.ty), 0);
      const ok = g.towerTiles.every((c) => grid.isFree(c.tx, c.ty));
      for (const c of g.towerTiles) diamondAt(c.tx, c.ty, ok && grid.isFree(c.tx, c.ty));
      cells.zipline = { geometry: g, ok, towerOnly: true };
      this.ui.hint(tr('zipline.hintStart'));
      return cells;
    }
    const r = checkZipline(builder, this.ziplineStart, tile);
    const g = r.geometry;
    const mine = new Set([...g.towerTiles, ...g.platformTiles].map((c) => `${c.tx},${c.ty}`));
    for (const c of [...g.towerTiles, ...g.platformTiles]) diamondAt(c.tx, c.ty, r.ok);
    for (const c of r.bad) if (!mine.has(`${c.tx},${c.ty}`)) diamondAt(c.tx, c.ty, false);
    cells.zipline = { geometry: g, ok: r.ok, ride: r.ride };
    const m1 = (x) => x.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    const info = tr('zipline.info', {
      h: m1(g.A.h - g.groundStart), d: m1(g.dist), p: Math.round(g.slope * 100),
    });
    if (r.ok) this.showCost(`${info} · ${tr('tool.price', { n: fmtCost(r.price) })} · ${tr('zipline.hintEnd')}`, r.price);
    else this.ui.hint(`${tr(`error.${r.reason}`)} · ${info}`, true);
    return cells;
  }

  // ---- the Petit Train (src/sim/train.js, train-track.js)

  // The circuit (one in V1), or null before its station is placed.
  theTrain() {
    return this.world.builder.trains.values().next().value ?? null;
  }

  // Where the track goes on from: its last tile, or (none laid yet) the station's exit, itself the first new tile.
  trackEnd(train) {
    return train.tiles[train.tiles.length - 1] ?? stationLayout(train.station).exit;
  }

  // The start of a stretch pressed on `tile`: from the free end when pressed next to it (else as pressed, and the
  // preview says why it cannot start there).
  trackStart(tile) {
    const at = { tx: tile.tx, ty: tile.ty };
    const train = this.theTrain();
    if (!train) return [at];
    const end = this.trackEnd(train);
    if (Math.abs(end.tx - at.tx) + Math.abs(end.ty - at.ty) === 1) return [{ tx: end.tx, ty: end.ty }, at];
    return [at];
  }

  // How many tiles of `trace` would be laid (and paid): not the end already laid it starts from.
  newTrackTiles(train, trace) {
    const last = train.tiles[train.tiles.length - 1];
    return last && trace.length && trace[0].tx === last.tx && trace[0].ty === last.ty ? trace.length - 1 : trace.length;
  }

  // The track tool: before pressing, the free end to drag from (green), or the tiles that block a closed loop (red);
  // while dragging, the stretch, green with its price, or its faulty tile red with the reason.
  trackGhost(tile, cells) {
    const { grid, builder } = this.world;
    const diamondAt = (tx, ty, ok) => { if (grid.inBounds(tx, ty)) cells.push({ tx, ty, ok }); };
    const train = this.theTrain();
    if (!train) {
      diamondAt(tile.tx, tile.ty, false);
      this.ui.hint(tr('error.noStation'), true);
      return cells;
    }
    if (isClosed(train)) {
      for (const c of train.bad ?? []) diamondAt(c.tx, c.ty, false);
      this.ui.hint(tr('error.trackClosed'), true);
      return cells;
    }
    if (!this.trackTrace) {
      const end = this.trackEnd(train);
      diamondAt(end.tx, end.ty, true);
      this.ui.hint(tr('train.trackHint'));
      return cells;
    }
    const trace = this.trackTrace;
    const r = checkTrace(grid, builder, train, trace);
    for (const c of trace) diamondAt(c.tx, c.ty, r.ok || !(r.bad && r.bad.tx === c.tx && r.bad.ty === c.ty));
    if (!r.ok) {
      this.ui.hint(tr(`error.${r.reason}`), true);
      return cells;
    }
    const n = this.newTrackTiles(train, trace), cost = n * BALANCE.trainTrackCost;
    const entry = stationLayout(train.station).entry, last = trace[trace.length - 1];
    const closes = last.tx === entry.tx && last.ty === entry.ty;
    this.showCost(`${tr('cost.trainTrack', { n, cost: fmtCost(cost) })}${closes ? ` · ${tr('train.closes')}` : ''}`, cost);
    return cells;
  }

  // The station tool: its 4 x 3 tiles and its entrance tile (on a path), green, or red where they cannot go.
  stationGhost(tile, cells) {
    const { grid, builder } = this.world;
    const diamondAt = (tx, ty, ok) => { if (grid.inBounds(tx, ty)) cells.push({ tx, ty, ok }); };
    const rot = this.placeTurns(tile);
    const r = builder.checkStation(tile.tx, tile.ty, rot);
    const st = stationLayout({ x0: tile.tx, y0: tile.ty, rot });
    const bad = new Set(r.bad.map((c) => `${c.tx},${c.ty}`));
    const all = r.reason === 'hasStation';
    for (const c of [...st.tiles, st.access]) diamondAt(c.tx, c.ty, !all && !bad.has(`${c.tx},${c.ty}`));
    const price = BALANCE.trainStationCost;
    if (r.ok) this.showCost(`${tr('train.stationHint')} · ${tr('tool.price', { n: fmtCost(price) })}`, price);
    else this.ui.hint(tr(`error.${r.reason}`), true);
    return cells;
  }

  // The bulldozer over the Petit Train: the station takes the whole circuit with it, a track tile the track from it
  // to its end (with the observation points on it): those tiles red, how many in the hint, with what is paid back.
  demolishTrainGhost(tile, cells) {
    const { grid, builder } = this.world;
    const train = builder.trainAt(tile.tx, tile.ty);
    const back = (n) => fmtCost(n * BALANCE.demolishRefund);
    const pointsOn = (tiles) => train.viewpoints.filter((v) => tiles.some((c) => c.tx === v.tx && c.ty === v.ty));
    const priceOf = (tiles) => tiles.length * BALANCE.trainTrackCost + pointsOn(tiles).reduce((n, v) => n + v.price, 0);
    let gone, text;
    if (grid.getTile(tile.tx, tile.ty).occupant === train.id) {
      gone = [...stationLayout(train.station).tiles, ...train.tiles];
      text = tr('train.demolishAll', { n: train.tiles.length, r: back(train.price + priceOf(train.tiles)) });
    } else {
      gone = train.tiles.slice(train.tiles.findIndex((c) => c.tx === tile.tx && c.ty === tile.ty));
      text = tr('train.demolishTrack', { n: gone.length, r: back(priceOf(gone)) });
    }
    for (const c of gone) if (grid.inBounds(c.tx, c.ty)) cells.push({ tx: c.tx, ty: c.ty, ok: false });
    this.ui.hint(atQuay(train) ? text : tr('error.trackBusy'), true);
    this.trainDemolishHint = true;
    return cells;
  }

  // What is being placed on `tile`, turned by q, as the builder would make it (the 3D view shows it see-through,
  // src/render3d/park-scene.js showPreview); null for what has no model of its own here (enclosure decorations,
  // shelters: their tiles and arrow only).
  previewOf(tile, q, cells) {
    const { type, look, variant } = this.tool;
    const ok = cells.length > 0 && cells.every((c) => c.ok);
    const one = { x0: tile.tx, y0: tile.ty, x1: tile.tx, y1: tile.ty };
    if (['snack', 'souvenir', 'atm', 'lectern', 'fountain', 'parkMap'].includes(type)) {
      const onPath = goesOnPath(type, look) && this.world.grid.isPath(tile.tx, tile.ty);
      return { type, ...one, rot: q ?? 0, look, variant, onPath, ok };
    }
    if (type === 'decoration' && look) {
      const onPath = goesOnPath(type, look) && this.world.grid.isPath(tile.tx, tile.ty);
      return { type, ...one, rot: q, look, onPath, ok };
    }
    if (type === 'feedingPlatform') {
      const c = checkPlatform(this.world.builder, tile.tx, tile.ty, q ?? 0);
      return { type, ...platformLayout(tile.tx, tile.ty, q ?? 0).rect, rot: q ?? 0, inWater: !!c.inWater, ok };
    }
    if (type === 'labyrinth') return { type, ...labyrinthLayout(tile.tx, tile.ty, q ?? 0).rect, rot: q ?? 0, ok };
    if (type === 'minigolf') return { type, ...minigolfLayout(tile.tx, tile.ty, q ?? 0).rect, rot: q ?? 0, ok };
    if (type === 'veillee') return { type, ...veilleeLayout(tile.tx, tile.ty, q ?? 0).rect, rot: q ?? 0, ok };
    if (type === 'toilets') return { type, ...toiletsLayout(tile.tx, tile.ty, q ?? 0).rect, rot: q ?? 0, ok };
    if (type === 'refuge') return { type, ...refugeLayout(tile.tx, tile.ty, q ?? 0).rect, rot: q ?? 0, ok };
    if (type === 'firstAid') return { type, ...firstAidLayout(tile.tx, tile.ty, q ?? 0).rect, rot: q ?? 0, ok };
    if (type === 'banquet') return { type, ...banquetLayout(tile.tx, tile.ty, q ?? 0).rect, rot: q ?? 0, ok };
    if (type === 'trainStation') return { type, x0: tile.tx, y0: tile.ty, rot: q ?? 0, ok };
    // in an enclosure: a decoration (rocks, trees…) or a shelter, seen as it will be
    const enc = this.world.builder.enclosures.get(this.world.grid.getTile(tile.tx, tile.ty)?.occupant);
    if (type === 'decor') return { type: 'enclosureDecor', tx: tile.tx, ty: tile.ty, rot: q, decor: this.tool.decor, habitat: this.tool.habitat, ok };
    if (type === 'shelter') {
      return { type, tx: tile.tx, ty: tile.ty, rot: q ?? 0, family: this.tool.family, n: BALANCE.shelterSize, habitat: enc?.habitat ?? null, ok };
    }
    return null;
  }

  ghostTiles(tile) {
    const cells = [];
    const { grid } = this.world;
    const type = this.tool.type;
    // (nothing to preview while choosing in a menu: Path, Furniture, Snack, Activities...)
    if (type === 'select' || type.startsWith('pick')) return cells;
    const diamondAt = (tx, ty, ok) => cells.push({ tx, ty, ok });
    if (type === 'parking') {
      const x0 = parkingX(tile), ok = canPlaceParking(this.world, x0).ok;
      for (const c of parkingTiles(x0, parkingRow(grid))) diamondAt(c.tx, c.ty, ok);
      return cells;
    }
    if (type === 'demolish' && isOnParking(this.world.parking, tile.tx, tile.ty)) {
      for (const c of parkingTiles(this.world.parking.x0, this.world.parking.y0)) diamondAt(c.tx, c.ty, false);
      return cells;
    }
    if (type === 'enclosure' && this.dragStart) {
      const x0 = Math.min(this.dragStart.tx, tile.tx), x1 = Math.max(this.dragStart.tx, tile.tx);
      const y0 = Math.min(this.dragStart.ty, tile.ty), y1 = Math.max(this.dragStart.ty, tile.ty);
      let ok = x1 > x0 && y1 > y0;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!grid.isFree(x, y)) ok = false;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (grid.inBounds(x, y)) diamondAt(x, y, ok);
      const cost = enclosurePrice(this.dragStart.tx, this.dragStart.ty, tile.tx, tile.ty);
      this.showCost(tr('cost.enclosure', { w: x1 - x0 + 1, h: y1 - y0 + 1, cost: fmtCost(cost) }), cost);
      return cells;
    }
    if (type === 'bridge') {
      // the bridge being drawn: green, or its faulty tiles in red with the reason
      if (!this.bridgeTrace) {
        if (grid.inBounds(tile.tx, tile.ty)) diamondAt(tile.tx, tile.ty, grid.isWalkable(tile.tx, tile.ty) || grid.isFree(tile.tx, tile.ty));
        this.ui.hint(tr('tool.bridgeHint'));
        return cells;
      }
      const r = checkBridge(grid, this.world.builder, this.bridgeTrace);
      const bad = new Set((r.bad ?? []).map((c) => `${c.tx},${c.ty}`));
      for (const c of this.bridgeTrace) diamondAt(c.tx, c.ty, r.ok || (!bad.has(`${c.tx},${c.ty}`) && bad.size > 0));
      if (r.ok) this.showCost(tr('cost.bridge', { n: r.deck.length, cost: fmtCost(r.cost) }), r.cost);
      else this.ui.hint(tr(`error.${r.reason}`), true);
      return cells;
    }
    if (type === 'path' && this.tool.under) {
      // underground mode: the tunnel being dragged, blue (bad tiles red) with its price, or the reason
      cells.under = true;
      if (!this.pathStart) {
        if (grid.inBounds(tile.tx, tile.ty)) diamondAt(tile.tx, tile.ty, grid.isWalkable(tile.tx, tile.ty) || grid.isFree(tile.tx, tile.ty));
        this.ui.hint(tr('tool.tunnelHint'));
        return cells;
      }
      const r = checkTunnel(grid, this.world.builder, this.pathStart, tile);
      const bad = new Set((r.bad ?? []).map((c) => `${c.tx},${c.ty}`));
      for (const c of r.line) if (grid.inBounds(c.tx, c.ty)) diamondAt(c.tx, c.ty, r.ok || (bad.size > 0 && !bad.has(`${c.tx},${c.ty}`)));
      if (r.ok) this.showCost(tr('cost.tunnel', { n: r.tube.length, cost: fmtCost(r.cost) }), r.cost);
      else this.ui.hint(tr(`error.${r.reason}`), true);
      return cells;
    }
    if (type === 'path' && this.pathStart) {
      // preview of the straight path being dragged, with its price
      const line = widePath(this.pathStart, tile, this.tool.width ?? 1);
      for (const c of line) {
        if (!grid.inBounds(c.tx, c.ty) || grid.isPath(c.tx, c.ty)) continue;
        diamondAt(c.tx, c.ty, grid.isFree(c.tx, c.ty));
      }
      const { tiles, cost } = pathLineCost(line, (x, y) => !grid.isFree(x, y), BALANCE.pathCost);
      this.showCost(tr('cost.path', { n: tiles, cost: fmtCost(cost) }), cost);
      return cells;
    }
    if (type === 'zipline') return this.ziplineGhost(tile, cells);
    if (type === 'trainTrack') return this.trackGhost(tile, cells);
    if (!grid.inBounds(tile.tx, tile.ty)) return cells;
    if (type === 'feedingPlatform') {
      // its 4 x 2 tiles, green where it can go, else red with the reason (and the tiles at fault around it)
      const rot = this.placeTurns(tile);
      const r = checkPlatform(this.world.builder, tile.tx, tile.ty, rot);
      const mine = platformLayout(tile.tx, tile.ty, rot).tiles;
      for (const c of mine) if (grid.inBounds(c.tx, c.ty)) diamondAt(c.tx, c.ty, r.ok);
      for (const c of r.bad ?? []) {
        if (grid.inBounds(c.tx, c.ty) && !mine.some((t) => t.tx === c.tx && t.ty === c.ty)) diamondAt(c.tx, c.ty, false);
      }
      // (the reason shown while it cannot go, the tool's own hint back once it can)
      if (!r.ok) this.ui.hint(tr(`error.${r.reason}`), true);
      else if (this.platformHint) this.ui.hint(`${tr('feeding.hint')} · ${tr('tool.dragToTurn')}`);
      this.platformHint = !r.ok;
      return cells;
    }
    if (type === 'labyrinth') {
      // its 8 x 7 tiles, green where it can go, else red; the paths its entrance and exit need, green when there
      const rot = this.placeTurns(tile);
      const r = checkLabyrinth(this.world.builder, tile.tx, tile.ty, rot);
      const lay = labyrinthLayout(tile.tx, tile.ty, rot);
      const bad = new Set((r.bad ?? []).map((c) => `${c.tx},${c.ty}`));
      for (const c of lay.tiles) if (grid.inBounds(c.tx, c.ty)) diamondAt(c.tx, c.ty, !bad.has(`${c.tx},${c.ty}`));
      for (const f of [lay.footIn, lay.footOut]) if (grid.inBounds(f.tx, f.ty)) diamondAt(f.tx, f.ty, !bad.has(`${f.tx},${f.ty}`));
      if (!r.ok) this.ui.hint(tr(`error.${r.reason}`), true);
      else if (this.labyrinthHint) this.ui.hint(`${tr('labyrinth.hint')} · ${tr('tool.dragToTurn')}`);
      this.labyrinthHint = !r.ok;
      return cells;
    }
    if (type === 'minigolf') {
      // its 9 x 7 tiles, green where it can go, else red; the paths its window and its exit need, green when there
      const rot = this.placeTurns(tile);
      const r = checkMinigolf(this.world.builder, tile.tx, tile.ty, rot);
      const lay = minigolfLayout(tile.tx, tile.ty, rot);
      const bad = new Set((r.bad ?? []).map((c) => `${c.tx},${c.ty}`));
      for (const c of lay.tiles) if (grid.inBounds(c.tx, c.ty)) diamondAt(c.tx, c.ty, !bad.has(`${c.tx},${c.ty}`));
      for (const f of [lay.footIn, lay.footOut]) if (grid.inBounds(f.tx, f.ty)) diamondAt(f.tx, f.ty, !bad.has(`${f.tx},${f.ty}`));
      if (!r.ok) this.ui.hint(tr(`error.${r.reason}`), true);
      else if (this.minigolfHint) this.ui.hint(`${tr('minigolf.hint')} · ${tr('tool.dragToTurn')}`);
      this.minigolfHint = !r.ok;
      return cells;
    }
    if (type === 'veillee') {
      // its 5 x 5 tiles, green where it can go, else red; the path its way in needs, green when there
      const rot = this.placeTurns(tile);
      const r = checkVeillee(this.world.builder, tile.tx, tile.ty, rot);
      const lay = veilleeLayout(tile.tx, tile.ty, rot);
      const bad = new Set((r.bad ?? []).map((c) => `${c.tx},${c.ty}`));
      for (const c of [...lay.tiles, lay.foot]) if (grid.inBounds(c.tx, c.ty)) diamondAt(c.tx, c.ty, !bad.has(`${c.tx},${c.ty}`));
      if (!r.ok) this.ui.hint(tr(`error.${r.reason}`), true);
      else if (this.veilleeHint) this.ui.hint(`${tr('veillee.hint')} · ${tr('tool.dragToTurn')}`);
      this.veilleeHint = !r.ok;
      return cells;
    }
    const FOOTPRINTS = { toilets: [checkToilets, toiletsLayout], refuge: [checkRefuge, refugeLayout], firstAid: [checkFirstAid, firstAidLayout], banquet: [checkBanquet, banquetLayout] };
    if (FOOTPRINTS[type]) {
      // their tiles, green where they can go, else red; the path their way in needs, green when there
      const rot = this.placeTurns(tile);
      const [check, layout] = FOOTPRINTS[type];
      const r = check(this.world.builder, tile.tx, tile.ty, rot);
      const lay = layout(tile.tx, tile.ty, rot);
      const bad = new Set((r.bad ?? []).map((c) => `${c.tx},${c.ty}`));
      for (const c of [...lay.tiles, lay.foot]) if (grid.inBounds(c.tx, c.ty)) diamondAt(c.tx, c.ty, !bad.has(`${c.tx},${c.ty}`));
      if (!r.ok) this.ui.hint(tr(`error.${r.reason}`), true);
      else if (this.serviceHint) this.ui.hint(`${tr(`${type}.hint`)} · ${tr('tool.dragToTurn')}`);
      this.serviceHint = !r.ok;
      return cells;
    }
    if (type === 'trainStation') return this.stationGhost(tile, cells);
    if (type === 'trainViewpoint') {
      // on a straight of the track, against an enclosure
      const r = this.world.builder.checkViewpoint(tile.tx, tile.ty);
      diamondAt(tile.tx, tile.ty, r.ok);
      const price = BALANCE.trainViewpointCost;
      if (r.ok) this.showCost(`${tr('train.viewpointHint')} · ${tr('tool.price', { n: fmtCost(price) })}`, price);
      else this.ui.hint(tr(`error.${r.reason}`), true);
      return cells;
    }
    if (type === 'demolish' && this.dragStart && (this.dragStart.tx !== tile.tx || this.dragStart.ty !== tile.ty)) {
      // the rectangle being dragged: what is in it, red
      const area = this.demolishRect(this.dragStart, tile);
      for (const c of area) if (this.hasSomething(c.tx, c.ty)) diamondAt(c.tx, c.ty, false);
      this.ui.hint(tr('demolish.area', { n: cells.length }), true);
      this.trainDemolishHint = true;
      return cells;
    }
    if (type === 'demolish' && this.world.builder.trainAt(tile.tx, tile.ty)) return this.demolishTrainGhost(tile, cells);
    if (type === 'demolish' && this.trainDemolishHint) {
      this.trainDemolishHint = false;
      this.ui.hint(null);
    }
    if (type === 'demolish') {
      const t = grid.getTile(tile.tx, tile.ty);
      if (t.occupant || t.ground === 'path') diamondAt(tile.tx, tile.ty, false);
      return cells;
    }
    if (type === 'shelter') {
      // its n x n tiles from the pointed one
      const t = grid.getTile(tile.tx, tile.ty);
      const enc = t.occupant && this.world.builder.enclosures.get(t.occupant);
      const n = BALANCE.shelterSize;
      const sq = [];
      for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) sq.push([tile.tx + dx, tile.ty + dy]);
      const ok = !!enc && HABITAT_FAMILY[enc.habitat] === this.tool.family && !enc.shelter
        && enc.area >= BALANCE.shelterMinArea && sq.every(([x, y]) => containsTile(enc, x, y));
      for (const [x, y] of sq) if (grid.inBounds(x, y)) diamondAt(x, y, ok);
      return cells;
    }
    if (type === 'decor') {
      const t = grid.getTile(tile.tx, tile.ty);
      const enc = t.occupant && this.world.builder.enclosures.get(t.occupant);
      diamondAt(tile.tx, tile.ty, !!enc && enc.habitat === this.tool.habitat && !this.world.builder.decorAt(tile.tx, tile.ty));
      return cells;
    }
    if (type === 'assignKeeper') {
      const t = grid.getTile(tile.tx, tile.ty);
      if (t) diamondAt(tile.tx, tile.ty, !!t.occupant && this.world.builder.enclosures.has(t.occupant));
      return cells;
    }
    if (type === 'placeMonster') {
      const t = grid.getTile(tile.tx, tile.ty);
      const enc = t.occupant && this.world.builder.enclosures.get(t.occupant);
      const sp = this.tool.speciesId;
      const ok = !!enc && habitatFits(sp, enc.habitat)
        && (enc.monsterIds.length === 0 || enc.speciesId === sp)
        && enc.monsterIds.length < capacity(enc, sp);
      diamondAt(tile.tx, tile.ty, ok);
      return cells;
    }
    // the cash machine or a lectern: also on a path (src/sim/pathfurniture.js); a lectern on the grass beside an
    // enclosure and a path (src/sim/lectern.js)
    if (goesOnPath(type, this.tool.look)) {
      const b = this.world.builder;
      const onGrass = grid.isFree(tile.tx, tile.ty) && (type !== 'lectern' || lecternSpotOk(b, tile.tx, tile.ty));
      diamondAt(tile.tx, tile.ty, onGrass || pathSpotOk(b, type, tile.tx, tile.ty, this.tool.look));
      return cells;
    }
    diamondAt(tile.tx, tile.ty, grid.isFree(tile.tx, tile.ty));
    return cells;
  }
}
