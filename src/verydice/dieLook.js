// Übersetzt einen Würfel aus dem Beutel (mit Mods) in Aussehen und Physik für die Engine:
// Material-Theme, Zinken als Zusatzgewicht und Aufkleber als Decals auf den Seiten.
import * as THREE from 'three';
import { DIE_TYPES } from '../core/dice-types.js';
import { faceFrames } from '../render/faceFrames.js';
import { MATERIAL_THEMES, MATERIAL_PHYSICS, LOAD_MASS, STICKER_STYLE } from './content.js';

const texCache = new Map();
const framesCache = new Map();

/** Eintrag für DiceRoller.throwList() */
export function spawnItem(die) {
  const type = DIE_TYPES[die.type];
  const item = { type: die.type };
  if (die.material) {
    item.theme = MATERIAL_THEMES[die.material];
    item.physics = { ...MATERIAL_PHYSICS[die.material] };
  }
  if (die.load) {
    // Gewicht hinter der GEGENÜBERLIEGENDEN Seite → die gewählte Seite kommt öfter oben
    const f = type.faces[die.load.face];
    item.physics = { ...item.physics, load: { normal: f.normal.map((c) => -c), dist: f.d * type.size, frac: LOAD_MASS[die.load.level] } };
  }
  const stickers = Object.entries(die.stickers);
  if (stickers.length || die.engraved) {
    item.decorate = (mesh) => {
      for (const [face, kind] of stickers) mesh.add(stickerMesh(type, Number(face), kind, die.faces[face]));
    };
  }
  return item;
}

function stickerMesh(type, faceIndex, kind, value) {
  if (!framesCache.has(type.id)) framesCache.set(type.id, faceFrames(type));
  const fr = framesCache.get(type.id)[faceIndex];
  const f = type.faces[faceIndex];
  const s = fr.Rf * fr.inr * type.size * 1.25; // Kantenlänge des Aufklebers
  const geo = new THREE.PlaneGeometry(s, s);
  const mat = new THREE.MeshStandardMaterial({ map: stickerTexture(kind, value), transparent: true, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
  const m = new THREE.Mesh(geo, mat);
  const n = new THREE.Vector3(...f.normal);
  const up = new THREE.Vector3(...fr.up);
  const right = new THREE.Vector3(...fr.right);
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, n));
  m.position.copy(new THREE.Vector3(...f.center).multiplyScalar(type.size)).addScaledVector(n, 0.012);
  m.castShadow = false;
  return m;
}

function stickerTexture(kind, value) {
  const key = `${kind}|${value}`;
  if (texCache.has(key)) return texCache.get(key);
  const st = STICKER_STYLE[kind];
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = st.bg;
  g.beginPath();
  g.roundRect(S * 0.06, S * 0.06, S * 0.88, S * 0.88, S * 0.16);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,.18)';
  g.lineWidth = S * 0.025;
  g.stroke();
  g.fillStyle = st.fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const label = kind === 'number' ? String(value) : st.label;
  g.font = `700 ${S * (label.length > 1 ? 0.46 : 0.58)}px system-ui, sans-serif`;
  g.fillText(label, S / 2, S * 0.53);
  if (kind !== 'number') {
    // die eigentliche Zahl klein in der Ecke
    g.font = `700 ${S * 0.2}px system-ui, sans-serif`;
    g.fillText(String(value), S * 0.8, S * 0.22);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

/** Kurzbeschreibung eines Würfels für Listen, z. B. „D6 · Blei · 6⚖2 · ★“ */
export function dieSummary(die, label) {
  const parts = [label];
  if (die.material) parts.push(MATERIAL_THEMES[die.material].name);
  if (die.load) parts.push(`${die.faces[die.load.face]} gezinkt${die.load.level > 1 ? ' ×' + die.load.level : ''}`);
  for (const [face, kind] of Object.entries(die.stickers)) {
    parts.push(kind === 'number' ? `${die.faces[face]}er-Aufkleber` : `${STICKER_STYLE[kind].label} auf ${die.faces[face]}`);
  }
  if (die.engraved) parts.push('graviert');
  return parts.join(' · ');
}
