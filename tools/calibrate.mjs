// Calibre les coefficients aérodynamiques sur des moyennes TrackMan (circuit PGA).
// Usage : node tools/calibrate.mjs [--fit]
import { simulate, launchVector, flatWorld, AERO } from '../js/game/physics.js';
import { makeSurfaceTable, S } from '../js/game/surfaces.js';

// ball speed (m/s), launch (°), spin (rpm), carry (m), apex (m), angle d'arrivée (°)
const TOUR = [
  ['Driver', 74.7, 10.9, 2686, 251, 29, 38],
  ['Bois 3', 70.6, 9.2, 3655, 222, 27, 43],
  ['Hybride', 65.3, 10.2, 4437, 206, 26, 47],
  ['Fer 5', 59.0, 12.1, 5361, 177, 28, 49],
  ['Fer 7', 53.6, 16.3, 7097, 157, 29, 50],
  ['Fer 9', 48.7, 20.4, 8647, 135, 28, 51],
  ['PW', 45.6, 24.2, 9304, 124, 27, 52],
];

const surf = makeSurfaceTable({ greenSpeed: 0.55, firmness: 1 });
const world = flatWorld(surf, { surface: S.FAIRWAY });

function shot(v, l, s) {
  const lv = launchVector(0, (l * Math.PI) / 180, v, s, 0);
  const r = simulate(world, { x: 0, y: 0.03, z: 0, ...lv }, { carryOnly: true, record: true });
  // angle d'arrivée
  const n = r.count;
  const i = Math.max(1, n - 3);
  const dx = r.samples[n * 3 - 3] - r.samples[i * 3 - 3];
  const dz = r.samples[n * 3 - 1] - r.samples[i * 3 - 1];
  const dy = r.samples[n * 3 - 2] - r.samples[i * 3 - 2];
  const ang = (Math.atan2(-dy, Math.hypot(dx, dz)) * 180) / Math.PI;
  return { carry: r.carry, apex: r.apex, ang, t: r.flightTime };
}

function err() {
  let e = 0;
  for (const [, v, l, s, c, a, ang] of TOUR) {
    const r = shot(v, l, s);
    e += ((r.carry - c) / c) ** 2 * 4 + ((r.apex - a) / a) ** 2 + ((r.ang - ang) / ang) ** 2 * 0.5;
  }
  return e;
}

if (process.argv.includes('--fit')) {
  let best = err();
  const keys = ['cd0', 'cd1', 'clMax', 'clS0', 'clLin'];
  let stepSize = { cd0: 0.02, cd1: 0.05, clMax: 0.04, clS0: 0.03, clLin: 0.05 };
  for (let it = 0; it < 150; it++) {
    let improved = false;
    for (const k of keys) {
      for (const sgn of [1, -1]) {
        const old = AERO[k];
        AERO[k] = Math.max(0.005, old + sgn * stepSize[k]);
        const e = err();
        if (e < best) { best = e; improved = true; } else AERO[k] = old;
      }
    }
    if (!improved) for (const k of keys) stepSize[k] *= 0.5;
  }
  console.log('AERO ajusté :', JSON.stringify(Object.fromEntries(Object.entries(AERO).map(([k, v]) => [k, +v.toFixed(4)]))), 'err', best.toFixed(4));
}

console.log('Club      carry(m) cible  apex cible  angle cible  vol(s)');
for (const [name, v, l, s, c, a, ang] of TOUR) {
  const r = shot(v, l, s);
  console.log(
    name.padEnd(9),
    r.carry.toFixed(1).padStart(7), String(c).padStart(5),
    r.apex.toFixed(1).padStart(6), String(a).padStart(5),
    r.ang.toFixed(1).padStart(7), String(ang).padStart(5),
    r.t.toFixed(2).padStart(7),
  );
}
