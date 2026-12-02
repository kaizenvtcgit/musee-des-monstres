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
      'error.trackBusy', 'error.onTrack', 'error.trackClosed', 'error.noStation', 'error.hasStation', 'error.stationNoPath',
      'error.viewpointNotStraight', 'error.viewpointNoEnclosure', 'error.viewpointNoTrack',
      'error.occupied', 'error.outOfBounds', 'error.noMoney', 'error.nothing',
    ]) {
      expect(fr[k], k).toBeTypeOf('string');
    }
    expect(fr['error.trackCornerTooTight']).toContain('il deviendra un virage serré');
    expect(fr['error.trackBendsTooClose']).toBe('Virages trop rapprochés');
    expect(fr['train.cutOff']).toContain('Trace une allée qui traverse la voie pour créer un passage piéton');
    // the game says « tu »; the titles of the spec
    expect(fr['train.statusHelp.incomplete']).toBe('Relie la voie à l’entrée du quai pour fermer la boucle.');
    expect(fr['train.status.blocked']).toBe('Circuit impraticable');
    expect(fr['train.status.suspended']).toBe('Petit train suspendu : monstre en liberté');
    expect(fr['error.onTrack']).toBe('Sur la voie du petit train');
    for (const [k, v] of Object.entries(fr)) if (/^(train\.|tool\.train|error\.track)/.test(k)) expect(v, k).not.toMatch(/\b(vous|votre|vos)\b|ez\b/i);
  });

  it('no mojibake (broken accents) in strings', () => {
    for (const [k, v] of Object.entries(fr)) expect(v, k).not.toMatch(/Ã|Â|Å/);
  });
});
