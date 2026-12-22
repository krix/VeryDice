// Übersetzt einen Würfel aus dem Beutel (mit Mods) in Aussehen und Physik für die Engine:
// Material-Theme, Zinken als Zusatzgewicht und Aufkleber als Decals auf den Seiten.
import * as THREE from 'three';
import { DIE_TYPES } from '../core/dice-types.js';
import { faceFrames } from '../render/faceFrames.js';
import { CLOVER_LEAF, CLOVER_VEIN, CLOVER_STEM, CLOVER_ANGLES, CLOVER_COLORS } from './clover.js';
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
  item.decorate = (mesh) => decorateDie(mesh, die);
  return item;
}

/** Hängt die Aufkleber eines Würfels an ein Mesh (Tisch und Vorschau). */
export function decorateDie(mesh, die) {
  const type = DIE_TYPES[die.type];
  for (const [face, kind] of Object.entries(die.stickers)) mesh.add(stickerMesh(type, Number(face), kind, die.faces[face], die.uid));
  if (die.engraved) type.faces.forEach((_, i) => mesh.add(engravingMesh(type, i)));
}

// Gravur: eingelegte Goldornamente am Rand jeder Seite, damit man sie von allen Seiten sieht.
let engraveMat = null;
function engravingMesh(type, faceIndex) {
  if (!framesCache.has(type.id)) framesCache.set(type.id, faceFrames(type));
  const fr = framesCache.get(type.id)[faceIndex];
  const f = type.faces[faceIndex];
  const s = fr.Rf * fr.inr * type.size * 1.72;
  engraveMat ??= new THREE.MeshPhysicalMaterial({
    map: engravingTexture(), transparent: true, alphaTest: 0.05, metalness: 0.9, roughness: 0.28,
    clearcoat: 0.6, polygonOffset: true, polygonOffsetFactor: -2,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(s, s), engraveMat);
  plane.position.z = 0.008;
  const holder = new THREE.Group();
  const n = new THREE.Vector3(...f.normal);
  holder.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...fr.right), new THREE.Vector3(...fr.up), n));
  holder.position.copy(new THREE.Vector3(...f.center).multiplyScalar(type.size));
  holder.add(plane);
  return holder;
}

function engravingTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const gold = g.createLinearGradient(0, 0, S, S);
  gold.addColorStop(0, '#fff1b8'); gold.addColorStop(0.45, '#e2b347'); gold.addColorStop(1, '#a8741c');
  g.strokeStyle = gold; g.fillStyle = gold; g.lineCap = 'round';
  // doppelter Rahmen
  g.lineWidth = S * 0.022;
  g.beginPath(); g.roundRect(S * 0.05, S * 0.05, S * 0.9, S * 0.9, S * 0.1); g.stroke();
  g.lineWidth = S * 0.01;
  g.beginPath(); g.roundRect(S * 0.095, S * 0.095, S * 0.81, S * 0.81, S * 0.07); g.stroke();
  // Runen-Raute in der Mitte jeder Kante
  const rune = (x, y, r) => {
    g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fill();
  };
  for (const [x, y] of [[0.5, 0.072], [0.5, 0.928], [0.072, 0.5], [0.928, 0.5]]) rune(S * x, S * y, S * 0.038);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Kantenlänge im Verhältnis zum halben Seitenmaß (2 = ganze Seite). Mehr geht nicht, ohne dass
// der Aufkleber über die runden Kanten hinaussteht.
const STICKER_SIZE = 1.62;

function stickerMesh(type, faceIndex, kind, value, seed) {
  if (!framesCache.has(type.id)) framesCache.set(type.id, faceFrames(type));
  const fr = framesCache.get(type.id)[faceIndex];
  const f = type.faces[faceIndex];
  const s = fr.Rf * fr.inr * type.size * STICKER_SIZE; // Kantenlänge des Aufklebers
  const group = new THREE.Group();

  // weicher Schatten unter dem Aufkleber – er liegt sichtbar AUF der Oberfläche
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(s * 1.12, s * 1.12), shadowMaterial());
  shadow.position.set(s * 0.025, -s * 0.03, 0.004);
  group.add(shadow);

  const sticker = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshPhysicalMaterial({
    map: stickerTexture(kind, value), transparent: true, alphaTest: 0.02,
    roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.12, sheen: 0.3,
    polygonOffset: true, polygonOffsetFactor: -3,
  }));
  sticker.position.z = 0.016;
  group.add(sticker);

  // leicht schief aufgeklebt, wie von Hand – je Würfel und Seite immer gleich
  const rnd = mulberry(seed * 31 + faceIndex * 7 + 3);
  group.rotation.z = (rnd() - 0.5) * 0.22;
  group.position.x = (rnd() - 0.5) * s * 0.06;
  group.position.y = (rnd() - 0.5) * s * 0.06;

  const holder = new THREE.Group();
  const n = new THREE.Vector3(...f.normal);
  holder.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...fr.right), new THREE.Vector3(...fr.up), n));
  holder.position.copy(new THREE.Vector3(...f.center).multiplyScalar(type.size));
  holder.add(group);
  return holder;
}

