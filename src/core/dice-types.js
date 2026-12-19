// Game dice definitions: geometry, numbering, dimensions and reading the result.
// Units throughout the project: centimeters, grams, seconds.
import { VERTICES, findFaces, oppositeFace } from './polyhedra.js';
import { dot, sub, normalize, rotate, cross, length } from './vec.js';

/**
 * Distributes the numbers so that opposite faces always add up to the same sum
 * (D6: 7, D8: 9, D10: 9, D12: 13, D20: 21) and low numbers are spread evenly over the
 * body – just like real, balanced dice.
 */
function balancedNumbering(faces, values) {
  const n = faces.length;
  const result = new Array(n).fill(null);
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted[0] + sorted[n - 1];
  const lows = sorted.slice(0, n / 2);
  const placed = [];
  for (const v of lows) {
    let best = -1, bestScore = -Infinity;
    for (let f = 0; f < n; f++) {
      if (result[f] !== null) continue;
      // as far away as possible from low numbers already placed
      const score = placed.length
        ? Math.min(...placed.map((p) => -dot(faces[p].normal, faces[f].normal)))
        : -f; // first number: face 0
      if (score > bestScore + 1e-9) { bestScore = score; best = f; }
    }
    result[best] = v;
    result[oppositeFace(faces, best)] = sum - v;
    placed.push(best);
  }
  return result;
}

function inradius(faces) {
  return Math.min(...faces.map((f) => f.d));
}

function makeType(spec) {
  const points = VERTICES[spec.shape];
  const faces = findFaces(points);
  const t = {
    ...spec,
    points,
    faces,
    inradius: inradius(faces),
    /** Orientation of the label on each face (unit vector in the face plane) */
    faceUp: faces.map((f) => {
      const raw = spec.textUp ? spec.textUp(f, points) : sub(points[f.verts[0]], f.center);
      // project into the plane
      const n = f.normal;
      const p = sub(raw, n.map((c) => c * dot(raw, n)));
      return normalize(p);
    }),
  };
  if (spec.readBy === 'vertex') {
    t.vertexValue = spec.vertexValues;
  } else {
    t.faceValue = spec.numbering ? spec.numbering(faces) : balancedNumbering(faces, spec.values);
  }
  if (t.faces.length !== spec.faceCount) {
    throw new Error(`${spec.id}: found ${t.faces.length} faces, expected ${spec.faceCount}`);
  }
  return t;
}

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// D10/D%: even numbers around the upper pole, odd ones opposite (sum 9) – as on commercial dice.
function d10Numbering(faces) {
  const upper = faces
    .map((f, i) => ({ i, f }))
    .filter((e) => e.f.normal[1] > 0)
    .sort((a, b) => Math.atan2(a.f.normal[2], a.f.normal[0]) - Math.atan2(b.f.normal[2], b.f.normal[0]));
  const res = new Array(10).fill(null);
  [0, 6, 2, 8, 4].forEach((v, k) => {
    res[upper[k].i] = v;
    res[oppositeFace(faces, upper[k].i)] = 9 - v;
  });
  return res;
}

// On the D10, the label points towards the tip (pole) of the kite face
function towardsPole(face, points) {
  let pole = face.verts[0];
  for (const v of face.verts) if (Math.abs(points[v][1]) > Math.abs(points[pole][1])) pole = v;
  return sub(points[pole], face.center);
}
// On the D6, "up" points to the middle of an edge
function towardsEdge(face, points) {
  const a = points[face.verts[0]], b = points[face.verts[1]];
  return sub([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], face.center);
}

