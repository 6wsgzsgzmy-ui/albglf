// Ciel procédural : dégradé, soleil, halo et nuages animés.
import * as THREE from 'three';

const vert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const frag = /* glsl */ `
uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGround;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uClouds; uniform float uTime;
uniform vec3 uCloudCol; uniform vec3 uCloudShade;
varying vec3 vDir;
float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float nn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * nn(p); p = p * 2.07 + vec2(3.1, 1.7); a *= 0.5; }
  return s;
}
void main() {
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(max(y, 0.0), 0.5));
  col = mix(col, uGround, smoothstep(0.0, -0.2, y));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (pow(sd, 1200.0) * 8.0 + pow(sd, 32.0) * 0.18 + pow(sd, 5.0) * 0.07);
  if (y > -0.02 && uClouds > 0.0) {
    vec2 uv = d.xz / (max(y, 0.0) + 0.09) * 0.9 + vec2(uTime * 0.0035, uTime * 0.0012);
    float c = fbm(uv * 1.1);
    float cov = smoothstep(1.02 - uClouds * 0.62, 1.32 - uClouds * 0.62, c + 0.25);
    float fade = smoothstep(-0.02, 0.16, y);
    float lit = smoothstep(0.25, 0.85, fbm(uv * 1.1 + uSunDir.xz * 0.12));
    vec3 cc = mix(uCloudShade, uCloudCol, lit) + uSunCol * pow(sd, 8.0) * 0.35;
    col = mix(col, cc, cov * fade * 0.94);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky() {
  const uniforms = {
    uZenith: { value: new THREE.Color('#3b7fd9') },
    uHorizon: { value: new THREE.Color('#c4e3f6') },
    uGround: { value: new THREE.Color('#9fb7a0') },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Color('#fff3dd') },
    uClouds: { value: 0.4 },
    uTime: { value: 0 },
    uCloudCol: { value: new THREE.Color('#ffffff') },
    uCloudShade: { value: new THREE.Color('#b8c4d2') },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return {
    mesh,
    uniforms,
    setTheme(sky, sunDir) {
      uniforms.uZenith.value.set(sky.zenith);
      uniforms.uHorizon.value.set(sky.horizon);
      uniforms.uGround.value.set(sky.horizon).lerp(new THREE.Color(sky.hemiGround), 0.35);
      uniforms.uSunDir.value.copy(sunDir);
      uniforms.uSunCol.value.set(sky.sunColor);
      uniforms.uClouds.value = sky.clouds;
      const shade = new THREE.Color(sky.horizon).lerp(new THREE.Color(sky.zenith), 0.35).multiplyScalar(0.92);
      uniforms.uCloudShade.value.copy(shade);
      uniforms.uCloudCol.value.set('#ffffff').lerp(new THREE.Color(sky.sunColor), 0.25);
    },
    update(t) {
      uniforms.uTime.value = t;
    },
  };
}
