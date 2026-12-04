import { BALANCE } from '../config/balance.js';
import { distanceToCable } from './zipline.js';
import { findPath } from './pathfinding.js';
import { appeal, decorCount } from './monsters.js';
import { HABITAT_APPEAL } from '../config/species.js';
import { walkStraight, doorOf } from './parking.js';
import { readsLectern } from './lectern.js';
import { pathFurnitureAt } from './pathfurniture.js';
import { stationLayout } from './train-track.js';
import { showCalled, showLeft, goToShow, leaveShow } from './feeding.js';
import { crossingBusy } from './train-run.js';
import { labyrinthOf, mazeRoute } from './labyrinth.js';
import { trainOption, joinQueue } from './train.js';
import { minigolfOf, joinMinigolf, updateGolfer } from './minigolf.js';
import { veilleeOf, joinVeillee, updateVeilleeVisitor, takesVisitors } from './veillee.js';
import { ensureNeeds, needOf, needFor, drink, needDrain, nearestService, NEED_GIVE_UP_SEC } from './needs.js';
import { fountainTile, joinFountain, updateFountainVisitor } from './fountain.js';
import { toiletsTile, joinToilets, updateToiletsVisitor } from './toilets.js';
import { enterRefuge, updateRefugeVisitor, rainDrain } from './refuge.js';
import { readParkMap } from './parkmap.js';
import { ensureInjury, updateInjury, hurtWithNoPost } from './injury.js';
import { firstAidTile, joinFirstAid, updateFirstAidVisitor } from './firstaid.js';
import { banquetTile, goEat, joinBanquet, updateBanquetVisitor } from './banquet.js';

// tiles / s (2.5 m per tile in the 3D view): a brisk walk, 1.5 m/s, and a run, 3.4 m/s, matching the stride of
// their walk and run animations (ANIM_FPS.person, src/render/sprites.js), so their feet do not slide
export const WALK_SPEED = 0.6;
export const RUN_SPEED = 1.35;
const FLEE_SPEED = RUN_SPEED;
const WATCH_SEC = 5;
const SHOP_SEC = 2;
const MAX_TARGETS = 3;
// (the walks between two enclosures take that long: they used to walk 2.5 times faster)
const MAX_AGE_SEC = 300;
const HUNGRY_AFTER_SEC = 150;
const STUCK_GIVE_UP_SEC = 20;
// where one sees to its needs (src/sim/needs.js), besides the snack stands for a drink
const THIRST_SERVICES = ['fountain', 'banquet']; // (the banquet's fountain: src/sim/banquet.js)
const TOILET_SERVICES = ['toilets'];
// the tile to walk to, for a service that has its own (null: the path tile next to it nearest to the visitor)
const serviceTile = (ctx, b) => {
  if (b.type === 'firstAid') return firstAidTile(ctx.grid, b) ?? false;
  if (b.type === 'banquet') return banquetTile(ctx.grid, b) ?? false;
  if (b.type === 'fountain') return fountainTile(ctx.grid, b) ?? false;
  if (b.type === 'toilets') return toiletsTile(ctx.grid, b) ?? false;
  return null;
};

let nextVisitorId = 1;

// Saved games: new ids must not reuse the ones already in the loaded game.
export function reserveVisitorIds(n) {
  nextVisitorId = Math.max(nextVisitorId, n + 1);
}

export function spawnIntervalSec(reputation, ticketPrice) {
  return (BALANCE.visitorBaseIntervalSec / (0.5 + reputation / 2)) * (ticketPrice / BALANCE.ticketPriceRef);
}

export function createVisitor(entrance, variant = 0) {
  return {
    id: `vis${nextVisitorId++}`,
    variant,
    pos: { x: entrance.tx, y: entrance.ty },
    tile: { tx: entrance.tx, ty: entrance.ty },
    state: 'walking', // 'walking' | 'watching' | 'shopping' | 'maze' | 'golf' | 'veillee' | 'fleeing' | 'leaving' | 'gone'
    //                   (came by car: 'arriving' from the car park to the entrance, 'toCar' back to it)
    //                   (the Petit Train, src/sim/train.js: 'queuing' at its station, 'riding' aboard, with v.ride)
    mood: 'happy', // 'happy' | 'bored' | 'hungry' | 'thirsty' | 'pressed' | 'scared' | 'hurt' (its needs: src/sim/needs.js)
    satisfaction: 0.4,
    path: null,
    target: null, // { kind: 'enclosure'|'snack'|'souvenir'|'show'|'train'|'exit', id?, tile }
    showCall: null, // the feeding platform whose show it was called to (src/sim/feeding.js)
    grass: false, // true when walking over grass because no path exists
    timer: 0,
    age: 0,
    visited: 0,
    ate: false,
    boughtSouvenir: false,
    stuck: 0,
  };
}

