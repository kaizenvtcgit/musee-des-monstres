import { describe, it, expect } from 'vitest';
import { visiteuseClips, veilleeSeatedClip, SEATED, HOLD_IN_PLACE, ONCE } from '../../src/render/visiteuse.js';
import { VISITEUSE_CLIPS } from '../../src/config/visiteuse.js';

const v = (o) => ({ id: 'vis1', state: 'walking', mood: 'happy', ...o });

describe('the 40-animation visitor in the park', () => {
  it('walks, and waits standing, by default', () => {
    expect(visiteuseClips(v())).toEqual({ move: 'Walk', still: 'Idle' });
  });

  it('runs away looking back from an escaped monster, startled when she stops', () => {
    expect(visiteuseClips(v({ state: 'fleeing', mood: 'scared' }))).toEqual({ move: 'Run Look Back', still: 'Surprised' });
  });

  it('runs to a shelter from the rain', () => {
    expect(visiteuseClips(v({ target: { kind: 'refuge' } })).move).toBe('Run');
  });

  it('drags her feet when bored or hurt', () => {
    expect(visiteuseClips(v({ mood: 'bored' })).move).toBe('tired Walk');
    expect(visiteuseClips(v({ mood: 'hurt' })).move).toBe('tired Walk');
  });

  it('drinks at the spout, from her flask at the niche, and waits her turn', () => {
    expect(visiteuseClips(v({ state: 'fountain', fount: { post: 'drink', phase: 'at' } })).still).toBe('Drinking Fountain');
    expect(visiteuseClips(v({ state: 'fountain', fount: { post: 'bottle', phase: 'at' } })).still).toBe('Drinking');
    expect(visiteuseClips(v({ state: 'fountain', fount: { post: null } })).still).toBe('impatient idle');
  });

  it('putts on the tee and picks her ball out of the cup at the mini-golf', () => {
    expect(visiteuseClips(v({ state: 'golf', golf: { phase: 'course', act: 'putt' } })).still).toBe('Golf Putt');
    expect(visiteuseClips(v({ state: 'golf', golf: { phase: 'course', act: 'cup' } })).still).toBe('Picking Up');
    expect(visiteuseClips(v({ state: 'golf', golf: { phase: 'queue' } })).still).toBe('impatient idle');
  });

  it('reads a park map looking down', () => {
    expect(visiteuseClips(v({ state: 'watching', reading: 'map1' })).still).toBe('Looking Down');
  });

  it('points at the monsters, looks around, now and then, when happy', () => {
    const seen = new Set();
    for (let t = 0; t < 60; t += 5) seen.add(visiteuseClips(v({ state: 'watching' }), { time: t }).still);
    expect([...seen].sort()).toEqual(['Idle', 'Looking', 'Pointing']);
  });

  it('looks which way to go in the labyrinth', () => {
    const still = visiteuseClips(v({ state: 'maze' })).still;
    expect(VISITEUSE_CLIPS.wait).toContain(still);
  });

  it('stamps her feet when she waits hungry, thirsty or in a hurry', () => {
    for (const mood of ['hungry', 'thirsty', 'pressed']) expect(visiteuseClips(v({ mood })).still).toBe('impatient idle');
  });

  it('cries out at the spectre and claps at the bow, seated at the Veillée', () => {
    expect(veilleeSeatedClip('Conter')).toBe(SEATED.veillee);
    expect(veilleeSeatedClip('MontrerLeSpectre')).toBe(SEATED.spectre);
    expect(veilleeSeatedClip('Saluer')).toBe(SEATED.bow);
    expect(veilleeSeatedClip(null)).toBe(SEATED.veillee);
  });

  it('only plays clips she has', () => {
    const all = new Set(Object.values(VISITEUSE_CLIPS).flat());
    const states = [v(), v({ state: 'fleeing' }), v({ state: 'toilets' }), v({ state: 'queuing' }), v({ state: 'firstAid' }),
      v({ state: 'banquet', feast: { phase: 'drink' } }), v({ state: 'banquet', feast: { phase: 'tri' } }), v({ state: 'banquet', feast: { phase: 'wait' } }),
      v({ mood: 'bored' }), v({ mood: 'scared' })];
    for (const s of states) {
      const c = visiteuseClips(s);
      expect(all.has(c.move), c.move).toBe(true);
      expect(all.has(c.still), c.still).toBe(true);
    }
    for (const c of [...Object.values(SEATED), ...HOLD_IN_PLACE, ...ONCE]) expect(all.has(c), c).toBe(true);
  });
});
