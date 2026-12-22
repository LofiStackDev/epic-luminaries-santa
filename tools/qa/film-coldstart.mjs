// usage: node film-coldstart.mjs <url> [width] [height] [mbps]   (GPU=1 for the real GPU)
// Cold cache + throttled network. Scrolls 1 s after load and reports how long the film stays frozen.
import { chromium } from 'playwright';
const [url, W = '1440', H = '900', MBPS = '25'] = process.argv.slice(2);
const browser = await chromium.launch({ args: process.env.GPU ? ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] : [] });
const ctx = await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: +W < 700 ? 3 : 1, isMobile: +W < 700, hasTouch: +W < 700 });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: (+MBPS * 1e6) / 8, uploadThroughput: 5e5 });
const t0 = Date.now();
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
const tLoad = Date.now() - t0;
await page.evaluate(() => { const v0 = document.getElementById('film-video'); window.__shown = -1; window.__shownN = 0; if (v0 && v0.requestVideoFrameCallback) { const cb = (_, m) => { window.__shown = m.mediaTime * 36; window.__shownN++; v0.requestVideoFrameCallback(cb) }; v0.requestVideoFrameCallback(cb) } window.__rec = []; const s = performance.now(); const f = () => { const v = document.getElementById('film-video'); const p = window.__film ? window.__film() : window.__shown; window.__rec.push([Math.round(performance.now() - s), +p.toFixed?.(1) ?? p, Math.round(scrollY)]); if (performance.now() - s < 14000) requestAnimationFrame(f) }; requestAnimationFrame(f) });
await page.waitForTimeout(1500);
for (let i = 0; i < 60; i++) { await page.mouse.wheel(0, 60); await page.waitForTimeout(60); }
await page.waitForTimeout(9500);
const rec = await page.evaluate(() => window.__rec);
const scrolled = rec.find(r => r[2] > 50); const moved = rec.find(r => r[1] > 3);
const lag = moved && scrolled ? moved[0] - scrolled[0] : null;
const sample = rec.filter((_, i) => i % 40 === 0).map(r => `${r[0]}ms:f${r[1]}@${r[2]}`).join(' ');
console.log(JSON.stringify({ mbps: +MBPS, loadMs: tLoad, firstScrollAt: scrolled?.[0], filmFirstMovedAt: moved?.[0], frozenMs: lag, final: rec[rec.length - 1] }));
console.log(sample);
await browser.close();