// The car a visitor came in, if it is still in the car park.
function carOf(v, ctx) {
  return (v.carId && ctx.parking?.cars.find((c) => c.id === v.carId)) || null;
}

export function scare(visitor) {
  // (in the labyrinth, its high walls keep it out of reach)
  // (aboard the Petit Train, a passenger is sheltered: src/sim/train-run.js has its own alert)
  // (at the mini-golf, src/sim/minigolf.js, its staff keeps an eye on the players: they finish their round)
  // (at the Veillée des légendes, src/sim/veillee.js, the story holds them: they stay seated)
  // (at the toilets, src/sim/toilets.js, it sees to its need first)
  // (at the first-aid post, src/sim/firstaid.js, it is in a safe place)
  if (['gone', 'fleeing', 'maze', 'golf', 'veillee', 'riding', 'toilets', 'firstAid'].includes(visitor.state)) return;
  // scared in the queue of the Petit Train, it leaves it (the train drops its id) from its tile
  if (visitor.state === 'queuing') visitor.pos = { x: visitor.tile.tx, y: visitor.tile.ty };
  // at a banquet (src/sim/banquet.js), it runs off from the path in front of it
  if (visitor.state === 'banquet') {
    const t = visitor.feast?.from ?? visitor.tile;
    Object.assign(visitor, { pos: { x: t.tx, y: t.ty }, tile: { tx: t.tx, ty: t.ty }, feast: null, route: null });
  }
  visitor.state = 'fleeing';
  visitor.mood = 'scared';
  // a fright (src/sim/injury.js): it runs to a first-aid post if there is one
  visitor.hurt = { kind: 'fright' };
  visitor.satisfaction = Math.max(0, visitor.satisfaction - 0.5);
  visitor.target = null;
  visitor.path = null;
}

