// postgres-suite: postgres-801 (estimate 110 s)
/**
 * BOOKS-GAPS-1, point 2 on PostgreSQL: money between two own accounts, by a
 * button on a record type no line of the program knows. 1,000.00 in the bank,
 * 400.00 of it goes to the till: 600.00 and 400.00, no income and no cost, one
 * posted journal that the reconciliation of each account finds, that the cash
 * flow counts as nothing, and that is turned back like any other.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  bookButton,
  booksGaps,
  cellsOf,
  LOG,
  logType,
} from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  firstOf,
  today,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { joinedOnce } from '../helpers/engine-joined.js';
import {
  booksReportUrl,
  cashFlowReport,
} from '../helpers/source-report-designs.js';
import { withoutHomeCurrency } from '../helpers/other-currency.js';

const NS = 'northstar.app';
const REPORT = cashFlowReport();
const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);

test(
  'money between two own accounts is one posted journal',
  { timeout: 600_000 },
  async (t) => {
    const move = bookButton(
      [logType],
      LOG,
      'moveMoney',
      'Bring money to the till',
    );
    const back = bookButton([], 'bookkeeping_draft', 'turnBack', 'Take back');
    await withMonthlyBooks(
      'books-gaps-money',
      [logType, move.button, back.button, REPORT],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const day = firstOf(-1);
        const record = await g.log('Low tide');
        const at = (more = {}) => g.at(LOG, record, move.actionId, more);
        const asked = {
          company: COMPANY,
          from: '1010',
          to: '1000',
          amount: '400',
          currency: 'cad',
          day,
          words: '',
        };
        await f.write(COMPANY, firstOf(-2), [
          ['1010', 'D', 100_000],
          ['3000', 'C', 100_000],
        ]);

        await t.test('from, to, amount and day, read and booked', async () => {
          const form = await at().open();
          assert.equal(form.status, 200, form.text.slice(0, 500));
          assert.match(form.html, /1000 Till/u);
          assert.match(form.html, /1010 Bank/u);
          assert.doesNotMatch(form.html, /1050 Undeposited|6000 Rent/u);
          const review = await at().review(asked);
          assert.equal(review.status, 200, review.text.slice(0, 600));
          assert.deepEqual(cellsOf(review.html).slice(-2), [
            ['1000 Till', '400.00', ''],
            ['1010 Bank', '', '400.00'],
          ]);
          assert.equal((await g.entries()).length, 1, 'the review posted');
          const key = randomUUID();
          const both = await Promise.all([
            at().yes(review, key),
            at().yes(review, key),
          ]);
          assert.ok(
            both.some(({ text }) => /The money is booked/u.test(text)),
            both.map(({ text }) => text.slice(0, 500)).join('\n'),
          );
          await at().yes(review, key);
          assert.deepEqual(
            (await g.entries()).slice(1),
            [`2 ${day} manual 1000D40000 1010C40000`],
            'one form did not book the money exactly once',
          );
          assert.deepEqual(await w.books(), {
            '1000': '40000',
            '1010': '60000',
            '3000': '-100000',
          });
        });

        await t.test('refused in words, and nothing is booked', async () => {
          const usd = randomUUID();
          await w.asOwner(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [COMPANY, usd, '1020', 'northstar.ledger:role.cash', 'Dollar bank'],
          );
          w.accounts.set(`${COMPANY} 1020`, usd);
          // Books that held several currencies before there was a home currency stay apart.
          await withoutHomeCurrency(w.pool, COMPANY);
          await f.write(
            COMPANY,
            day,
            [
              ['1020', 'D', 5_000],
              ['3000', 'C', 5_000],
            ],
            'USD',
          );
          for (const [more, words] of [
            [
              { to: '1020' },
              /1020 Dollar bank holds USD, and this amount is in CAD/u,
            ],
            [
              { to: '1020', currency: 'USD' },
              /1010 Bank holds CAD, and this amount is in USD/u,
            ],
            [{ to: '1010' }, /two different accounts/u],
            [{ to: '6000' }, /no account with statements in use/u],
            [{ amount: '0.005' }, /at most 2 decimals/u],
            [{ day: firstOf(1) }, /that day or an earlier one/u],
          ] as const) {
            const refused = await at().review({ ...asked, ...more });
            assert.equal(refused.status, 422, refused.text.slice(0, 400));
            assert.match(refused.text, words);
          }
          await w.closeThrough(dayBefore(firstOf(0)));
          const closed = await at().review(asked);
          assert.match(closed.text, /The books are closed through/u);
          await w.closeThrough(null);
          assert.equal((await g.entries()).length, 3);
        });

        await t.test(
          'the month closes between the review and the yes',
          async () => {
            const review = await at().review(asked);
            await w.closeThrough(dayBefore(firstOf(0)));
            const late = await at().yes(review);
            assert.notEqual(late.status, 200);
            await w.closeThrough(null);
            assert.equal((await g.entries()).length, 3);
            assert.equal(
              (await w.drafts('From 1010 Bank to 1000 Till')).length,
              1,
              'a refused press left a draft behind',
            );
          },
        );

        await t.test(
          'each account finds its side; the cash flow finds nothing',
          async () => {
            const month = { from: day, through: dayBefore(firstOf(0)) };
            for (const [code, amount] of [
              ['1000', '400.00'],
              ['1010', '-400.00'],
            ] as const) {
              const statement = await w.world.invoke(
                'bookkeeping_bank_statement',
                {
                  recordId: COMPANY,
                  expectedRevision: 1,
                  arguments: {
                    bankAccountId: code,
                    currency: 'CAD',
                    periodStart: month.from,
                    periodEnd: month.through,
                    openingBalance: code === '1000' ? '0' : '1000.00',
                    closingBalance: code === '1000' ? '400.00' : '600.00',
                    statementCsv: `Date,Amount,Description\n${day},${amount},Own transfer\n`,
                  },
                } as never,
              );
              assert.equal(
                statement.outcome,
                'succeeded',
                JSON.stringify(statement),
              );
              const matched = await w.world.invoke('bookkeeping_bank_match', {
                recordId: COMPANY,
                expectedRevision: 1,
                arguments: {
                  bankAccountId: code,
                  pairs: code === '1000' ? '1=2' : '1=2:2',
                  unmatch: '',
                },
              } as never);
              assert.equal(
                matched.outcome,
                'succeeded',
                JSON.stringify(matched),
              );
            }
            const report = await w.visit(
              booksReportUrl(w.app.baseUrl, REPORT, COMPANY, month),
            );
            const cad = cellsOf(report.html).map((cells) => cells.join(' '));
            assert.deepEqual(
              cad.filter((line) => /^(?:Movement|Together 1)/u.test(line))[0],
              'Movement 0.00 0.00 0.00',
              `a transfer between own accounts is in the cash flow: ${cad.join(' | ')}`,
            );
            assert.ok(cad.includes('Together 1,000.00 0.00 1,000.00'));
          },
        );

        await t.test(
          'its journal is turned back like any other, once no bank is matched with it',
          async () => {
            const [journal] = await w.drafts('From 1010 Bank to 1000 Till');
            const its = g.at('bookkeeping_draft', journal!.id, back.actionId);
            // BANK-MATCH-1: both sides are matched, so neither statement may lose its entry.
            for (const code of ['1000', '1010']) {
              const held = await its.yes(await its.review({ day: today() }));
              assert.match(
                held.text,
                /matched with the bank\. Undo the match first/u,
              );
              assert.equal((await w.books())['1010'], '60000');
              const undone = await w.world.invoke('bookkeeping_bank_match', {
                recordId: COMPANY,
                expectedRevision: 1,
                arguments: { bankAccountId: code, pairs: '', unmatch: '1' },
              } as never);
              assert.equal(undone.outcome, 'succeeded', JSON.stringify(undone));
            }
            const done = await its.yes(await its.review({ day: today() }));
            assert.match(
              done.text,
              /was turned back on/u,
              done.text.slice(0, 400),
            );
            const books = await w.books();
            assert.deepEqual([books['1000'], books['1010']], ['0', '100000']);
          },
        );

        await t.test(
          'one that the assistant posted is turned back from its proof',
          async () => {
            const { runtime } = w.app;
            const recordId = await w.journal(day, 'By the assistant', [
              ['3000', 'D', '25'],
              ['1010', 'C', '25'],
            ]);
            const ready = await w.world.invoke('bookkeeping_draft_ready', {
              recordId,
              expectedRevision: 1,
            } as never);
            assert.equal(ready.outcome, 'succeeded', JSON.stringify(ready));
            const proofId = randomUUID();
            const as = <T>(work: (view: RequestRuntimeView) => Promise<T>) =>
              runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) => work(view as unknown as RequestRuntimeView),
              );
            const post = `${NS}:operation.bookkeeping_draft_post`;
            await as(async (view) => {
              await runtime.agentTrail.write(
                view,
                COMPANY,
                proofId,
                {
                  kind: 'act',
                  operationId: post,
                  recordTypeId: `${NS}:entity.bookkeeping_draft`,
                  recordId,
                  under: { how: 'yes' },
                },
                { given: {} },
                true,
              );
              const input = { recordId, expectedRevision: 2 };
              const done = await runtime.agentTrail.during(proofId, () =>
                runtime.operationGateway.invoke(
                  view as never,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: post,
                    input,
                    idempotencyKey: proofId,
                    confirmationGrant:
                      runtime.operationMediation.issueOrdinaryGrant(
                        view as never,
                        post,
                        input,
                      ),
                  },
                  runtime.operationMediation.issueInvocation(
                    view as never,
                    'AGENT',
                  ),
                ),
              );
              assert.equal(done.outcome, 'succeeded');
            });
            const before = await w.books();
            const row = {
              entityId: `${NS}:entity.bookkeeping_draft`,
              recordId,
              company: COMPANY,
              rowId: proofId,
            };
            const read = () =>
              as((view) =>
                runtime.engines
                  .of('takeActBack')!
                  .read(
                    view,
                    row,
                    { day: today() },
                    { filled: true, search: {} },
                  ),
              );
            await as(async (view) => {
              const seen = await runtime.engines
                .of('takeActBack')!
                .read(
                  view,
                  row,
                  { day: today() },
                  { filled: true, search: {} },
                );
              assert.ok(seen.kind === 'review', JSON.stringify(seen));
              const done = await seen.run({
                requestKey: randomUUID(),
              } as never);
              assert.equal(done.kind, 'done', JSON.stringify(done));
            });
            const after = await w.books();
            assert.notDeepEqual(after, before);
            assert.equal(after['1010'], '100000');
            const again = await read();
            assert.equal(again.kind, 'refused', JSON.stringify(again));
          },
        );

        await t.test(
          'who holds a part of the rights, and another company',
          async () => {
            const other = await f.company('SHED', 'Tool Shed');
            const buyer = at({ actor: 'buyer' });
            await g.holds('buyer', COMPANY);
            const review = await buyer.review(asked);
            assert.equal(review.status, 200, review.text.slice(0, 400));
            const theirs = await buyer.review({ ...asked, company: other });
            const nobody = await buyer.review({
              ...asked,
              company: randomUUID(),
            });
            assert.equal(theirs.status, 404);
            assert.equal(theirs.text, nobody.text);
            const was = (await g.entries()).length;
            for (const right of [
              'northstar.ledger:permission.journal_post',
              'northstar.app:permission.bookkeeping_draft_create',
              'northstar.app:permission.bookkeeping_draft_post',
            ]) {
              await g.holds('buyer', COMPANY, [right]);
              assert.notEqual((await buyer.yes(review)).status, 200);
              assert.equal(
                (await g.entries()).length,
                was,
                `money was booked without ${right}`,
              );
            }
            assert.deepEqual(await g.entries(other), []);
          },
        );

        await t.test(
          'STANDING-YES-1: each is whole in one transaction',
          async () => {
            const booked = async () => (await g.entries()).length;
            const { runtime } = w.app;
            await joinedOnce(
              runtime,
              'moveMoney',
              {
                entityId: `${NS}:entity.${LOG}`,
                recordId: record,
                company: COMPANY,
              },
              { ...asked, words: 'Whole' },
              booked,
            );
            const [journal] = await w.drafts('Whole');
            assert.ok(journal);
            await joinedOnce(
              runtime,
              'turnBack',
              {
                entityId: `${NS}:entity.bookkeeping_draft`,
                recordId: journal.id,
                company: COMPANY,
              },
              { day: today() },
              booked,
            );
          },
        );
      },
    );
  },
);
