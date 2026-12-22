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
  locator(
    selector: string,
    options?: { hasText: RegExp | string },
  ): {
    first(): {
      click(): Promise<void>;
      isVisible(): Promise<boolean>;
      waitFor(): Promise<void>;
    };
  };
  content?(): Promise<string>;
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

import { closingOnFailure } from './closing-on-failure.js';
import { withEphemeralPostgres, LINEAGE_INSTALL_VOLUME } from './postgres.js';
import { prepareLineStockWorld } from './line-stock-world.js';
import { COMPANY } from '../agent/agent-world.js';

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
  const target = page.locator('main button', { hasText: label }).first();
  if (!(await target.isVisible())) {
    // Record actions sit in the page's "More" menu (a disclosure).
    await page
      .locator('summary[aria-label="More record actions"]')
      .first()
      .click();
  }
  await target.click();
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
    const browser = await closingOnFailure(
      () => w.close(),
      () => chromium.launch(),
    );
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
      (globalThis as { lastPage?: Page }).lastPage = page;
      const open = async (surface: string, record: string) => {
        // The record page's company is its get query's scope parameter.
        const scope = surface
          .replace(':surface.', ':parameter.')
          .replace(/_detail$/u, '_get_legal_entity_scope');
        await page.goto(
          `${w.app.baseUrl}/?surface=${encodeURIComponent(surface)}&record=${record}&${encodeURIComponent(scope)}=${COMPANY}`,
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

      // Take parts from stock: the record's action prepares the slip
      // (Review, then Confirm). Nothing leaves stock here.
      await pressCommand(page, /Take parts from stock/u);
      for (const step of [/Review/u, /Confirm/u]) {
        const button = page.locator('main button', { hasText: step }).first();
        await button.waitFor();
        await button.click();
        await page.waitForLoadState('networkidle');
      }
      await page
        .locator('main', { hasText: /: done/u })
        .first()
        .waitFor();
      const [slip] = await w.slips(rp4.recordId);
      if (!slip) throw new Error('no slip was prepared');
      // The record's panel: the slip is Ready; its row opens the slip page,
      // where the kernel's review lets a person confirm the stock move.
      await open(DETAIL, rp4.recordId);
      await shoot(page, '2-slip-ready');
      const openSlip = page
        .locator('main button, main a', { hasText: /Open parts slip/u })
        .first();
      await openSlip.waitFor();
      await openSlip.click();
      await page.waitForLoadState('networkidle');
      await page.locator('main', { hasText: slip.name }).first().waitFor();
      await pressCommand(page, /^Take from stock$/u);
      const review = page
        .locator('main button', { hasText: /Confirm/u })
        .first();
      await review.waitFor();
      await shoot(page, '3-take-review');
      await review.click();
      await page.waitForLoadState('networkidle');
      await page
        .locator('main', { hasText: /complete/u })
        .first()
        .waitFor();
      await open(DETAIL, rp4.recordId);
      await shoot(page, '4-after');

      // Not enough stock: 20 of an item the van holds 8 of.
      const rp8 = await w.order('RP-8', [
        { description: 'Hydraulic hose', qty: '20', item: w.item, price: '85' },
      ]);
      w.succeeded(await w.take(rp8.recordId));
      const [short] = await w.slips(rp8.recordId);
      await open(SLIP_DETAIL, short!.id);
      await pressCommand(page, /^Take from stock$/u);
      const confirm = page
        .locator('main button', { hasText: /Confirm/u })
        .first();
      await confirm.waitFor();
      await confirm.click();
      await page.waitForLoadState('networkidle');
      await page
        .locator('body', { hasText: /Not enough stock/u })
        .first()
        .waitFor();
      await shoot(page, '5-not-enough-stock');
    } catch (error) {
      console.error(
        'PAGE',
        await (globalThis as { lastPage?: Page }).lastPage?.content?.(),
      );
      throw error;
    } finally {
      await browser.close();
      await w.close();
    }
  },
  LINEAGE_INSTALL_VOLUME,
);
