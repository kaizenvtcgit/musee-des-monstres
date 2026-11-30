// Things that can also stand on a path tile, at its edge, without blocking it (the visitors walk past them):
// the cash machine and the information lecterns. Such a building has `onPath: true` and takes no tile of the grid
// (the tile stays a path); `rot` says which way it faces, and it stands at the edge behind it.
import { turns } from './facing.js';
import { containsTile } from './enclosure.js';

export const PATH_FURNITURE = new Set(['atm', 'lectern']);

const SIDES = [[0, 1], [-1, 0], [0, -1], [1, 0]]; // the front of quarter turn q (src/sim/facing.js)

// The thing standing on this path tile, or null.
export function pathFurnitureAt(builder, tx, ty) {
  for (const b of builder.buildings.values()) if (b.onPath && b.x0 === tx && b.y0 === ty) return b;
  return null;
}

// The side (quarter turn) of the enclosure touching a side of this tile, or null.
function enclosureSide(builder, tx, ty) {
  for (let q = 0; q < 4; q++) {
    const [dx, dy] = SIDES[q];
    const t = builder.grid.getTile(tx + dx, ty + dy);
    const e = t?.occupant && builder.enclosures.get(t.occupant);
    if (e && containsTile(e, tx + dx, ty + dy)) return q;
  }
  return null;
}

// Can it go on this path tile: a plain path (not a bridge, a stair, a tunnel ramp), free; a lectern beside an enclosure.
export function pathSpotOk(builder, type, tx, ty) {
  if (!PATH_FURNITURE.has(type) || !builder.grid.isPath(tx, ty)) return false;
  const t = builder.grid.getTile(tx, ty);
  if (t.axis || t.stair || t.ramp || t.tunnel || pathFurnitureAt(builder, tx, ty)) return false;
  return type !== 'lectern' || enclosureSide(builder, tx, ty) !== null;
}

// Which way it faces when placed there: a lectern, its back to the enclosure (read looking at the monsters);
// a cash machine, its back to the first side that is not a path.
export function pathFacing(builder, type, tx, ty) {
  if (type === 'lectern') {
    const q = enclosureSide(builder, tx, ty);
    if (q !== null) return turns(q + 2);
  }
  for (let q = 0; q < 4; q++) {
    const [dx, dy] = SIDES[q];
    if (!builder.grid.isPath(tx + dx, ty + dy)) return turns(q + 2);
  }
  return 0;
}
