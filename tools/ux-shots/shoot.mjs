// UX lane screenshot tour (throwaway branch, never merged).
// Usage: node tools/ux-shots/shoot.mjs <baseUrl> <outDir> <tag>
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(process.cwd() + '/apps/web/package.json');
const { chromium } = require('@playwright/test');

const [base, out, tag = 'app'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const index = [];
const browser = await chromium.launch();
const page = await browser.newPage();
page.setDefaultTimeout(60_000);
const VIEW = { 1440: { width: 1440, height: 900 }, 390: { width: 390, height: 844 } };
const safe = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

async function shot(name, vw) {
  const file = `${out}/${tag}-${name}-${vw}.png`;
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.screenshot({ path: file, fullPage: true, clip: { x: 0, y: 0, width: vw, height: Math.min(h, vw === 390 ? 2200 : 1800) } });
  index.push({ name, vw, url: page.url(), file });
}
async function step(label, fn) {
  try { await fn(); } catch (e) { index.push({ name: label, error: String(e).slice(0, 300) }); console.log('STEP FAILED', label, String(e).slice(0, 200)); }
}

await page.setViewportSize(VIEW[1440]);
await page.goto(base + '/');
const nav = await page.locator('nav a[href]').evaluateAll((as) =>
  as.map((a) => ({ name: a.textContent.trim().replace(/\s+/g, ' ').replace(/[›0-9]+$/, ''), href: a.href })),
);
const seen = new Set();
const dests = nav.filter((d) => d.href.startsWith('http') && !seen.has(d.href) && seen.add(d.href));
writeFileSync(`${out}/${tag}-nav.json`, JSON.stringify(dests, null, 1));

// Find one list with rows, its first record and its New form (desktop).
let listUrl, recordUrl, newUrl;
for (const d of dests) {
  await page.goto(d.href).catch(() => {});
  const link = page.locator('main tbody tr a[href*="record="]').first();
  if (!(await link.count())) continue;
  listUrl = page.url();
  recordUrl = await link.getAttribute('href');
  const add = page.getByRole('link', { name: 'New', exact: true }).first();
  if (await add.count()) newUrl = await add.getAttribute('href');
  break;
}
const abs = (u) => (u && u.startsWith('http') ? u : u ? base + u : undefined);

for (const vw of [1440, 390]) {
  await page.setViewportSize(VIEW[vw]);
  await step('home', async () => { await page.goto(base + '/'); await shot('home', vw); });
  if (vw === 390)
    await step('menu', async () => { await page.locator('summary').first().click(); await shot('home-menu-open', vw); });
  for (const d of dests.slice(0, 26))
    await step('nav ' + d.name, async () => { await page.goto(d.href); await shot('nav-' + safe(d.name), vw); });
  if (listUrl)
    await step('empty search', async () => {
      await page.goto(listUrl);
      const search = page.locator('main input[type="search"], main input[name*="search" i], main input[placeholder^="Search"]').first();
      await search.fill('zzqqxx-nothing-matches');
      await search.press('Enter');
      await page.waitForLoadState('load');
      await shot('list-empty-search', vw);
    });
  if (recordUrl) await step('record', async () => { await page.goto(abs(recordUrl)); await shot('record', vw); });
  if (newUrl)
    await step('new form', async () => {
      await page.goto(abs(newUrl));
      await shot('new-form', vw);
    });
  await step('customize', async () => { await page.goto(base + '/?customize'); await shot('customize', vw); });
  await step('unknown surface', async () => { await page.goto(base + '/?surface=does-not-exist'); await shot('error-unknown-surface', vw); });
  // A refused document action: a new sales order placed with nothing filled in.
  await step('refused place', async () => {
    const so = dests.find((d) => /Sales orders/.test(d.name));
    if (!so) return;
    await page.goto(so.href);
    await page.getByRole('link', { name: 'New', exact: true }).first().click();
    await page.waitForLoadState('load');
    await shot('new-sales-order', vw);
    await page.getByRole('button', { name: 'Save and place' }).click();
    await page.waitForLoadState('load');
    await shot('new-sales-order-refused', vw);
  });
}
// Last: an empty Save on a master's New form (it may create a record).
if (newUrl)
  await step('empty save', async () => {
    await page.setViewportSize(VIEW[1440]);
    await page.goto(abs(newUrl));
    await page.getByRole('button', { name: /^Save/ }).first().click();
    await page.waitForLoadState('load');
    await shot('new-form-empty-save', 1440);
  });
writeFileSync(`${out}/${tag}-index.json`, JSON.stringify(index, null, 1));
await browser.close();
console.log('SHOTS', index.length);
