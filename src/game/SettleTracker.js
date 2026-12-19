// Detects when a die has come to rest and handles "cocked" dice
// (leaning against the tray wall or another die).
// Criterion: within a time window the die barely moves any more
// (position < 0.06 cm, rotation < 1.5°). This is more robust than pure velocity
// thresholds, because dice leaning on each other jitter slightly in any physics engine.
import { readTop, FLAT_THRESHOLD } from '../core/dice-types.js';

const WINDOW = 0.2;        // s
const MAX_MOVE = 0.06;     // cm
const MAX_TURN = 1 - Math.cos((1.5 * Math.PI) / 180) ** 2; // via |q1·q2|
const MAX_TIME = 9;        // s – read the result at the latest after this
const MAX_NUDGES = 2;

/**
 * How to handle cocked dice:
 *  'keep'  – (default) leave it as it is, the top face counts, the result is marked
 *            as `cocked`. No artificial interference with the physics.
 *  'nudge' – tap it lightly so it tips onto a face (max. 2×). In dense piles this
 *            can knock neighbours – which is why it is not the default.
 */

export class SettleTracker {
  constructor(physics, rand, { cocked = 'keep' } = {}) {
    this.physics = physics;
    this.rand = rand;
    this.cockedPolicy = cocked;
    this.items = new Map();
    this.time = 0;
  }

  track(id, type) {
    this.items.set(id, { type, ref: null, refTime: 0, result: null, nudges: 0, start: this.time });
  }

  untrack(id) { this.items.delete(id); }

  /**
   * Call after every physics step.
   * @returns {Array<{id:number, result:object}>} dice that finished in this step
   */
  update(dt) {
    this.time += dt;
    const finished = [];
    for (const [id, it] of this.items) {
      const fast = !this.physics.isAtRest(id, 4, 1.5);
      if (it.result) {
        // knocked by another die? Then evaluate again.
        if (fast) { it.result = null; it.ref = null; }
        continue;
      }
      const { p, q } = this.physics.getTransform(id);
      if (fast || !it.ref) { it.ref = { p, q }; it.refTime = this.time; continue; }
      const moved = Math.hypot(p.x - it.ref.p.x, p.y - it.ref.p.y, p.z - it.ref.p.z);
      const qd = Math.abs(q.x * it.ref.q.x + q.y * it.ref.q.y + q.z * it.ref.q.z + q.w * it.ref.q.w);
      if (moved > MAX_MOVE || 1 - qd * qd > MAX_TURN) { it.ref = { p, q }; it.refTime = this.time; continue; }
      const timedOut = this.time - it.start > MAX_TIME;
      if (this.time - it.refTime < WINDOW && !timedOut) continue;

      const r = readTop(it.type, q);
      if (this.cockedPolicy === 'nudge' && r.flatness < FLAT_THRESHOLD && it.nudges < MAX_NUDGES && !timedOut) {
        this.physics.nudge(id, this.rand, 0);
        it.nudges++;
        it.ref = null;
        continue;
      }
      it.result = { ...r, cocked: r.flatness < FLAT_THRESHOLD, nudges: it.nudges };
      finished.push({ id, result: it.result });
    }
    return finished;
  }

  get allDone() {
    for (const it of this.items.values()) if (!it.result) return false;
    return true;
  }
}
