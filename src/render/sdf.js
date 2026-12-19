// Converts a black-and-white mask (black = text) into a distance field.
// Each pixel then stores the distance to the nearest glyph edge instead of just "text yes/no".
// From this the shader can compute a razor-sharp edge at any magnification –
// the same technique games use to render text in 3D (Valve, 2007).
//
// Algorithm: exact Euclidean distance transform after Felzenszwalb & Huttenlocher (2012),
// with edge anti-aliasing from pixel coverage as in Mapbox' tiny-sdf.

const INF = 1e20;

/**
 * @param {HTMLCanvasElement} canvas mask (white = body, black = engraving); is overwritten
 * @param {number} spread distance in pixels mapped onto the value range 0…1
 * Result in the red channel: 0.5 = edge, > 0.5 = outside the glyph, < 0.5 = inside.
 */
export function maskToSdf(canvas, spread) {
  const w = canvas.width, h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, w, h);
  const px = img.data;
  const outer = new Float64Array(w * h);
  const inner = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = 1 - px[i * 4] / 255; // coverage by text
    if (a >= 0.999) { outer[i] = 0; inner[i] = INF; }
    else if (a <= 0.001) { outer[i] = INF; inner[i] = 0; }
    else {
      const d = 0.5 - a;
      outer[i] = d > 0 ? d * d : 0;
      inner[i] = d < 0 ? d * d : 0;
    }
  }
  const n = Math.max(w, h);
  const f = new Float64Array(n), z = new Float64Array(n + 1), v = new Uint32Array(n);
  edt(outer, w, h, f, v, z);
  edt(inner, w, h, f, v, z);
  for (let i = 0; i < w * h; i++) {
    const dist = Math.sqrt(outer[i]) - Math.sqrt(inner[i]);
    const val = Math.max(0, Math.min(255, Math.round(255 * (0.5 + dist / (2 * spread)))));
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = val;
    px[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function edt(grid, w, h, f, v, z) {
  for (let x = 0; x < w; x++) edt1d(grid, x, w, h, f, v, z);
  for (let y = 0; y < h; y++) edt1d(grid, y * w, 1, w, f, v, z);
}

// 1D distance transform via the lower envelope of parabolas
function edt1d(grid, offset, stride, length, f, v, z) {
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  f[0] = grid[offset];
  for (let q = 1, k = 0, s = 0; q < length; q++) {
    f[q] = grid[offset + q * stride];
    const q2 = q * q;
    do {
      const r = v[k];
      s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  for (let q = 0, k = 0; q < length; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k], qr = q - r;
    grid[offset + q * stride] = f[r] + qr * qr;
  }
}
