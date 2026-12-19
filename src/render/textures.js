// Procedural textures (no image files needed): felt and walnut wood.
import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function rand(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Felt: fine fibers + slight cloudiness. Returns color and bump map. */
export function feltTextures(color = '#1d4a3a') {
  const S = 512;
  const r = rand(7);
  const [cc, c] = makeCanvas(S, S);
  const [bc, b] = makeCanvas(S, S);
  c.fillStyle = color; c.fillRect(0, 0, S, S);
  b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
  // cloudiness
  for (let i = 0; i < 90; i++) {
    const x = r() * S, y = r() * S, rad = 30 + r() * 90;
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    const a = 0.05 + r() * 0.05;
    g.addColorStop(0, r() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.6})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    for (const [dx, dy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
      c.save(); c.translate(dx, dy); c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2); c.restore();
    }
  }
  // fibers
  for (let i = 0; i < 26000; i++) {
    const x = r() * S, y = r() * S, a = r() * Math.PI * 2, l = 1.5 + r() * 5;
    const light = r() < 0.5;
    c.strokeStyle = light ? `rgba(255,255,255,${0.04 + r() * 0.05})` : `rgba(0,0,0,${0.06 + r() * 0.08})`;
    b.strokeStyle = light ? `rgba(255,255,255,${0.25})` : `rgba(0,0,0,${0.25})`;
    for (const ctx of [c, b]) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
  }
  const map = new THREE.CanvasTexture(cc);
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(bc);
  for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  return { map, bump };
}

/** Walnut grain along the x axis. */
export function woodTexture(base = '#4a2c1a') {
  const W = 1024, H = 256;
  const r = rand(11);
  const [cc, c] = makeCanvas(W, H);
  c.fillStyle = base; c.fillRect(0, 0, W, H);
  const lines = 70;
  for (let i = 0; i < lines; i++) {
    const y0 = r() * H, amp = 2 + r() * 8, freq = 0.002 + r() * 0.006, ph = r() * 10;
    const dark = r() < 0.65;
    c.strokeStyle = dark ? `rgba(20,8,2,${0.15 + r() * 0.25})` : `rgba(255,200,150,${0.05 + r() * 0.08})`;
    c.lineWidth = 0.6 + r() * 2.4;
    c.beginPath();
    for (let x = 0; x <= W; x += 8) {
      const y = y0 + Math.sin(x * freq + ph) * amp + Math.sin(x * freq * 3.1 + ph * 2) * amp * 0.3;
      if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.stroke();
  }
  // pores
  for (let i = 0; i < 4000; i++) {
    c.fillStyle = `rgba(10,4,0,${0.1 + r() * 0.2})`;
    c.fillRect(r() * W, r() * H, 1 + r() * 3, 1);
  }
  const t = new THREE.CanvasTexture(cc);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
