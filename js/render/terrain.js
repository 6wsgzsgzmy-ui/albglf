// Terrain : maillage fin (1 m) du trou + décor lointain, matériau procédural (tontes, sable, green…)
import * as THREE from 'three';

const CHUNK = 64;

export function buildLayoutTextures(hole) {
  const { nx, nz } = hole;
  const a = new Uint8Array(nx * nz * 4);
  const b = new Uint8Array(nx * nz * 4);
  const enc = (v, lo, range) => {
    const q = Math.round(((v - lo) / range) * 255);
    return q < 0 ? 0 : q > 255 ? 255 : q;
  };
  for (let j = 0; j < nz; j++) {
    const z = hole.z0 + j * hole.cell;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i, o = k * 4;
      const x = hole.x0 + i * hole.cell;
      const dT = hole.teeSDF(x, z);
      a[o] = enc(hole.dFair[k], -20, 64);
      a[o + 1] = enc(hole.dGreen[k], -16, 32);
      a[o + 2] = enc(hole.dSand[k], -8, 32);
      a[o + 3] = enc(hole.dWater[k], -24, 64);
      b[o] = enc(hole.dRough[k], -20, 64);
      b[o + 1] = enc(hole.dPath[k] - hole.t.ob, -32, 64);
      b[o + 2] = enc(dT, -8, 32);
      b[o + 3] = 255;
    }
  }
  const mk = (data) => {
    const t = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { tex1: mk(a), tex2: mk(b) };
}

export const TERRAIN_GLSL_HEAD = /* glsl */ `
uniform sampler2D uLayout; uniform sampler2D uLayout2;
uniform vec2 uLOrigin; uniform vec2 uLSize; uniform float uLCell;
uniform vec3 cFair1; uniform vec3 cFair2; uniform vec3 cGreen1; uniform vec3 cGreen2; uniform vec3 cFringe;
uniform vec3 cRough; uniform vec3 cDeep; uniform vec3 cSand; uniform vec3 cSandDark; uniform vec3 cBed;
uniform vec3 cRock; uniform vec3 cDirt; uniform vec3 cSnow; uniform vec3 cBeach;
uniform float uStripeAng; uniform float uSnowLine; uniform float uRockSlope; uniform float uCoast; uniform float uLeaves;
varying vec3 vWPos; varying vec3 vWNrm;
float th1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(th1(i), th1(i + vec2(1, 0)), f.x), mix(th1(i + vec2(0, 1)), th1(i + vec2(1, 1)), f.x), f.y);
}
float tfbm(vec2 p) { return tn(p) * 0.5 + tn(p * 2.03 + 1.7) * 0.25 + tn(p * 4.1 + 3.1) * 0.125 + tn(p * 8.3 + 7.3) * 0.0625; }
vec4 lay1(vec2 xz) {
  vec2 g = (xz - uLOrigin) / uLCell;
  if (g.x < 0.0 || g.y < 0.0 || g.x > uLSize.x - 1.0 || g.y > uLSize.y - 1.0) return vec4(44.0, 16.0, 24.0, 40.0);
  vec4 t = texture2D(uLayout, (g + 0.5) / uLSize);
  return vec4(t.r * 64.0 - 20.0, t.g * 32.0 - 16.0, t.b * 32.0 - 8.0, t.a * 64.0 - 24.0);
}
vec4 lay2(vec2 xz) {
  vec2 g = (xz - uLOrigin) / uLCell;
  if (g.x < 0.0 || g.y < 0.0 || g.x > uLSize.x - 1.0 || g.y > uLSize.y - 1.0) return vec4(44.0, 32.0, 24.0, 1.0);
  vec4 t = texture2D(uLayout2, (g + 0.5) / uLSize);
  return vec4(t.r * 64.0 - 20.0, t.g * 64.0 - 32.0, t.b * 32.0 - 8.0, 1.0);
}
`;

