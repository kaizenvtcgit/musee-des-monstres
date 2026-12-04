// What the 40-animation visitor (src/config/visiteuse.js) plays in the park, from what she is doing in the game
// (src/sim/visitors.js and the activities' own modules). The other visitors' models only have Idle, Walk, Run and
// Wave and follow the 2D scene's animation (src/render3d/park-scene.js followAnimation); she plays her own clips.
// Pure: no three.js here (the 3D side: src/render3d/visiteuse3d.js).
import { readsLectern } from '../sim/lectern.js';

// Clips whose hips walk forward in the file (she walks up to the spout before drinking) but which the game plays
// where it puts her: their hips held over her feet.
export const HOLD_IN_PLACE = ['Drinking Fountain'];

// Played once and held at their end (the others loop while she does the thing).
export const ONCE = ['Surprised', 'Golf Putt', 'Picking Up', 'Gathering Objects'];

// Seated (src/render3d/visiteuse3d.js seatBody): by place. In the file, "Standing Clap" and "Yelling While Standing"
// are seated too.
export const SEATED = {
  veillee: 'Sitting (1)', // listening to the storyteller
  spectre: 'Yelling While Standing', // the spectre shows itself under the arch
  bow: 'Sitting Clap', // the storyteller bows: the end of the story
  refuge: 'Sitting Talking (1)', // waiting for the rain to stop, chatting
  banquet: 'Sitting Talking', // at table
  train: 'Sitting (1)',
  aid: 'Sitting (1)', // on the edge of the care table
};

// The same visitor always the same way (several of them do not all move together).
const hash = (id) => [...String(id)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
// One clip of `list`, changing every `every` seconds of the park's time.
const pick = (list, v, time, every) => list[(Math.floor(time / every) + hash(v.id)) % list.length];

const WAITING = new Set(['hungry', 'thirsty', 'pressed']);

// { move, still }: her clip while she walks, and while she stands still. `time`: the park's time (s); `builder`:
// the park's buildings (for the lecterns), optional.
export function visiteuseClips(v, { time = 0, builder = null } = {}) {
  if (v.state === 'fleeing') return { move: 'Run Look Back', still: 'Surprised' };
  let move = 'Walk';
  if (v.target?.kind === 'refuge') move = 'Run'; // to the shelter, out of the rain
  else if (v.mood === 'bored' || v.mood === 'hurt' || v.state === 'firstAid') move = 'tired Walk';

  let still = 'Idle';
  switch (v.state) {
    case 'watching': {
      const lectern = v.target?.kind === 'enclosure' && builder && v.tile && readsLectern(builder, v.tile, v.target.id);
      if (v.reading || lectern) still = 'Looking Down'; // a park map, a lectern
      else if (v.mood === 'happy') still = pick(['Pointing', 'Idle', 'Looking'], v, time, 5);
      else still = 'Looking';
      break;
    }
    case 'queuing': // the Petit Train
      still = 'impatient idle';
      break;
    case 'toilets':
      still = 'impatient idle'; // (in its cabin she is not seen)
      break;
    case 'fountain': {
      const f = v.fount;
      if (!f?.post) still = 'impatient idle'; // her turn to come
      else if (f.phase === 'at') still = f.post === 'drink' ? 'Drinking Fountain' : 'Drinking';
      break;
    }
    case 'golf': {
      const g = v.golf;
      if (g?.phase === 'queue') still = 'impatient idle';
      else if (g?.act === 'putt') still = 'Golf Putt';
      else if (g?.act === 'cup') still = 'Picking Up'; // her ball, out of the cup
      break;
    }
    case 'maze': // at a crossing: which way?
      still = pick(['Looking Behind left', 'Looking', 'Looking Behind right'], v, time, 3);
      break;
    case 'banquet': {
      const p = v.feast?.phase;
      if (p === 'drink') still = 'Drinking Fountain';
      else if (p === 'queue') still = 'impatient idle';
      else if (p === 'tri') still = 'Gathering Objects'; // her leftovers, sorted
      else if (p === 'wait') still = 'Looking'; // under the shelter, looking at the rain
      break;
    }
    case 'firstAid':
      still = 'Defeated'; // hurt, waiting for the nurse
      break;
    default:
      break;
  }
  if (still === 'Idle' && WAITING.has(v.mood)) still = 'impatient idle';
  else if (still === 'Idle' && v.mood === 'bored') still = 'Defeat';
  else if (still === 'Idle' && v.mood === 'scared') still = 'Looking Behind left';
  return { move, still };
}

// Her seated clip at the Veillée des légendes, from the storyteller's clip (src/sim/veillee.js storyAt).
export function veilleeSeatedClip(tellerClip) {
  if (tellerClip === 'MontrerLeSpectre') return SEATED.spectre;
  if (tellerClip === 'Saluer') return SEATED.bow;
  return SEATED.veillee;
}
