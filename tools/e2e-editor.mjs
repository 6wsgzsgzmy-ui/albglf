// Test de l'éditeur : création, outils, réglages, annulation, test en 3D, partage et import.
import { serve, launch } from './shot.mjs';
import fs from 'node:fs';
const out = process.argv[2] || '/tmp/e2e-editor';
fs.mkdirSync(out, { recursive: true });
const srv = await serve(8128);
const browser = await launch();
const errors = [];
const W = +(process.argv[3] || 844), H = +(process.argv[4] || 390);
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message + ' ' + (e.stack || '').split('\n')[1]));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('console ' + m.text()); });
await page.goto('http://localhost:8128/index.html?test=1');
await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const ed = (fn, arg) => page.evaluate(fn, arg);
const regenDone = () => page.waitForFunction(() => document.querySelector('.ed-busy')?.classList.contains('hidden'), null, { timeout: 30000 });
const scr = (x, z) => ed(([x, z]) => window.__golf.editor.toScreen(x, z), [x, z]);
async function tap(x, z) {
  const p = await scr(x, z);
  const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [p.x, p.y]);
  if (top !== 'ed-map') console.log(`  ⚠️ point (${x}, ${z}) masqué par « ${top} »`);
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(60);
}
async function dragW(x0, z0, x1, z1) {
  const a = await scr(x0, z0), b = await scr(x1, z1);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(a.x + ((b.x - a.x) * k) / 8, a.y + ((b.y - a.y) * k) / 8);
  await page.mouse.up(); await page.waitForTimeout(80);
}
const hole = () => ed(() => JSON.parse(JSON.stringify(window.__golf.editor.hole)));

await page.click('[data-go="editor"]');
await page.waitForTimeout(300);
await shot('01_list_empty');
await page.click('[data-new]');
await page.waitForTimeout(200);
await shot('02_new');
await page.click('[data-env="lagon"]');
await page.waitForTimeout(400);
// aide de la première ouverture
const close = await page.$('#overlay [data-close]');
if (close) await close.click();
await regenDone();
await shot('03_editor');
console.log('vue :', JSON.stringify(await ed(() => ({ rot: window.__golf.editor.rot, s: +window.__golf.editor.view.s.toFixed(2) }))));
let h = await hole();
console.log('modèle :', JSON.stringify(h.pts), 'par', h.par, 'bunkers', h.bunkers.length);

// outils
await page.click('[data-tool="bunker"]');
await tap(-20, 300);
await page.click('[data-tool="water"]');
await tap(36, 110);
await page.click('[data-tool="tree"]');
for (const [x, z] of [[-30, 120], [-34, 135], [28, 260]]) await tap(x, z);
await page.click('[data-tool="creek"]');
await tap(0, 150);
await page.click('[data-tool="path"]');
await tap(-30, 100);
await page.click('[data-tool="select"]');
// dogleg : déplace le green
await dragW(0, 350, -38, 362);
await regenDone();
h = await hole();
console.log('après outils :', 'pts', JSON.stringify(h.pts.map((p) => p.map(Math.round))), 'bunkers', h.bunkers.length, 'eaux', h.waters.length, 'arbres', h.trees.manual.length, 'ruisseaux', h.creeks.length, 'par', h.par);
await shot('04_edited');
// sélection du green et réglages
const g = h.pts[h.pts.length - 1];
await tap(g[0], g[1]);
await page.waitForTimeout(150);
await shot('05_green_ctx');
await ed(() => { const inp = document.querySelector('.ed-ctx input[type=range]'); inp.value = 18; inp.dispatchEvent(new Event('input')); inp.dispatchEvent(new Event('change')); });
await page.click('.ed-ctx [data-b="0"]'); // green en île
await regenDone();
h = await hole();
console.log('green r', h.green.r, 'île', h.island);
await shot('06_island');
// annuler
await page.click('[data-undo]');
await regenDone();
h = await hole();
console.log('après annulation : île', h.island);
// réglages du trou
await page.click('[data-hole]');
await page.waitForTimeout(200);
await shot('07_hole_settings');
await ed(() => { const inp = document.querySelector('#overlay input[data-key="density"]'); inp.value = 2; inp.dispatchEvent(new Event('input')); });
await page.click('#overlay [data-close]');
// ajout d'un par 3
await page.click('.ed-holes [data-add]');
await page.waitForTimeout(150);
await page.click('[data-tpl="p3"]');
await regenDone();
await shot('08_hole2');
// test en 3D du trou 1
await page.click('.ed-holes [data-h="0"]');
await regenDone();
await page.click('[data-test]');
await page.waitForFunction(() => ['intro', 'aim'].includes(window.__golf.game.state), null, { timeout: 60000 });
await page.evaluate(() => { window.__golf.game.tapScreen(); window.__step(50, 1 / 30); window.__render(); });
await shot('09_test_3d');
await page.evaluate(() => { const g = window.__golf.game; g.cycleView(); window.__step(50, 1 / 30); window.__render(); });
await shot('10_test_target_view');
// pause → retour éditeur
await page.evaluate(() => window.__golf.pauseMenu());
await page.click('[data-quit]');
await page.waitForTimeout(300);
await regenDone();
console.log('retour éditeur :', await ed(() => !!document.querySelector('.editor') && window.__golf.editorOpen));
// partage puis import
await page.click('[data-back]');
await page.waitForTimeout(200);
await shot('11_list');
await page.click('[data-act="share"]');
await page.waitForTimeout(300);
const url = await ed(() => document.querySelector('#overlay textarea').value);
console.log('lien :', url.length, 'caractères', url.slice(0, 70) + '…');
await shot('12_share');
await page.click('#overlay [data-close]');
await page.click('[data-import]');
await page.fill('#ed-code', url);
await page.click('#overlay [data-ok]');
await page.waitForTimeout(300);
console.log('parcours après import :', await ed(() => window.__golf.save.custom.length));
// lien ouvert directement (nouvelle page)
await page.goto('about:blank');
await page.goto('http://localhost:8128/index.html?test=1' + url.slice(url.indexOf('#')));
await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
await page.waitForSelector('#overlay [data-ok]', { timeout: 10000 });
await shot('13_hash_import');
await page.click('#overlay [data-ok]');
await page.waitForTimeout(300);
console.log('parcours après lien :', await ed(() => window.__golf.save.custom.map((c) => c.name + ':' + c.holes.length).join(', ')));
console.log('Erreurs :', errors.length ? errors.slice(0, 10).join('\n') : 'aucune');
await browser.close();
srv.close();
