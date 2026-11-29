// Shoot one URL at 1440 and 390. Usage: node tools/ux-shots/page.mjs <url> <out> <name>
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(process.cwd() + '/apps/web/package.json');
const { chromium } = require('@playwright/test');
const [url, out, name] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const b = await chromium.launch(); const p = await b.newPage();
for (const [w, h] of [[1440, 900], [390, 844]]) {
  await p.setViewportSize({ width: w, height: h });
  await p.goto(url);
  const sh = await p.evaluate(() => document.documentElement.scrollHeight);
  await p.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: true, clip: { x: 0, y: 0, width: w, height: Math.min(sh, 2200) } });
}
await b.close();
