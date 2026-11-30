// Some 3D people come with a weapon in hand (the Quaternius suit model holds a "Pistol"): a museum for
// families shows none. park-scene.js takes these parts out of the models when it loads them.
const WEAPON = /pistol|revolver|gun|rifle|knife|sword|axe/i;

export function isWeapon(name) {
  return WEAPON.test(name ?? '');
}
