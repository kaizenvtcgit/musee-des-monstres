import { describe, it, expect } from 'vitest';
import { newWeather, updateWeather, isRaining, rainAmount, startRain, stopRain } from '../../src/sim/weather.js';
import { dayClock, switchDayNight } from '../../src/sim/daytime.js';
import { BALANCE } from '../../src/config/balance.js';

// the test mode's buttons (src/render/ui.js): the weather and the time of day, at will
describe('test mode: rain at will', () => {
  it('rains from startRain until stopRain', () => {
    const w = newWeather(3);
    startRain(w);
    const events = [];
    for (let i = 0; i < 2000; i++) updateWeather(w, 1, events);
    expect(isRaining(w)).toBe(true);
    expect(rainAmount(w)).toBe(1);
    expect(events.filter((e) => e.type === 'rainStart')).toHaveLength(0);
    stopRain(w);
    for (let i = 0; i < 5; i++) updateWeather(w, 1, events);
    expect(isRaining(w)).toBe(false);
    expect(events.map((e) => e.type)).toEqual(['rainEnd']);
    expect(w.next).toBeGreaterThan(0);
  });

  it('stopRain when dry does nothing', () => {
    const w = newWeather(3);
    const before = { ...w };
    stopRain(w);
    expect(w).toEqual(before);
  });
});

describe('test mode: day and night at will', () => {
  const L = BALANCE.dayLengthSec;
  it('goes from day to evening, the same day', () => {
    const t = switchDayNight(2 * L + 10);
    expect(t).toBeGreaterThan(2 * L + 10);
    expect(dayClock(t).day).toBe(2);
    expect(dayClock(t).dark).toBe(1);
    expect(dayClock(t).evening).toBe(true);
  });
  it('goes from the evening to the next morning', () => {
    const t = switchDayNight(2 * L + 0.8 * L);
    expect(dayClock(t).day).toBe(3);
    expect(dayClock(t).dark).toBe(0);
  });
});

describe('test mode: the rain button', () => {
  it('shows the rain as going on until stopRain', async () => {
    const { rainGoingOn } = await import('../../src/sim/weather.js');
    const w = newWeather(3);
    expect(rainGoingOn(w)).toBe(false);
    startRain(w);
    expect(rainGoingOn(w)).toBe(true);
    stopRain(w);
    expect(rainGoingOn(w)).toBe(false);
    expect(isRaining(w)).toBe(true); // (fading out)
  });
});

import { setTestHour, setTestRain, hurtSomeone, TEST_HOURS } from '../../src/sim/testcontrols.js';
import { setTestHeat, temperatureOf, heatOf } from '../../src/sim/temperature.js';
import { createInitialWorld } from '../../src/sim/world.js';
import { createVisitor } from '../../src/sim/visitors.js';

// the test mode's choices stay as they are set until put back on auto
describe('test mode: what is chosen does not move', () => {
  it('the hour stays: night stays night, the park\'s time still runs', () => {
    const w = createInitialWorld(3);
    setTestHour(w.weather, 'night');
    const t0 = w.time;
    for (let i = 0; i < 3000; i++) w.tick(0.1);
    expect(w.time).toBeGreaterThan(t0 + 299);
    expect(dayClock(w.dayTime).dark).toBe(1);
    expect(dayClock(w.dayTime).u).toBeCloseTo(TEST_HOURS.night, 5);
    setTestHour(w.weather, 'noon');
    expect(dayClock(w.dayTime).dark).toBe(0);
    setTestHour(w.weather, null);
    expect(w.dayTime).toBe(w.time);
  });

  it('the rain stays on, or stays off', () => {
    const w = newWeather(3);
    setTestRain(w, 'off');
    for (let i = 0; i < 3000; i++) updateWeather(w, 1);
    expect(isRaining(w)).toBe(false);
    setTestRain(w, 'on');
    for (let i = 0; i < 3000; i++) updateWeather(w, 1);
    expect(isRaining(w)).toBe(true);
    setTestRain(w, null);
    for (let i = 0; i < 5; i++) updateWeather(w, 1);
    expect(isRaining(w)).toBe(false);
  });

  it('the temperature stays: hot, mild or cold, day and night', () => {
    const w = newWeather(3);
    for (const heat of ['hot', 'mild', 'cold']) {
      setTestHeat(w, heat);
      for (let t = 0; t < 3 * BALANCE.dayLengthSec; t += 37) expect(heatOf(temperatureOf(w, t)), heat).toBe(heat);
    }
  });

  it('hurts a visitor walking in the park: a small injury or feeling faint', () => {
    const w = createInitialWorld(3);
    expect(hurtSomeone(w, 'bobo')).toBe(null);
    const v = createVisitor(w.entrance);
    v.state = 'walking';
    w.visitors.push(v);
    expect(hurtSomeone(w, 'malaise')).toBe(v);
    expect(v.hurt).toEqual({ kind: 'malaise' });
    expect(hurtSomeone(w, 'bobo')).toBe(null);
  });
});
