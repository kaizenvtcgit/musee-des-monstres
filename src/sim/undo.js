// Undo: the last constructions and demolitions taken back, one at a time (Ctrl+Z or the Undo button).
// Before each one the park is noted (serializeWorld); taking it back puts the park back as it was then.
// Money: only what that action cost (or gave back) is returned; what was earned since is kept.
import { serializeWorld, restoreWorld } from './save.js';

export const UNDO_MAX = 20;

const mark = (w) => `${w.grid.version}|${w.wallet.money}|${w.builder.nextId}|${JSON.stringify(w.parking)}`;

export class UndoStack {
  constructor(world, max = UNDO_MAX) {
    this.world = world;
    this.max = max;
    this.steps = [];
  }

  // Runs `action` (a construction or a demolition); noted if it changed the park. Returns what `action` returns.
  record(action) {
    const w = this.world;
    const before = mark(w), money = w.wallet.money, data = serializeWorld(w);
    const result = action();
    if (mark(w) !== before) {
      this.steps.push({ data, spent: money - w.wallet.money });
      if (this.steps.length > this.max) this.steps.shift();
    }
    return result;
  }

  get canUndo() {
    return this.steps.length > 0;
  }

  // Takes back the last one; false when there is none.
  undo() {
    const step = this.steps.pop();
    if (!step) return false;
    const w = this.world;
    const money = w.wallet.money + step.spent, earned = w.wallet.totalEarned;
    // (the weather goes on: an undo does not bring back the sky of then, src/sim/weather.js)
    const { speed, ticketPrice, weather } = w, done = new Set(w.completedObjectives);
    restoreWorld(w, step.data);
    Object.assign(w, { speed, ticketPrice, weather });
    for (const id of done) w.completedObjectives.add(id);
    w.wallet.money = money;
    w.wallet.totalEarned = earned;
    w.grid.version++;
    return true;
  }
}
