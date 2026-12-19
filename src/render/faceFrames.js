// 2D coordinate systems of the die faces – shared basis for
// UV mapping (geometry) and drawing the numbers (texture atlas).
import { sub, dot, cross, length } from '../core/vec.js';

/**
 * For each face: center, right/up axis and the corners in normalized
 * 2D coordinates (1 = circumradius of the face).
 */
export function faceFrames(type) {
  return type.faces.map((f, i) => {
    const up = type.faceUp[i];
    const right = cross(up, f.normal);
    const Rf = Math.max(...f.verts.map((v) => length(sub(type.points[v], f.center))));
    const verts2d = f.verts.map((v) => {
      const d = sub(type.points[v], f.center);
      return [dot(d, right) / Rf, dot(d, up) / Rf];
    });
    // inradius (smallest distance center → edge), normalized
    let inr = Infinity;
    for (let k = 0; k < verts2d.length; k++) {
      const a = verts2d[k], b = verts2d[(k + 1) % verts2d.length];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const dist = Math.abs(ex * a[1] - ey * a[0]) / Math.hypot(ex, ey);
      inr = Math.min(inr, dist);
    }
    return { right, up, Rf, verts2d, inr };
  });
}
