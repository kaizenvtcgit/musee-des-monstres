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
