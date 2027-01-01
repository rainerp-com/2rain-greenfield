/** PAYMENT-TYPED-ID-1. All three documents are made with Customize. The
 * ordinary create operation chooses its ID. No row is changed for the test. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { BILL, HELD, JOB, PAYMENT } from '../helpers/money-asks-design.js';
import { withMoneyWorld } from '../helpers/money-asks-world.js';
import { field } from '../helpers/proof-names.js';

test(
  'a payment and a different kind of document may have the same ID',
  { timeout: 900_000 },
  (t) =>
    withMoneyWorld('payment-typed-id', async (w) => {
      const figures = async (type: string, id: string) => {
        const { values, revision } = await w.read(type, id);
        return {
          revision,
          applied: Number(values[field(`${type}_applied`)]),
          balance: Number(values[field(`${type}_balance`)]),
        };
      };
      const takeOff = async (
        payment: string,
        applications: string[],
        type = 'custom_payment_uses',
      ) =>
        w.press(
          `${type}_archive`,
          await w.onRecord(PAYMENT, payment, { applicationIds: applications }),
        );

      await t.test(
        'a payment on two bills and its removal use the right ends',
        async () => {
          const onTwo = async (same: boolean) => {
            const bill = async (amount: string) => {
              const job = await w.priced(JOB, 'Work', [['Labour', amount]]);
              return w.billAndIssue(JOB, job.id);
            };
            const first = await bill('8');
            const other = await bill('7');
            // The payment predates the work. Only the bill earns its revenue.
            const paid = '2024-02-01';
            const billed = async () =>
              (
                await w.pool.query<{ line: string }>(
                  `SELECT s.line_id AS line FROM platform.open_item_supplied_lines s
                   WHERE s.legal_entity_id=$1 AND s.item_id=$2
                     AND s.issued_at IS NOT NULL AND s.released_at IS NULL
                     AND s.earned_through > $3::date`,
                  [COMPANY, first, paid],
                )
              ).rows;
            const work = await billed();
            assert.equal(work.length, 1);
            const receiving = w.receive(
              '20',
              w.customer,
              same ? first : undefined,
              paid,
            );
            await assert.doesNotReject(
              receiving,
              'an invoice with supplied lines stopped a payment with the same ID',
            );
            const payment = await receiving;
            assert.equal(payment === first, same);
            const now = () =>
              Promise.all([
                figures(PAYMENT, payment),
                figures(BILL, first),
                figures(BILL, other),
              ]);
            const before = await now();
            const lines = [
              { applicationId: randomUUID(), target: first, amount: '3' },
              { applicationId: randomUUID(), target: other, amount: '2' },
            ];
            const apply = async () =>
              w.press(
                'custom_payment_uses_create',
                await w.onRecord(PAYMENT, payment, { lines }),
              );
            await assert.doesNotReject(
              apply,
              'the payment and its bill did not keep their own amounts',
            );
            const after = await now();
            await assert.doesNotReject(
              () =>
                takeOff(
                  payment,
                  lines.map((one) => one.applicationId),
                ),
              'the two applications did not come off their own bills',
            );
            const undone = await now();
            assert.deepEqual(
              undone,
              before.map((row) => ({ ...row, revision: row.revision + 2 })),
            );
            await assert.doesNotReject(
              async () =>
                w.press(
                  `${PAYMENT}_action_void`,
                  await w.onRecord(PAYMENT, payment, {
                    reason: 'Returned payment',
                  }),
                ),
              'a bill with the same ID stopped the void of the payment',
            );
            assert.deepEqual(
              await billed(),
              work,
              'voiding the payment released the billed work',
            );
            assert.deepEqual(await figures(BILL, first), undone[1]);
            return { before, after, undone };
          };
          const normal = await onTwo(false);
          assert.deepEqual(
            normal.after.map(({ applied, balance }) => [applied, balance]),
            [
              [5, 15],
              [3, 5],
              [2, 5],
            ],
          );
          assert.deepEqual(await onTwo(true), normal);
        },
      );

      await t.test(
        'a reviewed deposit uses a payment with its own type',
        async () => {
          const held = async (same: boolean) => {
            const job = await w.priced(JOB, 'Order', [['Work', '25']]);
            const deposit = await w.draftHold(HELD, job.id, '6');
            const payment = await w.receive(
              '13',
              w.customer,
              same ? deposit : undefined,
            );
            assert.equal(payment === deposit, same);
            const operation = `${HELD}_action_issue`;
            const applicationId = randomUUID();
            const before = await w.booked('other_current_liability');
            await assert.doesNotReject(async () => {
              const reviewed = await w.review(operation, deposit, {
                source: payment,
                applicationId,
              });
              await w.confirm(operation, reviewed);
            }, 'a confirmed deposit could not use its own payment');
            if (same) {
              // The two grants name the same UUID. Only the pinned binding
              // distinguishes the receipt from the deposit it funds.
              const { rows } = await w.pool.query<{
                actual: boolean;
                untyped: boolean;
                self: boolean;
                missing: boolean;
              }>(
                `WITH inputs AS (
                   SELECT i.input AS first, a.input AS second,
                     north_star_internal.open_item_target_operation(
                       i.tenant_id, i.environment_id, i.release_id, i.operation_id) AS op
                     FROM platform.open_item_approval_grants i
                     JOIN platform.open_item_approval_grants a
                       USING (tenant_id, environment_id, invocation_id, operation_id)
                    WHERE i.input#>>'{arguments,application,applicationId}'=$1
                      AND a.input#>>'{arguments,lines,0,applicationId}'=$1
                 )
                 SELECT north_star_internal.open_item_target_shape(first,second,op) AS actual,
                   north_star_internal.open_item_target_shape(first,second) AS untyped,
                   north_star_internal.open_item_target_shape(first,second,jsonb_set(
                     op,'{openItem,apply,source,entityId}',op#>'{openItem,apply,target,entityId}')) AS self,
                   north_star_internal.open_item_target_shape(first,second,
                     op #- '{openItem,apply,source,entityId}') AS missing
                   FROM inputs`,
                [applicationId],
              );
              assert.deepEqual(
                rows,
                [{ actual: true, untyped: false, self: false, missing: false }],
                'an untyped or same-type payment could pay itself',
              );
            }
            const after = await Promise.all([
              figures(PAYMENT, payment),
              figures(HELD, deposit),
            ]);
            const movement =
              (await w.booked('other_current_liability')) - before;
            await takeOff(payment, [applicationId], `${HELD}_uses`);
            const undone = await Promise.all([
              figures(PAYMENT, payment),
              figures(HELD, deposit),
            ]);
            return { after, movement, undone };
          };
          const normal = await held(false);
          assert.equal(normal.movement, -6);
          assert.deepEqual(
            normal.after.map(({ applied, balance }) => [applied, balance]),
            [
              [6, 7],
              [6, 0],
            ],
          );
          assert.deepEqual(
            normal.undone.map(({ applied, balance }) => [applied, balance]),
            [
              [0, 13],
              [0, 6],
            ],
          );
          assert.deepEqual(await held(true), normal);
        },
      );
    }),
);
