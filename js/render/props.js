// Éléments de jeu : drapeau, trou, balle, traînée, cible, aides de visée, grille de pente, repères.
import * as THREE from 'three';
import { BALL_R, CUP_R, PIN_H } from '../game/physics.js';

const tmpV = new THREE.Vector3();

export class Flag {
  constructor(color) {
    this.group = new THREE.Group();
    // mât rayé
    const pole = new THREE.CylinderGeometry(0.018, 0.018, PIN_H, 8, 8, false);
    const cols = [];
    const pp = pole.attributes.position;
    const cw = new THREE.Color('#ffffff'), cr = new THREE.Color(color);
    for (let i = 0; i < pp.count; i++) {
      const y = pp.getY(i) + PIN_H / 2;
      const band = Math.floor(y / 0.3) % 2 === 0 ? cw : cr;
      cols.push(band.r, band.g, band.b);
    }
    pole.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    pole.translate(0, PIN_H / 2, 0);
    this.pole = new THREE.Mesh(pole, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
    this.pole.castShadow = true;
    this.pin = new THREE.Group();
    this.pin.add(this.pole);
    // fanion
    const fg = new THREE.PlaneGeometry(0.6, 0.42, 12, 4);
    fg.translate(0.3, PIN_H - 0.24, 0);
    this.flagGeo = fg;
    this.flagBase = Float32Array.from(fg.attributes.position.array);
    this.flag = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.7 }));
    this.flag.castShadow = true;
    this.pin.add(this.flag);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshStandardMaterial({ color: '#ffd54a', metalness: 0.6, roughness: 0.3 }));
    ball.position.y = PIN_H + 0.02;
    this.pin.add(ball);
    this.group.add(this.pin);
    // trou + manchon blanc
    const cup = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 28), new THREE.MeshBasicMaterial({ color: '#101410' }));
    cup.rotation.x = -Math.PI / 2;
    cup.position.y = 0.004;
    const ring = new THREE.Mesh(new THREE.RingGeometry(CUP_R * 0.86, CUP_R, 28), new THREE.MeshBasicMaterial({ color: '#f4f4f4' }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.005;
    this.halo = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false }));
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.y = 0.006;
    this.cup = new THREE.Group();
    this.cup.add(cup, ring, this.halo);
    this.group.add(this.cup);
    this.windAng = 0;
    this.windSpd = 3;
  }
  place(x, y, z, normal) {
    this.group.position.set(x, y, z);
    if (normal) {
      this.cup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    }
  }
  setWind(wx, wz) {
    this.windSpd = Math.hypot(wx, wz);
    this.windAng = Math.atan2(wx, wz);
  }
  update(t, camPos, pinVisible) {
    this.pin.visible = pinVisible;
    this.halo.visible = !pinVisible;
    if (!pinVisible) {
      const d = camPos.distanceTo(this.group.position);
      this.halo.scale.setScalar(Math.max(1, d / 9));
      this.halo.material.opacity = 0.35 + 0.25 * Math.sin(t * 3);
    }
    // le fanion flotte dans le sens du vent
    this.pin.rotation.y = this.windAng - Math.PI / 2;
    const a = this.flagGeo.attributes.position;
    const b = this.flagBase;
    const amp = 0.04 + Math.min(this.windSpd, 12) * 0.01;
    for (let i = 0; i < a.count; i++) {
      const x = b[i * 3];
      a.setZ(i, Math.sin(x * 9 - t * (4 + this.windSpd * 0.6)) * amp * x * 1.6);
      a.setY(i, b[i * 3 + 1] - x * Math.max(0, 0.35 - this.windSpd * 0.04));
    }
    a.needsUpdate = true;
    this.flagGeo.computeVertexNormals();
    // agrandit le drapeau de loin pour rester visible
    const d = camPos.distanceTo(this.group.position);
    const s = Math.max(1, d / 55);
    this.pin.scale.set(s, Math.max(1, s * 0.85), s);
  }
}