export function updateVisitor(v, ctx, dt) {
  if (v.state === 'gone') return;
  // between the car park and the entrance, on the lawn outside the park
  if (v.state === 'arriving') {
    if (walkStraight(v, { x: ctx.entrance.tx, y: ctx.entrance.ty }, dt)) {
      v.state = 'walking';
      v.tile = { tx: ctx.entrance.tx, ty: ctx.entrance.ty };
    }
    return;
  }
  if (v.state === 'toCar') {
    const car = carOf(v, ctx);
    if (!car || walkStraight(v, doorOf(ctx.parking, car.place), dt)) v.state = 'gone';
    return;
  }
  // the Petit Train (src/sim/train.js) moves them: they neither walk, nor get bored, nor age out meanwhile
  if (v.state === 'queuing' || v.state === 'riding') {
    if (!onTrain(v, ctx)) Object.assign(v, { state: 'walking', target: null, path: null, ride: null });
    updateMood(v);
    return;
  }
  v.age += dt;
  decorationBonus(v, ctx, dt);
  // thirsty, needing the toilets (src/sim/needs.js): less pleased until it has seen to it
  ensureNeeds(v, ctx.rng, ctx.temperature);
  needDrain(v, dt);
  // hurt (src/sim/injury.js): a small injury or feeling faint, now and then; with no first-aid post, it walks on
  ensureInjury(v);
  updateInjury(v, ctx.temperature);
  if (v.hurt && !hurtTarget(v, ctx)) hurtWithNoPost(v);
  else if (v.hurt && (v.state === 'walking' || v.state === 'leaving') && v.target?.kind !== 'firstAid') {
    v.state = 'walking';
    v.target = null;
    v.path = null;
  }
  // and out in the rain (src/sim/weather.js, refuge.js)
  rainDrain(v, ctx, dt);

  if (v.state === 'maze') {
    walkMaze(v, ctx, dt);
    updateMood(v);
    return;
  }
  // at the mini-golf (src/sim/minigolf.js): waiting at its window, served, then its 12 holes
  if (v.state === 'golf') {
    updateGolfer(v, ctx, dt);
    updateMood(v);
    return;
  }
  // at the Veillée des légendes (src/sim/veillee.js): to its seat, seated for the story, then out
  if (v.state === 'veillee') {
    updateVeilleeVisitor(v, ctx, dt);
    updateMood(v);
    return;
  }

  // in a rain shelter (src/sim/refuge.js): to its place, waiting for the rain to stop, out
  if (v.state === 'sheltering') {
    updateRefugeVisitor(v, ctx, dt);
    updateMood(v);
    return;
  }
  // at the toilets (src/sim/toilets.js): in line, in a cabin, out
  if (v.state === 'toilets') {
    updateToiletsVisitor(v, ctx, dt);
    updateMood(v);
    return;
  }
  // at a banquet (src/sim/banquet.js): eating at a table, drinking at its fountain, under its shelter
  if (v.state === 'banquet') {
    updateBanquetVisitor(v, ctx, dt);
    updateMood(v);
    return;
  }
  // at the first-aid post (src/sim/firstaid.js): waiting, cared for, out
  if (v.state === 'firstAid') {
    updateFirstAidVisitor(v, ctx, dt);
    updateMood(v);
    return;
  }
  // at the Kelpie's drinking fountain (src/sim/fountain.js): to a post, drinking, back on the path
  if (v.state === 'fountain') {
    updateFountainVisitor(v, ctx, dt);
    updateMood(v);
    return;
  }

  if (v.state === 'watching' || v.state === 'shopping') {
    // at a feeding show: on its tile, it steps to its own spot along the railing (src/sim/feeding.js goToShow)
    if (v.target?.kind === 'show' && v.target.spot) walkStraight(v, v.target.spot, dt);
    v.timer -= dt;
    if (v.timer <= 0) {
      v.state = 'walking';
      v.target = null;
      v.reading = null;
    }
    updateMood(v);
    return;
  }

  // a need left unmet too long: it gives up and leaves the park
  if (v.state === 'walking' && needFor(v) > NEED_GIVE_UP_SEC && v.target?.kind !== 'exit') {
    v.state = 'leaving';
    v.target = exitTarget(ctx);
    v.path = null;
  }
  if (!v.target && v.showCall) answerShowCall(v, ctx);
  if (!v.target) chooseTarget(v, ctx);
  if (!v.path) planPath(v, ctx);
  if (v.path) move(v, ctx, dt);
  else {
    v.stuck += dt;
    if (v.stuck > STUCK_GIVE_UP_SEC) v.state = 'gone';
  }
  updateMood(v);
}

// Through the labyrinth (src/sim/labyrinth.js), point after point of its way; out of it on the path at its exit,
// happier. Its labyrinth demolished meanwhile: it is put back on the path at its entrance.
function walkMaze(v, ctx, dt) {
  const b = ctx.builder.buildings.get(v.target?.id);
  if (!b || !v.route?.length) {
    const back = v.mazeFrom ?? v.tile;
    Object.assign(v, { state: 'walking', target: null, path: null, route: null, mazeFrom: undefined });
    v.pos = { x: back.tx, y: back.ty };
    v.tile = { tx: back.tx, ty: back.ty };
    return;
  }
  let budget = dt;
  while (budget > 0 && v.route.length) {
    const p = v.route[0];
    const d = Math.hypot(p.x - v.pos.x, p.y - v.pos.y);
    const t = d / WALK_SPEED;
    if (t > budget) {
      walkStraight(v, p, budget);
      return;
    }
    v.pos = { x: p.x, y: p.y };
    v.route.shift();
    budget -= t;
  }
  if (v.route.length) return;
  const out = labyrinthOf(b).footOut;
  v.satisfaction = Math.min(1, v.satisfaction + BALANCE.labyrinthSatisfaction);
  b.visitorsDone = (b.visitorsDone ?? 0) + 1;
  Object.assign(v, { state: 'walking', target: null, path: null, route: null, mazeFrom: undefined, tile: { ...out } });
  v.pos = { x: out.tx, y: out.ty };
}

// Whether a queuing or riding visitor still is in the queue or aboard of its train.
function onTrain(v, ctx) {
  const train = v.state === 'riding' ? ctx.trains?.get(v.ride?.trainId) : ctx.trains?.get(v.target?.id);
  if (!train) return false;
  return (v.state === 'riding' ? train.run.passengers : train.queue).includes(v.id);
}

