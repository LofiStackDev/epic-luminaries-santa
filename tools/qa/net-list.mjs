import { chromium } from 'playwright';
const [url, W = '1440', H = '900'] = process.argv.slice(2);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: +W, height: +H } });
const rows = [];
p.on('requestfinished', async (r) => { try { const s = await r.sizes(); rows.push([Math.round(s.responseBodySize / 1024), r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)]) } catch {} });
await p.goto(url, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(5000);
rows.sort((a, b) => b[0] - a[0]); console.log(rows.slice(0, 25).map(r => r.join('KB  ')).join('\n')); console.log('total KB', rows.reduce((a, r) => a + r[0], 0));
await b.close();
