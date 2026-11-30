import { describe, it, expect } from 'vitest';
import { BALANCE } from '../../src/config/balance.js';
import { showPose, showKraken, FEEDING_PHASES, keeperRoute, keeperTime } from '../../src/render/feedingshow.js';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';

const DROP = 3;

describe('the feeding show timeline', () => {
  it('rests with no show: chain up, basket refilled, nobody there', () => {
    const p = showPose(null, DROP);
    expect(p.chainLen).toBeCloseTo(0.3);
    expect(p.basketY).toBeCloseTo(-0.3);
    expect(p.fish).toBe(true);
    expect(p.keeper).toBe(false);
    expect(p.krakenGoal).toBe(false);
    expect(p.krakenSurface).toBe(false);
    expect(p.wiggle).toBe(false);
  });

  it('lowers the chain linearly from 1 s to 7 s, holds it, then raises it from 13 s to 19 s', () => {
    expect(showPose(0.5, DROP).chainLen).toBeCloseTo(0.3);
    expect(showPose(4, DROP).chainLen).toBeCloseTo(1.65);
    expect(showPose(7, DROP).chainLen).toBe(3);
    expect(showPose(10, DROP).chainLen).toBe(3);
    expect(showPose(16, DROP).chainLen).toBeCloseTo(1.65);
    expect(showPose(19, DROP).chainLen).toBeCloseTo(0.3);
    expect(showPose(22, DROP).chainLen).toBeCloseTo(0.3);
    expect(showPose(4, DROP).basketY).toBeCloseTo(-1.65);
  });

  it('winds the crank with the chain, back to its rest angle at 19 s', () => {
    expect(showPose(19, DROP).crankAngle).toBeCloseTo(showPose(0, DROP).crankAngle);
    expect(showPose(4, DROP).crankAngle).toBeCloseTo(1.65 / 0.18);
  });

  it('shows the fish until 13 s', () => {
    expect(showPose(12.9, DROP).fish).toBe(true);
    expect(showPose(13.1, DROP).fish).toBe(false);
    expect(showPose(25, DROP).fish).toBe(false);
  });

  it('wiggles only between 10 s and 13 s', () => {
    expect(showPose(9.9, DROP).wiggle).toBe(false);
    expect(showPose(11, DROP).wiggle).toBe(true);
    expect(showPose(13.1, DROP).wiggle).toBe(false);
  });

  it('keeps the keeper and the kraken for their windows', () => {
    expect(showPose(0.5, DROP).keeper).toBe(true);
    expect(showPose(24, DROP).keeper).toBe(true);
    expect(showPose(25.5, DROP).keeper).toBe(false);
    expect(showPose(0.5, DROP).krakenGoal).toBe(false);
    expect(showPose(1, DROP).krakenGoal).toBe(true);
    expect(showPose(16, DROP).krakenGoal).toBe(true);
    expect(showPose(17, DROP).krakenGoal).toBe(false);
    expect(showPose(19, DROP).krakenSurface).toBe(true);
    expect(showPose(20, DROP).krakenSurface).toBe(false);
  });

  it('takes its end boundaries from the balance', () => {
    expect(FEEDING_PHASES.feedAt).toBe(13);
    expect(FEEDING_PHASES.end).toBe(25);
  });
});

describe('showKraken: the kraken that comes to the basket', () => {
  // a path along y = 9, a basin on x 2..9, y 12..15, the platform on x 3..6, y 10..11 (anchored at (5, 11))
  function setup(shelters) {
    const grid = new Grid(20, 20);
    const builder = new Builder(grid, new Wallet(100000));
    for (let x = 0; x <= 15; x++) builder.placePath(x, 9);
    const e = builder.enclosures.get(builder.placeEnclosure(2, 12, 9, 15, 'water').id);
    const b = builder.buildings.get(builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 }).id);
    const monsters = new Map();
    shelters.forEach((shelter, i) => {
      const m = { id: `k${i}`, speciesId: 'kraken', state: 'enclosed', shelter };
      monsters.set(m.id, m);
      e.monsterIds.push(m.id);
    });
    return { builder, monsters, b };
  }

  it('none outside a show', () => {
    const { builder, monsters, b } = setup([null]);
    expect(showKraken(builder, monsters, b)).toBe(null);
  });

  it('prefers one out in the water to one resting at its shelter entrance', () => {
    const { builder, monsters, b } = setup(['entrance', 'inside', undefined, null]);
    b.showT = 5;
    const k = showKraken(builder, monsters, b);
    expect(k.monster.id).toBe('k2');
    expect(k.t).toBe(5);
    expect(k.pose.krakenGoal).toBe(true);
  });

  it('else one at the entrance, never one hidden inside', () => {
    const s1 = setup(['inside', 'entrance']);
    s1.b.showT = 5;
    expect(showKraken(s1.builder, s1.monsters, s1.b).monster.id).toBe('k1');
    const s2 = setup(['inside']);
    s2.b.showT = 5;
    expect(showKraken(s2.builder, s2.monsters, s2.b)).toBe(null);
  });
});

describe('the keeper of the show: up the service stairs, through the staff gate, to the winch, and back', () => {
  const E = BALANCE.feedingShowSec;
  it('is not there long before or long after the show', () => {
    expect(keeperRoute(-10.5)).toBe(null);
    expect(keeperRoute(E + 10.5)).toBe(null);
    expect(keeperRoute(null)).toBe(null);
  });
  it('comes from the path, opens the gate, goes through, closes it behind him, then walks to the winch', () => {
    expect(keeperRoute(-10)).toMatchObject({ from: 0, to: 1, u: 0, walking: true, gate: 0 });
    expect(keeperRoute(-7)).toMatchObject({ from: 1, to: 1, walking: false });
    expect(keeperRoute(-7).gate).toBeCloseTo(0.5, 5);
    expect(keeperRoute(-6)).toMatchObject({ from: 1, to: 2, walking: true, gate: 1 });
    expect(keeperRoute(-5).gate).toBeCloseTo(0.5, 5);
    expect(keeperRoute(-5)).toMatchObject({ from: 2, to: 2, walking: false });
    expect(keeperRoute(-2)).toMatchObject({ from: 2, to: 3, walking: true, gate: 0 });
  });
  it('stays at the winch during the show, the gate shut', () => {
    expect(keeperRoute(0)).toMatchObject({ from: 3, to: 3, walking: false, gate: 0 });
    expect(keeperRoute(12)).toMatchObject({ from: 3, to: 3, walking: false, gate: 0 });
  });
  it('goes back the same way afterwards, shutting the gate behind him', () => {
    expect(keeperRoute(E + 2)).toMatchObject({ from: 3, to: 2, walking: true });
    expect(keeperRoute(E + 5).gate).toBeCloseTo(0.5, 5);
    expect(keeperRoute(E + 6)).toMatchObject({ from: 2, to: 1, walking: true, gate: 1 });
    expect(keeperRoute(E + 7).gate).toBeCloseTo(0.5, 5);
    expect(keeperRoute(E + 9)).toMatchObject({ from: 1, to: 0, walking: true, gate: 0 });
  });
  it('keeperTime: before the show (announced), during it, and after one seen', () => {
    expect(keeperTime({ phase: 'soon', left: 8 }, false)).toBe(-8);
    expect(keeperTime({ phase: 'show', t: 4 }, true)).toBe(4);
    expect(keeperTime({ phase: 'wait', t: 3 }, true)).toBe(E + 3);
    // a game just loaded, no show seen: nobody walks off
    expect(keeperTime({ phase: 'wait', t: 3 }, false)).toBe(null);
  });
});
