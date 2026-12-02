// Tunnels under water basins (docs/superpowers/specs/2026-11-28-souterrains-design.md): the path tool in its
// "underground" mode, a straight line from one side of a basin to the other. The tiles of the line under the
// basin are the glass tube; the tile just before and just after it are its ramps (path tiles going down, the
// only way in and out), and the tile beyond each ramp its foot, where one steps on. A line drawn only part of the
// way (released at the edge of the basin, or in it) goes on by itself across the basin, to the ramps and their feet.
import { BALANCE } from '../config/balance.js';
import { HABITAT_FAMILY } from '../config/species.js';
import { straightLine } from '../render/pathline.js';
import { platformFootAt, underPontoon } from './feeding.js';

const same = (a, b) => a.tx === b.tx && a.ty === b.ty;
const cell = ({ tx, ty }) => ({ tx, ty });

// Whether a tunnel can be dug along the straight line from `start` to `end`, and what it would lay:
// { ok: true, line, tube, ramps: [{ tx, ty, dx, dy }] (dx, dy: towards the tube), paths, cost }
// or { ok: false, reason, bad }. paths: the grass tiles of the line, which get a path.
export function checkTunnel(grid, builder, start, end) {
  const drawn = straightLine(start, end);
  const enclosureAt = (c) => {
    const t = grid.getTile(c.tx, c.ty);
    return (t && t.occupant && builder.enclosures.get(t.occupant)) || null;
  };
  const failOn = (line) => (reason, bad = []) => ({ ok: false, reason, bad: bad.map(cell), line });
  if (drawn.length < 2) return failOn(drawn)('tunnelTooShort');
  if (drawn.some((c) => !grid.inBounds(c.tx, c.ty))) return failOn(drawn)('outOfBounds', drawn.filter((c) => !grid.inBounds(c.tx, c.ty)));
  // drawn only part of the way (released at the edge of the basin, or in it): it goes on across the basin, to
  // the ramp and the foot of the ramp beyond each side
  const n = drawn.length, dx = Math.sign(drawn[n - 1].tx - drawn[0].tx), dy = Math.sign(drawn[n - 1].ty - drawn[0].ty);
  const at = (k) => ({ tx: drawn[0].tx + dx * k, ty: drawn[0].ty + dy * k });
  let f = drawn.findIndex((c) => enclosureAt(c)), l = n - 1 - [...drawn].reverse().findIndex((c) => enclosureAt(c));
  if (f < 0) return failOn(drawn)('tunnelNoWater');
  while (enclosureAt(at(f - 1))) f--;
  while (enclosureAt(at(l + 1))) l++;
  // the Petit Train's track along the basin: the tube goes on under it, the ramps beyond (no ramp on the track)
  const trackAt = (c) => grid.inBounds(c.tx, c.ty) && !!grid.getTile(c.tx, c.ty).track && !enclosureAt(c);
  while (trackAt(at(f - 1))) f--;
  while (trackAt(at(l + 1))) l++;
  const k0 = Math.min(0, f - 2), k1 = Math.max(n - 1, l + 2);
  const line = Array.from({ length: k1 - k0 + 1 }, (_, i) => at(k0 + i));
  const fail = failOn(line.filter((c) => grid.inBounds(c.tx, c.ty)));
  // no room for a ramp and its foot (the edge of the map)
  if (line.some((c) => !grid.inBounds(c.tx, c.ty))) return fail('tunnelEnds', [at(f), at(l)]);
  const first = f - k0, last = l - k0;
  const dry = line.filter((c) => enclosureAt(c) && HABITAT_FAMILY[enclosureAt(c).habitat] !== 'water');
  if (dry.length) return fail('tunnelNotWater', dry);
  const tube = line.slice(first, last + 1);
  const bad = [];
  // out of the basin and back into another one: not one tunnel (only under the track, at its ends)
  const beyond = (i) => tube.slice(0, i).every((c) => !enclosureAt(c)) || tube.slice(i + 1).every((c) => !enclosureAt(c));
  bad.push(...tube.filter((c, i) => !enclosureAt(c) && !(trackAt(c) && beyond(i))));
  // not where a bridge goes or another tunnel
  bad.push(...tube.filter((c) => grid.getTile(c.tx, c.ty).bridge || grid.getTile(c.tx, c.ty).tunnel));
  // nor under a feeding platform's pontoon or one standing in the basin: their piles and stone go to the bottom
  bad.push(...tube.filter((c) => underPontoon(builder, c.tx, c.ty)));
  // outside the basin: paths or free grass, not the stairs of a bridge, the ramp of another tunnel or the foot of
  // the stairs of a feeding platform
  for (const c of [...line.slice(0, first), ...line.slice(last + 1)]) {
    const t = grid.getTile(c.tx, c.ty);
    const ok = (grid.isFree(c.tx, c.ty) || (t.ground === 'path' && t.occupant === null)) && !t.bridge && !t.stair && !t.ramp && !platformFootAt(builder, c.tx, c.ty);
    if (!ok) bad.push(c);
  }
  if (bad.length) return fail('tunnelBlocked', bad);
  const toward = (s, d) => ({ tx: s.tx, ty: s.ty, dx: d.tx - s.tx, dy: d.ty - s.ty });
  const ramps = [toward(line[first - 1], line[first]), toward(line[last + 1], line[last])];
  // no ramp on the Petit Train's track (the tube goes under it)
  const onTrack = ramps.filter((c) => grid.getTile(c.tx, c.ty).track);
  if (onTrack.length) return fail('onTrack', onTrack);
  const paths = line.filter((c) => grid.isFree(c.tx, c.ty)).map(cell);
  const cost = tube.length * BALANCE.tunnelCostPerTile + paths.length * BALANCE.pathCost;
  return { ok: true, line, tube: tube.map(cell), ramps, paths, cost };
}

