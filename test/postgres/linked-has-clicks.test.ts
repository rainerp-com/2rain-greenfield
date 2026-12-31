// postgres-suite: postgres-1085 (estimate 150 s)
/**
 * OUTSIDE-1-A3 clicked in a real browser: the owner opens Customize, says that
 * "Open it" needs an accepted Permit of the Vendle that is good until the Quimby
 * ends, and that "Get ready" needs a note only when there is none; reads what
 * the approver reads and puts both live. Then presses on the pages of two
 * Quimbys. Made-up types.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Locator } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { parseCustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  field,
  LINKED_HAS_DESIGN,
  NS,
  QUIMBY,
  relation,
  state,
} from '../helpers/linked-has-design.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const PERMIT_OF_VENDLE = `${relation('quimby_vendle')}|${relation('permit_vendle')}`;

test('needs a valid permit, by clicking', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'linked-has-clicks',
    async ({ connection: c }) => {
      const app = await startComposedApplication({
        compiledApplication: installableRelease(
          LINKED_HAS_DESIGN.map((patch) => {
            const read = parseCustomizationPatch(patch);
            assert.ok(read.status === 'parsed', JSON.stringify(read));
            return read.patch;
          }),
        ),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'linked-has-clicks',
      });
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
          (await page.locator('body').innerText()).replace(/\s+/gu, ' ');
        const world = worldOver(app.runtime, String(c.database));
        /** A Quimby that ends in May, of a Vendle with a Permit until then. */
        const quimby = async (name: string, until: string) => {
          const vendle = randomUUID();
          await world.invoke('custom_vendle_create', {
            recordId: vendle,
            values: { [field('vendle_name')]: `V ${name}` },
            relations: {},
          });
          const permit = await world.create(
            'custom_permit',
            { name: `P ${name}`, good_until: until },
            { vendle },
          );
          const { outcome } = await world.invoke(
            'custom_permit_action_accept',
            {
              recordId: permit.recordId,
              expectedRevision: permit.revision,
            },
          );
          assert.equal(outcome, 'succeeded');
          const made = await world.create(
            'custom_quimby',
            { name, ends_on: '2027-05-10' },
            { vendle },
          );
          return made.recordId;
        };
        const good = await quimby('Good', '2027-05-10');
        const late = await quimby('Late', '2027-05-09');

        const addRule = (form: Locator) =>
          form.getByRole('button', { name: 'Add rule on an action' }).click();
        /** The rule form of a Quimby that posts this value. */
        const ruleForm = async (posts: string, action: string) => {
          await page.goto(`${app.baseUrl}/?customize`);
          const form = page
            .locator('form')
            .filter({
              has: page.locator(`input[name="entityId"][value="${QUIMBY}"]`),
            })
            .filter({ has: page.locator(`input[value="${posts}"]`) })
            .first();
          await form
            .locator('select[name="operationId"]')
            .selectOption({ label: action });
          return form;
        };
        const putLive = async () => {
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
        };

        await t.test('which record, which stage, until when', async () => {
          await addRule(await ruleForm('linkedHas', 'Open it (to Open)'));
          assert.match(await said(), /What has to be there\?/u);
          const which = page.locator('form[data-customize-form="linkedHas"]');
          await which
            .locator('select[name="named"]')
            .selectOption({ label: 'Permit that names its Vendle' });
          await which.getByRole('button', { name: 'Next' }).click();
          assert.match(
            await said(),
            /Which Permit will do\?.*“Open it” of Quimby needs at least one Permit that names its Vendle/u,
          );
          // Nothing is ticked yet: it is said, and what was chosen stays.
          await addRule(which);
          assert.match(await said(), /Tick at least one stage/u);
          await which
            .locator(`input[name="stage:${state('permit_accepted')}"]`)
            .check();
          await which
            .locator('select[name="untilTheirs"]')
            .selectOption({ label: 'Good until' });
          await which
            .locator('select[name="untilOwn"]')
            .selectOption({ label: 'Ends on' });
          await addRule(which);
          assert.match(
            await said(),
            /Open it on Quimby is refused unless there is a Permit record that names its Vendle and is Accepted, with “Good until” not before its “Ends on”\./u,
          );
          await putLive();
        });

        await t.test('a note only when there is none', async () => {
          const form = await ruleForm(
            field('quimby_note'),
            'Get ready (to Ready)',
          );
          await form
            .locator('select[name="askedOf"]')
            .selectOption({ index: 1 });
          await addRule(form);
          const rows = page.locator('form[data-customize-form="askedOf"]');
          await rows
            .locator('select[name="namer1Is"]')
            .selectOption({ label: 'none' });
          await rows
            .locator('select[name="namer1Of"]')
            .selectOption(PERMIT_OF_VENDLE);
          await rows.locator('input[name="namer1Stages"]').fill('Lost');
          await addRule(rows);
          assert.match(await said(), /Permit has no stage "Lost"/u);
          await rows.locator('input[name="namer1Stages"]').fill('Accepted');
          await rows
            .locator('select[name="namer1Theirs"]')
            .selectOption({ label: 'Permit: Good until' });
          await rows
            .locator('select[name="namer1Own"]')
            .selectOption({ label: 'Ends on' });
          await addRule(rows);
          const review = await said();
          assert.match(
            review,
            /It is asked only when there is no Permit record that names its Vendle and is Accepted, with “Good until” not before its “Ends on”\./u,
          );
          assert.match(
            review,
            /Of the last 2 Quimby that changed last, it would be asked of 1 as they are now\./u,
          );
          await putLive();
        });

        const press = async (id: string, action: string) => {
          await page.goto(
            `${app.baseUrl}/?surface=${NS}:surface.custom_quimby_detail&record=${id}&${NS}:parameter.custom_quimby_get_legal_entity_scope=${COMPANY}`,
          );
          await page.locator('main details').evaluateAll((menus) => {
            for (const menu of menus) (menu as HTMLDetailsElement).open = true;
          });
          const button = page
            .getByRole('button', { name: action, exact: true })
            .first();
          await button.waitFor().catch(async () => {
            assert.fail(`no ${action}: ${(await said()).slice(0, 1500)}`);
          });
          await button.click();
          await page.waitForLoadState('load');
          const yes = page.getByRole('button', { name: /^Confirm/u });
          if (await yes.count()) {
            await yes.first().click();
            await page.waitForLoadState('load');
          }
          return said();
        };
        const stands = async (id: string, stage: string) => {
          const { values } = await world.read('custom_quimby', id);
          return Object.values(values).includes(state(`quimby_${stage}`));
        };
        await t.test('two Quimbys, two actions', async () => {
          assert.match(
            await press(late, 'Open it'),
            /Late needs a Permit record that names its Vendle and is Accepted, .*There is none\. Permit P Late is Accepted, but “Good until” there is earlier or empty\./u,
          );
          assert.match(
            await press(late, 'Get ready'),
            /“Note” on Late is empty/u,
          );
          assert.equal(await stands(late, 'draft'), true);
          const done = await press(good, 'Open it');
          assert.equal(await stands(good, 'open'), true, done.slice(0, 1500));
          const other = await quimby('Third', '2027-12-31');
          const ready = await press(other, 'Get ready');
          assert.equal(
            await stands(other, 'ready'),
            true,
            ready.slice(0, 1500),
          );
        });
      } finally {
        await browser.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
