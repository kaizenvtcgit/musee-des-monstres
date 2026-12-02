// Every tunable number of the game. Adjust here only.
export const BALANCE = {
  startMoney: 5000,
  pathCost: 10,
  enclosureCostPerTile: 50,
  decorationCost: 100,
  snackCost: 500,
  souvenirCost: 800,
  keeperHireCost: 300,
  keeperSalaryPerMin: 20,
  keeperFeedThreshold: 40, // an assigned keeper feeds a monster this hungry (or more)
  feedCost: 20,
  demolishRefund: 0.5,
  bridgeCostPerTile: 50, // per tile of deck (5 x a path)
  bridgeViewBonus: 0.25, // watching an enclosure from a bridge: that much more satisfaction
  bridgeDeckHeight: 3.9, // metres: the tallest monster (golem, 3.4 m) walks under it
  tunnelCostPerTile: 80, // per tile of glass tube under a basin (8 x a path)
  tunnelViewBonus: 0.5, // watching a basin from a tunnel under it: that much more satisfaction
  tunnelFloor: -4.0, // metres: the floor of the tube, deep enough for its glass (2.4 m high) to stay under the kraken's tentacles
  parkingCost: 1500, // the car park in front of the entrance (src/sim/parking.js)
  parkingVisitorBonus: 1.3, // visitors come that much more often with it
  ticketPriceDefault: 20,
  ticketPriceRef: 20,
  visitorBaseIntervalSec: 8,
  expeditionCost: 500,
  rareChance: 0.1,
  rareAppealMult: 2,
  hatchTimeSec: 30,
  hatcheryCapacity: 3,
  escapeThreshold: 20,
  escapeMaxChancePerSec: 0.02,
  hungerPerMin: 10,
  snackPrice: 8,
  souvenirPrice: 15,
  atmCost: 400, // a cash machine: visitors walking past it then spend more at the stands
  atmSpendBonus: 1.25, // what a visitor who took cash pays at a snack or souvenir shop, times the price
  // an information lectern beside an enclosure (src/sim/lectern.js): a visitor watching from a tile touching it reads it
  lecternCost: 150,
  lecternSatisfaction: 0.05, // + satisfaction for reading it
  lecternWatch: 0.25, // + 25 % time spent watching the enclosure
  lecternPreference: 0.5, // chance that a visitor going to the enclosure picks a tile in front of its lectern
  // the kraken feeding platform on the edge of a basin (src/sim/feeding.js); each meal costs feedCost per kraken
  feedingShowCost: 2000, // its price
  feedingShowEverySec: 180, // a show every 3 minutes
  feedingShowWarnSec: 30, // announced that long before
  feedingShowSec: 25, // how long a show lasts
  feedingShowFeedAt: 13, // seconds after its start: the kraken catches the basket
  feedingShowRadius: 12, // tiles: visitors that near are drawn to it
  feedingShowAttract: 0.7, // chance that a visitor near it comes to watch
  feedingShowSatisfaction: 0.3, // + satisfaction for a show watched to the end
  feedingDeckViewBonus: 0.15, // watching the basin from the platform: that much more satisfaction (like bridgeViewBonus)
  feedingDeckHeight: 1.035, // metres: its floor (0.87 x 1.19)
  feedingStairDepth: 0.43, // tiles: the length of its steps (1.07 m / 2.5 m)
  // the Dragon's zipline (src/sim/zipline.js): a stone tower, a cable, a landing platform; placed in two clicks
  ziplineCost: 3000,
  ziplineTargetSlope: 0.2, // the average slope aimed at between the two anchors (drop = horizontal distance x this)
  ziplineMinSlope: 0.1, // the slope it may end up with once the tower's height is rounded to its sections
  ziplineMaxSlope: 0.45,
  ziplineMinDist: 12, // metres between the two anchors, horizontally
  ziplineMaxDist: 55,
  ziplineMinSections: -1, // stone and stair sections added to (or taken off) the tower of the model: its anchor
  ziplineMaxSections: 3, //   from 5.34 m (-1) to 8.95 m (0, as modelled) up to 19.78 m (3)
  ziplineSag: 0.02, // how much the cable sags in its middle, x its length
  ziplineHangDepth: 2.3, // metres from the cable down to the feet of the visitor hanging in the harness
  ziplineClearance: 0.5, // metres kept free under those feet, all along
  ziplineCheckStep: 0.5, // metres between two checks of the room under the cable
  ziplineWatchRadius: 5, // tiles: visitors this near the cable enjoy watching the rides (like a decoration)
  // the minotaur's labyrinth (src/sim/labyrinth.js): an activity the visitors walk through
  labyrinthCost: 6000,
  labyrinthAppeal: 6, // how much a visitor wants to go (beside an enclosure's appeal), once per visit
  labyrinthSatisfaction: 0.25, // + satisfaction once out of it
  labyrinthDetour: 0.3, // chance of a wrong turn down each side way on the way through
  // the mini-golf of the monsters (src/sim/minigolf.js): 12 holes, paid at its window
  minigolfCost: 7000,
  minigolfTicketPrice: 6, // what each player pays at its window
  minigolfAppeal: 6, // how much a visitor wants to play (beside an enclosure's appeal), once per visit
  minigolfSatisfaction: 0.3, // + satisfaction once the round is over
  minigolfQueueMax: 6, // visitors waiting at its window, at most (more: they go elsewhere)
  minigolfPuttSec: 2.5, // on each tee, lining up the shot
  minigolfCupSec: 1.2, // at each cup, picking the ball up
  decorationRadius: 3,
  // decorations inside an enclosure (src/config/decor.js), each one up to decorMaxCount:
  decorHappiness: 5, // + happiness points for its monsters
  decorAppeal: 0.1, // + 10 % appeal for the visitors
  decorWatch: 0.15, // + 15 % time spent watching
  decorMaxCount: 4,
  // shelter in an enclosure (a cave, a mausoleum...): the monster takes refuge in it now and then
  shelterCost: 600,
  shelterHappiness: 10, // + happiness points for the monsters of an enclosure that has one
  shelterSize: 3, // tiles per side: big enough for the largest monsters (a dragonnet is ~2 tiles long)
  shelterMinArea: 15, // the enclosure must be big enough to keep room outside it (9 tiles + 6)
  shelterStay: [20, 45], // seconds spent in it
  shelterCooldown: [30, 60], // seconds before going back
  shelterEntranceAppeal: 0.6, // a monster resting at the entrance is still seen, a bit less
  // the Petit Train (src/sim/train.js, train-track.js)
  trainStationCost: 4000,
  trainTrackCost: 25, // per tile
  trainViewpointCost: 150,
  trainTicketPrice: 8,
  trainQueueMax: 12,
  trainMaxWaitSec: 25,
  trainBoardSec: 1.2, // per passenger, boarding and getting off
  trainDoorSec: 1.5,
  trainSpeed: 3, // m/s
  trainCurveSpeed: 1.5,
  trainTightCurveSpeed: 0.7, // m/s in a tight bend (half a tile of radius, src/sim/train-track.js)
  trainViewSpeed: 0.7,
  trainAccel: 0.8, // m/s², accelerating and braking
  trainCrossingLookAhead: 6, // m
  trainViewRadius: 3, // tiles
  trainSeenMinSec: 2,
  trainSatisfaction: 0.5,
  trainSeenCap: 40, // the total seen that gives the whole satisfaction
  trainBoredomPerSec: 0.004,
  trainDangerRadius: 4, // tiles
  trainScare: 0.15,
  trainStatsKept: 5, // last tours shown
  maxSubstepSec: 0.1,
  breedTimeSec: 180,
  breedMinHappiness: 70,
  breedMaxHunger: 50,
  rareChanceFromRareParent: 0.5,
};
