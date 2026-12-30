// postgres-suite: postgres-859 (estimate 50 s)
/**
 * BOOKS-PARTS-1 on PostgreSQL: what is no part of the books and rests on them
 * goes on without them. A company that charges tax has the bank, a button that
 * moves money between two own accounts, and nothing else of the books: the button
 * books, the tax report and the page for sales tax are there. The bank taken off
 * and put back finds its open statement, which stood in a list all the time.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import type { PopupRevision } from '../../packages/canonical-model/src/popup-actions.js';
import { BANK_LEFT_SOURCE } from '../../packages/canonical-model/src/standing-open-sources.js';
import { COMPANY } from '../agent/agent-world.js';
import { calledAct } from '../helpers/books-act-press.js';
import { asSaved } from '../helpers/as-saved.js';
import {
  bookButton,
  booksGaps,
  LOG,
  logType,
} from '../helpers/books-gaps-world.js';
import {
  BILL_TYPE,
  firstOf,
  supplierTypes,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { addTo, partOn, withoutBooks } from '../helpers/no-books-design.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import { readyList } from '../helpers/source-lists.js';

const id = (kind: string, name: string) => `northstar.app:${kind}.${name}`;
const move = bookButton([logType], LOG, 'moveMoney', 'Bring money to the till');
const before = addTo(
  withoutBooks(),
  logType,
  supplierTypes(),
  { kind: 'declareDocumentTax', schemaVersion: 'v6', entity: BILL_TYPE },
  partOn('bank', LOG),
  move.button,
);
const design = asSaved(before, readyList(BANK_LEFT_SOURCE)(before));
const pages = design.surfaces as Record<string, unknown>[];
const actionOf = (label: string) =>
  (
    pages.find(({ surfaceId }) => surfaceId === id('surface', `${LOG}_detail`))!
      .popupActions as PopupRevision[]
  ).find((one) => one.label.text === label)!.actionId;
const list = pages.find(({ label }) => label === 'Not matched with the bank')!;

test(
  'what rests on the books goes on without them',
  { timeout: 600_000 },
  async (t) => {
    await withMonthlyBooks(
      'books-parts-beside',
      [],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const record = await g.log('High water');
        const day = firstOf(-1);
        await f.write(COMPANY, firstOf(-2), [
          ['1010', 'D', 100_000],
          ['3000', 'C', 100_000],
        ]);
        const press = async (
          actionId: string,
          answers: Readonly<Record<string, string>>,
        ) => {
          const at = g.at(LOG, record, actionId);
          const review = await at.review({ company: COMPANY, ...answers });
          assert.equal(review.status, 200, review.text.slice(0, 700));
          return at.yes(review);
        };
        const waiting = async () =>
          (
            await w.visit(
              `${w.app.baseUrl}/?${new URLSearchParams({
                surface: String(list.surfaceId),
                [id('parameter', 'bookkeeping_draft_list_legal_entity_scope')]:
                  COMPANY,
              }).toString()}`,
            )
          ).text;

        await t.test('money moves between two own accounts', async () => {
          const done = await press(move.actionId, {
            from: '1010',
            to: '1000',
            amount: '400',
            currency: 'CAD',
            day,
            words: '',
          });
          assert.match(done.text, /booked from the one account/u, done.text);
          assert.ok((await g.entries()).some((one) => /1000D40000/u.test(one)));
        });

        await t.test('the tax report and the sales tax page open', () =>
          w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              assert.equal(await w.app.runtime.taxReport.offered(view), true);
              assert.equal(await w.app.runtime.taxSettings.offered(view), true);
            },
          ),
        );

        await t.test(
          'the list of the bank stands, the journals do not',
          async () => {
            await press(actionOf(calledAct('startReconciliation')), {
              bankAccountId: '1010',
              currency: 'CAD',
              periodStart: day,
              periodEnd: day,
              openingBalance: '0',
              closingBalance: '20.00',
              statementCsv: `Date,Amount,Description\n${day},20.00,Interest from the reef\n`,
            });
            assert.match(await waiting(), /Interest from the reef/u);
            const page = await w.visit(w.recordUrl(LOG, record));
            assert.doesNotMatch(page.html, /Journal drafts/u);
          },
        );

        await t.test(
          'the bank taken off and put back finds its open statement',
          async () => {
            const customize = await openCustomizeService({
              compiledApplication: w.compiledApplication,
              databaseUrl: w.databaseUrl,
              tenantSlug: 'books-parts-beside',
            });
            try {
              const goesLive = async (show: boolean) => {
                const drafted = await customize.service.draft(
                  partOn('bank', LOG, show),
                  'visualBuilder',
                );
                assert.ok(
                  drafted.status === 'drafted',
                  JSON.stringify(drafted).slice(0, 900),
                );
                await customize.service.approve(drafted.patchId);
                await customize.service.activate(drafted.patchId);
              };
              const complete = {
                company: COMPANY,
                bankAccountId: '1010',
                currency: 'CAD',
                reason: 'It was the wrong month',
              };
              const button = actionOf(calledAct('discardReconciliation'));
              await goesLive(false);
              const gone = await w.visit(w.recordUrl(LOG, record));
              assert.doesNotMatch(gone.text, /bank reconciliation/u);
              const crafted = await g.at(LOG, record, button).review(complete);
              assert.ok(crafted.status >= 400, crafted.text.slice(0, 400));
              assert.match(await waiting(), /Interest from the reef/u);
              await goesLive(true);
              const done = await press(button, complete);
              assert.match(done.text, /Done/u, done.text.slice(0, 700));
              assert.doesNotMatch(await waiting(), /Interest from the reef/u);
            } finally {
              await customize.close();
            }
          },
        );
      },
      design,
    );
  },
);
