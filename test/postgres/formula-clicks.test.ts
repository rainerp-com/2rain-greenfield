// postgres-suite: postgres-774 (estimate 200 s)
/**
 * FORMULAS-1 in Chromium: on a record type of its own a company writes, by hand
 * in Customize, a full name from two texts, "Overdue" as yes or no, the end of
 * a month plus 30 days, and a share that can divide by nothing. The names
 * belong to this test alone.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const N = 'northstar.app:';
const LENT = 'custom_lent_boat';
const lentBoat = {
  kind: 'addRecordType',
  label: 'Lent boat',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'First name', type: 'text' },
    { label: 'Last name', type: 'text' },
    { label: 'Full name', type: 'text' },
    { label: 'Lent on', type: 'date' },
    { label: 'Back by', type: 'date' },
    { label: 'Pay by', type: 'date' },
    { label: 'Price', type: 'decimal', scale: 2 },
    { label: 'Rowers', type: 'decimal', scale: 0 },
    { label: 'Share', type: 'decimal', scale: 2 },
  ],
};

test('formulas written by hand in Customize', { timeout: 900_000 }, () =>
  withEphemeralPostgres(
    'formula-clicks',
    async ({ connection: c }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const app = await startComposedApplication({
        compiledApplication: installableRelease([
          lentBoat,
        ] as unknown as CustomizationPatch[]),
        databaseUrl,
        port: 0,
        tenantSlug: 'formula-clicks',
      });
      const world = worldOver(app.runtime, String(c.database), databaseUrl);
      const browser = await chromium.launch(
        existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {},
      );
      try {
        const context = await browser.newContext();
        await context.addCookies([
          { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(30_000);
        const said = async () =>
          (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
        const shot = async (name: string) => {
          if (process.env.FORMULA_SHOTS)
            await page.screenshot({
              path: `${process.env.FORMULA_SHOTS}-${name}.png`,
              fullPage: true,
            });
        };
        const write = async (
          fills: { readonly field: string } | { readonly fresh: string },
          formula: string,
        ) => {
          await page.goto(
            `${app.baseUrl}/?customize&formula=${N}entity.${LENT}`,
          );
          const form = page.locator('form[data-customize-form="formula"]');
          const field = form.getByLabel('Field the formula fills');
          if ('field' in fills)
            await field.selectOption({ label: fills.field });
          else {
            await field.selectOption({
              label: 'A new value (worked out when somebody looks)',
            });
            await form.getByLabel('Name of the new value').fill(fills.fresh);
          }
          await form.locator('textarea[name="formula"]').fill(formula);
        };
        const draft = async () => {
          await page
            .getByRole('button', { name: 'Draft formula', exact: true })
            .click({ timeout: 180_000 });
          await page.waitForLoadState('load', { timeout: 180_000 });
          return said();
        };
        const live = async (name: string) => {
          const review = await draft();
          await shot(name);
          for (const step of ['Approve', 'Activate now'] as const) {
            const button = page
              .getByRole('button', { name: step, exact: true })
              .first();
            await button.waitFor().catch(async () => {
              assert.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
            });
            await button.click({ timeout: 180_000 });
            await page.waitForLoadState('load', { timeout: 180_000 });
          }
          return review;
        };

        const full = 'CONCAT([First name]; " "; [Last name])';
        await write({ field: 'Full name' }, full);
        // What the review says is what the person typed, sign for sign.
        assert.ok((await live('full-name')).includes(full));

        // A stored field does not change overnight, so it takes no TODAY.
        await write({ field: 'Pay by' }, 'today() + 30');
        assert.match(await draft(), /worked out when somebody looks/u);
        await shot('today-refused');
        await write({ field: 'Pay by' }, 'EOMONTH([Lent on], 0) + 30');
        await live('pay-by');
        await write({ field: 'Share' }, '[Price] / [Rowers]');
        await live('share');
        await write({ fresh: 'Overdue' }, '[Back by] < TODAY()');
        await live('overdue');
        // A text that asks what day it is, tried with a sample first.
        const state = 'IF([Back by] < TODAY(); "late"; "in time")';
        await write({ fresh: 'State' }, state);
        await page.getByLabel('Back by', { exact: true }).fill('2020-01-01');
        await page.getByRole('button', { name: 'Check with samples' }).click();
        await page.waitForLoadState('load');
        assert.match(await said(), /With these samples, State is late\./u);
        assert.ok((await live('state')).includes(state));
        // Ten to the power of 37 does not fit a number with two places.
        await write(
          { fresh: 'Grains' },
          'IF(TODAY() > DATE(2020, 1, 1), POWER(10, [Rowers] + 34), 0)',
        );
        await live('grains');

        const made = async (values: Record<string, string>) => {
          const recordId = randomUUID();
          const done = await world.invoke(`${LENT}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: Object.fromEntries(
              Object.entries(values).map(([local, value]) => [
                `${N}field.${LENT}_${local}`,
                value,
              ]),
            ),
            relations: {},
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return recordId;
        };
        const read = async (id: string, name: string) => {
          await page.goto(
            `${app.baseUrl}/?surface=${N}surface.${LENT}_detail&record=${id}&${N}parameter.${LENT}_get_legal_entity_scope=${COMPANY}`,
          );
          // Eight details stand open; the rest is one press further.
          await page.locator('main details').evaluateAll((all) => {
            for (const one of all) (one as HTMLDetailsElement).open = true;
          });
          await shot(name);
          return said();
        };
        const late = await read(
          await made({
            name: 'Blue boat',
            first_name: 'Ada',
            last_name: 'Reed',
            lent_on: '2024-02-10',
            back_by: '2024-02-12',
            price: '100',
            rowers: '3',
          }),
          'late',
        );
        assert.match(late, /Full name Ada Reed/u);
        // 29 February 2024 and thirty days.
        assert.match(late, /Pay by (?:2024-03-30|Mar 30, 2024|30 Mar 2024)/u);
        assert.match(late, /Share 33\.33/u);
        assert.match(late, /Overdue Yes/u);
        assert.match(late, /State late/u);
        // The page opens, and the figure that is too large stays empty.
        assert.doesNotMatch(late, /Grains 1/u);
        const early = await read(
          await made({
            name: 'Red boat',
            first_name: 'Ada',
            lent_on: '2024-01-31',
            back_by: '2999-01-01',
            price: '100',
            rowers: '0',
          }),
          'early',
        );
        assert.match(early, /Full name Ada(?! Reed)/u);
        assert.match(early, /Overdue No/u);
        assert.match(early, /State in time/u);
        assert.match(early, /Grains 10,?000/u);
        // Never nought: empty, and it says why.
        assert.match(
          early,
          /Share Cannot be worked out\. It divides by nothing\./u,
        );
      } finally {
        await browser.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
