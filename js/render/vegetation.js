// Végétation procédurale low-poly (instanciée) : arbres par thème, buissons, rochers, touffes d'herbe, fleurs.
import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';
import { Simplex2 } from '../core/noise.js';
import { makeTree } from '../game/holegen.js';

// ---------- utilitaires de géométrie ----------
function prep(g) {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  return g;
}
function hashv(x, y, z, s) {
  const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + s * 4.581) * 43758.5453;
  return h - Math.floor(h);
}
function displace(g, amp, seed) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const kx = Math.round(x * 50) / 50, ky = Math.round(y * 50) / 50, kz = Math.round(z * 50) / 50;
    p.setXYZ(i, x + (hashv(kx, ky, kz, seed) - 0.5) * amp, y + (hashv(ky, kz, kx, seed + 1) - 0.5) * amp, z + (hashv(kz, kx, ky, seed + 2) - 0.5) * amp);
  }
  return g;
}
function paint(g, colors, rnd, jitter = 0.08, weights) {
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  const cs = colors.map((c) => new THREE.Color(c));
  for (let i = 0; i < n; i += 3) {
    let c;
    if (weights) {
      let r = rnd(), k = 0;
      while (k < weights.length - 1 && r > weights[k]) { r -= weights[k]; k++; }
      c = cs[k];
    } else c = cs[Math.floor(rnd() * cs.length)];
    const j = 1 + (rnd() - 0.5) * 2 * jitter;
    for (let k = 0; k < 3; k++) {
      arr[(i + k) * 3] = c.r * j; arr[(i + k) * 3 + 1] = c.g * j; arr[(i + k) * 3 + 2] = c.b * j;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
function merge(list) {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.set(g.attributes.position.array, o);
    nor.set(g.attributes.normal.array, o);
    col.set(g.attributes.color.array, o);
    o += g.attributes.position.count * 3;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  m.setAttribute('color', new THREE.BufferAttribute(col, 3));
  m.computeBoundingSphere();
  return m;
}
const flat = (g) => { g.computeVertexNormals(); return g; };

function blob(r, x, y, z, sy, detail, seed, colors, rnd, extra) {
  let g = prep(new THREE.IcosahedronGeometry(r, detail));
  g.scale(1, sy, 1);
  displace(g, r * 0.32, seed);
  g.translate(x, y, z);
  paint(g, colors, rnd, 0.09, extra);
  return flat(g);
}
function cyl(r0, r1, h, seg, colors, rnd, jitter = 0.08) {
  const g = prep(new THREE.CylinderGeometry(r0, r1, h, seg, 1, true));
  paint(g, colors, rnd, jitter);
  return flat(g);
}
function limb(a, b, r0, r1, seg, colors, rnd) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = cyl(r1, r0, len, seg, colors, rnd);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.applyQuaternion(q);
  g.translate(a.x, a.y, a.z);
  return g;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- espèces ----------
const BUILDERS = {
  oak(rnd, d, pal) {
    const bark = ['#5d4128', '#6b4a2f'];
    const leaf = pal || ['#3d7a2a', '#4a8c33', '#356d26', '#57963a'];
    const parts = [cyl(0.28, 0.44, 4.4, 7, bark, rnd)];
    parts[0].translate(0, 2.2, 0);
    parts.push(limb(V(0, 3.4, 0), V(1.8, 6.0, 0.6), 0.16, 0.1, 5, bark, rnd));
    parts.push(limb(V(0, 3.6, 0), V(-1.6, 6.2, -0.8), 0.16, 0.1, 5, bark, rnd));
    const bl = [[0, 7.5, 0, 3.3], [2.1, 6.7, 0.8, 2.5], [-2.0, 6.9, -0.7, 2.6], [0.5, 6.4, -2.1, 2.4], [-0.6, 8.7, 0.9, 2.3], [0.9, 7.9, 2.0, 2.2]];
    bl.forEach(([x, y, z, r], k) => parts.push(blob(r, x, y, z, 0.85, d, k * 7 + 1, leaf, rnd)));
    return merge(parts);
  },
  maple_o(rnd, d) { return BUILDERS.oak(rnd, d, ['#d9541e', '#e8742a', '#c9461a', '#f08a30']); },
  maple_y(rnd, d) { return BUILDERS.oak(rnd, d, ['#e8b028', '#f0c33a', '#d99a1f', '#c98a1a']); },
  maple_r(rnd, d) { return BUILDERS.oak(rnd, d, ['#b8261c', '#cf3a22', '#a81f18', '#e0552a']); },
  birch(rnd, d, pal) {
    const parts = [];
    const t = prep(new THREE.CylinderGeometry(0.13, 0.2, 9.6, 6, 4, true));
    t.translate(0, 4.8, 0);
    paint(t, ['#ece8df', '#2f2a26'], rnd, 0.05, [0.82, 0.18]);
    parts.push(flat(t));
    const leaf = pal || ['#7fae3e', '#8dbb48', '#6f9e36'];
    const bl = [[0, 9.0, 0, 2.1], [0.9, 7.6, 0.4, 1.7], [-0.8, 8.2, -0.5, 1.8], [0.2, 10.6, 0.3, 1.6]];
    bl.forEach(([x, y, z, r], k) => parts.push(blob(r, x, y, z, 1.45, d, k * 5 + 3, leaf, rnd)));
    return merge(parts);
  },
  birch_y(rnd, d) { return BUILDERS.birch(rnd, d, ['#e2b33a', '#d9a52c', '#efc54a']); },
  fir(rnd, d, pal, sm = 1) {
    const parts = [cyl(0.2, 0.32, 3, 6, ['#4a3423', '#5a3f2a'], rnd)];
    parts[0].translate(0, 1.5, 0);
    const leaf = pal || ['#2b5a2e', '#336134', '#24502a'];
    const R = [3.3, 2.7, 2.0, 1.3, 0.65], Hh = [4.2, 3.8, 3.4, 2.9, 2.2], B = [2.0, 4.2, 6.4, 8.6, 10.7];
    for (let k = 0; k < R.length; k++) {
      let c = prep(new THREE.ConeGeometry(R[k] * sm, Hh[k], d > 0 ? 9 : 7, 1, true));
      displace(c, 0.25, k * 11 + 2);
      c.translate(0, B[k] + Hh[k] / 2, 0);
      paint(c, leaf, rnd, 0.08);
      parts.push(flat(c));
    }
    return merge(parts);
  },
  larch(rnd, d) { return BUILDERS.fir(rnd, d, ['#7f9e3c', '#8aa844', '#6e8f34'], 0.8); },
  pine(rnd, d) {
    const parts = [];
    const bark = ['#7a4d33', '#8a5a3b'];
    parts.push(limb(V(0, 0, 0), V(0.5, 6, 0.1), 0.34, 0.27, 6, bark, rnd));
    parts.push(limb(V(0.5, 6, 0.1), V(0.2, 11.5, -0.2), 0.27, 0.2, 6, bark, rnd));
    parts.push(limb(V(0.3, 10.5, 0), V(2.0, 12.6, 0.6), 0.14, 0.08, 5, bark, rnd));
    parts.push(limb(V(0.3, 10.8, 0), V(-1.8, 12.8, -0.5), 0.14, 0.08, 5, bark, rnd));
    const leaf = ['#2f5d2b', '#3b6a31', '#294f26'];
    const bl = [[0.2, 13.4, 0, 3.0], [2.2, 12.9, 0.7, 2.2], [-1.9, 13.1, -0.6, 2.3], [0.3, 12.8, 2.0, 2.0], [-0.2, 12.9, -2.0, 2.0]];
    bl.forEach(([x, y, z, r], k) => parts.push(blob(r, x, y, z, 0.45, d, k * 3 + 5, leaf, rnd)));
    return merge(parts);
  },
  cherry(rnd, d) {
    const bark = ['#3b2a22', '#4a332a'];
    const parts = [cyl(0.18, 0.3, 2.6, 6, bark, rnd)];
    parts[0].translate(0, 1.3, 0);
    parts.push(limb(V(0, 2.3, 0), V(1.6, 4.0, 0.5), 0.14, 0.07, 5, bark, rnd));
    parts.push(limb(V(0, 2.4, 0), V(-1.5, 4.2, -0.6), 0.14, 0.07, 5, bark, rnd));
    parts.push(limb(V(0, 2.5, 0), V(0.2, 4.4, -1.6), 0.12, 0.07, 5, bark, rnd));
    const leaf = ['#f3b5c8', '#f7c6d5', '#eaa2ba', '#fbd6e0', '#f0aac0'];
    const bl = [[0, 5.0, 0, 2.2], [1.9, 4.5, 0.6, 1.8], [-1.8, 4.6, -0.6, 1.9], [0.3, 4.4, -1.9, 1.7], [-0.4, 4.3, 1.8, 1.7], [0.6, 5.6, 0.7, 1.6]];
    bl.forEach(([x, y, z, r], k) => parts.push(blob(r, x, y, z, 0.7, d, k * 9 + 4, leaf, rnd)));
    return merge(parts);
  },
  jpine(rnd, d) {
    const bark = ['#4b3628', '#5a412f'];
    const parts = [];
    parts.push(limb(V(0, 0, 0), V(0.8, 3, 0.2), 0.28, 0.2, 6, bark, rnd));
    parts.push(limb(V(0.8, 3, 0.2), V(0.1, 5.6, -0.3), 0.2, 0.13, 6, bark, rnd));
    parts.push(limb(V(0.6, 3.6, 0.1), V(2.4, 4.4, 0.6), 0.12, 0.06, 5, bark, rnd));
    const leaf = ['#2e5a33', '#3a6b3c', '#284f2e'];
    const pads = [[0.1, 6.0, -0.3, 2.0], [2.6, 4.7, 0.6, 1.6], [-1.6, 4.9, -0.5, 1.5], [0.9, 5.2, 1.5, 1.3]];
    pads.forEach(([x, y, z, r], k) => {
      let c = prep(new THREE.CylinderGeometry(r, r * 1.08, 0.75, 9, 1, false));
      displace(c, 0.35, k + 40);
      c.translate(x, y, z);
      paint(c, leaf, rnd, 0.08);
      parts.push(flat(c));
    });
    return merge(parts);
  },
  palm(rnd) {
    const parts = [];
    const bark = ['#8a7356', '#7a6449', '#97805f'];
    let prev = V(0, 0, 0);
    for (let k = 1; k <= 7; k++) {
      const t = k / 7;
      const p = V(1.6 * t * t, 10.6 * t, 0.2 * t);
      parts.push(limb(prev, p, 0.25 - 0.012 * k, 0.24 - 0.012 * (k + 1), 6, bark, rnd));
      prev = p;
    }
    const top = prev;
    const leaf = ['#3f8f3a', '#4f9f40', '#357d32'];
    for (let k = 0; k < 10; k++) {
      const ang = (k / 10) * Math.PI * 2 + rnd() * 0.3;
      const pos = [];
      const L = 4.2 + rnd() * 0.8, W = 0.55;
      const segs = 6;
      for (let s = 0; s < segs; s++) {
        const a0 = s / segs, a1 = (s + 1) / segs;
        const w0 = W * Math.sin(Math.PI * (0.15 + 0.85 * a0)), w1 = W * Math.sin(Math.PI * (0.15 + 0.85 * a1));
        const y0 = 0.9 * a0 * L * 0.35 - 0.55 * (a0 * L) * (a0 * L) / L, y1 = 0.9 * a1 * L * 0.35 - 0.55 * (a1 * L) * (a1 * L) / L;
        const x0 = a0 * L, x1 = a1 * L;
        pos.push(x0, y0, -w0, x1, y1, -w1, x1, y1 + 0.12, 0);
        pos.push(x0, y0, -w0, x1, y1 + 0.12, 0, x0, y0 + 0.12, 0);
        pos.push(x0, y0 + 0.12, 0, x1, y1 + 0.12, 0, x1, y1, w1);
        pos.push(x0, y0 + 0.12, 0, x1, y1, w1, x0, y0, w0);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.rotateY(ang);
      g.translate(top.x, top.y, top.z);
      paint(g, leaf, rnd, 0.1);
      parts.push(flat(g));
    }
    for (let k = 0; k < 3; k++) {
      const c = prep(new THREE.IcosahedronGeometry(0.2, 0));
      c.translate(top.x + Math.cos(k * 2.1) * 0.3, top.y - 0.3, top.z + Math.sin(k * 2.1) * 0.3);
      paint(c, ['#5b4128'], rnd, 0.05);
      parts.push(flat(c));
    }
    return merge(parts);
  },
  gorse(rnd, d) {
    const parts = [];
    [[0, 0.65, 0, 0.95], [0.8, 0.55, 0.3, 0.75], [-0.7, 0.5, -0.3, 0.8]].forEach(([x, y, z, r], k) =>
      parts.push(blob(r, x, y, z, 0.8, d, k + 60, ['#4d6b2a', '#e8c52a', '#5a7a30'], rnd, [0.55, 0.3, 0.15])));
    return merge(parts);
  },
  bush(rnd, d) {
    const parts = [];
    [[0, 0.8, 0, 1.05], [0.9, 0.62, 0.3, 0.8], [-0.8, 0.65, -0.4, 0.85]].forEach(([x, y, z, r], k) =>
      parts.push(blob(r, x, y, z, 0.85, d, k + 70, ['#3f7a2d', '#4b8a35', '#356a27'], rnd)));
    return merge(parts);
  },
  tbush(rnd, d) {
    const parts = [];
    [[0, 0.9, 0, 1.15], [1.0, 0.7, 0.3, 0.9], [-0.9, 0.72, -0.4, 0.9]].forEach(([x, y, z, r], k) =>
      parts.push(blob(r, x, y, z, 0.85, d, k + 80, ['#2f7d34', '#e0367a', '#3e8f3a', '#ff8c2a'], rnd, [0.45, 0.12, 0.35, 0.08])));
    return merge(parts);
  },
  shrub(rnd, d) {
    const parts = [];
    [[0, 0.5, 0, 0.75], [0.6, 0.4, 0.2, 0.55], [-0.5, 0.42, -0.3, 0.6]].forEach(([x, y, z, r], k) =>
      parts.push(blob(r, x, y, z, 0.75, d, k + 90, ['#8a9a6a', '#7d8f5c', '#9aa678'], rnd)));
    return merge(parts);
  },
  cactus(rnd) {
    const col = ['#4f8a3a', '#5b9642', '#467d34'];
    const parts = [];
    const main = prep(new THREE.CylinderGeometry(0.33, 0.37, 5, 9, 3, true));
    main.translate(0, 2.5, 0);
    paint(main, col, rnd, 0.1);
    parts.push(flat(main));
    const cap = prep(new THREE.SphereGeometry(0.33, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2));
    cap.translate(0, 5, 0);
    paint(cap, col, rnd, 0.1);
    parts.push(flat(cap));
    const arm = (side, y, up) => {
      parts.push(limb(V(0, y, 0), V(side * 1.1, y + 0.2, 0), 0.23, 0.22, 7, col, rnd));
      parts.push(limb(V(side * 1.1, y + 0.05, 0), V(side * 1.15, y + up, 0), 0.22, 0.2, 7, col, rnd));
      const c = prep(new THREE.SphereGeometry(0.2, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2));
      c.translate(side * 1.15, y + up, 0);
      paint(c, col, rnd, 0.1);
      parts.push(flat(c));
    };
    arm(1, 2.3, 1.7);
    arm(-1, 3.0, 1.2);
    return merge(parts);
  },
};

function rockGeo(rnd, color) {
  const g = prep(new THREE.IcosahedronGeometry(1, 1));
  displace(g, 0.55, Math.floor(rnd() * 100));
  g.scale(1, 0.62, 1);
  g.translate(0, 0.1, 0);
  paint(g, [color], rnd, 0.12);
  return flat(g);
}

function tuftGeo(rnd, base, tip) {
  const pos = [], col = [];
  const cb = new THREE.Color(base), ct = new THREE.Color(tip);
  for (let k = 0; k < 6; k++) {
    const a = rnd() * Math.PI * 2;
    const h = 0.22 + rnd() * 0.26;
    const lx = Math.cos(a) * 0.1, lz = Math.sin(a) * 0.1;
    const w = 0.025;
    const px = Math.cos(a + 1.57) * w, pz = Math.sin(a + 1.57) * w;
    const ox = (rnd() - 0.5) * 0.12, oz = (rnd() - 0.5) * 0.12;
    pos.push(ox - px, 0, oz - pz, ox + px, 0, oz + pz, ox + lx, h, oz + lz);
    col.push(cb.r, cb.g, cb.b, cb.r, cb.g, cb.b, ct.r, ct.g, ct.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const n = new Float32Array(pos.length);
  for (let i = 0; i < n.length; i += 3) n[i + 1] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

function flowerGeo() {
  const pos = [], col = [];
  const h = 0.16;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const b = a + 0.6;
    pos.push(0, h, 0, Math.cos(a) * 0.07, h + 0.01, Math.sin(a) * 0.07, Math.cos(b) * 0.07, h + 0.01, Math.sin(b) * 0.07);
    col.push(1, 0.9, 0.3, 1, 1, 1, 1, 1, 1);
  }
  pos.push(-0.006, 0, 0, 0.006, 0, 0, 0, h, 0);
  col.push(0.2, 0.5, 0.2, 0.2, 0.5, 0.2, 0.2, 0.5, 0.2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const n = new Float32Array(pos.length);
  for (let i = 0; i < n.length; i += 3) n[i + 1] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

// ---------- matériau avec balancement au vent ----------
export function createVegMaterial(shared) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime;
    sh.uniforms.uWind = shared.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec3 uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        float hgt = max(transformed.y, 0.0);
        vec3 ip = instanceMatrix[3].xyz;
        float ph = ip.x * 0.071 + ip.z * 0.053;
        float sway = (sin(uTime * 1.25 + ph) * 0.010 + sin(uTime * 2.9 + ph * 1.7) * 0.004) * hgt * (0.3 + uWind.z);
        transformed.x += sway * (0.6 + uWind.x);
        transformed.z += sway * (0.6 + uWind.y);
        #endif`);
  };
  mat.customProgramCacheKey = () => 'veg-v1';
  return mat;
}

const TILE = 128;

export function buildVegetation(hole, shared, quality) {
  const group = new THREE.Group();
  const rnd = mulberry32(hole.course.seed * 17 + hole.index);
  const mat = createVegMaterial(shared);
  const t = hole.t;
  const geoCache = {};
  const geoFor = (kind, detail) => {
    let key = kind;
    const k = kind + '|' + detail;
    if (!geoCache[k]) geoCache[k] = BUILDERS[key](mulberry32(kind.length * 31 + detail), detail);
    return geoCache[k];
  };
  // liste visible (arbres du trou + décor lointain)
  const visible = hole.trees.filter((tr) => !tr.invisible);
  const scenery = buildScenery(hole, rnd, quality);
  const all = visible.concat(scenery);
  const keep = quality.trees;
  const buckets = new Map();
  for (const tr of all) {
    if (keep < 1 && rnd() > keep && tr.scenery) continue;
    let kind = tr.kind;
    if (kind === 'maple') kind = tr.tint < 0.4 ? 'maple_o' : tr.tint < 0.72 ? 'maple_r' : 'maple_y';
    if (kind === 'birch' && t.decor.leaves) kind = 'birch_y';
    const detail = tr.scenery || hole.sample(hole.dPath, tr.x, tr.z) > t.ob + 10 ? 0 : 1;
    const tile = Math.floor(tr.x / TILE) + ',' + Math.floor(tr.z / TILE);
    const key = kind + '|' + detail + '|' + tile;
    if (!buckets.has(key)) buckets.set(key, { kind, detail, list: [] });
    buckets.get(key).list.push(tr);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  for (const { kind, detail, list } of buckets.values()) {
    const geo = geoFor(kind, detail);
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((tr, i) => {
      q.setFromAxisAngle(up, tr.rot);
      s.setScalar(tr.sc);
      p.set(tr.x, tr.gy - 0.15 * tr.sc, tr.z);
      m4.compose(p, q, s);
      im.setMatrixAt(i, m4);
      const v = 0.86 + 0.28 * tr.tint;
      col.setRGB(v, v, v * (0.95 + 0.1 * tr.tint));
      im.setColorAt(i, col);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = true;
    im.receiveShadow = true;
    group.add(im);
  }
  // rochers
  if (hole.rocks.length) {
    const rg = rockGeo(rnd, t.col.rock);
    const im = new THREE.InstancedMesh(rg, mat, hole.rocks.length);
    hole.rocks.forEach((r, i) => {
      q.setFromAxisAngle(up, r.rot);
      s.set(r.r, r.r * (0.8 + (r.seed % 7) / 14), r.r);
      p.set(r.x, r.gy - 0.15 * r.r, r.z);
      m4.compose(p, q, s);
      im.setMatrixAt(i, m4);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  }
  // touffes d'herbe et fleurs près du jeu
  addGroundDecor(hole, group, mat, rnd, quality);
  return group;
}

function buildScenery(hole, rnd, quality) {
  const t = hole.t;
  const out = [];
  if (!t.trees.scenery || t.trees.density <= 0.05) return out;
  const N = new Simplex2(hole.course.seed * 3 + 5);
  const kinds = t.trees.kinds.filter((k) => !['bush', 'gorse', 'shrub', 'tbush'].includes(k[0]));
  if (!kinds.length) return out;
  const names = kinds.map((k) => k[0]), wts = kinds.map((k) => k[1]);
  const pick = () => {
    let r = rnd() * wts.reduce((a, b) => a + b, 0);
    for (let i = 0; i < names.length; i++) { r -= wts[i]; if (r <= 0) return names[i]; }
    return names[0];
  };
  const pad = 320;
  const sp = 13;
  const max = Math.round(2600 * quality.trees);
  const dens = Math.min(1, t.trees.density * t.trees.scenery);
  for (let z = hole.z0 - pad; z < hole.z1 + pad && out.length < max; z += sp) {
    for (let x = hole.x0 - pad; x < hole.x1 + pad && out.length < max; x += sp) {
      if (x > hole.x0 - 4 && x < hole.x1 + 4 && z > hole.z0 - 4 && z < hole.z1 + 4) continue;
      const jx = x + (rnd() - 0.5) * sp * 0.9, jz = z + (rnd() - 0.5) * sp * 0.9;
      const cl = N.noise(jx / 90, jz / 90);
      if (rnd() > dens * (0.35 + 0.65 * Math.max(0, cl + 0.3))) continue;
      const gy = hole.baseHeight(jx, jz, 0);
      if (hole.coast && gy < 1.5) continue;
      if (gy > 700) continue;
      const e = 3;
      const sl = Math.abs(hole.baseHeight(jx + e, jz, 0) - hole.baseHeight(jx - e, jz, 0)) / (2 * e);
      if (sl > 0.7) continue;
      const tr = makeTree(pick(), jx, jz, gy, 0.8 + rnd() * 0.6, { float: (a, b) => a + (b - a) * rnd() });
      tr.scenery = true;
      out.push(tr);
    }
  }
  return out;
}

function addGroundDecor(hole, group, mat, rnd, quality) {
  const t = hole.t;
  const nT = Math.round(3200 * (t.decor.tufts || 0) * quality.tufts);
  const nF = Math.round(1400 * (t.decor.flowers || 0) * quality.tufts);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const place = (n, test) => {
    const pts = [];
    let tries = 0;
    while (pts.length < n && tries < n * 6) {
      tries++;
      const sAx = rnd() * (hole.len + 40) - 20;
      const pp = hole.pathAt(sAx);
      const lat = (rnd() - 0.5) * 2 * (hole.t.ob * 0.8);
      const x = pp.x - Math.cos(pp.h) * lat, z = pp.z + Math.sin(pp.h) * lat;
      if (!hole.inBounds(x, z)) continue;
      if (!test(x, z)) continue;
      pts.push([x, z]);
    }
    return pts;
  };
  const okGround = (x, z) =>
    hole.sample(hole.dFair, x, z) > 1.8 && hole.sample(hole.dGreen, x, z) > 2.2 && hole.sample(hole.dSand, x, z) > 0.8 &&
    hole.sample(hole.dWater, x, z) > 0.8 && hole.teeSDF(x, z) > 1;
  if (nT > 0) {
    const base = '#' + new THREE.Color(t.col.rough).multiplyScalar(0.72).getHexString();
    const tip = '#' + new THREE.Color(t.col.rough).multiplyScalar(1.18).getHexString();
    const tg = tuftGeo(rnd, base, tip);
    const pts = place(nT, okGround);
    const im = new THREE.InstancedMesh(tg, mat, pts.length);
    const c = new THREE.Color();
    pts.forEach(([x, z], i) => {
      q.setFromAxisAngle(up, rnd() * 6.28);
      s.setScalar(0.55 + rnd() * 0.6);
      p.set(x, hole.heightAt(x, z) - 0.02, z);
      m4.compose(p, q, s);
      im.setMatrixAt(i, m4);
      const v = 0.85 + rnd() * 0.3;
      im.setColorAt(i, c.setRGB(v, v, v));
    });
    im.computeBoundingSphere();
    group.add(im);
  }
  if (nF > 0) {
    const fg = flowerGeo();
    const pts = place(nF, (x, z) => okGround(x, z) && hole.sample(hole.dFair, x, z) > 4);
    const im = new THREE.InstancedMesh(fg, mat, pts.length);
    const palette = hole.course.id === 'sakura' ? ['#f7b7d2', '#ffffff', '#e590c0'] : hole.course.id === 'lagon' || hole.course.id === 'volcan' ? ['#ff5c8a', '#ffd23f', '#ff8c42'] : ['#ffffff', '#ffe066', '#c77dff', '#ff6b6b'];
    const c = new THREE.Color();
    pts.forEach(([x, z], i) => {
      q.setFromAxisAngle(up, rnd() * 6.28);
      s.setScalar(0.8 + rnd() * 0.8);
      p.set(x, hole.heightAt(x, z) - 0.01, z);
      m4.compose(p, q, s);
      im.setMatrixAt(i, m4);
      im.setColorAt(i, c.set(palette[Math.floor(rnd() * palette.length)]));
    });
    im.computeBoundingSphere();
    group.add(im);
  }
}
