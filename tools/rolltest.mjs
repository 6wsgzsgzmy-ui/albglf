// Vérifie les distances de roulé selon la surface et le club.
import { simulate, launchVector, flatWorld } from '../js/game/physics.js';
import { makeSurfaceTable, S } from '../js/game/surfaces.js';

const CL = {
  D: [77.5, 10.9, 2686], '3W': [71.5, 9.2, 3655], '7I': [53.6, 16.3, 7097], PW: [46.2, 24.2, 9304], SW: [40, 31, 10000], LW: [36, 34, 10200],
};
function run(label, club, surfId, power = 1, firm = 1, gs = 0.55) {
  const surf = makeSurfaceTable({ greenSpeed: gs, firmness: firm });
  const w = flatWorld(surf, { surface: surfId });
  const [v, l, s] = CL[club];
  const sp = v * Math.pow(power, 0.75);
  const lv = launchVector(0, (l * (0.97 + 0.03 * power) * Math.PI) / 180, sp, s * (0.55 + 0.45 * power), 0);
  const r = simulate(w, { x: 0, y: 0.03, z: 0, ...lv }, {});
  console.log(label.padEnd(34), 'carry', r.carry.toFixed(1).padStart(6), 'total', r.total.toFixed(1).padStart(6), 'roll', (r.total - r.carry).toFixed(1).padStart(6), 'rebonds', r.bounces, 't', r.time.toFixed(1));
}
run('Driver fairway (normal)', 'D', S.FAIRWAY);
run('Driver fairway (links ferme 1.5)', 'D', S.FAIRWAY, 1, 1.5);
run('Driver rough', 'D', S.ROUGH);
run('Bois 3 fairway', '3W', S.FAIRWAY);
run('Fer 7 green', '7I', S.GREEN);
run('Fer 7 green rapide 0.45', '7I', S.GREEN, 1, 1, 0.45);
run('PW green', 'PW', S.GREEN);
run('SW green', 'SW', S.GREEN);
run('LW green', 'LW', S.GREEN);
run('SW 40% green', 'SW', S.GREEN, 0.4);
run('PW 30% (chip) green', 'PW', S.GREEN, 0.3);
run('Fer 7 bunker', '7I', S.SAND);
run('Fer 7 fairway', '7I', S.FAIRWAY);
run('Fer 7 chip 18% green', '7I', S.GREEN, 0.18);
run('Driver links ferme 1.25', 'D', S.FAIRWAY, 1, 1.25);
// Putt : vitesse pour 10 m sur green plat
const surf = makeSurfaceTable({ greenSpeed: 0.55 });
const w = flatWorld(surf, { surface: S.GREEN, cup: { x: 0, y: 0, z: 10 } });
for (const v of [2.5, 3.0, 3.3, 3.4, 3.5, 4.0]) {
  const r = simulate(w, { x: 0, y: 0.021335, z: 0, vx: 0, vy: 0, vz: v, rolling: true }, {});
  console.log('putt v=' + v, 'distance', r.total.toFixed(2), 'etat', r.state, r.events.map(e=>e.type).join(','));
}
