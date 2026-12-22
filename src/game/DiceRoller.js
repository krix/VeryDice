// Combines physics, graphics and sound into a simple dice API – the entry point
// for your own game:
//
//   const result = await roller.roll({ d20: 1, d6: 2 }, { modifier: 3 });
//   console.log(result.total, result.dice);
//
//   roller.place('d6');           // put a die on the table (it drops onto the felt)
//   roller.remove(roller.dice[0]); // take a die away
//
// Events: 'rollstart', 'diesettled' (a single die came to rest),
// 'result' (all dice at rest; detail = null when the table is empty).
// The result always reflects what is currently lying on the table.
import * as THREE from 'three';
import { DIE_TYPES, DIE_ORDER, CUTS, roundnessFor } from '../core/dice-types.js';
import { createRng } from '../core/rng.js';
import { randomQuaternion } from '../core/vec.js';
import { makeThrow } from './throws.js';
import { SettleTracker } from './SettleTracker.js';
import { buildDieGeometry } from '../render/dieGeometry.js';
import { dieMaterial, crystalInnerMaterial } from '../render/themes.js';

const geometryCache = new Map();
const geometryFor = (type, cut = 'round') => {
  const key = `${type.id}|${cut}`;
  if (!geometryCache.has(key)) {
    geometryCache.set(key, buildDieGeometry(type, { roundness: roundnessFor(type, cut), faceted: CUTS[cut].faceted }));
  }
  return geometryCache.get(key);
};

/** A die mesh without physics (e.g. for previews). */
export function createDieMesh(type, theme) {
  const cut = theme.cut ?? 'round';
  const mesh = new THREE.Mesh(geometryFor(type, cut), dieMaterial(type, theme));
  return mesh;
}

export class DiceRoller extends EventTarget {
  /**
   * @param {object} opts
   * @param {'keep'|'nudge'} [opts.cocked='keep'] how to handle cocked dice (see SettleTracker)
   */
  constructor({ physics, stage, audio, theme, seed, cocked = 'keep' }) {
    super();
    this.cockedPolicy = cocked;
    this.physics = physics;
    this.stage = stage;
    this.audio = audio;
    this.theme = theme;
    this.rand = createRng(seed);
    this.dice = [];
    this.acc = 0;
    this.rolling = false;   // true while waiting for dice to come to rest
    this.thrown = false;    // last action was a throw (not just placing/removing)
    this.modifier = 0;
    this.tracker = new SettleTracker(physics, this.rand, { cocked });
    this.vanishing = [];
    this.idleFrames = 0;
    physics.onImpact = (imp) => audio?.impact(imp);
  }

  get cut() { return this.theme.cut ?? 'round'; }

  /** Crystal dice get an inner shell showing the back facets (see crystalInnerMaterial). */
  _decorate(die) {
    const old = die.mesh.getObjectByName('inner');
    if (old) die.mesh.remove(old);
    if (this.theme.kind !== 'crystal') return;
    const inner = new THREE.Mesh(die.mesh.geometry, crystalInnerMaterial(this.theme));
    inner.name = 'inner';
    inner.scale.setScalar(0.985);
    die.mesh.add(inner);
  }

  /** Switches the design. If the cut changes, the dice also get a new collision shape. */
  setTheme(theme) {
    const oldCut = this.cut;
    this.theme = theme;
    for (const d of this.dice) {
      d.mesh.material = dieMaterial(d.type, d.extra?.theme ?? theme);
      if (this.cut !== oldCut) {
        d.mesh.geometry = geometryFor(d.type, this.cut);
        this.physics.setRoundness(d.id, roundnessFor(d.type, this.cut));
      }
      this._decorate(d);
    }
    if (this.cut !== oldCut) this.idleFrames = 0;
  }

  /** Removes all dice from the table. */
  clear() {
    for (const d of this.dice) {
      this.physics.removeDie(d.id);
      this.stage.diceGroup.remove(d.mesh);
    }
    this.dice = [];
    this.tracker = new SettleTracker(this.physics, this.rand, { cocked: this.cockedPolicy });
    this.rolling = false;
  }

