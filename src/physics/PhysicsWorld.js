// Physics world based on Rapier (Rust → WebAssembly).
// Units: cm, g, s → gravitational acceleration = 981 cm/s².
// Contains no graphics code at all and therefore also runs in Node (tests, server).
import RAPIER from '@dimforge/rapier3d-compat';

let ready = null;
export function initPhysics() {
  if (!ready) ready = RAPIER.init();
  return ready;
}

/** Material values. Resin on felt or wood, based on values reported in the literature. */
export const MATERIALS = {
  die: { density: 1.2, friction: 0.42, restitution: 0.45 }, // resin ≈ 1.2 g/cm³
  floor: { friction: 0.7, restitution: 0.22 },               // felt absorbs energy
  wall: { friction: 0.35, restitution: 0.55 },               // wooden tray wall
};

export class PhysicsWorld {
  /**
   * @param {object} [opts]
   * @param {number} [opts.gravity=981] cm/s²
   * @param {number} [opts.dt=1/960] fixed time step in s
   *
   * Why 960 Hz? At 240 Hz a thrown die travels up to 30 % of its own size per step and
   * on impact ends up deep inside the floor or a neighbouring die.
   * The engine then pushes it out – creating energy out of nothing, and
   * the die "jumps away". Measured (tests/energy-audit.mjs): at 240 Hz in 34 of 40
   * throws jumps of up to 3.4 cm, at 960 Hz none (max. 0.2 mm). Cost: approx. 20 ms
   * of computing time per simulated second for 6 dice.
   */
  constructor({ gravity = 981, dt = 1 / 960 } = {}) {
    this.world = new RAPIER.World({ x: 0, y: -gravity, z: 0 });
    this.world.timestep = dt;
    this.dt = dt;
    this.events = new RAPIER.EventQueue(true);
    this.dice = new Map();          // id → { body, collider, type }
    this.colliderKind = new Map();  // collider handle → 'die' | 'floor' | 'wall'
    this.colliderDie = new Map();   // collider handle → die id
    this.static = [];
    this.nextId = 1;
    this._pairForce = new Map();
    this.onImpact = null;           // (impact) => void
    this.tray = null;
  }

  /** Creates the dice tray: floor at y = 0, inner walls at ±width/2, ±depth/2. */
  setTray(width, depth) {
    for (const c of this.static) {
      this.colliderKind.delete(c.handle);
      this.world.removeCollider(c, false);
    }
    this.static = [];
    this.tray = { width, depth };
    const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const T = 5;         // wall thickness (physics, invisibly thicker than the visuals)
    const H = 60;        // invisible "glass wall" up to 60 cm high – nothing flies out
    const add = (desc, kind, mat) => {
      desc.setFriction(mat.friction).setRestitution(mat.restitution);
      const c = this.world.createCollider(desc, ground);
      this.colliderKind.set(c.handle, kind);
      this.static.push(c);
    };
    add(RAPIER.ColliderDesc.cuboid(width / 2 + T, T, depth / 2 + T).setTranslation(0, -T, 0), 'floor', MATERIALS.floor);
    add(RAPIER.ColliderDesc.cuboid(width / 2 + T, T, depth / 2 + T).setTranslation(0, H + T, 0), 'wall', MATERIALS.wall);
    add(RAPIER.ColliderDesc.cuboid(T, H, depth / 2 + T).setTranslation(-width / 2 - T, H, 0), 'wall', MATERIALS.wall);
    add(RAPIER.ColliderDesc.cuboid(T, H, depth / 2 + T).setTranslation(width / 2 + T, H, 0), 'wall', MATERIALS.wall);
    add(RAPIER.ColliderDesc.cuboid(width / 2 + T, H, T).setTranslation(0, H, -depth / 2 - T), 'wall', MATERIALS.wall);
    add(RAPIER.ColliderDesc.cuboid(width / 2 + T, H, T).setTranslation(0, H, depth / 2 + T), 'wall', MATERIALS.wall);
  }

