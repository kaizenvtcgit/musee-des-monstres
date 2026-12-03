// The rain in 3D (src/sim/weather.js): streaks falling in a box round the point the camera looks at, more or less
// seen as it rains more or less (rainAmount). One LineSegments, its streaks moved on the CPU (a few thousand points).
import * as THREE from 'three';

const COUNT = 1500;
const BOX = 40; // m across, round the focus
const HIGH = 22; // m: from the ground up to there
const FALL = 14; // m/s
const STREAK = 0.55; // m long
const WIND = 0.12; // (they slant a little)

export function createRain(s3) {
  const pos = new Float32Array(COUNT * 6);
  const drops = Array.from({ length: COUNT }, () => ({ x: (Math.random() - 0.5) * BOX, y: Math.random() * HIGH, z: (Math.random() - 0.5) * BOX, v: FALL * (0.85 + Math.random() * 0.3) }));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: 0xb8c8d8, transparent: true, opacity: 0, depthWrite: false });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.visible = false;
  lines.renderOrder = 3;
  s3.add(lines);
  return {
    // `amount` 0 .. 1, `focus` { x, z } (m)
    update(dt, amount, focus) {
      lines.visible = amount > 0.01;
      if (!lines.visible) return;
      mat.opacity = 0.45 * amount;
      lines.position.set(focus.x, 0, focus.z);
      for (let i = 0; i < COUNT; i++) {
        const d = drops[i];
        d.y -= d.v * dt;
        d.x += d.v * WIND * dt;
        if (d.y < 0) {
          d.y += HIGH;
          d.x = (Math.random() - 0.5) * BOX;
          d.z = (Math.random() - 0.5) * BOX;
        }
        if (d.x > BOX / 2) d.x -= BOX;
        const k = i * 6;
        pos[k] = d.x;
        pos[k + 1] = d.y;
        pos[k + 2] = d.z;
        pos[k + 3] = d.x - STREAK * WIND;
        pos[k + 4] = d.y + STREAK;
        pos[k + 5] = d.z;
      }
      geo.attributes.position.needsUpdate = true;
    },
    dispose() {
      s3.remove(lines);
      geo.dispose();
      mat.dispose();
    },
  };
}
