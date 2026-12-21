// Plusieurs captures en une session : node tools/shots.mjs out_dir w h url1 url2 ...
import { serve, launch } from './shot.mjs';
const [, , dir, w, h, ...urls] = process.argv;
const srv = await serve();
const browser = await launch();
for (const url of urls) {
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message));
  await page.goto('http://localhost:8123/' + url);
  await page.waitForFunction('window.__ready === true', null, { timeout: 120000 }).catch(() => logs.push('TIMEOUT'));
  const name = url.replace(/[^a-z0-9]+/gi, '_').slice(-40);
  const stats = await page.evaluate(() => window.__stats);
  await page.screenshot({ path: `${dir}/${name}.png` });
  console.log(name, JSON.stringify(stats), logs.filter(l => !l.includes('GPU stall') && !l.includes('404')).slice(0, 5).join(' | '));
  await page.close();
}
await browser.close();
srv.close();