let shadowMat = null;
function shadowMaterial() {
  if (shadowMat) return shadowMat;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  // weicher Rand über shadowBlur (ctx.filter fehlt in älteren Safari-Versionen):
  // die Form liegt außerhalb der Leinwand, nur ihr Schatten fällt hinein
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = 10;
  g.shadowOffsetX = S;
  g.fillStyle = '#000';
  g.beginPath(); g.roundRect(S * 0.12 - S, S * 0.12, S * 0.76, S * 0.76, S * 0.14); g.fill();
  const t = new THREE.CanvasTexture(c);
  shadowMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  return shadowMat;
}

function stickerTexture(kind, value) {
  const key = `${kind}|${value}`;
  if (texCache.has(key)) return texCache.get(key);
  const st = STICKER_STYLE[kind];
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  if (kind === 'clover') {
    drawClover(g, S, String(value));
    return cacheTexture(key, c);
  }
  // weißer Stanzrand wie bei einem Vinyl-Aufkleber
  g.fillStyle = '#fbfaf6';
  g.beginPath(); g.roundRect(S * 0.03, S * 0.03, S * 0.94, S * 0.94, S * 0.2); g.fill();
  g.fillStyle = st.bg;
  g.beginPath(); g.roundRect(S * 0.1, S * 0.1, S * 0.8, S * 0.8, S * 0.15); g.fill();
  // Glanzkante oben links
  const sheen = g.createLinearGradient(0, 0, S, S);
  sheen.addColorStop(0, 'rgba(255,255,255,.45)');
  sheen.addColorStop(0.35, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,.12)');
  g.fillStyle = sheen;
  g.beginPath(); g.roundRect(S * 0.1, S * 0.1, S * 0.8, S * 0.8, S * 0.15); g.fill();
  g.fillStyle = st.fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // Die Zahl, mit der die Seite zählt, steht immer groß in der Mitte (außer beim Joker-Stern);
  // die Farbe und das kleine Zeichen in der Ecke verraten den Effekt.
  const big = kind === 'star' ? st.label : String(value);
  if (kind === 'gold') {
    // Münzrand um die Zahl
    g.strokeStyle = 'rgba(90,60,5,.55)'; g.lineWidth = S * 0.03;
    g.beginPath(); g.arc(S / 2, S * 0.52, S * 0.27, 0, Math.PI * 2); g.stroke();
  }
  g.fillStyle = st.fg;
  g.font = `800 ${S * 0.46}px system-ui, sans-serif`;
  g.fillText(big, S / 2, S * 0.54);
  if (big === '6' || big === '9') g.fillRect(S * 0.41, S * 0.73, S * 0.18, S * 0.035); // Strich: 6 ≠ 9
  if (kind !== 'number' && kind !== 'star' && kind !== 'gold') {
    g.font = `800 ${S * (st.label.length > 2 ? 0.12 : 0.15)}px system-ui, sans-serif`;
    g.fillText(st.label, S * 0.77, S * 0.22);
  }
  return cacheTexture(key, c);
}

function cacheTexture(key, canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

/** Großes Kleeblatt auf hellem Vinyl (das die Augen darunter verdeckt), der Zahlenwert steht in der Mitte. */
function drawClover(g, S, value) {
  const leaf = new Path2D(CLOVER_LEAF), stem = new Path2D(CLOVER_STEM), vein = new Path2D(CLOVER_VEIN);
  const leaves = (fn) => { for (const a of CLOVER_ANGLES) { g.save(); g.rotate((a * Math.PI) / 180); fn(); g.restore(); } };
  g.fillStyle = '#fbfaf6';
  g.beginPath(); g.roundRect(S * 0.03, S * 0.03, S * 0.94, S * 0.94, S * 0.2); g.fill();
  g.save();
  g.translate(S / 2, S / 2);
  g.scale(S / 70, S / 70);
  g.lineJoin = g.lineCap = 'round';
  // Stiel und Blätter, dunkler als im Laden, weil das Tischlicht stark aufhellt
  g.strokeStyle = CLOVER_COLORS.dark;
  g.lineWidth = 4; g.stroke(stem);
  const green = g.createLinearGradient(0, -30, 0, 0);
  green.addColorStop(0, '#1f9a3f'); green.addColorStop(1, '#0f6f2a');
  g.fillStyle = green;
  g.lineWidth = 1.4;
  leaves(() => { g.fill(leaf); g.stroke(leaf); });
  g.strokeStyle = '#5fc476'; g.lineWidth = 1.8;
  leaves(() => g.stroke(vein));
  g.restore();
  // Zahl
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `800 ${S * 0.46}px system-ui, sans-serif`;
  g.lineJoin = 'round';
  g.lineWidth = S * 0.07;
  g.strokeStyle = '#06300f';
  g.fillStyle = '#fffdf2';
  const line = () => g.roundRect(S * 0.42, S * 0.71, S * 0.16, S * 0.035, S * 0.01); // Strich: 6 ≠ 9
  if (value === '6' || value === '9') { g.beginPath(); line(); g.stroke(); }
  g.strokeText(value, S / 2, S * 0.52);
  g.fillText(value, S / 2, S * 0.52);
  if (value === '6' || value === '9') { g.beginPath(); line(); g.fill(); }
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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
