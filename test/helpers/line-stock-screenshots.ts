/**
 * PARTS-FROM-STOCK slice 1: screenshots of the whole repair order page at
 * 1280 and 390 wide (docs/execution/screenshots/PARTS-FROM-STOCK-1/):
 * before taking, the take review, after (the slip Taken), and the refusal
 * for not enough stock. Run: node --import tsx test/helpers/line-stock-screenshots.ts
 */
import { mkdirSync } from 'node:fs';

import { createRequire } from 'node:module';

// The environment's pre-installed Playwright (not a repository dependency).
type Page = {
  setViewportSize(size: { width: number; height: number }): Promise<void>;
  waitForTimeout(ms: number): Promise<void>;
  screenshot(options: { path: string; fullPage: boolean }): Promise<unknown>;
  getByRole(
    role: string,
    options: { name: RegExp },
  ): {
    count(): Promise<number>;
    first(): { click(): Promise<void> };
  };
  waitForLoadState(state: string): Promise<void>;
  goto(url: string): Promise<unknown>;
};
const { chromium } = createRequire(__filename)('playwright') as {
  chromium: {
    launch(): Promise<{
      newContext(options: object): Promise<{
        addCookies(cookies: object[]): Promise<void>;
        newPage(): Promise<Page>;
      }>;
      close(): Promise<void>;
    }>;
  };
};

import { withEphemeralPostgres, LINEAGE_INSTALL_VOLUME } from './postgres.js';
import { prepareLineStockWorld } from './line-stock-world.js';

const OUT = 'docs/execution/screenshots/PARTS-FROM-STOCK-1';
const DETAIL = 'northstar.app:surface.custom_repair_order_detail';
const SLIP_DETAIL =
  'northstar.app:surface.custom_repair_order_lines_stock_slip_detail';

async function shoot(page: Page, name: string) {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(150);
    await page.screenshot({
      path: `${OUT}/${name}-${String(width)}.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

async function pressCommand(page: Page, label: RegExp) {
  const menu = page.getByRole('button', { name: /Record actions/u });
  if (await menu.count()) await menu.first().click();
  await page.getByRole('button', { name: label }).first().click();
  await page.waitForLoadState('networkidle');
}

void withEphemeralPostgres(
  'line-stock-screens',
  async ({ connection, pool }) => {
    mkdirSync(OUT, { recursive: true });
    const w = await prepareLineStockWorld(
      connection,
      pool,
      'line-stock-screens',
    );
    const browser = await chromium.launch();
    try {
      const context = await browser.newContext({ deviceScaleFactor: 2 });
      const url = new URL(w.app.baseUrl);
      await context.addCookies([
        {
          name: 'northstar-demo-actor',
          value: 'manager',
          domain: url.hostname,
          path: '/',
        },
      ]);
      const page = await context.newPage();
      const open = async (surface: string, record: string) => {
        await page.goto(
          `${w.app.baseUrl}/?surface=${encodeURIComponent(surface)}&record=${record}`,
        );
        await page.waitForLoadState('networkidle');
      };
      const rp4 = await w.order('RP-4', [
        { description: 'Hydraulic hose', qty: '2', item: w.item, price: '85' },
        { description: 'Labour', qty: '1.5', item: w.labour, price: '135' },
        { description: 'Shop supplies', qty: '1', price: '12' },
      ]);
      await open(DETAIL, rp4.recordId);
      await shoot(page, '1-before');

      // Take parts from stock: the record's action prepares the slip.
      await pressCommand(page, /Take parts from stock/u);
      const confirm = page.getByRole('button', {
        name: /^(Confirm|Run|Take parts from stock)$/u,
      });
      if (await confirm.count()) {
        await confirm.first().click();
        await page.waitForLoadState('networkidle');
      }
      const [slip] = await w.slips(rp4.recordId);
      if (!slip) throw new Error('no slip was prepared');
      await open(SLIP_DETAIL, slip.id);
      // The kernel's review of the slip, before anything moves.
      await pressCommand(page, /Take from stock/u);
      await shoot(page, '2-take-review');
      await page
        .getByRole('button', { name: /Confirm/u })
        .first()
        .click();
      await page.waitForLoadState('networkidle');
      await open(DETAIL, rp4.recordId);
      await shoot(page, '3-after');

      // Not enough stock.
      const rp8 = await w.order('RP-8', [
        { description: 'Hydraulic hose', qty: '20', item: w.item, price: '85' },
      ]);
      await w.take(rp8.recordId);
      const [short] = await w.slips(rp8.recordId);
      await open(SLIP_DETAIL, short!.id);
      await pressCommand(page, /Take from stock/u);
      await page
        .getByRole('button', { name: /Confirm/u })
        .first()
        .click();
      await page.waitForLoadState('networkidle');
      await shoot(page, '4-not-enough-stock');
    } finally {
      await browser.close();
      await w.close();
    }
  },
  LINEAGE_INSTALL_VOLUME,
);
