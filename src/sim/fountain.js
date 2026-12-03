// The Kelpie's drinking fountain (src/config/services.js): on one tile beside a path, at its front edge, so that its
// two posts are on the path in front of it. A thirsty visitor (src/sim/needs.js) drinks there for free: one at the
// spout, one filling a flask in the niche; the others wait on the path in front, their turn. It can also stand on a
// path tile, at its edge (src/sim/pathfurniture.js): then its posts are on that tile.
//
// b.posts = { drink, bottle }: the id of the visitor at each post, or null (one that left meanwhile: free again).
// A visitor at it: state 'fountain', v.fount = { id, post ('drink' | 'bottle' | null: waiting), phase ('to' | 'at' |
// 'back'), t (s at the post), warm (fills its flask with tempered water) }.
import { FOUNTAIN_CENTRE, FOUNTAIN_POSTS, FOUNTAIN_SEC, FOUNTAIN_PATH_BACK } from '../config/services.js';
import { tilePoint, frontTile } from './footprint.js';
import { walkStraight } from './parking.js';
import { drink } from './needs.js';
import { pathEdgeOffset } from './pathfurniture.js';

const POSTS = ['drink', 'bottle'];

// The path tile in front of it (where its posts are), or null (no path there: nobody can use it). Standing on a path
// (src/sim/pathfurniture.js), at the edge of its tile: that tile.
export function fountainTile(grid, b) {
  if (!b.onPath) return frontTile(grid, b);
  return grid.isPath(b.x0, b.y0) ? { tx: b.x0, ty: b.y0 } : null;
}

// Where its centre is, from the middle of its tile (tiles): on a path, against the edge behind it (2.5 m tiles).
export const fountainOffset = (b) => (b.onPath ? pathEdgeOffset(b, FOUNTAIN_PATH_BACK / 2.5) : { dx: 0, dy: 0 });

// Where one stands at each post (world tiles).
export function fountainSpots(grid, b) {
  const o = fountainOffset(b);
  const at = (p) => {
    const q = tilePoint(grid, b, FOUNTAIN_CENTRE, p);
    return { x: q.x + o.dx, y: q.y + o.dy };
  };
  return { drink: at(FOUNTAIN_POSTS.drink), bottle: at(FOUNTAIN_POSTS.bottle) };
}

// Its posts, the ones whose visitor is not at it any more freed.
export function postsOf(ctx, b) {
  const p = (b.posts ??= { drink: null, bottle: null });
  for (const k of POSTS) {
    if (!p[k]) continue;
    const v = ctx.visitors?.find((x) => x.id === p[k]);
    if (!v || v.state !== 'fountain' || v.fount?.id !== b.id || v.fount.post !== k) p[k] = null;
  }
  return p;
}

function takePost(ctx, b, v) {
  const p = postsOf(ctx, b);
  const k = POSTS.find((x) => !p[x]);
  if (!k) return null;
  p[k] = v.id;
  return k;
}

// At the path in front of it: a post, or its turn to wait. False: it is gone, or not by a path any more.
export function joinFountain(v, ctx, b) {
  if (!b || b.type !== 'fountain' || !fountainTile(ctx.grid, b)) return false;
  v.state = 'fountain';
  v.fount = { id: b.id, post: null, phase: 'to', t: 0, warm: ctx.rng() < 0.5 };
  v.fount.post = takePost(ctx, b, v);
  return true;
}

// Back on its path tile, walking on.
function backOnPath(v) {
  Object.assign(v, { state: 'walking', target: null, path: null, fount: null });
  v.pos = { x: v.tile.tx, y: v.tile.ty };
}

export function updateFountainVisitor(v, ctx, dt) {
  const b = ctx.builder.buildings.get(v.fount?.id);
  if (!b || b.type !== 'fountain' || !fountainTile(ctx.grid, b)) {
    // taken down meanwhile (or its path): it walks on
    backOnPath(v);
    return;
  }
  const f = v.fount;
  if (!f.post) {
    f.post = takePost(ctx, b, v);
    return;
  }
  if (f.phase === 'to') {
    if (walkStraight(v, fountainSpots(ctx.grid, b)[f.post], dt)) f.phase = 'at';
    return;
  }
  if (f.phase === 'at') {
    f.t += dt;
    if (f.t < FOUNTAIN_SEC[f.post]) return;
    drink(v, ctx.rng);
    f.phase = 'back';
    f.post = 'done'; // (its post free again: postsOf)
    return;
  }
  if (walkStraight(v, { x: v.tile.tx, y: v.tile.ty }, dt)) backOnPath(v);
}
