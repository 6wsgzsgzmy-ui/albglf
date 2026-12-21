// Eau animée : lacs, mares, ruisseaux, green en île et mer.
import * as THREE from 'three';

const vert = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const frag = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uSkyH; uniform vec3 uSkyZ;
uniform vec3 uDeep; uniform vec3 uShallow; uniform float uOpacity; uniform float uWind;
uniform sampler2D uLayout; uniform vec2 uLOrigin; uniform vec2 uLSize; uniform float uLCell; uniform float uFlow;
varying vec3 vW;
float wh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = vW.xz;
  float t = uTime;
  vec2 g = vec2(0.0);
  float camDist = length(cameraPosition - vW);
  float hf = 1.0 - smoothstep(35.0, 220.0, camDist);
  float mf = 1.0 - smoothstep(250.0, 900.0, camDist) * 0.85;
  // somme de vagues (dérivées analytiques), atténuées au loin pour éviter le moiré
  vec2 d1 = normalize(vec2(0.8, 0.6)); float k1 = 0.55; float a1 = 0.035 * (0.5 + uWind);
  vec2 d2 = normalize(vec2(-0.4, 0.9)); float k2 = 1.3; float a2 = 0.018 * (0.5 + uWind);
  vec2 d3 = normalize(vec2(0.95, -0.3)); float k3 = 3.1; float a3 = 0.008;
  vec2 d4 = normalize(vec2(-0.7, -0.7)); float k4 = 6.7; float a4 = 0.004;
  g += d1 * k1 * a1 * cos(dot(p, d1) * k1 + t * 1.1) * mf;
  g += d2 * k2 * a2 * cos(dot(p, d2) * k2 + t * 1.7) * mf;
  g += d3 * k3 * a3 * cos(dot(p, d3) * k3 + t * 2.6) * hf;
  g += d4 * k4 * a4 * cos(dot(p, d4) * k4 + t * 3.9) * hf;
  vec2 q = p * 0.9 + vec2(t * 0.25 * uFlow, t * 0.07);
  g += (vec2(wn(q + 0.1), wn(q * 1.3 + 5.2)) - 0.5) * 0.06 * hf;
  vec2 q2 = p * 0.05 + vec2(t * 0.01, 0.0);
  g += (vec2(wn(q2), wn(q2 + 7.7)) - 0.5) * 0.05 * (1.0 - hf);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 V = normalize(cameraPosition - vW);
  float ndv = max(dot(n, V), 0.0);
  float fres = 0.03 + 0.97 * pow(1.0 - ndv, 5.0);
  vec3 R = reflect(-V, n);
  vec3 sky = mix(uSkyH, uSkyZ, pow(clamp(R.y, 0.0, 1.0), 0.55));
  float spec = pow(max(dot(R, uSunDir), 0.0), 260.0) * 5.0 + pow(max(dot(R, uSunDir), 0.0), 30.0) * 0.12;
  // profondeur depuis la rive
  float shore = 0.0;
  vec2 gg = (p - uLOrigin) / uLCell;
  if (gg.x >= 0.0 && gg.y >= 0.0 && gg.x <= uLSize.x - 1.0 && gg.y <= uLSize.y - 1.0) {
    float dW = texture2D(uLayout, (gg + 0.5) / uLSize).a * 64.0 - 24.0;
    shore = smoothstep(-7.0, 0.3, dW);
  }
  vec3 base = mix(uDeep, uShallow, shore * 0.85);
  vec3 col = mix(base, sky, fres * 0.72) + uSunCol * spec;
  float foam = smoothstep(-1.1, -0.15, -abs(shore - 0.97) * 30.0 + wn(p * 2.0 + t * 0.4) * 0.6) * shore;
  col = mix(col, vec3(0.95), foam * 0.35);
  float alpha = mix(uOpacity, 1.0, fres) * mix(1.0, 0.75, shore);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function createWaterMaterial(theme, sunDir, layoutTex, hole, opts = {}) {
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone() },
      uSunCol: { value: new THREE.Color(theme.sky.sunColor) },
      uSkyH: { value: new THREE.Color(theme.sky.horizon) },
      uSkyZ: { value: new THREE.Color(theme.sky.zenith) },
      uDeep: { value: new THREE.Color(theme.col.waterDeep) },
      uShallow: { value: new THREE.Color(theme.col.waterShallow) },
      uOpacity: { value: opts.opacity ?? 0.86 },
      uWind: { value: 0.5 },
      uFlow: { value: opts.flow ?? 0 },
      uLayout: { value: layoutTex },
      uLOrigin: { value: new THREE.Vector2(hole.x0, hole.z0) },
      uLSize: { value: new THREE.Vector2(hole.nx, hole.nz) },
      uLCell: { value: hole.cell },
    },
  ]);
  uniforms.uLayout.value = layoutTex;
  return new THREE.ShaderMaterial({
    uniforms, vertexShader: vert, fragmentShader: frag,
    transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
  });
}

