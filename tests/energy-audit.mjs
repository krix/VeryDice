// Energy audit: in a passive system (no actuators) the total mechanical energy
// must never increase. Every increase is an unphysical "jump".
// Usage: npm run test:energy
import { initPhysics, PhysicsWorld } from '../src/physics/PhysicsWorld.js';
import { DIE_TYPES } from '../src/core/dice-types.js';
import { createRng } from '../src/core/rng.js';
import { rotate } from '../src/core/vec.js';
import { makeThrow } from '../src/game/throws.js';

await initPhysics();
const G = 981;

const qmul = (a, b) => ({
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
});
const conj = (q) => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

export function energy(world) {
  let E = 0;
  for (const { body } of world.dice.values()) {
    const m = body.mass(), v = body.linvel(), w = body.angvel(), p = body.translation();
    const I = body.principalInertia();
    const frame = qmul(body.rotation(), body.principalInertiaLocalFrame());
    const wl = rotate([w.x, w.y, w.z], conj(frame));
    E += m * G * p.y + 0.5 * m * (v.x * v.x + v.y * v.y + v.z * v.z)
       + 0.5 * (I.x * wl[0] ** 2 + I.y * wl[1] ** 2 + I.z * wl[2] ** 2);
  }
  return E;
}

/** Runs a scene and reports energy jumps, converted into the "jump height of the lightest die". */
export function audit(world, seconds = 4) {
  const mMin = Math.min(...[...world.dice.values()].map((d) => d.body.mass()));
  let E = energy(world), worst = 0, events = 0;
  for (let s = 0; s < seconds / world.dt; s++) {
    world.step();
    const E2 = energy(world);
    const jump = (E2 - E) / (mMin * G); // cm
    if (jump > 0.2) events++;
    worst = Math.max(worst, jump);
    E = E2;
  }
  return { events, worst };
}

const types = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'].map((id) => DIE_TYPES[id]);
if (import.meta.url === `file://${process.argv[1]}`) {
  const rand = createRng(99);
  const scenes = {
    'app throws, 6 dice': () => {
      const w = new PhysicsWorld(); w.setTray(17, 23);
      makeThrow(types.map((t) => t.size), w.tray, rand).forEach((t, i) => w.addDie(types[i], t)); return w;
    },
    'app throws, 12 dice': () => {
      const w = new PhysicsWorld(); w.setTray(17, 23);
      const pick = Array.from({ length: 12 }, () => types[Math.floor(rand() * 6)]);
      makeThrow(pick.map((t) => t.size), w.tray, rand).forEach((t, i) => w.addDie(pick[i], t)); return w;
    },
    'two dice dropped right next to each other': () => {
      const w = new PhysicsWorld(); w.setTray(17, 23);
      const a = types[Math.floor(rand() * 6)], b = types[Math.floor(rand() * 6)];
      const gap = a.size + b.size + 0.05 + rand() * 0.3;
      const q = () => { const r = { x: rand() - .5, y: rand() - .5, z: rand() - .5, w: rand() - .5 }; const n = Math.hypot(r.x, r.y, r.z, r.w); return { x: r.x / n, y: r.y / n, z: r.z / n, w: r.w / n }; };
      w.addDie(a, { position: { x: -gap / 2, y: 4, z: 0 }, rotation: q() });
      w.addDie(b, { position: { x: gap / 2, y: 4 + rand(), z: 0 }, rotation: q(), linvel: { x: -20, y: 0, z: 0 } });
      return w;
    },
    'die falls onto a die': () => {
      const w = new PhysicsWorld(); w.setTray(17, 23);
      w.addDie(types[Math.floor(rand() * 6)], { position: { x: 0, y: 1.5, z: 0 } });
      w.addDie(types[Math.floor(rand() * 6)], { position: { x: (rand() - .5) * 1.2, y: 6, z: (rand() - .5) * 1.2 }, angvel: { x: rand() * 10, y: 0, z: rand() * 10 } });
      return w;
    },
  };
  for (const [name, make] of Object.entries(scenes)) {
    let ev = 0, worst = 0, runs = 60, bad = 0;
    for (let i = 0; i < runs; i++) {
      const w = make();
      const r = audit(w);
      ev += r.events; worst = Math.max(worst, r.worst); if (r.worst > 0.5) bad++;
      w.dispose();
    }
    console.log(`${name.padEnd(46)} throws with jumps >5 mm: ${String(bad).padStart(2)}/${runs}   worst jump: ${worst.toFixed(1)} cm`);
  }
}