  /**
   * @param {object} [extra] { theme, physics, decorate(mesh) } – per-die look and physics
   *   (e.g. a different material or a loaded die), see PhysicsWorld.addDie
   */
  _spawn(type, t, extra = null) {
    const id = this.physics.addDie(type, t, roundnessFor(type, this.cut), extra?.physics);
    const mesh = new THREE.Mesh(geometryFor(type, this.cut), dieMaterial(type, extra?.theme ?? this.theme));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.stage.diceGroup.add(mesh);
    const p = new THREE.Vector3(t.position.x, t.position.y, t.position.z);
    const q = new THREE.Quaternion(t.rotation.x, t.rotation.y, t.rotation.z, t.rotation.w);
    mesh.position.copy(p);
    mesh.quaternion.copy(q);
    mesh.userData.dieId = id;
    const die = { id, type, mesh, extra, prevP: p.clone(), prevQ: q.clone(), curP: p, curQ: q, result: null };
    this._decorate(die);
    extra?.decorate?.(mesh);
    this.dice.push(die);
    this.tracker.track(id, type);
    this.idleFrames = 0;
    return die;
  }

  /**
   * Throws a selection of dice.
   * @param {Record<string, number>} selection e.g. { d6: 2, d20: 1 }
   * @param {object} [opts]
   * @param {number} [opts.modifier=0] fixed bonus/penalty
   * @param {{origin:{x,z}, velocity:{x,z}}} [opts.gesture] throw by swipe gesture
   * @returns {Promise<RollResult>}
   */
  roll(selection, { modifier = 0, gesture } = {}) {
    this.clear();
    const types = [];
    for (const id of DIE_ORDER) for (let i = 0; i < (selection[id] ?? 0); i++) types.push(DIE_TYPES[id]);
    if (!types.length) return Promise.resolve(null);
    const throws = makeThrow(types.map((t) => t.size), this.physics.tray, this.rand, gesture);
    types.forEach((type, i) => this._spawn(type, throws[i]));
    this.rolling = true;
    this.thrown = true;
    this.modifier = modifier;
    this.dispatchEvent(new CustomEvent('rollstart', { detail: { count: types.length } }));
    return new Promise((resolve) => { this._resolve = resolve; });
  }

  /**
   * Throws a list of dice types and returns the spawned dice in the same order
   * (so a game can map each die on the table to its own data).
   * @param {string[]} typeIds e.g. ['d6', 'd6', 'd20']
   * @param {object} [opts] { gesture }
   */
  throwList(items, { gesture } = {}) {
    this.clear();
    return this._throwTypes(items.map((it) => (typeof it === 'string' ? { type: DIE_TYPES[it] } : { ...it, type: DIE_TYPES[it.type] })), gesture);
  }

  /**
   * Re-throws some dice. All other dice stay frozen where they are and keep their result.
   * @param {object[]} dice dice from this.dice
   * @returns {object[]} the new dice, in the same order as `dice`
   */
  rethrow(dice, { gesture } = {}) {
    const items = dice.map((d) => ({ ...d.extra, type: d.type }));
    for (const d of dice) {
      this.physics.removeDie(d.id);
      this.tracker.untrack(d.id);
      this.stage.diceGroup.remove(d.mesh);
      this.dice.splice(this.dice.indexOf(d), 1);
    }
    for (const d of this.dice) this.physics.setFrozen(d.id, true);
    return this._throwTypes(items, gesture);
  }

  /**
   * Puts dice back exactly where they lay (save games): no throw, no new result.
   * They are frozen like kept dice until they are thrown again.
   * @param {Array<{type:string, position, rotation, result:object}>} items
   */
  restore(items) {
    this.clear();
    return items.map((it) => {
      const die = this._spawn(DIE_TYPES[it.type], it, { theme: it.theme, physics: it.physics, decorate: it.decorate });
      this.physics.setFrozen(die.id, true);
      this.tracker.items.get(die.id).result = { ...it.result };
      die.result = { ...it.result };
      return die;
    });
  }

