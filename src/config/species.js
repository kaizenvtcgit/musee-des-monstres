export const HABITATS = ['lava', 'water', 'dark', 'forest', 'ice'];

export const SPECIES = {
  dragonnet: { id: 'dragonnet', habitat: 'lava', minArea: 6, appeal: 10, decayPerMin: 6, special: 'hotTemper' },
  kraken: { id: 'kraken', habitat: 'water', minArea: 12, appeal: 7, decayPerMin: 3, special: null },
  spectre: { id: 'spectre', habitat: 'dark', minArea: 6, appeal: 8, decayPerMin: 4, special: 'phases' },
  golem: { id: 'golem', habitat: 'forest', minArea: 4, appeal: 4, decayPerMin: 1.5, special: null },
  yeti: { id: 'yeti', habitat: 'ice', minArea: 8, appeal: 7, decayPerMin: 3, special: 'lovesVisitors' },
  licorne: { id: 'licorne', habitat: 'forest', minArea: 8, appeal: 9, decayPerMin: 3, special: null },
  // the giant shepherd: needs room for his shelter (4x4 tiles) and his sheep
  cyclope: { id: 'cyclope', habitat: 'forest', minArea: 20, appeal: 10, decayPerMin: 2.5, special: null },
  // the three-headed guard dog of the underworld
  cerbere: { id: 'cerbere', habitat: 'dark', minArea: 12, appeal: 10, decayPerMin: 3, special: null },
};

export const LOCATIONS = {
  volcano: { id: 'volcano', species: ['dragonnet'], durationSec: 60 },
  lagoon: { id: 'lagoon', species: ['kraken'], durationSec: 90 },
  crypt: { id: 'crypt', species: ['spectre'], durationSec: 120 },
  ancientForest: { id: 'ancientForest', species: ['golem'], durationSec: 60 },
  glacier: { id: 'glacier', species: ['yeti'], durationSec: 180 },
  enchantedGlade: { id: 'enchantedGlade', species: ['licorne'], durationSec: 150 },
  cyclopsIsland: { id: 'cyclopsIsland', species: ['cyclope'], durationSec: 200 },
  underworld: { id: 'underworld', species: ['cerbere'], durationSec: 240 },
};
