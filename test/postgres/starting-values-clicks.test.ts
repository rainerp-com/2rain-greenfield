// postgres-suite: postgres-481 (estimate 200 s)
/**
 * LOOKUP-KEEP-1 clicked in a real browser: the owner opens Customize, says
 * that a job starts at the hourly price of its customer and otherwise at
 * 95.00, reads what the approver reads, and puts it live. On the form of a new
 * job the price is left empty; the saved job shows 85.00 and where it came
 * from; 80.00 typed over it stays.
 *
 * Jobs and customers are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  HOURLY,
  JOBS,
  OWN_PRICE,
  STARTING_SETUP,
} from '../helpers/starting-values-fixture.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const N = 'northstar.app:';

test(
  'a job starts at the price of its customer, by clicking',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'starting-clicks',
      async ({ connection: c }) => {
        const app = await startComposedApplication({
          compiledApplication: installableRelease(
            composeSteps(STARTING_SETUP).changes.map(({ patch }) => patch),
          ),
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          port: 0,
          tenantSlug: 'starting-clicks',
        });
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const said = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
          await t.test('the owner says what the price starts as', async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            const form = page.locator('form', {
              has: page.locator('input[name="changeKind"]'),
              hasText: 'What a field starts as',
            });
            await form
              .locator('select[name="offer"]')
              .selectOption({ label: 'Hourly price of Jobs' });
            await form.getByRole('button', { name: 'Continue' }).click();
            await page
              .locator('select[name="from"]')
              .selectOption({ label: 'Hourly price of the Customer' });
            await page.locator('input[name="otherwiseAmount"]').fill('95.00');
            await page.getByRole('button', { name: 'Draft change' }).click();
            assert.match(
              await said(),
              /“Hourly price” on Jobs starts as “Hourly price of Customer”; where there is none, 95\.00\. .*what they typed stays\. .*changes no saved record/u,
            );
            for (const step of ['Approve', 'Activate now'] as const) {
              const button = page
                .getByRole('button', { name: step, exact: true })
                .first();
              await button.waitFor().catch(async () => {
                assert.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
              });
              await button.click({ timeout: 120_000 });
              await page.waitForLoadState('load', { timeout: 180_000 });
            }
          });

          const world = worldOver(app.runtime, String(c.database));
          const customer = randomUUID();
          await world.invoke('party_create', {
            recordId: customer,
            values: {
              [`${N}field.party_number`]: 'C-1',
              [`${N}field.party_name`]: 'Agreed',
              [OWN_PRICE]: '85',
            },
            relations: {},
          });
          const open = (id: string, role: string) =>
            page.goto(
              `${app.baseUrl}/?surface=${N}surface.${JOBS}_${role}&record=${id}&${N}parameter.${JOBS}_get_legal_entity_scope=${COMPANY}`,
            );
          const made = await world.create(JOBS, { name: 'Pump' }, { customer });

          await t.test(
            'the page shows the price and where it came from',
            async () => {
              await open(made.recordId, 'detail');
              const words = await said();
              assert.match(words, /Hourly price (?:CAD )?85\.00/u);
              assert.match(
                words,
                /Hourly price comes from Hourly price of Customer/u,
              );
            },
          );
          await t.test('typed over on the form, it stays', async () => {
            await open(made.recordId, 'form');
            assert.match(
              await said(),
              /Leave it empty and it is filled in when you save, from “Hourly price of Customer”\. What you type stays/u,
            );
            assert.equal(
              await page.getByLabel(/looked up|comes from/u).count(),
              0,
            );
            await page.getByLabel(/^Hourly price/u).fill('80.00');
            await page.getByRole('button', { name: /^Save/u }).first().click();
            await page.waitForLoadState('load');
            const { values } = await world.read(JOBS, made.recordId);
            assert.equal(Number(values[HOURLY]), 80);
            await open(made.recordId, 'detail');
            assert.match(await said(), /Typed over: Hourly price of Customer/u);
          });
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
