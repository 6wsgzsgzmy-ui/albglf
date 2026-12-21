// Assemble la scène 3D d'un trou (terrain, eau, végétation, repères) et la libère ensuite.
import * as THREE from 'three';
import { buildLayoutTextures, createTerrainMaterial, buildTerrain, buildOuterTerrain } from './terrain.js';
import { createWaterMaterial, buildWater } from './water.js';
import { buildVegetation } from './vegetation.js';
import { Flag, buildMarkers, SlopeGrid } from './props.js';

export class HoleView {
  constructor(r3d, hole, quality) {
    this.r3d = r3d;
    this.hole = hole;
    this.group = new THREE.Group();
    this.shared = { uTime: { value: 0 }, uWind: { value: new THREE.Vector3(0, 0, 0.3) } };
    const tex = (this.tex = buildLayoutTextures(hole));
    this.terrainMat = createTerrainMaterial(hole, tex);
    this.group.add(buildTerrain(hole, this.terrainMat));
    this.outer = buildOuterTerrain(hole, this.terrainMat);
    this.group.add(this.outer);
    const t = hole.t;
    this.waterMats = {
      still: createWaterMaterial(t, r3d.sunDir, tex.tex1, hole, { opacity: 0.84 }),
      flow: createWaterMaterial(t, r3d.sunDir, tex.tex1, hole, { opacity: 0.8, flow: 1 }),
      sea: createWaterMaterial(t, r3d.sunDir, tex.tex1, hole, { opacity: 0.9 }),
    };
    this.group.add(buildWater(hole, this.waterMats));
    this.veg = buildVegetation(hole, this.shared, quality);
    this.group.add(this.veg);
    this.group.add(buildMarkers(hole));
    this.flag = new Flag(t.col.flag);
    const n = hole.normalAt(hole.cup.x, hole.cup.z);
    this.flag.place(hole.cup.x, hole.cup.y, hole.cup.z, new THREE.Vector3(n.x, n.y, n.z));
    this.group.add(this.flag.group);
    this.slope = new SlopeGrid();
    this.slope.build(hole);
    this.group.add(this.slope.mesh);
    r3d.scene.add(this.group);
  }

  setWind(wx, wz) {
    const s = Math.hypot(wx, wz);
    this.shared.uWind.value.set(s > 0 ? wx / s : 0, s > 0 ? wz / s : 0, Math.min(1.5, s / 6));
    this.flag.setWind(wx, wz);
    for (const m of Object.values(this.waterMats)) m.uniforms.uWind.value = Math.min(1.5, s / 7);
  }

  update(dt, time, camPos, pinVisible) {
    this.shared.uTime.value = time;
    for (const m of Object.values(this.waterMats)) m.uniforms.uTime.value = time;
    this.slope.mat.uniforms.uTime.value = time;
    this.flag.update(time, camPos, pinVisible);
  }

  dispose() {
    this.r3d.scene.remove(this.group);
    const mats = new Set();
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m));
    });
    mats.forEach((m) => m.dispose());
    this.tex.tex1.dispose();
    this.tex.tex2.dispose();
  }
}
