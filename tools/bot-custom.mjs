// Fait jouer un bot sur des parcours personnalisés (un par décor) pour vérifier qu'ils sont jouables jusqu'au bout.
import { serve, launch } from './shot.mjs';
const envs = (process.argv[2] || 'chenes,pinede,sakura,erables,lagon,links,canyon,fjord,alpins,volcan').split(',');
const srv = await serve(8127);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message + '\n' + e.stack));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('console ' + m.text()); });
await page.goto('http://localhost:8127/index.html?test=1');
await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
for (const env of envs) {
  const t0 = Date.now();
  const res = await page.evaluate(async (env) => {
    const C = await import('/js/game/custom.js');
    const app = window.__golf;
    const g = app.game;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let seed = 777 + env.length * 31;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283 * v); };
    // parcours de 4 trous variés
    const cc = C.newCustomCourse(env, 'Bot ' + env);
    const p3 = C.TEMPLATES.p3.make(env); p3.island = true; p3.green.r = 15;
    const p4d = C.TEMPLATES.p4d.make(env); p4d.creeks = [{ s: 140 }]; p4d.waters.push({ x: 30, z: 230, a: 24, b: 12, rot: 0 });
    const p5 = C.TEMPLATES.p5.make(env); p5.hills = 2; p5.elevGreen = 8;
    const p4 = cc.holes[0]; p4.trees.manual = [{ x: 14, z: 210 }, { x: -12, z: 260 }, { x: 18, z: 300 }]; p4.trees.density = 1.6; p4.elevTee = 12;
    cc.holes = [p4, p3, p4d, p5];
    app.save.custom.push(cc);
    app.playCustom(cc);
    let shots = 0, safety = 0;
    while (safety++ < 20000) {
      await sleep(0);
      const modalBtn = document.querySelector('#overlay .modal [data-i].primary') || document.querySelector('#overlay .modal [data-i="1"]') || document.querySelector('#overlay .modal [data-i="0"]');
      if (modalBtn) {
        const txt = modalBtn.textContent;
        if (/Rejouer/.test(txt)) { document.querySelector('#overlay .modal [data-i="0"]').click(); break; }
        modalBtn.click();
        await sleep(50);
        continue;
      }
      if (!app.playing) break;
      if (g.state === 'intro') g.tapScreen();
      if (g.state !== 'aim') { window.__step(4, 1 / 20); await sleep(0); continue; }
      const putt = g.isPutt();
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
    }
    await sleep(100);
    return {
      holes: g.results.length, rel: g.results.map((x) => x.strokes - x.par), par: g.results.map((x) => x.par),
      picked: g.results.filter((x) => x.pickedUp).length, shots, safety, best: cc.best, list: !!document.querySelector('[data-new]'),
    };
  }, env);
  console.log(`${env.padEnd(8)} trous ${res.holes} pars [${res.par.join(' ')}] écarts [${res.rel.join(' ')}] relevées ${res.picked} record ${res.best ? res.best.rel : '—'} retour liste ${res.list} — ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  await page.evaluate(() => { const app = window.__golf; if (app.playing) app.endPlay(() => app.menus.title()); app.closeModal(); });
}
console.log('Erreurs :', errors.length ? errors.slice(0, 8).join('\n') : 'aucune');
await browser.close();
srv.close();
