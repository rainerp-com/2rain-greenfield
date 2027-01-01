// postgres-suite: postgres-716 (estimate 84 s)
/**
 * CURRENCY-1 slice 2 on PostgreSQL: a payment is put on its paper in another
 * currency, on types this test makes itself. What the paper carried is let go
 * of, the difference is a gain or a loss, and taken back it goes back to the
 * cent. In CAD, worked out by hand (section 10 of the record):
 *
 *   bill of USD 1,000.00 at 1.35            carries 1,350.00
 *   paid whole at 1.38                      1,380.00, loss  30.00
 *   paid in two halves at 1.38              15.00 and 15.00
 *   1,000.00 at 1.3527 in three parts       9.10, 4.27, -3.83, nothing stays
 *   paid from the CAD bank, 1,392.40 left   loss 42.40
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool } from 'pg';

import {
  currencyFigureId,
  OPEN_ABROAD,
  OPEN_ABROAD_SOURCE,
} from '../../packages/canonical-model/src/currency-sources.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import {
  OWED_BESIDE,
  OWED_BESIDE_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import { layoutCommand } from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { commitConfirmedSteps } from '../../packages/postgres-provider/src/record-writer-transaction.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { bookButton, booksGaps } from '../helpers/books-gaps-world.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  BILL_TYPE,
  booksAuthored,
  firstOf,
  NS,
  supplierTypes,
  ticksToPay,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import { whenPaid } from '../helpers/when-paid-world.js';
import {
  LOST,
  MOORING,
  mooringInvoice,
  mooringPayment,
  neverPaid,
  PAID,
} from '../helpers/write-off-designs.js';

/** The three figures beside a bill, placed on its page as the form in Customize
 * sends it. */
function figuresOnTheBill(chain: readonly Json[]): Json {
  const page = `${NS}:surface.custom_office_bill_detail`;
  const authored = booksAuthored(chain) as Json & {
    surfaces: { surfaceId: string }[];
  };
  const known = knownForPages(
    authored,
    engineCatalogue(authored),
  )(authored.surfaces.find(({ surfaceId }) => surfaceId === page) as never);
  return layoutCommand(
    { ...layoutOf(authored, page, 'detail'), known },
    {
      action: 'addPart',
      part: {
        label: 'At home',
        entries: [
          {
            source: 'page:figures',
            show: 'figures',
            columns: (['carried', 'rate', 'gained'] as const).map((one) => ({
              columnId: currencyFigureId(one, BILL_TYPE),
            })),
          },
        ],
      },
    },
  ) as unknown as Json;
}

const later = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
const type = (local: string) => `${NS}:entity.${local}`;

