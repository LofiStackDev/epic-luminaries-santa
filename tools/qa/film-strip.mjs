// usage: node film-strip.mjs <url> <out.png> [width] [height] — screenshots at points along the film, side by side
import { chromium } from 'playwright';
import fs from 'fs';
const [url, out, W = '390', H = '844'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1, isMobile: +W < 700, hasTouch: +W < 700 });
const p = await ctx.newPage();
await p.goto(url, { waitUntil: 'load' }); await p.waitForTimeout(4000);
const cdp = await ctx.newCDPSession(p);
const shots = [];
for (const f of [0, 0.2, 0.35, 0.5, 0.7, 1]) {
  await p.evaluate((f) => { const i = document.getElementById('intro'); window.scrollTo(0, (i.offsetTop + i.offsetHeight - innerHeight) * f) }, f);
  await p.waitForTimeout(2500);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }); shots.push(data);
}
console.log(await p.evaluate(() => document.getElementById('film-video').poster));
shots.forEach((d, i) => fs.writeFileSync(out.replace('.png', `-${i}.png`), Buffer.from(d, 'base64')));
await b.close();
