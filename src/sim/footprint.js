// Where a service built from a model stands on the map (src/config/services.js): its tiles, turned with it, and
// its model's points (m) in world tiles. Its own frame (src/sim/facing.js): it faces +y at rot 0 (the model's +z,
// where one comes in); the anchor (tx, ty) is its local tile (0, 0), where the model's CENTRE is.
import { turnOffset, turns, faceToPath } from './facing.js';

const T = 2.5; // m per tile

// A point of the model (m) in its own tiles (fractional), from its centre.
export const toLocal = (centre, x, z) => ({ dx: (x - centre.x) / T, dy: (z - centre.z) / T });

// A footprint: spec = { dxs, dys (its local tiles), centre, foot ({ dx, dy }: the path tile in front of its way in),
// cost, noPath (the reason when that tile is not a path) }.
export function footprint(spec) {
  const layout = (tx, ty, rot) => {
    const q = turns(rot ?? 0);
    const at = (dx, dy) => {
      const o = turnOffset(dx, dy, q);
      return { tx: tx + o.dx, ty: ty + o.dy };
    };
    const tiles = spec.dys.flatMap((dy) => spec.dxs.map((dx) => at(dx, dy)));
    const xs = tiles.map((t) => t.tx), ys = tiles.map((t) => t.ty);
    return {
      tiles,
      foot: at(spec.foot.dx, spec.foot.dy),
      rect: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
      // a point of the model (m) -> world tiles (fractional)
      point(x, z) {
        const l = toLocal(spec.centre, x, z);
        const o = turnOffset(l.dx, l.dy, q);
        return { x: tx + o.dx, y: ty + o.dy };
      },
    };
  };
  const anchor = (b) => {
    const r = layout(0, 0, b.rot).rect;
    return { tx: b.x0 - r.x0, ty: b.y0 - r.y0 };
  };
  const of = (b) => {
    const a = anchor(b);
    return layout(a.tx, a.ty, b.rot);
  };
  // Whether it fits there: its tiles free grass; at its foot, a plain path or free grass, where a bit of path will
  // be laid with it (`stubs`, paid with it: `cost`).
  const check = (builder, tx, ty, rot) => {
    const { grid } = builder;
    const l = layout(tx, ty, rot);
    const no = (reason, bad) => ({ ok: false, reason, bad });
    let bad = l.tiles.filter((t) => !grid.inBounds(t.tx, t.ty));
    if (bad.length) return no('outOfBounds', bad);
    bad = l.tiles.filter((t) => !grid.isFree(t.tx, t.ty) || builder.isBlocked(t.tx, t.ty));
    if (bad.length) return no('occupied', bad);
    const f = l.foot;
    const t = grid.inBounds(f.tx, f.ty) && grid.getTile(f.tx, f.ty);
    const plain = t && grid.isPath(f.tx, f.ty) && t.occupant === null && !t.stair && !t.ramp && !t.axis && !t.platform && !t.track;
    if (!t || (!plain && !(grid.isFree(f.tx, f.ty) && !builder.isBlocked(f.tx, f.ty)))) return no(spec.noPath, [f]);
    const stubs = plain ? [] : [f];
    return { ok: true, layout: l, stubs, cost: spec.cost() + stubs.length * spec.pathCost() };
  };
  const autoRot = (builder, tx, ty) => {
    for (let rot = 0; rot < 4; rot++) if (check(builder, tx, ty, rot).ok) return rot;
    return 0;
  };
  return { layout, anchor, of, check, autoRot };
}

// ---------------------------------------------------------------- one-tile services

// The way a one-tile building faces: its own (rot), or toward its nearest path (as it is drawn).
export const tileRot = (grid, b) => turns(b.rot ?? faceToPath(grid, b.x0, b.y0, b.x1, b.y1));

// A point of its model (m) in world tiles, the model's centre at the middle of its tile.
export function tilePoint(grid, b, centre, p) {
  const l = toLocal(centre, p.x, p.z);
  const o = turnOffset(l.dx, l.dy, tileRot(grid, b));
  return { x: b.x0 + o.dx, y: b.y0 + o.dy };
}

// The tile in front of it (where one stands to use it), if it is a path; else null.
export function frontTile(grid, b) {
  const o = turnOffset(0, 1, tileRot(grid, b));
  const t = { tx: b.x0 + o.dx, ty: b.y0 + o.dy };
  return grid.inBounds(t.tx, t.ty) && grid.isPath(t.tx, t.ty) && !grid.getTile(t.tx, t.ty).axis ? t : null;
}
