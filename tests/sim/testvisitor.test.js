import { describe, it, expect } from 'vitest';
import { createInitialWorld } from '../../src/sim/world.js';
import { testPlaces, sendTestVisitor, testVisitor } from '../../src/sim/testcontrols.js';
import { updateVisitor } from '../../src/sim/visitors.js';

// The starting park (src/sim/world.js createInitialWorld): a path up from the entrance, a golem's enclosure beside it;
// a fountain and a snack stand put along the path.
function park() {
  const w = createInitialWorld(1);
  const { tx: cx, ty: s } = w.entrance;
  w.wallet.unlimited = true;
  const fountain = w.builder.placeBuilding('fountain', cx - 1, s - 4, { rot: 3 });
  const snack = w.builder.placeBuilding('snack', cx - 1, s - 1);
  return { w, fountain: fountain?.id, snack: snack?.id };
}
const step = (w, v, n) => { for (let i = 0; i < n; i++) updateVisitor(v, w.ctx, 0.1); };

describe('test mode: the test visitor sent to a place', () => {
  it('lists the places of the park', () => {
    const { w, fountain } = park();
    const places = testPlaces(w);
    expect(places.find((p) => p.kind === 'enclosure')).toMatchObject({ n: 1, species: 'golem' });
    expect(places.find((p) => p.kind === 'fountain')).toMatchObject({ id: fountain, n: 1 });
  });

  it('is always the same visitor while she is in the park', () => {
    const { w } = park();
    const a = testVisitor(w);
    expect(testVisitor(w)).toBe(a);
    a.state = 'gone';
    expect(testVisitor(w)).not.toBe(a);
  });

  it('watches the monsters of an enclosure at once', () => {
    const { w } = park();
    const enc = testPlaces(w).find((p) => p.kind === 'enclosure');
    const r = sendTestVisitor(w, 'enclosure', enc.id);
    expect(r.ok).toBe(true);
    step(w, r.v, 1);
    expect(r.v.state).toBe('watching');
  });

  it('drinks at the fountain', () => {
    const { w, fountain } = park();
    const r = sendTestVisitor(w, 'fountain', fountain);
    expect(r.ok).toBe(true);
    step(w, r.v, 1);
    expect(r.v.state).toBe('fountain');
  });

  it('cannot go to a train that does not run', () => {
    const { w } = park();
    w.builder.trains.set('t1', { id: 't1', status: 'incomplete' });
    expect(sendTestVisitor(w, 'train', 't1')).toMatchObject({ ok: false, why: 'notRunning' });
  });

  it('waits for the evening at a veillée that is not gathering its audience', () => {
    const { w } = park();
    w.builder.buildings.set('vx', { id: 'vx', type: 'veillee', x0: 0, y0: 0, x1: 4, y1: 4, show: { phase: 'closed' } });
    expect(sendTestVisitor(w, 'veillee', 'vx')).toMatchObject({ ok: false, why: 'notGathering' });
    expect(w.weather.testHour).toBe('evening');
  });
});
