// The Petit Train: the circuit as an entity of the builder (builder.trains, built in src/sim/build.js): a station, its
// track (checked tile by tile, src/sim/train-track.js) and its observation points. This is the building part; the
// running of the rame is in src/sim/train-run.js (re-exported here).
import { BALANCE } from '../config/balance.js';
import { SEATS_TOTAL, STATION } from './train-model.js';
import { stationLayout, bendAt, checkTrace, isClosed } from './train-track.js';

export { updateTrains, targetSpeed, consistPose, crossingBusy, readyToDepart } from './train-run.js';

// The circuit of a station placed at { x0, y0, rot }; `price` is what the station cost.
export function createTrain(id, station, price) {
  return {
    id,
    station: { x0: station.x0, y0: station.y0, rot: station.rot },
    tiles: [], // the track from the station's exit to its entry (the loop is the quay then these)
    viewpoints: [], // { tx, ty, price }: tiles of `tiles` where the rame slows down in front of an enclosure
    capacity: SEATS_TOTAL,
    ticketPrice: BALANCE.trainTicketPrice,
    price,
    queue: [],
    // the rame (src/sim/train-run.js): at the quay, its front axle on STATION.stopS
    run: { phase: 'idle', s: STATION.stopS, speed: 0, t: 0, passengers: [], doorsOpen: 0 },
    driver: { state: 'home', t: 0, x: 0, y: 0 },
    stats: [],
    status: 'incomplete',
    bad: [],
  };
}

// The station's tiles take the circuit's id as their occupant, the track tiles carry it as `track`.
export function markTrain(grid, train, on = true) {
  for (const c of stationLayout(train.station).tiles) if (grid.inBounds(c.tx, c.ty)) grid.setOccupant(c.tx, c.ty, on ? train.id : null);
  for (const c of train.tiles) if (grid.inBounds(c.tx, c.ty)) grid.setTrack(c.tx, c.ty, on ? train.id : null);
}

// The rame stands at the quay (nothing moves on the track): the circuit may be built on.
export const atQuay = (train) => ['idle', 'boarding', 'unloading', 'doors'].includes(train.run.phase);

// The tiles the circuit needs free: its track and the 4th tile (the inside corner) of each of its bends.
export function circuitTiles(train) {
  const out = track(train);
  const loop = [...stationLayout(train.station).quay, ...train.tiles];
  const n = loop.length;
  const closed = isClosed(train);
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
    const b = bendAt(loop[(i - 1 + n) % n], loop[i], loop[(i + 1) % n]);
    if (b) out.push(b.inner);
  }
  return out;
}
const track = (train) => train.tiles.map((c) => ({ tx: c.tx, ty: c.ty }));

// Whether a tile of the track is a straight one (not a bend), with both neighbours known.
export function isStraightTile(train, i) {
  const loop = [...stationLayout(train.station).quay, ...train.tiles];
  const n = loop.length, j = stationLayout(train.station).quay.length + i;
  const closed = isClosed(train);
  if (!closed && j >= n - 1) return false;
  return !bendAt(loop[(j - 1 + n) % n], loop[j], loop[(j + 1) % n]);
}

// { status: 'incomplete' | 'blocked' | 'running', bad: [{ tx, ty, reason }] }. Once the loop is closed its tiles are
// re-checked with the rules of checkTrace: what was built since (an enclosure on the inside of a bend...) blocks it.
export function trainStatus(builder, train, monsters) { // eslint-disable-line no-unused-vars
  if (!isClosed(train)) return { status: 'incomplete', bad: [] };
  const r = checkTrace(builder.grid, builder, { station: train.station, tiles: [] }, train.tiles);
  if (r.ok) return { status: 'running', bad: [] };
  return { status: 'blocked', bad: [{ tx: r.bad.tx, ty: r.bad.ty, reason: r.reason }] };
}