// Called to a feeding show while busy: now free, it goes, if the show is not over.
function answerShowCall(v, ctx) {
  const b = ctx.builder.buildings.get(v.showCall);
  if (v.state === 'walking' && showCalled(b)) goToShow(v, ctx, b);
  else leaveShow(v);
}

function updateMood(v) {
  if (v.state === 'fleeing') v.mood = 'scared';
  else if (v.hurt) v.mood = 'hurt';
  else if (needOf(v) === 'thirst') v.mood = 'thirsty';
  else if (needOf(v) === 'toilet') v.mood = 'pressed';
  else if (v.age > HUNGRY_AFTER_SEC && !v.ate) v.mood = 'hungry';
  else if (v.satisfaction < 0.3) v.mood = 'bored';
  else v.mood = 'happy';
}

function decorationBonus(v, ctx, dt) {
  const r = BALANCE.decorationRadius;
  // near the cable of a zipline: watching the rides is as pleasant as a decoration
  for (const z of ctx.builder.ziplines?.values() ?? []) {
    if (distanceToCable(z, v.pos.x, v.pos.y) <= BALANCE.ziplineWatchRadius) {
      v.satisfaction = Math.min(1, v.satisfaction + 0.02 * dt);
      return;
    }
  }
  for (const b of ctx.builder.buildings.values()) {
    if (b.type !== 'decoration') continue;
    if (Math.abs(b.x0 - v.pos.x) <= r && Math.abs(b.y0 - v.pos.y) <= r) {
      v.satisfaction = Math.min(1, v.satisfaction + 0.02 * dt);
      return;
    }
  }
}

function shopsOfType(ctx, type) {
  return [...ctx.builder.buildings.values()].filter((b) => b.type === type && ctx.builder.touchesPath(b.id));
}

function pick(list, rng) {
  return list[Math.floor(rng() * list.length)];
}

function targetFor(ctx, kind, id) {
  let tiles = ctx.builder.accessTiles(id);
  // an enclosure with a lectern: often, one of the tiles in front of it, to read it
  if (kind === 'enclosure') {
    const front = tiles.filter((t) => readsLectern(ctx.builder, t, id));
    if (front.length && ctx.rng() < BALANCE.lecternPreference) tiles = front;
  }
  return tiles.length ? { kind, id, tile: pick(tiles, ctx.rng) } : null;
}

// The access tile of the station of the Petit Train, where its queue starts.
function trainTarget(train) {
  return { kind: 'train', id: train.id, tile: { ...stationLayout(train.station).access } };
}

function exitTarget(ctx) {
  return { kind: 'exit', tile: { ...ctx.entrance } };
}

// Sum of the appeal of the monsters on show in the enclosure (more with decorations), or null if none is there.
export function enclosureAppeal(e, ctx) {
  let total = null;
  for (const id of e.monsterIds) {
    const m = ctx.monsters.get(id);
    // hidden in its shelter it is not seen; resting at the entrance, a little less
    if (m && m.state === 'enclosed') {
      const seen = m.shelter === 'inside' ? 0 : m.shelter === 'entrance' ? BALANCE.shelterEntranceAppeal : 1;
      total = (total || 0) + appeal(m) * seen;
    }
  }
  return total === null ? null : total * (1 + decorCount(e) * BALANCE.decorAppeal) * (HABITAT_APPEAL[e.habitat] ?? 1);
}

