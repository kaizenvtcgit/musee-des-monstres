// The widest path a level crossing goes across (tiles along the track): see isCrossing.
export const CROSSING_MAX = 3;

export class Grid {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.tiles = Array.from({ length: w * h }, () => ({ ground: 'grass', occupant: null, bridge: null, stair: null, tunnel: null, ramp: null, axis: null, platform: null, door: null, staff: false, track: null, trackAxis: null }));
    this.version = 0; // bumped on every change, lets the renderer redraw lazily
  }

  inBounds(tx, ty) {
    return Number.isInteger(tx) && Number.isInteger(ty) && tx >= 0 && ty >= 0 && tx < this.w && ty < this.h;
  }

  getTile(tx, ty) {
    return this.inBounds(tx, ty) ? this.tiles[ty * this.w + tx] : null;
  }

  setGround(tx, ty, ground) {
    this.getTile(tx, ty).ground = ground;
    this.version++;
  }

  setOccupant(tx, ty, id) {
    this.getTile(tx, ty).occupant = id;
    this.version++;
  }

  // A bridge (its id, or null) over an enclosure tile: the tile stays the enclosure's (the monsters
  // walk under it) and becomes walkable for visitors and keepers (src/sim/bridge.js).
  setBridge(tx, ty, id) {
    this.getTile(tx, ty).bridge = id;
    this.version++;
  }

  // The stairs of a bridge (its id): the path tile at one end of its deck, the only way on and off.
  // `axis`: which way it is walked ('x' or 'y'): its sides have railings (see canStep).
  setStair(tx, ty, id, axis = null) {
    this.getTile(tx, ty).stair = id;
    this.getTile(tx, ty).axis = id ? axis : null;
    this.version++;
  }

  // A tunnel (its id, or null) under a water basin tile: the tile stays the enclosure's (the monsters swim
  // above it) and becomes walkable for visitors and keepers (src/sim/tunnel.js).
  setTunnel(tx, ty, id) {
    this.getTile(tx, ty).tunnel = id;
    this.version++;
  }

  // The ramp of a tunnel (its id): the path tile at one end of its tube, the only way in and out.
  setRamp(tx, ty, id, axis = null) {
    this.getTile(tx, ty).ramp = id;
    this.getTile(tx, ty).axis = id ? axis : null;
    this.version++;
  }

  // A kraken feeding platform (its id, or null) on this tile (src/sim/feeding.js); `staff`: on its staff side, past its
  // middle railing (the service stairs, the pontoon and the winch), where no visitor goes.
  setPlatform(tx, ty, id, staff = false) {
    this.getTile(tx, ty).platform = id;
    this.getTile(tx, ty).staff = !!id && staff;
    this.version++;
  }

  // The door of a feeding platform: the way from this tile down its stairs ({ dx, dy }), or null.
  setDoor(tx, ty, dir) {
    this.getTile(tx, ty).door = dir;
    this.version++;
  }

  // The Petit Train's track (the circuit's id, or null) on this tile: it stays a grass tile, or a path tile
  // (src/sim/train.js). `axis`: the way it runs there ('x' or 'y'; null in a bend). See isCrossing.
  setTrack(tx, ty, id, axis = null) {
    this.getTile(tx, ty).track = id;
    this.getTile(tx, ty).trackAxis = id ? axis : null;
    this.version++;
  }

  // A level crossing: a straight track tile on a path that the path really crosses, the path going on on both sides
  // of the track, for at most CROSSING_MAX tiles along it (a path up to 3 tiles wide). Visitors walk over it, the
  // rame stops for them. Track laid along a path is not one: nobody walks on it, it is fenced off (src/render3d/train3d.js).
  // Except in front of an entrance (`entranceFoot`, set by the Builder: the foot of a feeding platform's stairs, of a
  // bridge's stairs or a tunnel's ramp, the way into a labyrinth, a mini-golf, a veillée): there the path need only go
  // on on one side, the entrance being on the other, so that the track never shuts anyone out.
  isCrossing(tx, ty) {
    const t = this.getTile(tx, ty);
    if (!t || !t.track || t.ground !== 'path' || !t.trackAxis || t.tunnel) return false;
    const [ax, ay] = t.trackAxis === 'x' ? [1, 0] : [0, 1];
    const across = (x, y) => {
      const u = this.getTile(x, y);
      if (!u || u.track !== t.track || u.ground !== 'path' || u.trackAxis !== t.trackAxis) return false;
      const a = this.isFootpath(x + ay, y + ax), b = this.isFootpath(x - ay, y - ax);
      return (a && b) || ((a || b) && !!this.entranceFoot?.(x, y));
    };
    if (!across(tx, ty)) return false;
    let n = 1;
    for (const s of [1, -1]) for (let k = 1; k <= CROSSING_MAX && across(tx + s * k * ax, ty + s * k * ay); k++) n++;
    return n <= CROSSING_MAX;
  }

  // A path tile without track, walked on (beside a track tile: see isCrossing and the fences).
  isFootpath(tx, ty) {
    const t = this.getTile(tx, ty);
    return !!t && t.ground === 'path' && !t.track && t.occupant === null;
  }

  // A track tile visitors may not walk on (all but the level crossings).
  isFencedTrack(tx, ty) {
    const t = this.getTile(tx, ty);
    return !!t && !!t.track && !this.isCrossing(tx, ty);
  }

  // Whether someone may step from one tile to its neighbour as far as bridges and tunnels go: onto or off a
  // deck only from its own deck or its stairs (never through its railing, never from one bridge to another),
  // into or out of a tube only from its own tube or its ramps. Stairs and ramps (their `axis`) are walked only
  // along their way: from their foot, or to their deck or tube, never across their railings.
  // A feeding platform is walked freely on its own tiles, stepped onto or off only between its door and the
  // tile in front of its stairs (door + `door`), never from one platform to another.
  canStep(ax, ay, bx, by) {
    const a = this.getTile(ax, ay), b = this.getTile(bx, by);
    if (!a || !b) return false;
    if (a.platform || b.platform) {
      // (its staff side, behind the middle railing: nobody walks there in the park, its keeper is only drawn)
      if (a.staff || b.staff) return false;
      if (a.platform && b.platform) return a.platform === b.platform;
      const [p, px, py, ox, oy] = a.platform ? [a, ax, ay, bx, by] : [b, bx, by, ax, ay];
      return !!p.door && px + p.door.dx === ox && py + p.door.dy === oy;
    }
    const across = (t) => !!t.axis && (t.axis === 'x') !== (ax !== bx);
    if (across(a) || across(b)) return false;
    const ca = a.bridge ?? a.tunnel ?? null, cb = b.bridge ?? b.tunnel ?? null;
    if (!ca && !cb) return true;
    if (ca && cb) return ca === cb;
    return cb ? a.stair === cb || a.ramp === cb : b.stair === ca || b.ramp === ca;
  }

  isBridge(tx, ty) {
    const t = this.getTile(tx, ty);
    return !!t && !!t.bridge;
  }

  isTunnel(tx, ty) {
    const t = this.getTile(tx, ty);
    return !!t && !!t.tunnel;
  }

  // Where people walk: a path tile with nothing on it (with the train's track: only a level crossing), a bridge, a
  // tunnel or a feeding platform.
  isWalkable(tx, ty) {
    const t = this.getTile(tx, ty);
    return !!t && (!!t.bridge || !!t.tunnel || (!!t.platform && !t.staff)
      || (t.ground === 'path' && t.occupant === null && (!t.track || this.isCrossing(tx, ty))));
  }

  isFree(tx, ty) {
    const t = this.getTile(tx, ty);
    return !!t && t.ground === 'grass' && t.occupant === null && !t.track;
  }

  isPath(tx, ty) {
    const t = this.getTile(tx, ty);
    return !!t && t.ground === 'path' && !t.bridge;
  }

  neighbors4(tx, ty) {
    return [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ tx: tx + dx, ty: ty + dy }))
      .filter((p) => this.inBounds(p.tx, p.ty));
  }
}
