// Joue un tournoi complet en carrière avec le bot, vérifie gains et déblocage.
import { serve, launch } from './shot.mjs';
const srv = await serve(8127);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
await page.goto('http://localhost:8127/index.html?test=1');
await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
const res = await page.evaluate(async () => {
  const app = window.__golf, g = app.game;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let seed = 777;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283 * v); };
  app.startTournament(0);
  let finalText = '';
  for (let safety = 0; safety < 30000; safety++) {
    await sleep(0);
    const modal = document.querySelector('#overlay .modal');
    if (modal) {
      const h3 = modal.querySelector('h3')?.textContent || '';
      const btn = modal.querySelector('[data-i].primary') || modal.querySelector('[data-i]');
      if (/Victoire|place/.test(h3)) { finalText = h3 + ' | ' + modal.querySelector('.big')?.textContent; btn.click(); await sleep(50); break; }
      btn.click(); await sleep(30); continue;
    }
    if (!app.playing) break;
    if (g.state === 'intro') g.tapScreen();
    if (g.state !== 'aim') { window.__step(4, 1 / 20); continue; }
    const putt = g.isPutt();
    const zone = g.hud.meter.cfg.zone;
    const tp = Math.min(1.05, g.targetPower * (1 + gauss() * (putt ? 0.03 : 0.02)));
    const err = Math.max(-1.5, Math.min(1.5, gauss() * 0.35)) * zone;
    g.swingTap();
    let k = 0;
    while (g.hud.meterState().v < tp && k++ < 4000) window.__step(1, 1 / 240);
    g.swingTap();
    k = 0;
    while (g.hud.meterState().v > err && k++ < 4000 && g.state === 'swing') window.__step(1, 1 / 240);
    if (g.state === 'swing') g.swingTap();
    k = 0;
    while (g.state === 'flight' && k++ < 5000) window.__step(1, 1 / 20);
  }
  const car = app.save.career;
  return { finalText, money: car.money, wins: car.wins, events: car.events, current: car.current, screen: document.querySelector('#screens h2')?.textContent };
});
console.log(JSON.stringify(res, null, 1));
await page.screenshot({ path: '/tmp/career_end.png' });
console.log('Erreurs :', errors.length ? errors.join('\n') : 'aucune');
await browser.close();
srv.close();
