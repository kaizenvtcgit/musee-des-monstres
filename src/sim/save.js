// Saving and loading a whole game as plain JSON data (no browser code here: see src/save/ for storage).
import { BALANCE } from '../config/balance.js';
import { World } from './world.js';
import { reserveMonsterIds } from './monsters.js';
import { reserveVisitorIds } from './visitors.js';
import { reserveKeeperIds } from './staff.js';
import { reserveEggIds } from './expeditions.js';
import { markPlatform, showCalled, leaveShow } from './feeding.js';
import { markZipline } from './zipline.js';
import { markTrain } from './train.js';
import { newWeather } from './weather.js';

// Bump when the format changes in a way old saves cannot be read (and add a migration if possible).
export const SAVE_VERSION = 1;

const clone = (x) => (x === undefined ? null : JSON.parse(JSON.stringify(x)));
const idNumber = (id) => Number(String(id).match(/(\d+)$/)?.[1] ?? 0);
const maxId = (items) => items.reduce((m, x) => Math.max(m, idNumber(x.id)), 0);

export function serializeWorld(w) {
  return {
    version: SAVE_VERSION,
    savedAt: Date.now(),
    rng: w.rng.getState(),
    time: w.time,
    speed: w.speed,
    ticketPrice: w.ticketPrice,
    spawnTimer: w.spawnTimer,
    totalVisitors: w.totalVisitors,
    reputation: w.reputation,
    recentSatisfaction: [...w.recentSatisfaction],
    escapeTimes: [...w.escapeTimes],
    completedObjectives: [...w.completedObjectives],
    wallet: { money: w.wallet.money, totalEarned: w.wallet.totalEarned },
    grid: { w: w.grid.w, h: w.grid.h, tiles: w.grid.tiles.map((t) => [t.ground, t.occupant, t.bridge ?? null, t.tunnel ?? null]) },
    builder: {
      nextId: w.builder.nextId,
      enclosures: clone([...w.builder.enclosures.values()]),
      buildings: clone([...w.builder.buildings.values()]),
      bridges: clone([...w.builder.bridges.values()]),
      tunnels: clone([...w.builder.tunnels.values()]),
      ziplines: clone([...w.builder.ziplines.values()]),
      trains: clone([...w.builder.trains.values()]), // (the curve is a cache, rebuilt from the tiles)
    },
    monsters: clone([...w.monsters.values()]),
    visitors: clone(w.visitors),
    keepers: clone(w.keepers),
    expedition: clone(w.expeditionBase.active),
    hatchery: { eggs: clone(w.hatchery.eggs), storedIds: w.hatchery.stored.map((m) => m.id) },
    parking: clone(w.parking),
    weather: clone(w.weather),
  };
}

// Every place in a saved game (tiles x0..y1, tx / ty, positions x / y, in the grid's tiles, the car park's too),
// moved by (dx, dy). (Directions, dx / dy, are not places: left as they are.)
const PLACE_X = new Set(['x', 'x0', 'x1', 'tx']), PLACE_Y = new Set(['y', 'y0', 'y1', 'ty']);
function shiftPlaces(o, dx, dy) {
  if (Array.isArray(o)) { for (const x of o) shiftPlaces(x, dx, dy); return; }
  if (!o || typeof o !== 'object') return;
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'number') {
      if (PLACE_X.has(k)) o[k] = v + dx;
      else if (PLACE_Y.has(k)) o[k] = v + dy;
    } else shiftPlaces(v, dx, dy);
  }
}

// A game saved on a smaller park (40 x 40, before it grew), made a game of a w x h one: its tiles and everything in
// it moved so that its south edge stays the south edge (the entrance, the road and the car park still there) and
// it stays in the middle; the new land round it is grass.
export function growSave(data, w, h) {
  const ow = data.grid.w, oh = data.grid.h;
  if (ow > w || oh > h) throw new Error('Wrong map size');
  const dx = Math.floor(w / 2) - Math.floor(ow / 2), dy = h - oh;
  const out = JSON.parse(JSON.stringify(data));
  const tiles = Array.from({ length: w * h }, () => ['grass', null, null, null]);
  data.grid.tiles.forEach((t, i) => { tiles[(Math.floor(i / ow) + dy) * w + (i % ow) + dx] = t; });
  out.grid = { w, h, tiles };
  for (const key of ['builder', 'monsters', 'visitors', 'keepers', 'parking', 'expedition', 'hatchery']) shiftPlaces(out[key], dx, dy);
  return out;
}

// Returns a World ready to play, or throws if the data is not a valid save.
export function deserializeWorld(data) {
  if (!data || typeof data !== 'object') throw new Error('No save data');
  if (data.version !== SAVE_VERSION) throw new Error(`Unsupported save version ${data.version}`);
  const w = new World(1);
  loadInto(w, data);
  return w;
}

