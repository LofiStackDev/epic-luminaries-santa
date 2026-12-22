// usage: node intro-shot.mjs <url> <out.png> [width] [height]  — screenshot of the v3 intro (end of the film)
import { chromium } from 'playwright';
import fs from 'fs';
const [url, out, W = '390', H = '844'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 2, isMobile: +W < 700, hasTouch: +W < 700 });
const p = await ctx.newPage();
await p.goto(url, { waitUntil: 'load' }); await p.waitForTimeout(2500);
await p.evaluate(() => { const i = document.getElementById('intro'); window.scrollTo(0, i.offsetTop + i.offsetHeight - innerHeight) });
await p.waitForTimeout(3500);
const box = await p.evaluate(() => ['lum-card', 'intro-title'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return id + ':' + Math.round(r.top) + '-' + Math.round(r.bottom) }).join(' ') + ' vh:' + innerHeight + ' sw:' + document.documentElement.scrollWidth);
console.log(box);
const cdp = await ctx.newCDPSession(p); const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out, Buffer.from(data, 'base64'));
await b.close();