const COLOR_GLSL = /* glsl */ `
  vec2 p = vWPos.xz;
  vec4 L = lay1(p);
  vec4 L2 = lay2(p);
  float dF = min(L.x, L2.z);
  float dG = L.y, dS = L.z, dW = L.w, dR = L2.x;
  float camD = length(vWPos - cameraPosition);
  float fade = clamp(camD / 140.0, 0.0, 1.0);
  float n1 = tfbm(p * 0.33);
  float n3 = tn(p * 0.035);
  float grain = mix(tn(p * 3.3), 0.5, fade);
  float grain2 = mix(tn(p * 9.0), 0.5, clamp(camD / 40.0, 0.0, 1.0));
  vec3 col = cDeep * (0.82 + 0.34 * n1 + 0.12 * (grain - 0.5));
  // rough
  float wR = 1.0 - smoothstep(-1.2, 1.2, dR);
  vec3 rough = cRough * (0.88 + 0.22 * n1 + 0.14 * (grain - 0.5) + 0.06 * (grain2 - 0.5));
  col = mix(col, rough, wR);
  // premier « cut » autour du fairway
  float aaF = max(fwidth(dF), 0.05) * 1.3;
  float wFC = 1.0 - smoothstep(1.4 - aaF, 1.4 + aaF, dF);
  col = mix(col, mix(cRough, cFair2, 0.5) * (0.95 + 0.1 * n1), wFC);
  // fairway tondu en bandes
  float wF = 1.0 - smoothstep(-aaF, aaF, dF);
  float ca = cos(uStripeAng), sa = sin(uStripeAng);
  float u = p.x * sa + p.y * ca;
  float v = p.x * ca - p.y * sa;
  float stripe = smoothstep(-0.18, 0.18, sin(u * 0.3927));
  vec3 fair = mix(cFair1, cFair2, stripe) * (0.95 + 0.08 * n1 + 0.05 * (grain - 0.5) + 0.04 * (grain2 - 0.5));
  col = mix(col, fair, wF);
  // avant-green et green
  float aaG = max(fwidth(dG), 0.03) * 1.3;
  float wFr = 1.0 - smoothstep(1.1 - aaG, 1.1 + aaG, dG);
  col = mix(col, cFringe * (0.96 + 0.06 * n1 + 0.04 * (grain2 - 0.5)), wFr);
  float wG = 1.0 - smoothstep(-aaG, aaG, dG);
  float gs1 = smoothstep(-0.25, 0.25, sin(u * 1.1));
  float gs2 = smoothstep(-0.25, 0.25, sin(v * 1.1));
  vec3 grn = mix(cGreen1, cGreen2, gs1 * 0.55 + gs2 * 0.45) * (0.98 + 0.03 * n1 + 0.03 * (grain2 - 0.5));
  col = mix(col, grn, wG);
  // sable
  float aaS = max(fwidth(dS), 0.03) * 1.3;
  float wS = 1.0 - smoothstep(-aaS, aaS, dS);
  float rake = 0.5 + 0.5 * sin(v * 9.0 + tn(p * 0.5) * 3.0);
  vec3 snd = mix(cSandDark, cSand, smoothstep(-0.1, -1.4, dS)) * (0.92 + 0.1 * grain + 0.05 * n1 + 0.04 * rake * (1.0 - fade));
  col = mix(col, snd, wS);
  // plage / rivage marin
  float beach = uCoast * smoothstep(1.6, 0.6, vWPos.y) * (1.0 - wF) * (1.0 - wG);
  col = mix(col, cBeach * (0.9 + 0.15 * grain), beach);
  // fond de l'eau
  float wW = 1.0 - smoothstep(-0.4, 0.5, dW);
  float under = uCoast * smoothstep(-0.2, -1.2, vWPos.y);
  col = mix(col, cBed * (0.85 + 0.2 * n1), max(wW, under));
  // pentes raides → roche
  float slope = 1.0 - vWNrm.y;
  float rockW = smoothstep(uRockSlope, uRockSlope + 0.12, slope + (n1 - 0.5) * 0.12) * (1.0 - wF) * (1.0 - wG) * (1.0 - wS);
  col = mix(col, cRock * (0.75 + 0.45 * n1 + 0.1 * (grain - 0.5)), rockW);
  // neige en altitude
  float snowW = smoothstep(uSnowLine, uSnowLine + 60.0, vWPos.y + (n3 - 0.5) * 90.0) * smoothstep(0.3, 0.55, vWNrm.y + 0.1 * n1);
  col = mix(col, cSnow, snowW);
  // feuilles mortes
  if (uLeaves > 0.0) {
    float lf = smoothstep(0.66, 0.82, tn(p * 4.2 + 4.0)) * (1.0 - wF) * (1.0 - wG) * (1.0 - wS) * (1.0 - fade) * smoothstep(0.2, 0.7, tn(p * 0.12));
    vec3 lc = mix(vec3(0.75, 0.22, 0.04), vec3(0.95, 0.62, 0.08), tn(p * 0.8));
    col = mix(col, lc, lf * 0.42 * uLeaves);
  }
  col *= 0.93 + 0.14 * n3;
  diffuseColor.rgb = col;
  float tRough = mix(0.96, 0.82, max(wF, wG));
`;

