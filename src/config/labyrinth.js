// The minotaur's labyrinth (models/labyrinth/labyrinthe_minotaure_complexe.glb, made by the user, in the game as
// src/assets/3d/labyrinth.glb.json): a stone maze of 9 x 8 cells, 2.15 m each, its walls about 1.4 m high. The game
// makes it a hedge labyrinth, its hedges too high to see over (src/render3d/labyrinth3d.js). Its first row (north,
// -z in the model) is the minotaur's corridor: walled off from the maze, with two black iron grilles to look
// through, so that it can frighten the visitors without reaching them. The minotaur comes in at its north-east
// corner (from its enclosure, later); the visitors come in at the south-west corner and go out on the east side,
// right after the last grille.

// The walls, from above (north up, as in the model seen from +y with -z up): `|` and `--` a wall, `G` the iron
// grilles between the corridor and the maze (seen through, not passed). Measured on the model (rays between the
// cells' centres, at three heights).
export const MAZE_MAP = [
  '+--+--+--+--+--+--+--+--+--+',
  '|                          |',
  '+--+--+--+--+GG+--+--+--+GG+',
  '|     |           |        |',
  '+  +--+  +--+  +  +--+  +  +',
  '|        |     |        |  |',
  '+  +--+--+  +--+--+--+--+--+',
  '|        |        |        |',
  '+--+--+--+--+--+  +  +--+  +',
  '|              |     |     |',
  '+  +--+--+--+  +  +--+  +  +',
  '|  |        |  |     |  |  |',
  '+  +--+  +  +  +--+--+  +  +',
  '|     |  |  |           |  |',
  '+--+  +  +  +--+--+--+--+  +',
  '|     |  |                 |',
  '+--+--+--+--+--+--+--+--+--+',
];
export const MAZE_COLS = 9;
export const MAZE_ROWS = 8;

// The cells' centres in the model (m): x of column i, z of row j (the corridor, row 0, is a little wider).
export const cellX = (i) => -8.6 + 2.15 * i;
export const cellZ = (j) => (j === 0 ? -8.775 : 6.45 - 2.15 * (7 - j));

// The ways in and out, in the model (its empties): the visitors' entrance (south of cell (0, 7)), their exit (east
// of cell (8, 1)), the minotaur's gate (north of cell (8, 0)); and where it and the public face each other through
// the grilles: the ambush (cells (4, 0) | (4, 1)) and the final one (cells (8, 0) | (8, 1)).
export const MAZE_POINTS = {
  visitorsIn: { cell: [0, 7], x: -8.6, z: 7.525 },
  visitorsOut: { cell: [8, 1], x: 9.675, z: -6.45 },
  minotaurIn: { cell: [8, 0], x: 8.635, z: -10.025 },
  minotaurWait: { cell: [0, 0], x: -8.675, z: -8.775 },
  ambush: { minotaur: [4, 0], public: [4, 1] },
  final: { minotaur: [8, 0], public: [8, 1] },
};

// The model's footprint (m): x -9.98 .. 9.92, z -10.32 .. 7.83; its centre, and the scale that fits it on 8 x 7
// tiles of 2.5 m (19.3 x 17.5 m).
export const MAZE_CENTRE = { x: -0.03, z: -1.245 };
export const MAZE_SCALE = 0.964;

// The open ways between neighbouring cells, from MAZE_MAP: "i,j" -> [[i2, j2], ...] (a grille is not a way).
export function mazeGraph() {
  const g = new Map();
  const link = (a, b) => {
    for (const [p, q] of [[a, b], [b, a]]) {
      const k = `${p[0]},${p[1]}`;
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(q);
    }
  };
  for (let j = 0; j < MAZE_ROWS; j++) {
    for (let i = 0; i < MAZE_COLS; i++) {
      const row = MAZE_MAP[2 * j + 1], below = MAZE_MAP[2 * j + 2];
      if (i < MAZE_COLS - 1 && row[3 * i + 3] === ' ') link([i, j], [i + 1, j]);
      if (j < MAZE_ROWS - 1 && below.slice(3 * i + 1, 3 * i + 3) === '  ') link([i, j], [i, j + 1]);
    }
  }
  return g;
}
