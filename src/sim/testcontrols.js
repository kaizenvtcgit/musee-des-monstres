// The test mode's controls (src/render/ui.js): the hour, the rain and the temperature held as chosen until put back
// on auto (null), and a visitor hurt at will (for the first-aid post, src/sim/firstaid.js).
//
// Kept in world.weather (saved with it): testHour ('morning' | 'noon' | 'evening' | 'night' | null), testRain ('on' |
// 'off' | null), testHeat (src/sim/temperature.js). The park's time (world.time) still runs: only the time of day
// (world.dayTime, src/sim/world.js) is held.
import { BALANCE } from '../config/balance.js';
import { startRain, stopRain } from './weather.js';
import { createVisitor } from './visitors.js';
import { lecternEnclosure, readsLectern } from './lectern.js';
import { parkMapTile } from './parkmap.js';
import { fountainTile } from './fountain.js';
import { toiletsTile } from './toilets.js';
import { firstAidTile } from './firstaid.js';
import { refugeTile, placesOf } from './refuge.js';
import { banquetTile, seatsOf } from './banquet.js';
import { labyrinthOf } from './labyrinth.js';
import { minigolfOf } from './minigolf.js';
import { veilleeOf, takesVisitors } from './veillee.js';
import { stationLayout } from './train-track.js';

// the part of the day (0 .. 1, src/sim/daytime.js) of each hour
export const TEST_HOURS = { morning: 0.06, noon: 0.25, evening: 0.55, night: 0.8 };

export function setTestHour(weather, hour) {
  weather.testHour = TEST_HOURS[hour] != null ? hour : null;
}

// The time of day (s) at the park's `time`: its own, or the hour held, on the same day.
export function dayTimeOf(weather, time) {
  const u = TEST_HOURS[weather?.testHour];
  if (u == null) return time;
  const len = BALANCE.dayLengthSec;
  return Math.floor(time / len) * len + u * len;
}

// 'on': it rains until put back; 'off': no shower comes; null: the weather's own (a shower held stops).
export function setTestRain(weather, rain) {
  const was = weather.testRain;
  weather.testRain = rain === 'on' || rain === 'off' ? rain : null;
  if (weather.testRain === 'on') startRain(weather);
  else if (weather.testRain === 'off' || was === 'on') stopRain(weather);
}

// A visitor walking or watching in the park, not already hurt, hurt now (`kind`: 'bobo' | 'malaise'). null: none.
export function hurtSomeone(world, kind) {
  const ok = world.visitors.filter((v) => ['walking', 'watching'].includes(v.state) && !v.hurt);
  if (!ok.length) return null;
  const v = ok[Math.floor(Math.random() * ok.length)];
  v.hurt = { kind };
  // (watching: it stops, to go and be cared for)
  if (v.state === 'watching') Object.assign(v, { state: 'walking', timer: 0, target: null, path: null });
  return v;
}

// `n` visitors come in at the park's entrance at once (free: no ticket), even with nothing to see yet.
export function addVisitors(world, n) {
  for (let k = 0; k < n; k++) {
    world.visitors.push(createVisitor(world.entrance, Math.floor(Math.random() * 4)));
    world.totalVisitors++;
  }
  return n;
}

// ---------------------------------------------------------------- the test visitor, sent to a place
// One visitor of the test mode (drawn as the 40-animation visitor: src/render/ui.js), put at once at the foot of a
// place of the park, as if she had just walked there: her activity starts as it would for anyone.

// The places she can be sent to: { kind, id, n (the how-many-th of its kind, from 1), species? (an enclosure's or a
// lectern's first monster) }, in the order of PLACE_KINDS.
export const PLACE_KINDS = ['enclosure', 'lectern', 'parkMap', 'snack', 'souvenir', 'fountain', 'toilets', 'refuge',
  'firstAid', 'banquet', 'banquetDrink', 'labyrinth', 'minigolf', 'veillee', 'train'];

export function testPlaces(world) {
  const { builder } = world;
  const out = [];
  const speciesOf = (encId) => {
    const e = builder.enclosures.get(encId);
    return world.monsters.get(e?.monsterIds?.[0])?.speciesId ?? null;
  };
  for (const kind of PLACE_KINDS) {
    let n = 0;
    if (kind === 'enclosure') {
      for (const e of builder.enclosures.values()) if (builder.accessTiles(e.id).length) out.push({ kind, id: e.id, n: ++n, species: speciesOf(e.id) });
    } else if (kind === 'train') {
      for (const tr of builder.trains?.values() ?? []) out.push({ kind, id: tr.id, n: ++n });
    } else {
      const type = kind === 'banquetDrink' ? 'banquet' : kind;
      for (const b of builder.buildings.values()) {
        if (b.type !== type) continue;
        const place = { kind, id: b.id, n: ++n };
        if (kind === 'lectern') place.species = speciesOf(lecternEnclosure(builder, b)?.id);
        out.push(place);
      }
    }
  }
  return out;
}

