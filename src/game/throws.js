// Generates throw parameters (start position, rotation, velocity, spin) for several dice.
// Pure math without graphics – shared by the app and the tests.
import { randomQuaternion } from '../core/vec.js';

/**
 * @param {number[]} radii circumradii of the dice (cm) – determine the minimum spacing
 * @param {{width:number, depth:number}} tray tray dimensions (cm)
 * @param {() => number} rand random number generator
 * @param {object} [gesture] optional swipe gesture
 * @param {{x:number,z:number}} [gesture.origin] release point on the table
 * @param {{x:number,z:number}} [gesture.velocity] throw velocity in cm/s
 */
export function makeThrow(radii, tray, rand, gesture) {
  const count = radii.length;
  const { width: W, depth: D } = tray;
  let origin, vel;
  if (gesture) {
    origin = { x: gesture.origin.x, z: gesture.origin.z };
    vel = gesture.velocity;
  } else {
    // default throw: from the "hand" at the front edge diagonally into the tray
    origin = { x: (rand() - 0.5) * W * 0.4, z: D / 2 - 3 };
    // speed matched to the tray depth: dice roll through the tray but don't pile up
    // at the back wall (measured: half as many cocked dice with 14 dice)
    const speed = D * (1.2 + rand() * 1.2);
    const ang = (rand() - 0.5) * 0.7;
    vel = { x: Math.sin(ang) * speed, z: -Math.cos(ang) * speed };
  }

  // Arrange the dice as in a hand: a grid whose spacing depends on the largest die.
  // This guarantees that the circumspheres never overlap – not even with random
  // jitter. (Overlapping start positions would be resolved violently by the physics.)
  const JITTER = 0.3;
  const rMax = Math.max(...radii);
  const spacing = 2 * rMax + 0.2 + JITTER;
  const perRow = Math.min(4, Math.ceil(Math.sqrt(count)));
  const rows = Math.min(perRow, Math.ceil(count / perRow));
  // shift the whole group into the tray instead of pushing single dice against the wall
  const halfX = ((perRow - 1) / 2) * spacing + rMax + JITTER / 2 + 0.3;
  const halfZ = ((rows - 1) / 2) * spacing + rMax + JITTER / 2 + 0.3;
  origin.x = clamp(origin.x, -W / 2 + halfX, W / 2 - halfX);
  origin.z = clamp(origin.z, -D / 2 + halfZ, D / 2 - halfZ);

  const throws = [];
  for (let i = 0; i < count; i++) {
    const layer = Math.floor(i / (perRow * perRow));
    const k = i % (perRow * perRow);
    const gx = (k % perRow) - (perRow - 1) / 2;
    const gz = Math.floor(k / perRow) - (rows - 1) / 2;
    throws.push({
      position: {
        x: origin.x + gx * spacing + (rand() - 0.5) * JITTER,
        y: 7 + layer * (spacing + 2) + rand() * 2,
        z: origin.z + gz * spacing + (rand() - 0.5) * JITTER,
      },
      rotation: randomQuaternion(rand),
      linvel: { x: vel.x * (0.9 + rand() * 0.2), y: 20 + rand() * 40, z: vel.z * (0.9 + rand() * 0.2) },
      angvel: { x: (rand() - 0.5) * 50, y: (rand() - 0.5) * 50, z: (rand() - 0.5) * 50 },
    });
  }
  return throws;
}

const clamp = (v, a, b) => (a > b ? (a + b) / 2 : Math.min(b, Math.max(a, v)));
