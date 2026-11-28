export class Grid {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.tiles = Array.from({ length: w * h }, () => ({ ground: 'grass', occupant: null, bridge: null, stair: null, tunnel: null, ramp: null }));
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
  setStair(tx, ty, id) {
    this.getTile(tx, ty).stair = id;
    this.version++;
  }

  // A tunnel (its id, or null) under a water basin tile: the tile stays the enclosure's (the monsters swim
  // above it) and becomes walkable for visitors and keepers (src/sim/tunnel.js).
  setTunnel(tx, ty, id) {
    this.getTile(tx, ty).tunnel = id;
    this.version++;
  }

  // The ramp of a tunnel (its id): the path tile at one end of its tube, the only way in and out.
  setRamp(tx, ty, id) {
    this.getTile(tx, ty).ramp = id;
    this.version++;
  }

  // Whether someone may step from one tile to its neighbour as far as bridges and tunnels go: onto or off a
  // deck only from its own deck or its stairs (never through its railing, never from one bridge to another),
  // into or out of a tube only from its own tube or its ramps.
  canStep(ax, ay, bx, by) {
    const a = this.getTile(ax, ay), b = this.getTile(bx, by);
    if (!a || !b) return false;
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

  // Where people walk: a path tile with nothing on it, a bridge or a tunnel.
  isWalkable(tx, ty) {
    const t = this.getTile(tx, ty);
    return !!t && (!!t.bridge || !!t.tunnel || (t.ground === 'path' && t.occupant === null));
  }

  isFree(tx, ty) {
    const t = this.getTile(tx, ty);
    return !!t && t.ground === 'grass' && t.occupant === null;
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
