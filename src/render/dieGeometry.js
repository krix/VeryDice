// Builds the visible die geometry as an exact Minkowski sum
// (shrunken polyhedron ⊕ sphere of radius r): flat faces, cylindrical edges,
// spherical corners. This is the same shape that Rapier simulates as roundConvexHull –
// what you see is exactly what collides.
import * as THREE from 'three';
import { add, sub, scale, dot, cross, normalize, lerp } from '../core/vec.js';
import { atlasLayout } from './faceAtlas.js';

/**
 * @param {object} type die type
 * @param {object} [opts]
 * @param {number} [opts.roundness] roundness (fraction of the circumradius), as in the physics
 * @param {boolean} [opts.faceted] gem cut: roundings made of flat facets
 */
export function buildDieGeometry(type, { roundness = type.roundness, faceted = false } = {}) {
  // Round: 4 subdivisions with smooth normals. Faceted: 2 subdivisions, each
  // facet flat – so each one catches the light individually, like cut glass.
  // The facets lie on the rounding of the collision shape (max. deviation ≈ 8 % of r).
  const SEG = faceted ? 2 : 4;
  const R = type.size;
  const r = R * roundness;
  const core = R - r / type.inradius;
  const P = type.points.map((p) => scale(p, core));
  const L = atlasLayout(type);
  const pos = [], nor = [], uv = [];

  const tri = (a, b, c, na, nb, nc, ua, ub, uc) => {
    const n = add(add(na, nb), nc);
    if (dot(cross(sub(b, a), sub(c, a)), n) < 0) {
      [b, c] = [c, b]; [nb, nc] = [nc, nb]; [ub, uc] = [uc, ub];
    }
    if (faceted) na = nb = nc = normalize(cross(sub(b, a), sub(c, a)));
    pos.push(...a, ...b, ...c);
    nor.push(...na, ...nb, ...nc);
    uv.push(...ua, ...ub, ...uc);
  };
  const B = L.blankUV;

  // 1) flat faces (with labels)
  type.faces.forEach((f, fi) => {
    const n = f.normal;
    const fr = L.frames[fi];
    const c = add(scale(f.center, core), scale(n, r));
    const pts = f.verts.map((v) => add(P[v], scale(n, r)));
    const scaleN = fr.Rf * core;
    const uvs = pts.map((p) => {
      const d = sub(p, c);
      return L.faceUV(fi, dot(d, fr.right) / scaleN, dot(d, fr.up) / scaleN);
    });
    for (let k = 1; k < pts.length - 1; k++) tri(pts[0], pts[k], pts[k + 1], n, n, n, uvs[0], uvs[k], uvs[k + 1]);
  });

  // edges → adjacent faces
  const edgeFaces = new Map();
  type.faces.forEach((f, fi) => {
    f.verts.forEach((a, k) => {
      const b = f.verts[(k + 1) % f.verts.length];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!edgeFaces.has(key)) edgeFaces.set(key, { a, b, faces: [] });
      edgeFaces.get(key).faces.push(fi);
    });
  });

  // 2) cylindrical edges
  for (const { a, b, faces } of edgeFaces.values()) {
    const nA = type.faces[faces[0]].normal, nB = type.faces[faces[1]].normal;
    for (let i = 0; i < SEG; i++) {
      const n0 = normalize(lerp(nA, nB, i / SEG));
      const n1 = normalize(lerp(nA, nB, (i + 1) / SEG));
      const a0 = add(P[a], scale(n0, r)), b0 = add(P[b], scale(n0, r));
      const a1 = add(P[a], scale(n1, r)), b1 = add(P[b], scale(n1, r));
      tri(a0, b0, b1, n0, n0, n1, B, B, B);
      tri(a0, b1, a1, n0, n1, n1, B, B, B);
    }
  }

  // 3) spherical corners
  type.points.forEach((pv, v) => {
    const around = type.faces.map((f, i) => ({ f, i })).filter((e) => e.f.verts.includes(v));
    const m = normalize(around.reduce((acc, e) => add(acc, e.f.normal), [0, 0, 0]));
    // sort cyclically around the corner direction
    const u0 = normalize(sub(around[0].f.normal, scale(m, dot(around[0].f.normal, m))));
    const w0 = cross(m, u0);
    around.sort((p, q) => {
      const ang = (n) => Math.atan2(dot(n, w0), dot(n, u0));
      return ang(p.f.normal) - ang(q.f.normal);
    });
    for (let k = 0; k < around.length; k++) {
      const A = m, Bn = around[k].f.normal, C = around[(k + 1) % around.length].f.normal;
      const dir = (i, j) => normalize(add(add(scale(A, 1 - (i + j) / SEG), scale(Bn, i / SEG)), scale(C, j / SEG)));
      const pt = (d) => add(P[v], scale(d, r));
      for (let i = 0; i < SEG; i++) {
        for (let j = 0; j < SEG - i; j++) {
          const d1 = dir(i, j), d2 = dir(i + 1, j), d3 = dir(i, j + 1);
          tri(pt(d1), pt(d2), pt(d3), d1, d2, d3, B, B, B);
          if (i + j < SEG - 1) {
            const d4 = dir(i + 1, j + 1);
            tri(pt(d2), pt(d4), pt(d3), d2, d4, d3, B, B, B);
          }
        }
      }
    }
  });

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}
