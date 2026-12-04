import { BALANCE } from '../config/balance.js';
import { ENCLOSURE_DECOR } from '../config/decor.js';
import { HABITAT_FAMILY } from '../config/species.js';
import { rectsOf, containsTile, tilesOf, fitBox } from './enclosure.js';
import { turns, faceToPath } from './facing.js';
import { checkBridge } from './bridge.js';
import { checkTunnel, tunnelOn } from './tunnel.js';
import { lecternSpotOk } from './lectern.js';
import { goesOnPath, pathSpotOk, pathFacing, pathFurnitureAt } from './pathfurniture.js';
import { checkPlatform, autoPlatformRot, markPlatform, layoutOf, underPontoon } from './feeding.js';
import { checkZipline, markZipline } from './zipline.js';
import { createTrain, markTrain, atQuay, circuitTiles, isStraightTile, trainStatus } from './train.js';
import { stationLayout, checkTrace, isClosed, settleBends } from './train-track.js';
import { checkLabyrinth, autoLabyrinthRot, labyrinthOf } from './labyrinth.js';
import { checkMinigolf, autoMinigolfRot, minigolfOf } from './minigolf.js';
import { checkVeillee, autoVeilleeRot, veilleeOf, newShow } from './veillee.js';
import { checkToilets, autoToiletsRot, newCabins } from './toilets.js';
import { checkFirstAid, autoFirstAidRot, newCare } from './firstaid.js';
import { checkBanquet, autoBanquetRot, newSeats, newShelter } from './banquet.js';
import { checkRefuge, autoRefugeRot, newPlaces } from './refuge.js';

const BUILDING_DEFS = {
  decoration: { size: 1, price: BALANCE.decorationCost },
  snack: { size: 1, price: BALANCE.snackCost },
  souvenir: { size: 1, price: BALANCE.souvenirCost },
  atm: { size: 1, price: BALANCE.atmCost }, // a cash machine (visitors walking past spend more: visitors.js)
  lectern: { size: 1, price: BALANCE.lecternCost }, // presents the monster of the enclosure beside it (lectern.js)
  fountain: { size: 1, price: BALANCE.fountainCost }, // the Kelpie's drinking fountain (fountain.js)
  parkMap: { size: 1, price: BALANCE.parkMapCost }, // the park map, a grimoire on a lectern (parkmap.js)
  expeditionBase: { size: 3, price: 0 }, // a big military tent (older saved games: 2 x 2, see growBuilding)
  hatchery: { size: 2, price: 0 },
  // the kraken feeding platform, 4 x 2 on the edge of a basin (its tiles: platformLayout in feeding.js, no `size`)
  feedingPlatform: { price: BALANCE.feedingShowCost },
  // the minotaur's labyrinth, 8 x 7 (its tiles: labyrinthLayout in labyrinth.js)
  labyrinth: { price: BALANCE.labyrinthCost },
  // the mini-golf of the monsters, 9 x 7 (its tiles: minigolfLayout in minigolf.js)
  minigolf: { price: BALANCE.minigolfCost },
  // the Veillée des légendes, 5 x 5 (its tiles: veilleeLayout in veillee.js)
  veillee: { price: BALANCE.veilleeCost },
  // the toilets, 3 x 3 (their tiles: toiletsLayout in toilets.js)
  toilets: { price: BALANCE.toiletsCost },
  // the Unicorn's first-aid post, 3 x 3 (its tiles: firstAidLayout in firstaid.js)
  firstAid: { price: BALANCE.firstAidCost },
  // the Pilferers' banquet, 7 x 6 (its tiles: banquetLayout in banquet.js)
  banquet: { price: BALANCE.banquetCost },
  // the gargoyle's rain shelter, 3 x 2 (its tiles: refugeLayout in refuge.js)
  refuge: { price: BALANCE.refugeCost },
};

const fail = (reason) => ({ ok: false, reason });

// The buildings that can be turned once placed (the stands, the shop, the garden decorations).
export const ROTATABLE_BUILDINGS = new Set(['snack', 'souvenir', 'decoration', 'lectern', 'atm', 'fountain', 'parkMap']);

// Tiles per side of a shelter (shelters of older saved games, without a size, are 2 x 2).
export const shelterSize = (s) => (s && s.size) || 2;

// Price of an enclosure dragged between two corner tiles (any order): its area x the price per tile.
// Used both to build it and to show its price while dragging, so the two always match.
export function enclosurePrice(ax, ay, bx, by) {
  const area = (Math.abs(bx - ax) + 1) * (Math.abs(by - ay) + 1);
  return area * BALANCE.enclosureCostPerTile;
}

export class Builder {
  constructor(grid, wallet) {
    this.grid = grid;
    this.wallet = wallet;
    // the grid asks it which tiles are the way into something (a level crossing there: src/sim/grid.js isCrossing)
    grid.entranceFoot = (tx, ty) => this.isStairFoot(tx, ty);
    this.enclosures = new Map();
    this.buildings = new Map();
    this.nextId = 1;
    // Set by World: called with the monster ids when their enclosure is demolished.
    // Must return true if all of them could be moved away.
    this.onEnclosureEmptied = () => true;
    // Set by World: true when a moving entity (escaped monster) stands on the tile.
    this.isBlocked = () => false;
    // "tx,ty" of path tiles that cannot be demolished (the entrance).
    this.protectedTiles = new Set();
    // Set by World: called when enclosure `fromId` was merged into `toId` (its monsters move over).
    this.onEnclosuresMerged = () => {};
    // Bridges over enclosures (src/sim/bridge.js): id -> { id, deck: [{tx,ty}], stairs: [{tx,ty,dx,dy}], price }.
    this.bridges = new Map();
    // Set by World: called with a bridge just taken down (who stood on it gets off).
    this.onBridgeRemoved = () => {};
    // Tunnels under water basins (src/sim/tunnel.js): id -> { id, tube: [{tx,ty}], ramps: [{tx,ty,dx,dy}], price }.
    this.tunnels = new Map();
    // Set by World: called with a tunnel just taken down (who was in it comes up).
    this.onTunnelRemoved = () => {};
    // Set by World: called with a feeding platform just demolished (who stood on it gets off).
    this.onPlatformRemoved = () => {};
    // The Dragon's ziplines (src/sim/zipline.js): id -> { id, start, end, sections, groundStart, groundEnd, sagRatio,
    // slope, towerTiles, platformTiles, price }. Their tiles are taken (occupant: the zipline's id).
    this.ziplines = new Map();
    // The Petit Train (src/sim/train.js): id -> the circuit { id, station, tiles, viewpoints, status, bad, ... }. One
    // station in V1. Its station is a building-like entity (its tiles' occupant is its id), its track tiles carry
    // `track`.
    this.trains = new Map();
    // Set by World: called with a circuit just taken down (its queue and its passengers get off, src/sim/train.js).
    this.onTrainRemoved = () => {};
    // Optional: the altitude of the ground at (x, y) in tiles (none: the map is flat, at altitude 0).
    this.terrainAt = null;
  }

