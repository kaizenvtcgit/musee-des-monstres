import { describe, it, expect } from 'vitest';
import { BALANCE } from '../../src/config/balance.js';
import { newWeather, startRain } from '../../src/sim/weather.js';
import { temperatureOf, heatOf, setTestHeat, nextTestHeat } from '../../src/sim/temperature.js';
import { initNeeds } from '../../src/sim/needs.js';
import { createVisitor } from '../../src/sim/visitors.js';
import { createRng } from '../../src/sim/rng.js';
import { updateInjury } from '../../src/sim/injury.js';

const DAY = BALANCE.dayLengthSec;
const noon = (day) => day * DAY + DAY * 0.25;

describe('the temperature (src/sim/temperature.js)', () => {
  it('one a day, always the same for a park and a day; hot, mild and cool days all come', () => {
    const w = newWeather(5);
    expect(temperatureOf(w, noon(3))).toBe(temperatureOf(w, noon(3) + 30));
    expect(temperatureOf(newWeather(5), noon(3))).toBe(temperatureOf(w, noon(3)));
    const heats = new Set();
    for (let d = 0; d < 60; d++) heats.add(heatOf(temperatureOf(w, noon(d))));
    expect([...heats].sort()).toEqual(['cold', 'hot', 'mild']);
  });

  it('cooler at night and in the rain', () => {
    const w = newWeather(5);
    const day = temperatureOf(w, noon(2));
    expect(temperatureOf(w, 2 * DAY + DAY * 0.8)).toBeLessThan(day);
    startRain(w);
    expect(temperatureOf(w, noon(2))).toBeLessThan(day);
  });

  it('the test mode forces a hot or a cold day, then back to the weather\'s own', () => {
    const w = newWeather(5);
    const own = temperatureOf(w, noon(1));
    expect(nextTestHeat(w)).toBe('hot');
    setTestHeat(w, 'hot');
    expect(heatOf(temperatureOf(w, noon(1)))).toBe('hot');
    setTestHeat(w, nextTestHeat(w));
    expect(heatOf(temperatureOf(w, noon(1)))).toBe('cold');
    setTestHeat(w, nextTestHeat(w));
    expect(temperatureOf(w, noon(1))).toBe(own);
  });

  it('a hot day: thirsty sooner; a cold one: thirsty later, the toilets sooner', () => {
    const at = (deg) => {
      const v = createVisitor({ tx: 0, ty: 0 });
      return initNeeds(v, createRng(9), deg);
    };
    const mild = at(20), hot = at(32), cold = at(8);
    expect(hot.thirstAt).toBeCloseTo(mild.thirstAt * BALANCE.hotThirst, 5);
    expect(cold.thirstAt).toBeCloseTo(mild.thirstAt * BALANCE.coldThirst, 5);
    expect(cold.toiletAt).toBeCloseTo(mild.toiletAt * BALANCE.coldToilet, 5);
    expect(at(undefined).thirstAt).toBe(mild.thirstAt);
  });

  it('a hot day: more feel faint', () => {
    const rate = (deg) => {
      let n = 0;
      for (let i = 0; i < 2000; i++) {
        const v = createVisitor({ tx: 0, ty: 0 });
        Object.assign(v, { boboAt: null, malaiseDone: false, age: BALANCE.malaiseAfter });
        updateInjury(v, deg);
        if (v.hurt?.kind === 'malaise') n++;
      }
      return n / 2000;
    };
    expect(rate(32)).toBeGreaterThan(rate(20) * 1.5);
  });
});
