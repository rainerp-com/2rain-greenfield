// postgres-suite: postgres-356 (estimate 150 s)
/**
 * CREDIT-LIMIT-2 on PostgreSQL: two at once never use the same room, the
 * built-in order keeps to the same rule, and the figures are told only to who
 * may read them. Orders and kits are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { CompiledMoveCondition } from '../../packages/canonical-model/src/move-condition.js';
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
import {
  creditRule,
  letThroughParts,
  MANAGER,
  withCreditLimit,
} from '../helpers/credit-limit-world.js';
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

      await t.test('two at once never use the same room', async () => {
        for (let round = 0; round < 6; round += 1) {
          const customer = await buyer('1000');
          const pair = [
            await draft(`Pair ${String(round)} a`, customer, ['600']),
            await draft(`Pair ${String(round)} b`, customer, ['600']),
          ];
          const said = await Promise.all(pair.map((one) => move(one.id)));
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
          const said = await Promise.all([move(own.id), release(built)]);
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
            const said = (denied: string | null, legal: string = COMPANY) =>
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
                        company: legal,
                        subject: 'Hidden 2',
                      },
                      condition: condition as never,
                      names: {
                        mayRead: (queryId: string) => queryId !== denied,
                        title: () => Promise.resolve('Account A'),
                        type: () => 'Party',
                      } as never,
                    }),
                  ),
              );
            assert.match((await said(null))!.sentence, /CAD 90\.00/u);
            const reads = recordFactReads(condition, entityId, catalogs);
            assert.ok(reads.length >= 6, JSON.stringify(reads));
            const hidden =
              'Hidden 2 goes over the credit limit of its customer. You cannot see the figures. Ask somebody who may.';
            for (const { queryId } of reads) {
              const answer = (await said(queryId))!;
              assert.equal(answer.sentence, hidden, queryId);
              assert.equal(answer.value, null);
            }
            assert.equal(
              (await said(null, '00000000-0000-4000-8000-00000000abcd'))!
                .sentence,
              hidden,
            );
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
