// Test de bout en bout : menus, partie rapide jouée par un « bot », captures d'écran.
// Usage : node tools/e2e.mjs [dossier_captures] [cours] [trous]
import { serve, launch } from './shot.mjs';
const out = process.argv[2] || '/tmp/e2e';
const course = process.argv[3] || 'chenes';
const holesToPlay = +(process.argv[4] || 2);
import fs from 'node:fs';
fs.mkdirSync(out, { recursive: true });

const srv = await serve(8124);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('console ' + m.text()); });
await page.goto('http://localhost:8124/index.html?test=1');
await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
const snap = async (name) => {
  await page.evaluate(() => window.__render());
  await page.screenshot({ path: `${out}/${name}.png` });
};
await snap('01_title');
await page.click('[data-go="quick"]');
await page.waitForTimeout(400);
await page.evaluate((c) => { document.querySelector(`[data-course="${c}"]`).click(); }, course);
await snap('02_quick');
await page.click('[data-play]');
await page.waitForFunction(() => window.__golf.game.state === 'intro' || window.__golf.game.state === 'aim', null, { timeout: 60000 });
await page.evaluate(() => window.__step(40, 1 / 30));
await snap('03_intro');
await page.evaluate(() => { window.__golf.game.tapScreen(); window.__step(60, 1 / 30); });
await snap('04_aim');

// joue un coup « parfait » selon la puissance visée (avec un petit aléa)
async function playShot(tag, shotNo) {
  const info = await page.evaluate(async (args) => {
    const g = window.__golf.game;
    let guard = 0;
    while (g.state !== 'aim' && guard++ < 900) window.__step(1, 1 / 30);
    if (g.state !== 'aim') return { err: 'pas en visée: ' + g.state };
    const tp = Math.min(1.0, g.targetPower * (g.isPutt() ? 1.0 : 1.02));
    const club = g.club;
    g.swingTap();
    guard = 0;
    while (g.hud.meterState().v < tp - 0.003 && guard++ < 2000) window.__step(1, 1 / 240);
    g.swingTap();
    guard = 0;
    const accOff = args.err;
    while (g.hud.meterState().v > accOff && guard++ < 2000) window.__step(1, 1 / 240);
    g.swingTap();
    return { club, tp, state: g.state, dist: g.distToPin() };
  }, { err: (shotNo % 3) * 0.006 });
  if (info.err) { console.log(info.err); return info; }
  // capture en plein vol
  await page.evaluate(() => window.__step(36, 1 / 30));
  if (tag) await snap(tag + '_flight');
  const res = await page.evaluate(() => {
    const g = window.__golf.game;
    let guard = 0;
    while (g.state === 'flight' && guard++ < 3000) window.__step(1, 1 / 30);
    const r = g.shot ? g.shot.res : null;
    return { state: g.state, strokes: g.strokes, lie: g.lie, dist: g.distToPin(), carry: r ? r.carry : 0, total: r ? r.total : 0 };
  });
  if (tag) await snap(tag + '_result');
  return { ...info, ...res };
}

for (let h = 0; h < holesToPlay; h++) {
  let shots = 0;
  while (shots < 12) {
    const st = await page.evaluate(() => window.__golf.game.state);
    if (st === 'holed' || st === 'wait' || st === 'loading') break;
    const r = await playShot(h === 0 && shots < 3 ? `05_h${h}_s${shots}` : null, shots);
    console.log(`trou ${h + 1} coup ${shots + 1}: club ${r.club} puissance ${(r.tp * 100).toFixed(0)}% → ${r.state} carry ${r.carry?.toFixed(0)} total ${r.total?.toFixed(0)} reste ${r.dist?.toFixed(1)} m lie ${r.lie}`);
    shots++;
    if (r.state === 'holed' || r.state === 'wait') break;
  }
  // célébration puis fenêtre de fin de trou
  await page.evaluate(() => window.__step(30, 1 / 30));
  if (h === 0) await snap('06_holed');
  await page.waitForTimeout(3200);
  await page.evaluate(() => window.__step(2, 1 / 30));
  await snap(`07_hole${h + 1}_card`);
  const btn = await page.$('[data-i="1"]');
  if (btn) await btn.click();
  await page.waitForFunction(() => ['intro', 'aim', 'idle'].includes(window.__golf.game.state), null, { timeout: 60000 }).catch(() => {});
  await page.evaluate(() => { window.__golf.game.tapScreen(); window.__step(30, 1 / 30); });
}
await snap('08_after');
console.log('Erreurs :', errors.length ? errors.slice(0, 10).join('\n') : 'aucune');
await browser.close();
srv.close();
