// postgres-suite: postgres-991 (estimate 120 s)
/**
 * BLOCKS-PROOF-1 (h) by clicking, in a real browser: a company with field
 * reports, a type no code names, puts the rule "closed only when every device
 * is checked" on them itself in Customize, and then meets it on its pages.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  ANSWER,
  DEVICE,
  REPORT,
  REPORT_STEPS,
} from '../helpers/blocks-proof-service.js';
import { clicksOn } from '../helpers/happened-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { N, field, relation } from '../helpers/proof-names.js';
import { composeSteps, initialOf } from '../helpers/three-in-one-setup.js';

/** Everything but the rule the owner clicks together below. */
const BEFORE = REPORT_STEPS.filter(
  ({ name }) => !name.startsWith('Close on ') && name !== 'The report on paper',
);

test('(h) an owner sets the rule and meets it', { timeout: 900_000 }, () =>
  withEphemeralPostgres(
    'blocks-proof-clicks',
    async ({ connection: c }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const tenantSlug = 'blocks-proof-clicks';
      const app = await startComposedApplication({
        compiledApplication: initialOf(composeSteps(BEFORE)).compiled,
        databaseUrl,
        port: 0,
        tenantSlug,
      });
      const { o, page, close } = await clicksOn(app.baseUrl);
      try {
        page.setDefaultTimeout(60_000);
        await page.goto(`${app.baseUrl}/?customize`);
        const form = page
          .locator('form')
          .filter({ has: page.locator('input[value="linkedHereIn"]') })
          .filter({ hasText: 'Field reports' })
          .filter({ hasText: 'Checked devices' });
        assert.equal(await form.count(), 1, 'one form for this rule');
        await page.locator('details').evaluateAll((all) => {
          for (const one of all) one.setAttribute('open', '');
        });
        await form
          .locator('select[name="operationId"]')
          .selectOption({ label: 'Close (to Closed)' });
        await form
          .getByRole('checkbox', { name: 'Checked', exact: true })
          .check();
        await form
          .getByRole('button', { name: 'Add rule on an action' })
          .click();
        await page
          .getByRole('button', { name: 'Approve', exact: true })
          .click();
        await page.getByRole('button', { name: 'Activate now' }).click();
        await page.locator('[data-customize-result="activated"]').waitFor();

        await o.home();
        await o.sidebar('Field reports');
        await o.press('New');
        await o.fill('Name', 'Quarry in April');
        await o.press('Save');
        await o.sidebar('Field reports');
        await o.open('Quarry in April');
        const report = o.record();
        const address = page.url();
        // Two devices with one question each, written down beside the page.
        const world = worldOver(
          app.runtime,
          String(c.database),
          databaseUrl,
          tenantSlug,
        );
        for (const [name, answered] of [
          ['North scale', true],
          ['Barrier', false],
        ] as const) {
          const recordId = randomUUID();
          await world.invoke(`${DEVICE}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [field(`${DEVICE}_name`)]: name,
              [field(`${DEVICE}_of_these`)]: '1',
            },
            relations: { [relation(`${DEVICE}_field_report`)]: report },
          });
          await world.invoke(`${ANSWER}_create`, {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [field(`${ANSWER}_line_number`)]: '1',
              [field(`${ANSWER}_question`)]: 'Dry?',
              ...(answered && {
                [field(`${ANSWER}_answer`)]: `${N}option.${ANSWER}_answer_good`,
              }),
            },
            relations: { [relation(`${ANSWER}_parent`)]: recordId },
          });
        }
        const checks = async (name: string) => {
          await o.sidebar('Checked devices');
          await o.open(name);
        };
        await checks('North scale');
        await o.press('Checked');
        await o.press('Confirm Checked');
        await page.goto(address);
        await o.press('Close');
        assert.match(await o.pressRefused('Confirm Close'), /Barrier/u);
        await checks('Barrier');
        // Its question has no answer yet.
        await o.press('Checked');
        assert.match(await o.pressRefused('Confirm Checked'), /Answer/u);
        const { recordId, revision } = (
          await world.list(`${N}query.${ANSWER}_list`)
        ).find(({ values }) => !values[field(`${ANSWER}_answer`)])!;
        await world.invoke(`${ANSWER}_update`, {
          recordId,
          expectedRevision: revision,
          patch: {
            [field(`${ANSWER}_answer`)]: `${N}option.${ANSWER}_answer_bad`,
          },
        });
        await checks('Barrier');
        await o.press('Checked');
        await o.press('Confirm Checked');
        await page.goto(address);
        await o.press('Close');
        await o.press('Confirm Close');
        await page.goto(address);
        assert.match(await o.text(), /Closed/u);
        assert.equal(
          (await world.read(REPORT, report)).values[
            `${N}derived_state_field.machine.${REPORT}`
          ],
          `${N}state.${REPORT}_closed`,
        );
      } finally {
        await close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
