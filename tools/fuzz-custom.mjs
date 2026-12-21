// Génère des trous personnalisés aléatoires (y compris extrêmes) et vérifie qu'ils restent jouables.
import { Hole } from '../js/game/holegen.js';
import { S } from '../js/game/surfaces.js';
import { TEMPLATES, newCustomCourse, toCourse, encodeCourse, decodeCourse } from '../js/game/custom.js';
import { COURSES } from '../js/game/courses.js';
import { RNG } from '../js/core/rng.js';

const rng = new RNG(4242);
let fails = 0, n = 0, tSum = 0, tMax = 0, tSumLite = 0;
const names = ['TEE', 'FAIR', 'FRINGE', 'GREEN', 'ROUGH', 'DEEP', 'SAND', 'WATER', 'OB'];
for (let k = 0; k < 120; k++) {
  const env = COURSES[k % 10].id;
  const cc = newCustomCourse(env, 'Fuzz ' + k);
  const tpl = rng.pick(Object.keys(TEMPLATES));
  const h = TEMPLATES[tpl].make(env);
  // tracé aléatoire
  const np = rng.int(2, 6);
  const pts = [[0, 0]];
  let x = 0, z = 0, ang = 0;
  const total = rng.float(90, 600);
  for (let i = 1; i < np; i++) {
    ang += rng.float(-1.2, 1.2) * (k % 7 === 0 ? 1.6 : 0.6);
    const seg = total / (np - 1);
    x += Math.sin(ang) * seg; z += Math.cos(ang) * seg;
    pts.push([Math.round(x), Math.round(z)]);
  }
  h.pts = pts;
  h.fw = rng.chance(0.2) ? 0 : rng.float(16, 55);
  h.fwStart = rng.float(0, 250);
  h.green = { r: rng.float(8, 22), ov: rng.float(0, 1), und: rng.float(0, 2), elev: rng.float(0, 2), rot: rng.float(-3, 3), pin: rng.chance(0.3) ? [rng.float(-10, 10), rng.float(-10, 10)] : null };
  h.bunkers = [];
  for (let i = 0; i < rng.int(0, 12); i++) h.bunkers.push({ x: rng.float(-150, 150), z: rng.float(-30, total + 30), a: rng.float(1.5, 20), b: rng.float(1.5, 10), rot: rng.float(-3, 3), depth: rng.float(0.2, 1.6) });
  h.waters = [];
  for (let i = 0; i < rng.int(0, 4); i++) h.waters.push({ x: rng.float(-150, 150), z: rng.float(20, total + 40), a: rng.float(5, 90), b: rng.float(4, 60), rot: rng.float(-3, 3) });
  h.creeks = rng.chance(0.3) ? [{ s: rng.float(20, total) }] : [];
  h.island = rng.chance(0.15);
  h.trees = { density: rng.float(0, 2.5), clear: rng.float(3, 40), seed: rng.int(1, 99999), manual: [...Array(rng.int(0, 20))].map(() => ({ x: rng.float(-80, 80), z: rng.float(0, total) })) };
  h.elevTee = rng.float(-15, 35); h.elevGreen = rng.float(-15, 25); h.hills = rng.float(0, 2.5);
  cc.holes = [h];
  const course = toCourse(cc);
  for (const lite of [false, true]) {
    n++;
    try {
      const t0 = performance.now();
      const hole = new Hole(course, 0, lite ? { cell: 2 } : {});
      const dt = performance.now() - t0;
      if (lite) tSumLite += dt; else { tSum += dt; tMax = Math.max(tMax, dt); }
      const issues = [];
      let nan = 0; for (const v of hole.H) if (!Number.isFinite(v)) nan++;
      if (nan) issues.push('NaN ' + nan);
      if (!Number.isFinite(hole.cup.x) || !Number.isFinite(hole.cup.y)) issues.push('trou NaN');
      const sp = hole.surfaceAt(hole.pin.x, hole.pin.z);
      if (sp !== S.GREEN && !lite) issues.push('drapeau=' + names[sp]);
      const st = hole.surfaceAt(0, 0);
      if (st === S.WATER || st === S.OB) issues.push('départ=' + names[st]);
      if (issues.length) { fails++; if (fails < 12) console.log(`#${k} ${tpl} ${env} lite=${lite} len=${hole.len}`, issues.join(', ')); }
    } catch (e) {
      fails++;
      console.log(`#${k} EXCEPTION`, e.stack.split('\n').slice(0, 3).join(' | '));
    }
  }
}
console.log(`${n} générations, ${fails} problèmes, temps moyen ${(tSum / (n / 2)).toFixed(0)} ms (max ${tMax.toFixed(0)}), aperçu ${(tSumLite / (n / 2)).toFixed(0)} ms`);
// partage : aller-retour
const cc = newCustomCourse('lagon', 'Test partage');
cc.holes.push(TEMPLATES.p3.make('lagon'), TEMPLATES.p5.make('lagon'));
const code = await encodeCourse(cc);
const back = await decodeCourse('https://exemple/#parcours=' + code);
console.log('code', code.length, 'caractères ; retour', back.name, back.holes.length, 'trous', JSON.stringify(back.holes[1].pts), back.holes[2].waters.length, 'lac(s)');
