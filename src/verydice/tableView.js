// 3D-Zusätze auf dem Filz: Felder (Zonen) und goldene Ringe unter behaltenen Würfeln.
import * as THREE from 'three';
import { ZONES, ZONE_SLOTS, ZONE_RADIUS } from './content.js';

export class TableView {
  constructor(stage) {
    this.stage = stage;
    this.zoneGroup = new THREE.Group();
    this.ringGroup = new THREE.Group();
    stage.scene.add(this.zoneGroup, this.ringGroup);
    this.rings = new Map(); // die → mesh
    this.textures = new Map();
    this.ringMat = new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.95, depthWrite: false });
  }

  /** Mittelpunkt und Radius eines Feldplatzes in Tischkoordinaten (cm). */
  slotGeometry(slot, tray) {
    const s = ZONE_SLOTS[slot];
    return { x: s.u * tray.width, z: s.v * tray.depth, r: ZONE_RADIUS * Math.min(tray.width, tray.depth) };
  }

  /** Index des Feldplatzes, auf dem ein Punkt liegt (oder null). */
  zoneAt(x, z, zones, tray) {
    for (let i = 0; i < zones.length; i++) {
      if (!zones[i]) continue;
      const g = this.slotGeometry(i, tray);
      if (Math.hypot(x - g.x, z - g.z) <= g.r) return i;
    }
    return null;
  }

  /** Zeichnet die Felder neu (nach Kauf oder geänderter Tischgröße). */
  setZones(zones, tray, { dimmed = false } = {}) {
    for (const c of [...this.zoneGroup.children]) { c.geometry.dispose(); this.zoneGroup.remove(c); }
    zones.forEach((id, slot) => {
      if (!id) return;
      const g = this.slotGeometry(slot, tray);
      const mesh = new THREE.Mesh(
        new THREE.CircleGeometry(g.r, 64),
        new THREE.MeshBasicMaterial({ map: this._texture(id), transparent: true, opacity: dimmed ? 0.25 : 1, depthWrite: false }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(g.x, 0.03, g.z);
      mesh.renderOrder = 1;
      this.zoneGroup.add(mesh);
    });
  }

  _texture(id) {
    if (this.textures.has(id)) return this.textures.get(id);
    const z = ZONES[id];
    const S = 512;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(S / 2, S / 2, S * 0.1, S / 2, S / 2, S / 2);
    grad.addColorStop(0, hexA(z.color, 0.32));
    grad.addColorStop(0.82, hexA(z.color, 0.22));
    grad.addColorStop(0.97, hexA(z.color, 0.75));
    grad.addColorStop(1, hexA(z.color, 0));
    g.fillStyle = grad;
    g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.fill();
    g.setLineDash([18, 14]);
    g.lineWidth = 6;
    g.strokeStyle = hexA(z.color, 0.6);
    g.beginPath(); g.arc(S / 2, S / 2, S * 0.43, 0, Math.PI * 2); g.stroke();
    g.fillStyle = hexA('#ffffff', 0.55);
    g.font = `600 ${S * 0.09}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.fillText(z.name.toUpperCase(), S / 2, S * 0.84);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.textures.set(id, tex);
    return tex;
  }

  /** Goldene Ringe unter den behaltenen Würfeln. */
  setHeld(dice) {
    const want = new Set(dice);
    for (const [die, mesh] of this.rings) {
      if (!want.has(die)) { this.ringGroup.remove(mesh); mesh.geometry.dispose(); this.rings.delete(die); }
    }
    for (const die of dice) {
      if (this.rings.has(die)) continue;
      const r = die.type.size;
      const mesh = new THREE.Mesh(new THREE.RingGeometry(r * 1.05, r * 1.3, 48), this.ringMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 2;
      this.ringGroup.add(mesh);
      this.rings.set(die, mesh);
    }
    this.update();
  }

  update() {
    for (const [die, mesh] of this.rings) mesh.position.set(die.mesh.position.x, 0.06, die.mesh.position.z);
  }
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
