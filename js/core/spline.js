// Spline Catmull-Rom centripète : lisse le tracé d'un trou passant par des points de contrôle.

function cr(p0, p1, p2, p3, t) {
  const d = (a, b) => Math.max(1e-4, Math.sqrt(Math.hypot(b.x - a.x, b.z - a.z)));
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const u = t1 + (t2 - t1) * t;
  const L = (a, b, ta, tb) => ({ x: ((tb - u) / (tb - ta)) * a.x + ((u - ta) / (tb - ta)) * b.x, z: ((tb - u) / (tb - ta)) * a.z + ((u - ta) / (tb - ta)) * b.z });
  const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
  const B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3);
  return L(B1, B2, t1, t2);
}

/** Échantillonne finement la courbe passant par `pts` ([{x,z}]). Retourne {pts, cum, len}. */
export function splineDense(pts, step = 2) {
  const P = pts.map((p) => (Array.isArray(p) ? { x: p[0], z: p[1] } : { x: p.x, z: p.z }));
  const n = P.length;
  if (n < 2) return { pts: P, cum: [0], len: 0 };
  const out = [];
  for (let i = 0; i < n - 1; i++) {
    const p1 = P[i], p2 = P[i + 1];
    const p0 = i > 0 ? P[i - 1] : { x: 2 * p1.x - p2.x, z: 2 * p1.z - p2.z };
    const p3 = i + 2 < n ? P[i + 2] : { x: 2 * p2.x - p1.x, z: 2 * p2.z - p1.z };
    const seg = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    const k = Math.max(6, Math.ceil(seg / step));
    for (let j = 0; j < k; j++) out.push(cr(p0, p1, p2, p3, j / k));
  }
  out.push(P[n - 1]);
  const cum = [0];
  for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z));
  return { pts: out, cum, len: cum[cum.length - 1] };
}

/** Point à l'abscisse curviligne s sur une courbe dense. */
export function denseAt(d, s) {
  const { pts, cum } = d;
  if (s <= 0) return { ...pts[0] };
  if (s >= d.len) return { ...pts[pts.length - 1] };
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cum[m] <= s) lo = m; else hi = m;
  }
  const t = (s - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
  return { x: pts[lo].x + (pts[hi].x - pts[lo].x) * t, z: pts[lo].z + (pts[hi].z - pts[lo].z) * t };
}

export function pathLength(pts) {
  return splineDense(pts).len;
}
