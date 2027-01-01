// postgres-suite: postgres-869 (estimate 60 s)
/**
 * STAR-1 on PostgreSQL: a form with lines is marked as every other. What an
 * answer on the header or on a line makes a must is marked there, at once, and
 * the save is refused without it. Test cases only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY } from '../agent/agent-world.js';
import { LINE_STEPS, LINE_WORDS } from '../helpers/form-musts-design.js';
import { clicksAt } from '../helpers/own-button-clicks.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { N } from '../helpers/proof-names.js';
import { composeSteps, initialOf } from '../helpers/three-in-one-setup.js';

test('a form with lines is marked too', { timeout: 900_000 }, async () => {
  await withEphemeralPostgres(
    'form-musts-lines',
    async ({ connection: c }) => {
      const app = await startComposedApplication({
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'form-musts-lines',
        compiledApplication: initialOf(composeSteps(LINE_STEPS)).compiled,
        port: 0,
      });
      const clicks = await clicksAt(app.baseUrl);
      try {
        const { page: tab } = clicks;
        const url = new URL('/', app.baseUrl);
        url.searchParams.set('surface', `${N}surface.custom_mendings_form`);
        url.searchParams.set(
          `${N}parameter.custom_mendings_get_legal_entity_scope`,
          COMPANY,
        );
        await tab.goto(url.href);
        const box = (local: string) =>
          tab
            .locator(`[name$=":${N}field.custom_mendings_${local}"]:visible`)
            .first();
        const star = (local: string) =>
          tab
            .locator('[data-box-asks]')
            .filter({ has: box(local) })
            .first()
            .locator('.form-field__required')
            .isVisible();
        const choose = async (local: string, answer: string) => {
          await box(local).selectOption(answer);
        };
        assert.equal(await star('reason'), false);
        await choose('urgent', 'true');
        assert.equal(await star('reason'), true);
        await choose('urgent', 'false');
        assert.equal(await star('reason'), false);
        await choose('urgent', 'true');

        await tab.getByRole('button', { name: 'Add line' }).click();
        await box('lines_quantity').waitFor();
        assert.equal(
          await star('reason'),
          true,
          'drawn again by the server, it says the same',
        );
        assert.equal(await star('lines_why'), false);
        await box('lines_quantity').fill('101');
        assert.equal(await star('lines_why'), true);
        assert.match(await clicks.text(), new RegExp(LINE_WORDS.why, 'u'));
        await box('lines_quantity').fill('100');
        assert.equal(await star('lines_why'), false);

        // The rule is already on the page. Check that the save itself stops
        // here, puts the refusal on the right control and sends no request.
        let sent = 0;
        tab.on('request', (request) => {
          if (request.isNavigationRequest() && request.method() === 'POST')
            sent += 1;
        });
        const save = tab.getByRole('button', { name: 'Save draft' });
        const refusal = async (local: string, words: string) => {
          await save.click();
          assert.equal(sent, 0, `a blank ${local} was sent`);
          assert.equal(await box(local).getAttribute('aria-invalid'), 'true');
          assert.equal(
            await box(local).evaluate((control) => {
              const ids = control.getAttribute('aria-describedby')?.split(' ');
              return ids
                ?.map((id) => document.getElementById(id))
                .find((node) => node?.hasAttribute('data-field-error'))
                ?.lastChild?.textContent;
            }),
            words,
          );
          assert.equal(
            await box(local).evaluate(
              (control) => document.activeElement === control,
            ),
            true,
          );
        };
        await box('name').fill('A mending');
        await refusal('reason', LINE_WORDS.reason);
        await box('reason').fill('Same day');
        assert.equal(await box('reason').getAttribute('aria-invalid'), null);
        await box('lines_quantity').fill('101');
        await refusal('lines_why', LINE_WORDS.why);
        await box('lines_quantity').fill('100');
        assert.equal(await box('lines_why').getAttribute('aria-invalid'), null);
        assert.equal(await tab.locator('[data-client-error]').count(), 0);
        await Promise.all([tab.waitForEvent('load'), save.click()]);
        assert.equal(sent, 1, 'the corrected form is sent exactly once');
      } finally {
        await clicks.page.context().browser()!.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