  // A zipline from its tower on tile `start` to its platform on tile `end` (see checkZipline). Nothing is built nor
  // paid when it cannot go.
  placeZipline(start, end) {
    const r = checkZipline(this, start, end);
    if (!r.ok) return fail(r.reason);
    const busy = this.#onCircuit([...r.geometry.towerTiles, ...r.geometry.platformTiles]);
    if (busy) return fail(busy);
    if (!this.wallet.spend(r.price)) return fail('noMoney');
    const g = r.geometry;
    const id = `zip${this.nextId++}`;
    const z = {
      id, start: { tx: start.tx, ty: start.ty }, end: { tx: end.tx, ty: end.ty }, sections: g.sections,
      groundStart: g.groundStart, groundEnd: g.groundEnd, sagRatio: BALANCE.ziplineSag, slope: g.slope,
      towerTiles: g.towerTiles, platformTiles: g.platformTiles, price: r.price,
    };
    this.ziplines.set(id, z);
    markZipline(this.grid, z);
    this.refreshTrains();
    return { ok: true, id };
  }

  // Takes a zipline down (paid back like a building).
  removeZipline(id) {
    const z = this.ziplines.get(id);
    if (!z) return fail('nothing');
    markZipline(this.grid, z, null);
    this.ziplines.delete(id);
    this.wallet.earn(z.price * BALANCE.demolishRefund);
    return { ok: true, id };
  }

  // ---------------------------------------------------------------- the Petit Train

  // The circuit whose station or track is on this tile, or null.
  trainAt(tx, ty) {
    const t = this.grid.getTile(tx, ty);
    if (!t) return null;
    return this.trains.get(t.track) ?? this.trains.get(t.occupant) ?? null;
  }

  // Recomputes the status of every circuit (after anything that can block or free it).
  refreshTrains(monsters = null) {
    for (const train of this.trains.values()) {
      const r = trainStatus(this, train, monsters);
      train.status = r.status;
      train.bad = r.bad;
    }
  }

