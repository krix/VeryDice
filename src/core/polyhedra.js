// Vertices of the dice bodies (normalized to circumradius 1) and a generic
// face finder for convex polyhedra.
import { sub, cross, dot, normalize, centroid, length, scale } from './vec.js';

const PHI = (1 + Math.sqrt(5)) / 2;

function normalizeSet(points) {
  const r = Math.max(...points.map(length));
  return points.map((p) => scale(p, 1 / r));
}

export const VERTICES = {
  tetrahedron: normalizeSet([
    [1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1],
  ]),
  cube: normalizeSet([
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
  ]),
  octahedron: normalizeSet([
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
  ]),
  dodecahedron: (() => {
    const p = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) p.push([x, y, z]);
    const a = 1 / PHI, b = PHI;
    for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
      p.push([0, s1 * a, s2 * b]);
      p.push([s1 * a, s2 * b, 0]);
      p.push([s1 * b, 0, s2 * a]);
    }
    return normalizeSet(p);
  })(),
  icosahedron: (() => {
    const p = [];
    for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
      p.push([0, s1, s2 * PHI]);
      p.push([s1, s2 * PHI, 0]);
      p.push([s2 * PHI, 0, s1]);
    }
    return normalizeSet(p);
  })(),
  // Pentagonal trapezohedron (D10). Poles on the y axis, zigzag ring in between.
  // For the kites to be exactly planar, H = z·(1+cos36°)/(1−cos36°).
  trapezohedron10: (() => {
    const c = Math.cos(Math.PI / 5);
    const H = 1;
    const z = (H * (1 - c)) / (1 + c);
    const p = [[0, H, 0], [0, -H, 0]];
    for (let k = 0; k < 10; k++) {
      const ang = (k * Math.PI) / 5;
      p.push([Math.cos(ang), k % 2 === 0 ? z : -z, Math.sin(ang)]);
    }
    return normalizeSet(p);
  })(),
};

/**
 * Finds all faces of a convex polyhedron.
 * Returns [{ verts: [indices, counter-clockwise seen from outside], normal, center, d }]
 */
export function findFaces(points, eps = 1e-6) {
  const n = points.length;
  const faces = [];
  const seen = new Set();
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    let nrm = cross(sub(points[j], points[i]), sub(points[k], points[i]));
    if (length(nrm) < 1e-9) continue;
    nrm = normalize(nrm);
    let d = dot(nrm, points[i]);
    let pos = false, neg = false;
    const onPlane = [];
    for (let m = 0; m < n; m++) {
      const s = dot(nrm, points[m]) - d;
      if (Math.abs(s) < eps) onPlane.push(m);
      else if (s > 0) pos = true;
      else neg = true;
    }
    if (pos && neg) continue; // not an outer face
    if (pos) { nrm = scale(nrm, -1); d = -d; }
    const key = onPlane.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    // sort the corners around the center (CCW around the normal)
    const c = centroid(onPlane.map((m) => points[m]));
    const u = normalize(sub(points[onPlane[0]], c));
    const w = cross(nrm, u);
    const sorted = onPlane
      .map((m) => {
        const r = sub(points[m], c);
        return { m, a: Math.atan2(dot(r, w), dot(r, u)) };
      })
      .sort((p, q) => p.a - q.a)
      .map((e) => e.m);
    faces.push({ verts: sorted, normal: nrm, center: c, d });
  }
  return faces;
}

/** Index of the face whose normal points most nearly in the opposite direction. */
export function oppositeFace(faces, f) {
  let best = -1, bestDot = Infinity;
  faces.forEach((g, i) => {
    const dd = dot(faces[f].normal, g.normal);
    if (dd < bestDot) { bestDot = dd; best = i; }
  });
  return best;
}
