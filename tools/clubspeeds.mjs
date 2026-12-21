// Détermine la vitesse de balle de chaque club pour atteindre la distance « carry » cible.
import { simulate, launchVector, flatWorld } from '../js/game/physics.js';
import { makeSurfaceTable, S } from '../js/game/surfaces.js';
const w = flatWorld(makeSurfaceTable({}), { surface: S.FAIRWAY });
const T = [
  ['D', 250, 10.9, 2686], ['3W', 226, 9.4, 3655], ['5W', 212, 9.8, 4350], ['4H', 199, 10.6, 4437],
  ['5I', 181, 12.1, 5361], ['6I', 169, 14.1, 6231], ['7I', 157, 16.3, 7097], ['8I', 145, 18.1, 7998],
  ['9I', 133, 20.4, 8647], ['PW', 121, 24.2, 9304], ['GW', 108, 27.2, 9700], ['SW', 94, 30.5, 10000], ['LW', 79, 34, 10300],
];
const carry = (v, l, s) => simulate(w, { x: 0, y: 0.03, z: 0, ...launchVector(0, l * Math.PI / 180, v, s, 0) }, { carryOnly: true, record: false }).carry;
const out = {};
for (const [id, c, l, s] of T) {
  let lo = 10, hi = 100;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (carry(m, l, s) < c) lo = m; else hi = m; }
  out[id] = +((lo + hi) / 2).toFixed(2);
}
console.log(JSON.stringify(out));
