// Génère les 90 trous et vérifie leur cohérence + quelques coups simulés.
import { COURSES } from '../js/game/courses.js';
import { Hole } from '../js/game/holegen.js';
import { S } from '../js/game/surfaces.js';
import { simulate, STATE } from '../js/game/physics.js';
import { CLUBS, shotLaunch } from '../js/game/clubs.js';

let problems = 0, totalMs = 0, maxMs = 0;
const names = ['TEE','FAIR','FRINGE','GREEN','ROUGH','DEEP','SAND','WATER','OB'];
for (const c of COURSES) {
  const lines = [];
  for (let i = 0; i < c.holes.length; i++) {
    const t0 = performance.now();
    const h = new Hole(c, i);
    const ms = performance.now() - t0;
    totalMs += ms; maxMs = Math.max(maxMs, ms);
    const issues = [];
    const st = h.surfaceAt(0, 0);
    if (st !== S.TEE) issues.push('départ=' + names[st]);
    const sp = h.surfaceAt(h.pin.x, h.pin.z);
    if (sp !== S.GREEN) issues.push('drapeau=' + names[sp]);
    let nan = 0; for (const v of h.H) if (!Number.isFinite(v)) nan++;
    if (nan) issues.push('NaN H=' + nan);
    // pente au drapeau
    const n = h.normalAt(h.pin.x, h.pin.z);
    const slope = Math.hypot(n.x, n.z) / n.y;
    if (slope > 0.03) issues.push('pente drapeau ' + (slope * 100).toFixed(1) + '%');
    // surfaces le long du tracé
    const counts = new Array(9).fill(0);
    for (let s = 0; s <= h.len; s += 2) { const p = h.pathAt(s); counts[h.surfaceAt(p.x, p.z)]++; }
    const tot = counts.reduce((a, b) => a + b, 0);
    if (counts[S.OB] > 0) issues.push('OB sur le tracé');
    // dégagement devant le départ : relief au-dessus d'une ligne à 8°
    const th = h.heightAt(0, 0);
    let worst = -99;
    for (let s = 3; s <= 60; s += 1) { const p = h.pathAt(s); worst = Math.max(worst, h.heightAt(p.x, p.z) - (th + s * Math.tan(8 * Math.PI / 180))); }
    if (worst > 0) issues.push('relief devant le départ +' + worst.toFixed(1) + 'm');
    // drive simulé tout droit (vers le green ou 230 m)
    const club = h.par === 3 ? CLUBS[6] : CLUBS[0];
    const dir = h.par === 3 ? Math.atan2(h.pin.x, h.pin.z) : h.pathAt(0).h;
    const lv = shotLaunch({ club, power: 1, acc: 0, dir, lieId: S.TEE, surfTable: h.surf, rand: () => 0.5 });
    const r = simulate(h, { x: 0, y: h.heightAt(0, 0) + 0.05, z: 0, ...lv }, { wind: { x: 0, z: 0 }, seed: 3, pinIn: true });
    const res = ['', 'vol', 'roule', 'repos', 'TROU', 'EAU', 'OB'][r.state];
    lines.push(`  T${i + 1} par ${h.par} ${String(h.len).padStart(3)}m dog=${h.dog} eau=${h.waters.map(w=>w.kind).join('+')||'-'} bunkers=${h.bunkers.length} arbres=${h.trees.length} grille=${h.nx}x${h.nz} ${ms.toFixed(0)}ms | fairway ${(counts[S.FAIRWAY]/tot*100).toFixed(0)}% | coup: ${res} ${r.total.toFixed(0)}m sur ${names[h.surfaceAt(r.x, r.z)]}` + (issues.length ? '  ⚠ ' + issues.join(', ') : ''));
    if (issues.length) problems++;
  }
  console.log(c.name);
  console.log(lines.join('\n'));
}
console.log(`\nProblèmes: ${problems} trous. Temps moyen ${(totalMs / 90).toFixed(0)} ms, max ${maxMs.toFixed(0)} ms`);
