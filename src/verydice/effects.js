// Effekte auf dem Filz: aufleuchtende, hüpfende Würfel, Funken und ein kurzer Lichtblitz.
import * as THREE from 'three';

const MAX_SPARKS = 320;
const GRAVITY = 90; // cm/s², absichtlich sanfter als die echte: Funken sollen schweben

export class Effects {
  constructor(stage, { calm = false } = {}) {
    this.stage = stage;
    this.calm = calm; // „Bewegung reduzieren“: nur Leuchten, keine Funken
    this.group = new THREE.Group();
    stage.scene.add(this.group);
    this.pulses = [];
    this.sparks = [];

    const tex = glowTexture();
    this.glowMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.glowGeo = new THREE.PlaneGeometry(1, 1);

    this.pos = new Float32Array(MAX_SPARKS * 3);
    this.col = new Float32Array(MAX_SPARKS * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setDrawRange(0, 0);
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.75, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    this.group.add(this.points);

    // Das Licht ist immer da (Stärke 0), sonst müssten beim ersten Blitz alle Shader neu gebaut werden.
    this.light = new THREE.PointLight('#ffd27a', 0, 60, 1.4);
    this.light.position.set(0, 9, 0);
    this.group.add(this.light);
    this.lightT = 1;
    this.lightPower = 0;
  }

  get active() { return this.pulses.length > 0 || this.sparks.length > 0 || this.lightT < 1; }

  /** Würfel hüpft kurz und leuchtet in einer Farbe. */
  pulse(die, color, { power = 1, duration = 0.42 } = {}) {
    this._drop(this.pulses.find((p) => p.die === die));
    const glow = new THREE.Mesh(this.glowGeo, this.glowMat.clone());
    glow.material.color.set(color);
    glow.rotation.x = -Math.PI / 2;
    glow.renderOrder = 3;
    this.group.add(glow);
    this.pulses.push({ die, glow, power, duration, t: 0 });
  }

  /** Funken aus einem Punkt. */
  burst(at, color, count = 24, speed = 26) {
    if (this.calm) return;
    const c = new THREE.Color(color);
    for (let i = 0; i < count && this.sparks.length < MAX_SPARKS; i++) {
      const a = Math.random() * Math.PI * 2, up = 0.5 + Math.random() * 0.9, v = speed * (0.35 + Math.random() * 0.65);
      this.sparks.push({
        x: at.x, y: at.y + 0.5, z: at.z, vx: Math.cos(a) * v * 0.7, vy: up * v * 1.3, vz: Math.sin(a) * v * 0.7,
        c: c.clone().lerp(new THREE.Color('#ffffff'), Math.random() * 0.5), life: 0, max: 0.6 + Math.random() * 0.7,
      });
    }
  }

  flash(color, power = 1) {
    this.light.color.set(color);
    this.lightPower = 95 * power;
    this.lightT = 0;
  }

  _drop(p) {
    if (!p) return;
    p.die.mesh.scale.setScalar(1);
    this.group.remove(p.glow);
    p.glow.material.dispose();
    this.pulses.splice(this.pulses.indexOf(p), 1);
  }

  clear() {
    for (const p of [...this.pulses]) this._drop(p);
    this.sparks = [];
    this.lightT = 1;
    this._write();
  }

  /** Nach DiceRoller.update() aufrufen, denn das setzt die Würfel jedes Bild auf ihre Physik-Position. */
  update(dt) {
    if (!this.active) return;
    for (const p of [...this.pulses]) {
      p.t += dt / p.duration;
      if (p.t >= 1) { this._drop(p); continue; }
      const k = Math.sin(Math.PI * Math.min(1, p.t * 1.25)), m = p.die.mesh;
      if (!this.calm) {
        m.position.y += Math.max(0, k) * 0.9 * p.power;
        m.scale.setScalar(1 + Math.max(0, k) * 0.13 * p.power);
      }
      p.glow.position.set(m.position.x, 0.08, m.position.z);
      p.glow.scale.setScalar(p.die.type.size * (5 + 1.5 * p.power));
      p.glow.material.opacity = (1 - p.t) * 0.5;
    }
    for (const s of this.sparks) {
      s.life += dt;
      s.vy -= GRAVITY * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (s.y < 0.15) { s.y = 0.15; s.vy *= -0.4; s.vx *= 0.7; s.vz *= 0.7; }
    }
    this.sparks = this.sparks.filter((s) => s.life < s.max);
    this.lightT = Math.min(1, this.lightT + dt / 0.6);
    this._write();
  }

  _write() {
    this.light.intensity = this.lightPower * (1 - this.lightT) ** 2;
    this.sparks.forEach((s, i) => {
      const f = 1 - s.life / s.max; // additiv gemischt: dunkler = durchsichtiger
      this.pos.set([s.x, s.y, s.z], i * 3);
      this.col.set([s.c.r * f, s.c.g * f, s.c.b * f], i * 3);
    });
    const g = this.points.geometry;
    g.setDrawRange(0, this.sparks.length);
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
  }
}

function glowTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}
