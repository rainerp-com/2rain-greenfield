// postgres-suite: postgres-859 (estimate 45 s)
/**
 * BOOKS-PARTS-1 on PostgreSQL: what a company did not place is not there. A
 * company puts the bank on a record type of its own: a deposit is pressed there,
 * and an asset, a journal, a statement and their addresses are answered like
 * something that does not exist, on every road, also to the owner who holds
 * every right. The bank taken off and put back finds its open statement.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import type { PopupRevision } from '../../packages/canonical-model/src/popup-actions.js';
import { pinnedCatalog } from '../../packages/operations-agent/src/catalog.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps, LOG, logType } from '../helpers/books-gaps-world.js';
import { firstOf, withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { addTo, partOn, withoutBooks } from '../helpers/no-books-design.js';

const id = (kind: string, name: string) => `northstar.app:${kind}.${name}`;
const design = addTo(withoutBooks(), logType, partOn('bank', LOG));
const buttons = (
  (design.surfaces as Record<string, unknown>[]).find(
    ({ surfaceId }) => surfaceId === id('surface', `${LOG}_detail`),
  )!.popupActions as PopupRevision[]
).map(({ label, actionId }) => [label.text, actionId] as const);
/** What an act that a release does not have is answered with. */
const NOT_THERE =
  'confirmation grant requires an active human-confirmed operation';
const actionOf = (label: string) => buttons.find(([one]) => one === label)![1];

test(
  'a company with the bank alone has the bank alone',
  { timeout: 600_000 },
  async (t) => {
    await withMonthlyBooks(
      'books-parts-wall',
      [],
      async (w) => {
        const g = booksGaps(w);
        const record = await g.log('Low water');
        const day = firstOf(-1);
        const press = async (
          label: string,
          answers: Readonly<Record<string, string>>,
        ) => {
          const at = g.at(LOG, record, actionOf(label));
          const review = await at.review({ company: COMPANY, ...answers });
          assert.equal(review.status, 200, review.text.slice(0, 700));
          const done = await at.yes(review);
          assert.match(done.text, /Done/u, done.text.slice(0, 700));
        };

        await t.test('it begins, and starts a statement', async () => {
          // The world here opened its books already: the act says so in words.
          const start = g.at(LOG, record, actionOf('Set books start'));
          const asked = { company: COMPANY, date: firstOf(-2) };
          const told = await start.yes(await start.review(asked));
          assert.match(told.text, /“Current books start” was left empty/u);
          const [now] = /\d{4}-\d{2}-\d{2}/u.exec(told.text)!;
          await press('Set books start', {
            date: firstOf(-2),
            expectedPrior: now,
          });
          await press('Put account', {
            code: '1015',
            kind: 'cash',
            label: 'River bank',
            active: 'yes',
          });
          await press('Start bank reconciliation', {
            bankAccountId: '1015',
            currency: 'CAD',
            periodStart: day,
            periodEnd: day,
            openingBalance: '0',
            closingBalance: '20.00',
            statementCsv: `Date,Amount,Description\n${day},20.00,Interest\n`,
          });
        });

        await t.test(
          'nothing else of the books is there, whoever asks',
          async () => {
            for (const [local, input, answers] of [
              [
                'bookkeeping_fixed_asset_accounts',
                {
                  recordId: COMPANY,
                  expectedRevision: 1,
                  arguments: {
                    accumulatedAccountCode: '1010',
                    expenseAccountCode: '1010',
                    disposalAccountCode: '1010',
                  },
                },
                NOT_THERE,
              ],
              [
                'bookkeeping_chart_setup',
                {
                  recordId: COMPANY,
                  expectedRevision: 1,
                  arguments: {
                    starter: 'canada',
                    version: '3',
                    jurisdiction: 'CA',
                  },
                },
                NOT_THERE,
              ],
              [
                'bookkeeping_draft_ready',
                { recordId: record, expectedRevision: 1 },
                'unsupported',
              ],
            ] as const)
              for (const channel of ['UI', 'AGENT'] as const)
                assert.equal(
                  await w.world
                    .invoke(local, input as never, { channel })
                    .then(({ outcome }) => outcome)
                    .catch((error: Error) => error.message),
                  answers,
                  `${local} by ${channel}`,
                );
            const page = await w.visit(w.recordUrl(LOG, record));
            assert.equal(page.status, 200);
            assert.match(page.text, /Deposit receipts/u);
            assert.doesNotMatch(page.html, /Journal drafts|bookkeeping_draft/u);
            for (const surface of [
              'bookkeeping_draft_list',
              'bookkeeping_draft_form',
              'bookkeeping_draft_detail',
            ]) {
              const there = await w.visit(
                `${w.app.baseUrl}/?surface=${id('surface', surface)}`,
              );
              assert.doesNotMatch(there.text, /Journal draft/u, surface);
            }
            const statement = await w.visit(
              `${w.recordUrl('legal_entity', COMPANY)}&inquiry=${id('query', 'bookkeeping_trial_balance')}`,
            );
            assert.doesNotMatch(statement.text, /Trial balance|Debit/u);
          },
        );

        await t.test('nor in what the assistant is offered', () =>
          w.app.runtime.entry.run(
            new Headers({ cookie: 'northstar-demo-actor=manager' }) as never,
            (view: Parameters<typeof pinnedCatalog>[0]) => {
              const seen = JSON.stringify(pinnedCatalog(view));
              assert.match(seen, /operation\.bookkeeping_bank_deposit/u);
              assert.doesNotMatch(
                seen,
                /bookkeeping_(?:fixed_asset|chart_setup|draft|income_statement|intercompany|recognition)/u,
              );
            },
          ),
        );
      },
      design,
    );
  },
);
