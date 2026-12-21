// Générateur procédural déterministe d'un trou de golf.
// Produit des grilles (1 m) : hauteur, distances signées (fairway, green, bunker, eau, chemin)
// utilisées à la fois par la physique et par le rendu (texture de tracé).
import { RNG, clamp, lerp, smoothstep } from '../core/rng.js';
import { Simplex2 } from '../core/noise.js';
import { S, makeSurfaceTable } from './surfaces.js';
import { splineDense, denseAt } from '../core/spline.js';

export const FRINGE_W = 1.1;
const ALIGN = 16;
const BIG = 999;

function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

// Forme organique : ellipse perturbée par des harmoniques (distance signée approchée)
function blobSDF(b, x, z) {
  const dx = x - b.x, dz = z - b.z;
  const sr = Math.sin(b.rot), cr = Math.cos(b.rot);
  const u = dx * sr + dz * cr; // le long de l'axe principal
  const v = dx * cr - dz * sr; // en travers
  const qa = u / b.a, qb = v / b.b;
  const k = Math.sqrt(qa * qa + qb * qb);
  const phi = Math.atan2(qb, qa);
  let per = 1;
  for (let i = 0; i < b.h.length; i++) per += b.h[i][1] * Math.sin(b.h[i][0] * phi + b.h[i][2]);
  if (k < 1e-6) return -Math.min(b.a, b.b) * per;
  const gx = u / (b.a * b.a), gy = v / (b.b * b.b);
  const grad = Math.sqrt(gx * gx + gy * gy) / k;
  return (k - per) / grad;
}

function harmonics(rng, n, amp) {
  const h = [];
  for (let i = 0; i < n; i++) h.push([i + 2, rng.float(0, amp / (i + 1)), rng.float(0, Math.PI * 2)]);
  return h;
}

export class Hole {
  constructor(course, index, opts = {}) {
    this.course = course;
    this.index = index;
    this.t = course.t;
    const spec = (this.spec = course.holes[index]);
    // trou dessiné dans l'éditeur (sinon : trou officiel généré)
    this.cust = spec.custom || null;
    this.opts = opts;
    this.envId = course.env || course.id;
    this.par = spec.par;
    this.len = spec.len;
    const rng = (this.rng = new RNG(course.seed * 131 + index * 7919 + 17));
    this.noise = new Simplex2(this.cust ? (this.cust.seed || 1) * 7 + 1 : course.seed + index * 101);
    this.ampMul = this.cust ? clamp(this.cust.hills ?? 1, 0, 2.5) : 1;
    this.noiseC = new Simplex2(course.seed * 7 + 3); // décor du parcours
    this.surf = makeSurfaceTable({ greenSpeed: this.t.greenSpeed, firmness: this.t.firmness });
    this.rho = this.t.rho;
    this.waters = [];
    this.bunkers = [];
    this.trees = [];
    this.rocks = [];

    this.buildPath();
    this.buildFairway();
    this.buildGreen();
    this.buildTee();
    this.buildElevation();
    this.buildCoast();
    this.buildBounds();
    this.buildBunkers();
    this.buildWater();
    this.rasterFields();
    this.computeWaterLevels();
    this.computeHeights();
    this.choosePin();
    this.placeTrees();
    this.buildStakes();
    this.wind = opts.wind || null;
  }

  // ---------- Tracé du trou ----------
  buildPath() {
    if (this.cust) return this.buildPathCustom();
    const { rng, par, len: L } = this;
    const spec = this.spec;
    let dog = spec.dog;
    if (!dog) {
      if (par === 3) dog = 'none';
      else if (rng.chance(par === 4 ? 0.6 : 0.65)) dog = par === 5 && rng.chance(0.4) ? 'S' : rng.pick(['L', 'R']);
      else dog = 'none';
    }
    const ang = ((spec.ang ?? rng.float(14, 28)) * Math.PI) / 180;
    const turns = [];
    if (dog === 'L' || dog === 'R') {
      const s1 = par === 4 ? clamp(L * 0.6, 185, 255) : clamp(L * 0.5, 225, 280);
      turns.push({ s: s1, a: dog === 'L' ? ang : -ang });
      this.corner = { s: s1, side: dog === 'L' ? 1 : -1 };
    } else if (dog === 'S') {
      const s1 = clamp(L * 0.42, 200, 240), s2 = clamp(L * 0.74, 340, 410);
      const sg = rng.sign();
      turns.push({ s: s1, a: sg * ang }, { s: s2, a: -sg * ang * 0.95 });
      this.corner = { s: s1, side: sg };
    }
    this.dog = dog;
    this.turns = turns;
    const ph = rng.float(0, 6.28);
    const meander = par === 3 ? 0.015 : 0.035;
    const heading = (s) => {
      let h = meander * Math.sin(s / 70 + ph);
      for (const t of turns) h += t.a * smoothstep(t.s - 35, t.s + 35, s);
      return h;
    };
    this.SB = 70;
    this.SE = 90;
    const n = Math.ceil(L + this.SB + this.SE) + 1;
    const px = new Float32Array(n), pz = new Float32Array(n), phd = new Float32Array(n);
    const i0 = this.SB;
    px[i0] = 0; pz[i0] = 0; phd[i0] = heading(0);
    for (let i = i0 + 1; i < n; i++) {
      const s = i - this.SB - 0.5;
      const h = heading(s);
      px[i] = px[i - 1] + Math.sin(h);
      pz[i] = pz[i - 1] + Math.cos(h);
      phd[i] = heading(i - this.SB);
    }
    for (let i = i0 - 1; i >= 0; i--) {
      const s = i - this.SB + 0.5;
      const h = heading(s);
      px[i] = px[i + 1] - Math.sin(h);
      pz[i] = pz[i + 1] - Math.cos(h);
      phd[i] = heading(i - this.SB);
    }
    this.px = px; this.pz = pz; this.ph = phd;
  }