test(
  'a payment in another currency is put on its paper, and taken off again',
  { timeout: 900_000 },
  async (t) => {
    const chain: Json[] = [supplierTypes(), ticksToPay(), mooringInvoice()];
    chain.push(mooringPayment(chain));
    chain.push(neverPaid(chain));
    const off = bookButton(chain, MOORING, 'writeOff', 'This is never paid');
    chain.push(off.button);
    const done = bookButton(chain, MOORING, 'workOutOpenAmounts', 'Month done');
    chain.push(done.button);
    const back = bookButton(chain, MOORING, 'takeChangedMoneyBack', 'Not so');
    chain.push(back.button);
    const shut = bookButton(chain, MOORING, 'closeBooks', 'Shut the month');
    chain.push(shut.button);
    for (const source of [OPEN_ABROAD_SOURCE, OWED_BESIDE_SOURCE])
      chain.push(readyList(source)(booksAuthored(chain)) as Json);
    chain.push(figuresOnTheBill(chain));
    await withMonthlyBooks('currency-settle', chain, async (w) => {
      const g = booksGaps(w);
      const f = await ledgerFileWorld(w);
      const first = firstOf(-1);
      const paidOn = later(first, 9);
      const [second, third] = [later(first, 4), later(first, 14)];
      const dollars = randomUUID();
      for (const [code, kind, label] of [
        ['6950', 'other_expense', 'Never paid by customers'],
        ['1950', 'currency_clearing', 'In between'],
      ] as const) {
        const id = randomUUID();
        await w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [COMPANY, id, code, `northstar.ledger:role.${kind}`, label],
        );
        w.accounts.set(`${COMPANY} ${code}`, id);
      }
      await useOtherCurrencies(
        w.pool,
        COMPANY,
        {
          USD: [
            [first, '1.35'],
            [second, '1.3527'],
            [paidOn, '1.38'],
            [later(first, 10), '1.3655'],
            [third, '1.3412'],
            [today(), '1.4'],
          ],
        },
        { accounts: { '1020': [dollars, 'USD'] } },
      );
      w.accounts.set(`${COMPANY} 1020`, dollars);
      const supplier = await w.supplier('Rope maker');
      const member = await w.supplier('Member One');

      const useRate = async (day: string, rate: string) => {
        await w.asOwner(
          "SELECT north_star_internal.dated_factor_record($1,'currency','USD','CAD',$2,$3,'person',NULL,gen_random_uuid())",
          [COMPANY, day, rate],
        );
      };
      /** Every entry from one on: currency, day, reason, lines with their worth. */
      const entries = async (from = 0) =>
        (
          (await w.asOwner(
            `SELECT x.currency_code||' '||x.accounting_date||' '||coalesce(x.reason_code,'-')||': '||
                 string_agg(a.account_code||l.side||l.amount||'='||l.home_amount,' ' ORDER BY l.line_number) AS one
                 FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
                 JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id)
                WHERE x.company_id=$1 AND x.entry_number>$2 GROUP BY x.entry_id,x.entry_number,x.currency_code,x.accounting_date,x.reason_code ORDER BY x.entry_number`,
            [COMPANY, from],
          )) as unknown as readonly { readonly one: string }[]
        ).map(({ one }) => one);
      const count = async () => (await entries()).length;
      /** What each account stands at in the money of the books, in cents. */
      const atHome = async () =>
        Object.fromEntries(
          (
            (await w.asOwner(
              `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END)::text AS net
                   FROM platform.ledger_lines l JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id)
                  WHERE l.company_id=$1 GROUP BY 1 ORDER BY 1`,
              [COMPANY],
            )) as unknown as readonly { code: string; net: string }[]
          ).map(({ code, net }) => [code, net]),
        ) as Record<string, string>;
      const bill = (name: string, amount: string, day = first, cur = 'USD') =>
        w.bill(supplier, name, amount, day, COMPANY, undefined, undefined, cur);
      const money = async (
        of: 'custom_office_payment' | typeof PAID,
        amount: string,
        day: string,
        account?: string,
        moved?: string,
      ) => {
        const recordId = randomUUID();
        const own = (local: string) => `${NS}:field.${of}_${local}`;
        await g.done(`${of}_create`, {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [own('name')]: 'Paid',
            [own('currency')]: 'USD',
            [own('document_date')]: day,
            [own('amount')]: amount,
          },
          relations: {
            [`${NS}:relation.${of}_${of === PAID ? 'customer' : 'supplier'}`]:
              of === PAID ? member : supplier,
          },
        });
        const said = await w.issue(
          of,
          recordId,
          account && w.accounts.get(`${COMPANY} ${account}`),
          COMPANY,
          'manager',
          moved,
        );
        return { recordId, said };
      };
      const use = async (
        of: 'custom_office_allocation' | 'custom_payment_use',
        source: string,
        expectedRevision: number,
        ...on: readonly (readonly [target: string, amount: string])[]
      ) => {
        const lines = on.map(([target, amount]) => ({
          applicationId: randomUUID(),
          target,
          amount,
        }));
        await g.done(`${of}_create`, {
          recordId: source,
          expectedRevision,
          arguments: { lines },
        });
        return lines.map(({ applicationId }) => applicationId);
      };
      const pay = async (amount: string, day: string) =>
        (await money('custom_office_payment', amount, day)).recordId;
      const owed = async (of: string, id: string) => {
        const one = (await w.documents(type(of))).find(
          (each) => each.id === id,
        )!;
        return `${one.balance!} ${one.state}`;
      };

      await t.test(
        'the settlement takes each requested line once in its own company',
        async () => {
          // Use the storage reader with a transaction-local copy of the
          // relevant generated columns. These IDs deliberately collide.
          const client = await w.pool.connect();
          const other = randomUUID(),
            paying = randomUUID(),
            target = randomUUID();
          const firstLine = randomUUID(),
            next = randomUUID(),
            foreign = randomUUID();
          const item = { entityId: 'lines', balanceFieldId: 'value' };
          const storage = {
            entities: [
              {
                ...item,
                physicalTableName: 'settlement_fixture_lines',
                legalEntity: { column: 'legal_entity_id' },
                columns: [
                  { canonicalFieldId: 'value', physicalName: 'amount' },
                ],
              },
            ],
            relations: ['paying', 'target'].map((relationId) => ({
              relationId,
              relationColumn: { physicalName: relationId },
            })),
          };
          const binding = {
            application: {
              entityId: item.entityId,
              sourceRelationId: 'paying',
              targetRelationId: 'target',
              amountFieldId: 'value',
            },
          };
          const batch = async (ids: string[], applying = true) =>
            (
              await client.query(
                'SELECT * FROM north_star_internal.currency_uses_bound($1,$2,$3,$4,$5)',
                [storage, binding, ids, paying, applying],
              )
            ).rows;
          const amount = async (company: string) =>
            (
              await client.query<{ balance: string | null }>(
                "SELECT north_star_internal.currency_owed($1,$2,$3,$4,'USD')::text AS balance",
                [storage, item, company, firstLine],
              )
            ).rows[0]!.balance;
          try {
            await client.query('BEGIN');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
              [w.tenantId, w.environmentId],
            );
            await client.query(`CREATE TABLE north_star_module.settlement_fixture_lines (
              tenant_id uuid, environment_id uuid, legal_entity_id uuid, record_id uuid,
              paying uuid, target uuid, amount numeric, archived_at timestamptz,
              PRIMARY KEY(tenant_id, environment_id, legal_entity_id, record_id))`);
            await client.query(
              `INSERT INTO north_star_module.settlement_fixture_lines VALUES
              ($1,$2,$3,$5,$8,$9,20,NULL), ($1,$2,$4,$5,$9,$8,97,NULL),
              ($1,$2,$3,$6,$8,$9,10,NULL), ($1,$2,$4,$7,$8,$9,68,NULL)`,
              [
                w.tenantId,
                w.environmentId,
                COMPANY,
                other,
                firstLine,
                next,
                foreign,
                paying,
                target,
              ],
            );
            const ordered = [
              {
                company: COMPANY,
                pieces: [
                  { id: next, target, amount: 10 },
                  { id: firstLine, target, amount: 20 },
                ],
              },
            ];
            assert.deepEqual(
              await batch([next, firstLine]),
              ordered,
              'a line on another payment changed the ordered shares',
            );
            assert.deepEqual(
              await batch([firstLine, foreign]),
              [],
              'one grant borrowed a line from another company',
            );
            assert.deepEqual(
              await batch([firstLine, firstLine]),
              [],
              'one line counted twice for the same payment',
            );
            assert.deepEqual(await batch([firstLine, randomUUID()]), []);
            assert.deepEqual(await batch([firstLine], false), []);
            assert.equal(
              await amount(randomUUID()),
              null,
              'another company supplied the balance',
            );
            assert.equal(await amount(COMPANY), '2000');
            assert.equal(await amount(other), '9700');
            await client.query(
              'UPDATE north_star_module.settlement_fixture_lines SET archived_at = now() WHERE legal_entity_id = $1',
              [COMPANY],
            );
            assert.deepEqual(await batch([next, firstLine]), []);
            assert.deepEqual(await batch([next, firstLine], false), ordered);
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        },
      );

      await t.test(
        'paid whole at another rate: the difference is a loss, once',
        async () => {
          const rope = await bill('Rope', '1000');
          const paid = await pay('1000', paidOn);
          const before = await count();
          const [use1] = await use('custom_office_allocation', paid, 2, [
            rope,
            '1000',
          ]);
          assert.deepEqual(await entries(before), [
            `USD ${paidOn} settlement.exchange: 2000C0=3000 7200D0=3000`,
          ]);
          assert.equal(await owed('custom_office_bill', rope), '0 settled');
          assert.equal((await atHome())['2000'], '0');
          // Taken back on the day of the press, to the cent, whatever the rate is now.
          const taken = await count();
          await g.done('custom_office_allocation_archive', {
            recordId: paid,
            expectedRevision: 3,
            arguments: { applicationIds: [use1!] },
          });
          assert.deepEqual(await entries(taken), [
            `USD ${today()} settlement.exchangeBack: 2000D0=3000 7200C0=3000`,
          ]);
          assert.equal(await owed('custom_office_bill', rope), '1000 open');
          // Used again, it is the same loss again.
          const again = await count();
          await use('custom_office_allocation', paid, 4, [rope, '1000']);
          assert.deepEqual(await entries(again), [
            `USD ${paidOn} settlement.exchange: 2000C0=3000 7200D0=3000`,
          ]);
        },
      );

      await t.test('two halves lose the same, together', async () => {
        const twine = await bill('Twine', '1000');
        const before = await count();
        for (const half of ['500', '500'])
          await use('custom_office_allocation', await pay(half, paidOn), 2, [
            twine,
            half,
          ]);
        assert.deepEqual(
          (await entries(before)).filter((one) => /settlement/u.test(one)),
          Array(2).fill(
            `USD ${paidOn} settlement.exchange: 2000C0=1500 7200D0=1500`,
          ),
        );
        assert.equal((await atHome())['2000'], '0');
      });

      await t.test(
        'three uneven parts leave no cent, and one of them gains',
        async () => {
          const sail = await bill('Sail', '1000', second);
          const before = await count();
          for (const [part, day] of [
            ['333.33', paidOn],
            ['333.33', later(first, 10)],
            ['333.34', third],
          ] as const)
            await use('custom_office_allocation', await pay(part, day), 2, [
              sail,
              part,
            ]);
          assert.deepEqual(
            (await entries(before))
              .filter((one) => /settlement/u.test(one))
              .map((one) => one.split(': ')[1]),
            [
              '2000C0=910 7200D0=910',
              '2000C0=427 7200D0=427',
              '2000D0=383 7100C0=383',
            ],
          );
          assert.equal((await atHome())['2000'], '0');
        },
      );

      await t.test(
        'one payment on three bills is one entry, and one bill alone comes back',
        async () => {
          const bills = [
            await bill('Oar', '100'),
            await bill('Bell', '200', second),
            await bill('Lamp', '300'),
          ];
          const paid = await pay('600', paidOn);
          const before = await count();
          const uses = await use(
            'custom_office_allocation',
            paid,
            2,
            [bills[0]!, '100'],
            [bills[1]!, '200'],
            [bills[2]!, '300'],
          );
          // 3.00, 276.00 - 270.54 = 5.46 and 9.00.
          assert.deepEqual(await entries(before), [
            `USD ${paidOn} settlement.exchange: 2000C0=1746 7200D0=1746`,
          ]);
          // Keep the exact issued grant and invocation. Only the copy passed
          // to the deferred guard changes, with one repeated ID and one gone.
          const verify = (secondLine: string) =>
            w.asOwner(
              `SELECT north_star_internal.open_item_verify_legs(
               jsonb_populate_record(g, jsonb_build_object('input',
                jsonb_set(g.input,'{arguments,lines,1,applicationId}',to_jsonb($2::uuid)))))
             FROM platform.open_item_settlements s
             JOIN platform.open_item_approval_grants g USING(tenant_id, environment_id, grant_id)
            WHERE s.application_id=$1 AND s.company_id=$3`,
              [uses[0], secondLine, COMPANY],
            );
          assert.equal((await verify(uses[1]!)).length, 1);
          const stale = await w.asOwner(
            `SELECT b.company FROM platform.open_item_settlements s
               JOIN platform.open_item_approval_grants g USING(tenant_id, environment_id, grant_id)
               CROSS JOIN LATERAL north_star_internal.currency_uses_bound(
                 north_star_internal.ledger_release_projection(g.release_id,'northstar.compiler:projection-family.storage-target'),
                 north_star_internal.open_item_post_binding(g.release_id,g.operation_id,g.capability_id),
                 ARRAY[s.application_id],s.source_id,true) b
              WHERE s.application_id=$1 AND s.company_id=$2`,
            [uses[1], COMPANY],
          );
          assert.deepEqual(stale, [], 'a committed line counted as fresh');
          await assert.rejects(
            verify(uses[0]!),
            /ledger\.settlementMissing/u,
            'the deferred check counted a repeated line in place of a missing one',
          );

          const ending = (
            company: string,
            source: string,
            target: string,
            amount = '200',
          ) =>
            w.asOwner<{ booked: string }>(
              `SELECT u.booked::text AS booked FROM platform.open_item_settlements s
                 JOIN platform.open_item_approval_grants g USING(tenant_id, environment_id, grant_id)
                 CROSS JOIN LATERAL north_star_internal.currency_uses_to_end($1,
                   north_star_internal.open_item_post_binding(g.release_id,g.operation_id,g.capability_id),
                   $2,$3,'USD') u WHERE s.application_id=$4 AND s.company_id=$5`,
              [
                company,
                source,
                JSON.stringify([{ id: uses[1], target, amount }]),
                uses[1],
                COMPANY,
              ],
            );
          assert.deepEqual(await ending(COMPANY, paid, bills[1]!), [
            { booked: paidOn },
          ]);
          assert.deepEqual(
            await ending(randomUUID(), paid, bills[1]!),
            [],
            'the reversal borrowed a date from another company',
          );
          assert.deepEqual(await ending(COMPANY, randomUUID(), bills[1]!), []);
          assert.deepEqual(await ending(COMPANY, paid, bills[0]!), []);
          assert.deepEqual(await ending(COMPANY, paid, bills[1]!, '100'), []);
          const taken = await count();
          await g.done('custom_office_allocation_archive', {
            recordId: paid,
            expectedRevision: 3,
            arguments: { applicationIds: [uses[1]!] },
          });
          assert.deepEqual(await entries(taken), [
            `USD ${today()} settlement.exchangeBack: 2000D0=546 7200C0=546`,
          ]);
          assert.deepEqual(await ending(COMPANY, paid, bills[1]!), []);
          await use('custom_office_allocation', paid, 4, [bills[1]!, '200']);
          assert.equal((await atHome())['2000'], '0');
        },
      );

      await t.test(
        'a customer who pays more than was carried is a gain, and is told before the yes',
        async () => {
          const berth = randomUUID();
          const own = (local: string) => `${NS}:field.${MOORING}_${local}`;
          await g.done(`${MOORING}_create`, {
            recordId: berth,
            legalEntityId: COMPANY,
            values: {
              [own('name')]: 'Berth 7',
              [own('currency')]: 'USD',
              [own('document_date')]: first,
            },
            relations: { [`${NS}:relation.${MOORING}_customer`]: member },
          });
          await g.done(`${MOORING}_lines_create`, {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [own('lines_line_number')]: '1',
              [own('lines_item')]: 'Berth',
              [own('lines_amount')]: '1000',
            },
            relations: { [`${NS}:relation.${MOORING}_lines_parent`]: berth },
          });
          await w.issue(MOORING, berth);
          const { recordId: came } = await money(PAID, '666.68', paidOn);
          const told = await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              w.app.runtime.operationGateway.reviewUse(
                view,
                `${NS}:operation.custom_payment_use_create`,
                {
                  recordId: came,
                  expectedRevision: 2,
                  arguments: {
                    lines: [
                      {
                        applicationId: randomUUID(),
                        target: berth,
                        amount: '666.68',
                      },
                    ],
                  },
                },
                COMPANY,
              ),
          );
          // 920.02 came; 900.02 was carried.
          assert.equal(told, 'Gain CAD 20.00, on 7100 Account 7100.');
          const before = await count();
          await use('custom_payment_use', came, 2, [berth, '666.68']);
          assert.deepEqual(await entries(before), [
            `USD ${paidOn} settlement.exchange: 1100D0=2000 7100C0=2000`,
          ]);
          // USD 333.32 is left and carries 449.98; the write-off takes just that.
          const at = g.at(MOORING, berth, off.actionId);
          const account = w.accounts.get(`${COMPANY} 6950`)!;
          const review = await at.review({
            reason: 'Sailed away',
            day: today(),
            account,
          });
          assert.match(review.text, /What is posted/u, review.text);
          const written = await count();
          const done = await at.yes(review);
          assert.match(done.text, /written off/u, done.text.slice(0, 500));
          assert.deepEqual(await entries(written), [
            `USD ${today()} openItem.issue: 6950D33332=44998 1100C33332=44998`,
          ]);
          assert.equal((await atHome())['1100'], '0');
          assert.equal((await w.documents(type(LOST))).length, 1);
        },
      );

      await t.test(
        'a bill in dollars paid from the bank in the money of the books',
        async () => {
          const hull = await bill('Hull', '1000');
          const before = await count();
          const { recordId: paid, said } = await money(
            'custom_office_payment',
            '1000',
            paidOn,
            '1010',
            '1392.40',
          );
          assert.match(
            String(said),
            /The bank shows CAD 1392\.40 on 1010 Bank for USD 1000/u,
          );
          assert.deepEqual(await entries(before), [
            `USD ${paidOn} openItem.issue: 1950C100000=139240 2000D100000=139240`,
            `CAD ${paidOn} currency.exchange: 1950D139240=139240 1010C139240=139240`,
          ]);
          const used = await count();
          const [applied] = await use('custom_office_allocation', paid, 2, [
            hull,
            '1000',
          ]);
          assert.deepEqual(await entries(used), [
            `USD ${paidOn} settlement.exchange: 2000C0=4240 7200D0=4240`,
          ]);
          assert.equal((await atHome())['1950'], '0');
          // Not by itself: the pair belongs to that payment.
          const half = (
            await w.pool.query<{ n: string }>(
              'SELECT max(entry_number)::text AS n FROM platform.ledger_entries WHERE company_id=$1 AND reason_code=$2',
              [COMPANY, 'currency.exchange'],
            )
          ).rows[0]!.n;
          const pressed = g.at(
            MOORING,
            (await w.documents(type(MOORING)))[0]!.id,
            back.actionId,
          );
          const alone = await pressed.yes(
            await pressed.review({
              company: COMPANY,
              entryNumber: half,
              reason: 'Wrong',
            }),
          );
          assert.match(alone.text, /belongs to a payment/u, alone.text);
          // Voided, both halves go back with it.
          await g.done('custom_office_allocation_archive', {
            recordId: paid,
            expectedRevision: 3,
            arguments: { applicationIds: [applied!] },
          });
          const voided = await count();
          await g.done('custom_office_payment_action_void', {
            recordId: paid,
            expectedRevision: 4,
            arguments: {},
          });
          assert.deepEqual(await entries(voided), [
            `USD ${today()} openItem.void: 1950D100000=139240 2000C100000=139240`,
            `CAD ${today()} currency.exchangeVoid: 1950C139240=139240 1010D139240=139240`,
          ]);
          assert.equal((await atHome())['1950'], '0');
          // Without the amount it is asked for, and nothing is posted.
          await assert.rejects(
            money('custom_office_payment', '10', paidOn, '1010'),
            /cashMovedNeeded: 1010 Bank, CAD, USD/u,
          );
        },
      );

      await t.test(
        'ticked bills in two currencies are paid in one press',
        async () => {
          const [chain1, anchor] = [
            await bill('Chain', '100'),
            await bill('Anchor', '50', first, 'CAD'),
          ];
          const page = w.listUrl('custom_office_bill');
          const open = await w.visit(page);
          const read = await w.visit(page, {
            ...Object.fromEntries(
              [chain1, anchor].map((id) => [
                `tick_${id}`,
                new RegExp(
                  `name="tick_${id}" type="checkbox" value="([^"]+)"`,
                  'u',
                ).exec(open.html)?.[1] ?? '2',
              ]),
            ),
            tickButton: 'Pay the ticked bills',
            ask_date: today(),
            ask_account: w.accounts.get(`${COMPANY} 1010`)!,
            tickStep: 'review',
          });
          const before = await count();
          // Meanwhile losses go on another account: that is not what was read.
          const other = randomUUID();
          await w.asOwner(
            "SELECT north_star_internal.ledger_put_account($1,$2,'7300','northstar.ledger:role.exchange_loss','Other losses',true)",
            [COMPANY, other],
          );
          const losses = (account: string) =>
            w.asOwner(
              `INSERT INTO platform.currency_setups SELECT tenant_id,environment_id,company_id,revision+1,currencies,gain_account_id,$2,month_gain_account_id,month_loss_account_id,rate_days,principal_id,gen_random_uuid()
                 FROM platform.currency_setups WHERE company_id=$1 ORDER BY revision DESC LIMIT 1`,
              [COMPANY, account],
            );
          const [{ loss }] = (await w.asOwner(
            'SELECT loss_account_id AS loss FROM platform.currency_setups WHERE company_id=$1 ORDER BY revision DESC LIMIT 1',
            [COMPANY],
          )) as unknown as readonly [{ readonly loss: string }];
          await losses(other);
          try {
            await w.visit(page, { ...read.fields, tickStep: 'press' });
            // It was said before the yes, of the bill in dollars alone.
            assert.deepEqual(
              read.text.match(/(?:Gain|Loss) CAD [^,]*, on \d+/gu),
              ['Loss CAD 5.00, on 7200'],
              read.text.slice(0, 1500),
            );
            assert.equal(
              await count(),
              before,
              'a loss nobody read was booked',
            );
          } finally {
            await losses(loss);
          }
          const done = await w.visit(page, {
            ...read.fields,
            tickStep: 'press',
          });
          const said = await entries(before);
          assert.deepEqual(
            said.sort(),
            [
              `CAD ${today()} openItem.issue: 1010C5000=5000 2000D5000=5000`,
              `USD ${today()} openItem.issue: 1020C10000=14000 2000D10000=14000`,
              `USD ${today()} settlement.exchange: 2000C0=500 7200D0=500`,
            ],
            `${read.text.slice(0, 900)}\n${done.text.slice(0, 900)}`,
          );
          const rest = (await w.documents(BILL_TYPE)).filter(({ id }) =>
            [chain1, anchor].some((one) => one === id),
          );
          assert.deepEqual(
            rest.map(({ state }) => state),
            ['settled', 'settled'],
          );
        },
      );

      await t.test(
        'ticked bills in dollars, and no account in dollars: to be paid one at a time',
        async () => {
          const rudder = await bill('Rudder', '100');
          const inUse = (active: boolean) =>
            w.asOwner(
              'UPDATE platform.ledger_accounts SET active=$2 WHERE company_id=$1 AND account_id=$3',
              [COMPANY, active, dollars],
            );
          await inUse(false);
          try {
            const page = w.listUrl('custom_office_bill');
            const open = await w.visit(page);
            const read = await w.visit(page, {
              [`tick_${rudder}`]:
                new RegExp(
                  `name="tick_${rudder}" type="checkbox" value="([^"]+)"`,
                  'u',
                ).exec(open.html)?.[1] ?? '2',
              tickButton: 'Pay the ticked bills',
              ask_date: today(),
              ask_account: w.accounts.get(`${COMPANY} 1010`)!,
              tickStep: 'review',
            });
            assert.match(
              read.text,
              /The money would go through an account in CAD, and there is none in USD\. .* Pay these one at a time, each with a payment of its own\./u,
              read.text.slice(0, 1200),
            );
          } finally {
            await inUse(true);
          }
          const paid = await pay('100', paidOn);
          await use('custom_office_allocation', paid, 2, [rudder, '100']);
        },
      );

      await t.test(
        'two payments on one bill at once: both count what the other let go of',
        async () => {
          const mast = await bill('Mast', '1000', second);
          const paid = [
            await pay('333.33', paidOn),
            await pay('666.67', later(first, 10)),
          ];
          const before = await count();
          await Promise.all([
            use('custom_office_allocation', paid[0]!, 2, [mast, '333.33']),
            use('custom_office_allocation', paid[1]!, 2, [mast, '666.67']),
          ]);
          assert.equal((await entries(before)).length, 2);
          assert.equal(await owed('custom_office_bill', mast), '0 settled');
          const { rows } = await w.pool.query<{ n: string }>(
            `SELECT sum(target_home)::text AS n FROM platform.open_item_settlements WHERE target_id=$1 AND undone_on IS NULL`,
            [mast],
          );
          assert.equal(rows[0]!.n, '135270');
        },
      );

      /** A list over a source, as the owner reads it. */
      const listed = (surface: string) =>
        w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            readSourceView(
              w.app.runtime.queryGateway,
              view as never,
              `${NS}:surface.${surface}`,
              'All',
              COMPANY,
            ),
        );

      await t.test(
        'what is open, its rate, what it carries, and what was gained or lost are read',
        async () => {
          const keel = await bill('Keel', '1000', second);
          const paid = await pay('333.33', paidOn);
          await use('custom_office_allocation', paid, 2, [keel, '333.33']);
          const open = await listed(
            'custom_open_amounts_in_other_currencies_list',
          );
          const row = open.rows.find(({ recordId }) => recordId === keel);
          assert.ok(row, JSON.stringify(open.rows).slice(0, 800));
          assert.deepEqual(
            [
              OPEN_ABROAD.open,
              OPEN_ABROAD.currency,
              OPEN_ABROAD.rate,
              OPEN_ABROAD.day,
              OPEN_ABROAD.carried,
              OPEN_ABROAD.home,
            ].map((column) => String(row.values[column])),
            ['666.67', 'USD', '1.3527', second, '901.80', 'CAD'],
          );
          const figures = await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              w.app.runtime.figuresOfRecord(view as never, {
                company: COMPANY,
                recordId: keel,
                figureIds: (['carried', 'rate', 'gained'] as const).map((one) =>
                  currencyFigureId(one, BILL_TYPE),
                ),
              }),
          );
          assert.deepEqual(
            Object.fromEntries(
              figures.map(({ figure, values }) => [
                figure.label,
                values[figure.figureId],
              ]),
            ),
            {
              'Carried at home': '901.80',
              Rate: '1.3527',
              'Gain or loss': '-9.10',
            },
          );
          // At home the open papers and the books tell the same.
          const beside = async () =>
            (await listed('custom_owed_beside_the_books_list')).rows
              .filter(({ values }) => values[OWED_BESIDE.currency] === 'USD')
              .map(({ values }) =>
                [
                  OWED_BESIDE.difference,
                  OWED_BESIDE.differenceHome,
                  OWED_BESIDE.home,
                ].map((column) => String(values[column])),
              );
          assert.deepEqual(await beside(), [['0.00', '0.00', 'CAD']]);
          // Who may read everything but one list, each in turn: never another figure.
          const { asked } = await oneListAway({
            admin: w.pool,
            gateway: w.app.runtime.queryGateway,
            run: (work) =>
              w.app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) => work(view as never),
              ),
            company: COMPANY,
          });
          for (const one of [
            OPEN_ABROAD_SOURCE,
            ...(['carried', 'rate', 'gained'] as const).map((figure) =>
              currencyFigureId(figure, BILL_TYPE),
            ),
          ])
            assert.ok(asked.includes(one), asked.join(' '));
        },
      );

      await t.test(
        'the end of the month between the bill and its payment counts nothing twice',
        async () => {
          const loss = async () => Number((await atHome())['7200']);
          // What is open so far is worked out and turned back; then one bill more.
          const last = later(firstOf(0), -1);
          const buoy = await bill('Buoy', '1000');
          await useRate(last, '1.37');
          const berth = (await w.documents(type(MOORING)))[0]!.id;
          const press = async () => {
            const at = g.at(MOORING, berth, done.actionId);
            return at.yes(await at.review({ company: COMPANY, date: last }));
          };
          const before = await loss();
          const worked = await count();
          assert.match((await press()).text, /Done/u);
          const booked = (await entries(worked)).filter((one) =>
            /USD/u.test(one),
          );
          assert.equal(booked.length, 2, booked.join('\n'));
          const paid = await pay('1000', today());
          await use('custom_office_allocation', paid, 2, [buoy, '1000']);
          // 1,400.00 less 1,350.00: the month's part was turned back the next day.
          const payables = async () => (await atHome())['2000'];
          const open = await listed(
            'custom_open_amounts_in_other_currencies_list',
          );
          const carried = open.rows
            .filter(({ values }) => values[OPEN_ABROAD.home] === 'CAD')
            .reduce(
              (sum, { values }) =>
                sum + Math.round(Number(values[OPEN_ABROAD.carried]) * 100),
              0,
            );
          assert.equal(Number(await payables()), -carried);
          assert.ok((await loss()) > before);
          const said = await w.pool.query<{ n: string }>(
            `SELECT sum(source_home-target_home)::text AS n FROM platform.open_item_settlements WHERE target_id=$1 AND undone_on IS NULL`,
            [buoy],
          );
          assert.equal(said.rows[0]!.n, '5000');
        },
      );

      await t.test(
        'the page of a payment asks which account, and what the bank shows on one at home',
        async () => {
          const recordId = randomUUID();
          const own = (local: string) =>
            `${NS}:field.custom_office_payment_${local}`;
          await g.done('custom_office_payment_create', {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [own('name')]: 'By page',
              [own('currency')]: 'USD',
              [own('document_date')]: paidOn,
              [own('amount')]: '10',
            },
            relations: {
              [`${NS}:relation.custom_office_payment_supplier`]: supplier,
            },
          });
          const page = w.recordUrl('custom_office_payment', recordId);
          const issue = {
            operationId: `${NS}:operation.custom_office_payment_action_issue`,
            recordId,
          };
          const asked = await w.visit(page, {
            ...issue,
            cashAccount: w.accounts.get(`${COMPANY} 1010`)!,
          });
          assert.match(asked.text, /1020 Bank in USD \(USD\)/u, asked.text);
          assert.match(
            asked.text,
            /What the bank shows for it, on an account in CAD/u,
          );
          const read = await w.visit(page, {
            ...issue,
            cashAccount: w.accounts.get(`${COMPANY} 1010`)!,
            cashMoved: '13.90',
          });
          assert.match(
            read.text,
            /The bank shows CAD 13\.90 on 1010 Bank for USD 10/u,
            read.text.slice(0, 900),
          );
        },
      );

      await t.test(
        'the walls: no use without its row, no difference without its use, no rate borrowed from a paper',
        async () => {
          const cable = await bill('Cable', '100');
          const paid = await pay('100', paidOn);
          // The one place left out: the use itself is refused at the end.
          const settle = (
            await w.pool.query<{ text: string }>(
              "SELECT pg_get_functiondef('platform.open_item_settle(uuid,uuid)'::regprocedure) AS text",
            )
          ).rows[0]!.text;
          await w.pool.query(
            `CREATE OR REPLACE FUNCTION platform.open_item_settle(grant_key uuid, released uuid) RETURNS void
                 LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN END $$`,
          );
          try {
            await assert.rejects(
              use('custom_office_allocation', paid, 2, [cable, '100']),
              /settlementMissing/u,
              'a use stands that says nothing of what it let go of',
            );
          } finally {
            await w.pool.query(settle);
          }
          await use('custom_office_allocation', paid, 2, [cable, '100']);
          const { rows } = await w.pool.query<{ grant_id: string }>(
            'SELECT grant_id FROM platform.open_item_settlements WHERE target_id=$1',
            [cable],
          );
          // The same difference a second time, by somebody who names that use.
          await assert.rejects(
            w.asOwner(
              `SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'USD',$4,$5,NULL)`,
              [
                w.releaseId,
                COMPANY,
                JSON.stringify({ civil: paidOn }),
                JSON.stringify([
                  {
                    accountId: w.accounts.get(`${COMPANY} 2000`),
                    side: 'C',
                    amount: 0,
                  },
                  {
                    accountId: (
                      await w.pool.query<{ id: string }>(
                        "SELECT account_id AS id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code='7200'",
                        [COMPANY],
                      )
                    ).rows[0]!.id,
                    side: 'D',
                    amount: 0,
                  },
                ]),
                JSON.stringify({
                  operationReceiptId: randomUUID(),
                  entryOrdinal: 1,
                  reasonCode: 'settlement.exchange',
                  grantId: rows[0]!.grant_id,
                }),
              ],
            ),
            /settlementUnbound/u,
            'a difference was booked twice',
          );
          // The write-off took what its invoice carried because it was used on it
          // in the same press; asked again apart from that, it is refused.
          await assert.rejects(
            w.asOwner(
              `SELECT north_star_internal.currency_entry_checked(x.tenant_id,x.environment_id,x.entry_id)
                   FROM platform.ledger_entries x WHERE x.company_id=$1 AND x.rate_from='credited'`,
              [COMPANY],
            ),
            /homeAmountWrong/u,
            'a credit has a rate no use of it gave',
          );
          // Who may not use a payment is told nothing of it.
          await assert.rejects(
            w.asOwner(
              'SELECT platform.open_item_settle_preview($1,$2,$3,$4,$5)',
              [
                w.releaseId,
                `${NS}:operation.custom_office_allocation_create`,
                COMPANY,
                paid,
                JSON.stringify([]),
              ],
            ),
            /ledger\.unavailable/u,
            'somebody without the right reads a gain',
          );
          for (const list of [
            'currency_source_papers($1,$2,1,$3,false,NULL)',
            "currency_source_month_ends($1,$2,1,$3,'2026-12-31')",
          ])
            await assert.rejects(
              w.asOwner(`SELECT * FROM north_star_internal.${list}`, [
                COMPANY,
                w.releaseId,
                randomUUID(),
              ]),
              /ledger\.unavailable/u,
              `somebody without the right reads ${list}`,
            );
        },
      );

      await t.test(
        'taken off its bill and voided in one press, and the pair of its money goes back too',
        async () => {
          const pump = await bill('Pump', '100');
          const { recordId: paid } = await money(
            'custom_office_payment',
            '100',
            paidOn,
            '1010',
            '139',
          );
          const [used] = await use('custom_office_allocation', paid, 2, [
            pump,
            '100',
          ]);
          const before = await count();
          const gateways = w.app.runtime;
          const { pool } = gateways.recordTemplates as unknown as {
            readonly pool: Pool;
          };
          await gateways.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              commitConfirmedSteps(
                pool,
                trustedContextForRequestRuntimeView(view),
                randomUUID(),
                async () => {
                  for (const [operation, expectedRevision, args] of [
                    [
                      'custom_office_allocation_archive',
                      3,
                      { applicationIds: [used!] },
                    ],
                    ['custom_office_payment_action_void', 4, {}],
                  ] as const) {
                    const operationId = `${NS}:operation.${operation}`;
                    const input = {
                      recordId: paid,
                      expectedRevision,
                      arguments: args,
                    } as never;
                    const done = await gateways.operationGateway.invoke(
                      view,
                      {
                        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId,
                        input,
                        idempotencyKey: randomUUID(),
                        confirmationGrant:
                          gateways.operationMediation.issueConfirmationGrant(
                            view,
                            operationId,
                            input,
                          ),
                      },
                      gateways.operationMediation.issueInvocation(view, 'UI'),
                    );
                    assert.equal(done.outcome, 'succeeded');
                  }
                },
              ),
          );
          assert.deepEqual(await entries(before), [
            `USD ${today()} settlement.exchangeBack: 2000D0=400 7200C0=400`,
            `USD ${today()} openItem.void: 1950D10000=13900 2000C10000=13900`,
            `CAD ${today()} currency.exchangeVoid: 1950C13900=13900 1010D13900=13900`,
          ]);
          assert.equal(await owed('custom_office_bill', pump), '100 open');
        },
      );

      await t.test(
        'the assistant uses no payment that books a gain or a loss: it sends the person to the page that says it',
        async () => {
          const paid = await pay('100', paidOn);
          const ladder = await bill('Ladder', '100');
          const assistant = new OperationsAgentSession({
            immediateEdits: [],
            runtime: w.app.runtime,
            personHeaders: { cookie: 'northstar-demo-actor=manager' },
            companyId: COMPANY,
            approve: () => Promise.resolve(true),
          });
          for (const [type, recordId] of [
            ['custom_office_payment', paid],
            [BILL_TYPE.split('.').at(-1)!, ladder],
          ] as const)
            await assistant.call('erp_query', {
              queryId: `${NS}:query.${type}_get`,
              arguments: { recordId },
            });
          const before = await count();
          const answer = JSON.stringify(
            await assistant.call('erp_plan', {
              intents: [
                {
                  operationId: `${NS}:operation.custom_office_allocation_create`,
                  target: paid,
                  arguments: { lines: [{ target: ladder, amount: '100' }] },
                },
              ],
            }),
          );
          assert.match(
            answer,
            /also books a gain or a loss.*page of the payment/u,
            answer,
          );
          assert.equal(await count(), before);
        },
      );

      await t.test(
        'used after its month was closed, the difference is of the first open day',
        async () => {
          const last = later(firstOf(0), -1);
          const gear = await bill('Gear', '100');
          const paid = await pay('100', paidOn);
          const at = g.at(
            MOORING,
            (await w.documents(type(MOORING)))[0]!.id,
            done.actionId,
          );
          const worked = await at.yes(
            await at.review({ company: COMPANY, date: last }),
          );
          assert.match(worked.text, /Done/u, worked.text);
          const closing = g.at(
            MOORING,
            (await w.documents(type(MOORING)))[0]!.id,
            shut.actionId,
          );
          const closed = await closing.yes(
            await closing.review({ company: COMPANY, date: last }),
          );
          assert.match(closed.text, /Done/u, closed.text);
          const before = await count();
          const told = await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              w.app.runtime.operationGateway.reviewUse(
                view,
                `${NS}:operation.custom_office_allocation_create`,
                {
                  recordId: paid,
                  expectedRevision: 2,
                  arguments: {
                    lines: [
                      {
                        applicationId: randomUUID(),
                        target: gear,
                        amount: '100',
                      },
                    ],
                  },
                },
                COMPANY,
              ),
          );
          assert.match(
            told,
            /^Loss CAD 3\.00, on 7200 Account 7200\. The books are closed for the day of the payment, so it is booked on 1 [A-Z][a-z]+ \d{4}, the first open day\.$/u,
          );
          await use('custom_office_allocation', paid, 2, [gear, '100']);
          assert.deepEqual(await entries(before), [
            `USD ${firstOf(0)} settlement.exchange: 2000C0=300 7200D0=300`,
          ]);
        },
      );

      await t.test(
        'income when paid counts what was paid in dollars by itself, and nothing at home twice',
        async () => {
          const { rows } = await w.pool.query<{ id: string }>(
            `SELECT m.principal_id AS id FROM platform.current_policy_memberships m JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE g.permission_id='northstar.ledger:permission.journal_read' AND m.legal_entity_id IS NULL AND m.revoked_at IS NULL AND g.revoked_at IS NULL LIMIT 1`,
          );
          const paidRows = await whenPaid(
            {
              pool: w.pool,
              tenantId: w.tenantId,
              environmentId: w.environmentId,
              principalId: rows[0]!.id,
              releaseId: w.releaseId,
              company: COMPANY,
            } as never,
            'paid',
            first,
            today(),
          );
          const cost = (currency: string) =>
            paidRows
              .filter(
                (row) =>
                  row.currency === currency &&
                  row.account === '6000' &&
                  row.counts === 'yes',
              )
              .reduce((sum, { amount }) => sum + amount, 0);
          const { rows: settled } = await w.pool.query<{ n: string }>(
            'SELECT sum(amount)::text AS n FROM platform.open_item_settlements WHERE target_entity=$1 AND undone_on IS NULL',
            [BILL_TYPE],
          );
          assert.equal(cost('USD'), -Number(settled[0]!.n));
          assert.equal(cost('CAD'), -5_000);
        },
      );

      await t.test('a second company has none of it', async () => {
        const other = await f.company('SHED', 'Tool Shed');
        const { rows } = await w.pool.query<{ n: string }>(
          'SELECT count(*)::text AS n FROM platform.open_item_settlements WHERE company_id=$1',
          [other],
        );
        assert.equal(rows[0]!.n, '0');
      });
      // The card connection is gone (PAY-ONLINE-1); a payment online in another currency says its
      // worth and books it: `online-payment-abroad`.
    });
  },
);