export class Ball {
  constructor() {
    const tex = makeDimpleTexture();
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, 20, 14),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0, map: tex, emissive: '#2a2a2a' }),
    );
    this.mesh.castShadow = true;
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(BALL_R * 1.3, 16),
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.35, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 2;
    this.tee = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.003, 0.05, 6), new THREE.MeshStandardMaterial({ color: '#f2f2f2' }));
    this.group = new THREE.Group();
    this.group.add(this.mesh, this.shadow, this.tee);
    this.spin = 0;
  }
  setPos(x, y, z, groundY, onTee, camPos, viewH, fov) {
    this.mesh.position.set(x, y, z);
    const d = camPos.distanceTo(this.mesh.position);
    // taille minimale à l'écran (~6 px)
    const worldPerPx = (2 * d * Math.tan((fov * Math.PI) / 360)) / viewH;
    const s = Math.max(1, (6.5 * worldPerPx) / (BALL_R * 2));
    this.mesh.scale.setScalar(Math.min(s, 40));
    const hag = y - groundY;
    this.shadow.position.set(x, groundY + 0.006, z);
    this.shadow.scale.setScalar(Math.min(s, 40) * (1 + hag * 0.05));
    this.shadow.material.opacity = Math.max(0, 0.38 - hag * 0.012);
    this.tee.visible = !!onTee;
    this.tee.position.set(x, groundY + 0.01, z);
  }
}

function makeDimpleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#dcdcdc';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    g.beginPath();
    g.arc(x * 8 + (y % 2) * 4 + 2, y * 8 + 4, 1.6, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Traînée de la balle (ruban face caméra)
export class Trail {
  constructor(max = 240) {
    this.max = max;
    this.pts = [];
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 2 * 3);
    this.col = new Float32Array(max * 2 * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    const idx = [];
    for (let i = 0; i < max - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    g.setIndex(idx);
    this.geo = g;
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.color = new THREE.Color('#ffffff');
  }
  reset() { this.pts.length = 0; this.geo.setDrawRange(0, 0); }
  push(x, y, z) {
    const last = this.pts[this.pts.length - 1];
    if (last && (x - last.x) ** 2 + (y - last.y) ** 2 + (z - last.z) ** 2 < 0.04) return;
    this.pts.push({ x, y, z });
    if (this.pts.length > this.max) this.pts.shift();
  }
  update(cam, fade = 1) {
    const n = this.pts.length;
    if (n < 2) { this.geo.setDrawRange(0, 0); return; }
    const cp = cam.position;
    for (let i = 0; i < n; i++) {
      const p = this.pts[i];
      const q = this.pts[Math.min(n - 1, i + 1)], r = this.pts[Math.max(0, i - 1)];
      let tx = q.x - r.x, ty = q.y - r.y, tz = q.z - r.z;
      let vx = cp.x - p.x, vy = cp.y - p.y, vz = cp.z - p.z;
      const dist = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
      let sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx;
      const sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      const age = i / (n - 1);
      const w = (0.012 + dist * 0.0022) * (0.35 + 0.65 * age);
      sx = (sx / sl) * w; sy = (sy / sl) * w; sz = (sz / sl) * w;
      this.pos.set([p.x - sx, p.y - sy, p.z - sz, p.x + sx, p.y + sy, p.z + sz], i * 6);
      const a = Math.pow(age, 1.6) * 0.85 * fade;
      const c = this.color;
      this.col.set([c.r, c.g, c.b, a, c.r, c.g, c.b, a], i * 8);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.setDrawRange(0, (n - 1) * 6);
  }
}

// Cible au sol (anneau épousant le terrain)
export class TargetRing {
  constructor() {
    const N = 48;
    this.N = N;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array((N + 1) * 2 * 3 + 4 * 3 * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const idx = [];
    for (let i = 0; i < N; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    // croix centrale
    const base = (N + 1) * 2;
    idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    idx.push(base + 4, base + 5, base + 6, base + 6, base + 5, base + 7);
    g.setIndex(idx);
    this.geo = g;
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffe14d', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }
  place(hole, x, z, radius) {
    const N = this.N;
    const w = radius * 0.16;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const x0 = x + c * (radius - w), z0 = z + s * (radius - w);
      const x1 = x + c * (radius + w), z1 = z + s * (radius + w);
      this.pos.set([x0, hole.heightAt(x0, z0) + 0.08, z0, x1, hole.heightAt(x1, z1) + 0.08, z1], i * 6);
    }
    const b = (N + 1) * 6;
    const cw = w * 0.7, cl = radius * 0.45;
    const y = hole.heightAt(x, z) + 0.09;
    this.pos.set([x - cl, y, z - cw, x - cl, y, z + cw, x + cl, y, z - cw, x + cl, y, z + cw], b);
    this.pos.set([x - cw, y, z - cl, x + cw, y, z - cl, x - cw, y, z + cl, x + cw, y, z + cl], b + 12);
    this.geo.attributes.position.needsUpdate = true;
  }
}

// Points (trajectoire prévue, ligne de putt)
export class DotLine {
  constructor(color = '#ffffff', size = 7, max = 160) {
    this.max = max;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.alpha = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uSize: { value: size }, uScale: { value: 1 } },
      vertexShader: `attribute float alpha; varying float vA; uniform float uSize; uniform float uScale;
        void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uSize * uScale; }`,
      fragmentShader: `uniform vec3 uColor; varying float vA;
        void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; gl_FragColor = vec4(uColor, vA * smoothstep(0.5, 0.3, d)); }`,
      transparent: true, depthWrite: false,
    });
    this.mesh = new THREE.Points(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }
  set(points, fadeStart = 0.6) {
    const n = Math.min(points.length, this.max);
    for (let i = 0; i < n; i++) {
      const p = points[i];
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      const t = i / Math.max(1, n - 1);
      this.alpha[i] = t < fadeStart ? 0.95 : 0.95 * (1 - (t - fadeStart) / (1 - fadeStart));
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
    this.geo.setDrawRange(0, n);
  }
  clear() { this.geo.setDrawRange(0, 0); }
}

// Grille de pente animée sur le green
export class SlopeGrid {
  constructor() {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
      vertexShader: `attribute vec3 slope; varying float vA; varying vec3 vC; uniform float uTime; uniform float uScale;
        void main(){
          float s = length(slope.xz);
          float ph = fract(uTime * (0.35 + s * 12.0) + slope.y);
          vec3 p = position + vec3(slope.x, 0.0, slope.z) / max(s, 1e-4) * (ph - 0.5) * 0.7 * min(1.0, s * 40.0);
          vA = sin(ph * 3.14159) * 0.8;
          float k = clamp((s - 0.004) / 0.036, 0.0, 1.0);
          vC = mix(mix(vec3(0.3, 0.75, 1.0), vec3(1.0, 0.95, 0.3), smoothstep(0.0, 0.5, k)), vec3(1.0, 0.25, 0.15), smoothstep(0.5, 1.0, k));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (2.2 + 1.6 * k) * uScale * clamp(30.0 / -mv.z, 0.6, 2.0);
        }`,
      fragmentShader: `varying float vA; varying vec3 vC;
        void main(){ vec2 c = gl_PointCoord - 0.5; if (length(c) > 0.5) discard; gl_FragColor = vec4(vC, vA); }`,
      transparent: true, depthWrite: false,
    });
    this.geo = new THREE.BufferGeometry();
    this.mesh = new THREE.Points(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }
  build(hole) {
    const g = hole.green;
    const pts = [], sl = [];
    const R = Math.max(g.a, g.b) + 4;
    const n = { x: 0, y: 1, z: 0 };
    for (let z = g.z - R; z <= g.z + R; z += 1.0) {
      for (let x = g.x - R; x <= g.x + R; x += 1.0) {
        if (hole.sample(hole.dGreen, x, z) > 1.0) continue;
        hole.normalAt(x, z, n);
        pts.push(x, hole.heightAt(x, z) + 0.03, z);
        // direction de descente (vers le bas de la pente)
        sl.push(n.x / n.y, Math.random(), n.z / n.y);
      }
    }
    this.geo.dispose();
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.geo.setAttribute('slope', new THREE.Float32BufferAttribute(sl, 3));
    this.mesh.geometry = this.geo;
  }
}

// Marques de départ et piquets de hors-limites
export function buildMarkers(hole, color = '#ffffff') {
  const group = new THREE.Group();
  const T = hole.tee;
  const rx = -Math.cos(T.h), rz = Math.sin(T.h);
  const fx = Math.sin(T.h), fz = Math.cos(T.h);
  const mg = new THREE.CylinderGeometry(0.07, 0.09, 0.16, 10);
  const mm = new THREE.MeshStandardMaterial({ color: '#2f6bff', roughness: 0.4 });
  for (const sd of [-1, 1]) {
    const x = fx * 1.0 + rx * 3.2 * sd, z = fz * 1.0 + rz * 3.2 * sd;
    const m = new THREE.Mesh(mg, mm);
    m.position.set(x, hole.heightAt(x, z) + 0.07, z);
    m.castShadow = true;
    group.add(m);
  }
  if (hole.stakes.length) {
    const sg = new THREE.CylinderGeometry(0.04, 0.04, 1.0, 6);
    sg.translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ color: '#f5f5f5', roughness: 0.6 }), hole.stakes.length);
    const m4 = new THREE.Matrix4();
    hole.stakes.forEach((s, i) => { m4.makeTranslation(s.x, s.y - 0.05, s.z); im.setMatrixAt(i, m4); });
    im.castShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  }
  return group;
}