  // tracé libre : spline lissée passant par les points de l'éditeur (départ ramené en 0,0)
  buildPathCustom() {
    const c = this.cust;
    const o = c.pts[0];
    this.origin = { x: o[0], z: o[1] };
    const dense = splineDense(c.pts.map(([x, z]) => [x - o[0], z - o[1]]), 1.5);
    const L = Math.max(40, dense.len);
    this.len = Math.round(L);
    this.SB = 70;
    this.SE = 90;
    const n = Math.ceil(this.len + this.SB + this.SE) + 1;
    const px = new Float32Array(n), pz = new Float32Array(n), phd = new Float32Array(n);
    const a0 = denseAt(dense, 0), a1 = denseAt(dense, Math.min(4, L));
    const b0 = denseAt(dense, L), b1 = denseAt(dense, Math.max(0, L - 4));
    let d0x = a1.x - a0.x, d0z = a1.z - a0.z; const l0 = Math.hypot(d0x, d0z) || 1; d0x /= l0; d0z /= l0;
    let d1x = b0.x - b1.x, d1z = b0.z - b1.z; const l1 = Math.hypot(d1x, d1z) || 1; d1x /= l1; d1z /= l1;
    for (let i = 0; i < n; i++) {
      const s = i - this.SB;
      let p;
      if (s < 0) p = { x: a0.x + d0x * s, z: a0.z + d0z * s };
      else if (s > dense.len) p = { x: b0.x + d1x * (s - dense.len), z: b0.z + d1z * (s - dense.len) };
      else p = denseAt(dense, s);
      px[i] = p.x; pz[i] = p.z;
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2);
      phd[i] = Math.atan2(px[b] - px[a], pz[b] - pz[a]);
    }
    // continuité de l'angle (pas de saut de 2π)
    for (let i = 1; i < n; i++) {
      while (phd[i] - phd[i - 1] > Math.PI) phd[i] -= Math.PI * 2;
      while (phd[i] - phd[i - 1] < -Math.PI) phd[i] += Math.PI * 2;
    }
    this.px = px; this.pz = pz; this.ph = phd;
    this.dog = 'custom';
    this.turns = [];
    this.corner = null;
  }

  pathAt(s) {
    const f = clamp(s + this.SB, 0, this.px.length - 1.001);
    const i = Math.floor(f), t = f - i;
    return {
      x: lerp(this.px[i], this.px[i + 1], t),
      z: lerp(this.pz[i], this.pz[i + 1], t),
      h: lerp(this.ph[i], this.ph[i + 1], t),
    };
  }

  buildFairway() {
    if (this.cust) {
      const c = this.cust, L = this.len;
      const rng = new RNG((c.seed || 1) + 22);
      const fw = (this.fairway = { segs: [], start: 0, end: 0, width: clamp(c.fw || 0, 0, 60) });
      const p1 = rng.float(0, 6.28), p2 = rng.float(0, 6.28);
      this.fwOffset = () => 0;
      this.fwHalf = (s) => {
        let w = (fw.width / 2) * (1 + 0.12 * Math.sin(s / 53 + p1) + 0.06 * Math.sin(s / 21 + p2));
        w *= lerp(1, 0.8, smoothstep(L - 110, L - 30, s));
        return w;
      };
      if (fw.width >= 8) {
        fw.start = clamp(c.fwStart ?? 120, 0, Math.max(0, L - 40));
        fw.end = L - 6;
      }
      return;
    }
    const { rng, par, len: L, t } = this;
    const fw = (this.fairway = { segs: [], start: 0, end: 0, width: rng.float(t.fairway[0], t.fairway[1]) });
    const p1 = rng.float(0, 6.28), p2 = rng.float(0, 6.28), p3 = rng.float(0, 6.28);
    this.fwOffset = (s) => 3.5 * Math.sin(s / 85 + p3);
    this.fwHalf = (s) => {
      let w = (fw.width / 2) * (1 + 0.15 * Math.sin(s / 53 + p1) + 0.08 * Math.sin(s / 21 + p2));
      w *= lerp(1, 0.78, smoothstep(L - 110, L - 30, s));
      return w;
    };
    if (par >= 4) {
      fw.start = t.terrain.ridged ? rng.float(85, 115) : rng.float(110, 150);
      fw.end = L - 6;
    } else if (rng.chance(0.55)) {
      fw.start = L - 42;
      fw.end = L - 6;
      fw.apron = true;
    } else {
      fw.start = fw.end = 0;
    }
  }

  buildGreen() {
    if (this.cust) {
      const c = this.cust.green || {};
      const rng = new RNG((this.cust.seed || 1) + 11);
      const p = this.pathAt(this.len);
      const a = clamp(c.r || 14, 8, 22);
      const und = clamp(c.und ?? 1, 0, 2);
      this.green = {
        x: p.x, z: p.z, a, b: a * (1 - 0.32 * clamp(c.ov ?? 0.3, 0, 1)),
        rot: p.h + (c.rot || 0), h: harmonics(rng, 3, 0.09), approach: p.h,
        elev: clamp(c.elev ?? 0.6, 0, 2),
        tilt: rng.float(0.008, 0.016) * und,
        tiltSide: rng.float(-0.006, 0.006) * und,
        undAmp: rng.float(0.05, 0.12) * und,
        tier: und > 1.3 && rng.chance(0.7) ? rng.float(0.18, 0.26) * rng.sign() : 0,
        tierAng: p.h + rng.float(-0.6, 0.6),
        tierOff: rng.float(-3, 3),
      };
      return this.greenFns(this.green);
    }
    const { rng, len: L, t } = this;
    const p = this.pathAt(L);
    const a = rng.float(t.green[0], t.green[1]);
    const g = (this.green = {
      x: p.x + rng.float(-2, 2),
      z: p.z,
      a,
      b: a * rng.float(0.72, 0.92),
      rot: p.h + rng.float(-0.35, 0.35),
      h: harmonics(rng, 3, 0.09),
      approach: p.h,
      elev: rng.float(0.35, 1.1),
      tilt: rng.float(0.008, 0.019),
      tiltSide: rng.float(-0.007, 0.007),
      undAmp: rng.float(0.05, 0.14),
      tier: rng.chance(0.2) ? rng.float(0.18, 0.28) * rng.sign() : 0,
      tierAng: p.h + rng.float(-0.6, 0.6),
      tierOff: rng.float(-3, 3),
    });
    this.greenFns(g);
  }

  greenFns(g) {
    g.sdf = (x, z) => blobSDF(g, x, z);
    // rayon du bord dans une direction (angle monde)
    g.edge = (ang) => {
      let lo = 0, hi = 40;
      const dx = Math.sin(ang), dz = Math.cos(ang);
      for (let i = 0; i < 24; i++) {
        const m = (lo + hi) / 2;
        if (g.sdf(g.x + dx * m, g.z + dz * m) < 0) lo = m; else hi = m;
      }
      return (lo + hi) / 2;
    };
  }

  buildTee() {
    const p = this.pathAt(-2);
    this.tee = { x: p.x, z: p.z, h: this.pathAt(0).h, hw: 4.5, hl: 7 };
    this.ballStart = { x: 0, z: 0 };
  }

  teeSDF(x, z) {
    const T = this.tee;
    const dx = x - T.x, dz = z - T.z;
    const sr = Math.sin(T.h), cr = Math.cos(T.h);
    const u = Math.abs(dx * sr + dz * cr) - T.hl;
    const v = Math.abs(dx * cr - dz * sr) - T.hw;
    const ox = Math.max(u, 0), oz = Math.max(v, 0);
    return Math.sqrt(ox * ox + oz * oz) + Math.min(Math.max(u, v), 0) - 0.5;
  }

  buildElevation() {
    const { rng, spec, t } = this;
    if (this.cust) {
      this.elevTee = clamp(this.cust.elevTee || 0, -15, 35);
      this.elevGreen = clamp(this.cust.elevGreen || 0, -15, 25);
      this.waterCarry = false;
    } else {
      const ev = t.terrain.elevVar;
      this.elevTee = spec.elevTee ?? rng.float(-0.25, 1) * ev * 0.5;
      this.elevGreen = spec.elevGreen ?? rng.float(-0.5, 0.5) * ev;
      // par 3 au-dessus de l'eau : départ surélevé pour bien voir l'obstacle
      this.waterCarry = this.par === 3 && (spec.water || []).some((k) => k === 'cove' || k === 'island' || k === 'pond');
      if (this.waterCarry) this.elevTee = Math.max(this.elevTee, 5);
    }
    let gx = this.green.x, gz = this.green.z;
    let d = Math.hypot(gx, gz);
    if (d < 30) {
      // green très proche du départ (tracé en boucle) : axe selon la direction de départ
      const h0 = this.pathAt(0).h;
      gx = Math.sin(h0) * 30; gz = Math.cos(h0) * 30; d = 30;
    }
    this.axis = { x: gx / d, z: gz / d, len: d };
    this.axisR = { x: -this.axis.z, z: this.axis.x }; // droite de l'axe
    this.center = { x: gx / 2, z: gz / 2 };
  }

  ramp(x, z) {
    const A = this.axis;
    const tt = clamp((x * A.x + z * A.z) / A.len, -0.5, 1.5);
    return this.elevTee * (1 - smoothstep(0.03, 0.32, tt)) + this.elevGreen * smoothstep(0.6, 0.96, tt);
  }

  // ---------- Côte (mer) ----------
  buildCoast() {
    const c = this.t.coast;
    this.coast = null;
    if (!c) return;
    const rng = this.cust ? new RNG((this.cust.seed || 1) + 44) : this.rng;
    const sgn = c.side === 'R' ? 1 : -1;
    const dist = rng.float(c.dist[0], c.dist[1]);
    const A = this.axis, R = this.axisR;
    const T0 = -900, T1 = this.axis.len + 900, step = 4;
    const nb = Math.ceil((T1 - T0) / step) + 1;
    const um = new Float32Array(nb).fill(-BIG);
    for (let i = 0; i < this.px.length; i++) {
      const x = this.px[i], z = this.pz[i];
      const tt = x * A.x + z * A.z;
      const u = (x * R.x + z * R.z) * sgn;
      const b = Math.round((tt - T0) / step);
      if (b >= 0 && b < nb && u > um[b]) um[b] = u;
    }
    // remplit les extrémités puis dilate ±60 m
    let first = um.findIndex((v) => v > -BIG), last = nb - 1;
    while (last > 0 && um[last] <= -BIG) last--;
    for (let i = 0; i < first; i++) um[i] = um[first];
    for (let i = last + 1; i < nb; i++) um[i] = um[last];
    for (let i = first; i <= last; i++) if (um[i] <= -BIG) um[i] = um[i - 1];
    const dil = new Float32Array(nb);
    const r = Math.round(60 / step);
    for (let i = 0; i < nb; i++) {
      let m = -BIG;
      for (let k = Math.max(0, i - r); k <= Math.min(nb - 1, i + r); k++) m = Math.max(m, um[k]);
      dil[i] = m + dist + 10 * this.noise.noise(i * step / 110, 7.3);
    }
    const slope = { links: 0.1, lagon: 0.05, fjord: 0.22, volcan: 0.45 }[this.envId] || 0.12;
    this.coast = { sgn, table: dil, T0, step, slope, dist };
  }

  coastSigned(x, z) {
    const C = this.coast;
    const A = this.axis, R = this.axisR;
    const tt = x * A.x + z * A.z;
    const u = (x * R.x + z * R.z) * C.sgn;
    const f = clamp((tt - C.T0) / C.step, 0, C.table.length - 1.001);
    const i = Math.floor(f);
    const uc = lerp(C.table[i], C.table[i + 1], f - i);
    return uc - u; // > 0 à terre
  }

  // ---------- Relief de base (partagé avec le décor lointain) ----------
  noiseParts(x, z) {
    const T = this.t.terrain;
    const sx = x / T.scale, sz = z / T.scale;
    const N = this.noise;
    const o0 = N.noise(sx, sz), o1 = N.noise(sx * 2.03, sz * 2.03);
    let hi = 0, amp = 0.25, f = 4.1;
    for (let o = 2; o < T.oct; o++) { hi += amp * N.noise(sx * f, sz * f); amp *= 0.5; f *= 2.02; }
    const norm = 1 + 0.5 + 0.25 * (1 - Math.pow(0.5, T.oct - 2)) * 2;
    return [(o0 + 0.5 * o1) / norm, hi / norm];
  }

  backdrop(x, z) {
    const kind = this.t.backdrop;
    const C = this.center;
    const d = Math.hypot(x - C.x, z - C.z);
    const R0 = this.radius || 400;
    const f = smoothstep(R0, R0 + 700, d);
    if (f <= 0) return 0;
    const N = this.noiseC;
    switch (kind) {
      case 'hills': return f * (35 + 55 * N.fbm(x / 520, z / 520, 3));
      case 'forest': return f * (12 + 18 * N.fbm(x / 400, z / 400, 3));
      case 'mesas': {
        const r = N.fbm(x / 650, z / 650, 3);
        return f * (smoothstep(0.02, 0.09, r) * 110 + smoothstep(0.28, 0.33, r) * 70 + 15 * N.fbm(x / 120, z / 120, 2));
      }
      case 'alps': return smoothstep(R0 + 150, R0 + 1200, d) * (120 + 1000 * Math.pow(N.ridged(x / 1100 + 3.3, z / 1100, 5), 1.6));
      case 'tropic': return f * (20 + 420 * Math.pow(Math.max(0, N.ridged(x / 700, z / 700, 4) - 0.25), 1.5));
      case 'fjord': return f * (120 + 700 * Math.pow(N.ridged(x / 800, z / 800, 5), 1.4));
      case 'volcano': {
        const vx = C.x - (this.coast ? this.axisR.x * this.coast.sgn : 0) * 2200;
        const vz = C.z - (this.coast ? this.axisR.z * this.coast.sgn : 0) * 2200;
        const dv = Math.hypot(x - vx, z - vz);
        const cone = 900 * smoothstep(1900, 250, dv) - 160 * smoothstep(240, 120, dv);
        return f * (25 + 30 * N.fbm(x / 300, z / 300, 2)) + cone;
      }
      case 'sea':
      default: return f * (8 + 14 * N.fbm(x / 300, z / 300, 2));
    }
  }

  baseHeight(x, z, fairW = 0) {
    const T = this.t.terrain;
    const [lo, hi] = this.noiseParts(x, z);
    const am = this.ampMul;
    let h = T.amp * am * (lo + hi * (1 - 0.8 * fairW)) + T.base + this.ramp(x, z);
    if (T.ridged) h += T.ridged * am * (1 - 0.85 * fairW) * (this.noise.ridged(x / 85 + 13.1, z / 85 - 7.7, 2) - 0.42) * 3.2;
    if (this.coast) {
      const dc = this.coastSigned(x, z);
      const land = smoothstep(-60, 40, dc);
      h = h * land + this.backdrop(x, z) * land;
      h = smin(h, 0.9 + dc * this.coast.slope, 2.0);
      if (h < -18) h = -18;
      if (this.t.backdrop === 'fjord' || this.t.backdrop === 'tropic') {
        // montagnes de l'autre côté de l'eau
        const far = smoothstep(-450, -800, dc);
        if (far > 0) h = lerp(h, this.backdrop(x, z) * 0.9 - 30, far);
      }
    } else {
      h += this.backdrop(x, z);
    }
    return h;
  }

  // ---------- Emprise et grilles ----------
  buildBounds() {
    const ob = this.t.ob;
    let x0 = BIG, x1 = -BIG, z0 = BIG, z1 = -BIG;
    const sMin = -25, sMax = this.len + 35;
    for (let s = sMin; s <= sMax; s += 2) {
      const p = this.pathAt(s);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
    }
    const m = ob + 28;
    x0 = Math.floor((x0 - m) / ALIGN) * ALIGN;
    z0 = Math.floor((z0 - m) / ALIGN) * ALIGN;
    x1 = Math.ceil((x1 + m) / ALIGN) * ALIGN;
    z1 = Math.ceil((z1 + m) / ALIGN) * ALIGN;
    let cell = 1;
    const area = (x1 - x0) * (z1 - z0);
    if (this.opts.cell) cell = this.opts.cell;
    else if (this.cust) cell = clamp(Math.sqrt(area / 170000), 1, 2);
    else if (area > 190000) cell = 1.25;
    this.cell = cell;
    this.x0 = x0; this.z0 = z0; this.x1 = x1; this.z1 = z1;
    this.nx = Math.round((x1 - x0) / cell) + 1;
    this.nz = Math.round((z1 - z0) / cell) + 1;
    this.radius = Math.hypot(x1 - x0, z1 - z0) / 2 + 80;
    this.center = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    const N = this.nx * this.nz;
    this.H = new Float32Array(N);
    this.dFair = new Float32Array(N).fill(BIG);
    this.dGreen = new Float32Array(N).fill(BIG);
    this.dSand = new Float32Array(N).fill(BIG);
    this.sandDep = new Float32Array(N);
    this.sandRim = new Float32Array(N);
    this.dWater = new Float32Array(N).fill(BIG);
    this.wLevel = new Float32Array(N).fill(NaN);
    this.dPath = new Float32Array(N).fill(BIG);
    this.dRough = new Float32Array(N).fill(BIG);
  }

  // ---------- Bunkers ----------
  buildBunkers() {
    if (this.cust) {
      const g = this.green, o = this.origin;
      this.bunkers = (this.cust.bunkers || []).map((b, i) => {
        const rng = new RNG((this.cust.seed || 1) + 100 + i * 13);
        const x = b.x - o.x, z = b.z - o.z;
        const a = clamp(b.a || 6, 1.5, 30), bb = clamp(b.b || 4, 1.5, 20);
        const near = Math.hypot(x - g.x, z - g.z) < Math.max(g.a, g.b) + 16;
        return {
          x, z, a, b: bb, rot: b.rot || 0, h: harmonics(rng, 3, Math.max(a, bb) < 3.6 ? 0.05 : 0.13),
          depth: clamp(b.depth ?? 0.8, 0.2, 1.6), kind: near ? 'green' : 'fair', face: near ? { x: g.x, z: g.z } : undefined,
        };
      }).filter((b) => g.sdf(b.x, b.z) > Math.min(b.a, b.b) * 0.4 && this.teeSDF(b.x, b.z) > 1);
      return;
    }
    const { rng, t, par, len: L, green: g } = this;
    const style = t.sand.style;
    const spec = this.spec;
    const depth = t.sand.depth;
    const gsN = spec.gs ?? rng.int(t.sand.gs[0], t.sand.gs[1]);
    const back = g.approach + Math.PI; // direction vers le départ
    const cands = [0, 0.75, -0.75, 1.65, -1.65, Math.PI];
    const weights = [0.35, 1, 1, 0.8, 0.8, 0.45];
    const used = [];
    for (let k = 0; k < gsN && k < 6; k++) {
      let ang;
      for (let tries = 0; tries < 10; tries++) {
        const c = rng.weighted(cands, weights);
        if (!used.includes(c)) { ang = c; used.push(c); break; }
      }
      if (ang === undefined) break;
      const wa = back + ang + rng.float(-0.18, 0.18);
      const pot = style === 'pot';
      const ra = pot ? rng.float(2.2, 3.2) : rng.float(4, 7.5);
      const rb = pot ? ra * rng.float(0.8, 1) : rng.float(2.5, 3.8);
      const r = g.edge(wa) + rb + rng.float(1.6, 3.2);
      this.bunkers.push({
        x: g.x + Math.sin(wa) * r, z: g.z + Math.cos(wa) * r,
        a: ra, b: rb, rot: wa + Math.PI / 2, h: harmonics(rng, 3, pot ? 0.05 : 0.14),
        depth: pot ? 1.45 : depth * rng.float(0.9, 1.25), kind: 'green', face: { x: g.x, z: g.z },
      });
    }
    if (par >= 4) {
      const fbN = spec.fb ?? rng.int(t.sand.fb[0], t.sand.fb[1]);
      for (let k = 0; k < fbN; k++) {
        let s, side, lat, ra, rb, dep, kind = 'fair';
        if (style === 'pot') {
          s = rng.float(170, L - 70);
          side = rng.sign();
          lat = rng.float(-0.9, 1.15) * this.fwHalf(s) * side;
          ra = rng.float(2, 3); rb = ra * rng.float(0.8, 1); dep = 1.35;
        } else if (style === 'waste' && k === 0) {
          s = rng.float(150, Math.min(L - 90, 300));
          side = rng.sign();
          ra = rng.float(26, 42); rb = rng.float(6, 9);
          lat = side * (this.fwHalf(s) + rb - 2);
          dep = 0.3; kind = 'waste';
        } else {
          s = k === 0 || par === 4 ? rng.float(205, 250) : clamp(L - rng.float(95, 130), 260, L - 70);
          side = rng.sign();
          ra = rng.float(7, 12); rb = rng.float(3.5, 5.5);
          lat = side * (this.fwHalf(s) + rb * 0.55 - rng.float(0, 3));
          dep = depth * 0.85;
        }
        if (s > L - 40) continue;
        const p = this.pathAt(s);
        const rx = -Math.cos(p.h), rz = Math.sin(p.h);
        const off = this.fwOffset(s);
        this.bunkers.push({
          x: p.x + rx * (lat + off), z: p.z + rz * (lat + off),
          a: ra, b: rb, rot: p.h + rng.float(-0.2, 0.2), h: harmonics(rng, 3, kind === 'waste' ? 0.2 : 0.12),
          depth: dep, kind,
        });
      }
    }
    // supprime les bunkers qui empiètent sur le green ou le départ
    this.bunkers = this.bunkers.filter((b) => {
      const dg = g.sdf(b.x, b.z);
      const dt = this.teeSDF(b.x, b.z);
      return dg > Math.max(b.a, b.b) * 0.6 + 1.2 && dt > Math.max(b.a, b.b) + 6;
    });
  }

  // ---------- Eau ----------
  buildWater() {
    if (this.cust) {
      const c = this.cust, o = this.origin, L = this.len;
      (c.waters || []).forEach((w, i) => {
        const rng = new RNG((c.seed || 1) + 200 + i * 17);
        this.waters.push({ kind: 'lake', x: w.x - o.x, z: w.z - o.z, a: clamp(w.a || 25, 5, 120), b: clamp(w.b || 15, 4, 80), rot: w.rot || 0, h: harmonics(rng, 3, 0.12) });
      });
      (c.creeks || []).forEach((cr, i) => {
        const rng = new RNG((c.seed || 1) + 300 + i * 19);
        const s = clamp(cr.s, 25, L - 20);
        const p = this.pathAt(s);
        const rx = -Math.cos(p.h), rz = Math.sin(p.h);
        const fx = Math.sin(p.h), fz = Math.cos(p.h);
        const ph = rng.float(0, 6);
        const pts = [];
        const half = this.t.ob + 60;
        for (let u = -half; u <= half; u += 6) {
          const ww = 9 * Math.sin(u / 26 + ph) + 4 * Math.sin(u / 11 + ph * 2);
          pts.push({ x: p.x + rx * u + fx * ww, z: p.z + rz * u + fz * ww });
        }
        this.waters.push({ kind: 'creek', pts, hw: rng.float(2.2, 3.0), s });
      });
      if (c.island) this.waters.push({ kind: 'island', rin: 3.2, rout: 26 });
      return;
    }
    const { rng, t, par, len: L, green: g, spec } = this;
    let kinds = spec.water ? [...spec.water] : [];
    if (!spec.water) {
      if (par >= 4 && rng.chance(t.water.lake)) kinds.push(rng.chance(0.5) ? 'lakeL' : 'lakeR');
      if (rng.chance(t.water.pond * (par === 3 ? 1.4 : 1))) kinds.push('pond');
      if (par >= 4 && rng.chance(t.water.creek)) kinds.push('creek');
    }
    for (const k of kinds) {
      if (k === 'lakeL' || k === 'lakeR') {
        const side = k === 'lakeL' ? 1 : -1;
        const s = par === 3 ? L - rng.float(15, 35) : rng.float(0.42, 0.72) * L;
        const p = this.pathAt(s);
        const a = rng.float(26, 42), b = rng.float(13, 20);
        const lat = this.fwHalf(s) + b + rng.float(2, 9);
        const rx = -Math.cos(p.h), rz = Math.sin(p.h);
        const off = this.fwOffset(s);
        this.waters.push({ kind: 'lake', x: p.x + rx * (off - side * lat), z: p.z + rz * (off - side * lat), a, b, rot: p.h + rng.float(-0.25, 0.25), h: harmonics(rng, 3, 0.12) });
      } else if (k === 'pond') {
        const back = g.approach + Math.PI;
        const bb = rng.float(7, 10), aa = rng.float(14, 21);
        const r = g.edge(back) + bb + rng.float(2.5, 4.5);
        this.waters.push({ kind: 'lake', pond: true, x: g.x + Math.sin(back) * r, z: g.z + Math.cos(back) * r, a: bb, b: aa, rot: g.approach + rng.float(-0.2, 0.2), h: harmonics(rng, 3, 0.1) });
        if (this.fairway.end > L - r - bb - 6) this.fairway.end = L - r - bb - 7;
      } else if (k === 'creek') {
        const s = par === 4 ? (rng.chance(0.6) ? rng.float(175, 215) : L - rng.float(55, 70)) : rng.float(285, 340);
        const p = this.pathAt(s);
        const rx = -Math.cos(p.h), rz = Math.sin(p.h);
        const fx = Math.sin(p.h), fz = Math.cos(p.h);
        const ph = rng.float(0, 6);
        const pts = [];
        const half = this.t.ob + 60;
        for (let u = -half; u <= half; u += 6) {
          const w = 9 * Math.sin(u / 26 + ph) + 4 * Math.sin(u / 11 + ph * 2);
          pts.push({ x: p.x + rx * u + fx * w, z: p.z + rz * u + fz * w });
        }
        this.waters.push({ kind: 'creek', pts, hw: rng.float(2.2, 3.2), s });
      } else if (k === 'island') {
        this.waters.push({ kind: 'island', rin: 3.2, rout: rng.float(24, 30) });
      } else if (k === 'cove') {
        const p = this.pathAt(L * 0.5);
        const side = this.coast ? this.coast.sgn : 1;
        const rx = -Math.cos(p.h), rz = Math.sin(p.h);
        const lat = side * 30;
        this.waters.push({ kind: this.coast ? 'cove' : 'lake', x: p.x + rx * lat, z: p.z + rz * lat, a: L * 0.31, b: 58, rot: p.h, h: harmonics(rng, 3, 0.08) });
      }
    }
  }

  // ---------- Rastérisation des champs de distance ----------
  rasterSeg(field, ax, az, bx, bz, hwa, hwb, maxR, attr, va, vb) {
    const { x0, z0, nx, nz, cell } = this;
    const i0 = clamp(Math.floor((Math.min(ax, bx) - maxR - x0) / cell), 0, nx - 1);
    const i1 = clamp(Math.ceil((Math.max(ax, bx) + maxR - x0) / cell), 0, nx - 1);
    const j0 = clamp(Math.floor((Math.min(az, bz) - maxR - z0) / cell), 0, nz - 1);
    const j1 = clamp(Math.ceil((Math.max(az, bz) + maxR - z0) / cell), 0, nz - 1);
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz || 1e-9;
    for (let j = j0; j <= j1; j++) {
      const z = z0 + j * cell;
      for (let i = i0; i <= i1; i++) {
        const x = x0 + i * cell;
        let t = ((x - ax) * dx + (z - az) * dz) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = ax + dx * t - x, ez = az + dz * t - z;
        const d = Math.sqrt(ex * ex + ez * ez) - (hwa + (hwb - hwa) * t);
        const idx = j * nx + i;
        if (d < field[idx]) {
          field[idx] = d;
          if (attr) attr[idx] = va + (vb - va) * t;
        }
      }
    }
  }

  rasterBlob(field, b, margin, cb) {
    const { x0, z0, nx, nz, cell } = this;
    const R = Math.max(b.a, b.b) * 1.35 + margin;
    const i0 = clamp(Math.floor((b.x - R - x0) / cell), 0, nx - 1);
    const i1 = clamp(Math.ceil((b.x + R - x0) / cell), 0, nx - 1);
    const j0 = clamp(Math.floor((b.z - R - z0) / cell), 0, nz - 1);
    const j1 = clamp(Math.ceil((b.z + R - z0) / cell), 0, nz - 1);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = x0 + i * cell, z = z0 + j * cell;
        const d = blobSDF(b, x, z);
        const idx = j * nx + i;
        if (cb) cb(idx, d, x, z);
        else if (d < field[idx]) field[idx] = d;
      }
    }
  }

  rasterFields() {
    const L = this.len;
    const ob = this.t.ob;
    // chemin (hors-limites)
    let prev = this.pathAt(-20);
    for (let s = -15; s <= L + 30; s += 5) {
      const p = this.pathAt(s);
      this.rasterSeg(this.dPath, prev.x, prev.z, p.x, p.z, 0, 0, ob + 40);
      prev = p;
    }
    // fairway
    const fw = this.fairway;
    if (fw.end > fw.start) {
      let pp = null;
      for (let s = fw.start; s <= fw.end + 0.01; s += 3) {
        const p = this.pathAt(s);
        const off = this.fwOffset(s);
        const rx = -Math.cos(p.h), rz = Math.sin(p.h);
        const cur = { x: p.x + rx * off, z: p.z + rz * off, hw: fw.apron ? 9.5 : this.fwHalf(s) };
        if (fw.apron) cur.hw *= smoothstep(fw.start - 4, fw.start + 14, s) * 0.6 + 0.4;
        if (pp) this.rasterSeg(this.dFair, pp.x, pp.z, cur.x, cur.z, pp.hw, cur.hw, 46);
        pp = cur;
        fw.segs.push(cur);
      }
    }
    // green
    const g = this.green;
    {
      const { x0, z0, nx, nz, cell } = this;
      const R = Math.max(g.a, g.b) * 1.35 + 40;
      const i0 = clamp(Math.floor((g.x - R - x0) / cell), 0, nx - 1);
      const i1 = clamp(Math.ceil((g.x + R - x0) / cell), 0, nx - 1);
      const j0 = clamp(Math.floor((g.z - R - z0) / cell), 0, nz - 1);
      const j1 = clamp(Math.ceil((g.z + R - z0) / cell), 0, nz - 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        this.dGreen[j * nx + i] = g.sdf(x0 + i * cell, z0 + j * cell);
      }
    }
    // bunkers (+ profondeur et lèvre)
    for (const b of this.bunkers) {
      const pot = b.depth > 1.2;
      const waste = b.kind === 'waste';
      this.rasterBlob(this.dSand, b, 6, (idx, d, x, z) => {
        if (d < this.dSand[idx]) this.dSand[idx] = d;
        const dep = b.depth * smoothstep(waste ? 0.5 : 0.3, pot ? -1.0 : waste ? -3 : -1.7, d);
        if (dep > this.sandDep[idx]) this.sandDep[idx] = dep;
        let rim = 0;
        if (!waste) {
          rim = (pot ? 0.35 : 0.2) * Math.exp(-(((d - 0.9) / 0.9) ** 2));
          if (b.face) {
            // lèvre plus haute côté green
            const fx = b.face.x - b.x, fz = b.face.z - b.z;
            const fl = Math.hypot(fx, fz) || 1;
            const dot = ((x - b.x) * fx + (z - b.z) * fz) / (fl * (Math.hypot(x - b.x, z - b.z) || 1));
            rim *= 1 + 1.6 * Math.max(0, dot);
          }
        }
        if (rim > this.sandRim[idx]) this.sandRim[idx] = rim;
      });
    }
  }

  computeWaterLevels() {
    const g = this.green;
    for (const w of this.waters) {
      if (w.kind === 'lake') {
        let m = BIG;
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          // point du bord : recherche radiale
          let lo = 0, hi = Math.max(w.a, w.b) * 1.6;
          const dx = Math.sin(a), dz = Math.cos(a);
          for (let it = 0; it < 18; it++) {
            const mm = (lo + hi) / 2;
            if (blobSDF(w, w.x + dx * mm, w.z + dz * mm) < 0) lo = mm; else hi = mm;
          }
          const r = lo + 1;
          m = Math.min(m, this.baseHeight(w.x + dx * r, w.z + dz * r, 0.6));
        }
        w.level = m - 0.45;
      } else if (w.kind === 'cove') {
        w.level = 0;
      } else if (w.kind === 'island') {
        let m = BIG;
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          const r = g.edge(a) + w.rout + 1;
          m = Math.min(m, this.baseHeight(g.x + Math.sin(a) * r, g.z + Math.cos(a) * r, 0));
        }
        w.level = m - 0.5;
        this.green.elev = Math.max(this.green.elev, 0.9);
      } else if (w.kind === 'creek') {
        const raw = w.pts.map((p) => this.baseHeight(p.x, p.z, 0.3));
        w.levels = raw.map((_, i) => {
          let m = BIG;
          for (let k = Math.max(0, i - 3); k <= Math.min(raw.length - 1, i + 3); k++) m = Math.min(m, raw[k]);
          return m - 0.8;
        });
      }
    }
    // rastérise l'eau
    const { nx, nz, x0, z0, cell } = this;
    for (const w of this.waters) {
      if (w.kind === 'lake' || w.kind === 'cove') {
        this.rasterBlob(this.dWater, w, 8, (idx, d) => {
          if (d < this.dWater[idx]) { this.dWater[idx] = d; this.wLevel[idx] = w.level; }
        });
      } else if (w.kind === 'creek') {
        for (let k = 1; k < w.pts.length; k++) {
          const a = w.pts[k - 1], b = w.pts[k];
          this.rasterSeg(this.dWater, a.x, a.z, b.x, b.z, w.hw, w.hw, 10, this.wLevel, w.levels[k - 1], w.levels[k]);
        }
      } else if (w.kind === 'island') {
        const R = Math.max(g.a, g.b) * 1.4 + w.rout + 10;
        const i0 = clamp(Math.floor((g.x - R - x0) / cell), 0, nx - 1);
        const i1 = clamp(Math.ceil((g.x + R - x0) / cell), 0, nx - 1);
        const j0 = clamp(Math.floor((g.z - R - z0) / cell), 0, nz - 1);
        const j1 = clamp(Math.ceil((g.z + R - z0) / cell), 0, nz - 1);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const idx = j * nx + i;
          const dg = this.dGreen[idx];
          const d = Math.max(w.rin - dg, dg - w.rout);
          if (d < this.dWater[idx]) { this.dWater[idx] = d; this.wLevel[idx] = w.level; }
        }
      }
    }
    // mer
    if (this.coast) {
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const idx = j * nx + i;
        const dc = this.coastSigned(x0 + i * cell, z0 + j * cell);
        if (dc < this.dWater[idx]) { this.dWater[idx] = dc; this.wLevel[idx] = 0; }
      }
    }
    // trou perso : on garde le départ et le green au sec quoi qu'il arrive
    if (this.cust) {
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const idx = j * nx + i;
        if (this.dWater[idx] > 8) continue;
        const x = x0 + i * cell, z = z0 + j * cell;
        const keep = Math.max(3 - this.dGreen[idx], 6 - this.teeSDF(x, z));
        if (keep > this.dWater[idx]) this.dWater[idx] = keep;
      }
    }
  }

  greenSurface(x, z) {
    const g = this.green;
    if (g.base === undefined) g.base = this.baseHeight(g.x, g.z, 1) + g.elev;
    const dx = x - g.x, dz = z - g.z;
    const fa = Math.sin(g.approach), fz = Math.cos(g.approach);
    const along = dx * fa + dz * fz;
    const side = dx * fz - dz * fa;
    let h = g.base + along * g.tilt + side * g.tiltSide;
    h += g.undAmp * this.noise.fbm(x / 15 + 31.7, z / 15 - 12.1, 2);
    if (g.tier) {
      const ta = Math.sin(g.tierAng), tz = Math.cos(g.tierAng);
      h += g.tier * smoothstep(-3.6, 3.6, dx * ta + dz * tz - g.tierOff);
    }
    return h;
  }

  computeHeights() {
    const { nx, nz, x0, z0, cell, t } = this;
    const T = this.tee;
    const teeH = this.baseHeight(T.x, T.z, 1) + 0.35;
    this.teeH = teeH;
    const mounds = t.terrain.mounds * this.ampMul;
    const N = this.noise;
    const A = this.axis;
    // couloir de jeu dégagé entre le départ et le fairway (ou le green pour un par 3)
    const corrEnd = this.par === 3 ? this.len - this.green.a * 0.8 : this.fairway.start + 25;
    for (let j = 0; j < nz; j++) {
      const z = z0 + j * cell;
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * cell;
        const idx = j * nx + i;
        const dF = this.dFair[idx];
        const sAx = x * A.x + z * A.z;
        let corr = 0;
        if (sAx > -12 && sAx < corrEnd) corr = (1 - smoothstep(12, 34, this.dPath[idx])) * (1 - smoothstep(corrEnd - 25, corrEnd, sAx));
        const wF = Math.max(1 - smoothstep(-6, 14, dF), corr * 0.9);
        // zone de rough (le reste est du gros rough)
        const dP = this.dPath[idx];
        let dR = dF - t.roughW;
        if (this.par === 3) dR = Math.min(dR, dP - 20);
        if (sAx < this.fairway.start) dR = Math.min(dR, dP - 16);
        this.dRough[idx] = dR;
        let h = this.baseHeight(x, z, wF);
        // pas de mur devant le départ
        if (corr > 0) {
          const hmax = this.waterCarry ? teeH - 0.2 - Math.max(0, sAx - 6) * 0.06 : teeH + 0.3 + Math.max(0, sAx) * 0.1;
          if (h > hmax) h = lerp(h, hmax, corr);
        }
        // buttes le long des fairways
        if (mounds > 0) {
          const band = smoothstep(2, 7, dF) * (1 - smoothstep(20, 34, dF)) * (1 - corr);
          if (band > 0) h += mounds * band * 1.1 * N.noise(x / 21 + 5.5, z / 21 - 2.2);
        }
        // départ
        const dT = this.teeSDF(x, z);
        if (dT < 4) h = lerp(h, teeH, 1 - smoothstep(0.3, 3.5, dT));
        // complexe du green
        const dG = this.dGreen[idx];
        if (dG < 8) h = lerp(h, this.greenSurface(x, z), 1 - smoothstep(0, 7.5, dG));
        // bunkers
        h += this.sandRim[idx] - this.sandDep[idx];
        // eau
        const dW = this.dWater[idx];
        if (dW < 3) {
          const lvl = this.wLevel[idx];
          if (lvl === lvl) {
            const target = lvl - 0.35 - Math.min(2.2, Math.max(0, -dW) * 0.32);
            const w = smoothstep(1.6, -1.0, dW);
            h = lerp(h, Math.min(h, target), w);
          }
        }
        this.H[idx] = h;
      }
    }
  }

  // ---------- Requêtes (physique) ----------
  sample(field, x, z) {
    const { x0, z0, nx, nz, cell } = this;
    let fx = (x - x0) / cell, fz = (z - z0) / cell;
    if (fx < 0) fx = 0; else if (fx > nx - 1.001) fx = nx - 1.001;
    if (fz < 0) fz = 0; else if (fz > nz - 1.001) fz = nz - 1.001;
    const i = fx | 0, j = fz | 0;
    const tx = fx - i, tz = fz - j;
    const k = j * nx + i;
    const a = field[k], b = field[k + 1], c = field[k + nx], d = field[k + nx + 1];
    return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
  }

  heightAt(x, z) {
    if (x < this.x0 || z < this.z0 || x > this.x1 || z > this.z1) return this.baseHeight(x, z, 0);
    return this.sample(this.H, x, z);
  }

  normalAt(x, z, out = { x: 0, y: 1, z: 0 }) {
    const e = 0.5;
    const hx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
    const hz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
    const l = Math.sqrt(hx * hx + 1 + hz * hz);
    out.x = -hx / l; out.y = 1 / l; out.z = -hz / l;
    return out;
  }

  inBounds(x, z) {
    return x > this.x0 + 2 && z > this.z0 + 2 && x < this.x1 - 2 && z < this.z1 - 2;
  }

  isOB(x, z) {
    if (!this.inBounds(x, z)) return true;
    return this.sample(this.dPath, x, z) > this.t.ob;
  }

  waterLevelAt(x, z) {
    if (!this.inBounds(x, z)) return NaN;
    if (this.sample(this.dWater, x, z) >= 0) return NaN;
    const { x0, z0, nx, cell } = this;
    const i = Math.round((x - x0) / cell), j = Math.round((z - z0) / cell);
    const l = this.wLevel[j * nx + i];
    return l === l ? l : NaN;
  }

  surfaceAt(x, z) {
    if (!this.inBounds(x, z)) return S.OB;
    if (this.sample(this.dWater, x, z) < 0) return S.WATER;
    if (this.sample(this.dSand, x, z) < 0) return S.SAND;
    const dg = this.sample(this.dGreen, x, z);
    if (dg < 0) return S.GREEN;
    if (dg < FRINGE_W) return S.FRINGE;
    if (this.teeSDF(x, z) < 0) return S.TEE;
    const df = this.sample(this.dFair, x, z);
    if (df < 0) return S.FAIRWAY;
    if (this.sample(this.dPath, x, z) > this.t.ob) return S.OB;
    if (this.sample(this.dRough, x, z) < 0) return S.ROUGH;
    return S.DEEP;
  }

  // abscisse approximative le long du tracé (projection sur l'axe tee→green)
  pathS(x, z) {
    return x * this.axis.x + z * this.axis.z;
  }

  // ---------- Drapeau ----------
  choosePin() {
    const g = this.green;
    const rng = this.cust ? new RNG((this.cust.seed || 1) + 33) : this.rng;
    let best = null, bestScore = BIG;
    const want = this.cust && this.cust.green && this.cust.green.pin;
    if (want && g.sdf(g.x + want[0], g.z + want[1]) < -1.0 && this.sample(this.dSand, g.x + want[0], g.z + want[1]) > 0.5) {
      const p = { x: g.x + want[0], z: g.z + want[1] };
      this.pin = p;
      this.cup = { x: p.x, z: p.z, y: this.heightAt(p.x, p.z) };
      return;
    }
    const n = { x: 0, y: 1, z: 0 };
    const valid = [];
    for (let k = 0; k < 160; k++) {
      const ang = rng.float(0, Math.PI * 2);
      const r = rng.float(0.1, 0.7) * Math.min(g.a, g.b);
      const x = g.x + Math.sin(ang) * r, z = g.z + Math.cos(ang) * r;
      if (g.sdf(x, z) > -2.6) continue;
      if (this.sample(this.dSand, x, z) < 1) continue;
      let maxS = 0;
      for (let q = 0; q < 6; q++) {
        const a2 = (q / 6) * Math.PI * 2;
        this.normalAt(x + Math.sin(a2) * 0.9, z + Math.cos(a2) * 0.9, n);
        maxS = Math.max(maxS, Math.sqrt(n.x * n.x + n.z * n.z) / n.y);
      }
      if (maxS < 0.024) valid.push({ x, z });
      if (maxS < bestScore) { bestScore = maxS; best = { x, z }; }
    }
    const p = valid.length ? valid[Math.floor(rng.next() * valid.length)] : best || { x: g.x, z: g.z };
    // aplanit légèrement la zone du trou (1,2 m)
    const { x0, z0, nx, cell } = this;
    const hc = this.heightAt(p.x, p.z);
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const ci = Math.round((p.x - x0) / cell) + i, cj = Math.round((p.z - z0) / cell) + j;
      const idx = cj * nx + ci;
      const d = Math.hypot(x0 + ci * cell - p.x, z0 + cj * cell - p.z);
      const w = 1 - smoothstep(0.6, 2.8, d);
      this.H[idx] = lerp(this.H[idx], hc + (this.H[idx] - hc) * 0.5, w);
    }
    this.pin = { x: p.x, z: p.z };
    this.cup = { x: p.x, z: p.z, y: this.heightAt(p.x, p.z) };
  }

  // ---------- Arbres et rochers ----------
  placeTrees() {
    const t = this.t;
    const ct = this.cust ? this.cust.trees || {} : null;
    const rng = ct ? new RNG(ct.seed || 1) : this.rng;
    const kinds = t.trees.kinds.map((k) => k[0]);
    const wts = t.trees.kinds.map((k) => k[1]);
    const dens = ct ? Math.min(1.6, t.trees.density * clamp(ct.density ?? 1, 0, 2.5)) : t.trees.density;
    const clear = ct ? clamp(ct.clear ?? t.trees.clear, 3, 40) : t.trees.clear;
    const sp = 7;
    const N = this.noiseC;
    const fwStart = this.fairway.start;
    const out = this.trees;
    const add = (x, z, kind, sc) => {
      const gy = this.heightAt(x, z);
      out.push(makeTree(kind, x, z, gy, sc, rng));
    };
    for (let z = this.z0 + 4; z < this.z1 - 4; z += sp) {
      for (let x = this.x0 + 4; x < this.x1 - 4; x += sp) {
        const jx = x + rng.float(-sp * 0.45, sp * 0.45), jz = z + rng.float(-sp * 0.45, sp * 0.45);
        const dW = this.sample(this.dWater, jx, jz);
        if (dW < 4) continue;
        if (this.sample(this.dSand, jx, jz) < 3) continue;
        if (this.sample(this.dGreen, jx, jz) < 10) continue;
        if (this.teeSDF(jx, jz) < 8) continue;
        const dF = this.sample(this.dFair, jx, jz);
        if (dF < clear) continue;
        const dP = this.sample(this.dPath, jx, jz);
        if (this.par === 3 && dP < 17) continue;
        if (dP < 15 && this.pathS(jx, jz) < fwStart + 10) continue;
        const cl = smoothstep(-0.35, 0.45, N.noise(jx / 48 + 9.1, jz / 48 - 3.7));
        let p = dens * (0.18 + 0.82 * smoothstep(clear, clear + 32, dF)) * (0.25 + 0.75 * cl);
        if (dP > t.ob - 4) p = dens * t.trees.scenery * (0.45 + 0.55 * cl);
        if (!rng.chance(p * 0.55)) continue;
        // pas sur les pentes extrêmes
        add(jx, jz, rng.weighted(kinds, wts), rng.float(0.78, 1.28));
      }
    }
    // arbres posés à la main dans l'éditeur
    if (ct && ct.manual) {
      const o = this.origin;
      const main = kinds.find((k) => !['bush', 'gorse', 'shrub', 'tbush'].includes(k)) || kinds[0];
      for (const m of ct.manual) {
        const x = m.x - o.x, z = m.z - o.z;
        if (!this.inBounds(x, z)) continue;
        if (this.sample(this.dWater, x, z) < 1 || this.sample(this.dGreen, x, z) < 1.5 || this.teeSDF(x, z) < 1.5) continue;
        add(x, z, m.kind || main, 1.0 + ((Math.abs(x * 7.1 + z * 3.3) % 1) * 0.3));
      }
    }
    // arbre stratégique à l'intérieur du dogleg
    if (this.corner && dens > 0.25 && !ct) {
      const s = this.corner.s - 10;
      const p = this.pathAt(s);
      const rx = -Math.cos(p.h), rz = Math.sin(p.h);
      const side = -this.corner.side; // côté intérieur
      const lat = side * (this.fwHalf(s) + 9);
      const x = p.x + rx * lat, z = p.z + rz * lat;
      if (this.sample(this.dWater, x, z) > 4 && this.sample(this.dSand, x, z) > 3) add(x, z, kinds[0], 1.35);
    }
    // rochers
    const rocks = t.decor.rocks;
    if (rocks > 0) {
      const n = Math.round(rocks * 70);
      for (let k = 0; k < n; k++) {
        const x = rng.float(this.x0 + 5, this.x1 - 5), z = rng.float(this.z0 + 5, this.z1 - 5);
        if (this.sample(this.dFair, x, z) < 8 || this.sample(this.dGreen, x, z) < 12 || this.sample(this.dWater, x, z) < 2) continue;
        if (this.sample(this.dSand, x, z) < 3 || this.teeSDF(x, z) < 8) continue;
        if (this.sample(this.dPath, x, z) < 12) continue;
        const r = rng.float(0.6, 2.2) * (rng.chance(0.15) ? 1.8 : 1);
        const gy = this.heightAt(x, z);
        this.rocks.push({ x, z, gy, r, rot: rng.float(0, 6.28), seed: rng.int(0, 9999) });
        out.push({ kind: 'rock', x, z, gy, tr: r * 0.9, th: r * 0.9, cy: gy, cry: 0, crx: 0, leaf: 0, invisible: true });
      }
    }
    // grille de collision (8 m)
    const gc = 8;
    this.tgc = gc;
    this.tgx = Math.ceil((this.x1 - this.x0) / gc) + 1;
    this.tgz = Math.ceil((this.z1 - this.z0) / gc) + 1;
    this.tgrid = new Array(this.tgx * this.tgz);
    for (const tr of out) {
      const r = Math.max(tr.crx, tr.tr) + 0.1;
      const i0 = Math.floor((tr.x - r - this.x0) / gc), i1 = Math.floor((tr.x + r - this.x0) / gc);
      const j0 = Math.floor((tr.z - r - this.z0) / gc), j1 = Math.floor((tr.z + r - this.z0) / gc);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (i < 0 || j < 0 || i >= this.tgx || j >= this.tgz) continue;
        const k = j * this.tgx + i;
        (this.tgrid[k] || (this.tgrid[k] = [])).push(tr);
      }
    }
  }

  treesNear(x, z) {
    const i = Math.floor((x - this.x0) / this.tgc), j = Math.floor((z - this.z0) / this.tgc);
    if (i < 0 || j < 0 || i >= this.tgx || j >= this.tgz) return EMPTY;
    return this.tgrid[j * this.tgx + i] || EMPTY;
  }

  // ---------- Piquets de hors-limites ----------
  buildStakes() {
    const ob = this.t.ob;
    const st = (this.stakes = []);
    const L = this.len;
    for (let s = -15; s <= L + 25; s += 14) {
      const p = this.pathAt(s);
      const rx = -Math.cos(p.h), rz = Math.sin(p.h);
      for (const sd of [-1, 1]) {
        const x = p.x + rx * ob * sd, z = p.z + rz * ob * sd;
        if (!this.inBounds(x, z)) continue;
        if (Math.abs(this.sample(this.dPath, x, z) - ob) > 3) continue;
        if (this.sample(this.dWater, x, z) < 1) continue;
        st.push({ x, z, y: this.heightAt(x, z) });
      }
    }
  }

  get world() {
    return this;
  }
}

