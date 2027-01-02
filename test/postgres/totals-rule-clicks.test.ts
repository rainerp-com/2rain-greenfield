// postgres-suite: postgres-820 (estimate 200 s)
/**
 * TOTALS-RULE-1, clicked: an owner sets a limit in Customize on types of their
 * own, reads what is left where they type too much, changes the sentence, and
 * takes the limit off again. On the local demo server, which since then lets a
 * rule read a total.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  N,
  databaseUrlOf,
  entity,
  field,
  openCompany,
  ownerAt,
  publish,
  recordAddress,
  relation,
  said,
} from '../helpers/prove-1-company.js';

const POOL = 'custom_pool';
const DRAW = 'custom_draw';
const record = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Quantity', type: 'decimal', scale: 2, required: true },
  ],
});
const DESIGN = [
  record('Pool'),
  record('Draw'),
  {
    kind: 'addLink',
    entity: entity(DRAW),
    target: entity(POOL),
    label: 'Pool',
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(POOL),
    value: {
      kind: 'total',
      label: 'Drawn',
      relationId: relation(`${DRAW}_pool`),
      operator: 'sum',
      aggregandFieldId: field(`${DRAW}_quantity`),
      showOn: ['page', 'list'],
    },
  },
] as unknown as CustomizationPatch[];

test(
  'a limit is set, changed and taken off by clicking',
  { timeout: 900_000 },
  (t) =>
    withEphemeralPostgres(
      'totals-rule-clicks',
      async ({ connection: c }) => {
        const a = await openCompany(
          installableRelease(DESIGN),
          databaseUrlOf(c),
          String(c.database),
          'totals-rule-clicks',
        );
        const { browser, page } = await ownerAt(a.app.baseUrl);
        try {
          const pool = await a.made(POOL, { name: 'Pegs', quantity: '500' });
          const draw = await a.made(
            DRAW,
            { name: 'May', quantity: '480' },
            { pool },
          );
          /** The form of the limit, opened from the page of Customize. */
          const limitForm = async () => {
            await page.goto(`${a.app.baseUrl}/?customize`);
            const picker = page.locator('form', {
              has: page.locator(
                'input[name="changeKind"][value="declareTakenLimit"]',
              ),
            });
            await picker.evaluate((element) => {
              for (let up: Element | null = element; up; up = up.parentElement)
                if (up instanceof HTMLDetailsElement) up.open = true;
            });
            await picker
              .locator('select[name="offer"]')
              .selectOption({ index: 0 });
            await picker.getByRole('button', { name: 'Continue' }).click();
            await page.waitForLoadState('load');
            return page.locator('main form.panel');
          };
          /** Types a quantity on the draw's own form; what the page then says. */
          const typed = async (quantity: string) => {
            await page.goto(
              `${a.app.baseUrl}/?surface=${N}surface.${DRAW}_form&record=${draw}&${N}parameter.${DRAW}_get_legal_entity_scope=${COMPANY}`,
            );
            await page
              .locator('#surface-record-form')
              .getByLabel('Quantity')
              .fill(quantity);
            await page
              .locator('button[form="surface-record-form"]')
              .first()
              .click();
            await page.waitForLoadState('load');
            return said(page);
          };
          const drawn = async () => {
            await page.goto(recordAddress(a.app.baseUrl, POOL, pool));
            return /Drawn (-?[\d.]+)/u.exec(await said(page))?.[1];
          };

          await t.test('it is set, and says what is left', async () => {
            const form = await limitForm();
            assert.match(await said(page), /Pool: Drawn/u);
            await form
              .locator('select[name="atMost"]')
              .selectOption({ label: 'Quantity' });
            await form
              .locator('input[name="message"]')
              .fill('The pool has no more.');
            const review = await publish(
              page,
              form.getByRole('button', { name: 'Draft change' }),
            );
            assert.match(
              review,
              /“Drawn” of Pool may not go above “Quantity”\..*A record without “Quantity” has no limit\./u,
            );
            assert.match(
              await typed('501'),
              /The pool has no more\. Pegs: 20 is left: “Quantity” is 500 and “Drawn” is 480 already\./u,
            );
            assert.equal(await drawn(), '480.00');
            assert.doesNotMatch(await typed('500'), /no more/u);
            assert.equal(await drawn(), '500.00');
          });

          await t.test('its sentence is changed', async () => {
            const form = await limitForm();
            assert.equal(
              await form.locator('input[name="message"]').inputValue(),
              'The pool has no more.',
            );
            await form.locator('input[name="message"]').fill('Ask Pat first.');
            const review = await publish(
              page,
              form.getByRole('button', { name: 'Draft change' }),
            );
            assert.match(review, /“Ask Pat first\.”/u);
            assert.match(
              await typed('500.01'),
              /Ask Pat first\. Pegs: nothing is left/u,
            );
          });

          await t.test(
            'it is taken off, and nothing stops a draw',
            async () => {
              const form = await limitForm();
              await form.locator('select[name="atMost"]').selectOption('');
              await form.locator('input[name="message"]').fill('');
              const review = await publish(
                page,
                form.getByRole('button', { name: 'Draft change' }),
              );
              assert.match(review, /may go above “Quantity” again/u);
              assert.doesNotMatch(await typed('600'), /Ask Pat/u);
              assert.equal(await drawn(), '600.00');
            },
          );
        } finally {
          await browser.close();
          await a.app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