// The park of `w` (a world already being played: the views keep it) put back as `data` (serializeWorld of the same
// game, a moment ago): what Undo does (src/sim/undo.js).
export function restoreWorld(w, data) {
  w.grid.tiles.forEach((t) => {
    for (const k of Object.keys(t)) delete t[k];
    Object.assign(t, { ground: 'grass', occupant: null, bridge: null, stair: null, tunnel: null, ramp: null, axis: null, platform: null, door: null, staff: false, track: null, trackAxis: null });
  });
  for (const k of ['enclosures', 'buildings', 'bridges', 'tunnels', 'ziplines', 'trains']) w.builder[k].clear();
  w.monsters.clear();
  w.visitors.length = 0;
  w.keepers.length = 0;
  loadInto(w, JSON.parse(JSON.stringify(data)));
}

function loadInto(w, data) {
  w.rng.setState(data.rng);
  Object.assign(w, {
    time: data.time,
    speed: data.speed ?? 1,
    ticketPrice: data.ticketPrice,
    spawnTimer: data.spawnTimer,
    totalVisitors: data.totalVisitors,
    reputation: data.reputation,
    recentSatisfaction: data.recentSatisfaction,
    escapeTimes: data.escapeTimes,
    completedObjectives: new Set(data.completedObjectives),
  });
  // (a game saved before the weather: its first shower to come)
  w.weather = data.weather ?? newWeather(1);
  w.wallet.money = data.wallet.money;
  w.wallet.totalEarned = data.wallet.totalEarned;

  // a game saved on a smaller park: moved into the middle of the bigger one's south edge (see growSave)
  if (data.grid.w !== w.grid.w || data.grid.h !== w.grid.h) data = growSave(data, w.grid.w, w.grid.h);
  // the grid, the builder maps and the entity lists are shared with w.ctx: fill them in place
  data.grid.tiles.forEach(([ground, occupant, bridge, tunnel], i) => Object.assign(w.grid.tiles[i], { ground, occupant, bridge: bridge ?? null, stair: null, tunnel: tunnel ?? null, ramp: null, axis: null, platform: null, door: null, staff: false }));
  w.grid.version++;
  w.builder.nextId = data.builder.nextId;
  for (const e of data.builder.enclosures) w.builder.enclosures.set(e.id, e);
  for (const b of data.builder.buildings) {
    w.builder.buildings.set(b.id, b);
    if (b.type !== 'feedingPlatform') continue;
    markPlatform(w.grid, b); // its tiles and its door (src/sim/feeding.js)
    // a show under way is not taken up again: the next one in a full cycle
    if (b.showT !== null && b.showT !== undefined) Object.assign(b, { nextShowIn: BALANCE.feedingShowEverySec, warned: false });
    b.showT = null;
  }
  for (const b of data.builder.bridges ?? []) {
    w.builder.bridges.set(b.id, b);
    for (const s of b.stairs) w.grid.setStair(s.tx, s.ty, b.id, s.dx ? 'x' : 'y');
  }
  for (const t of data.builder.tunnels ?? []) { // (older saves have none)
    w.builder.tunnels.set(t.id, t);
    for (const r of t.ramps) w.grid.setRamp(r.tx, r.ty, t.id, r.dx ? 'x' : 'y');
  }
  // the Dragon's ziplines: their two tiles, tower sections and grounds rebuild them as they were (older saves: none)
  for (const z of data.builder.ziplines ?? []) {
    w.builder.ziplines.set(z.id, z);
    markZipline(w.grid, z);
  }
  // the Petit Train: the saved circuit; its station and its track marks come back from its tiles (older saves: none)
  for (const t of data.builder.trains ?? []) {
    w.builder.trains.set(t.id, t);
    markTrain(w.grid, t);
  }
  for (const m of data.monsters) w.monsters.set(m.id, m);
  w.visitors.push(...data.visitors);
  // the visitors of a show that is no more (dropped above, or its platform gone) go: none watches for ever
  for (const v of w.visitors) {
    const id = v.target?.kind === 'show' ? v.target.id : v.showCall;
    if (id && !showCalled(w.builder.buildings.get(id))) leaveShow(v);
  }
  w.keepers.push(...data.keepers);
  w.expeditionBase.active = data.expedition;
  w.parking = data.parking ?? null; // (older saves have none)
  w.hatchery.eggs = data.hatchery.eggs;
  w.hatchery.stored = data.hatchery.storedIds.map((id) => w.monsters.get(id)).filter(Boolean);
  // buildings that are bigger now (the expedition base: 3 x 3)
  for (const b of w.builder.buildings.values()) if (b.fixed) w.builder.growBuilding(b);

  w.builder.refreshTrains(w.monsters); // their status and what blocks them, from the grid as loaded

  reserveMonsterIds(maxId(data.monsters));
  reserveVisitorIds(maxId(data.visitors));
  reserveKeeperIds(maxId(data.keepers));
  reserveEggIds(maxId(data.hatchery.eggs));
}
