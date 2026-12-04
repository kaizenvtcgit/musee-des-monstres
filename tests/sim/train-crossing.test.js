import { describe, it, expect } from 'vitest';
import { World } from '../../src/sim/world.js';
import { stationLayout } from '../../src/sim/train-track.js';
import { findPath } from '../../src/sim/pathfinding.js';

// station at (10, 12), rot 0 (quay y = 12, x 10..13), access (11, 9); the track goes out east along y = 12
const ST = stationLayout({ x0: 10, y0: 12, rot: 0 });
const tr = (pts) => pts.map(([tx, ty]) => ({ tx, ty }));

function world() {
  const w = new World(1);
  w.wallet.money = 100000;
  w.builder.placePath(ST.access.tx, ST.access.ty);
  const id = w.builder.placeStation(10, 12, 0).id;
  return { w, b: w.builder, id };
}

describe('level crossings and fenced track', () => {
  it('a path that crosses the track (1 or 2 wide) makes a crossing, walked over', () => {
    const { w, b, id } = world();
    for (let y = 8; y <= 16; y++) { b.placePath(20, y); b.placePath(21, y); } // a 2-wide path north-south
    expect(b.extendTrack(id, tr(Array.from({ length: 15 }, (_, i) => [14 + i, 12]))).ok).toBe(true);
    expect(w.grid.isCrossing(20, 12)).toBe(true);
    expect(w.grid.isCrossing(21, 12)).toBe(true);
    expect(w.grid.isWalkable(20, 12)).toBe(true);
    expect(findPath(w.grid, { tx: 20, ty: 8 }, { tx: 20, ty: 16 })).not.toBeNull();
  });

  it('track laid along a path is no crossing: nobody walks on it, the other lane stays', () => {
    const { w, b, id } = world();
    for (let x = 16; x <= 26; x++) { b.placePath(x, 12); b.placePath(x, 13); } // a 2-wide path east-west
    expect(b.extendTrack(id, tr(Array.from({ length: 15 }, (_, i) => [14 + i, 12]))).ok).toBe(true);
    for (let x = 16; x <= 26; x++) {
      expect(w.grid.isCrossing(x, 12)).toBe(false);
      expect(w.grid.isWalkable(x, 12)).toBe(false);
    }
    const way = findPath(w.grid, { tx: 16, ty: 13 }, { tx: 26, ty: 13 });
    expect(way).not.toBeNull();
    expect(way.every((c) => c.ty === 13)).toBe(true);
  });

  it('a path crossing a track that runs along a path: a crossing there only', () => {
    const { w, b, id } = world();
    for (let x = 16; x <= 26; x++) b.placePath(x, 13); // the lane beside the track
    for (let x = 16; x <= 26; x++) b.placePath(x, 12);
    for (let y = 8; y <= 11; y++) b.placePath(22, y); // a path coming from the north, across
    expect(b.extendTrack(id, tr(Array.from({ length: 15 }, (_, i) => [14 + i, 12]))).ok).toBe(true);
    expect(w.grid.isCrossing(22, 12)).toBe(true);
    expect(w.grid.isCrossing(21, 12)).toBe(false);
    expect(w.grid.isCrossing(23, 12)).toBe(false);
  });

  it('a wide path along the track, the track in the middle: no crossing', () => {
    const { w, b, id } = world();
    for (let x = 16; x <= 26; x++) for (let y = 11; y <= 13; y++) b.placePath(x, y);
    expect(b.extendTrack(id, tr(Array.from({ length: 15 }, (_, i) => [14 + i, 12]))).ok).toBe(true);
    expect(w.grid.isCrossing(20, 12)).toBe(false);
  });
  it('an enclosure beside the fenced track is not watched from the track (nobody climbs its fence)', () => {
    const { w, b, id } = world();
    for (let x = 16; x <= 26; x++) { b.placePath(x, 12); b.placePath(x, 13); }
    expect(b.extendTrack(id, tr(Array.from({ length: 15 }, (_, i) => [14 + i, 12]))).ok).toBe(true);
    const e = b.placeEnclosure(18, 9, 20, 11, 'lava'); // north of the track, touching it only
    b.placePath(17, 10); // and a path on its west side
    const spots = b.accessTiles(e.id);
    expect(spots).toContainEqual({ tx: 17, ty: 10 });
    expect(spots.some((c) => c.ty === 12)).toBe(false);
  });

  it('track laid right in front of an entrance (the stairs of a feeding platform): a crossing there, the way in kept', () => {
    const { w, b, id } = world();
    for (let x = 14; x <= 30; x++) b.placePath(x, 11); // a path along the north side of the track
    b.placePath(21, 12); // the foot of the platform's stairs
    b.placeEnclosure(19, 15, 25, 18, 'water');
    // the platform on x 20..23, y 13..14, facing the basin (rot 0): its stairs (21, 13), their foot (21, 12)
    expect(b.placeBuilding('feedingPlatform', 22, 14, { rot: 0 }).ok).toBe(true);
    expect(b.extendTrack(id, tr(Array.from({ length: 15 }, (_, i) => [14 + i, 12]))).ok).toBe(true);
    expect(w.grid.isCrossing(21, 12)).toBe(true);
    expect(w.grid.isWalkable(21, 12)).toBe(true);
    // (the rest of the track along the path stays fenced off)
    expect(w.grid.isCrossing(20, 12)).toBe(false);
    expect(w.grid.isCrossing(22, 12)).toBe(false);
    // up the stairs from the path, over the track
    expect(findPath(w.grid, { tx: 16, ty: 11 }, { tx: 21, ty: 13 })).not.toBeNull();
  });
});