export const DIE_TYPES = {
  d4: makeType({
    id: 'd4', label: 'D4', sides: 4, shape: 'tetrahedron', faceCount: 4,
    readBy: 'vertex', vertexValues: [1, 2, 3, 4],
    size: 1.35, roundness: 0.05,
  }),
  d6: makeType({
    id: 'd6', label: 'D6', sides: 6, shape: 'cube', faceCount: 6,
    values: range(1, 6), textUp: towardsEdge, pips: true,
    size: 1.386, roundness: 0.09,
  }),
  d8: makeType({
    id: 'd8', label: 'D8', sides: 8, shape: 'octahedron', faceCount: 8,
    values: range(1, 8), size: 1.05, roundness: 0.06,
  }),
  d10: makeType({
    id: 'd10', label: 'D10', sides: 10, shape: 'trapezohedron10', faceCount: 10,
    values: range(0, 9), numbering: d10Numbering, textUp: towardsPole,
    size: 1.08, roundness: 0.05,
  }),
  d100: makeType({
    id: 'd100', label: 'D%', sides: 10, shape: 'trapezohedron10', faceCount: 10,
    values: range(0, 9), numbering: d10Numbering, textUp: towardsPole, tens: true,
    size: 1.08, roundness: 0.05,
  }),
  d12: makeType({
    id: 'd12', label: 'D12', sides: 12, shape: 'dodecahedron', faceCount: 12,
    values: range(1, 12), size: 1.13, roundness: 0.06,
  }),
  d20: makeType({
    id: 'd20', label: 'D20', sides: 20, shape: 'icosahedron', faceCount: 20,
    values: range(1, 20), size: 1.22, roundness: 0.05,
  }),
};

export const DIE_ORDER = ['d4', 'd6', 'd8', 'd10', 'd100', 'd12', 'd20'];

/**
 * Cuts. The roundness (fraction of the circumradius) determines both looks AND physics:
 * 'round' – regular resin dice with slightly rounded edges
 * 'gem'   – gem cut: heavily ground edges and corners made of flat facets.
 *           Rounder shape, therefore rolls a little longer.
 */
export const CUTS = {
  round: { faceted: false },
  gem: { faceted: true, roundness: { d4: 0.15, d6: 0.2, d8: 0.18, d10: 0.15, d100: 0.15, d12: 0.17, d20: 0.17 } },
};

/** Roundness of a die type for a given cut. */
export function roundnessFor(type, cut = 'round') {
  return CUTS[cut]?.roundness?.[type.id] ?? type.roundness;
}

/** Text printed on a face for a raw value. */
export function labelFor(type, raw) {
  if (type.id === 'd100') return raw === 0 ? '00' : `${raw}0`;
  return String(raw);
}

/** Numeric value used for sums: D10 "0" counts as 10, D% "00" as 0 (or 100 when paired with a D10). */
export function numericValue(type, raw) {
  if (type.id === 'd10') return raw === 0 ? 10 : raw;
  if (type.id === 'd100') return raw * 10;
  return raw;
}

/**
 * Reads the face of a die that points up.
 * @param type die type
 * @param q rotation as quaternion {x,y,z,w}
 * @returns {{index:number, raw:number, label:string, value:number, flatness:number}}
 *   flatness = 1 means: lies perfectly flat. Values below ~0.97 indicate a
 *   "cocked" die (e.g. leaning against the tray wall).
 */
export function readTop(type, q) {
  let best = -1, bestY = -Infinity;
  if (type.readBy === 'vertex') {
    type.points.forEach((p, i) => {
      const y = rotate(normalize(p), q)[1];
      if (y > bestY) { bestY = y; best = i; }
    });
    const raw = type.vertexValue[best];
    return { index: best, raw, label: String(raw), value: raw, flatness: bestY };
  }
  type.faces.forEach((f, i) => {
    const y = rotate(f.normal, q)[1];
    if (y > bestY) { bestY = y; best = i; }
  });
  const raw = type.faceValue[best];
  return { index: best, raw, label: labelFor(type, raw), value: numericValue(type, raw), flatness: bestY };
}

/** Threshold above which a die counts as lying "flat". */
export const FLAT_THRESHOLD = 0.97;

// small self-check on load (fails immediately if the geometry is broken)
for (const t of Object.values(DIE_TYPES)) {
  for (const f of t.faces) {
    const e = cross(sub(t.points[f.verts[1]], t.points[f.verts[0]]), sub(t.points[f.verts[2]], t.points[f.verts[0]]));
    if (dot(e, f.normal) <= 0 || length(e) === 0) throw new Error(`${t.id}: wrong face orientation`);
  }
}
