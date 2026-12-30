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

import { COMPANY } from '../agent/agent-world.js';
import {
  bookButton,
  booksGaps,
  cellsOf,
  LOG,
  logType,
} from '../helpers/books-gaps-world.js';
import {
  firstOf,
  NS,
  supplierTypes,
  withMonthlyBooks,
  type Json,
  type Page,
} from '../helpers/monthly-books-world.js';
import { typeRate, useOtherCurrencies } from '../helpers/other-currency.js';
import {
  basePatches,
  CUSTOMER,
  deposit,
  DEPOSIT_CLIENT,
  forfeitMember,
} from '../helpers/posting-rule-fixture.js';
import {
  booksReportUrl,
  cashFlowReport,
} from '../helpers/source-report-designs.js';
import {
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
    const move = bookButton(chain, LOG, 'moveMoney', 'Move it');
    chain.push(
      move.button,
      ...(basePatches.slice(0, 4) as unknown as Json[]),
      forfeitMember as unknown as Json,
      REPORT,
    );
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
      const rate = async (on: string, to: string) => {
        const client = await w.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            [w.tenantId, w.environmentId],
          );
          await typeRate(client, COMPANY, 'USD', on, to);
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };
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
          await g.done('custom_deposit_action_forfeit', {
            recordId: right,
            expectedRevision: 1,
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
        'who may post no journal, or not take the step, is told no figure',
        async () => {
          await assert.rejects(
            w.asOwner("SELECT platform.currency_worth_read($1,'USD',$2,100)", [
              COMPANY,
              day,
            ]),
            /ledger\.unavailable/u,
            'somebody without the right reads what an amount is worth',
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
