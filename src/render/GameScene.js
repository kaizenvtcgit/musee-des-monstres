import Phaser from 'phaser';
import { tileToScreen, screenToTile } from '../sim/iso.js';
import { generateTextures } from './textures.js';
import {
  preloadSprites, resolveMonsterTexture, realKey, directionIndex, DIRECTIONAL_ORIGIN_Y, DIRECTIONAL_SCALE, directionalOriginY,
  createAnimations, hasAnimation,
} from './sprites.js';
import { createWanderer, stepWander, findFreeSpot } from './wander.js';
import {
  CYCLOPE_SHELTER, cyclopeShelterSize, shelterDoor, restSequence, nextRestDelay, SHEEP_RADIUS, sheepCount,
} from './cyclope.js';
import {
  napSequence, nextNapDelay, canStartNap, CERBERE_SHELTER, cerbereShelterSize, kennelDoor, KENNEL_NAP_CHANCE, KENNEL_GIVE_UP,
  kennelSequence, KENNEL_INSIDE_CHANCE,
} from './cerbere.js';

// Footprint of each monster on the ground (tile units), used to keep them from overlapping.
const MONSTER_RADIUS = { dragonnet: 0.6, kraken: 0.6, spectre: 0.4, golem: 0.45, yeti: 0.45, licorne: 0.65, cyclope: 0.6, cerbere: 0.6 };

// Shelters drawn in the back corner (x0, y0) of an enclosure holding the species. The Blender
// render covers a 2x2 tile footprint at scale 0.5 (2x the in-game size); originY puts the
// footprint centre on the ground point of the image. Monsters walk around it.
const SHELTERS = {
  licorne: { key: 'img-prop-shelterLicorne', originY: 199 / 258 },
  minotaure: { key: 'img-prop-shelterMinotaure', originY: 158 / 234 },
  // 4x4 tiles, with a bed inside (src/render/cyclope.js)
  cyclope: {
    key: 'img-prop-shelterCyclope', originY: CYCLOPE_SHELTER.ground.y / CYCLOPE_SHELTER.image.h,
    size: cyclopeShelterSize,
  },
  // his kennel, at his own scale (src/render/cerbere.js)
  cerbere: {
    key: 'img-prop-shelterCerbere', originY: CERBERE_SHELTER.ground.y / CERBERE_SHELTER.image.h,
    size: cerbereShelterSize,
  },
};
// Feeders placed by the player with the Vasque tool (enclosure.feeder, a tile inside it).
// Spectres: a stone basin filled with spectral essences. The basin is full while the
// spectres of the enclosure are fed, plays "absorption" then shows empty when they get hungry,
// and plays "activation" (the essences come back) when they are fed again. Blender strips of
// 192x224 px at 2x the in-game size; the basin's ground centre is at (96, 196).
const FEEDER = { prefix: 'vasque', originY: 196 / 224, scale: 0.42, radius: 0.45 };
// Size by room left for the monsters: big from 3x4 tiles, normal from 8 tiles with a 3-tile
// side, none below. offset = footprint centre from (x0, y0); radius = obstacle circle (tiles).
function shelterSize(e) {
  const w = e.x1 - e.x0 + 1, h = e.y1 - e.y0 + 1;
  if (Math.min(w, h) >= 3 && Math.max(w, h) >= 4) return { scale: 0.65, offset: 0.8, radius: 1.35 };
  if (e.area >= 8 && Math.max(w, h) >= 3) return { scale: 0.5, offset: 0.5, radius: 1.05 };
  return null;
}
import { capacity } from '../sim/breeding.js';
import { FEEDER_HABITATS } from '../sim/build.js';
import { BALANCE } from '../config/balance.js';
import { t } from '../i18n/index.js';

const GROUND_DEPTH = -1e6;
const FENCE_DEPTH = -5e5;
const GHOST_DEPTH = 1e6;
const FENCE_COLOR = 0x8a6038;
const FENCE_SHADE = 0x3e2a17;

// Draws the World and turns pointer input into World / Builder calls.
// The current tool is set by the DOM UI through setTool().
export class GameScene extends Phaser.Scene {
  constructor(world, ui) {
    super('game');
    this.world = world;
    this.ui = ui;
    this.tool = { type: 'select' };
  }

  preload() {
    preloadSprites(this);
  }

  create() {
    generateTextures(this);
    createAnimations(this);
    const { grid } = this.world;

    this.tileImages = [];
    for (let ty = 0; ty < grid.h; ty++) {
      for (let tx = 0; tx < grid.w; tx++) {
        const p = tileToScreen(tx, ty);
        this.tileImages.push(this.add.image(p.x, p.y, 'tile-grass').setDepth(GROUND_DEPTH));
      }
    }
    this.fences = this.add.graphics().setDepth(FENCE_DEPTH);
    this.fenceSprites = [];
    this.ghost = this.add.graphics().setDepth(GHOST_DEPTH);
    this.buildingSprites = new Map();
    this.shelterSprites = new Map(); // enclosure id -> image
    this.feederSprites = new Map(); // enclosure id -> { sprite, full }
    this.shelterGuests = new Map(); // enclosure id -> { monsterId, overlay } (a cyclops in his bed)
    this.flocks = new Map(); // enclosure id -> { sheep: [{ sprite, shadow, w, dir }] }
    this.entitySprites = new Map(); // id -> { sprite, bubble, kind }
    this.lastGridVersion = -1;
    this.createSurroundings();

    this.cameras.main.setZoom(1.2);
    this.centerView();
    this.scale.on('resize', () => {
      if (!this.userMovedCamera) this.centerView();
    });

    this.setupInput();
    this.ui.bindScene(this);
  }

