import { describe, it, expect } from 'vitest';
import { hasBubble } from '../../src/render/bubbles.js';

// every mood a visitor can have (src/sim/visitors.js) has its bubble, else the 3D view shows a blank square
describe('mood bubbles', () => {
  it('has a bubble for every non-happy mood', () => {
    for (const mood of ['bored', 'hungry', 'scared', 'thirsty', 'pressed', 'hurt']) expect(hasBubble(`bubble-${mood}`), mood).toBe(true);
    expect(hasBubble('bubble-nope')).toBe(false);
  });
});