function chooseTarget(v, ctx) {
  const { rng } = ctx;
  // hurt, or fleeing a monster: to the nearest first-aid post; fleeing with none, out of the park
  const care = v.hurt && hurtTarget(v, ctx);
  if (care) {
    v.target = care;
    return;
  }
  if (v.state === 'fleeing') {
    v.target = exitTarget(ctx);
    return;
  }
  // its need first (src/sim/needs.js): the nearest place to see to it, if there is one
  if (needTarget(v, ctx)) return;
  const done = v.visited >= MAX_TARGETS || v.age > MAX_AGE_SEC;
  if (!done && v.age > HUNGRY_AFTER_SEC && !v.ate) {
    const snack = pick(shopsOfType(ctx, 'snack'), rng);
    if (snack) {
      v.target = targetFor(ctx, 'snack', snack.id);
      if (v.target) return;
    }
  }
  if (!done) {
    const options = [];
    for (const e of ctx.builder.enclosures.values()) {
      const total = enclosureAppeal(e, ctx);
      if (total === null || !ctx.builder.touchesPath(e.id)) continue;
      options.push({ e, w: total + 0.5 });
    }
    // and the labyrinths it has not been through yet (their entrance on a path)
    if (!v.mazed) {
      for (const b of ctx.builder.buildings.values()) {
        if (b.type !== 'labyrinth') continue;
        const f = labyrinthOf(b).footIn;
        if (ctx.grid.isWalkable(f.tx, f.ty)) options.push({ maze: b, tile: f, w: BALANCE.labyrinthAppeal });
      }
    }
    // and the mini-golfs, once (their entrance on a path), fewer takers when its window has a long queue
    if (!v.golfed) {
      for (const b of ctx.builder.buildings.values()) {
        if (b.type !== 'minigolf') continue;
        const f = minigolfOf(b).footIn;
        const waiting = b.golfQueue?.length ?? 0;
        if (ctx.grid.isWalkable(f.tx, f.ty) && waiting < BALANCE.minigolfQueueMax) options.push({ golf: b, tile: f, w: BALANCE.minigolfAppeal / (1 + waiting / 3) });
      }
    }
    // the Veillée des légendes, once, in the evening while it gathers its audience (its way in on a path)
    if (!v.veilleeSeen) {
      for (const b of ctx.builder.buildings.values()) {
        if (b.type !== 'veillee' || !takesVisitors(b)) continue;
        const f = veilleeOf(b).foot;
        if (ctx.grid.isWalkable(f.tx, f.ty)) options.push({ veillee: b, tile: f, w: BALANCE.veilleeAppeal });
      }
    }
    // the Petit Train, once (src/sim/train.js)
    const train = ctx.trains?.size ? trainOption(ctx, v) : null;
    if (train) options.push(train);
    if (options.length) {
      let r = rng() * options.reduce((s, o) => s + o.w, 0);
      let chosen = options[options.length - 1];
      for (const o of options) {
        r -= o.w;
        if (r <= 0) { chosen = o; break; }
      }
      v.target = chosen.maze ? { kind: 'labyrinth', id: chosen.maze.id, tile: { ...chosen.tile } }
        : chosen.golf ? { kind: 'minigolf', id: chosen.golf.id, tile: { ...chosen.tile } }
        : chosen.veillee ? { kind: 'veillee', id: chosen.veillee.id, tile: { ...chosen.tile } } : chosen.train ? trainTarget(chosen.train) : targetFor(ctx, 'enclosure', chosen.e.id);
      if (v.target) return;
    }
  }
  if (!v.boughtSouvenir && rng() < v.satisfaction) {
    const shop = pick(shopsOfType(ctx, 'souvenir'), rng);
    if (shop) {
      v.target = targetFor(ctx, 'souvenir', shop.id);
      if (v.target) return;
    }
  }
  v.state = 'leaving';
  v.target = exitTarget(ctx);
}

// Thirsty: to the nearest drinking fountain (free) or snack stand (a drink, bought); needing the toilets: to the
// nearest toilets. False if there is none.
// The nearest first-aid post whose entrance is on a path, as a target (null: none).
function hurtTarget(v, ctx) {
  const s = nearestService(ctx, v, ['firstAid'], serviceTile);
  return s && { kind: 'firstAid', id: s.b.id, tile: s.tile };
}

function needTarget(v, ctx) {
  const need = needOf(v);
  if (!need) return false;
  const s = need === 'thirst' ? nearestService(ctx, v, ['snack', ...THIRST_SERVICES], serviceTile) : nearestService(ctx, v, TOILET_SERVICES, serviceTile);
  if (!s) return false;
  v.target = { kind: s.b.type, id: s.b.id, tile: s.tile, need };
  return true;
}

function planPath(v, ctx) {
  // the tile we were heading to may have been demolished or built over: pick again
  if (v.target.kind !== 'exit' && !ctx.grid.isWalkable(v.target.tile.tx, v.target.tile.ty)) {
    v.target = null;
    chooseTarget(v, ctx);
  }
  const from = v.tile;
  const to = v.target.tile;
  const grassAllowed = v.state === 'fleeing';
  let path = findPath(ctx.grid, from, to, { allowGrass: grassAllowed });
  v.grass = grassAllowed;
  if (!path && v.target.kind !== 'exit') {
    // target unreachable: give up on it and head out
    v.state = 'leaving';
    v.target = exitTarget(ctx);
    path = findPath(ctx.grid, from, v.target.tile);
  }
  if (!path) {
    path = findPath(ctx.grid, from, v.target.tile, { allowGrass: true });
    v.grass = true;
  }
  v.path = path;
  if (path) v.stuck = 0;
}

