// postgres-suite: postgres-859 (estimate 45 s)
/**
 * BOOKS-PARTS-1 on PostgreSQL: what a company did not place is not there. A
 * company puts the bank on a record type of its own: a deposit is pressed there,
 * and an asset, a journal, a statement and their addresses are answered like
 * something that does not exist, on every road, also to the owner who holds
 * every right.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import type { PopupRevision } from '../../packages/canonical-model/src/popup-actions.js';
import { pinnedCatalog } from '../../packages/operations-agent/src/catalog.js';
import { COMPANY } from '../agent/agent-world.js';
import { wordsOf } from '../helpers/ask-boxes.js';
import { calledAct } from '../helpers/books-act-press.js';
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
          // The world here opened its books already: the form says so in words,
          // and nobody types the day it is now.
          const first = calledAct('setBooksStart');
          const form = await g.at(LOG, record, actionOf(first)).open();
          assert.match(
            form.text,
            /The books start on [A-Z][a-z]+ \d+, \d+ now/u,
          );
          await press(first, { date: firstOf(-2) });
          await press(calledAct('putAccount'), {
            code: '1015',
            kind: 'cash',
            label: 'River bank',
            active: 'yes',
          });
          // BOOKS-EASE-1: the accounts are picked from their list without the
          // statements placed; who may not read the books is told so instead.
          const start = actionOf(calledAct('startReconciliation'));
          const statement = await g.at(LOG, record, start).open();
          assert.deepEqual(wordsOf(statement.html, 'bankAccountId'), [
            '1000 Till',
            '1010 Bank',
            '1015 River bank',
          ]);
          await g.holds('buyer', null, [
            'northstar.ledger:permission.journal_read',
          ]);
          const kept = await g
            .at(LOG, record, start, { actor: 'buyer' })
            .open();
          assert.equal(kept.status, 200, kept.text.slice(0, 500));
          assert.match(kept.text, /You may not see the list/u);
          assert.doesNotMatch(kept.html, /River bank|1010/u);
          await press(calledAct('startReconciliation'), {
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
            assert.match(page.text, /deposit receipts/u);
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
      { authored: design },
    );
  },
);