const EMPTY = [];

// Dimensions physiques des arbres (échelle 1) : tronc et houppier (ellipsoïde)
const TREE_DIMS = {
  oak: { th: 3.6, tr: 0.38, cy: 7.6, crx: 5.2, cry: 4.2, leaf: 6 },
  birch: { th: 5.2, tr: 0.2, cy: 9.2, crx: 2.8, cry: 4.2, leaf: 5 },
  fir: { th: 2.2, tr: 0.32, cy: 7.8, crx: 3.0, cry: 6.4, leaf: 7 },
  larch: { th: 2.6, tr: 0.3, cy: 8.6, crx: 2.6, cry: 6.4, leaf: 5 },
  pine: { th: 10.5, tr: 0.32, cy: 13.4, crx: 4.4, cry: 2.8, leaf: 5 },
  cherry: { th: 2.3, tr: 0.26, cy: 4.8, crx: 3.8, cry: 2.7, leaf: 6 },
  jpine: { th: 3.0, tr: 0.26, cy: 5.6, crx: 3.6, cry: 2.2, leaf: 6 },
  maple: { th: 3.2, tr: 0.32, cy: 7.2, crx: 4.6, cry: 3.9, leaf: 6 },
  palm: { th: 10.5, tr: 0.22, cy: 10.8, crx: 3.6, cry: 1.3, leaf: 4 },
  gorse: { th: 0, tr: 0, cy: 0.7, crx: 1.5, cry: 0.85, leaf: 14 },
  bush: { th: 0, tr: 0, cy: 0.8, crx: 1.6, cry: 1.0, leaf: 12 },
  tbush: { th: 0, tr: 0, cy: 0.9, crx: 1.8, cry: 1.1, leaf: 12 },
  shrub: { th: 0, tr: 0, cy: 0.6, crx: 1.3, cry: 0.7, leaf: 12 },
  cactus: { th: 5.2, tr: 0.36, cy: 3.2, crx: 1.4, cry: 1.8, leaf: 3 },
};

export function makeTree(kind, x, z, gy, sc, rng) {
  const d = TREE_DIMS[kind] || TREE_DIMS.oak;
  return {
    kind, x, z, gy, sc,
    rot: rng ? rng.float(0, 6.283) : 0,
    tint: rng ? rng.float(0, 1) : 0.5,
    th: gy + d.th * sc - gy, // hauteur du tronc (relative)
    tr: d.tr * sc,
    cy: gy + d.cy * sc,
    crx: d.crx * sc,
    cry: d.cry * sc,
    leaf: d.leaf,
  };
}
