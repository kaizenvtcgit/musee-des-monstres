import { describe, it, expect } from 'vitest';
import { createInitialWorld } from '../../src/sim/world.js';
import { UndoStack } from '../../src/sim/undo.js';

describe('undo', () => {
  it('takes back a path, refunding only its price', () => {
    const w = createInitialWorld(3);
    const u = new UndoStack(w);
    const m0 = w.wallet.money;
    u.record(() => { for (let x = 10; x <= 14; x++) w.builder.placePath(x, 20); });
    expect(w.grid.isPath(12, 20)).toBe(true);
    w.wallet.earn(37); // a ticket sold meanwhile: kept
    expect(u.undo()).toBe(true);
    expect(w.grid.isPath(12, 20)).toBe(false);
    expect(w.wallet.money).toBe(m0 + 37);
    expect(u.undo()).toBe(false);
  });

  it('nothing changed: nothing noted', () => {
    const w = createInitialWorld(3);
    const u = new UndoStack(w);
    u.record(() => w.builder.demolish(2, 2)); // grass: nothing to demolish
    expect(u.canUndo).toBe(false);
  });

  it('puts back a demolished enclosure with its monster, the same objects for the views', () => {
    const w = createInitialWorld(3);
    const u = new UndoStack(w);
    const [enc] = [...w.builder.enclosures.values()];
    const golemId = enc.monsterIds[0];
    const { grid, monsters, visitors } = w;
    u.record(() => w.builder.demolish(enc.x0, enc.y0));
    expect(w.builder.enclosures.has(enc.id)).toBe(false);
    u.undo();
    expect(w.builder.enclosures.get(enc.id).monsterIds).toEqual([golemId]);
    expect(w.monsters.get(golemId).enclosureId).toBe(enc.id);
    expect(w.hatchery.stored.length).toBe(0);
    expect(w.grid).toBe(grid);
    expect(w.monsters).toBe(monsters);
    expect(w.visitors).toBe(visitors);
    for (let i = 0; i < 40; i++) w.tick(0.5); // still plays
  });

  it('several steps, the last first', () => {
    const w = createInitialWorld(3);
    const u = new UndoStack(w);
    u.record(() => w.builder.placePath(10, 20));
    u.record(() => w.builder.placePath(11, 20));
    u.undo();
    expect(w.grid.isPath(11, 20)).toBe(false);
    expect(w.grid.isPath(10, 20)).toBe(true);
    u.undo();
    expect(w.grid.isPath(10, 20)).toBe(false);
  });
});
