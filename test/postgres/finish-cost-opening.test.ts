// postgres-suite: postgres-600 (estimate 80 s)
/**
 * FINISH-COST-1 on PostgreSQL: opening stock at a cost in a company where nothing
 * came in yet and no live record type brings goods in at a cost. Stock can be put
 * in the books only while such a type is live, so it was for a moment, and was
 * rolled back. The owner types and reads the amounts, and nobody else does. The moment such a type is live its readers are
 * told and being the owner opens nothing; after its rollback the owner goes on, if
 * they could see a cost the day before. By hand: 10 at 4.00 are 40.00, 10 more at
 * 8.00 make 120.00, and 2 of another item at 3.00 make 126.00.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { TaskStepPreview } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { enrolBuilderBooks } from '../helpers/builder-stock-books.js';
import {
  deliveriesChange,
  DELIVERY,
  withoutOrders,
  withPurchases,
} from '../helpers/cost-home-designs.js';
import {
  deliver,
  PEOPLE,
  type Person,
  roleOf,
  valueOf,
} from '../helpers/cost-home-world.js';
import {
  countBooks,
  openStockDifferences,
  type Step,
} from '../helpers/count-books-world.js';
import { transfers } from '../helpers/transfer-books.js';
import { ns } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const { BUYER, MANAGER } = PEOPLE;
const WITHHELD = /The amounts are not shown to you\.$/u;

test(
  'FINISH-COST-1: opening stock at a cost before the first arrival, with it and after its rollback',
  { timeout: 600_000 },
  async (t) => {
    const authored = withPurchases(withoutOrders());
    await withEphemeralPostgres(
      'finish-cost-opening',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          authored,
          undefined,
          'finish-cost-opening',
          connection,
          pool,
        );
        try {
          await w.publish(deliveriesChange(authored));
          const books = await enrolBuilderBooks(
            pool,
            [...w.scope],
            false,
            'receive',
          );
          await pool.query(
            `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
             VALUES ($1,$2,$3,gen_random_uuid(),'3900','northstar.ledger:role.opening_balance',true,'Opening')`,
            w.scope,
          );
          const c = await countBooks(
            {
              world: w.world,
              runtime: w.runtime,
              manager: w.manager,
              ns,
              location: w.main,
              pool,
            } as unknown as Parameters<typeof countBooks>[0],
            {} as Parameters<typeof countBooks>[1],
          );
          await openStockDifferences(pool, true, 'openingStock');
          const item = await w.item('PUMP');

          /** What a person who is not the manager is asked, or refused. */
          const previewAs = (
            who: Person,
            step: Step,
            answers?: Readonly<Record<string, string>>,
          ): Promise<TaskStepPreview | null> =>
            w.runtime.entry.run(who, (view) =>
              w.runtime.operationGateway.previewTaskStep(
                view,
                `${ns}operation.${step.operation}`,
                {
                  recordId: step.recordId,
                  expectedRevision: step.expectedRevision,
                  company: COMPANY,
                  ...(answers && { answers }),
                },
              ),
            );
          const readBy = async (who: Person, step: Step) =>
            (
              await w.runtime.entry.run(who, (view) =>
                w.runtime.stockDifferences(
                  view,
                  COMPANY,
                  `${ns}entity.stock_count`,
                  step.recordId,
                ),
              )
            ).join(' ');
          /** The database's own answer, also for who may read no item here. */
          const mayRead = async (who: Person) => {
            const view = await w.runtime.entry.run(who, (v) =>
              Promise.resolve(v),
            );
            const { rows } = await pool.query<{ told: boolean }>(
              `SELECT north_star_internal.stock_difference_costs_read($1,$2) AS told
                 FROM (SELECT set_config('north_star.tenant_id',$3,true),set_config('north_star.environment_id',$4,true),
                         set_config('north_star.principal_id',$5,true) OFFSET 0) scope`,
              [
                COMPANY,
                view.release.releaseId,
                view.tenantId,
                view.environmentId,
                view.principalId,
              ],
            );
            return rows[0]!.told;
          };
          const seat = (key: string) =>
            pool.query(
              `UPDATE platform.current_policy_roles r SET role_key=$1 FROM platform.current_policy_memberships m
                WHERE (m.tenant_id,m.environment_id,m.role_id)=(r.tenant_id,r.environment_id,r.role_id)
                  AND m.revoked_at IS NULL AND r.role_key LIKE $2`,
              [key, key === 'staff-owner' ? 'cost-home-%' : 'staff-owner'],
            );
          /** The books say this many cents, and the stock says the same. */
          const agree = async (cents: string) => {
            const { rows } = await pool.query<Record<string, string>>(
              `SELECT x.* FROM (SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)) s
                 CROSS JOIN LATERAL north_star_internal.stock_books_reconcile($3) x`,
              w.scope,
            );
            assert.deepEqual(
              rows.map((r) => [r.fact_minor, r.asset_minor, r.difference]),
              [[cents, cents, '0']],
            );
          };
          const opening = async (of: string, physical: string) => {
            const count = await c.counting([{ item: of, physical }]);
            return { step: await c.review(count), line: count.lines[0]! };
          };

          const give = await roleOf(w, pool);
          /** A role of their own again, whatever seat they had. */
          const role: typeof give = async (...of) => {
            await seat('cost-home-' + randomUUID());
            await give(...of);
          };
          const rolledBack = await w.service.rollback();
          assert.equal(rolledBack.status, 'rolledBack');
          const first = await opening(item, '10');
          await t.test(
            'nobody but the owner, by no role, and the refusal says why',
            async () => {
              await role([]);
              assert.equal(await mayRead(BUYER), false, 'told by a role');
              const shown = await previewAs(BUYER, first.step, {
                [first.line]: '4.00',
              });
              assert.ok(shown?.kind === 'refused', JSON.stringify(shown));
              assert.equal(shown.asks, undefined);
              assert.match(
                shown.message,
                /No record type brings goods in at a cost now, so only the owner can state one, and after such a type was taken out only an owner who could read it\./u,
              );
              assert.doesNotMatch(shown.message, /ask somebody|4\.00/iu);
              // The owner's seat of another company is no seat here.
              await role([], [], randomUUID());
              await seat('staff-owner');
              // And in this company the plain role they had before.
              const { rowCount } = await pool.query(
                `UPDATE platform.current_policy_memberships m SET revoked_at=NULL
                   FROM platform.current_policy_roles r WHERE (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id)
                    AND r.role_key LIKE 'cost-home-%' AND m.legal_entity_id IS NULL`,
              );
              assert.equal(rowCount, 1);
              assert.equal(
                await mayRead(BUYER),
                false,
                'told by the seat of another company',
              );
            },
          );
          await t.test('the owner: 10 at 4.00 are 40.00', async () => {
            const shown = await c.post(first.step, {
              [first.line]: 'CAD 4.00',
            });
            assert.match(shown.summary, /^CAD 40\.00 comes into Inventory/u);
            assert.deepEqual(await c.entry(first.step.recordId), [
              'stock.opening D inventory_asset 4000',
              'stock.opening C opening_balance 4000',
            ]);
            await agree('4000');
            assert.match(await readBy(MANAGER, first.step), /CAD 40\.00/u);
            await role([]);
            await seat('cost-home-' + randomUUID());
            assert.match(await readBy(BUYER, first.step), WITHHELD);
            await seat('staff-owner');
            assert.match(await readBy(BUYER, first.step), /CAD 40\.00/u);
          });

          await w.publish(deliveriesChange(authored));
          await books.enable(`${ns}operation.${DELIVERY}_action_receive_stock`);
          const TYPES = [DELIVERY, `${DELIVERY}_lines`];
          await t.test(
            'the type is live: its readers, and no owner without that read',
            async () => {
              await deliver(
                w,
                { item, quantity: '10', cost: '8' },
                w.now(120_000),
              );
              await agree('12000');
              await role([]);
              assert.match(await readBy(BUYER, first.step), /CAD 40\.00/u);
              for (const type of TYPES) {
                await role([`${type}_read`]);
                assert.match(await readBy(BUYER, first.step), WITHHELD);
                await seat('staff-owner');
                assert.equal(await mayRead(BUYER), false, 'the seat opens it');
                assert.match(await readBy(BUYER, first.step), WITHHELD);
              }
              const told = await valueOf(w.runtime, MANAGER, item);
              assert.ok(typeof told === 'object', String(told));
              assert.equal(told.inventory_value, 'CAD 120.00');
            },
          );

          await t.test(
            'rolled back: the owner who saw it goes on, nobody else',
            async () => {
              assert.match(
                String((await w.service.status()).rollbackHides),
                /No record type then brings goods in at a cost: average costs and stock values are shown to nobody until the change is activated again\. Only the owner can still type and read the amounts/u,
              );
              const rolled = await w.service.rollback();
              assert.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));
              await role([]);
              assert.equal(await mayRead(BUYER), false, 'told by a role');
              for (const type of TYPES) {
                await role([`${type}_read`]);
                await seat('staff-owner');
                assert.equal(
                  await mayRead(BUYER),
                  false,
                  'an owner reads what they could not the day before',
                );
              }
              const vice = await w.item('VICE');
              const next = await opening(vice, '2');
              const shown = await c.post(next.step, {
                [next.line]: 'CAD 3.00',
              });
              assert.match(shown.summary, /^CAD 6\.00 comes into Inventory/u);
              await agree('12600');
              assert.match(await readBy(MANAGER, next.step), /CAD 6\.00/u);
              assert.match(await readBy(BUYER, next.step), WITHHELD);
              // Goods still move, though no document of the design moves stock.
              await openStockDifferences(pool, true, 'stockTransfers');
              await c.post(
                await transfers({ world: w.world, ns } as never)([
                  { item: vice, from: w.main, to: await c.place('YARD') },
                ]),
              );
              await agree('12600');
            },
          );
          await t.test('activated again: 120.00 is told again', async () => {
            await w.publish(deliveriesChange(authored));
            const told = await valueOf(w.runtime, MANAGER, item);
            assert.ok(typeof told === 'object', String(told));
            assert.equal(told.inventory_value, 'CAD 120.00');
            await agree('12600');
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