  // Static scenery around the playable grid: grass ring, a forest edge and the entrance gate.
  // Purely visual; uses the Blender renders when they are loaded.
  createSurroundings() {
    const { grid, entrance } = this.world;
    const has = (k) => this.textures.exists(k);
    const RING = 7;
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let ty = -RING; ty < grid.h + RING; ty++) {
      for (let tx = -RING; tx < grid.w + RING; tx++) {
        if (grid.inBounds(tx, ty)) continue;
        const p = tileToScreen(tx, ty);
        const key = realKey(this, this.grassKey(tx, ty));
        this.add.image(p.x, p.y, key).setDisplaySize(66, 33).setDepth(GROUND_DEPTH);
        this.addGrassDetail(tx, ty, null);
      }
    }
    // forest edge: trees on every other cell of the ring, denser further out
    if (has('img-prop-pine') && has('img-prop-oak')) {
      for (let ty = -RING; ty < grid.h + RING; ty += 2) {
        for (let tx = -RING; tx < grid.w + RING; tx += 2) {
          const out = Math.max(-tx, -ty, tx - grid.w + 1, ty - grid.h + 1); // distance outside the grid
          if (out < 2) continue;
          if (rnd() > 0.35 + out * 0.1) continue;
          const jx = tx + rnd() * 0.8, jy = ty + rnd() * 0.8;
          const c = tileToScreen(jx + 0.5, jy + 0.5);
          const key = rnd() < 0.55 ? 'img-prop-pine' : 'img-prop-oak';
          const s = 0.85 + rnd() * 0.35;
          this.add.image(c.x, c.y + 32 * s, key).setOrigin(0.5, 1).setDisplaySize(128 * s, 192 * s).setDepth(c.y);
        }
      }
    }
    if (has('img-prop-gate')) {
      const c = tileToScreen(entrance.tx, entrance.ty);
      this.add.image(c.x, c.y + 16, 'img-prop-gate').setOrigin(0.5, 1).setDisplaySize(64, 128).setDepth(c.y + 1);
    }
  }

  // Stable pseudo-random number for a tile (same tile -> same value every time).
  static tileHash(tx, ty, salt = 0) {
    let h = (Math.imul(tx + 1000, 73856093) ^ Math.imul(ty + 1000, 19349663) ^ Math.imul(salt, 83492791)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return (h % 10000) / 10000;
  }

  // One of the realistic grass variants (procedural fallback when renders are missing).
  grassKey(tx, ty) {
    if (!this.grassVariants) {
      this.grassVariants = ['tile-grass', 'tile-grass2', 'tile-grass3', 'tile-grass4'].filter((k) => this.textures.exists(`img-${k}`));
    }
    if (!this.grassVariants.length) return (tx * 7 + ty * 13) % 5 === 0 ? 'tile-grass2' : 'tile-grass';
    return this.grassVariants[Math.floor(GameScene.tileHash(tx, ty) * this.grassVariants.length)];
  }

  // A small tuft, wild flowers or pebbles on some grass tiles, to break the flat lawn.
  addGrassDetail(tx, ty, list) {
    if (GameScene.tileHash(tx, ty, 1) > 0.22) return;
    const kinds = ['img-grass-tuft', 'img-grass-tuft', 'img-grass-tuftDry', 'img-grass-wildflowers', 'img-grass-pebbles'];
    const key = kinds[Math.floor(GameScene.tileHash(tx, ty, 2) * kinds.length)];
    if (!this.textures.exists(key)) return;
    const jx = (GameScene.tileHash(tx, ty, 3) - 0.5) * 0.6, jy = (GameScene.tileHash(tx, ty, 4) - 0.5) * 0.6;
    const c = tileToScreen(tx + jx, ty + jy);
    const s = 0.55 + GameScene.tileHash(tx, ty, 5) * 0.4;
    const img = this.add.image(c.x, c.y, key).setDisplaySize(64 * s, 64 * s).setDepth(c.y - 2);
    if (list) list.push(img);
  }

  setTool(tool) {
    this.tool = tool;
    this.dragStart = null;
    this.ghost.clear();
  }

  // ---- frame ------------------------------------------------------------

  update(time, delta) {
    if (!this.centeredOnce) {
      this.centeredOnce = true;
      this.centerView();
    }
    this.world.tick(Math.min(delta / 1000, 1));
    for (const e of this.world.events.splice(0)) this.ui.onEvent(e);
    if (this.world.grid.version !== this.lastGridVersion) {
      this.lastGridVersion = this.world.grid.version;
      this.redrawGround();
    }
    this.syncShelters();
    this.syncFeeders();
    const dt = Math.min(delta / 1000, 0.1) * this.world.speed;
    this.syncEntities(time, dt);
    this.syncFlocks(dt);
    this.moveCameraWithKeys(delta);
    this.ui.update();
  }

  redrawGround() {
    const { grid, builder } = this.world;
    for (let ty = 0; ty < grid.h; ty++) {
      for (let tx = 0; tx < grid.w; tx++) {
        const t = grid.getTile(tx, ty);
        let key = this.grassKey(tx, ty);
        if (t.ground === 'path') key = tx === this.world.entrance.tx && ty === this.world.entrance.ty ? 'tile-entrance' : 'tile-path';
        const enc = t.occupant && builder.enclosures.get(t.occupant);
        if (enc) key = `tile-${enc.habitat}`;
        const img = this.tileImages[ty * grid.w + tx];
        const rk = realKey(this, key);
        // real tiles have soft anti-aliased edges: overlap them by a pixel so no seam shows
        img.setTexture(rk).setDisplaySize(rk === key ? 64 : 66, rk === key ? 32 : 33);
      }
    }

    // grass details only on free lawn tiles (removed under paths, enclosures and buildings)
    for (const d of this.grassDetails || []) d.destroy();
    this.grassDetails = [];
    for (let ty = 0; ty < grid.h; ty++) {
      for (let tx = 0; tx < grid.w; tx++) {
        if (grid.isFree(tx, ty)) this.addGrassDetail(tx, ty, this.grassDetails);
      }
    }

    // fences: one 3D-rendered segment per tile edge, depth-sorted so monsters pass behind
    // the front edges; falls back to drawn lines when the renders are missing
    this.fences.clear();
    for (const s of this.fenceSprites) s.destroy();
    this.fenceSprites = [];
    const realFence = this.textures.exists('img-prop-fenceX') && this.textures.exists('img-prop-fenceY');
    const f = this.fences;
    for (const e of builder.enclosures.values()) {
      if (realFence) {
        const segs = [];
        for (let i = e.x0; i <= e.x1; i++) segs.push([i, e.y0 - 0.5, 'X'], [i, e.y1 + 0.5, 'X']);
        for (let j = e.y0; j <= e.y1; j++) segs.push([e.x0 - 0.5, j, 'Y'], [e.x1 + 0.5, j, 'Y']);
        for (const [mx, my, axis] of segs) {
          const c = tileToScreen(mx, my);
          this.fenceSprites.push(this.add.image(c.x, c.y, `img-prop-fence${axis}`).setDisplaySize(64, 64).setDepth(c.y));
        }
        continue;
      }
      const corners = [[e.x0 - 0.5, e.y0 - 0.5], [e.x1 + 0.5, e.y0 - 0.5], [e.x1 + 0.5, e.y1 + 0.5], [e.x0 - 0.5, e.y1 + 0.5]];
      const posts = [];
      for (let i = 0; i < 4; i++) {
        const [ax, ay] = corners[i], [bx, by] = corners[(i + 1) % 4];
        const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
        for (let s = 0; s < steps; s++) posts.push(tileToScreen(ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps));
      }
      for (const [h, w] of [[4, 3], [10, 3]]) {
        f.lineStyle(w + 2, FENCE_SHADE, 1);
        f.strokePoints(posts.map((p) => ({ x: p.x, y: p.y - h })), true);
        f.lineStyle(w, FENCE_COLOR, 1);
        f.strokePoints(posts.map((p) => ({ x: p.x, y: p.y - h - 0.5 })), true);
      }
      for (const p of posts) {
        f.fillStyle(FENCE_SHADE, 1);
        f.fillRect(p.x - 2.5, p.y - 15, 5, 16);
        f.fillStyle(FENCE_COLOR, 1);
        f.fillRect(p.x - 2.5, p.y - 15, 3, 15);
      }
    }

    const alive = new Set();
    for (const b of builder.buildings.values()) {
      alive.add(b.id);
      if (this.buildingSprites.has(b.id)) continue;
      const big = b.x1 > b.x0;
      const center = big ? tileToScreen(b.x0 + 0.5, b.y0 + 0.5) : tileToScreen(b.x0, b.y0);
      let key = realKey(this, b.type);
      if (b.type === 'decoration') {
        // several realistic decorations, picked from the building id so it never changes
        const variants = ['img-bld-decoration', 'img-prop-bush', 'img-prop-lamp', 'img-prop-bench', 'img-prop-flowers', 'img-prop-rock']
          .filter((k) => this.textures.exists(k));
        const n = Number(String(b.id).replace(/\D/g, '')) || 0;
        if (variants.length) key = variants[n % variants.length];
      }
      let s;
      if (key !== b.type) {
        // Blender render: the tile centre sits 16 px (per tile) above the image bottom
        s = this.add.image(center.x, center.y + (big ? 32 : 16), key).setOrigin(0.5, 1);
        s.setDisplaySize(big ? 128 : 64, big ? 160 : 96);
      } else {
        s = this.add.image(center.x, center.y + (big ? 14 : 8), b.type).setOrigin(0.5, 1);
      }
      s.setDepth(tileToScreen(b.x1, b.y1).y);
      this.buildingSprites.set(b.id, s);
    }
    for (const [id, s] of this.buildingSprites) {
      if (!alive.has(id)) {
        s.destroy();
        this.buildingSprites.delete(id);
      }
    }
  }

  // The shelter of an enclosure ({ key, originY, radius, x, y } in tile units), or null.
  shelterOf(e) {
    const def = e && SHELTERS[e.speciesId];
    const size = def && (def.size ? def.size(e) : shelterSize(e));
    if (!size || !this.textures.exists(def.key)) return null;
    return { ...def, ...size, x: e.x0 + size.offset, y: e.y0 + size.offset };
  }

  syncShelters() {
    const alive = new Set();
    for (const e of this.world.builder.enclosures.values()) {
      const sh = this.shelterOf(e);
      if (!sh) continue;
      alive.add(e.id);
      let img = this.shelterSprites.get(e.id);
      const p = tileToScreen(sh.x, sh.y);
      const guest = this.shelterGuests.get(e.id);
      if (img && img.texture.key !== sh.key) { img.destroy(); img = null; }
      if (!img) {
        img = this.add.image(p.x, p.y, sh.key).setOrigin(0.5, sh.originY);
        this.shelterSprites.set(e.id, img);
      }
      img.setPosition(p.x, p.y).setScale(sh.scale).setDepth(p.y);
      if (guest) {
        const C = guest.frames;
        guest.overlay
          .setPosition(p.x + (C.crop.x - C.ground.x) * sh.scale, p.y + (C.crop.y - C.ground.y) * sh.scale)
          .setScale(sh.scale).setDepth(p.y + 0.1);
        guest.overlay.anims.timeScale = this.world.speed || 0.0001;
      }
    }
    for (const [id, img] of this.shelterSprites) {
      if (!alive.has(id)) {
        img.destroy();
        this.shelterSprites.delete(id);
      }
    }
    // a guest whose shelter is gone, or who left the enclosure (escaped, stored...), gets out
    for (const [encId, guest] of this.shelterGuests) {
      const m = this.world.monsters.get(guest.monsterId);
      if (!alive.has(encId) || !m || m.state !== 'enclosed' || m.enclosureId !== encId) this.leaveShelter(encId);
    }
  }

  // ---- the cyclops resting in his bed -------------------------------------

  // Called while a cyclops strolls in an enclosure with a shelter: now and then he walks to the
  // opening, goes in, sits on the bed or sleeps (src/render/cyclope.js), then comes out.
  cyclopsRest(m, entry, e, sh, bounds, others, dt) {
    if (entry.inside) return;
    const door = shelterDoor(sh, MONSTER_RADIUS.cyclope);
    const doorOk = door.y <= bounds.maxY && this.textures.exists('cyabri-assoit');
    if (entry.restIn === undefined) entry.restIn = nextRestDelay(Math.random);
    if (!entry.goingIn) {
      entry.restIn -= dt;
      if (entry.restIn <= 0) {
        if (!doorOk || this.shelterGuests.has(e.id)) entry.restIn = 10;
        else entry.goingIn = true;
      }
      return;
    }
    const w = entry.w;
    if (!doorOk || this.shelterGuests.has(e.id)) { entry.goingIn = false; entry.restIn = 10; return; }
    if (Math.hypot(w.x - door.x, w.y - door.y) < 0.15) { this.enterShelter(m, entry, e); return; }
    w.rest = Math.min(w.rest, 1); // no long pause on the way (a short one when someone is in the way)
    if (w.y >= door.y - 0.05) {
      // in front of the hut: straight to the opening
      if (w.rest <= 0) w.goal = door;
    } else if (!w.goal && w.rest <= 0) {
      // beside it: first stroll to a spot in front of it (another one if the way is blocked)
      w.goal = findFreeSpot({ ...bounds, minY: door.y }, others, w.r, Math.random);
    }
  }

  enterShelter(m, entry, e) {
    entry.goingIn = false;
    entry.inside = true;
    const overlay = this.add.sprite(0, 0, 'cyabri-assoit', 0).setOrigin(0, 0);
    this.shelterGuests.set(e.id, { monsterId: m.id, overlay, frames: CYCLOPE_SHELTER });
    const steps = restSequence(Math.random);
    let i = 0;
    const next = () => {
      if (i >= steps.length) { this.leaveShelter(e.id); return; }
      const st = steps[i++];
      overlay.play({ key: `cyabri-${st.clip}${st.reverse ? '-rev' : ''}`, repeat: st.repeat ?? 0 });
    };
    overlay.on('animationcomplete', next);
    next();
  }

  leaveShelter(encId) {
    const guest = this.shelterGuests.get(encId);
    if (!guest) return;
    this.shelterGuests.delete(encId);
    const o = guest.overlay;
    o.off('animationcomplete');
    o.setVisible(false);
    this.time.delayedCall(0, () => o.destroy()); // may be called from the overlay's own event
    const entry = this.entitySprites.get(guest.monsterId);
    if (!entry) return;
    entry.inside = false;
    entry.goingIn = false;
    const e = this.world.builder.enclosures.get(encId);
    const sh = e && this.shelterOf(e);
    if (guest.frames === CERBERE_SHELTER) {
      // the cerberus comes out facing the enclosure
      entry.napIn = nextNapDelay(Math.random);
      entry.toKennel = undefined;
      entry.dir = 0;
      if (sh && entry.w) {
        const door = kennelDoor(sh, entry.w.r);
        Object.assign(entry.w, { ...door, goal: null, rest: 1 + Math.random() * 2 });
        // not a step: don't turn toward where he was drawn before
        entry.lastTX = door.x;
        entry.lastTY = door.y;
      }
      return;
    }
    entry.restIn = nextRestDelay(Math.random);
    if (sh && entry.w) {
      const door = shelterDoor(sh, MONSTER_RADIUS.cyclope);
      Object.assign(entry.w, { x: door.x, y: door.y, goal: null, rest: 1 + Math.random() * 2 });
    }
  }

  // The cerberus goes into his kennel, sleeps there and comes out (src/render/cerbere.js).
  enterKennel(m, entry, e) {
    entry.toKennel = undefined;
    entry.inside = true;
    const overlay = this.add.sprite(0, 0, 'cbniche-entre', 0).setOrigin(0, 0);
    this.shelterGuests.set(e.id, { monsterId: m.id, overlay, frames: CERBERE_SHELTER });
    const steps = kennelSequence(Math.random);
    let i = 0;
    const next = () => {
      if (i >= steps.length) { this.leaveShelter(e.id); return; }
      const st = steps[i++];
      overlay.play({ key: `cbniche-${st.clip}`, repeat: st.repeat ?? 0 });
    };
    overlay.on('animationcomplete', next);
    next();
  }

  // ---- cerberus napping where he stopped ---------------------------------

  // Called while a cerberus strolls in his enclosure: now and then, at a spot he has just
  // reached, he lies down, sleeps a few breaths and gets up (src/render/cerbere.js).
  // The clips themselves are played by playNap from syncEntities.
  // Most naps are taken in front of his kennel: he walks there first and lies facing the enclosure.
  cerbereNap(m, entry, e, bounds, others, dt) {
    if (entry.nap || entry.inside || !this.anims.exists('cerbere-secouche-d0')) return;
    if (entry.napIn === undefined) entry.napIn = nextNapDelay(Math.random);
    entry.napIn -= dt;
    if (entry.napIn > 0) return;
    const w = entry.w;
    const start = () => {
      entry.toKennel = undefined;
      entry.nap = { steps: napSequence(Math.random), i: 0, playing: false };
    };
    if (entry.toKennel === undefined) {
      const sh = this.shelterOf(e);
      const door = sh && kennelDoor(sh, w.r);
      const ok = door && door.y <= bounds.maxY && Math.random() < KENNEL_NAP_CHANCE;
      const inside = this.anims.exists('cbniche-entre') && Math.random() < KENNEL_INSIDE_CHANCE;
      entry.toKennel = ok ? { door, t: 0, inside } : null;
    }
    const k = entry.toKennel;
    if (!k) { if (canStartNap(w)) start(); return; }
    k.t += dt;
    if (Math.hypot(w.x - k.door.x, w.y - k.door.y) < 0.15) {
      w.goal = null;
      if (k.inside && !this.shelterGuests.has(e.id)) { this.enterKennel(m, entry, e); return; }
      entry.dir = 0; // facing +ty, his back to the kennel
      start();
      return;
    }
    if (k.t > KENNEL_GIVE_UP) { entry.toKennel = null; return; } // blocked: nap where he stops
    w.rest = Math.min(w.rest, 1); // no long pause on the way
    if (w.y >= k.door.y - 0.05) {
      // in front of the kennel: straight to the opening
      if (w.rest <= 0) w.goal = k.door;
    } else if (!w.goal && w.rest <= 0) {
      // beside it: first stroll to a spot in front of it
      w.goal = findFreeSpot({ ...bounds, minY: k.door.y }, others, w.r, Math.random);
    }
  }

  playNap(entry, speciesId) {
    const nap = entry.nap;
    if (nap.playing) return;
    nap.playing = true;
    const s = entry.sprite;
    const next = () => {
      if (entry.nap !== nap) return;
      const st = nap.steps[nap.i];
      if (!st) { this.endNap(entry); return; }
      if (st.repeat > 0) st.repeat--; else nap.i++;
      s.play(`${speciesId}-${st.clip}-d${entry.dir}`);
    };
    nap.onDone = next;
    s.on('animationcomplete', next);
    next();
  }

  endNap(entry) {
    const nap = entry.nap;
    if (!nap) return;
    entry.nap = null;
    if (nap.onDone) entry.sprite.off('animationcomplete', nap.onDone);
    entry.napIn = nextNapDelay(Math.random);
    entry.toKennel = undefined;
    if (entry.w) entry.w.rest = 0.5 + Math.random();
  }

  // ---- sheep in the enclosures of the cyclopes ---------------------------

  syncFlocks(dt) {
    const alive = new Set();
    const ready = hasAnimation(this, 'mouton');
    for (const e of this.world.builder.enclosures.values()) {
      const want = ready && e.speciesId === 'cyclope' && e.monsterIds.length > 0 ? sheepCount(e) : 0;
      if (!want) continue;
      alive.add(e.id);
      let fl = this.flocks.get(e.id);
      if (!fl) { fl = { sheep: [] }; this.flocks.set(e.id, fl); }
      while (fl.sheep.length > want) this.destroySheep(fl.sheep.pop());
      const bounds = this.enclosureBounds(e);
      const fixed = this.enclosureObstacles(e, null);
      // the sheep leave the cyclops's way in free
      const sh = this.shelterOf(e);
      if (sh) fixed.push({ ...shelterDoor(sh, MONSTER_RADIUS.cyclope), r: 0.7 });
      while (fl.sheep.length < want) {
        const others = [...fixed, ...fl.sheep.map((s) => s.w)];
        const w = createWanderer(findFreeSpot(bounds, others, SHEEP_RADIUS, Math.random), SHEEP_RADIUS);
        w.rest = Math.random() * 4;
        const sprite = this.add.sprite(0, 0, 'anim-mouton-idle-d0').setOrigin(0.5, DIRECTIONAL_ORIGIN_Y).setScale(DIRECTIONAL_SCALE);
        const shadow = this.add.image(0, 0, 'shadow').setScale(0.9, 0.7);
        fl.sheep.push({ sprite, shadow, w, dir: Math.floor(Math.random() * 8), lastX: w.x, lastY: w.y, walkFor: 0 });
      }
      for (const s of fl.sheep) {
        const w = s.w;
        if (w.x < bounds.minX || w.x > bounds.maxX || w.y < bounds.minY || w.y > bounds.maxY) {
          // the enclosure shrank: put the sheep back inside
          Object.assign(w, findFreeSpot(bounds, fixed, SHEEP_RADIUS, Math.random), { goal: null, rest: 1 });
        }
        const others = [...fixed, ...fl.sheep.filter((o) => o !== s).map((o) => o.w)];
        stepWander(w, others, bounds, dt, Math.random);
        const dx = w.x - s.lastX, dy = w.y - s.lastY;
        s.lastX = w.x; s.lastY = w.y;
        if (Math.hypot(dx, dy) > 0.0015) { s.dir = directionIndex(dx, dy); s.walkFor = 0.25; }
        else s.walkFor -= dt;
        const kind = s.walkFor > 0 ? 'walk' : 'idle';
        const key = `mouton-${kind}-d${s.dir}`;
        const cur = s.sprite.anims.currentAnim;
        if (!cur || cur.key !== key) {
          const sameKind = cur && cur.key.includes(`-${kind}-`);
          s.sprite.play({ key, startFrame: sameKind ? s.sprite.anims.currentFrame.index - 1 : Math.floor(Math.random() * 4) });
        }
        s.sprite.anims.timeScale = this.world.speed || 0.0001;
        const p = tileToScreen(w.x, w.y);
        s.sprite.setPosition(p.x, p.y).setDepth(p.y);
        s.shadow.setPosition(p.x, p.y + 1).setDepth(p.y - 0.5);
      }
    }
    for (const [id, fl] of this.flocks) {
      if (alive.has(id)) continue;
      for (const s of fl.sheep) this.destroySheep(s);
      this.flocks.delete(id);
    }
  }

  destroySheep(s) {
    s.sprite.destroy();
    s.shadow.destroy();
  }

  enclosureBounds(e) {
    return { minX: e.x0 - 0.1, maxX: e.x1 + 0.1, minY: e.y0 - 0.1, maxY: e.y1 + 0.1 };
  }

  // Circles the creatures of an enclosure walk around: shelter, feeder, the monsters strolling
  // in it (except `self`) and, unless asked not to, its sheep.
  enclosureObstacles(e, self, withSheep = false) {
    const others = [];
    for (const id of e.monsterIds) {
      if (id === self) continue;
      const o = this.entitySprites.get(id);
      if (o && o.w && o.wEnc === e.id && !o.inside) others.push(o.w);
    }
    const sh = this.shelterOf(e);
    if (sh) others.push({ x: sh.x, y: sh.y, r: sh.radius });
    if (sh && sh.corners) for (const [dx, dy, r] of sh.corners) others.push({ x: sh.x + dx, y: sh.y + dy, r });
    const fd = this.feederOf(e);
    if (fd) others.push({ x: fd.x, y: fd.y, r: fd.radius });
    const fl = withSheep && this.flocks.get(e.id);
    if (fl) for (const s of fl.sheep) others.push(s.w);
    return others;
  }

  // The feeder of an enclosure ({ prefix, originY, scale, radius, x, y } in tile units), or null.
  feederOf(e) {
    if (!e || !e.feeder || !this.textures.exists(`prop-${FEEDER.prefix}-vide`)) return null;
    return { ...FEEDER, x: e.feeder.tx, y: e.feeder.ty };
  }

  // Full while the enclosure's monsters are fed (average hunger under the breeding limit).
  feederFull(e) {
    let sum = 0, n = 0;
    for (const id of e.monsterIds) {
      const m = this.world.monsters.get(id);
      if (m) { sum += m.hunger; n++; }
    }
    return n > 0 && sum / n < BALANCE.breedMaxHunger;
  }

  syncFeeders() {
    const alive = new Set();
    for (const e of this.world.builder.enclosures.values()) {
      const fd = this.feederOf(e);
      if (!fd) continue;
      alive.add(e.id);
      const p = tileToScreen(fd.x, fd.y);
      const full = this.feederFull(e);
      let entry = this.feederSprites.get(e.id);
      if (!entry) {
        const sprite = this.add.sprite(p.x, p.y, `prop-${fd.prefix}-vide`).setOrigin(0.5, fd.originY);
        entry = { sprite, full: null };
        this.feederSprites.set(e.id, entry);
      }
      entry.sprite.setPosition(p.x, p.y).setScale(fd.scale).setDepth(p.y);
      if (entry.full !== full) {
        const first = entry.full === null;
        entry.full = full;
        const s = entry.sprite;
        s.off('animationcomplete');
        if (full) {
          if (first || !this.anims.exists(`${fd.prefix}-activation`)) s.play(`${fd.prefix}-idle`);
          else s.play(`${fd.prefix}-activation`).once('animationcomplete', () => s.play(`${fd.prefix}-idle`));
        } else if (first || !this.anims.exists(`${fd.prefix}-absorption`)) {
          s.stop(); s.setTexture(`prop-${fd.prefix}-vide`, 0);
        } else {
          s.play(`${fd.prefix}-absorption`).once('animationcomplete', () => { s.setTexture(`prop-${fd.prefix}-vide`, 0); });
        }
      }
    }
    for (const [id, entry] of this.feederSprites) {
      if (!alive.has(id)) {
        entry.sprite.destroy();
        this.feederSprites.delete(id);
      }
    }
  }

  // Visual-only stroll of an enclosed monster (src/render/wander.js): walk to a free spot,
  // rest, repeat, never through another monster of the same enclosure. Returns the drawn position.
  wanderInEnclosure(m, entry, e, dt) {
    const r = MONSTER_RADIUS[m.speciesId] ?? 0.5;
    const bounds = this.enclosureBounds(e);
    const others = this.enclosureObstacles(e, m.id, true);
    if (!entry.w || entry.wEnc !== e.id) {
      entry.wEnc = e.id;
      entry.w = createWanderer(findFreeSpot(bounds, others, r, Math.random), r);
      entry.w.rest = Math.random() * 3;
      entry.inside = false;
      entry.goingIn = false;
    }
    const sh = m.speciesId === 'cyclope' && this.shelterOf(e);
    if (sh) this.cyclopsRest(m, entry, e, sh, bounds, others, dt);
    else entry.goingIn = false;
    if (m.speciesId === 'cerbere') this.cerbereNap(m, entry, e, bounds, others, dt);
    if (entry.inside || entry.nap) return { x: entry.w.x, y: entry.w.y };
    stepWander(entry.w, others, bounds, dt, Math.random);
    return { x: entry.w.x, y: entry.w.y };
  }

  syncEntities(time, dt = 0) {
    const { world } = this;
    const alive = new Set();

    for (const m of world.monsters.values()) {
      if (m.state === 'stored') continue;
      alive.add(m.id);
      const entry0 = this.entitySprites.get(m.id);
      const look = resolveMonsterTexture(this, m, entry0 ? entry0.dir : 0);
      const animated = look.directional && hasAnimation(this, m.speciesId);
      const entry = this.entry(m.id, 'monster', look.key);
      if (!animated && entry.sprite.texture.key !== look.key) {
        entry.sprite.stop();
        entry.sprite.setTexture(look.key);
      }
      if (look.tint) entry.sprite.setTint(look.tint);
      else entry.sprite.clearTint();
      if (!entry.shadow) entry.shadow = this.add.image(0, 0, 'shadow');
      // a cyclops in his bed is drawn by the shelter (what the opening lets you see of him)
      const hidden = !!entry.inside && m.state === 'enclosed';
      entry.sprite.setVisible(!hidden);
      entry.shadow.setVisible(!hidden);
      let x = m.pos.x, y = m.pos.y;
      if (m.state === 'enclosed') {
        const e = world.builder.enclosures.get(m.enclosureId);
        if (e) ({ x, y } = this.wanderInEnclosure(m, entry, e, dt));
      } else {
        entry.w = null;
      }
      if (entry.nap && (m.state !== 'enclosed' || !animated)) this.endNap(entry);
      const p = tileToScreen(x, y);
      // turn toward the walking direction (tile-space movement since last frame)
      const mdx = x - (entry.lastTX ?? x), mdy = y - (entry.lastTY ?? y);
      entry.lastTX = x;
      entry.lastTY = y;
      const moving = Math.hypot(mdx, mdy) > 0.0015;
      if (moving) entry.walkUntil = time + 250; // short grace so tiny stops don't flicker to idle
      if (look.directional) {
        if (moving) entry.dir = directionIndex(mdx, mdy);
        entry.sprite.setFlipX(false).setOrigin(0.5, directionalOriginY(m.speciesId));
        if (animated && entry.nap) {
          this.playNap(entry, m.speciesId);
          entry.sprite.anims.timeScale = world.speed || 0.0001;
        } else if (animated) {
          const kind = time < (entry.walkUntil || 0) ? 'walk' : 'idle';
          const key = `${m.speciesId}-${kind}-d${entry.dir}`;
          const cur = entry.sprite.anims.currentAnim;
          if (!cur || cur.key !== key) {
            // keep the stride going when only the direction changes
            const sameKind = cur && cur.key.includes(`-${kind}-`);
            const frame = sameKind ? entry.sprite.anims.currentFrame.index - 1 : 0;
            entry.sprite.play({ key, startFrame: frame });
          }
          entry.sprite.anims.timeScale = world.speed || 0.0001;
        }
      } else {
        const dx = p.x - entry.lastX;
        // single real images face left, procedural ones face the viewer: flip toward the walking direction
        if (Math.abs(dx) > 0.05) entry.sprite.setFlipX(look.real ? dx > 0 : dx < 0);
        entry.sprite.setOrigin(0.5, 1);
      }
      entry.lastX = p.x;
      const bob = animated ? 0 : Math.abs(Math.sin(time * 0.006 + entry.phase)) * (look.real ? 1.2 : 3);
      entry.sprite.setPosition(p.x, p.y + (look.directional ? 0 : 8) - bob).setDepth(p.y);
      const pulse = m.state === 'escaped' ? 1 + 0.08 * Math.sin(time * 0.02) : 1;
      entry.sprite.setScale(look.scale * pulse);
      let shadow = [0.7, 0.7];
      if (look.directional) shadow = [1.3, 1.0];
      else if (look.real) shadow = [(entry.sprite.displayWidth / 64) * 0.9, 0.9];
      entry.shadow.setPosition(p.x, p.y + (look.directional ? 1 : 6)).setDepth(p.y - 0.5).setScale(shadow[0], shadow[1]);
      const top = look.directional ? entry.sprite.displayHeight * directionalOriginY(m.speciesId) : entry.sprite.displayHeight;
      this.setBubble(entry, m.state === 'escaped' && !hidden ? 'bubble-scared' : null, p, top - 10);
    }

    for (const v of world.visitors) {
      alive.add(v.id);
      const entry = this.entry(v.id, 'visitor', `visitor-${v.variant}`);
      const p = tileToScreen(v.pos.x, v.pos.y);
      const walking = v.state === 'walking' || v.state === 'leaving' || v.state === 'fleeing';
      const bob = walking ? Math.abs(Math.sin(time * 0.015 + entry.phase)) * 2 : 0;
      entry.sprite.setPosition(p.x, p.y + 6 - bob).setDepth(p.y);
      let bubble = null;
      if (v.mood !== 'happy') bubble = `bubble-${v.mood}`;
      else if (v.state === 'watching') bubble = 'bubble-happy';
      this.setBubble(entry, bubble, p, 40);
    }

    for (const k of world.keepers) {
      alive.add(k.id);
      const entry = this.entry(k.id, 'keeper', 'keeper');
      const p = tileToScreen(k.pos.x, k.pos.y);
      entry.sprite.setPosition(p.x, p.y + 6).setDepth(p.y);
    }

    for (const [id, entry] of this.entitySprites) {
      if (alive.has(id)) continue;
      entry.sprite.destroy();
      if (entry.bubble) entry.bubble.destroy();
      if (entry.shadow) entry.shadow.destroy();
      this.entitySprites.delete(id);
    }
  }

  entry(id, kind, texture) {
    let e = this.entitySprites.get(id);
    if (!e) {
      const sprite = this.add.sprite(0, 0, texture).setOrigin(0.5, 1);
      e = { sprite, bubble: null, kind, phase: Math.random() * 10, lastX: 0, dir: 0 };
      this.entitySprites.set(id, e);
    }
    return e;
  }

  setBubble(entry, key, p, height) {
    if (!key) {
      if (entry.bubble) entry.bubble.setVisible(false);
      return;
    }
    if (!entry.bubble) entry.bubble = this.add.image(0, 0, key);
    entry.bubble.setTexture(key).setVisible(true).setPosition(p.x + 10, p.y - height).setDepth(p.y + 1);
  }

  // ---- camera -----------------------------------------------------------

  centerView() {
    const start = tileToScreen(20, 34);
    this.cameras.main.centerOn(start.x, start.y);
  }

  moveCameraWithKeys(delta) {
    const cam = this.cameras.main;
    const speed = (0.6 * delta) / cam.zoom;
    const k = this.keys;
    if (k.left.isDown || k.a.isDown || k.q.isDown) cam.scrollX -= speed;
    if (k.right.isDown || k.d.isDown) cam.scrollX += speed;
    if (k.up.isDown || k.w.isDown || k.z.isDown) cam.scrollY -= speed;
    if (k.down.isDown || k.s.isDown) cam.scrollY += speed;
  }

  // ---- input ------------------------------------------------------------

  setupInput() {
    this.input.mouse.disableContextMenu();
    this.keys = this.input.keyboard.addKeys('up,down,left,right,w,a,s,d,z,q');
    this.input.keyboard.on('keydown-ESC', () => this.ui.setTool({ type: 'select' }));

    this.input.on('wheel', (pointer, objs, dx, dy) => {
      const cam = this.cameras.main;
      cam.setZoom(Phaser.Math.Clamp(cam.zoom * (dy > 0 ? 0.9 : 1.1), 0.5, 2));
    });

    this.input.on('pointerdown', (pointer) => {
      this.downAt = { x: pointer.x, y: pointer.y };
      this.panning = false;
      if (!pointer.leftButtonDown()) return;
      const tile = this.pointerTile(pointer);
      if (this.tool.type === 'enclosure') this.dragStart = tile;
      if (this.tool.type === 'path') {
        this.lastPainted = null;
        this.paintPath(tile);
      }
    });

    this.input.on('pointermove', (pointer) => {
      const cam = this.cameras.main;
      const rightDrag = pointer.rightButtonDown() || pointer.middleButtonDown();
      const leftPan = pointer.leftButtonDown() && this.tool.type === 'select' && this.downAt
        && Phaser.Math.Distance.Between(this.downAt.x, this.downAt.y, pointer.x, pointer.y) > 6;
      if (rightDrag || leftPan) {
        this.panning = true;
        this.userMovedCamera = true;
        cam.scrollX -= (pointer.x - pointer.prevPosition.x) / cam.zoom;
        cam.scrollY -= (pointer.y - pointer.prevPosition.y) / cam.zoom;
        return;
      }
      const tile = this.pointerTile(pointer);
      if (this.tool.type === 'path' && pointer.leftButtonDown()) this.paintPath(tile);
      this.drawGhost(tile);
    });

    this.input.on('pointerup', (pointer) => {
      if (pointer.button !== 0 || pointer.downElement !== this.game.canvas) return;
      const tile = this.pointerTile(pointer);
      if (this.panning) {
        this.panning = false;
        return;
      }
      this.handleClick(tile, pointer);
    });
  }

  pointerTile(pointer) {
    const p = pointer.positionToCamera(this.cameras.main);
    return screenToTile(p.x, p.y);
  }

  report(result) {
    if (!result.ok) this.ui.error(result.reason);
    return result;
  }

  // Paints every tile between the last painted tile and this one (4-connected),
  // so fast mouse moves leave no holes.
  paintPath(tile) {
    const last = this.lastPainted;
    this.lastPainted = { ...tile };
    const cells = [];
    if (last) {
      let { tx, ty } = last;
      while (tx !== tile.tx || ty !== tile.ty) {
        if (Math.abs(tile.tx - tx) >= Math.abs(tile.ty - ty)) tx += Math.sign(tile.tx - tx);
        else ty += Math.sign(tile.ty - ty);
        cells.push({ tx, ty });
      }
    } else cells.push(tile);
    for (const c of cells) {
      if (this.world.grid.isPath(c.tx, c.ty)) continue;
      const r = this.world.builder.placePath(c.tx, c.ty);
      if (!r.ok && r.reason !== 'outOfBounds') this.report(r);
    }
  }

  handleClick(tile, pointer) {
    const { world } = this;
    const b = world.builder;
    this.lastPainted = null;
    switch (this.tool.type) {
      case 'enclosure': {
        if (this.dragStart) this.report(b.placeEnclosure(this.dragStart.tx, this.dragStart.ty, tile.tx, tile.ty, this.tool.habitat));
        this.dragStart = null;
        break;
      }
      case 'decoration':
      case 'snack':
      case 'souvenir':
        this.report(b.placeBuilding(this.tool.type, tile.tx, tile.ty));
        break;
      case 'demolish':
        this.report(b.demolish(tile.tx, tile.ty));
        break;
      case 'feeder': {
        const r = this.report(b.placeFeeder(tile.tx, tile.ty));
        if (r.ok && r.moved) this.ui.toast(t('event.feederMoved'));
        break;
      }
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
        this.selectAt(tile, pointer);
        break;
      default:
        break;
    }
    this.drawGhost(tile);
  }

  selectAt(tile, pointer) {
    const { world } = this;
    const p = pointer.positionToCamera(this.cameras.main);
    // sprites first (escaped monsters are clickable to catch them)
    let best = null;
    for (const [id, e] of this.entitySprites) {
      if (!e.sprite.getBounds().contains(p.x, p.y)) continue;
      if (!best || e.sprite.depth > best.e.sprite.depth || (e.kind === 'monster' && best.e.kind !== 'monster')) best = { id, e };
    }
    if (best && best.e.kind === 'monster') {
      const m = world.monsters.get(best.id);
      if (m && m.state === 'escaped') {
        world.catchMonster(m.id);
        this.ui.onEvent({ type: 'caught', speciesId: m.speciesId });
        return;
      }
      this.ui.select({ kind: 'monster', id: best.id });
      return;
    }
    if (best && best.e.kind === 'visitor') {
      this.ui.select({ kind: 'visitor', id: best.id });
      return;
    }
    // building sprites are taller than their tiles: test their image bounds too
    let bestB = null;
    for (const [id, s] of this.buildingSprites) {
      if (s.getBounds().contains(p.x, p.y) && (!bestB || s.depth > bestB.s.depth)) bestB = { id, s };
    }
    if (bestB) {
      const bld = world.builder.buildings.get(bestB.id);
      if (bld) {
        this.ui.select({ kind: 'building', id: bld.id, type: bld.type });
        return;
      }
    }
    const t = world.grid.getTile(tile.tx, tile.ty);
    if (!t || !t.occupant) {
      this.ui.select(null);
      return;
    }
    const enc = world.builder.enclosures.get(t.occupant);
    if (enc) {
      this.ui.select({ kind: 'enclosure', id: enc.id });
      return;
    }
    const bld = world.builder.buildings.get(t.occupant);
    if (bld) this.ui.select({ kind: 'building', id: bld.id, type: bld.type });
  }

  drawGhost(tile) {
    const g = this.ghost;
    g.clear();
    const { grid } = this.world;
    const type = this.tool.type;
    if (type === 'select') return;
    const diamondAt = (tx, ty, ok) => {
      const c = tileToScreen(tx, ty);
      const pts = [{ x: c.x, y: c.y - 16 }, { x: c.x + 32, y: c.y }, { x: c.x, y: c.y + 16 }, { x: c.x - 32, y: c.y }];
      g.fillStyle(ok ? 0x52b788 : 0xe63946, 0.45);
      g.fillPoints(pts, true);
    };
    if (type === 'enclosure' && this.dragStart) {
      const x0 = Math.min(this.dragStart.tx, tile.tx), x1 = Math.max(this.dragStart.tx, tile.tx);
      const y0 = Math.min(this.dragStart.ty, tile.ty), y1 = Math.max(this.dragStart.ty, tile.ty);
      let ok = x1 > x0 && y1 > y0;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!grid.isFree(x, y)) ok = false;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (grid.inBounds(x, y)) diamondAt(x, y, ok);
      this.ui.hint(`${(x1 - x0 + 1)} × ${(y1 - y0 + 1)}`);
      return;
    }
    if (!grid.inBounds(tile.tx, tile.ty)) return;
    if (type === 'demolish') {
      const t = grid.getTile(tile.tx, tile.ty);
      diamondAt(tile.tx, tile.ty, false);
      if (!t.occupant && t.ground !== 'path') g.clear();
      return;
    }
    if (type === 'feeder') {
      const t = grid.getTile(tile.tx, tile.ty);
      const enc = t.occupant && this.world.builder.enclosures.get(t.occupant);
      diamondAt(tile.tx, tile.ty, !!enc && FEEDER_HABITATS.includes(enc.habitat));
      return;
    }
    if (type === 'placeMonster') {
      const t = grid.getTile(tile.tx, tile.ty);
      const enc = t.occupant && this.world.builder.enclosures.get(t.occupant);
      const sp = this.tool.speciesId;
      const ok = !!enc && enc.habitat === this.tool.habitat
        && (enc.monsterIds.length === 0 || enc.speciesId === sp)
        && enc.monsterIds.length < capacity(enc, sp);
      diamondAt(tile.tx, tile.ty, ok);
      return;
    }
    diamondAt(tile.tx, tile.ty, grid.isFree(tile.tx, tile.ty));
  }
}
