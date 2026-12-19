// Draws the labels of all faces of a die into a texture atlas.
// One cell per face, plus an empty cell for edges and corners.
import { labelFor } from '../core/dice-types.js';
import { faceFrames } from './faceFrames.js';

const CELL = 256;
const FILL = 0.98; // fraction of the half cell taken up by the face's circumcircle
export const FONTS = {
  sans: { family: "'Avenir Next Condensed','Bahnschrift','Roboto Condensed','sans-serif-condensed','Arial Narrow',system-ui,sans-serif", weight: 700, scale: 1 },
  // EB Garamond is embedded in the project (src/render/fonts.js), the rest is only a fallback
  serif: { family: "'DW Serif','EB Garamond',Garamond,'Times New Roman',serif", weight: 600, scale: 1.04 },
};

export function atlasLayout(type) {
  const n = type.faces.length + 1;
  const grid = Math.ceil(Math.sqrt(n));
  const size = grid * CELL;
  const cellCenter = (i) => [(i % grid) * CELL + CELL / 2, Math.floor(i / grid) * CELL + CELL / 2];
  const h = (CELL / 2) * FILL;
  const blank = cellCenter(type.faces.length);
  return {
    size,
    frames: faceFrames(type),
    cellCenter,
    h,
    /** normalized face coordinate → UV */
    faceUV(fi, U, V) {
      const [cx, cy] = cellCenter(fi);
      return [(cx + U * h) / size, 1 - (cy - V * h) / size];
    },
    blankUV: [blank[0] / size, 1 - blank[1] / size],
  };
}

// pip positions (normalized) for the D6
const P = 0.42;
const PIPS = {
  1: [[0, 0]],
  2: [[-P, P], [P, -P]],
  3: [[-P, P], [0, 0], [P, -P]],
  4: [[-P, P], [P, P], [-P, -P], [P, -P]],
  5: [[-P, P], [P, P], [0, 0], [-P, -P], [P, -P]],
  6: [[-P, P], [P, P], [-P, 0], [P, 0], [-P, -P], [P, -P]],
};

/**
 * @param {object} type die type
 * @param {string} bg background color
 * @param {string} ink ink color
 * @param {'sans'|'serif'} [fontKey] font
 * @returns {HTMLCanvasElement}
 */
export function drawAtlas(type, bg, ink, fontKey = 'sans') {
  const font = FONTS[fontKey] ?? FONTS.sans;
  const L = atlasLayout(type);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = L.size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, L.size, L.size);
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  const text = (str, x, y, px, rot = 0, underline = false) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.font = `${font.weight} ${px * font.scale}px ${font.family}`;
    const m = ctx.measureText(str);
    const asc = m.actualBoundingBoxAscent ?? px * 0.72;
    const desc = m.actualBoundingBoxDescent ?? 0;
    const off = (asc - desc) / 2;
    ctx.fillText(str, 0, off);
    if (underline) {
      const w = m.width * 0.8;
      ctx.fillRect(-w / 2, off + px * 0.1, w, px * 0.09);
    }
    ctx.restore();
  };

  type.faces.forEach((f, fi) => {
    const fr = L.frames[fi];
    const [cx, cy] = L.cellCenter(fi);
    const X = (U) => cx + U * L.h;
    const Y = (V) => cy - V * L.h;

    if (type.readBy === 'vertex') {
      // D4: at each corner the number of that corner, top of the text points to the corner
      f.verts.forEach((v, k) => {
        const [u, w] = fr.verts2d[k];
        const val = type.vertexValue[v];
        const rot = Math.atan2(u, w);
        text(String(val), X(u * 0.56), Y(w * 0.56), L.h * 0.36, rot);
      });
      return;
    }

    const raw = type.faceValue[fi];
    if (type.pips) {
      const r = 0.125 * L.h;
      for (const [u, w] of PIPS[raw]) {
        ctx.beginPath();
        ctx.arc(X(u), Y(w), r, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    const label = labelFor(type, raw);
    const amb = type.sides >= 10 && !type.tens && (label === '6' || label === '9');
    let size = fr.inr * L.h * (label.length > 1 ? 1.15 : 1.35);
    let cyOff = 0;
    if (type.shape === 'trapezohedron10') {
      // kite: number in the wide part, shifted slightly towards the tip
      size = L.h * (label.length > 1 ? 0.5 : 0.62);
      cyOff = 0.02;
    }
    if (type.shape === 'octahedron') size *= 1.1;
    text(label, X(0), Y(cyOff), size, 0, amb);
  });
  return canvas;
}