// Disque d'eau épousant la forme du plan d'eau (forme étoilée autour de son centre)
function blobMesh(w, sdf, level) {
  const N = 72;
  const pos = [w.x, level, w.z];
  const maxR = Math.max(w.a, w.b) * 1.8 + 4;
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * Math.PI * 2;
    const dx = Math.sin(a), dz = Math.cos(a);
    let lo = 0, hi = maxR;
    for (let it = 0; it < 20; it++) {
      const m = (lo + hi) / 2;
      if (sdf(w.x + dx * m, w.z + dz * m) < 0.9) lo = m; else hi = m;
    }
    pos.push(w.x + dx * lo, level, w.z + dz * lo);
  }
  const idx = [];
  for (let k = 1; k <= N; k++) idx.push(0, k, k + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export function buildWater(hole, mats) {
  const group = new THREE.Group();
  for (const w of hole.waters) {
    if (w.kind === 'lake' || (w.kind === 'cove' && !hole.coast)) {
      const g = blobMesh(w, (x, z) => hole.sample(hole.dWater, x, z), w.level + 0.02);
      group.add(new THREE.Mesh(g, mats.still));
    } else if (w.kind === 'island') {
      const g0 = hole.green;
      const N = 96;
      const pos = [], idx = [];
      for (let k = 0; k <= N; k++) {
        const a = (k / N) * Math.PI * 2;
        const e = g0.edge(a);
        const r0 = e + w.rin - 1.0, r1 = e + w.rout + 1.0;
        pos.push(g0.x + Math.sin(a) * r0, w.level + 0.02, g0.z + Math.cos(a) * r0);
        pos.push(g0.x + Math.sin(a) * r1, w.level + 0.02, g0.z + Math.cos(a) * r1);
      }
      for (let k = 0; k < N; k++) {
        const a = k * 2;
        idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      group.add(new THREE.Mesh(g, mats.still));
    } else if (w.kind === 'creek') {
      const pts = w.pts;
      const pos = [], idx = [];
      for (let k = 0; k < pts.length; k++) {
        const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
        let tx = b.x - a.x, tz = b.z - a.z;
        const l = Math.hypot(tx, tz) || 1;
        tx /= l; tz /= l;
        const r = w.hw + 1.0;
        const y = w.levels[k] + 0.02;
        pos.push(pts[k].x - tz * r, y, pts[k].z + tx * r);
        pos.push(pts[k].x + tz * r, y, pts[k].z - tx * r);
      }
      for (let k = 0; k < pts.length - 1; k++) {
        const a = k * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      group.add(new THREE.Mesh(g, mats.flow));
    }
  }
  if (hole.coast) {
    const g = new THREE.PlaneGeometry(12000, 12000, 1, 1);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, mats.sea);
    m.position.set(hole.center.x, 0, hole.center.z);
    m.renderOrder = 1;
    group.add(m);
  }
  return group;
}