function canEnter(v, ctx, tile) {
  const t = ctx.grid.getTile(tile.tx, tile.ty);
  if (!t) return false;
  if (tile.tx === v.target.tile.tx && tile.ty === v.target.tile.ty && v.target.kind === 'exit') return t.occupant === null;
  if (t.bridge || t.tunnel || t.platform) return true;
  if (t.occupant !== null) return false;
  return v.grass || t.ground === 'path';
}

// Walking past a cash machine (on a tile next to it), a visitor takes cash, once: it then spends more.
export function takeCash(v, ctx) {
  if (v.cash) return;
  const { grid, builder } = ctx;
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const t = grid.inBounds(v.tile.tx + dx, v.tile.ty + dy) && grid.getTile(v.tile.tx + dx, v.tile.ty + dy);
    // (one standing on a path takes no tile: src/sim/pathfurniture.js)
    const b = t && (t.occupant ? builder.buildings.get(t.occupant) : pathFurnitureAt(builder, v.tile.tx + dx, v.tile.ty + dy));
    if (b?.type === 'atm') {
      v.cash = true;
      return;
    }
  }
}

function move(v, ctx, dt) {
  // (fleeing, or running to a shelter from the rain)
  let budget = (v.state === 'fleeing' ? FLEE_SPEED : v.target?.kind === 'refuge' || v.target?.what === 'shelter' ? RUN_SPEED : WALK_SPEED) * dt;
  while (budget > 0) {
    if (v.path.length === 0) {
      arrive(v, ctx);
      return;
    }
    const next = v.path[0];
    const atTile = v.pos.x === v.tile.tx && v.pos.y === v.tile.ty;
    // a level crossing the Petit Train is engaged on: wait here, keeping the path (unless standing on one already)
    if (atTile && crossingBusy(ctx, next.tx, next.ty) && !crossingBusy(ctx, v.tile.tx, v.tile.ty)) return;
    if (atTile && !canEnter(v, ctx, next)) {
      v.path = null; // re-plan next update
      return;
    }
    const dx = next.tx - v.pos.x, dy = next.ty - v.pos.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= budget) {
      v.pos.x = next.tx;
      v.pos.y = next.ty;
      v.tile = { tx: next.tx, ty: next.ty };
      takeCash(v, ctx);
      // in front of a park map: now and then it stops to read it (src/sim/parkmap.js)
      readParkMap(v, ctx);
      if (v.state === 'watching') return;
      v.path.shift();
      budget -= dist;
    } else {
      v.pos.x += (dx / dist) * budget;
      v.pos.y += (dy / dist) * budget;
      budget = 0;
    }
  }
}

