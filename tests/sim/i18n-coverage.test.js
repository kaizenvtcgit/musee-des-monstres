import { describe, it, expect } from 'vitest';
import { fr } from '../../src/i18n/fr.js';
import { OBJECTIVES } from '../../src/sim/objectives.js';
import { SPECIES, LOCATIONS, HABITATS } from '../../src/config/species.js';

describe('French strings', () => {
  it('every objective, species, location and habitat has a string', () => {
    const keys = [
      ...OBJECTIVES.map((o) => `objective.${o.id}`),
      ...Object.keys(SPECIES).map((s) => `species.${s}`),
      ...Object.keys(LOCATIONS).map((l) => `location.${l}`),
      ...HABITATS.map((h) => `habitat.${h}`),
    ];
    for (const k of keys) expect(fr[k], k).toBeTypeOf('string');
  });

  it('bridge strings exist', () => {
    for (const k of ['tool.bridge', 'tool.bridgeHint', 'cost.bridge', 'error.bridgeTooShort', 'error.bridgeNoEnclosure', 'error.bridgeEnds', 'error.bridgeBlocked', 'error.underBridge']) {
      expect(fr[k], k).toBeTypeOf('string');
    }
  });

  it('zipline strings exist', () => {
    for (const k of ['furniture.zipline', 'building.zipline', 'zipline.help', 'zipline.hintStart', 'zipline.hintEnd', 'zipline.info',
      'error.ziplineTooClose', 'error.ziplineTooFar', 'error.ziplineTooHigh', 'error.ziplineTooSteep', 'error.ziplineClearance', 'error.ziplineStalls', 'error.outOfBounds', 'error.occupied', 'error.noMoney']) {
      expect(fr[k], k).toBeTypeOf('string');
    }
  });

  it('train strings exist', () => {
    const statuses = ['incomplete', 'blocked', 'suspended', 'running'];
    for (const k of [
      'tool.trainStation', 'tool.trainTrack', 'tool.trainViewpoint',
      'train.stationHelp', 'train.trackHelp', 'train.viewpointHelp',
      'train.stationHint', 'train.trackHint', 'train.viewpointHint',
      'cost.trainTrack', 'train.closes', 'train.stationPlaced', 'train.loopClosed', 'train.demolishAll', 'train.demolishTrack',
      'train.title', ...statuses.map((s) => `train.status.${s}`), ...statuses.map((s) => `train.statusHelp.${s}`),
      'train.seeEnd', 'train.seeProblem', 'train.length', 'train.viewpoints', 'train.capacity', 'train.ticket', 'train.queue',
      'train.lastTours', 'train.tour', 'train.noTours', 'train.cutOff', 'train.demolish', 'train.suspended', 'train.resumed',
      'error.trackNotFree', 'error.trackCrossesItself', 'error.trackCornerTooTight', 'error.trackBendsTooClose', 'error.trackNotFromEnd',
      'error.trackBusy', 'error.trackClosed', 'error.noStation', 'error.hasStation', 'error.stationNoPath',
      'error.viewpointNotStraight', 'error.viewpointNoEnclosure', 'error.viewpointNoTrack',
      'error.occupied', 'error.outOfBounds', 'error.noMoney', 'error.nothing',
    ]) {
      expect(fr[k], k).toBeTypeOf('string');
    }
    expect(fr['error.trackCornerTooTight']).toBe("Virage trop serré contre l'enclos");
    expect(fr['error.trackBendsTooClose']).toBe('Virages trop rapprochés');
    expect(fr['train.cutOff']).toContain('Tracez une allée par-dessus la voie pour créer un passage à niveau');
  });

  it('no mojibake (broken accents) in strings', () => {
    for (const [k, v] of Object.entries(fr)) expect(v, k).not.toMatch(/Ã|Â|Å/);
  });
});
