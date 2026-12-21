// Fait jouer un « bot » des parcours complets (9 trous) pour détecter blocages/erreurs et jauger la difficulté.
import { serve, launch } from './shot.mjs';
const courses = (process.argv[2] || 'chenes,pinede,sakura,erables,lagon,links,canyon,fjord,alpins,volcan').split(',');
const srv = await serve(8126);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message + '\n' + e.stack));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('console ' + m.text()); });
await page.goto('http://localhost:8126/index.html?test=1');
await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
for (const c of courses) {
  const t0 = Date.now();
  const res = await page.evaluate(async (cid) => {
    const app = window.__golf;
    const g = app.game;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let seed = 12345;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283 * v); };
    app.save.quick = { course: cid, holes: 'all', hole: 0, wind: 'normal' };
    app.startQuick();
    const log = [];
    let shots = 0, safety = 0;
    while (safety++ < 20000) {
      await sleep(0);
      // fenêtre modale ouverte : on continue
      const modalBtn = document.querySelector('#overlay .modal [data-i].primary') || document.querySelector('#overlay .modal [data-i="1"]') || document.querySelector('#overlay .modal [data-i="0"]');
      if (modalBtn) {
        const txt = modalBtn.textContent;
        modalBtn.click();
        if (/Menu|Rejouer/.test(txt)) break;
        await sleep(50);
        continue;
      }
      if (!app.playing) break;
      if (g.state === 'intro') { g.tapScreen(); }
      if (g.state !== "aim") { window.__step(4, 1 / 20); await sleep(0); continue; }
      // coup
      const putt = g.isPutt();
      const startPos = { x: +g.ball.x.toFixed(2), z: +g.ball.z.toFixed(2), tgt: +g.targetDist.toFixed(1), aim: +g.aim.toFixed(3), lie0: g.lie };
      const zone = g.hud.meter.cfg.zone;
      const tp = Math.min(1.08, g.targetPower * (1 + gauss() * (putt ? 0.04 : 0.025)));
      const err = Math.max(-1.8, Math.min(1.8, gauss() * 0.45)) * zone;
      g.swingTap();
      let guard = 0;
      while (g.hud.meterState().v < tp && guard++ < 4000) window.__step(1, 1 / 240);
      g.swingTap();
      guard = 0;
      while (g.hud.meterState().v > err && guard++ < 4000 && g.state === 'swing') window.__step(1, 1 / 240);
      if (g.state === 'swing') g.swingTap();
      guard = 0;
      while (g.state === 'flight' && guard++ < 5000) window.__step(1, 1 / 20);
      shots++;
      const sh = g.shot && g.shot.res;
      if (sh) log.push({ ...startPos, hole: g.holeIndex + 1, club: g.shot.club.id, p: +tp.toFixed(2), acc: +(err / zone).toFixed(2), st: sh.state, carry: Math.round(sh.carry), tot: Math.round(sh.total), lie: g.lie, left: +g.distToPin().toFixed(1), ev: sh.events.filter(e => e.type !== 'bounce').map(e => e.type).join(',') });
    }
    const r = g.results.map((x) => x.strokes - x.par);
    return { log, holes: g.results.length, strokes: g.results.reduce((a, x) => a + x.strokes, 0), par: g.results.reduce((a, x) => a + x.par, 0), rel: r, picked: g.results.filter((x) => x.pickedUp).length, shots, safety, putts: g.results.map((x) => x.putts) };
  }, c);
  console.log(`${c.padEnd(8)} trous ${res.holes} score ${res.strokes} (par ${res.par}, ${res.strokes - res.par >= 0 ? '+' : ''}${res.strokes - res.par}) par trou [${res.rel.join(' ')}] putts [${res.putts.join(' ')}] relevées ${res.picked} — ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  if (process.env.VERBOSE) for (const l of res.log) if (!process.env.HOLE || l.hole === +process.env.HOLE) console.log('   ', JSON.stringify(l));
  // retour au menu si nécessaire
  await page.evaluate(() => { const app = window.__golf; if (app.playing) app.endPlay(() => app.menus.title()); app.closeModal(); });
}
console.log('Erreurs :', errors.length ? errors.slice(0, 8).join('\n') : 'aucune');
await browser.close();
srv.close();
