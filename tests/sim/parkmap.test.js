import { describe, it, expect } from 'vitest';
import { BALANCE } from '../../src/config/balance.js';
import { createVisitor, updateVisitor } from '../../src/sim/visitors.js';
import { parkMapKey, parkMapCells, parkMapHere, MAP_CELL, ENCLOSURE_CELL, MAP_FAMILIES } from '../../src/sim/parkmap.js';
import { createInitialWorld } from '../../src/sim/world.js';
import { UndoStack } from '../../src/sim/undo.js';

const cellAt = (m, tx, ty) => m.cells[ty * m.w + tx];

function setup() {
  const w = createInitialWorld(3);
  w.wallet.unlimited = true;
  const e = w.entrance;
  const y = e.ty - 12; // (clear of the expedition base and the hatchery by the entrance)
  for (let x = e.tx - 6; x <= e.tx + 6; x++) w.builder.placePath(x, y);
  return { w, e, y };
}

describe('the park map', () => {
  it('shows the paths, the enclosures by their habitat, the buildings and the entrance', () => {
    const { w, e, y } = setup();
    w.builder.placeEnclosure(e.tx - 4, y - 4, e.tx - 2, y - 2, 'water');
    w.builder.placeBuilding('snack', e.tx + 2, y - 1);
    const m = parkMapCells(w);
    expect([m.w, m.h]).toEqual([w.grid.w, w.grid.h]);
    expect(cellAt(m, e.tx + 1, y)).toBe(MAP_CELL.path);
    expect(cellAt(m, e.tx - 3, y - 3)).toBe(ENCLOSURE_CELL + MAP_FAMILIES.indexOf('water'));
    expect(cellAt(m, e.tx + 2, y - 1)).toBe(MAP_CELL.building);
    expect(cellAt(m, e.tx, e.ty)).toBe(MAP_CELL.entrance);
    expect(cellAt(m, e.tx + 2, y - 5)).toBe(MAP_CELL.grass);
  });

  it('changes with the park, an undo too; a building taken down is gone from it', () => {
    const { w, e, y } = setup();
    const undo = new UndoStack(w);
    let key = parkMapKey(w);
    undo.record(() => w.builder.placePath(e.tx + 3, y - 1));
    expect(parkMapKey(w)).not.toBe(key);
    expect(cellAt(parkMapCells(w), e.tx + 3, y - 1)).toBe(MAP_CELL.path);
    key = parkMapKey(w);
    undo.undo();
    expect(parkMapKey(w)).not.toBe(key);
    expect(cellAt(parkMapCells(w), e.tx + 3, y - 1)).toBe(MAP_CELL.grass);
    w.builder.placeBuilding('snack', e.tx + 4, y - 1);
    key = parkMapKey(w);
    w.builder.demolish(e.tx + 4, y - 1);
    expect(parkMapKey(w)).not.toBe(key);
    expect(cellAt(parkMapCells(w), e.tx + 4, y - 1)).toBe(MAP_CELL.grass);
  });

  it('its "you are here": on the path in front of it', () => {
    const { w, e, y } = setup();
    const id = w.builder.placeBuilding('parkMap', e.tx + 1, y - 1, { rot: 0 }).id;
    const here = parkMapHere(w.grid, w.builder.buildings.get(id));
    expect(Math.round(here.x)).toBe(e.tx + 1);
    expect(Math.round(here.y)).toBe(y);
  });

  it('a visitor walking past reads it now and then, once a visit, a little more pleased', () => {
    const { w, e, y } = setup();
    w.builder.placeBuilding('parkMap', e.tx + 1, y - 1, { rot: 0 });
    let read = 0;
    const N = 200;
    for (let i = 0; i < N; i++) {
      const v = createVisitor({ tx: e.tx - 3, ty: y });
      v.needs = { thirstAt: 1e9, toiletAt: 1e9, drank: false, relieved: false };
      v.target = { kind: 'exit', tile: { tx: e.tx + 6, ty: y } };
      v.state = 'walking';
      const s0 = v.satisfaction;
      let times = 0, was = false;
      for (let k = 0; k < 200 && v.state !== 'gone' && v.state !== 'toCar'; k++) {
        updateVisitor(v, w.ctx, 0.1);
        if (v.state === 'watching' && !was) times++;
        was = v.state === 'watching';
        if (v.tile.tx === e.tx + 6) break;
      }
      expect(times).toBeLessThanOrEqual(1);
      if (times) {
        read++;
        expect(v.satisfaction).toBeCloseTo(s0 + BALANCE.parkMapSatisfaction, 5);
      }
    }
    expect(read / N).toBeGreaterThan(BALANCE.parkMapReadChance * 0.5);
    expect(read / N).toBeLessThan(BALANCE.parkMapReadChance * 1.6);
  });
});