  // Whether a circuit that is running (its rame off the quay) needs one of the tiles of this rectangle: its track or
  // the inside corner of one of its bends.
  #trackBusy(x0, y0, x1, y1) {
    for (const train of this.trains.values()) {
      if (atQuay(train)) continue;
      if (circuitTiles(train).some((c) => c.tx >= x0 && c.tx <= x1 && c.ty >= y0 && c.ty <= y1)) return true;
    }
    return false;
  }

  // Why a construction on these tiles cannot go, as far as the circuits go: 'trackBusy' when it touches one of the
  // tiles a running circuit needs (#trackBusy), 'onTrack' when one is a track tile (a path only goes there: a level
  // crossing); else null.
  #onCircuit(tiles) {
    if (tiles.some((c) => this.#trackBusy(c.tx, c.ty, c.tx, c.ty))) return 'trackBusy';
    if (tiles.some((c) => this.grid.getTile(c.tx, c.ty)?.track)) return 'onTrack';
    return null;
  }

  // Could the station go there? { ok } or { ok: false, reason, bad: [{tx, ty}] (its tiles at fault) } (also the
  // tool's preview, src/render/GameScene.js).
  checkStation(tx, ty, rot = 0) {
    if (this.trains.size) return { ok: false, reason: 'hasStation', bad: [] };
    const st = stationLayout({ x0: tx, y0: ty, rot: turns(rot ?? 0) });
    const out = st.tiles.filter((c) => !this.grid.inBounds(c.tx, c.ty));
    if (out.length) return { ok: false, reason: 'outOfBounds', bad: out };
    const taken = st.tiles.filter((c) => !this.grid.isFree(c.tx, c.ty) || this.isBlocked(c.tx, c.ty) || this.isStairFoot(c.tx, c.ty));
    if (taken.length) return { ok: false, reason: 'occupied', bad: taken };
    const a = st.access;
    const at = this.grid.getTile(a.tx, a.ty);
    if (!at || !this.grid.isPath(a.tx, a.ty) || at.occupant !== null || at.axis) return { ok: false, reason: 'stationNoPath', bad: [a] };
    return { ok: true, bad: [] };
  }

  // The station of the Petit Train, its anchor on (tx, ty), turned by `rot` quarter turns (src/sim/train-track.js
  // stationLayout). One only; its access tile (the one in front of the building) must be a path.
  placeStation(tx, ty, rot = 0) {
    rot = turns(rot ?? 0);
    const c = this.checkStation(tx, ty, rot);
    if (!c.ok) return fail(c.reason);
    const price = BALANCE.trainStationCost;
    if (!this.wallet.spend(price)) return fail('noMoney');
    const id = `train${this.nextId++}`;
    const train = createTrain(id, { x0: tx, y0: ty, rot }, price);
    this.trains.set(id, train);
    markTrain(this.grid, train);
    this.refreshTrains();
    return { ok: true, id };
  }

  // Lays the track from its free end (checkTrace): each new tile is paid. The first tile of the trace is the end
  // already laid, and is not paid again (with nothing laid, the trace starts at the station's exit).
  extendTrack(id, trace) {
    const train = this.trains.get(id);
    if (!train) return fail('nothing');
    if (isClosed(train)) return fail('trackClosed');
    const r = checkTrace(this.grid, this, train, trace);
    if (!r.ok) return { ok: false, reason: r.reason, bad: r.bad };
    const last = train.tiles[train.tiles.length - 1];
    const add = last && trace.length && trace[0].tx === last.tx && trace[0].ty === last.ty ? trace.slice(1) : trace;
    if (!add.length) return fail('nothing');
    const price = add.length * BALANCE.trainTrackCost;
    if (!this.wallet.spend(price)) return fail('noMoney');
    const from = train.tiles.length - 1; // (the end already laid: a bend now, maybe)
    train.tiles.push(...add.map((c) => ({ tx: c.tx, ty: c.ty })));
    settleBends(this.grid, this, train, from);
    markTrain(this.grid, train);
    this.refreshTrains();
    return { ok: true, id, added: add.length };
  }

  // An observation point on a straight tile of the track, against an enclosure.
  // Could an observation point go there? { ok, train } or { ok: false, reason } (also the tool's preview).
  checkViewpoint(tx, ty) {
    const train = this.trainAt(tx, ty);
    const i = train ? train.tiles.findIndex((c) => c.tx === tx && c.ty === ty) : -1;
    if (i < 0) return fail('viewpointNoTrack');
    if (train.viewpoints.some((v) => v.tx === tx && v.ty === ty)) return fail('occupied');
    if (!isStraightTile(train, i)) return fail('viewpointNotStraight');
    const beside = this.grid.neighbors4(tx, ty).some((n) => [...this.enclosures.values()].some((e) => containsTile(e, n.tx, n.ty)));
    if (!beside) return fail('viewpointNoEnclosure');
    if (!atQuay(train)) return fail('trackBusy');
    return { ok: true, train };
  }

  placeViewpoint(tx, ty) {
    const c = this.checkViewpoint(tx, ty);
    if (!c.ok) return c;
    const train = c.train;
    const price = BALANCE.trainViewpointCost;
    if (!this.wallet.spend(price)) return fail('noMoney');
    train.viewpoints.push({ tx, ty, price });
    this.grid.version++;
    return { ok: true, id: train.id };
  }

  // Takes the whole circuit down (station, track and observation points), paid back like a building.
  removeTrain(id) {
    const train = this.trains.get(id);
    if (!train) return fail('nothing');
    markTrain(this.grid, train, false);
    this.trains.delete(id);
    this.onTrainRemoved(train);
    const paid = train.price + train.tiles.length * BALANCE.trainTrackCost + train.viewpoints.reduce((n, v) => n + v.price, 0);
    this.wallet.earn(paid * BALANCE.demolishRefund);
    return { ok: true, id };
  }

  // Takes up the track from tile `i` to its end (what follows would hang loose), with the points standing on it.
  #cutTrack(train, i) {
    const gone = train.tiles.splice(i);
    for (const c of gone) this.grid.setTrack(c.tx, c.ty, null);
    markTrain(this.grid, train); // (the new free end: its way known from the tile before only)
    const lost = train.viewpoints.filter((v) => gone.some((c) => c.tx === v.tx && c.ty === v.ty));
    train.viewpoints = train.viewpoints.filter((v) => !lost.includes(v));
    this.wallet.earn((gone.length * BALANCE.trainTrackCost + lost.reduce((n, v) => n + v.price, 0)) * BALANCE.demolishRefund);
    this.refreshTrains();
  }

  // A kraken feeding platform anchored on (tx, ty) (src/sim/feeding.js); without `rot`, the way that fits.
  #placePlatform(tx, ty, opts) {
    const rot = opts.rot != null ? turns(opts.rot) : autoPlatformRot(this, tx, ty) ?? 0;
    const c = checkPlatform(this, tx, ty, rot);
    if (!c.ok) return fail(c.reason);
    const busy = this.#onCircuit(c.layout.tiles);
    if (busy) return fail(busy);
    const price = opts.free ? 0 : BUILDING_DEFS.feedingPlatform.price;
    if (!this.wallet.spend(price)) return fail('noMoney');
    const id = `feedingPlatform${this.nextId++}`;
    const { x0, y0, x1, y1 } = c.layout.rect;
    const b = {
      id, type: 'feedingPlatform', x0, y0, x1, y1, price, fixed: false, rot,
      nextShowIn: BALANCE.feedingShowEverySec, showT: null, lastSpectators: 0, status: 'ok',
    };
    // in the basin: its tiles stay the basin's, the platform stands over them
    if (c.inWater) b.inWater = true;
    else this.#fillRect(x0, y0, x1, y1, id);
    this.buildings.set(id, b);
    markPlatform(this.grid, b);
    this.refreshTrains();
    return { ok: true, id };
  }

  // The minotaur's labyrinth anchored on (tx, ty) (src/sim/labyrinth.js); without `rot`, the first way that fits.
  #placeLabyrinth(tx, ty, opts) {
    const rot = opts.rot != null ? turns(opts.rot) : autoLabyrinthRot(this, tx, ty);
    const c = checkLabyrinth(this, tx, ty, rot);
    if (!c.ok) return fail(c.reason);
    const busy = this.#onCircuit(c.layout.tiles);
    if (busy) return fail(busy);
    const price = opts.free ? 0 : BUILDING_DEFS.labyrinth.price;
    if (!this.wallet.spend(opts.free ? 0 : c.cost)) return fail('noMoney');
    const id = `labyrinth${this.nextId++}`;
    const { x0, y0, x1, y1 } = c.layout.rect;
    this.buildings.set(id, { id, type: 'labyrinth', x0, y0, x1, y1, price, fixed: false, rot });
    this.#fillRect(x0, y0, x1, y1, id);
    // a bit of path at its entrance and at its exit, where there was none
    for (const f of c.stubs) this.grid.setGround(f.tx, f.ty, 'path');
    this.refreshTrains();
    return { ok: true, id };
  }

  // The mini-golf of the monsters anchored on (tx, ty) (src/sim/minigolf.js); without `rot`, the first way that fits.
  #placeMinigolf(tx, ty, opts) {
    const rot = opts.rot != null ? turns(opts.rot) : autoMinigolfRot(this, tx, ty);
    const c = checkMinigolf(this, tx, ty, rot);
    if (!c.ok) return fail(c.reason);
    const busy = this.#onCircuit(c.layout.tiles);
    if (busy) return fail(busy);
    const price = opts.free ? 0 : BUILDING_DEFS.minigolf.price;
    if (!this.wallet.spend(opts.free ? 0 : c.cost)) return fail('noMoney');
    const id = `minigolf${this.nextId++}`;
    const { x0, y0, x1, y1 } = c.layout.rect;
    this.buildings.set(id, { id, type: 'minigolf', x0, y0, x1, y1, price, fixed: false, rot, golfQueue: [] });
    this.#fillRect(x0, y0, x1, y1, id);
    // a bit of path at its entrance and at its exit, where there was none
    for (const f of c.stubs) this.grid.setGround(f.tx, f.ty, 'path');
    this.refreshTrains();
    return { ok: true, id };
  }

  // The Veillée des légendes anchored on (tx, ty) (src/sim/veillee.js); without `rot`, the first way that fits.
  #placeVeillee(tx, ty, opts) {
    const rot = opts.rot != null ? turns(opts.rot) : autoVeilleeRot(this, tx, ty);
    const c = checkVeillee(this, tx, ty, rot);
    if (!c.ok) return fail(c.reason);
    const busy = this.#onCircuit(c.layout.tiles);
    if (busy) return fail(busy);
    const price = opts.free ? 0 : BUILDING_DEFS.veillee.price;
    if (!this.wallet.spend(opts.free ? 0 : c.cost)) return fail('noMoney');
    const id = `veillee${this.nextId++}`;
    const { x0, y0, x1, y1 } = c.layout.rect;
    this.buildings.set(id, { id, type: 'veillee', x0, y0, x1, y1, price, fixed: false, rot, show: newShow() });
    this.#fillRect(x0, y0, x1, y1, id);
    // a bit of path at its way in, where there was none
    for (const f of c.stubs) this.grid.setGround(f.tx, f.ty, 'path');
    this.refreshTrains();
    return { ok: true, id };
  }

  // A service on several tiles anchored on (tx, ty) (src/sim/footprint.js: the toilets, the rain shelter), its way
  // in on a path; without `rot`, the first way that fits. `extra()`: its own state.
  #placeFootprint(type, check, autoRot, tx, ty, opts, extra) {
    const rot = opts.rot != null ? turns(opts.rot) : autoRot(this, tx, ty);
    const c = check(this, tx, ty, rot);
    if (!c.ok) return fail(c.reason);
    const busy = this.#onCircuit(c.layout.tiles);
    if (busy) return fail(busy);
    const price = opts.free ? 0 : BUILDING_DEFS[type].price;
    if (!this.wallet.spend(opts.free ? 0 : c.cost)) return fail('noMoney');
    const id = `${type}${this.nextId++}`;
    const { x0, y0, x1, y1 } = c.layout.rect;
    this.buildings.set(id, { id, type, x0, y0, x1, y1, price, fixed: false, rot, ...extra() });
    this.#fillRect(x0, y0, x1, y1, id);
    // a bit of path at its way in, where there was none
    for (const f of c.stubs) this.grid.setGround(f.tx, f.ty, 'path');
    this.refreshTrains();
    return { ok: true, id };
  }

  // Takes a feeding platform down (paid back like a building).
  #removePlatform(b) {
    this.buildings.delete(b.id);
    if (!b.inWater) this.#fillRect(b.x0, b.y0, b.x1, b.y1, null);
    markPlatform(this.grid, b, null);
    this.wallet.earn(b.price * BALANCE.demolishRefund);
    this.onPlatformRemoved(b);
  }

  // A tunnel along the straight line from `start` to `end` (see checkTunnel): its glass tube under the basin,
  // a ramp at each end, paths on the grass tiles of the line.
  placeTunnel(start, end) {
    const r = checkTunnel(this.grid, this, start, end);
    if (!r.ok) return fail(r.reason);
    // (the tube may go under the track, its ramps not on it; dug only with the rame at the quay)
    const busy = this.#onCircuit(r.ramps) ?? (r.tube.some((c) => this.#trackBusy(c.tx, c.ty, c.tx, c.ty)) ? 'trackBusy' : null);
    if (busy) return fail(busy);
    if (!this.wallet.spend(r.cost)) return fail('noMoney');
    for (const c of r.paths) this.grid.setGround(c.tx, c.ty, 'path');
    const id = `tun${this.nextId++}`;
    for (const c of r.tube) this.grid.setTunnel(c.tx, c.ty, id);
    for (const c of r.ramps) this.grid.setRamp(c.tx, c.ty, id, c.dx ? 'x' : 'y');
    this.tunnels.set(id, { id, tube: r.tube, ramps: r.ramps, price: r.tube.length * BALANCE.tunnelCostPerTile });
    this.refreshTrains();
    return { ok: true, id };
  }

  // Takes the whole tunnel down (paid back like the rest); the paths at its ends stay. Returns its tube size.
  removeTunnel(id) {
    const t = this.tunnels.get(id);
    if (!t) return 0;
    for (const c of t.tube) this.grid.setTunnel(c.tx, c.ty, null);
    for (const c of t.ramps) this.grid.setRamp(c.tx, c.ty, null);
    this.wallet.earn(t.price * BALANCE.demolishRefund);
    this.tunnels.delete(id);
    this.onTunnelRemoved(t);
    return t.tube.length;
  }

  // Whether this tile is the foot of a bridge's stairs or of a tunnel's ramp (the tile beyond it, away from the
  // deck or the tube): the way on and off, kept open (its path cannot be demolished, nothing is built there).
  isStairFoot(tx, ty) {
    const foot = (s) => s.tx - s.dx === tx && s.ty - s.dy === ty;
    for (const b of this.bridges.values()) if (b.stairs.some(foot)) return true;
    for (const t of this.tunnels.values()) if (t.ramps.some(foot)) return true;
    // and the path at the foot of the stairs of a feeding platform, at the entrance and exit of a labyrinth or of a
    // mini-golf
    for (const b of this.buildings.values()) {
      const feet = b.type === 'feedingPlatform' ? [layoutOf(b).foot]
        : b.type === 'labyrinth' ? [labyrinthOf(b).footIn, labyrinthOf(b).footOut]
        : b.type === 'minigolf' ? [minigolfOf(b).footIn, minigolfOf(b).footOut]
        : b.type === 'veillee' ? [veilleeOf(b).foot] : [];
      if (feet.some((f) => f.tx === tx && f.ty === ty)) return true;
    }
    return false;
  }

  // The tunnel whose tube or ramps are on this tile, or null.
  tunnelAt(tx, ty) {
    const t = this.grid.getTile(tx, ty);
    if (!t || !(t.tunnel || t.ramp)) return null;
    return this.tunnels.get(t.tunnel ?? t.ramp) ?? tunnelOn(this.tunnels.values(), tx, ty);
  }

  // A bridge along the trace drawn tile by tile (see checkBridge): its deck over the enclosures, paths on
  // the grass tiles of the trace.
  placeBridge(trace) {
    const r = checkBridge(this.grid, this, trace);
    if (!r.ok) return fail(r.reason);
    const busy = this.#onCircuit([...r.deck, ...r.stairs]);
    if (busy) return fail(busy);
    if (!this.wallet.spend(r.cost)) return fail('noMoney');
    for (const c of r.paths) this.grid.setGround(c.tx, c.ty, 'path');
    const id = `brg${this.nextId++}`;
    for (const c of r.deck) this.grid.setBridge(c.tx, c.ty, id);
    for (const s of r.stairs) this.grid.setStair(s.tx, s.ty, id, s.dx ? 'x' : 'y');
    this.bridges.set(id, { id, deck: r.deck, stairs: r.stairs, price: r.deck.length * BALANCE.bridgeCostPerTile });
    this.refreshTrains();
    return { ok: true, id, cost: r.cost };
  }

  // Takes the whole bridge down (paid back like the rest); the paths at its ends stay. Returns its deck size.
  removeBridge(id) {
    const b = this.bridges.get(id);
    if (!b) return 0;
    for (const c of b.deck) this.grid.setBridge(c.tx, c.ty, null);
    for (const s of b.stairs) this.grid.setStair(s.tx, s.ty, null);
    this.bridges.delete(id);
    this.wallet.earn(b.price * BALANCE.demolishRefund);
    this.onBridgeRemoved(b);
    return b.deck.length;
  }

  // The bridge whose deck or stairs are on this tile, or null.
  bridgeAt(tx, ty) {
    const id = this.grid.getTile(tx, ty)?.bridge;
    if (id) return this.bridges.get(id) ?? null;
    for (const b of this.bridges.values()) if (b.stairs.some((s) => s.tx === tx && s.ty === ty)) return b;
    return null;
  }

  placePath(tx, ty) {
    if (!this.grid.inBounds(tx, ty)) return fail('outOfBounds');
    // a path over the track of the train is a level crossing: the tile keeps its track
    const t = this.grid.getTile(tx, ty);
    const crossing = t.ground === 'grass' && t.occupant === null && !!t.track;
    if (!crossing && !this.grid.isFree(tx, ty)) return fail('occupied');
    if (!crossing && this.#trackBusy(tx, ty, tx, ty)) return fail('trackBusy');
    if (!this.wallet.spend(BALANCE.pathCost)) return fail('noMoney');
    this.grid.setGround(tx, ty, 'path');
    this.refreshTrains();
    return { ok: true };
  }

  placeEnclosure(ax, ay, bx, by, habitat) {
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx);
    const y0 = Math.min(ay, by), y1 = Math.max(ay, by);
    if (!this.grid.inBounds(x0, y0) || !this.grid.inBounds(x1, y1)) return fail('outOfBounds');
    if (x1 - x0 < 1 || y1 - y0 < 1) return fail('tooSmall');
    if (this.#trackBusy(x0, y0, x1, y1)) return fail('trackBusy');
    if (!this.#rectFree(x0, y0, x1, y1)) return fail('occupied');
    const area = (x1 - x0 + 1) * (y1 - y0 + 1);
    const price = enclosurePrice(ax, ay, bx, by);
    if (!this.wallet.spend(price)) return fail('noMoney');
    const id = `enc${this.nextId++}`;
    const e = {
      id, x0, y0, x1, y1, rects: [{ x0, y0, x1, y1 }], habitat, area, price, monsterIds: [], speciesId: null, breedTimer: 0, decor: [],
    };
    this.enclosures.set(id, e);
    this.#fillRect(x0, y0, x1, y1, id);
    this.refreshTrains();
    // enclosures of the same habitat sharing a side with it become one enclosure (the oldest keeps its id)
    const touching = this.#sameHabitatNeighbours(e);
    if (!touching.length) return { ok: true, id };
    const [into, ...rest] = touching.sort((a, b) => Number(a.id.slice(3)) - Number(b.id.slice(3)));
    for (const other of [...rest, e]) this.#merge(other, into);
    return { ok: true, id: into.id, merged: true };
  }

  // Enclosures of e's habitat (and compatible species) that share at least one tile side with e.
  #sameHabitatNeighbours(e) {
    const found = new Map();
    for (const { tx, ty } of tilesOf(e)) {
      for (const n of this.grid.neighbors4(tx, ty)) {
        const id = this.grid.getTile(n.tx, n.ty).occupant;
        const o = id && id !== e.id && this.enclosures.get(id);
        if (!o || o.habitat !== e.habitat) continue;
        found.set(id, o);
      }
    }
    // never two species in one enclosure
    const species = new Set([...found.values()].map((o) => o.speciesId).filter(Boolean));
    if (species.size > 1) return [];
    return [...found.values()];
  }

  // Moves everything of `from` (tiles, monsters, decorations, shelter, cost) into `into`.
  #merge(from, into) {
    into.rects = [...rectsOf(into), ...rectsOf(from)];
    fitBox(into);
    into.area += from.area;
    into.price += from.price;
    into.monsterIds.push(...from.monsterIds);
    into.speciesId ??= from.speciesId;
    into.breedTimer = Math.max(into.breedTimer ?? 0, from.breedTimer ?? 0);
    into.decor = [...(into.decor ?? []), ...(from.decor ?? [])];
    if (from.shelter) {
      if (into.shelter) this.wallet.earn(from.shelter.price); // one shelter per enclosure: the other is paid back
      else into.shelter = from.shelter;
    }
    for (const r of rectsOf(from)) this.#fillRect(r.x0, r.y0, r.x1, r.y1, into.id);
    this.enclosures.delete(from.id);
    this.onEnclosuresMerged(from.id, into.id);
  }

  // A decoration (src/config/decor.js) on a tile inside an enclosure of its habitat, one per tile.
  // `rot`: which way it faces (quarter turns, src/sim/facing.js); none: as it comes.
  placeDecor(tx, ty, type, rot = null) {
    const def = ENCLOSURE_DECOR[type];
    const tile = this.grid.getTile(tx, ty);
    if (!def || !tile) return fail('outOfBounds');
    const e = tile.occupant && this.enclosures.get(tile.occupant);
    if (!e) return fail('notInEnclosure');
    if (this.#trackBusy(tx, ty, tx, ty)) return fail('trackBusy');
    if (e.habitat !== def.habitat) return fail('wrongDecorHabitat');
    e.decor ??= [];
    if (e.decor.some((d) => d.tx === tx && d.ty === ty) || this.shelterAt(tx, ty) || underPontoon(this, tx, ty)) return fail('occupied');
    if (!def.low && this.grid.isBridge(tx, ty)) return fail('underBridge');
    if (!this.wallet.spend(def.price)) return fail('noMoney');
    const id = `dec${this.nextId++}`;
    const d = { id, type, tx, ty, price: def.price };
    if (rot != null) d.rot = turns(rot);
    e.decor.push(d);
    this.grid.version++; // redraw
    return { ok: true, id, enclosureId: e.id };
  }

  // A shelter (cave, mausoleum... see SHELTERS) on size x size tiles of an enclosure, from (tx, ty);
  // one per enclosure. Its entrance faces +y, turned by `rot` quarter turns (src/sim/facing.js).
  placeShelter(tx, ty, rot = 0) {
    const n = BALANCE.shelterSize;
    const tile = this.grid.getTile(tx, ty);
    if (!tile) return fail('outOfBounds');
    const e = tile.occupant && this.enclosures.get(tile.occupant);
    if (!e) return fail('notInEnclosure');
    if (e.shelter) return fail('hasShelter');
    if (e.area < BALANCE.shelterMinArea) return fail('enclosureTooSmall');
    // every one of its n x n tiles in the enclosure (a merged enclosure is not always a rectangle)
    for (let dx = 0; dx < n; dx++) for (let dy = 0; dy < n; dy++) if (!containsTile(e, tx + dx, ty + dy)) return fail('shelterOutside');
    for (const d of e.decor ?? []) if (d.tx >= tx && d.tx < tx + n && d.ty >= ty && d.ty < ty + n) return fail('occupied');
    for (let dx = 0; dx < n; dx++) for (let dy = 0; dy < n; dy++) if (underPontoon(this, tx + dx, ty + dy)) return fail('occupied');
    for (let dx = 0; dx < n; dx++) for (let dy = 0; dy < n; dy++) if (this.grid.isBridge(tx + dx, ty + dy)) return fail('underBridge');
    if (!this.wallet.spend(BALANCE.shelterCost)) return fail('noMoney');
    e.shelter = { id: `she${this.nextId++}`, family: HABITAT_FAMILY[e.habitat], tx, ty, size: n, rot: turns(rot ?? 0), price: BALANCE.shelterCost, occupant: null };
    this.grid.version++; // redraw
    return { ok: true, id: e.shelter.id, enclosureId: e.id };
  }

  // The shelter covering this tile, with its enclosure, or null.
  shelterAt(tx, ty) {
    const tile = this.grid.getTile(tx, ty);
    const e = tile && tile.occupant && this.enclosures.get(tile.occupant);
    const s = e && e.shelter;
    const n = shelterSize(s);
    return s && tx >= s.tx && tx < s.tx + n && ty >= s.ty && ty < s.ty + n ? { shelter: s, enclosure: e } : null;
  }

  // The decoration on this tile, with its enclosure, or null.
  decorAt(tx, ty) {
    const tile = this.grid.getTile(tx, ty);
    const e = tile && tile.occupant && this.enclosures.get(tile.occupant);
    const d = e && (e.decor ?? []).find((x) => x.tx === tx && x.ty === ty);
    return d ? { decor: d, enclosure: e } : null;
  }

  // opts.free: no cost (initial world); opts.fixed: cannot be demolished.
  // opts.look: which one it is, picked in the menus (a garden decoration: 'parkBench', 'trashCan'...;
  // a snack: 'waffles' or 'grill'); without it (older games), the look is picked from its id.
  placeBuilding(type, tx, ty, opts = {}) {
    if (type === 'feedingPlatform') return this.#placePlatform(tx, ty, opts);
    if (type === 'labyrinth') return this.#placeLabyrinth(tx, ty, opts);
    if (type === 'minigolf') return this.#placeMinigolf(tx, ty, opts);
    if (type === 'veillee') return this.#placeVeillee(tx, ty, opts);
    if (type === 'refuge') return this.#placeFootprint('refuge', checkRefuge, autoRefugeRot, tx, ty, opts, () => ({ places: newPlaces() }));
    if (type === 'toilets') return this.#placeFootprint('toilets', checkToilets, autoToiletsRot, tx, ty, opts, () => ({ cabins: newCabins() }));
    if (type === 'firstAid') return this.#placeFootprint('firstAid', checkFirstAid, autoFirstAidRot, tx, ty, opts, () => ({ care: newCare() }));
    if (type === 'banquet') return this.#placeFootprint('banquet', checkBanquet, autoBanquetRot, tx, ty, opts, () => ({ seats: newSeats(), fountain: null, shelter: newShelter() }));
    const def = BUILDING_DEFS[type];
    const x1 = tx + def.size - 1, y1 = ty + def.size - 1;
    if (!this.grid.inBounds(tx, ty) || !this.grid.inBounds(x1, y1)) return fail('outOfBounds');
    // the cash machine, a lectern, the park map, a bench... on a path: at the edge of the tile, which stays a path
    // (src/sim/pathfurniture.js)
    if (this.#trackBusy(tx, ty, x1, y1)) return fail('trackBusy');
    if (goesOnPath(type, opts.look) && this.grid.isPath(tx, ty)) {
      if (this.grid.getTile(tx, ty).track) return fail('occupied');
      if (!pathSpotOk(this, type, tx, ty, opts.look)) return fail(type === 'lectern' && !pathFurnitureAt(this, tx, ty) ? 'lecternPlace' : 'occupied');
      if (!this.wallet.spend(opts.free ? 0 : def.price)) return fail('noMoney');
      const id = `${type}${this.nextId++}`;
      const rot = opts.rot != null ? turns(opts.rot) : pathFacing(this, type, tx, ty);
      const b = { id, type, x0: tx, y0: ty, x1: tx, y1: ty, price: opts.free ? 0 : def.price, fixed: false, onPath: true, rot };
      if (opts.look) b.look = opts.look; // (a garden decoration: which one)
      this.buildings.set(id, b);
      this.grid.version++; // drawn
      this.refreshTrains();
      return { ok: true, id };
    }
    if (!this.#rectFree(tx, ty, x1, y1)) return fail('occupied');
    // a lectern beside an enclosure and a path
    if (type === 'lectern' && !lecternSpotOk(this, tx, ty)) return fail('lecternPlace');
    const price = opts.free ? 0 : def.price;
    if (!this.wallet.spend(price)) return fail('noMoney');
    const id = `${type}${this.nextId++}`;
    const b = { id, type, x0: tx, y0: ty, x1, y1, price, fixed: !!opts.fixed };
    if (opts.variant) b.variant = opts.variant; // which snack stand (src/config/stands.js)
    if (opts.rot != null) b.rot = turns(opts.rot); // which way it faces (src/sim/facing.js)
    if (opts.look) b.look = opts.look;
    this.buildings.set(id, b);
    this.#fillRect(tx, ty, x1, y1, id);
    this.refreshTrains();
    return { ok: true, id };
  }

  // Turns a placed stand, shop or garden decoration a quarter turn (src/sim/facing.js). One placed before
  // there was a choice starts from the way it was drawn: facing its path.
  rotateBuilding(id) {
    const b = this.buildings.get(id);
    if (!b || !ROTATABLE_BUILDINGS.has(b.type)) return fail('cannotRotate');
    const from = b.rot ?? faceToPath(this.grid, b.x0, b.y0, b.x1, b.y1);
    b.rot = turns(from + 1);
    this.grid.version++; // redraw
    return { ok: true, id, rot: b.rot };
  }

  demolish(tx, ty) {
    const r = this.#demolish(tx, ty);
    if (r.ok && this.trains.size) this.refreshTrains(); // (an enclosure or a building that blocked the circuit may be gone)
    return r;
  }

  #demolish(tx, ty) {
    const tile = this.grid.getTile(tx, ty);
    if (!tile) return fail('outOfBounds');
    const id = tile.occupant;
    // the Petit Train: its station takes everything with it, a track tile goes before the path under it; only with
    // the rame at the quay
    const train = this.trainAt(tx, ty);
    if (train) {
      if (!atQuay(train)) return fail('trackBusy');
      if (tile.occupant === train.id) return this.removeTrain(train.id);
      this.#cutTrack(train, train.tiles.findIndex((c) => c.tx === tx && c.ty === ty));
      return { ok: true, id: train.id };
    }
    // a bridge goes first (its deck or one of its stairs), before what is under it
    const bridge = this.bridgeAt(tx, ty);
    if (bridge) {
      this.removeBridge(bridge.id);
      return { ok: true, id: bridge.id };
    }
    // a feeding platform standing in a basin goes first, before the basin
    const inBasin = tile.platform && this.buildings.get(tile.platform);
    if (inBasin?.inWater) {
      this.#removePlatform(inBasin);
      return { ok: true, id: inBasin.id };
    }
    // a tunnel from one of its ramps (its tube: below the decorations and shelters of the basin, which go first)
    const tunnel = this.tunnelAt(tx, ty);
    if (tunnel && tile.ramp) {
      this.removeTunnel(tunnel.id);
      return { ok: true, id: tunnel.id };
    }
    // a cash machine or a lectern standing on a path goes first, before the path
    const onPath = pathFurnitureAt(this, tx, ty);
    if (onPath) {
      this.buildings.delete(onPath.id);
      this.wallet.earn(onPath.price * BALANCE.demolishRefund);
      this.grid.version++;
      return { ok: true, id: onPath.id };
    }
    // a decoration goes first, before its enclosure
    const found = this.decorAt(tx, ty);
    if (found) {
      found.enclosure.decor = found.enclosure.decor.filter((d) => d !== found.decor);
      this.wallet.earn(found.decor.price * BALANCE.demolishRefund);
      this.grid.version++;
      return { ok: true, id: found.decor.id };
    }
    const sheltered = this.shelterAt(tx, ty);
    if (sheltered) {
      sheltered.enclosure.shelter = null; // its occupant comes out (updateShelter)
      this.wallet.earn(sheltered.shelter.price * BALANCE.demolishRefund);
      this.grid.version++;
      return { ok: true, id: sheltered.shelter.id };
    }
    if (tunnel) {
      this.removeTunnel(tunnel.id);
      return { ok: true, id: tunnel.id };
    }
    if (id && this.ziplines.has(id)) return this.removeZipline(id);
    if (id && this.enclosures.has(id)) {
      const e = this.enclosures.get(id);
      if (e.monsterIds.length && !this.onEnclosureEmptied([...e.monsterIds])) return fail('enclosureNotEmpty');
      e.monsterIds = [];
      // the bridges over it come down first
      for (const br of [...this.bridges.values()]) if (br.deck.some((c) => containsTile(e, c.tx, c.ty))) this.removeBridge(br.id);
      // and the tunnels under it
      for (const tu of [...this.tunnels.values()]) if (tu.tube.some((c) => containsTile(e, c.tx, c.ty))) this.removeTunnel(tu.id);
      // and the feeding platforms standing in it
      for (const p of [...this.buildings.values()]) if (p.type === 'feedingPlatform' && p.inWater && containsTile(e, p.x0, p.y0)) this.#removePlatform(p);
      this.enclosures.delete(id);
      for (const r of rectsOf(e)) this.#fillRect(r.x0, r.y0, r.x1, r.y1, null);
      const decorPrice = (e.decor ?? []).reduce((s, d) => s + d.price, 0) + (e.shelter?.price ?? 0);
      this.wallet.earn((e.price + decorPrice) * BALANCE.demolishRefund);
      return { ok: true, id };
    }
    if (id && this.buildings.has(id)) {
      const b = this.buildings.get(id);
      if (b.fixed) return fail('notDemolishable');
      if (b.type === 'feedingPlatform') {
        this.#removePlatform(b);
        return { ok: true, id };
      }
      this.buildings.delete(id);
      this.#fillRect(b.x0, b.y0, b.x1, b.y1, null);
      this.wallet.earn(b.price * BALANCE.demolishRefund);
      return { ok: true, id };
    }
    if (tile.ground === 'path') {
      if (this.protectedTiles.has(`${tx},${ty}`)) return fail('notDemolishable');
      if (this.isStairFoot(tx, ty)) return fail('stairFoot');
      this.grid.setGround(tx, ty, 'grass');
      this.wallet.earn(BALANCE.pathCost * BALANCE.demolishRefund);
      return { ok: true };
    }
    return fail('nothing');
  }

  entity(id) {
    return this.enclosures.get(id) || this.buildings.get(id) || null;
  }

  // Path tiles adjacent to the entity, in row order.
  accessTiles(id) {
    const e = this.entity(id);
    if (!e) return [];
    const out = [];
    const seen = new Set();
    // the tiles touching a side of the entity (not only a corner)
    const tiles = this.enclosures.has(id) ? tilesOf(e) : tilesOf({ x0: e.x0, y0: e.y0, x1: e.x1, y1: e.y1 });
    const own = (x, y) => (this.enclosures.has(id) ? containsTile(e, x, y) : x >= e.x0 && x <= e.x1 && y >= e.y0 && y <= e.y1);
    for (const t of tiles) {
      for (const [x, y] of [[t.tx + 1, t.ty], [t.tx - 1, t.ty], [t.tx, t.ty + 1], [t.tx, t.ty - 1]]) {
        if (own(x, y) || seen.has(`${x},${y}`)) continue;
        seen.add(`${x},${y}`);
        // (not the stairs of a bridge or the ramp of a tunnel: one would stand on the steps; not the Petit Train's
        // fenced track along a path: one would climb over its fence)
        if (this.grid.isPath(x, y) && !this.grid.getTile(x, y).axis && !this.grid.isFencedTrack(x, y)) out.push({ tx: x, ty: y });
        // an enclosure is also watched from the front row of a feeding platform touching it
        else if (this.enclosures.has(id) && this.#onPlatformFront(x, y)) out.push({ tx: x, ty: y });
      }
      // an enclosure is also watched from the bridges over it
      if (this.enclosures.has(id) && this.grid.isBridge(t.tx, t.ty)) out.push({ tx: t.tx, ty: t.ty });
      // and from the front row of a feeding platform standing in it
      if (this.enclosures.has(id) && this.#onPlatformFront(t.tx, t.ty)) out.push({ tx: t.tx, ty: t.ty });
      // and from the tunnels under it
      if (this.enclosures.has(id) && this.grid.isTunnel(t.tx, t.ty)) out.push({ tx: t.tx, ty: t.ty });
    }
    return out.sort((a, b) => a.tx - b.tx || a.ty - b.ty);
  }

  // Whether (x, y) is a tile of the front row of a feeding platform (the one against the water).
  #onPlatformFront(x, y) {
    const b = this.buildings.get(this.grid.getTile(x, y)?.platform);
    return !!b && layoutOf(b).watch.some((c) => c.tx === x && c.ty === y);
  }

  touchesPath(id) {
    return this.accessTiles(id).length > 0;
  }

  // A fixed building of an older saved game smaller than it is now (the expedition base was 2 x 2) grows to its
  // size: in place if the tiles around are free, otherwise it moves to the nearest free spot. Kept as it is
  // if there is no room anywhere. Returns true if it changed.
  growBuilding(b) {
    const n = BUILDING_DEFS[b.type]?.size;
    if (!n || b.x1 - b.x0 + 1 >= n) return false;
    const freeFor = (x0, y0) => {
      if (!this.grid.inBounds(x0, y0) || !this.grid.inBounds(x0 + n - 1, y0 + n - 1)) return false;
      for (let y = y0; y < y0 + n; y++) {
        for (let x = x0; x < x0 + n; x++) {
          const t = this.grid.getTile(x, y);
          if (t.occupant === b.id) continue;
          if (!this.grid.isFree(x, y) || this.isBlocked(x, y)) return false;
        }
      }
      return true;
    };
    // the squares that contain it first, then the others from the nearest
    let spot = null, best = Infinity;
    for (let y0 = 0; y0 < this.grid.h; y0++) {
      for (let x0 = 0; x0 < this.grid.w; x0++) {
        const covers = x0 <= b.x0 && y0 <= b.y0 && x0 + n - 1 >= b.x1 && y0 + n - 1 >= b.y1;
        const d = covers ? -1 : Math.hypot(x0 - b.x0, y0 - b.y0);
        if (d < best && freeFor(x0, y0)) { best = d; spot = { x0, y0 }; }
      }
    }
    if (!spot) return false;
    this.#fillRect(b.x0, b.y0, b.x1, b.y1, null);
    Object.assign(b, { x0: spot.x0, y0: spot.y0, x1: spot.x0 + n - 1, y1: spot.y0 + n - 1 });
    this.#fillRect(b.x0, b.y0, b.x1, b.y1, b.id);
    return true;
  }

  #rectFree(x0, y0, x1, y1) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) if (!this.grid.isFree(x, y) || this.isBlocked(x, y) || this.isStairFoot(x, y)) return false;
    }
    return true;
  }

  #fillRect(x0, y0, x1, y1, id) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.grid.setOccupant(x, y, id);
  }
}