  /**
   * Adds a die. The collision shape is the exact Minkowski sum of a shrunken
   * polyhedron and a sphere – i.e. exactly the rounded shape that is rendered.
   */
  /**
   * @param {object} [mods] optional changes for this die:
   *   { densityFactor, friction, restitution } different material,
   *   { load: { normal:[x,y,z], frac } } extra weight (fraction of the die's mass) behind the face
   *   with this outward normal – the opposite face then comes up more often ("loaded die").
   */
  addDie(type, { position, rotation, linvel, angvel } = {}, roundness = type.roundness, mods = null) {
    const id = this.nextId++;
    // No CCD needed: at 960 Hz even a fast die (2 m/s) only moves 2 mm per step –
    // a tenth of its size. CCD would only cost computing time.
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setLinearDamping(0.08)
      .setAngularDamping(0.12);
    if (position) bodyDesc.setTranslation(position.x, position.y, position.z);
    if (rotation) bodyDesc.setRotation(rotation);
    if (linvel) bodyDesc.setLinvel(linvel.x, linvel.y, linvel.z);
    if (angvel) bodyDesc.setAngvel(angvel);
    const body = this.world.createRigidBody(bodyDesc);
    const desc = this._dieCollider(type, roundness);
    if (mods?.densityFactor) desc.setDensity(MATERIALS.die.density * mods.densityFactor);
    if (mods?.friction != null) desc.setFriction(mods.friction);
    if (mods?.restitution != null) desc.setRestitution(mods.restitution);
    const collider = this.world.createCollider(desc, body);
    if (mods?.load?.frac) {
      // point mass at 65 % of the way from the center to the face plane
      const f = mods.load;
      const o = 0.65 * f.dist;
      body.setAdditionalMassProperties(body.mass() * f.frac, { x: f.normal[0] * o, y: f.normal[1] * o, z: f.normal[2] * o },
        { x: 1e-4, y: 1e-4, z: 1e-4 }, { x: 0, y: 0, z: 0, w: 1 }, true);
    }
    this.colliderKind.set(collider.handle, 'die');
    this.colliderDie.set(collider.handle, id);
    this.dice.set(id, { body, collider, type });
    return id;
  }

  /** Collision shape: exact Minkowski sum of a shrunken polyhedron and a sphere. */
  _dieCollider(type, roundness) {
    const r = type.size * roundness;
    // shrink the core so that after rounding the faces are back at inradius·size
    const core = type.size - r / type.inradius;
    const pts = new Float32Array(type.points.length * 3);
    type.points.forEach((p, i) => { pts[i * 3] = p[0] * core; pts[i * 3 + 1] = p[1] * core; pts[i * 3 + 2] = p[2] * core; });
    const m = MATERIALS.die;
    return RAPIER.ColliderDesc.roundConvexHull(pts, r)
      .setDensity(m.density)
      .setFriction(m.friction)
      .setRestitution(m.restitution)
      .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
      .setContactForceEventThreshold(1);
  }

  /**
   * Replaces the collision shape of a die (e.g. a different cut). A die lying on a face
   * stays exactly where it is, because the faces stay in the same place.
   */
  setRoundness(id, roundness) {
    const d = this.dice.get(id);
    this.colliderKind.delete(d.collider.handle);
    this.colliderDie.delete(d.collider.handle);
    this.world.removeCollider(d.collider, false);
    d.collider = this.world.createCollider(this._dieCollider(d.type, roundness), d.body);
    this.colliderKind.set(d.collider.handle, 'die');
    this.colliderDie.set(d.collider.handle, id);
    d.body.wakeUp();
  }

  /**
   * Freezes a die in place (fixed body) or releases it again. Used for dice the player
   * keeps while the others are re-thrown – they must not be knocked over.
   */
  setFrozen(id, frozen) {
    const d = this.dice.get(id);
    if (!d) return;
    d.body.setBodyType(frozen ? RAPIER.RigidBodyType.Fixed : RAPIER.RigidBodyType.Dynamic, true);
    d.frozen = frozen;
  }

  /** Tilts gravity sideways (in cm/s²), e.g. for a slanted table. */
  setTilt(x = 0, z = 0) {
    this.world.gravity = { x, y: -981, z };
  }

  removeDie(id) {
    const d = this.dice.get(id);
    if (!d) return;
    this.colliderKind.delete(d.collider.handle);
    this.colliderDie.delete(d.collider.handle);
    this.world.removeRigidBody(d.body);
    this.dice.delete(id);
  }

