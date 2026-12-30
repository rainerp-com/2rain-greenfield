// postgres-suite: postgres-866 (estimate 70 s)
/**
 * CURRENCY-1 on PostgreSQL: what is booked in another currency is said at home
 * before the yes, whichever way it is booked, and the report of money in and
 * out knows what a payment was for. Books in CAD, USD at 1.35; by hand:
 *
 *   a journal of USD 10,000.00           CAD 13,500.00, or refused at 1.36
 *   USD 100.00 between two own accounts  CAD    135.00
 *   a posting rule, USD 40.00            CAD     54.00
 *   a bill of USD 1,000.00, paid from the CAD bank, which shows 1,392.40
 *   a customer's USD 500.00, which arrives there as 670.10
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  boardTargets,
  defaultBoardChoices,
  draftBoardRevision,
} from '../../packages/customization/src/board-revision.js';
import { draftSettlement } from '../../packages/customization/src/linked-document-draft.js';
import {
  OperationsAgentSession,
  type PlanForApproval,
} from '../../packages/operations-agent/src/session.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  bookButton,
  booksGaps,
  cellsOf,
  LOG,
  logType,
} from '../helpers/books-gaps-world.js';
import {
  booksAuthored,
  firstOf,
  NS,
  supplierTypes,
  withMonthlyBooks,
  type Json,
  type Page,
} from '../helpers/monthly-books-world.js';
import {
  correctRate,
  runAfter,
  useOtherCurrencies,
} from '../helpers/other-currency.js';
import {
  basePatches,
  CUSTOMER,
  DEPOSIT,
  deposit,
  DEPOSIT_CLIENT,
  forfeitMember,
} from '../helpers/posting-rule-fixture.js';
import {
  booksReportUrl,
  cashFlowReport,
} from '../helpers/source-report-designs.js';
import { tickedButton } from '../helpers/ticked-buttons.js';
import { tickPresses } from '../helpers/tick-pages.js';
import { pageText } from '../helpers/visible-text.js';
import {
  MOORING,
  mooringInvoice,
  mooringPayment,
  PAID,
} from '../helpers/write-off-designs.js';

const REPORT = cashFlowReport();

test(
  'what is booked in another currency is said at home before the yes',
  { timeout: 600_000 },
  async (t) => {
    const chain: Json[] = [supplierTypes(), mooringInvoice()];
    chain.push(mooringPayment(chain), logType);
    // Money that waits in the till until somebody brings it to the bank.
    const till = draftSettlement(booksAuthored(chain), 'Till payment', {
      target: `${NS}:entity.${MOORING}`,
      applicationLabel: 'Till use',
      prefix: 'TP',
    }) as unknown as Json;
    chain.push(till);
    const act = (kind: StepEngineKind, label: string) => {
      const made = bookButton(chain, LOG, kind, label);
      chain.push(made.button);
      return made;
    };
    const move = act('moveMoney', 'Move it');
    const start = act('startReconciliation', 'Start it');
    const fee = act('postBankLine', 'Post the fee');
    const bankIt = act('depositReceipts', 'Bank it');
    chain.push(
      ...(basePatches.slice(0, 4) as unknown as Json[]),
      forfeitMember as unknown as Json,
      REPORT,
    );
    chain.push(
      tickedButton(booksAuthored(chain), {
        list: `${NS}:surface.custom_deposit_list`,
        label: 'Keep these',
        action: `${NS}:operation.custom_deposit_action_forfeit`,
        together: 'each',
      }),
    );
    const offer = boardTargets(
      normalizeApplicationPackage(booksAuthored(chain)) as never,
    ).find(({ frame }) => frame.entityId === DEPOSIT)!;
    const board = draftBoardRevision(
      offer,
      'Deposits',
      defaultBoardChoices(offer),
    );
    chain.push(board as unknown as Json);
    await withMonthlyBooks('currency-said', chain, async (w) => {
      const g = booksGaps(w);
      const day = firstOf(-1);
      const paidIn = firstOf(-2);
      const [dollars, till] = [randomUUID(), randomUUID()];
      await useOtherCurrencies(
        w.pool,
        COMPANY,
        {
          USD: [
            [paidIn, '1.35'],
            [day, '1.35'],
          ],
        },
        { accounts: { '1020': [dollars, 'USD'], '1025': [till, 'USD'] } },
      );
      for (const [code, kind] of [
        ['1950', 'currency_clearing'],
        ['2300', 'other_current_liability'],
        ['4900', 'other_income'],
      ] as const) {
        const id = randomUUID();
        await w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
          [COMPANY, id, code, `northstar.ledger:role.${kind}`],
        );
        w.accounts.set(`${COMPANY} ${code}`, id);
        if (kind !== 'currency_clearing')
          await w.asOwner(
            'INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),$1,$2,$3)',
            [COMPANY, `northstar.ledger:role.${kind}`, id],
          );
      }
      const rate = (on: string, to: string) =>
        correctRate(w.pool, COMPANY, 'USD', on, to);
      /** The last entry: its currency, and each line with its worth. */
      const last = async () =>
        (
          await w.asOwner<{ one: string }>(
            `SELECT x.currency_code||': '||string_agg(a.account_code||l.side||l.amount||'='||l.home_amount,' ' ORDER BY l.line_number) AS one
               FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
               JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id)
              WHERE x.company_id=$1 GROUP BY x.entry_number,x.currency_code ORDER BY x.entry_number DESC LIMIT 1`,
            [COMPANY],
          )
        )[0]?.one;
      const entries = async () => (await g.entries()).length;
      /** The one button of a record's page that does this, and its yes. */
      const pressed = async (
        type: string,
        recordId: string,
        operation: string,
        expectedRevision: number,
      ) => {
        const page = w.recordUrl(type, recordId);
        const read = await w.visit(page, {
          operationId: `${NS}:operation.${operation}`,
          recordId,
          expectedRevision: String(expectedRevision),
          idempotencyKey: randomUUID(),
        });
        const fields = Object.fromEntries(
          [
            ...read.html.matchAll(
              /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
            ),
          ].map(([, name, value]) => [name!, value!]),
        );
        return {
          read,
          yes: (): Promise<Page> => w.visit(page, fields),
        };
      };

      /** A journal typed on its own form, marked ready. */
      const journal = async (currency: string, amount: string) => {
        const recordId = await w.journal(
          day,
          'By hand',
          [
            [currency === 'CAD' ? '1010' : '1020', 'D', amount],
            ['2500', 'C', amount],
          ],
          COMPANY,
          currency,
        );
        await g.done('bookkeeping_draft_ready', {
          recordId,
          expectedRevision: 1,
        });
        return recordId;
      };
      const post = (recordId: string) =>
        pressed('bookkeeping_draft', recordId, 'bookkeeping_draft_post', 2);

      await t.test(
        'a journal by hand says its rate and what it is worth, and is posted at that rate alone',
        async () => {
          const loan = await journal('USD', '10000');
          const before = await entries();
          const seen = await post(loan);
          assert.match(
            seen.read.text,
            new RegExp(
              `USD 10000\\.00 at 1\\.35 of ${day}: CAD 13500\\.00\\.`,
              'u',
            ),
            seen.read.text.slice(0, 900),
          );
          // Somebody corrects the rate between the page and the press.
          await rate(day, '1.36');
          try {
            const late = await seen.yes();
            assert.equal(
              await entries(),
              before,
              'posted at a rate nobody was shown',
            );
            assert.match(
              late.text,
              /changed/iu,
              `nobody is told that the rate changed: ${late.text.slice(0, 600)}`,
            );
          } finally {
            await rate(day, '1.35');
          }
          const again = await post(loan);
          await again.yes();
          assert.equal(
            await last(),
            'USD: 1020D1000000=1350000 2500C1000000=1350000',
          );
          // Past the page nobody was shown anything: refused.
          const unseen = await journal('USD', '10');
          await assert.rejects(
            w.world.invoke('bookkeeping_draft_post', {
              recordId: unseen,
              expectedRevision: 2,
            } as never),
            /currencyNeedsReview: USD/u,
            'a journal in dollars was posted without its rate on a page',
          );
        },
      );

      await t.test(
        'a journal in the money of the books says and asks nothing more',
        async () => {
          const plain = await journal('CAD', '7');
          const seen = await post(plain);
          assert.doesNotMatch(seen.read.html, /worthSeen| at 1\./u);
          await seen.yes();
          assert.equal(await last(), 'CAD: 1010D700=700 2500C700=700');
          // And as every other door posts it.
          await g.done('bookkeeping_draft_post', {
            recordId: await journal('CAD', '8'),
            expectedRevision: 2,
          });
        },
      );

      await t.test(
        'without a rate for its day it is refused in words, before a yes',
        async () => {
          await w.asOwner(
            'UPDATE platform.ledger_companies SET books_start=$2 WHERE company_id=$1 AND books_start>$2',
            [COMPANY, firstOf(-8)],
          );
          const old = await w.journal(
            firstOf(-5),
            'Too early',
            [
              ['1020', 'D', '5'],
              ['2500', 'C', '5'],
            ],
            COMPANY,
            'USD',
          );
          await g.done('bookkeeping_draft_ready', {
            recordId: old,
            expectedRevision: 1,
          });
          const seen = await post(old);
          assert.match(
            seen.read.text,
            /There is no rate for USD on or before/u,
            seen.read.text.slice(0, 600),
          );
        },
      );

      await t.test(
        'money between two own accounts in dollars says it too',
        async () => {
          const at = g.at(LOG, await g.log('Low tide'), move.actionId);
          const asked = {
            company: COMPANY,
            from: '1020',
            to: '1025',
            amount: '100',
            currency: 'USD',
            day,
            words: '',
          };
          const review = await at.review(asked);
          assert.match(
            review.text,
            new RegExp(
              `USD 100\\.00 at 1\\.35 of ${day}: CAD 135\\.00\\.`,
              'u',
            ),
            review.text.slice(0, 900),
          );
          const before = await entries();
          await rate(day, '1.34');
          try {
            await at.yes(review);
            assert.equal(await entries(), before, 'booked at another rate');
          } finally {
            await rate(day, '1.35');
          }
          // And between its last look and its booking, where nobody is asked any more.
          try {
            const late = await runAfter(
              w.app.runtime,
              'moveMoney',
              { company: COMPANY },
              asked,
              () => rate(day, '1.34'),
            );
            assert.equal(
              await entries(),
              before,
              'money was moved at a rate that nobody read',
            );
            assert.equal(late.kind, 'refused', late.says);
            assert.match(
              late.says,
              /changed since you read it.*USD 100\.00 at 1\.34 of [\d-]+: CAD 134\.00\./u,
            );
          } finally {
            await rate(day, '1.35');
          }
          await at.yes(await at.review(asked));
          assert.equal(await last(), 'USD: 1025D10000=13500 1020C10000=13500');
        },
      );

      const kept = async (on: string) => {
        const client = randomUUID();
        await g.done(`${CUSTOMER.split('entity.')[1]!}_create`, {
          recordId: client,
          relations: {},
          values: { [`${NS}:field.custom_client_name`]: 'Heron' },
        });
        const recordId = randomUUID();
        await g.done('custom_deposit_create', {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [deposit('name')]: 'Kept',
            [deposit('currency')]: 'USD',
            [deposit('received_on')]: on,
            [deposit('amount')]: '100',
            [deposit('kept')]: '40',
          },
          relations: { [DEPOSIT_CLIENT]: client },
        });
        return recordId;
      };
      const forfeit = (recordId: string) =>
        w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            w.app.runtime.operationGateway.previewMoveWarnings(
              view,
              `${NS}:operation.custom_deposit_action_forfeit`,
              recordId,
              COMPANY,
            ),
        );
      await t.test(
        'a posting rule says what it books at home, and refuses in the same good words',
        async () => {
          const right = await kept(day);
          assert.deepEqual(await forfeit(right), [
            `Booked as USD 40.00 at 1.35 of ${day}: CAD 54.00.`,
          ]);
          // Past its page nobody read it: refused, as a journal is.
          const at = await entries();
          await assert.rejects(
            g.done('custom_deposit_action_forfeit', {
              recordId: right,
              expectedRevision: 1,
            }),
            /nobody read its rate/u,
            'a rule booked dollars that nobody was told of',
          );
          assert.equal(await entries(), at);
          await g.done('custom_deposit_action_forfeit', {
            recordId: right,
            expectedRevision: 1,
            ruleWorthSeen: (await forfeit(right))[0]!,
          });
          assert.equal(await last(), 'USD: 2300D4000=5400 4900C4000=5400');
          const early = await kept(firstOf(-5));
          const why =
            /^There is no rate for USD on or before .* Type one first\.$/u;
          assert.match(
            (await forfeit(early)).join(' '),
            why,
            'the rule refuses without saying why',
          );
          await assert.rejects(
            g.done('custom_deposit_action_forfeit', {
              recordId: early,
              expectedRevision: 1,
            }),
            (error: Error) => why.test(error.message),
          );
        },
      );

      await t.test(
        'the yes to a step of a posting rule holds for the rate its page showed',
        async () => {
          const recordId = await kept(day);
          const asked = () =>
            pressed(
              'custom_deposit',
              recordId,
              'custom_deposit_action_forfeit',
              1,
            );
          const at = await entries();
          const seen = await asked();
          assert.match(
            seen.read.text,
            /Booked as USD 40\.00 at 1\.35 of [\d-]+: CAD 54\.00\./u,
            seen.read.text.slice(0, 900),
          );
          await rate(day, '1.25');
          try {
            const late = await seen.yes();
            assert.equal(
              await entries(),
              at,
              'a rule booked at a rate that its page did not show',
            );
            assert.match(
              late.text,
              /changed since you read it.*USD 40\.00 at 1\.25 of [\d-]+: CAD 50\.00\./u,
              late.text.slice(0, 900),
            );
          } finally {
            await rate(day, '1.35');
          }
          await (await asked()).yes();
          assert.equal(await last(), 'USD: 2300D4000=5400 4900C4000=5400');
        },
      );

      await t.test(
        'the same over ticked rows, on a board and through the assistant',
        async () => {
          const at = await entries();
          const late = async (press: () => Promise<string>, where: string) => {
            await rate(day, '1.25');
            try {
              const said = await press();
              assert.equal(await entries(), at + done, `booked ${where}`);
              return said;
            } finally {
              await rate(day, '1.35');
            }
          };
          let done = 0;
          const list = w.listUrl('custom_deposit');
          const { tick, yes } = tickPresses(
            (form) => w.visit(list, form),
            'Keep these',
          );
          const ticked = await kept(day);
          const review = await tick([ticked]);
          assert.match(
            review.html,
            /Booked as USD 40\.00 at 1\.35 of/u,
            pageText(review.html).slice(0, 900),
          );
          assert.match(
            await late(
              async () => (await w.visit(list, yes(review))).text,
              'under a tick',
            ),
            /changed since you read it/u,
          );
          await w.visit(list, yes(await tick([ticked])));
          done += 1;
          assert.equal(await entries(), at + done);
          assert.equal(await last(), 'USD: 2300D4000=5400 4900C4000=5400');

          // The board.
          const card = await kept(day);
          const url = new URL(list);
          url.searchParams.set('surface', String(board.surfaceId));
          const send = async (form: Record<string, string>) =>
            (await w.visit(url.toString(), form)).html;
          const hidden = (html: string, name: string) =>
            new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1] ??
            assert.fail(`no ${name} in ${pageText(html).slice(0, 900)}`);
          const keep = offer.moves.find(({ label }) => label === 'Forfeit')!;
          const chosen = async () => {
            const own = {
              recordId: card,
              expectedRevision: '1',
              sourceState: keep.fromStateId,
            };
            const opened = await send({ boardAction: 'open', ...own });
            const read = await send({
              boardAction: 'choose',
              ...own,
              operationId: keep.operationId,
              idempotencyKey: hidden(opened, 'idempotencyKey'),
              boardTicket: hidden(opened, 'boardTicket'),
            });
            return {
              read,
              yes: () =>
                send({
                  boardAction: 'confirm',
                  ...own,
                  operationId: keep.operationId,
                  ...Object.fromEntries(
                    [
                      'idempotencyKey',
                      'boardTicket',
                      'confirmationGrant',
                      'ruleWorthSeen',
                    ].map((name) => [name, hidden(read, name)]),
                  ),
                }),
            };
          };
          const shown = await chosen();
          assert.match(shown.read, /Booked as USD 40\.00 at 1\.35 of/u);
          await late(shown.yes, 'from a board');
          await (await chosen()).yes();
          done += 1;
          assert.equal(await entries(), at + done);

          // The assistant: its card says it, and a rate typed since stops it.
          const own = await kept(day);
          const cards: PlanForApproval[] = [];
          const planned = async (between: () => Promise<unknown>) => {
            const assistant = new OperationsAgentSession({
              immediateEdits: [],
              runtime: w.app.runtime,
              personHeaders: { cookie: 'northstar-demo-actor=manager' },
              companyId: COMPANY,
              approve: (one) => {
                cards.push(one);
                return Promise.resolve(true);
              },
            });
            await assistant.call('erp_query', {
              queryId: `${NS}:query.custom_deposit_get`,
              arguments: { recordId: own },
            });
            const { planId } = (
              await assistant.call('erp_plan', {
                intents: [
                  {
                    operationId: `${NS}:operation.custom_deposit_action_forfeit`,
                    target: own,
                  },
                ],
              })
            ).content as { planId?: string };
            assert.ok(planId, 'no plan was made');
            await between();
            return JSON.stringify(
              (
                await assistant.call('erp_execute', {
                  planId,
                  executionIdempotencyKey: 'once',
                })
              ).content,
            );
          };
          try {
            const stopped = await planned(() => rate(day, '1.25'));
            assert.match(stopped, /has not read this/u);
            assert.equal(await entries(), at + done, 'the assistant booked it');
          } finally {
            await rate(day, '1.35');
          }
          assert.match(
            JSON.stringify(cards[0]),
            /Booked as USD 40\.00 at 1\.35 of/u,
            'the card leaves out what the step books',
          );
          assert.match(await planned(() => Promise.resolve()), /succeeded/u);
          assert.equal(await entries(), at + done + 1);
        },
      );

      await t.test(
        'a fee the bank took and a deposit say it too, and are booked at it alone',
        async () => {
          await w.asOwner(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
            [COMPANY, randomUUID(), '6900', 'northstar.ledger:role.bank_fees'],
          );
          const record = await g.log('High tide');
          const on = (action: { readonly actionId: string }) =>
            g.at(LOG, record, action.actionId);
          const started = await on(start).yes(
            await on(start).review({
              company: COMPANY,
              bankAccountId: '1020',
              currency: 'USD',
              periodStart: day,
              periodEnd: day,
              openingBalance: '0',
              closingBalance: '-12.50',
              statementCsv: `Date,Amount,Description\n${day},-12.50,Fee`,
            }),
          );
          assert.match(started.text, /Done/u, started.text.slice(0, 600));
          /** A customer pays USD 80.00 at the till. */
          const tillPaid = async () => {
            const own = (local: string) =>
              `${NS}:field.custom_till_payment_${local}`;
            const recordId = randomUUID();
            await g.done('custom_till_payment_create', {
              recordId,
              legalEntityId: COMPANY,
              values: {
                [own('name')]: 'At the till',
                [own('currency')]: 'USD',
                [own('document_date')]: day,
                [own('amount')]: '80',
              },
              relations: {
                [`${NS}:relation.custom_till_payment_customer`]:
                  await w.supplier('Member Two'),
              },
            });
            await w.issue('custom_till_payment', recordId, undefined, COMPANY);
          };
          const both = [
            [
              fee,
              'postBankLine',
              {
                company: COMPANY,
                bankAccountId: '1020',
                currency: '',
                statementLine: '1',
                accountId: '6900',
              },
              '12.50',
              'CAD 16.88',
              '6900D1250=1688 1020C1250=1688',
            ],
            [
              bankIt,
              'depositReceipts',
              {
                company: COMPANY,
                date: day,
                bankAccountId: '1020',
                receipts: '',
                expectedTotal: '80.00',
              },
              '80.00',
              'CAD 108.00',
              '1020D8000=10800 1050C8000=10800',
            ],
          ] as const;
          await tillPaid();
          const [waiting] = await w.asOwner<{ entry: string }>(
            `SELECT x.entry_number||CASE l.line_number WHEN 1 THEN '' ELSE ':'||l.line_number END AS entry FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
               JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id) WHERE x.company_id=$1 AND a.account_code='1050' ORDER BY x.entry_number DESC LIMIT 1`,
            [COMPANY],
          );
          for (const [action, kind, typed, amount, worth, booked] of both) {
            const asked = {
              ...typed,
              ...('receipts' in typed && { receipts: waiting!.entry }),
            };
            const at = await entries();
            try {
              const late = await runAfter(
                w.app.runtime,
                kind,
                {
                  company: COMPANY,
                  recordId: COMPANY,
                },
                asked,
                () => rate(day, '1.25'),
              );
              assert.ok(
                late.read.includes(
                  `USD ${amount} at 1.35 of ${day}: ${worth}.`,
                ),
                late.read,
              );
              assert.equal(
                await entries(),
                at,
                `${kind} booked at a rate that nobody read`,
              );
              assert.match(late.says, /changed since you read it/u);
            } finally {
              await rate(day, '1.35');
            }
            const fields =
              kind === 'depositReceipts'
                ? { ...asked, [`receipts@${waiting!.entry}`]: '1' }
                : asked;
            const review = await on(action).review(fields);
            assert.ok(review.text.includes(worth), review.text.slice(0, 900));
            const done = await on(action).yes(review);
            assert.match(done.text, /Done/u, done.text.slice(0, 600));
            assert.equal(await last(), `USD: ${booked}`);
          }
        },
      );

      await t.test(
        'who may post no journal, or not take the step, is told no figure',
        async () => {
          await assert.rejects(
            w.asOwner(
              "SELECT platform.currency_worth_read($1,'USD',$2,100,NULL)",
              [COMPANY, day],
            ),
            /ledger\.unavailable/u,
            'somebody without the right reads what an amount is worth',
          );
          await assert.rejects(
            w.asOwner(
              "SELECT platform.currency_worth_read($1,'USD',$2,100,$3)",
              [COMPANY, day, `${NS}:operation.bookkeeping_bank_line_post`],
            ),
            /ledger\.unavailable/u,
            'an operation that is named opens it for who may not press it',
          );
          await assert.rejects(
            w.asOwner('SELECT platform.posting_rule_worth_read($1,$2,$3)', [
              w.releaseId,
              `${NS}:operation.custom_deposit_action_forfeit`,
              await kept(day),
            ]),
            /ledger\.unavailable/u,
            'somebody without the step reads what it would book',
          );
        },
      );

      /** The rows of the report over the month of these payments. */
      const told = async () => {
        const report = await w.visit(
          booksReportUrl(w.app.baseUrl, REPORT, COMPANY, {
            from: paidIn,
            through: new Date(Date.parse(day) - 86_400_000)
              .toISOString()
              .slice(0, 10),
          }),
        );
        return cellsOf(report.html).map((cells) => cells.join(' '));
      };
      const paper = async (
        type: 'custom_office_payment' | typeof PAID,
        party: string,
        amount: string,
        moved: string,
      ) => {
        const own = (local: string) => `${NS}:field.${type}_${local}`;
        const recordId = randomUUID();
        await g.done(`${type}_create`, {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [own('name')]: 'Paid',
            [own('currency')]: 'USD',
            [own('document_date')]: paidIn,
            [own('amount')]: amount,
          },
          relations: {
            [`${NS}:relation.${type}_${type === PAID ? 'customer' : 'supplier'}`]:
              party,
          },
        });
        await w.issue(
          type,
          recordId,
          w.accounts.get(`${COMPANY} 1010`),
          COMPANY,
          'manager',
          moved,
        );
        return recordId;
      };
      await t.test(
        'money in and out: paid from the bank in the money of the books, it went to a supplier',
        async () => {
          const supplier = await w.supplier('Rope maker');
          const bill = await w.bill(
            supplier,
            'Rope',
            '1000',
            paidIn,
            COMPANY,
            undefined,
            undefined,
            'USD',
          );
          const paid = await paper(
            'custom_office_payment',
            supplier,
            '1000',
            '1392.40',
          );
          const line = 'Suppliers and costs owed 0.00 1,392.40 -1,392.40';
          const rows = await told();
          assert.ok(rows.includes(line), rows.join(' | '));
          assert.ok(
            !rows.some((one) => /Not sorted/u.test(one)),
            rows.join(' | '),
          );
          await paper(PAID, await w.supplier('Member One'), '500', '670.10');
          const both = await told();
          assert.ok(both.includes(line), both.join(' | '));
          assert.ok(
            both.includes('Customers and sales 670.10 0.00 670.10'),
            both.join(' | '),
          );
          assert.ok(
            !both.some((one) => /Not sorted/u.test(one)),
            both.join(' | '),
          );
          assert.ok(bill);
          // Voided, it stands with the suppliers again, in the month of the void.
          await g.done('custom_office_payment_action_void', {
            recordId: paid,
            expectedRevision: 2,
            arguments: {},
          });
          const today = new Date().toISOString().slice(0, 10);
          const report = await w.visit(
            booksReportUrl(w.app.baseUrl, REPORT, COMPANY, {
              from: today,
              through: today,
            }),
          );
          const back = cellsOf(report.html).map((cells) => cells.join(' '));
          assert.ok(
            back.includes('Suppliers and costs owed 0.00 -1,392.40 1,392.40'),
            back.join(' | '),
          );
          assert.ok(
            !back.some((one) => /Not sorted/u.test(one)),
            back.join(' | '),
          );
        },
      );
    });
  },
);