// Height (m, 0 or below) of a point (tile coordinates) for someone walking there: the floor of the tube,
// going down its ramps, 0 elsewhere.
export function tunnelDepthAt(tunnels, x, y) {
  const tx = Math.round(x), ty = Math.round(y);
  let h = 0;
  for (const t of tunnels) {
    if (t.tube.some((c) => c.tx === tx && c.ty === ty)) return BALANCE.tunnelFloor;
    for (const r of t.ramps) {
      if (r.tx !== tx || r.ty !== ty) continue;
      const u = (x - tx) * r.dx + (y - ty) * r.dy; // -0.5 (outer edge) .. 0.5 (against the tube)
      h = Math.min(h, BALANCE.tunnelFloor * Math.min(1, Math.max(0, u + 0.5)));
    }
  }
  return h;
}

// Height (m) of a person ({ pos, tile, path }) for the 3D view, like personHeight (src/sim/bridge.js): on a
// ramp tile only someone using the ramp goes down (coming from or going to the tube, or still on the way up:
// `prevH`, their height on the last frame); someone walking along a path past the ramp stays on the ground.
export function personDepth(tunnels, p, prevH = 0) {
  const tx = Math.round(p.pos.x), ty = Math.round(p.pos.y);
  for (const t of tunnels) {
    const inTube = (c) => !!c && t.tube.some((d) => d.tx === c.tx && d.ty === c.ty);
    if (inTube({ tx, ty })) return BALANCE.tunnelFloor;
    if (!t.ramps.some((r) => r.tx === tx && r.ty === ty)) continue;
    const using = prevH < -0.01 || inTube(p.tile) || inTube(p.path?.[0]) || inTube(p.path?.[1]);
    return using ? tunnelDepthAt([t], p.pos.x, p.pos.y) : 0;
  }
  return 0;
}

// The tunnel (of `tunnels`) whose tube or ramps are on this tile, or null.
export function tunnelOn(tunnels, tx, ty) {
  for (const t of tunnels) if (t.tube.some((c) => same(c, { tx, ty })) || t.ramps.some((r) => same(r, { tx, ty }))) return t;
  return null;
}
