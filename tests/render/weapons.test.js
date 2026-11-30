import { describe, it, expect } from 'vitest';
import { isWeapon } from '../../src/render3d/weapons.js';

describe('isWeapon', () => {
  it('the pistol of the suit model and other weapons', () => {
    for (const n of ['Pistol', 'Revolver', 'Gun', 'Shotgun', 'Rifle', 'Knife', 'Sword', 'Axe', 'pistol_001']) expect(isWeapon(n), n).toBe(true);
  });
  it('the body parts of the people are not weapons', () => {
    for (const n of ['Suit_Body', 'Suit_Head', 'Suit_Legs', 'Suit_Feet', 'Worker_Body', 'Vendeur', 'Formad_Head', '']) expect(isWeapon(n), n).toBe(false);
  });
});