export function createTerrainMaterial(hole, tex) {
  const t = hole.t;
  const C = (k) => new THREE.Color(t.col[k]);
  const uniforms = {
    uLayout: { value: tex.tex1 },
    uLayout2: { value: tex.tex2 },
    uLOrigin: { value: new THREE.Vector2(hole.x0, hole.z0) },
    uLSize: { value: new THREE.Vector2(hole.nx, hole.nz) },
    uLCell: { value: hole.cell },
    cFair1: { value: C('fair1') }, cFair2: { value: C('fair2') },
    cGreen1: { value: C('green1') }, cGreen2: { value: C('green2') }, cFringe: { value: C('fringe') },
    cRough: { value: C('rough') }, cDeep: { value: C('deep') },
    cSand: { value: C('sand') }, cSandDark: { value: C('sandDark') }, cBed: { value: C('bed') },
    cRock: { value: C('rock') }, cDirt: { value: C('dirt') }, cSnow: { value: C('snow') },
    cBeach: { value: t.backdrop === 'volcano' || t.backdrop === 'fjord' ? C('rock') : C('sand') },
    uStripeAng: { value: hole.pathAt(0).h },
    uSnowLine: { value: t.backdrop === 'alps' ? 250 : t.backdrop === 'fjord' ? 280 : 5000 },
    uRockSlope: { value: t.backdrop === 'mesas' ? 0.22 : t.backdrop === 'alps' || t.backdrop === 'fjord' ? 0.3 : 0.42 },
    uCoast: { value: t.coast ? 1 : 0 },
    uLeaves: { value: t.decor.leaves || 0 },
  };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + TERRAIN_GLSL_HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + COLOR_GLSL)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = tRough;');
  };
  mat.customProgramCacheKey = () => 'terrain-v1';
  mat.userData.uniforms = uniforms;
  return mat;
}

function gridNormal(H, nx, nz, i, j, cell, out, o) {
  const il = i > 0 ? i - 1 : i, ir = i < nx - 1 ? i + 1 : i;
  const jl = j > 0 ? j - 1 : j, jr = j < nz - 1 ? j + 1 : j;
  const hx = (H[j * nx + ir] - H[j * nx + il]) / ((ir - il) * cell);
  const hz = (H[jr * nx + i] - H[jl * nx + i]) / ((jr - jl) * cell);
  const l = Math.sqrt(hx * hx + 1 + hz * hz);
  out[o] = -hx / l; out[o + 1] = 1 / l; out[o + 2] = -hz / l;
}

