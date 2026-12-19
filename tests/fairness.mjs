// Fairness test: throws every die type many times, purely physically (no graphics),
// and checks with a chi-squared test whether all faces come up equally often.
// Usage: npm run test:fairness  [-- --rolls 1200] [-- --cut gem]
import { initPhysics, PhysicsWorld } from '../src/physics/PhysicsWorld.js';
import { DIE_TYPES, DIE_ORDER, roundnessFor } from '../src/core/dice-types.js';
import { SettleTracker } from '../src/game/SettleTracker.js';
import { createRng } from '../src/core/rng.js';
import { makeThrow } from '../src/game/throws.js';

const argRolls = process.argv.indexOf('--rolls');
const ROLLS = argRolls > 0 ? Number(process.argv[argRolls + 1]) : 1200;
const argCut = process.argv.indexOf('--cut');
const CUT = argCut > 0 ? process.argv[argCut + 1] : 'round'; // 'round' or 'gem' (gem cut)
const PER_THROW = 6;
// critical chi² values for p = 0.01
const CHI2_CRIT = { 3: 11.34, 5: 15.09, 7: 18.48, 9: 21.67, 11: 24.72, 19: 36.19 };

await initPhysics();
console.log(`Cut: ${CUT}`);
const rand = createRng(12345);
const tray = { width: 30, depth: 30 };
let allOk = true;

for (const id of DIE_ORDER.filter((d) => d !== 'd100')) {
  const type = DIE_TYPES[id];
  const counts = new Map();
  let rolls = 0, nudges = 0, cocked = 0, simTime = 0, maxTime = 0;
  const t0 = performance.now();
  while (rolls < ROLLS) {
    const world = new PhysicsWorld();
    world.setTray(tray.width, tray.depth);
    const tracker = new SettleTracker(world, rand);
    makeThrow(Array(PER_THROW).fill(type.size), tray, rand).forEach((t) => tracker.track(world.addDie(type, t, roundnessFor(type, CUT)), type));
    let steps = 0;
    while (!tracker.allDone && steps < 20 / world.dt) { world.step(); steps++; tracker.update(world.dt); }
    for (const it of tracker.items.values()) {
      counts.set(it.result.raw, (counts.get(it.result.raw) ?? 0) + 1);
      nudges += it.result.nudges; cocked += it.result.cocked ? 1 : 0;
      rolls++;
    }
    simTime += steps * world.dt; maxTime = Math.max(maxTime, steps * world.dt);
    world.dispose();
  }
  const faces = type.sides;
  const expected = rolls / faces;
  let chi2 = 0;
  const keys = [...counts.keys()].sort((a, b) => a - b);
  for (const k of keys) chi2 += (counts.get(k) - expected) ** 2 / expected;
  chi2 += (faces - keys.length) * expected; // faces that never came up
  const ok = chi2 < CHI2_CRIT[faces - 1];
  allOk &&= ok;
  const throws = Math.ceil(ROLLS / PER_THROW);
  console.log(
    `${type.label.padEnd(4)} ${ok ? '✔ fair ' : '✘ SUSPICIOUS'}  χ²=${chi2.toFixed(1).padStart(5)} (limit ${CHI2_CRIT[faces - 1]})` +
    `  avg. time to rest ${(simTime / throws).toFixed(2)} s, max ${maxTime.toFixed(1)} s, nudged ${nudges}×, counted as cocked ${cocked}×` +
    `  [${(performance.now() - t0).toFixed(0)} ms]`,
  );
  console.log('      ' + keys.map((k) => `${k}:${counts.get(k)}`).join('  '));
}
process.exit(allOk ? 0 : 1);
