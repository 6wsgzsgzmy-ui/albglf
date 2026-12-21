// Test des modes Carrière et Défis + affichage portrait.
import { serve, launch } from './shot.mjs';
import fs from 'node:fs';
const out = process.argv[2] || '/tmp/e2e2';
fs.mkdirSync(out, { recursive: true });
const srv = await serve(8125);
const browser = await launch();
const errors = [];

async function newPage(w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: true });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('console ' + m.text()); });
  await page.goto('http://localhost:8125/index.html?test=1');
  await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
  return page;
}
const snap = async (page, name) => { await page.evaluate(() => window.__render()); await page.screenshot({ path: `${out}/${name}.png` }); };

async function playShot(page, err = 0) {
  return page.evaluate(async (err) => {
    const g = window.__golf.game;
    let guard = 0;
    while (g.state !== 'aim' && guard++ < 900) window.__step(1, 1 / 30);
    if (g.state !== 'aim') return { err: g.state };
    const tp = Math.min(1, g.targetPower);
    g.swingTap();
    guard = 0;
    while (g.hud.meterState().v < tp - 0.003 && guard++ < 3000) window.__step(1, 1 / 240);
    g.swingTap();
    guard = 0;
    while (g.hud.meterState().v > err && guard++ < 3000) window.__step(1, 1 / 240);
    g.swingTap();
    guard = 0;
    while (g.state === 'flight' && guard++ < 3000) window.__step(1, 1 / 30);
    return { state: g.state, dist: g.distToPin(), lie: g.lie, strokes: g.strokes };
  }, err);
}

// ---- Carrière ----
let page = await newPage(844, 390);
await page.click('[data-go="career"]');
await page.waitForTimeout(300);
await snap(page, '10_career');
await page.click('[data-t="0"]');
await page.waitForTimeout(300);
await snap(page, '11_tournament_intro');
await page.click('[data-start]');
await page.waitForFunction(() => ['intro', 'aim'].includes(window.__golf.game.state), null, { timeout: 60000 });
await page.evaluate(() => { window.__golf.game.tapScreen(); window.__step(20, 1 / 30); });
for (let i = 0; i < 10; i++) {
  const r = await playShot(page, 0.004);
  console.log('carrière coup', i + 1, JSON.stringify(r));
  if (r.state === 'holed' || r.state === 'wait' || r.err) break;
}
await page.waitForTimeout(3300);
await snap(page, '12_leaderboard');
const quit = await page.$('[data-i="0"]');
if (quit) await quit.click();
await page.waitForTimeout(500);
await snap(page, '13_career_resume');
await page.click('[data-tab="shop"]');
await page.waitForTimeout(300);
await snap(page, '14_shop');
const save = await page.evaluate(() => JSON.stringify(window.__golf.save.career));
console.log('sauvegarde carrière :', save.slice(0, 300));
await page.close();

// ---- Défis ----
page = await newPage(844, 390);
await page.click('[data-go="challenges"]');
await page.waitForTimeout(300);
await snap(page, '20_challenges');
await page.click('[data-ch="ch2"]');
await page.waitForFunction(() => window.__golf.game.state === 'aim', null, { timeout: 60000 });
await page.evaluate(() => window.__step(30, 1 / 30));
await snap(page, '21_challenge_aim');
const r = await playShot(page, 0.002);
console.log('défi :', JSON.stringify(r));
await page.waitForTimeout(2200);
await page.evaluate(() => window.__step(5, 1 / 30));
await snap(page, '22_challenge_result');
console.log('étoiles :', await page.evaluate(() => JSON.stringify(window.__golf.save.challenges)));
// défi putt (holeout)
const retry = await page.$('[data-i="0"]');
if (retry) await retry.click();
await page.waitForTimeout(300);
await page.click('[data-ch="ch3"]');
await page.waitForFunction(() => window.__golf.game.state === 'aim', null, { timeout: 60000 });
await page.evaluate(() => window.__step(30, 1 / 30));
await snap(page, '23_putt_aim');
await page.evaluate(() => { window.__golf.game.cycleView(); window.__step(40, 1 / 30); });
await snap(page, '24_putt_top');
await page.evaluate(() => { window.__golf.game.cycleView(); window.__step(30, 1 / 30); });
for (let i = 0; i < 4; i++) {
  const rr = await playShot(page, 0.001);
  console.log('putt', i + 1, JSON.stringify(rr));
  if (rr.state === 'holed' || rr.state === 'wait') break;
}
await page.waitForTimeout(4500);
await snap(page, '25_putt_result');
await page.close();

// ---- Portrait ----
page = await newPage(390, 844);
await snap(page, '30_portrait_title');
await page.click('[data-go="quick"]');
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('[data-course="lagon"]').click());
await page.click('[data-play]');
await page.waitForFunction(() => ['intro', 'aim'].includes(window.__golf.game.state), null, { timeout: 60000 });
await page.evaluate(() => { window.__golf.game.tapScreen(); window.__step(40, 1 / 30); });
await snap(page, '31_portrait_aim');
await page.close();

console.log('Erreurs :', errors.length ? errors.slice(0, 10).join('\n') : 'aucune');
await browser.close();
srv.close();
