import { describe, it, expect } from 'vitest';
import { SPECIES, LOCATIONS, HABITATS } from '../../src/config/species.js';
import { BALANCE } from '../../src/config/balance.js';
import { t } from '../../src/i18n/index.js';
import { createRng } from '../../src/sim/rng.js';

describe('config', () => {
  it('every species habitat is one of the 5 habitats', () => {
    expect(HABITATS).toHaveLength(15);
    for (const s of Object.values(SPECIES)) expect(HABITATS).toContain(s.habitat);
    expect(Object.keys(SPECIES)).toHaveLength(5);
  });

  it('every location lists only existing species', () => {
    expect(Object.keys(LOCATIONS)).toHaveLength(5);
    for (const l of Object.values(LOCATIONS)) {
      for (const id of l.species) expect(SPECIES[id]).toBeDefined();
    }
  });

  it('balance has the start money from the spec', () => {
    expect(BALANCE.startMoney).toBe(5000);
    expect(BALANCE.hatcheryCapacity).toBe(3);
  });
});

describe('i18n', () => {
  it('t returns French string and interpolates', () => {
    expect(t('hud.money', { n: 12 })).toContain('12');
  });
  it('t returns key when missing', () => {
    expect(t('nope.key')).toBe('nope.key');
  });
});

describe('rng', () => {
  it('same seed gives same sequence in [0,1)', () => {
    const a = createRng(42), b = createRng(42);
    for (let i = 0; i < 5; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('the first-aid post and the banquet (src/config/firstaid.js, banquet.js)', async () => {
  const FA = await import('../../src/config/firstaid.js');
  const BQ = await import('../../src/config/banquet.js');
  const inside = (centre, dxs, dys, p) => {
    const dx = (p.x - centre.x) / 2.5, dy = (p.z - centre.z) / 2.5;
    return dx >= dxs[0] - 0.5 && dx <= dxs.at(-1) + 0.5 && dy >= dys[0] - 0.5 && dy <= dys.at(-1) + 0.5;
  };
  it('the post: its marks inside its 3 x 3 tiles, its foot in front', () => {
    for (const p of Object.values(FA.FIRSTAID_POINTS)) expect(inside(FA.FIRSTAID_CENTRE, FA.FIRSTAID_DXS, FA.FIRSTAID_DYS, p)).toBe(true);
    expect(FA.FIRSTAID_FOOT.dy).toBe(FA.FIRSTAID_DYS.at(-1) + 1);
  });
  it('the banquet: 36 seats, 12 under the shelter, all inside its 7 x 6 tiles', () => {
    expect(BQ.BANQUET_SEATS).toHaveLength(36);
    expect(BQ.BANQUET_SEATS.filter((s) => BQ.BANQUET_SHELTERED_TABLES.includes(s.table))).toHaveLength(12);
    expect(BQ.BANQUET_SHELTER).toHaveLength(BALANCE.banquetShelter);
    for (const p of [...BQ.BANQUET_SEATS, ...BQ.BANQUET_SHELTER, ...Object.values(BQ.BANQUET_POINTS)]) {
      expect(inside(BQ.BANQUET_CENTRE, BQ.BANQUET_DXS, BQ.BANQUET_DYS, p)).toBe(true);
    }
    expect(BQ.BANQUET_FOOT.dy).toBe(BQ.BANQUET_DYS.at(-1) + 1);
  });
});