// The test visitor: the one sent before if still in the park, else a new one at the entrance.
export function testVisitor(world) {
  let v = world.visitors.find((x) => x.id === world.testVisitorId && x.state !== 'gone');
  if (!v) {
    v = createVisitor(world.entrance, Math.floor(Math.random() * 4));
    world.visitors.push(v);
    world.totalVisitors++;
    world.testVisitorId = v.id;
  }
  return v;
}

// Out of whatever she was doing, walking, on `tile`, about to arrive at `target` (src/sim/visitors.js arrive).
function putAt(v, tile, target) {
  Object.assign(v, {
    state: 'walking', target, path: [], route: null, timer: 0, reading: null, stuck: 0,
    golf: null, fount: null, loo: null, feast: null, aid: null, veil: null, shelter: null, ride: null,
  });
  v.pos = { x: tile.tx, y: tile.ty };
  v.tile = { tx: tile.tx, ty: tile.ty };
}

// Sends the test visitor to a place of testPlaces. { ok, v, why? }: why ('noPath' | 'noRoom' | 'notRunning' |
// 'notGathering') when she cannot go; a veillée only takes its audience in the evening, while it gathers it (the
// hour is put on evening for it), a rain shelter only when it rains (the rain is started for it).
export function sendTestVisitor(world, kind, id) {
  const { builder, grid, ctx } = world;
  const b = builder.buildings.get(id);
  const v = testVisitor(world);
  const go = (tile, target) => {
    if (!tile) return { ok: false, v, why: 'noPath' };
    putAt(v, tile, target);
    return { ok: true, v };
  };
  v.hurt = null;
  switch (kind) {
    case 'enclosure':
    case 'snack':
    case 'souvenir': {
      const tile = builder.accessTiles(id)[0];
      return go(tile, tile && { kind, id, tile });
    }
    case 'lectern': {
      const enc = lecternEnclosure(builder, b)?.id;
      const tile = enc && builder.accessTiles(enc).find((t) => readsLectern(builder, t, enc));
      return go(tile, tile && { kind: 'enclosure', id: enc, tile });
    }
    case 'parkMap': {
      const tile = parkMapTile(grid, b);
      const r = go(tile, null);
      // reading it (src/sim/parkmap.js readParkMap, without its chance)
      if (r.ok) Object.assign(v, { state: 'watching', timer: BALANCE.parkMapReadSec, reading: id, readMap: true, path: null });
      return r;
    }
    case 'fountain': {
      const tile = fountainTile(grid, b);
      return go(tile, tile && { kind, id, tile });
    }
    case 'toilets': {
      const tile = toiletsTile(grid, b);
      return go(tile, tile && { kind, id, tile });
    }
    case 'firstAid': {
      const tile = firstAidTile(grid, b);
      const r = go(tile, tile && { kind, id, tile });
      if (r.ok) v.hurt = { kind: 'bobo' };
      return r;
    }
    case 'refuge': {
      const tile = refugeTile(grid, b);
      if (!tile) return { ok: false, v, why: 'noPath' };
      const place = placesOf(ctx, b).findIndex((x) => !x);
      if (place < 0) return { ok: false, v, why: 'noRoom' };
      setTestRain(world.weather, 'on');
      b.places[place] = v.id;
      return go(tile, { kind, id, tile, place });
    }
    case 'banquet': {
      const tile = banquetTile(grid, b);
      if (!tile) return { ok: false, v, why: 'noPath' };
      const place = seatsOf(ctx, b).findIndex((x) => !x);
      if (place < 0) return { ok: false, v, why: 'noRoom' };
      b.seats[place] = v.id;
      v.ate = true;
      return go(tile, { kind: 'banquet', id, tile, what: 'eat', place });
    }
    case 'banquetDrink': {
      const tile = banquetTile(grid, b);
      return go(tile, tile && { kind: 'banquet', id, tile, need: 'thirst' });
    }
    case 'labyrinth': {
      const tile = labyrinthOf(b).footIn;
      return go(grid.isWalkable(tile.tx, tile.ty) ? tile : null, { kind, id, tile });
    }
    case 'minigolf': {
      const tile = minigolfOf(b).footIn;
      return go(grid.isWalkable(tile.tx, tile.ty) ? tile : null, { kind, id, tile });
    }
    case 'veillee': {
      setTestHour(world.weather, 'evening');
      if (!takesVisitors(b)) return { ok: false, v, why: 'notGathering' };
      const tile = veilleeOf(b).foot;
      return go(grid.isWalkable(tile.tx, tile.ty) ? tile : null, { kind, id, tile });
    }
    case 'train': {
      const train = builder.trains.get(id);
      if (train?.status !== 'running') return { ok: false, v, why: 'notRunning' };
      const tile = { ...stationLayout(train.station).access };
      return go(tile, { kind, id, tile });
    }
    default:
      return { ok: false, v, why: 'noPath' };
  }
}
