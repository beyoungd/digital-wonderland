// 视觉验收截图：node shot.js [视图名...]
// 需要 NODE_PATH=../threejs-solar/node_modules
const http = require('http');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');

const ROOT = __dirname;
const OUT = path.join(ROOT, 'shots');
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
};

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      fs.readFile(p === ROOT + '/' ? path.join(ROOT, 'index.html') : p, (err, data) => {
        if (err) { res.writeHead(404); res.end('nf'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

const DESKTOP_VIEWS = ['overview', 'sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];

(async () => {
  const views = process.argv.slice(2);
  const list = views.length ? views : DESKTOP_VIEWS;
  fs.mkdirSync(OUT, { recursive: true });
  const srv = await serve();
  const port = srv.address().port;
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars'],
  });

  // 桌面端
  const page = await browser.newPage();
  await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'networkidle2' });
  await page.waitForFunction('window.__ready === true', { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 2500)); // 等纹理替换完成
  for (const v of list) {
    if (v === 'mobile') continue;
    await page.evaluate((name) => window.__setView(name), v);
    await new Promise((r) => setTimeout(r, 1200));
    await page.screenshot({ path: path.join(OUT, `${v}.png`) });
    console.log('shot:', v);
  }

  // 手机端（竖屏）
  if (!list.length || list.includes('mobile') || list === DESKTOP_VIEWS) {
    const mp = await browser.newPage();
    await mp.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await mp.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'networkidle2' });
    await mp.waitForFunction('window.__ready === true', { timeout: 60000 });
    await new Promise((r) => setTimeout(r, 2500));
    await mp.screenshot({ path: path.join(OUT, 'mobile.png') });
    console.log('shot: mobile');
  }

  await browser.close();
  srv.close();
  console.log('DONE');
})().catch((e) => { console.error(e); process.exit(1); });
