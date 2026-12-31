// postgres-suite: postgres-866 (estimate 90 s)
/**
 * CURRENCY-1 on PostgreSQL: the longer ways of a paper in dollars, each walked
 * to its end, where nothing of it stays, in dollars or at home. Books in CAD;
 * worked out by hand, 1.3527 on the day of the papers:
 *
 *   USD 1,000.00 = 1,352.70 in three parts: gain 4.26, gain 9.51, loss 4.53;
 *     the middle one taken back leaves 333.33 = 450.89, and is 9.51 again
 *   USD 777.77 = 1,052.09: 333.33 lets go of 450.90, a credit of 111.11 that
 *     names the invoice of 150.30, with nothing gained or lost
 *   USD 500.00 at 1.3655 = 682.75 on USD 433.21 = 586.00: gain 5.55; its rest,
 *     66.79 = 91.20, on USD 80.00 at 1.3391 = 107.13 a month later: gain 1.76
 *   a credit of USD 100.00 = 135.27 paid back at 1.3391: gain 1.36; paid back
 *     from the CAD bank, which shows 139.00: loss 3.73
 *   USD 2,000.00 = 2,705.40 paid before the bill, put aside at 1.3655 = 2,731.00
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { draftSettlement } from '../../packages/customization/src/linked-document-draft.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import {
  booksAuthored,
  firstOf,
  NS,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';
import { OTHER, supplierMoney } from '../helpers/supplier-money-designs.js';
import {
  MOORING,
  mooringInvoice,
  mooringPayment,
  PAID,
  takenBack,
} from '../helpers/write-off-designs.js';

const entity = (local: string) => `${NS}:entity.${local}`;
const BERTH = 'custom_berth_credit';
const LINED = 'custom_line_credit';
const REFUND = 'custom_money_back';
const PAYMENT = 'custom_office_payment';
const EARLY = 'custom_early_money';

function design(): Json[] {
  const chain: Json[] = [...supplierMoney(OTHER), mooringInvoice()];
  chain.push(mooringPayment(chain));
  chain.push(takenBack(chain));
  const lined = draftSettlement(booksAuthored(chain), 'Line credit', {
    target: entity(MOORING),
    applicationLabel: 'Line credit use',
    prefix: 'LC',
    creditRole: CREDIT_INVOICE_LINES,
  });
  assert.ok(lined, 'a credit of lines is not offered');
  chain.push(lined as unknown as Json);
  const back = draftCustomerCreditRefund(booksAuthored(chain), 'Money back', {
    credit: entity(BERTH),
    applicationLabel: 'Back use',
    prefix: 'MB',
  });
  assert.ok(back.status === 'drafted', JSON.stringify(back));
  chain.push(back.change as unknown as Json);
  return chain;
}

const later = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
const hidden = (html: string): Record<string, string> =>
  Object.fromEntries(
    [
      ...html.matchAll(
        /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
      ),
    ].map(([, name, value]) => [name!, value!]),
  );

test(
  'every way of a paper in another currency ends with nothing left of it',
  { timeout: 600_000 },
  async (t) => {
    await withMonthlyBooks('currency-parts', design(), async (w) => {
      const g = booksGaps(w);
      const first = firstOf(-1);
      const [up, high, low, next] = [
        later(first, 4),
        later(first, 8),
        later(first, 12),
        firstOf(0),
      ];
      const dollars = randomUUID();
      for (const [code, kind] of [
        ['1950', 'currency_clearing'],
        ['1300', 'other_current_asset'],
      ] as const) {
        const id = randomUUID();
        await w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
          [COMPANY, id, code, `northstar.ledger:role.${kind}`],
        );
        w.accounts.set(`${COMPANY} ${code}`, id);
      }
      await useOtherCurrencies(
        w.pool,
        COMPANY,
        {
          USD: [
            [first, '1.3527'],
            [up, '1.3655'],
            [high, '1.3812'],
            [low, '1.3391'],
            [next, '1.3391'],
          ],
        },
        { accounts: { '1020': [dollars, 'USD'] } },
      );
      const member = await w.supplier('Member One');
      const supplier = await w.supplier('Rope maker');
      const count = async () => (await g.entries()).length;
      /** What was booked since: the reason, and each line with its worth. */
      const booked = async (since: number) =>
        (
          await w.asOwner<{ one: string }>(
            `SELECT x.reason_code||': '||string_agg(a.account_code||l.side||l.amount||'='||l.home_amount,' ' ORDER BY l.line_number) AS one
               FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
               JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id)
              WHERE x.company_id=$1 AND x.entry_number>$2 GROUP BY x.entry_number,x.reason_code ORDER BY x.entry_number`,
            [COMPANY, since],
          )
        ).map(({ one }) => one);
      /** What is left of a paper, in its own currency and at home. */
      const left = async (record: string) => {
        const [row] = await w.asOwner<{ own: string; home: string }>(
          `SELECT p.left_amount::text AS own, p.left_home::text AS home FROM platform.open_item_post_dispositions d
             CROSS JOIN LATERAL north_star_internal.currency_paper(d.company_id,d.entity_id,d.record_id) p
            WHERE d.record_id=$1 AND d.reason_code='openItem.issue'`,
          [record],
        );
        return [Number(row!.own), Number(row!.home)];
      };
      const lines = async (type: string, parent: string, amount: string) => {
        const recordId = randomUUID();
        await g.done(`${type}_lines_create`, {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [`${NS}:field.${type}_lines_line_number`]: '1',
            [`${NS}:field.${type}_lines_item`]: 'Berth',
            [`${NS}:field.${type}_lines_amount`]: amount,
          },
          relations: { [`${NS}:relation.${type}_lines_parent`]: parent },
        });
        return recordId;
      };
      /** A paper on its form; its lines where its amount stands on them. */
      const drafted = async (
        type: string,
        day: string,
        amount: string | null,
        links: Readonly<Record<string, string>> = {},
      ) => {
        const recordId = randomUUID();
        const own = (local: string) => `${NS}:field.${type}_${local}`;
        const party = type.startsWith('custom_office') || type === EARLY;
        await g.done(`${type}_create`, {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [own('name')]: 'Paper',
            [own('currency')]: 'USD',
            [own('document_date')]: day,
            ...(amount !== null && { [own('amount')]: amount }),
          },
          relations: {
            [`${NS}:relation.${type}_${party ? 'supplier' : 'customer'}`]: party
              ? supplier
              : member,
            ...links,
          },
        });
        return recordId;
      };
      const invoice = async (amount: string, day = first) => {
        const recordId = await drafted(MOORING, day, null);
        const line = await lines(MOORING, recordId, amount);
        await w.issue(MOORING, recordId);
        return { recordId, line };
      };
      const came = async (amount: string, day: string) => {
        const recordId = await drafted(PAID, day, amount);
        await w.issue(PAID, recordId);
        return recordId;
      };
      const use = async (
        type: string,
        source: string,
        expectedRevision: number,
        target: string,
        amount: string,
      ) => {
        const applicationId = randomUUID();
        await g.done(`${type}_create`, {
          recordId: source,
          expectedRevision,
          arguments: { lines: [{ applicationId, target, amount }] },
        });
        return applicationId;
      };
      const on = (source: string, target: string, amount: string, rev = 2) =>
        use('custom_payment_use', source, rev, target, amount);
      const exchange = async (since: number) =>
        (await booked(since)).filter((one) => /^settlement/u.test(one));

      await t.test(
        'the middle one of three parts taken back, and used again',
        async () => {
          const paper = (await invoice('1000')).recordId;
          const parts = [
            await came('333.33', up),
            await came('333.33', high),
            await came('333.34', low),
          ];
          const before = await count();
          const uses = [
            await on(parts[0]!, paper, '333.33'),
            await on(parts[1]!, paper, '333.33'),
            await on(parts[2]!, paper, '333.34'),
          ];
          assert.deepEqual(await exchange(before), [
            'settlement.exchange: 1100D0=426 7100C0=426',
            'settlement.exchange: 1100D0=951 7100C0=951',
            'settlement.exchange: 1100C0=453 7200D0=453',
          ]);
          assert.deepEqual(await left(paper), [0, 0]);
          const taken = await count();
          await g.done('custom_payment_use_archive', {
            recordId: parts[1],
            expectedRevision: 3,
            arguments: { applicationIds: [uses[1]] },
          });
          assert.deepEqual(await exchange(taken), [
            'settlement.exchangeBack: 1100C0=951 7100D0=951',
          ]);
          assert.deepEqual(await left(paper), [33_333, 45_089]);
          const again = await count();
          await on(parts[1]!, paper, '333.33', 4);
          assert.deepEqual(await exchange(again), [
            'settlement.exchange: 1100D0=951 7100C0=951',
          ]);
          assert.deepEqual(await left(paper), [0, 0]);
        },
      );

      /** Issue on a paper's own page, as a person presses it. */
      const press = async (
        type: string,
        recordId: string,
        more: Readonly<Record<string, string>> = {},
      ) => {
        const page = w.recordUrl(type, recordId);
        const read = await w.visit(page, {
          operationId: `${NS}:operation.${type}_action_issue`,
          recordId,
          idempotencyKey: randomUUID(),
          ...more,
        });
        return { read, yes: () => w.visit(page, hidden(read.html)) };
      };
      /** A credit of the invoice's own line, not issued yet. */
      const linked = async (
        of: { readonly recordId: string; readonly line: string },
        amount: string,
      ) => {
        const recordId = await drafted(LINED, low, null, {
          [`${NS}:relation.${LINED}_invoice`]: of.recordId,
        });
        await g.done(`${LINED}_lines_create`, {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: {
            [`${NS}:field.${LINED}_lines_line_number`]: '1',
            [`${NS}:field.${LINED}_lines_item`]: 'Berth',
            [`${NS}:field.${LINED}_lines_amount`]: amount,
          },
          relations: {
            [`${NS}:relation.${LINED}_lines_parent`]: recordId,
            [`${NS}:relation.${LINED}_lines_invoice_line`]: of.line,
          },
        });
        return recordId;
      };
      await t.test(
        'a credit that names its invoice, used at once and used later',
        async () => {
          const paper = await invoice('777.77');
          await on(await came('333.33', up), paper.recordId, '333.33');
          assert.deepEqual(await left(paper.recordId), [44_444, 60_119]);
          const atOnce = await linked(paper, '111.11');
          const before = await count();
          const seen = await press(LINED, atOnce);
          assert.match(seen.read.html, /creditApplyGrant/u);
          await seen.yes();
          assert.deepEqual(await booked(before), [
            'openItem.issue: 1100C11111=15030 4000D11111=15030',
          ]);
          assert.deepEqual(await left(paper.recordId), [33_333, 45_089]);
          assert.deepEqual(await left(atOnce), [0, 0]);
          // The next one waits while more is paid, and is used after that.
          const waits = await linked(paper, '133.33');
          await w.issue(LINED, waits);
          assert.deepEqual(await left(waits), [13_333, 18_035]);
          await on(await came('200', low), paper.recordId, '200');
          const late = await count();
          await use(
            'custom_line_credit_use',
            waits,
            2,
            paper.recordId,
            '133.33',
          );
          assert.deepEqual(await left(paper.recordId), [0, 0]);
          assert.deepEqual(await left(waits), [0, 0]);
          assert.deepEqual(await exchange(late), []);
          // What such a credit is worth is worked out again from its paper.
          const [{ id }] = (await w.asOwner(
            'SELECT entry_id AS id FROM platform.ledger_entries WHERE record_id=$1',
            [waits],
          )) as unknown as readonly [{ readonly id: string }];
          const checked = () =>
            w.asOwner(
              'SELECT north_star_internal.currency_entry_checked(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),$1)',
              [id],
            );
          await checked();
          const forge = async (more: number) => {
            const client = await w.pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SET LOCAL session_replication_role = 'replica'",
              );
              await client.query(
                'UPDATE platform.ledger_lines SET converted=converted+$2 WHERE entry_id=$1',
                [id, more],
              );
              await client.query('COMMIT');
            } finally {
              client.release();
            }
          };
          await forge(500);
          try {
            await assert.rejects(
              checked(),
              /homeAmountWrong/u,
              'a credit is worth more than its paper carried',
            );
          } finally {
            await forge(-500);
          }
          await checked();
        },
      );

      await t.test(
        'the rest of an overpayment, used on a paper of the next month',
        async () => {
          const paid = await came('500', up);
          const small = (await invoice('433.21')).recordId;
          const before = await count();
          await on(paid, small, '433.21');
          assert.deepEqual(await left(paid), [6_679, 9_120]);
          const other = (await invoice('80', next)).recordId;
          await on(paid, other, '66.79', 3);
          assert.deepEqual(await exchange(before), [
            'settlement.exchange: 1100D0=555 7100C0=555',
            'settlement.exchange: 1100D0=176 7100C0=176',
          ]);
          assert.deepEqual(await left(paid), [0, 0]);
          assert.deepEqual(await left(other), [1_321, 1_769]);
        },
      );

      await t.test(
        'a credit is paid back in one press, from the bank in dollars and from the one at home',
        async () => {
          for (const [more, result, entries] of [
            [
              {},
              /Gain CAD 1\.36, on 7100/u,
              [
                'openItem.issue: 1020C10000=13391 1100D10000=13391',
                'settlement.exchange: 1100D0=136 7100C0=136',
              ],
            ],
            [
              {
                cashAccount: w.accounts.get(`${COMPANY} 1010`)!,
                cashMoved: '139',
              },
              /Loss CAD 3\.73, on 7200/u,
              [
                'openItem.issue: 1950C10000=13900 1100D10000=13900',
                'currency.exchange: 1950D13900=13900 1010C13900=13900',
                'settlement.exchange: 1100C0=373 7200D0=373',
              ],
            ],
          ] as const) {
            const credit = await drafted(BERTH, first, null);
            await lines(BERTH, credit, '100');
            await w.issue(BERTH, credit);
            const refund = await drafted(REFUND, low, '100');
            const before = await count();
            const seen = await press(REFUND, refund, {
              targetIssueSource: credit,
              ...more,
            });
            assert.match(seen.read.text, result, seen.read.text.slice(0, 900));
            const done = await seen.yes();
            assert.deepEqual(
              await booked(before),
              entries,
              done.text.slice(0, 900),
            );
            assert.deepEqual(await left(credit), [0, 0]);
            assert.deepEqual(await left(refund), [0, 0]);
          }
        },
      );

      await t.test(
        'money paid before the bill, on an account of the kind other current asset',
        async () => {
          const paid = await drafted(PAYMENT, first, '2000');
          await w.issue(PAYMENT, paid);
          const early = await drafted(EARLY, up, '2000');
          const before = await count();
          const seen = await press(EARLY, early, { targetIssueSource: paid });
          assert.match(
            seen.read.text,
            /Gain CAD 25\.60, on 7100/u,
            seen.read.text.slice(0, 900),
          );
          const done = await seen.yes();
          assert.deepEqual(
            await booked(before),
            [
              'openItem.issue: 1300D200000=273100 2000C200000=273100',
              'settlement.exchange: 2000D0=2560 7100C0=2560',
            ],
            `money paid ahead was not booked with its use: ${done.text.slice(0, 900)}`,
          );
          assert.deepEqual(await left(paid), [0, 0]);
          assert.deepEqual(await left(early), [0, 0]);
        },
      );

      await t.test(
        'what the bank shows is looked at again where it is far from the rate of the day',
        async () => {
          const paid = await drafted(PAYMENT, first, '1000');
          const bank = { cashAccount: w.accounts.get(`${COMPANY} 1010`)! };
          const near = await press(PAYMENT, paid, {
            ...bank,
            cashMoved: '1392.40',
          });
          assert.match(near.read.html, /confirmationGrant/u);
          assert.doesNotMatch(near.read.text, /more than a tenth/u);
          const slip = { ...bank, cashMoved: '13924.00' };
          const far = await press(PAYMENT, paid, slip);
          assert.doesNotMatch(far.read.html, /confirmationGrant/u);
          assert.match(
            far.read.text,
            new RegExp(
              `The bank shows CAD 13924(?:\\.00)? on 1010 Bank for USD 1000\\.00, and so it is booked\\. That is more than a tenth away from the rate of the day: USD 1000\\.00 at 1\\.3527 of ${first}: CAD 1352\\.70\\.`,
              'u',
            ),
            far.read.text.slice(0, 900),
          );
          const before = await count();
          const sure = await press(PAYMENT, paid, {
            ...slip,
            cashMovedSure: 'yes',
          });
          assert.match(sure.read.text, /more than a tenth away/u);
          await sure.yes();
          assert.equal((await booked(before)).length, 2);
        },
      );
    });
  },
);
