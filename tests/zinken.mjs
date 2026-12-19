// Misst per Physik, wie oft die gezinkte Zahl oben liegt (Gewicht hinter der 1 → die 6 kommt öfter):
//   node tests/zinken.mjs [Würfe]
const root = new URL('..', import.meta.url).href.replace(/\/$/, '');
const { initPhysics, PhysicsWorld } = await import(root + '/src/physics/PhysicsWorld.js');
const { DIE_TYPES, roundnessFor } = await import(root + '/src/core/dice-types.js');
const { SettleTracker } = await import(root + '/src/game/SettleTracker.js');
const { createRng } = await import(root + '/src/core/rng.js');
const { makeThrow } = await import(root + '/src/game/throws.js');
await initPhysics();
const type = DIE_TYPES.d6;
const i1 = type.faceValue.indexOf(1);
const n = type.faces[i1].normal, dist = type.faces[i1].d * type.size;
const ROLLS = +process.argv[2] || 600;
for (const frac of [0, 0.3, 0.6, 1.0]) {
  const rand = createRng(777);
  const counts = Array(7).fill(0); let rolls = 0, cocked = 0;
  while (rolls < ROLLS) {
    const world = new PhysicsWorld(); world.setTray(17, 20);
    const tracker = new SettleTracker(world, rand);
    makeThrow(Array(5).fill(type.size), world.tray, rand).forEach((t) => {
      // gleicher Weg wie im Spiel (PhysicsWorld.addDie mit load)
      const id = world.addDie(type, t, roundnessFor(type, 'round'), frac ? { load: { normal: n, dist, frac } } : null);
      tracker.track(id, type);
    });
    let steps = 0;
    while (!tracker.allDone && steps < 20 / world.dt) { world.step(); steps++; tracker.update(world.dt); }
    for (const it of tracker.items.values()) { counts[it.result.raw]++; cocked += it.result.cocked; rolls++; }
    world.dispose();
  }
  console.log(`Zusatzgewicht ${String(frac * 100).padStart(3)} %: ` + counts.slice(1).map((c, v) => `${v + 1}:${(100 * c / rolls).toFixed(1)}%`).join('  ') + `  schief ${cocked}`);
}