export function buildTerrain(hole, material) {
  const group = new THREE.Group();
  const { nx, nz, H, cell, x0, z0 } = hole;
  const ob = hole.t.ob;
  for (let cj = 0; cj < nz - 1; cj += CHUNK) {
    for (let ci = 0; ci < nx - 1; ci += CHUNK) {
      const i1 = Math.min(ci + CHUNK, nx - 1), j1 = Math.min(cj + CHUNK, nz - 1);
      // niveau de détail : 1 m dans le couloir de jeu, 2 à 4 m dans le décor hors-limites
      let minDP = 1e9;
      for (let j = cj; j <= j1; j += 2) for (let i = ci; i <= i1; i += 2) minDP = Math.min(minDP, hole.dPath[j * nx + i]);
      const step = minDP > ob + 35 ? 4 : minDP > ob + 8 ? 2 : 1;
      const cols = [], rows = [];
      for (let i = ci; i < i1; i += step) cols.push(i);
      cols.push(i1);
      for (let j = cj; j < j1; j += step) rows.push(j);
      rows.push(j1);
      const w = cols.length, h = rows.length;
      const pos = new Float32Array(w * h * 3);
      const nor = new Float32Array(w * h * 3);
      let o = 0;
      for (const j of rows) {
        for (const i of cols) {
          pos[o] = x0 + i * cell; pos[o + 1] = H[j * nx + i]; pos[o + 2] = z0 + j * cell;
          gridNormal(H, nx, nz, i, j, cell, nor, o);
          o += 3;
        }
      }
      const idx = [];
      for (let j = 0; j < h - 1; j++) {
        for (let i = 0; i < w - 1; i++) {
          const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      }
      // jupe autour des blocs simplifiés (évite les fissures entre niveaux de détail)
      if (step > 1) {
        const ring = [];
        for (let i = 0; i < w; i++) ring.push(i);
        for (let j = 1; j < h; j++) ring.push(j * w + w - 1);
        for (let i = w - 2; i >= 0; i--) ring.push((h - 1) * w + i);
        for (let j = h - 2; j > 0; j--) ring.push(j * w);
        ring.push(0);
        const base = pos.length / 3;
        const extra = new Float32Array(ring.length * 3), extraN = new Float32Array(ring.length * 3);
        ring.forEach((v, k) => {
          extra[k * 3] = pos[v * 3]; extra[k * 3 + 1] = pos[v * 3 + 1] - 1.5; extra[k * 3 + 2] = pos[v * 3 + 2];
          extraN[k * 3] = nor[v * 3]; extraN[k * 3 + 1] = nor[v * 3 + 1]; extraN[k * 3 + 2] = nor[v * 3 + 2];
        });
        for (let k = 0; k < ring.length - 1; k++) {
          const a = ring[k], b = ring[k + 1], c = base + k, d = base + k + 1;
          idx.push(a, c, b, b, c, d, a, b, c, b, d, c);
        }
        const p2 = new Float32Array(pos.length + extra.length); p2.set(pos); p2.set(extra, pos.length);
        const n2 = new Float32Array(nor.length + extraN.length); n2.set(nor); n2.set(extraN, nor.length);
        var fpos = p2, fnor = n2;
      } else { var fpos = pos, fnor = nor; }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(fnor, 3));
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, material);
      m.receiveShadow = true;
      group.add(m);
    }
  }
  // jupe (masque les fissures avec le décor lointain)
  const per = [];
  for (let i = 0; i < nx; i++) per.push([i, 0]);
  for (let j = 1; j < nz; j++) per.push([nx - 1, j]);
  for (let i = nx - 2; i >= 0; i--) per.push([i, nz - 1]);
  for (let j = nz - 2; j >= 0; j--) per.push([0, j]);
  const sp = new Float32Array(per.length * 2 * 3), sn = new Float32Array(per.length * 2 * 3);
  per.forEach(([i, j], q) => {
    const x = x0 + i * cell, z = z0 + j * cell, y = H[j * nx + i];
    sp.set([x, y, z, x, y - 10, z], q * 6);
    sn.set([0, 1, 0, 0, 1, 0], q * 6);
  });
  const si = [];
  for (let q = 0; q < per.length - 1; q++) {
    const a = q * 2, b = a + 1, c = a + 2, d = a + 3;
    si.push(a, b, c, c, b, d, a, c, b, c, d, b);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('normal', new THREE.BufferAttribute(sn, 3));
  sg.setIndex(si);
  group.add(new THREE.Mesh(sg, material));
  return group;
}

export function buildOuterTerrain(hole, material) {
  const big = ['alps', 'fjord', 'volcano', 'tropic', 'mesas'].includes(hole.t.backdrop);
  const extent = big ? 3200 : 2000;
  const step = big ? 32 : 16;
  const cx = Math.round(hole.center.x / step) * step, cz = Math.round(hole.center.z / step) * step;
  const n = Math.round((extent * 2) / step) + 1;
  const ox = cx - extent, oz = cz - extent;
  const fx0 = hole.x0, fz0 = hole.z0, fx1 = hole.x0 + (hole.nx - 1) * hole.cell, fz1 = hole.z0 + (hole.nz - 1) * hole.cell;
  const pos = new Float32Array(n * n * 3);
  const nor = new Float32Array(n * n * 3);
  const inside = new Uint8Array(n * n);
  const hs = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = ox + i * step, z = oz + j * step;
      const k = j * n + i;
      const inF = x > fx0 && x < fx1 && z > fz0 && z < fz1;
      inside[k] = inF ? 1 : 0;
      hs[k] = inF ? hole.heightAt(x, z) - 1.5 : hole.baseHeight(x, z, 0);
      pos[k * 3] = x; pos[k * 3 + 1] = hs[k]; pos[k * 3 + 2] = z;
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const il = Math.max(0, i - 1), ir = Math.min(n - 1, i + 1), jl = Math.max(0, j - 1), jr = Math.min(n - 1, j + 1);
      const hx = (hs[j * n + ir] - hs[j * n + il]) / ((ir - il) * step);
      const hz = (hs[jr * n + i] - hs[jl * n + i]) / ((jr - jl) * step);
      const l = Math.sqrt(hx * hx + 1 + hz * hz);
      nor[k * 3] = -hx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = -hz / l;
    }
  }
  const idx = [];
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      if (inside[a] && inside[b] && inside[c] && inside[d]) continue;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}
