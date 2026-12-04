// The park map at the entrance (src/config/services.js): a grimoire on a stone lectern, on one tile beside a path,
// its page showing the park as it is now (drawn by src/render3d/parkmap3d.js from parkMapCells, again whenever
// parkMapKey changes: a path, an enclosure, a building placed or taken down, an undo), a red dot where it stands
// ("Vous êtes ici"). A visitor walking past it, on the path in front of it, stops now and then to read it, once a
// visit (readParkMap), a little more pleased.
import { BALANCE } from '../config/balance.js';
import { HABITAT_FAMILY } from '../config/species.js';
import { PARK_MAP_CENTRE, PARK_MAP_READ, PARK_MAP_PATH_BACK } from '../config/services.js';
import { tilePoint, frontTile } from './footprint.js';
import { pathEdgeOffset } from './pathfurniture.js';

// What each tile of the map shows.
export const MAP_CELL = { grass: 0, path: 1, building: 2, entrance: 3, track: 4 };
// an enclosure: ENCLOSURE_CELL + the index of its habitat's family in MAP_FAMILIES
export const ENCLOSURE_CELL = 10;
export const MAP_FAMILIES = ['lava', 'water', 'dark', 'forest', 'ice'];

// Changes whenever the park does (the grid's version is bumped by every change of its tiles, undo included).
export const parkMapKey = (w) => `${w.grid.version}:${w.builder.buildings.size}:${w.builder.enclosures.size}`;

// The park, tile by tile: { w, h, cells (Uint8Array, row after row) }.
export function parkMapCells(w) {
  const { grid, builder } = w;
  const cells = new Uint8Array(grid.w * grid.h);
  for (let ty = 0; ty < grid.h; ty++) {
    for (let tx = 0; tx < grid.w; tx++) {
      const t = grid.getTile(tx, ty);
      let c = MAP_CELL.grass;
      const e = t.occupant && builder.enclosures.get(t.occupant);
      if (e) c = ENCLOSURE_CELL + Math.max(0, MAP_FAMILIES.indexOf(HABITAT_FAMILY[e.habitat] ?? e.habitat));
      else if (t.occupant) c = MAP_CELL.building;
      else if (t.track) c = MAP_CELL.track;
      else if (t.ground === 'path' || t.bridge || t.tunnel) c = MAP_CELL.path;
      cells[ty * grid.w + tx] = c;
    }
  }
  // the buildings standing on a path (a cash machine, a lectern): still a path on the map
  if (w.entrance && grid.inBounds(w.entrance.tx, w.entrance.ty)) cells[w.entrance.ty * grid.w + w.entrance.tx] = MAP_CELL.entrance;
  return { w: grid.w, h: grid.h, cells };
}

// Where its centre is, from the middle of its tile (tiles): on a path, against the edge behind it (2.5 m tiles).
export const parkMapOffset = (b) => (b.onPath ? pathEdgeOffset(b, PARK_MAP_PATH_BACK / 2.5) : { dx: 0, dy: 0 });

// Where it stands on the map ("Vous êtes ici"): where one reads it, in world tiles.
export function parkMapHere(grid, b) {
  const p = tilePoint(grid, b, PARK_MAP_CENTRE, PARK_MAP_READ), o = parkMapOffset(b);
  return { x: p.x + o.dx, y: p.y + o.dy };
}

// The path tile where one reads it (in front of it; standing on a path: that tile), or null.
export function parkMapTile(grid, b) {
  if (!b.onPath) return frontTile(grid, b);
  return grid.isPath(b.x0, b.y0) ? { tx: b.x0, ty: b.y0 } : null;
}

// A visitor walking onto the tile in front of a park map: once a visit, now and then, it stops to read it.
export function readParkMap(v, ctx) {
  if (v.readMap || v.state !== 'walking') return;
  for (const b of ctx.builder.buildings.values()) {
    if (b.type !== 'parkMap') continue;
    const t = parkMapTile(ctx.grid, b);
    if (!t || t.tx !== v.tile.tx || t.ty !== v.tile.ty) continue;
    v.readMap = true;
    if (ctx.rng() >= BALANCE.parkMapReadChance) return;
    v.satisfaction = Math.min(1, v.satisfaction + BALANCE.parkMapSatisfaction);
    v.state = 'watching';
    v.timer = BALANCE.parkMapReadSec;
    v.reading = b.id; // (for the view: it faces the map)
    v.path = null;
    return;
  }
}