  clear() { for (const id of [...this.dice.keys()]) this.removeDie(id); }

  /** Sets position/rotation/velocity of a die (e.g. for a new throw). */
  setState(id, { position, rotation, linvel, angvel }) {
    const { body } = this.dice.get(id);
    if (position) body.setTranslation(position, false);
    if (rotation) body.setRotation(rotation, false);
    body.setLinvel(linvel ?? { x: 0, y: 0, z: 0 }, false);
    body.setAngvel(angvel ?? { x: 0, y: 0, z: 0 }, false);
    body.wakeUp();
  }

  /**
   * Gently taps a "cocked" die (leaning against a wall or another die),
   * like giving the table a light knock: a small push away from the nearest
   * obstacle so it tips onto a face. Slightly stronger on repeated attempts.
   * @param {number} attempt 0, 1, 2 … – how often this die has already been tapped
   */
  nudge(id, rand, attempt = 0) {
    const { body, type } = this.dice.get(id);
    const p = body.translation();
    // direction: away from the nearest obstacle (wall or die)
    let away = { x: -p.x, z: -p.z };
    let nearest = Infinity;
    const { width: W, depth: D } = this.tray;
    for (const [dist, dir] of [
      [W / 2 - p.x, { x: -1, z: 0 }], [W / 2 + p.x, { x: 1, z: 0 }],
      [D / 2 - p.z, { x: 0, z: -1 }], [D / 2 + p.z, { x: 0, z: 1 }],
    ]) if (dist < nearest) { nearest = dist; away = dir; }
    for (const [oid, o] of this.dice) {
      if (oid === id) continue;
      const q = o.body.translation();
      const dist = Math.hypot(p.x - q.x, p.z - q.z) - o.type.size;
      if (dist < nearest) { nearest = dist; const l = Math.hypot(p.x - q.x, p.z - q.z) || 1; away = { x: (p.x - q.x) / l, z: (p.z - q.z) / l }; }
    }
    const k = 1 + attempt * 0.6;
    const push = (12 + rand() * 6) * k;   // cm/s – a light tap
    body.setLinvel({ x: away.x * push, y: (8 + rand() * 6) * k, z: away.z * push }, true);
    // tipping spin around the axis perpendicular to the push
    const spin = (4 + rand() * 3) * k / type.size;
    body.setAngvel({ x: -away.z * spin, y: (rand() - 0.5) * 2, z: away.x * spin }, true);
  }

  getTransform(id) {
    const { body } = this.dice.get(id);
    return { p: body.translation(), q: body.rotation() };
  }

  /** Kinetic criterion for "at rest". */
  isAtRest(id, lin = 0.8, ang = 0.12) {
    const { body } = this.dice.get(id);
    if (body.isSleeping()) return true;
    const v = body.linvel(), w = body.angvel();
    return Math.hypot(v.x, v.y, v.z) < lin && Math.hypot(w.x, w.y, w.z) < ang;
  }

  step() {
    this.world.step(this.events);
    if (!this.onImpact) { this.events.clear?.(); return; }
    // impact detection: contact force rises abruptly → sound
    const seen = new Set();
    this.events.drainContactForceEvents((e) => {
      const h1 = e.collider1(), h2 = e.collider2();
      const key = h1 < h2 ? `${h1}:${h2}` : `${h2}:${h1}`;
      seen.add(key);
      const f = e.totalForceMagnitude();
      const prev = this._pairForce.get(key) ?? 0;
      this._pairForce.set(key, f);
      const dieH = this.colliderDie.has(h1) ? h1 : h2;
      const die = this.dice.get(this.colliderDie.get(dieH));
      if (!die) return;
      // change in velocity caused by the impact (cm/s) – independent of the time step
      const dv = (f * this.dt) / die.body.mass();
      if (dv > 6 && f > prev * 2.2) {
        const other = dieH === h1 ? h2 : h1;
        this.onImpact({ strength: dv, kind: this.colliderKind.get(other) ?? 'wall', id: this.colliderDie.get(dieH) });
      }
    });
    for (const key of this._pairForce.keys()) if (!seen.has(key)) this._pairForce.delete(key);
  }

  dispose() {
    this.events.free();
    this.world.free();
  }
}
