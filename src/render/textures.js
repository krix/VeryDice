// Prozedurale Texturen (ohne Bilddateien): Filz und Nussbaumholz.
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

/** Kachelbares Value-Noise (Perioden px × py in Gitterzellen). */
function tileNoise(seed, px, py) {
  const r = rand(seed);
  const g = Float32Array.from({ length: px * py }, () => r());
  const at = (i, j) => g[((j % py + py) % py) * px + ((i % px + px) % px)];
  const fade = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), fx = fade(x - i), fy = fade(y - j);
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** Filz: dichte, feine Fasern, nur ganz leichte Farbschwankung. Liefert Farb- und Bump-Map. */
export function feltTextures(color = '#1d4a3a') {
  const S = 1024;
  const [cc, c] = makeCanvas(S, S);
  const [bc, b] = makeCanvas(S, S);
  const base = hex(color);
  const n1 = tileNoise(3, 8, 8), n2 = tileNoise(5, 64, 64), n3 = tileNoise(9, 256, 256);
  const img = c.createImageData(S, S), bimg = b.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const low = n1(u * 8, v * 8) - 0.5;          // sehr weiche Wolken
      const mid = n2(u * 64, v * 64) - 0.5;        // Flor
      const fine = n3(u * 256, v * 256) - 0.5;     // Körnung
      const k = 1 + low * 0.08 + mid * 0.1 + fine * 0.14;
      const i = (y * S + x) * 4;
      img.data[i] = Math.min(255, base[0] * k); img.data[i + 1] = Math.min(255, base[1] * k); img.data[i + 2] = Math.min(255, base[2] * k); img.data[i + 3] = 255;
      const h = 128 + mid * 60 + fine * 110;
      bimg.data[i] = bimg.data[i + 1] = bimg.data[i + 2] = h; bimg.data[i + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0); b.putImageData(bimg, 0, 0);
  // einzelne Fasern obendrauf (kachelbar)
  const r = rand(7);
  for (let i = 0; i < 60000; i++) {
    const x = r() * S, y = r() * S, a = r() * Math.PI * 2, l = 1 + r() * 4;
    const light = r() < 0.45;
    c.strokeStyle = light ? `rgba(255,255,255,${0.025 + r() * 0.04})` : `rgba(0,0,0,${0.04 + r() * 0.06})`;
    b.strokeStyle = light ? 'rgba(255,255,255,.18)' : 'rgba(0,0,0,.18)';
    for (const ctx of [c, b]) for (const [dx, dy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
      ctx.beginPath(); ctx.moveTo(x + dx, y + dy); ctx.lineTo(x + dx + Math.cos(a) * l, y + dy + Math.sin(a) * l); ctx.stroke();
    }
  }
  const map = new THREE.CanvasTexture(cc);
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(bc);
  for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  return { map, bump };
}

/** Färbt eine fertige Filz-Textur um (Muster und Fasern bleiben), viel schneller als neu zu erzeugen. */
export function recolorFelt(map, from, to) {
  const src = map.image, S = src.width;
  const [cc, c] = makeCanvas(S, S);
  c.drawImage(src, 0, 0);
  const img = c.getImageData(0, 0, S, S), d = img.data;
  const a = hex(from), b = hex(to);
  const sum = a[0] + a[1] + a[2];
  for (let i = 0; i < d.length; i += 4) {
    const k = (d[i] + d[i + 1] + d[i + 2]) / sum; // Helligkeit im Verhältnis zur Grundfarbe
    d[i] = Math.min(255, b[0] * k); d[i + 1] = Math.min(255, b[1] * k); d[i + 2] = Math.min(255, b[2] * k);
  }
  c.putImageData(img, 0, 0);
  const out = new THREE.CanvasTexture(cc);
  out.colorSpace = map.colorSpace;
  out.wrapS = out.wrapT = THREE.RepeatWrapping;
  out.anisotropy = map.anisotropy;
  out.repeat.copy(map.repeat);
  return out;
}

/**
 * Nussbaum mit Maserung entlang x: verzogene Jahresringe, Farbstreifen, feine Poren.
 * Liefert Farb-, Rauheits- und Bump-Map.
 */
export function woodTextures(base = '#4a2c1a', seed = 11) {
  const W = 2048, H = 512;
  const [cc, c] = makeCanvas(W, H);
  const [rc, rctx] = makeCanvas(W, H);
  const [bc, bctx] = makeCanvas(W, H);
  const col = hex(base);
  const warp = tileNoise(seed, 6, 12), warp2 = tileNoise(seed + 1, 24, 24), streak = tileNoise(seed + 2, 3, 40), pores = tileNoise(seed + 3, 1024, 256);
  const img = c.createImageData(W, H), rimg = rctx.createImageData(W, H), bimg = bctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H;
      // verzogene Ringe: Abstand zur Mittellinie plus großräumige Verwerfung
      const d = v * 7 + warp(u * 6, v * 12) * 2.2 + warp2(u * 24, v * 24) * 0.35;
      const ring = Math.pow(0.5 + 0.5 * Math.sin(d * Math.PI * 2), 3);    // dunkle Spätholzlinien
      const fine = 0.5 + 0.5 * Math.sin(d * Math.PI * 22);                // feine Linien dazwischen
      const st = streak(u * 3, v * 40) - 0.5;                              // helle/dunkle Längsstreifen
      const pore = pores(u * 1024, v * 256);
      let k = 1.05 - ring * 0.24 - fine * 0.07 + st * 0.3;
      if (pore > 0.84) k -= (pore - 0.84) * 1.2;                          // Poren
      const i = (y * W + x) * 4;
      img.data[i] = Math.max(0, Math.min(255, col[0] * k * 1.04));
      img.data[i + 1] = Math.max(0, Math.min(255, col[1] * k));
      img.data[i + 2] = Math.max(0, Math.min(255, col[2] * k * 0.94));
      img.data[i + 3] = 255;
      const rough = 150 + ring * 50 + (pore > 0.82 ? 50 : 0);              // Ringe/Poren etwas matter
      rimg.data[i] = rimg.data[i + 1] = rimg.data[i + 2] = rough; rimg.data[i + 3] = 255;
      const h = 140 - ring * 50 - (pore > 0.82 ? 60 : 0);
      bimg.data[i] = bimg.data[i + 1] = bimg.data[i + 2] = h; bimg.data[i + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0); rctx.putImageData(rimg, 0, 0); bctx.putImageData(bimg, 0, 0);
  const map = new THREE.CanvasTexture(cc);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.CanvasTexture(rc);
  const bumpMap = new THREE.CanvasTexture(bc);
  for (const t of [map, roughnessMap, bumpMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  return { map, roughnessMap, bumpMap };
}

/** Kompatibilität: nur die Farbtextur. */
export function woodTexture(base = '#4a2c1a') {
  return woodTextures(base).map;
}