  /** @param {Array<{type, theme?, physics?, decorate?}>} items */
  /** Lets a lying die hop up once more by itself (it is evaluated again when it comes to rest). */
  hop(die) {
    const body = this.physics.dice.get(die.id)?.body;
    if (!body) return;
    const r = this.rand, m = body.mass();
    const I = m * die.type.size * die.type.size * 0.4;
    body.applyImpulse({ x: (r() - 0.5) * 40 * m, y: 150 * m, z: (r() - 0.5) * 40 * m }, true);
    body.applyTorqueImpulse({ x: (r() - 0.5) * 70 * I, y: (r() - 0.5) * 70 * I, z: (r() - 0.5) * 70 * I }, true);
    this.rolling = true;
    this.idleFrames = 0;
  }

  _throwTypes(items, gesture) {
    if (!items.length) return [];
    const throws = makeThrow(items.map((it) => it.type.size), this.physics.tray, this.rand, gesture);
    const spawned = items.map((it, i) => this._spawn(it.type, throws[i], it));
    this.rolling = true;
    this.thrown = true;
    this.modifier = 0;
    this.dispatchEvent(new CustomEvent('rollstart', { detail: { count: items.length } }));
    return spawned;
  }

  /**
   * Puts a die on the table: it drops from a small height onto a free spot
   * (or onto the given spot, e.g. when undoing) and counts as soon as it comes to rest.
   * @param {string} typeId e.g. 'd6'
   * @param {{position, rotation}} [at] exact pose (optional)
   */
  place(typeId, at) {
    const type = DIE_TYPES[typeId];
    const r = this.rand;
    let state;
    if (at) {
      state = { position: { ...at.position, y: at.position.y + 0.3 }, rotation: at.rotation };
    } else {
      const spot = this._freeSpot(type.size);
      state = {
        position: { x: spot.x, y: type.size + 2 + r() * 1.5, z: spot.z },
        rotation: randomQuaternion(r),
        linvel: { x: (r() - 0.5) * 10, y: -15, z: (r() - 0.5) * 10 },
        angvel: { x: (r() - 0.5) * 12, y: (r() - 0.5) * 12, z: (r() - 0.5) * 12 },
      };
    }
    const die = this._spawn(type, state);
    if (!this.rolling) this.thrown = false;
    this.rolling = true;
    return die;
  }

  /** Takes a die off the table (short shrink animation). Returns its last pose. */
  remove(die) {
    const i = this.dice.indexOf(die);
    if (i < 0) return null;
    const { p, q } = this.physics.getTransform(die.id);
    const at = { type: die.type.id, position: { x: p.x, y: p.y, z: p.z }, rotation: { x: q.x, y: q.y, z: q.z, w: q.w } };
    this.physics.removeDie(die.id);
    this.tracker.untrack(die.id);
    this.dice.splice(i, 1);
    this.vanishing.push({ mesh: die.mesh, t: 0 });
    this.idleFrames = 0;
    if (!this.rolling) this.thrown = false;
    if (!this.dice.length) {
      this.rolling = false;
      this.lastResult = null;
      this.dispatchEvent(new CustomEvent('result', { detail: null }));
    } else if (!this.rolling) {
      this._finish();
    }
    return at;
  }

  /** Die under a screen point (or null). */
  pick(clientX, clientY) {
    const rect = this.stage.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const rc = this.stage.raycaster;
    rc.setFromCamera(ndc, this.stage.camera);
    const hit = rc.intersectObjects(this.dice.map((d) => d.mesh), false)[0];
    return hit ? this.dice.find((d) => d.mesh === hit.object) : null;
  }

  /** Free spot in the tray, as far away from other dice as possible. */
  _freeSpot(radius) {
    const { width: W, depth: D } = this.physics.tray;
    const m = radius + 0.8;
    let best = { x: 0, z: 0 }, bestGap = -Infinity;
    for (let i = 0; i < 60; i++) {
      const c = { x: (this.rand() - 0.5) * (W - 2 * m), z: (this.rand() - 0.5) * (D - 2 * m) };
      let gap = Infinity;
      for (const d of this.dice) gap = Math.min(gap, Math.hypot(c.x - d.curP.x, c.z - d.curP.z) - d.type.size - radius);
      gap -= Math.hypot(c.x, c.z) * 0.08; // slightly prefer the center
      if (gap > bestGap) { bestGap = gap; best = c; }
    }
    return best;
  }

