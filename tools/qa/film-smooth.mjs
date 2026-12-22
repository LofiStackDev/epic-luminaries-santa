// usage: node film-smooth.mjs <url> [width] [height]   (GPU=1 to use the real GPU)
import { chromium } from 'playwright';
const [url, W = '1440', H = '900'] = process.argv.slice(2);
const browser = await chromium.launch({ args: process.env.GPU ? ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: +W < 700 ? 3 : 1, isMobile: +W < 700, hasTouch: +W < 700 });
await page.goto(url, { waitUntil: 'load' });
if (await page.$('#loader-actions')) { await page.waitForSelector('#loader-actions:not([hidden])', { timeout: 120000 }); await page.click('#enter-quiet'); }
await page.waitForTimeout(2000);
// record every animation frame: its duration and the film position drawn
await page.evaluate(() => { window.__rec = []; let last = performance.now(); const f = (t) => { window.__rec.push([t - last, window.__film ? window.__film() : (document.getElementById('film-video') ? document.getElementById('film-video').currentTime * 36 : -1), scrollY]); last = t; if (window.__rec.length < 600) requestAnimationFrame(f) }; requestAnimationFrame(f) });
// a steady, human-like scroll: wheel ticks every 50 ms
for (let i = 0; i < 110; i++) { await page.mouse.wheel(0, 70); await page.waitForTimeout(50); }
await page.waitForTimeout(1500);
const rec = await page.evaluate(() => window.__rec);
const dts = rec.map(r => r[0]).slice(5); const sorted = [...dts].sort((a, b) => a - b);
const pos = rec.map(r => r[1]).filter(p => p >= 0);
const steps = []; for (let i = 1; i < pos.length; i++) { const d = pos[i] - pos[i - 1]; if (d !== 0) steps.push(Math.abs(d)); }
const s2 = [...steps].sort((a, b) => a - b);
const gpu = await page.evaluate(() => { try { const g = document.createElement('canvas').getContext('webgl'); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) } catch { return 'n/a' } });
console.log(JSON.stringify({ gpu: gpu.slice(0, 60), frames: dts.length, fps: Math.round(1000 / (dts.reduce((a, b) => a + b, 0) / dts.length)), p95ms: Math.round(sorted[Math.floor(sorted.length * .95)]), worstMs: Math.round(sorted[sorted.length - 1]), filmReached: pos.length ? +pos[pos.length - 1].toFixed(1) : null, stepsDrawn: steps.length, medianStep: s2.length ? +s2[Math.floor(s2.length / 2)].toFixed(2) : null, p95Step: s2.length ? +s2[Math.floor(s2.length * .95)].toFixed(2) : null, maxStep: s2.length ? +s2[s2.length - 1].toFixed(2) : null }));
await browser.close();
