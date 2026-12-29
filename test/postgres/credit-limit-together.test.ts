// postgres-suite: postgres-355 (estimate 150 s)
/**
 * CREDIT-LIMIT-2 on PostgreSQL: two at once never use the same room, the
 * built-in order keeps to the same rule, and the figures are told only to who
 * may read them. Orders and kits are a test case only (rule 17).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { CompiledMoveCondition } from '../../packages/canonical-model/src/move-condition.js';
import { CREDIT_AMOUNTS } from '../../packages/canonical-model/src/credit-limit.js';
import { recordFactReads } from '../../packages/canonical-model/src/record-fact.js';
import { storageOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import { customerCreditKey } from '../../packages/postgres-provider/src/credit-exposure.js';
import { creditLimitFact } from '../../packages/postgres-provider/src/credit-limit-fact.js';
import { withModuleRuntimeRole } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { RECEIVABLES_CAPABILITY_ID } from '../../packages/postgres-provider/src/receivables-capability-executor.js';
import { factCatalogs } from '../../packages/postgres-provider/src/record-facts.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { creditRule, letThroughParts } from '../helpers/credit-limit-design.js';
import { MANAGER, withCreditLimit } from '../helpers/credit-limit-world.js';
import { NS, ORDER } from '../helpers/taken-billing-fixture.js';

test('one limit for everybody', { timeout: 900_000 }, (t) =>
  withCreditLimit(
    'credit-limit-together',
    async (company) => {
      const { buyer, draft, move, stop, stage, setLimit, world, revision } =
        company;
      /** A built-in order of one line, ready to be confirmed. */
      const sale = async (customer: string, amount: string) => {
        const { recordId } = await world.create('sales_order', {
          customer_party_id: customer,
          order_date: new Date().toISOString(),
          currency: 'CAD',
          ship_to_street: '1 Main Street',
          ship_to_city: 'Halifax',
          ship_to_postal_code: 'B3H 1A1',
          ship_to_country: 'Canada',
        });
        await world.create(
          'sales_order_line',
          {
            item_id: company.product,
            unit_id: 'EA',
            line_number: '1',
            ordered_quantity: '1',
            unit_price: amount,
            list_price: amount,
            tax_code_id: 'NONE',
            tax_rate_percent: '0',
          },
          { order: recordId },
        );
        return recordId;
      };
      const release = async (recordId: string) =>
        company.refusal(
          world.invoke('sales_order_release', {
            recordId,
            expectedRevision: await revision('sales_order', recordId),
          }),
        );

      /**
       * Two presses that overlap for certain. A press that passes its check
       * writes its change document after it, in the same transaction. A third
       * connection lets nobody write there until each press has its answer or
       * stands waiting: at that table past its own check, or for the customer's
       * lock. So without that lock both have decided before either is stored.
       */
      const DECIDED = 'platform.trust_business_change_documents';
      const overlapping = async (
        presses: readonly (() => Promise<string>)[],
      ): Promise<string[]> => {
        const gate = await company.pool.connect();
        const answers: string[] = [];
        try {
          await gate.query('BEGIN');
          await gate.query(`LOCK TABLE ${DECIDED} IN SHARE MODE`);
          const said = Promise.all(
            presses.map((press) =>
              press().then((answer) => {
                answers.push(answer);
                return answer;
              }),
            ),
          );
          // Its failure is read below, where it is awaited.
          said.catch(() => undefined);
          let past = 0;
          let queued = 0;
          for (let turn = 0; turn < 1500; turn += 1) {
            const { rows } = await gate.query<{ past: number; queued: number }>(
              `SELECT count(*) FILTER (WHERE relation = $1::regclass)::int AS past,
                      count(*) FILTER (WHERE locktype = 'advisory')::int AS queued
                 FROM pg_locks WHERE NOT granted`,
              [DECIDED],
            );
            ({ past, queued } = rows[0]!);
            if (answers.length + past + queued === presses.length) break;
            await delay(10);
          }
          assert.ok(past > 0, `nobody is let past: ${answers.join(' | ')}`);
          assert.equal(
            answers.length + past + queued,
            presses.length,
            'no overlap',
          );
          await gate.query('COMMIT');
          return await said;
        } finally {
          await gate.query('ROLLBACK');
          gate.release();
        }
      };

      await t.test('two at once never use the same room', async () => {
        for (let round = 0; round < 6; round += 1) {
          const customer = await buyer('1000');
          const pair = [
            await draft(`Pair ${String(round)} a`, customer, ['600']),
            await draft(`Pair ${String(round)} b`, customer, ['600']),
          ];
          const said = await overlapping(pair.map((one) => () => move(one.id)));
          const open = (
            await Promise.all(pair.map((one) => stage(one.id)))
          ).filter((one) => one === 'open');
          assert.equal(open.length, 1, said.join(' | '));
          assert.match(
            said.find((one) => one !== 'accepted')!,
            /is over\. Nothing was changed\.$|Somebody is working on the same customer/u,
          );
        }
      });

      await t.test('while somebody decides, nobody else does', async () => {
        const customer = await buyer('1000');
        const order = await draft('Held 1', customer, ['1']);
        const other = await company.pool.connect();
        try {
          await other.query('BEGIN');
          await other.query(
            'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
            [
              customerCreditKey(
                company.scope,
                RECEIVABLES_CAPABILITY_ID,
                customer,
              ),
            ],
          );
          assert.equal(
            await move(order.id),
            'Somebody is working on the same customer as Held 1 at this moment. Nothing was changed. Try again.',
          );
        } finally {
          await other.query('ROLLBACK');
          other.release();
        }
        assert.equal(await move(order.id), 'accepted');
      });

      await t.test(
        'the built-in order and the own one share one limit',
        async () => {
          const customer = await buyer('1000');
          const built = await sale(customer, '400');
          assert.equal(await release(built), 'accepted');
          const own = await draft('Shared 1', customer, ['600.01']);
          assert.match(
            await move(own.id),
            /agreed and not billed CAD 400\.00, Shared 1 CAD 600\.01.* CAD 0\.01 is over/u,
          );
          const fits = await draft('Shared 2', customer, ['500']);
          assert.equal(await move(fits.id), 'accepted');
          const second = await sale(customer, '100.01');
          assert.match(
            await release(second),
            /exceed the customer's credit limit by 0\.01 CAD/u,
          );
          const third = await sale(customer, '100');
          assert.equal(await release(third), 'accepted');
          // Zero is nothing on credit for the built-in order too.
          const nothing = await buyer('0');
          assert.match(
            await release(await sale(nothing, '1')),
            /credit limit by 1\.00 CAD/u,
          );
          await setLimit(nothing, null);
          assert.equal(await release(await sale(nothing, '1')), 'accepted');
        },
      );

      await t.test('built-in and own at once', async () => {
        for (let round = 0; round < 4; round += 1) {
          const customer = await buyer('1000');
          const own = await draft(`Mixed ${String(round)}`, customer, ['600']);
          const built = await sale(customer, '600');
          const said = await overlapping([
            () => move(own.id),
            () => release(built),
          ]);
          assert.equal(
            said.filter((one) => one === 'accepted').length,
            1,
            said.join(' | '),
          );
        }
      });

      await t.test(
        'another customer, another tenant and archived work do not count',
        async () => {
          const customer = await buyer('1000');
          const stranger = await buyer('1000');
          const theirs = await draft('Other 1', stranger, ['900']);
          assert.equal(await move(theirs.id), 'accepted');
          const mine = await draft('Mine 1', customer, ['900']);
          assert.equal(await stop(mine.id), null);
          assert.equal(await move(mine.id), 'accepted');
          const { table, scope, pool, link } = company;
          // The same agreed order in another tenant, under the same customer.
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role='replica'");
            const elsewhere = randomUUID();
            for (const name of [ORDER, `${ORDER}_lines`]) {
              const { rows } = await client.query<{ names: string }>(
                `SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) AS names
                   FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0
                    AND NOT attisdropped AND attgenerated='' AND attname<>'tenant_id'`,
                [table(name)],
              );
              const { names } = rows[0]!;
              const copied = await client.query(
                `INSERT INTO ${table(name)}(tenant_id, ${names})
                 SELECT $3::uuid, ${names} FROM ${table(name)}
                  WHERE tenant_id=$1 AND ${name === ORDER ? 'record_id' : link(`${ORDER}_lines_parent`)}=$2`,
                [scope[0], mine.id, elsewhere],
              );
              assert.equal(copied.rowCount, 1);
            }
            await client.query('COMMIT');
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
          const rest = await draft('Mine 2', customer, ['100']);
          assert.equal(await move(rest.id), 'accepted');
        },
      );

      await t.test(
        'who may not read one of them, or another company counts, reads no figure',
        async () => {
          const customer = await buyer('100');
          const agreed = await draft('Hidden 1', customer, ['90']);
          assert.equal(await move(agreed.id), 'accepted');
          const over = await draft('Hidden 2', customer, ['20']);
          await company.runtime.entry.run(MANAGER, async (view) => {
            const storage = await storageOf(company.reader, view);
            const catalogs = factCatalogs(view);
            const condition = (
              catalogs.operations as {
                operationId: string;
                effect: { conditions: CompiledMoveCondition[] };
              }[]
            )
              .find(
                (o) => o.operationId === `${NS}operation.${ORDER}_action_open`,
              )!
              .effect.conditions.find((one) => one.kind === 'creditLimit')!;
            const entityId = `${NS}entity.${ORDER}`;
            const said = (denied: string | null) =>
              withTrustedRequestTransaction(
                company.reader,
                trustedContextForRequestRuntimeView(view),
                (client) =>
                  withModuleRuntimeRole(client, () =>
                    creditLimitFact({
                      client,
                      storage: storage as never,
                      given: {
                        view,
                        releaseId: view.release.releaseId,
                        principalId: view.principalId,
                        entityId,
                        recordId: over.id,
                        company: COMPANY,
                        subject: 'Hidden 2',
                      },
                      condition: condition as never,
                      names: {
                        mayRead: (queryId: string) => queryId !== denied,
                        onlyTheirs: () => false,
                        title: () => Promise.resolve('Account A'),
                        type: () => 'Party',
                      } as never,
                    }),
                  ),
              );
            assert.match((await said(null))!.sentence, /CAD 90\.00/u);
            const reads = recordFactReads(condition, entityId, catalogs);
            assert.ok(reads.length >= 6, JSON.stringify(reads));
            // EXT-FIELDS-1: nor who may not read an agreed rate that counts.
            const asked = [...reads, { queryId: CREDIT_AMOUNTS }];
            const hidden =
              'Hidden 2 goes over the credit limit of its customer. You cannot see the figures. Ask somebody who may.';
            for (const { queryId } of asked) {
              const answer = (await said(queryId))!;
              assert.equal(answer.sentence, hidden, queryId);
              assert.equal(answer.value, null);
            }
            // Nor whose figures would count another company's work.
            const writer = await company.pool.connect();
            try {
              await writer.query('BEGIN');
              await writer.query(
                "SET LOCAL session_replication_role='replica'",
              );
              for (const [name, key] of [
                [ORDER, 'record_id'],
                [`${ORDER}_lines`, company.link(`${ORDER}_lines_parent`)],
              ] as const)
                await writer.query(
                  `UPDATE ${company.table(name)} SET legal_entity_id=$2 WHERE ${key}=$1`,
                  [agreed.id, '00000000-0000-4000-8000-00000000abcd'],
                );
              await writer.query('COMMIT');
            } finally {
              await writer.query('ROLLBACK');
              writer.release();
            }
            assert.equal((await said(null))!.sentence, hidden);
          });
        },
      );

      await t.test(
        'an invoice in another currency is named, and only to who may read its company',
        async () => {
          const customer = await buyer('100');
          const billed = await sale(customer, '1');
          assert.equal(await release(billed), 'accepted');
          const { recordId: invoice } = await world.create(
            'customer_invoice',
            {
              state: `${NS}option.customer_invoice_state_draft`,
              invoice_date: new Date().toISOString(),
            },
            { order: billed },
          );
          const { table, col, pool } = company;
          /** Issued in dollars, 77.00 still open, by `legal`. */
          const standsIn = async (legal: string) => {
            const writer = await pool.connect();
            try {
              await writer.query('BEGIN');
              await writer.query(
                "SET LOCAL session_replication_role='replica'",
              );
              const { rowCount } = await writer.query(
                `UPDATE ${table('customer_invoice')}
                    SET ${col('customer_invoice_state')}=$2, ${col('customer_invoice_currency')}='USD',
                        ${col('customer_invoice_balance')}=77, ${col('customer_invoice_number')}='INV-USD-1',
                        ${col('customer_invoice_customer_party_id')}=$4,
                        legal_entity_id=$3
                  WHERE record_id=$1`,
                [
                  invoice,
                  `${NS}option.customer_invoice_state_open`,
                  legal,
                  customer,
                ],
              );
              assert.equal(rowCount, 1);
              await writer.query('COMMIT');
            } finally {
              await writer.query('ROLLBACK');
              writer.release();
            }
          };
          await standsIn(COMPANY);
          const over = await draft('Abroad 1', customer, ['500']);
          const within = await draft('Abroad 2', customer, ['1']);
          const named = /Invoice INV-USD-1, USD 77\.00\./u;
          assert.match(await move(over.id), named);
          assert.match((await company.shown(within.id)).join(' '), named);
          await standsIn(randomUUID());
          const said = await move(over.id);
          assert.match(
            said,
            /Abroad 1 goes over the credit limit of its customer\. You cannot see the figures\. Ask somebody who may\./u,
          );
          assert.doesNotMatch(said, /INV|USD|77|CAD/u);
          assert.deepEqual(await company.shown(within.id), []);
          assert.equal(await move(within.id), 'accepted');
        },
      );

      /** The other company; it sorts before this one: found first, it is wrong. */
      const legal = '00000000-0000-4000-8000-00000000abce';
      const stateOf = (machine: string) =>
        physicalNameFor(
          'column',
          `${NS}derived_state_field.machine.${machine}`,
        );
      /** Copies rows of this company to the other one, each `set` differently. */
      const twinned = async (
        copies: readonly {
          readonly name: string;
          readonly key: string;
          readonly id: string;
          readonly set?: Readonly<Record<string, string>>;
        }[],
      ) => {
        const { table, pool } = company;
        const writer = await pool.connect();
        try {
          await writer.query('BEGIN');
          await writer.query("SET LOCAL session_replication_role='replica'");
          for (const { name, key, id, set = {} } of copies) {
            const { rows } = await writer.query<{ name: string }>(
              `SELECT attname AS name FROM pg_attribute
                WHERE attrelid=$1::regclass AND attnum>0
                  AND NOT attisdropped AND attgenerated=''`,
              [table(name)],
            );
            const names = rows.map((one) => one.name);
            const as: Record<string, string> = {
              legal_entity_id: `'${legal}'::uuid`,
              ...set,
            };
            for (const one of Object.keys(as)) assert.ok(names.includes(one));
            const { rowCount } = await writer.query(
              `INSERT INTO ${table(name)}(${names.map((one) => `"${one}"`).join(', ')})
               SELECT ${names.map((one) => as[one] ?? `"${one}"`).join(', ')}
                 FROM ${table(name)} WHERE ${key}=$1 AND legal_entity_id<>$2`,
              [id, legal],
            );
            assert.equal(rowCount, 1);
          }
          await writer.query('COMMIT');
        } finally {
          await writer.query('ROLLBACK');
          writer.release();
        }
      };

      await t.test(
        'a record of another company with the same id is another record',
        async () => {
          const { col, link } = company;
          const customer = await buyer('100000');
          const figures = async (id: string) =>
            /agreed and not billed (CAD [\d,.]+), (\w+ CAD [\d,.]+):/u
              .exec((await company.shown(id)).join(' '))
              ?.slice(1);
          // One is a draft and asks, the other is agreed work beside the next.
          const twin = await draft('Twin', customer, ['50']);
          const agreed = await draft('Agreed', customer, ['60']);
          const next = await draft('Next', customer, ['1']);
          assert.equal(await move(agreed.id), 'accepted');
          for (const { id } of [twin, agreed]) {
            const lines = {
              name: `${ORDER}_lines`,
              key: link(`${ORDER}_lines_parent`),
              id,
            };
            const charge = col(`${ORDER}_lines_charge`);
            // Two lines there: one under the id of the line here, which could
            // take that line's place, and one of its own, which is added.
            await twinned([
              {
                name: ORDER,
                key: 'record_id',
                id,
                set: { [stateOf(ORDER)]: `'${NS}state.${ORDER}_draft'` },
              },
              { ...lines, set: { [charge]: '9000' } },
              {
                ...lines,
                set: { record_id: 'gen_random_uuid()', [charge]: '7000' },
              },
            ]);
          }
          assert.deepEqual(
            [await figures(twin.id), await figures(next.id)],
            [
              ['CAD 60.00', 'Twin CAD 50.00'],
              ['CAD 60.00', 'Next CAD 1.00'],
            ],
          );
          await setLimit(customer, '61');
          assert.equal(await move(next.id), 'accepted');
        },
      );

      await t.test(
        'a built-in order of another company with the same id is another order',
        async () => {
          const { col, link } = company;
          const figure = async (customer: string) => {
            const asks = await draft('Asks', customer, ['1']);
            return /agreed and not billed (CAD [\d,.]+),/u.exec(
              (await company.shown(asks.id)).join(' '),
            )?.[1];
          };
          // A draft there: its line is not added to the confirmed order here.
          const drafted = await buyer('100000');
          const here = await sale(drafted, '400');
          assert.equal(await release(here), 'accepted');
          await twinned([
            {
              name: 'sales_order',
              key: 'record_id',
              id: here,
              set: {
                [stateOf('sales_order_lifecycle')]:
                  `'${NS}state.sales_order_draft'`,
              },
            },
            {
              name: 'sales_order_line',
              key: link('sales_order_line_order'),
              id: here,
              set: {
                record_id: 'gen_random_uuid()',
                [col('sales_order_line_unit_price')]: '9000',
              },
            },
          ]);
          const lines = await figure(drafted);

          // An invoice there takes nothing off the order here.
          const billed = await buyer('100000');
          const open = await sale(billed, '300');
          assert.equal(await release(open), 'accepted');
          const { recordId: invoice } = await world.create(
            'customer_invoice',
            {
              state: `${NS}option.customer_invoice_state_draft`,
              invoice_date: new Date().toISOString(),
            },
            { order: open },
          );
          await twinned([
            {
              name: 'customer_invoice',
              key: 'record_id',
              id: invoice,
              set: {
                [col('customer_invoice_state')]:
                  `'${NS}option.customer_invoice_state_paid'`,
                [col('customer_invoice_total')]: '300',
              },
            },
          ]);
          assert.deepEqual(
            { lines, invoice: await figure(billed) },
            { lines: 'CAD 400.00', invoice: 'CAD 300.00' },
          );
        },
      );

      await t.test(
        'the page of a customer states what the rule adds up, own and built-in',
        async () => {
          const customer = await buyer('100');
          const agreed = await draft('Page 1', customer, ['90']);
          assert.equal(await move(agreed.id), 'accepted');
          assert.equal(await release(await sale(customer, '5')), 'accepted');
          assert.deepEqual(await company.customerPage(customer), {
            limit: '100.00',
            open: '0.00',
            agreed: '95.00',
            available: '5.00',
            status: 'Within limit',
          });
          // What a built-in order is worth is worked out from its lines: who
          // may not read those is not told it in a sum.
          const lines = async (revoked: string) => {
            const { rowCount } = await company.pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${revoked}
                WHERE permission_id=$1`,
              [`${NS}permission.sales_order_line_read`],
            );
            assert.ok(rowCount);
          };
          await lines('transaction_timestamp()');
          const unseen = await company.customerPage(customer);
          // Nor in the sentence that stops an action.
          const over = await draft('Page 2', customer, ['6']);
          const stopped = await move(over.id);
          await lines('NULL');
          assert.match(
            stopped,
            /goes over the credit limit of its customer\. You cannot see the figures\./u,
          );
          assert.doesNotMatch(stopped, /CAD/u);
          assert.match(
            await move(over.id),
            /agreed and not billed CAD 95\.00/u,
          );
          assert.deepEqual(unseen, {
            limit: '100.00',
            open: null,
            agreed: null,
            available: null,
            status: null,
          });
        },
      );

      await t.test(
        'who may open an order may not let one through without that right',
        async () => {
          const customer = await buyer('100');
          const fits = await draft('Right 1', customer, ['100']);
          assert.equal(await move(fits.id), 'accepted');
          const large = await draft('Right 2', customer, ['1']);
          await company.giveReason(large.id);
          const refused = await company.through(large.id, 'whatever');
          assert.match(refused, /denied|permission|not authorized|policy/iu);
          assert.equal(await stage(large.id), 'draft');
        },
      );
    },
    [
      ...letThroughParts,
      creditRule(),
      {
        kind: 'narrowPermission',
        target: {
          kind: 'operation',
          id: `${NS}operation.${ORDER}_action_open_over_the_limit`,
        },
        roleKey: 'local-demo-manager',
      },
    ],
  ),
);
