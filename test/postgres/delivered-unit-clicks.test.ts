// postgres-suite: postgres-186 (estimate 260 s)
/**
 * DELIVER-UNIT-1 clicked in a real browser. The owner chooses in Customize that
 * finishing a job also hands the booked unit over, and that finishing another
 * one takes it back, reads that stock moves with it, approves and activates
 * each. Then a person presses the job's own button, reads which unit moves,
 * from where to where and from when, once with the real time it went out, says
 * yes, and the unit, the booking and the job have moved together.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { chromium } from '@playwright/test';
import pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { draftStockedBooking } from '../../packages/customization/src/index.js';
import { withAgentWorlds } from '../agent/agent-world.js';
import { jobTypes } from '../helpers/delivered-unit-fixture.js';
import { jobsWorld } from '../helpers/delivered-unit-world.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

test('the owner clicks the step together, and a person delivers and collects a unit with it', async () => {
  await withAgentWorlds('delivered-unit-clicks', async (worlds) => {
    const world = await worlds.fresh('delivered-clicks');
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    const at = {
      databaseUrl: world.databaseUrl,
      tenantSlug: world.tenantSlug,
      compiledApplication: world.compiledApplication,
    };
    // FIXTURE: the record types and the booked, stocked unit stand already.
    const opened = await openCustomizeService(at);
    try {
      for (const change of [
        draftStockedBooking(
          JSON.parse(
            readFileSync('apps/web/release/app.authored.json', 'utf8'),
          ),
          'Visit',
          {
            record: 'Equipment',
            itemLink: 'Stock item',
            homeLink: 'Available at',
            outLink: 'Out at',
          },
        ),
        { kind: 'changeSet', patches: jobTypes() },
      ]) {
        const drafted = await opened.service.draft(change, 'visualBuilder');
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        await opened.service.approve(drafted.patchId);
        await opened.service.activate(drafted.patchId);
      }
    } finally {
      await opened.close();
    }
    const app = await startComposedApplication({ ...at, port: 0 });
    const browser = await chromium.launch({
      ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    });
    try {
      const context = await browser.newContext();
      await context.addCookies([
        { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
      ]);
      const page = await context.newPage();
      page.setDefaultTimeout(20_000);
      const said = async () =>
        (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
      const press = async (name: string | RegExp) => {
        // By the text on it: "Next action: Complete" is what a reader hears.
        const button = page
          .locator('main')
          .locator('button, a')
          .filter({
            visible: true,
            hasText:
              typeof name === 'string'
                ? new RegExp(`^\\s*${name}\\s*$`, 'u')
                : name,
          })
          .first();
        await button.waitFor().catch(async () => {
          assert.fail(`no ${String(name)}: ${(await said()).slice(0, 2500)}`);
        });
        await button.click({ timeout: 180_000 });
        await page.waitForLoadState('load', { timeout: 180_000 });
        return said();
      };
      for (const [type, step] of [
        ['Delivery', 'Hand over Equipment'],
        ['Pickup', 'Return Equipment'],
      ] as const) {
        await page.goto(`${app.baseUrl}/?customize`);
        const form = page.locator('form', {
          has: page.locator('legend', {
            hasText: `A move on ${type} also does a step on a linked record`,
          }),
        });
        await form.evaluate((element) => {
          for (let up: Element | null = element; up; up = up.parentElement)
            if (up instanceof HTMLDetailsElement) up.open = true;
        });
        await form
          .locator('select[name="move"]')
          .selectOption({ label: 'Complete · Open → Completed' });
        await form.locator('select[name="step"]').selectOption({
          label: `${step} on the Visit (Visit), and its stock moves with it`,
        });
        await form
          .getByRole('button', { name: 'Review linked step' })
          .click({ timeout: 180_000 });
        await page.waitForLoadState('load');
        assert.match(await said(), /its stock moves with it: one unit/u);
        await press('Approve');
        await press('Activate now');
      }

      const u = await unitStockWorld(world, admin, {
        role: 'equipment',
        values: {},
      });
      const j = jobsWorld(world, admin);
      const s = await u.stockedUnit();
      const v = await u.confirmedVisit(s.unit);
      const finish = async (type: 'delivery' | 'pickup') => {
        const { recordId } = await j.job(type, v.visit);
        await page.goto(
          `${app.baseUrl}/?surface=northstar.app:surface.custom_${type}_list`,
        );
        await page.locator(`main a[href*="${recordId}"]`).first().click();
        await page.waitForLoadState('load');
        return press('Complete');
      };
      const out = await finish('delivery');
      assert.match(out, /Stock: 1 EA of .+ moves from .+ to .+\./u);
      assert.deepEqual(await u.sides(s), [1, 0], 'the review moved it');
      assert.equal((await u.booked(v.bookingId)).state, 'confirmed');
      await press(/^\s*Confirm/u);
      assert.deepEqual(await u.sides(s), [0, 1]);
      assert.equal((await u.booked(v.bookingId)).state, 'inUse');

      const back = await finish('pickup');
      assert.match(back, /Stock: 1 EA of .+ moves from .+ to .+\./u);
      await press(/^\s*Confirm/u);
      assert.deepEqual(await u.sides(s), [1, 0]);
      assert.equal((await u.booked(v.bookingId)).state, 'returned');
    } finally {
      await browser.close();
      await app.close();
      await admin.end();
      await world.close();
    }
  });
});
