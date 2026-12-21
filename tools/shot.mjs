// Capture d'écran headless d'une page locale (Chrome + SwiftShader).
// Usage : node tools/shot.mjs <url relative> <sortie.png> [largeur] [hauteur]
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
export function serve(port = 8123) {
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    let f = path.join(root, u);
    if (f.endsWith('/')) f += 'index.html';
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => srv.listen(port, () => r(srv)));
}

export async function launch() {
  return chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , url, out, w = '1280', h = '720'] = process.argv;
  const srv = await serve();
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  const logs = [];
  page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
  page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message));
  await page.goto('http://localhost:8123/' + url);
  await page.waitForFunction('window.__ready === true', null, { timeout: 120000 }).catch(() => logs.push('TIMEOUT'));
  const stats = await page.evaluate(() => window.__stats);
  await page.screenshot({ path: out });
  console.log(JSON.stringify(stats));
  if (logs.length) console.log(logs.slice(0, 20).join('\n'));
  await browser.close();
  srv.close();
}
