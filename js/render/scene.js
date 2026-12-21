// Moteur de rendu : renderer three.js, lumières, ciel, brouillard, résolution adaptative.
import * as THREE from 'three';
import { createSky } from './sky.js';

export const QUALITY = {
  haute: { dpr: 2, shadow: 2048, tufts: 1, trees: 1 },
  moyenne: { dpr: 1.5, shadow: 1024, tufts: 0.6, trees: 0.85 },
  basse: { dpr: 1, shadow: 0, tufts: 0.25, trees: 0.65 },
};

export class Renderer3D {
  constructor(canvas, quality = 'auto') {
    this.canvas = canvas;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false }));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.05, 9000);
    this.camera.position.set(0, 3, -6);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42; sc.near = 5; sc.far = 600;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 2;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x445522, 1);
    this.scene.add(this.hemi);
    this.scene.fog = new THREE.Fog(0xcce0ff, 400, 1800);
    this.sky = createSky();
    this.scene.add(this.sky.mesh);
    this.sunDir = new THREE.Vector3(0.3, 0.8, 0.2).normalize();
    this.time = 0;
    this.focus = new THREE.Vector3();
    this.setQuality(quality);
    this.frameTimes = [];
    this.lastAdapt = 0;
    this.resize();
  }

  setQuality(q) {
    this.qualityName = q;
    const auto = q === 'auto';
    const Q = QUALITY[auto ? 'haute' : q] || QUALITY.haute;
    this.Q = Q;
    this.maxDpr = Math.min(window.devicePixelRatio || 1, Q.dpr);
    this.dpr = auto ? Math.min(this.maxDpr, 1.6) : this.maxDpr;
    this.adaptive = auto;
    if (Q.shadow) {
      this.renderer.shadowMap.enabled = true;
      this.sun.castShadow = true;
      if (this.sun.shadow.mapSize.x !== Q.shadow) {
        this.sun.shadow.mapSize.set(Q.shadow, Q.shadow);
        if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
      }
    } else {
      this.sun.castShadow = false;
    }
    this.resize();
  }

  setTheme(t) {
    const sky = t.sky;
    const c = (h) => new THREE.Color(h);
    const el = (sky.sunElev * Math.PI) / 180, az = (sky.sunAz * Math.PI) / 180;
    this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
    this.sun.color = c(sky.sunColor);
    this.sun.intensity = sky.sun;
    this.hemi.color = c(sky.hemiSky);
    this.hemi.groundColor = c(sky.hemiGround);
    this.hemi.intensity = sky.hemi;
    this.scene.fog.color = c(sky.horizon);
    this.scene.fog.near = sky.fog[0];
    this.scene.fog.far = sky.fog[1];
    this.renderer.toneMappingExposure = sky.exposure || 1;
    this.sky.setTheme(sky, this.sunDir);
    this.scene.background = c(sky.horizon);
  }

  setFocus(x, y, z) {
    this.focus.set(x, y, z);
  }

  updateShadow() {
    const f = this.focus;
    // ancrage sur la grille du shadow map pour éviter le scintillement
    const s = this.sun.shadow;
    const texel = (s.camera.right - s.camera.left) / (s.mapSize.x || 1024);
    const fx = Math.round(f.x / texel) * texel, fz = Math.round(f.z / texel) * texel;
    this.sun.position.set(fx + this.sunDir.x * 250, f.y + this.sunDir.y * 250, fz + this.sunDir.z * 250);
    this.sun.target.position.set(fx, f.y, fz);
    this.sun.target.updateMatrixWorld();
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // en portrait, champ de vision plus large
    this.camera.fov = w < h ? 68 : 52;
    this.camera.updateProjectionMatrix();
    this.width = w; this.height = h;
  }

  adapt(dt) {
    if (!this.adaptive) return;
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 90) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes.length = 0;
    let nd = this.dpr;
    if (avg > 0.024 && this.dpr > 0.8) nd = Math.max(0.8, this.dpr - 0.2);
    else if (avg < 0.0135 && this.dpr < this.maxDpr) nd = Math.min(this.maxDpr, this.dpr + 0.1);
    if (Math.abs(nd - this.dpr) > 0.01) {
      this.dpr = nd;
      this.resize();
    }
  }

  render(dt) {
    this.time += dt;
    this.sky.mesh.position.copy(this.camera.position);
    this.sky.update(this.time);
    if (this.sun.castShadow) this.updateShadow();
    this.renderer.render(this.scene, this.camera);
  }
}