  /** Call once per screen frame. Simulates with a fixed time step and interpolates the rendering. */
  update(frameDt) {
    const dt = this.physics.dt;
    this.acc += Math.min(frameDt, 0.1);
    let steps = 0;
    while (this.acc >= dt && steps < 120) { // 120 steps ≈ 125 ms of simulation time per frame
      for (const d of this.dice) { d.prevP.copy(d.curP); d.prevQ.copy(d.curQ); }
      this.physics.step();
      for (const d of this.dice) {
        const { p, q } = this.physics.getTransform(d.id);
        d.curP.set(p.x, p.y, p.z);
        d.curQ.set(q.x, q.y, q.z, q.w);
      }
      for (const { id, result } of this.tracker.update(dt)) {
        const die = this.dice.find((d) => d.id === id);
        die.result = result;
        this.dispatchEvent(new CustomEvent('diesettled', { detail: { type: die.type.id, ...result } }));
      }
      if (this.rolling && this.dice.length && this.tracker.allDone) this._finish();
      this.acc -= dt;
      steps++;
    }
    const alpha = this.acc / dt;
    let moving = false;
    for (const d of this.dice) {
      d.mesh.position.lerpVectors(d.prevP, d.curP, alpha);
      d.mesh.quaternion.slerpQuaternions(d.prevQ, d.curQ, alpha);
      if (d.prevP.distanceToSquared(d.curP) > 1e-8) moving = true;
    }
    // removed dice shrink briefly and disappear
    for (const v of this.vanishing) {
      v.t += frameDt / 0.18;
      const k = Math.max(0, 1 - v.t);
      v.mesh.scale.setScalar(k * k * (3 - 2 * k));
      v.mesh.position.y += frameDt * 6;
      if (v.t >= 1) this.stage.diceGroup.remove(v.mesh);
    }
    if (this.vanishing.length) moving = true;
    this.vanishing = this.vanishing.filter((v) => v.t < 1);
    this.idleFrames = moving || this.rolling ? 0 : this.idleFrames + 1;
  }

  /** true while anything is moving (to save power when rendering). */
  get active() { return this.idleFrames < 10; }

  _finish() {
    this.rolling = false;
    const result = summarize(this.dice.map((d) => {
      const r = this.tracker.items.get(d.id).result;
      return { ...r, type: d.type.id, face: r.label, label: d.type.label };
    }), this.modifier);
    result.thrown = this.thrown;
    this.lastResult = result;
    this.dispatchEvent(new CustomEvent('result', { detail: result }));
    this._resolve?.(result);
    this._resolve = null;
  }
}

/**
 * Summarizes individual results. D% and D10 are combined in pairs into a
 * percentile roll (1–100); "00" + "0" equals 100.
 * @typedef {{ total:number, modifier:number, cocked:number, groups:Array<{label:string,value:number,detail?:string,type:string,cocked?:boolean}>, dice:Array }} RollResult
 *   cocked = number of cocked dice – a game could e.g. have them re-rolled
 */
export function summarize(dice, modifier = 0) {
  const tens = dice.filter((d) => d.type === 'd100');
  const ones = dice.filter((d) => d.type === 'd10');
  const groups = [];
  const usedOnes = new Set();
  tens.forEach((t, i) => {
    const o = ones[i];
    if (o) {
      usedOnes.add(o);
      const v = t.raw * 10 + o.raw;
      groups.push({ type: 'percent', label: 'D%', value: v === 0 ? 100 : v, detail: `${t.raw === 0 ? '00' : t.raw * 10} + ${o.raw}`, cocked: t.cocked || o.cocked });
    } else {
      groups.push({ type: 'd100', label: 'D%', value: t.value, cocked: t.cocked });
    }
  });
  for (const d of dice) {
    if (d.type === 'd100' || usedOnes.has(d)) continue;
    groups.push({ type: d.type, label: d.label, value: d.value, cocked: d.cocked });
  }
  const order = ['d4', 'd6', 'd8', 'd10', 'percent', 'd100', 'd12', 'd20'];
  groups.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  const total = groups.reduce((s, g) => s + g.value, 0) + modifier;
  const cocked = groups.filter((g) => g.cocked).length;
  return { total, modifier, groups, dice, cocked };
}
