// The information lecterns: one tile of grass beside an enclosure and a path, like in a zoo, presenting the
// monster of that enclosure (its card: src/render/ui.js, its sign: src/render3d/lectern3d.js). A visitor
// watching the enclosure from a tile touching the lectern reads it (src/sim/visitors.js).
import { containsTile } from './enclosure.js';

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// The enclosure touching a side of this tile (the first found, always in the same order), or null.
function enclosureBeside(builder, tx, ty) {
  for (const [dx, dy] of SIDES) {
    const t = builder.grid.getTile(tx + dx, ty + dy);
    const e = t?.occupant && builder.enclosures.get(t.occupant);
    if (e && containsTile(e, tx + dx, ty + dy)) return e;
  }
  return null;
}

// The enclosure a lectern presents, or null (demolished).
export function lecternEnclosure(builder, b) {
  return enclosureBeside(builder, b.x0, b.y0);
}

// Can a lectern go on this tile: touching a side of an enclosure, and a path to be read from.
export function lecternSpotOk(builder, tx, ty) {
  return !!enclosureBeside(builder, tx, ty) && SIDES.some(([dx, dy]) => builder.grid.isPath(tx + dx, ty + dy));
}

// The lecterns presenting this enclosure.
export function lecternsOf(builder, enclosureId) {
  return [...builder.buildings.values()].filter((b) => b.type === 'lectern' && lecternEnclosure(builder, b)?.id === enclosureId);
}

// Does a visitor on this tile read a lectern of this enclosure (one on the tile, on a path, or touching it by a
// side or a corner)?
export function readsLectern(builder, tile, enclosureId) {
  return lecternsOf(builder, enclosureId).some((b) => Math.max(Math.abs(b.x0 - tile.tx), Math.abs(b.y0 - tile.ty)) <= 1);
}

// The species a lectern presents: that of the monsters of its enclosure, or null (empty, or no enclosure).
export function lecternSpecies(builder, monsters, b) {
  const e = lecternEnclosure(builder, b);
  if (!e || !e.monsterIds.length) return null;
  return monsters.get(e.monsterIds[0])?.speciesId ?? e.speciesId ?? null;
}
