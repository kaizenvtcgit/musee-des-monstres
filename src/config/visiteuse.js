// The 40-animation visitor (src/assets/3d/visiteuse.glb.json, made by scripts/3d/visiteuse-to-glb.py): her clips,
// sorted into groups for the test mode's animation tester (src/render3d/animtester.js). The game itself plays Idle,
// Walk and Run, like on every visitor; the others are there to be tried out, then used one by one.
// Their French names: 'anim.<clip>' (src/i18n/fr.js); the groups': 'animtest.group.<group>'.
export const VISITEUSE_MODEL = 'visiteuse';

export const VISITEUSE_CLIPS = {
  wait: ['Idle', 'Female Standing Pose', 'impatient idle', 'Looking', 'Looking Down', 'Looking Behind left', 'Looking Behind right'],
  move: ['Walk', 'tired Walk', 'Run', 'Run Look Back'],
  feel: ['Surprised', 'Victory', 'Defeat', 'Defeated', 'Yelling While Standing', 'Standing Clap', 'Silly Dancing', 'Pointing', 'Charge and pointing'],
  sit: ['Stand To Sit', 'Sitting (1)', 'Sitting Clap', 'Sitting Drinking', 'Sitting Talking', 'Sitting Talking (1)', 'Sit To Stand'],
  do: ['Drinking', 'Drinking Fountain', 'Opening Door Inwards', 'Open Door Outwards', 'Picking Up', 'Gathering Objects', 'Golf Tee Up', 'Golf Putt', 'Exiting Car', 'Lying Down'],
  hang: ['Stand To Freehang', 'Hanging Idle', 'Freehang Drop'],
};