function arrive(v, ctx) {
  const target = v.target;
  v.path = null;
  if (target.kind === 'exit') {
    // came by car: back to it (it leaves once all its passengers are in)
    v.state = carOf(v, ctx) ? 'toCar' : 'gone';
    return;
  }
  if (target.kind === 'enclosure') {
    const e = ctx.builder.enclosures.get(target.id);
    const total = e ? enclosureAppeal(e, ctx) : null;
    if (total !== null) {
      // from a bridge, right above the monsters: more
      // and from a tunnel under a basin, right under them: even more
      // and from a feeding platform, above the basin: a little more
      const view = ctx.grid.isBridge(v.tile.tx, v.tile.ty) ? 1 + BALANCE.bridgeViewBonus
        : ctx.grid.isTunnel(v.tile.tx, v.tile.ty) ? 1 + BALANCE.tunnelViewBonus
        : ctx.grid.getTile(v.tile.tx, v.tile.ty)?.platform ? 1 + BALANCE.feedingDeckViewBonus : 1;
      // and with a lectern touching its tile, it reads about the monster: a little more, and it stays longer
      const reads = readsLectern(ctx.builder, v.tile, e.id);
      v.satisfaction = Math.min(1, v.satisfaction + (total / 50) * view + (reads ? BALANCE.lecternSatisfaction : 0));
      v.state = 'watching';
      v.timer = WATCH_SEC * (1 + decorCount(e) * BALANCE.decorWatch) * (reads ? 1 + BALANCE.lecternWatch : 1);
    } else {
      v.target = null;
    }
    v.visited++;
    return;
  }
  if (target.kind === 'train') {
    // at the station of the Petit Train: it queues (src/sim/train.js), or, gone, full or out of service, forgets it
    if (!joinQueue(ctx.trains?.get(target.id), v)) v.target = null;
    return;
  }
  if (target.kind === 'show') {
    // at a feeding show (src/sim/feeding.js): it watches until its end (and a little more); too late, it forgets
    const b = ctx.builder.buildings.get(target.id);
    if (showCalled(b)) {
      v.state = 'watching';
      v.timer = showLeft(b) + 1;
    } else leaveShow(v);
    return;
  }
  if (target.kind === 'labyrinth') {
    // at the path in front of its entrance: in it, by its own way (src/sim/labyrinth.js)
    const b = ctx.builder.buildings.get(target.id);
    v.visited++;
    if (b) {
      v.state = 'maze';
      v.mazed = true;
      v.mazeFrom = { ...v.tile };
      v.route = mazeRoute(b, ctx.rng);
    } else v.target = null;
    return;
  }
  if (target.kind === 'veillee') {
    // at the foot of its way in: a seat of its own (src/sim/veillee.js), or, none left or too late, it forgets it
    v.visited++;
    if (!joinVeillee(v, ctx, ctx.builder.buildings.get(target.id))) v.target = null;
    return;
  }
  if (target.kind === 'minigolf') {
    // at the path in front of its window: in its queue (src/sim/minigolf.js), or, too many waiting, it forgets it
    v.visited++;
    if (!joinMinigolf(v, ctx, ctx.builder.buildings.get(target.id))) v.target = null;
    return;
  }
  if (target.kind === 'refuge') {
    // at the foot of a rain shelter: in, to the place kept for it (src/sim/refuge.js); the rain over, it forgets it
    if (!enterRefuge(v, ctx, ctx.builder.buildings.get(target.id))) v.target = null;
    return;
  }
  if (target.kind === 'toilets') {
    // at their foot: in line for a cabin (src/sim/toilets.js); gone or every line full, it forgets them
    if (!joinToilets(v, ctx, ctx.builder.buildings.get(target.id))) v.target = null;
    return;
  }
  if (target.kind === 'banquet') {
    // at its foot: in, to its place, its fountain or its shelter (src/sim/banquet.js); gone or lost, it forgets it
    if (!joinBanquet(v, ctx, ctx.builder.buildings.get(target.id))) v.target = null;
    return;
  }
  if (target.kind === 'firstAid') {
    // at its foot: in its queue (src/sim/firstaid.js); gone or its queue full, as if there were no post
    if (!joinFirstAid(v, ctx, ctx.builder.buildings.get(target.id))) {
      hurtWithNoPost(v);
      v.target = null;
    }
    return;
  }
  if (target.kind === 'fountain') {
    // in front of the drinking fountain: to a post, or waiting for one (src/sim/fountain.js); gone, it forgets it
    if (!joinFountain(v, ctx, ctx.builder.buildings.get(target.id))) v.target = null;
    return;
  }
  // thirsty at a snack stand: a drink (src/sim/needs.js)
  if (target.kind === 'snack' && target.need === 'thirst' && ctx.builder.buildings.has(target.id)) {
    ctx.wallet.earn(BALANCE.drinkPrice * (v.cash ? BALANCE.atmSpendBonus : 1));
    drink(v, ctx.rng);
    v.state = 'shopping';
    v.timer = SHOP_SEC;
    return;
  }
  if (target.kind === 'snack' && ctx.builder.buildings.has(target.id)) {
    ctx.wallet.earn(BALANCE.snackPrice * (v.cash ? BALANCE.atmSpendBonus : 1));
    v.ate = true;
    // with a banquet near, a place left: it goes and eats there (src/sim/banquet.js)
    if (goEat(v, ctx)) return;
    v.state = 'shopping';
    v.timer = SHOP_SEC;
    return;
  }
  if (target.kind === 'souvenir' && ctx.builder.buildings.has(target.id)) {
    ctx.wallet.earn(BALANCE.souvenirPrice * (v.cash ? BALANCE.atmSpendBonus : 1));
    v.boughtSouvenir = true;
    v.state = 'shopping';
    v.timer = SHOP_SEC;
    return;
  }
  v.target = null;
}
