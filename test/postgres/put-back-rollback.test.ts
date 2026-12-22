// postgres-suite: postgres-227 (estimate 170 s)
/**
 * RETURN-PART-2, review round 1 (defect 2): "Roll back the latest change"
 * would give a design whose returns have no lines, so a confirmed return of a
 * part would read as the whole slip. It is refused once such a return is
 * there; before, it works and whole returns stay what they were. (A repair
 * order is a test case only.)
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import {
  lineStockPositionRead,
  slipStockPositionRead,
} from '../../packages/postgres-provider/src/line-stock-position-read.js';
import { PostgresReleaseActivationService } from '../../packages/postgres-provider/src/release-activation-service.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { ent, lineStockMember, op } from '../helpers/line-stock-fixture.js';
import {
  MANAGER,
  NS,
  SLIP,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const HOST = ent('repair_order');
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const RETURN = `${NS}operation.custom_repair_order_lines_stock_return_put_back`;

test('RETURN-PART-2: a change to part returns is rolled back only while no return used it', async (t) => {
  await withEphemeralPostgres(
    'put-back-rollback',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(
        connection,
        pool,
        'put-back-rollback',
        {
          hold: {
            on: [op('repair_order_action_parts_used')],
            releaseOn: [
              op('repair_order_action_cancel'),
              op('repair_order_action_invoice'),
              op('repair_order_action_reopen'),
            ],
          },
        },
      );
      try {
        const kit = await w.stockItem('KIT-1', '60');
        const gateway = () => w.app.runtime.queryGateway;
        const order = async (recordId: string, lineId: string) => {
          const [table] = await w.app.runtime.entry.run(MANAGER, (view) =>
            lineStockPositionRead(gateway())(view, COMPANY, {
              entityId: HOST,
              recordId,
            }),
          );
          assert.ok(table?.status === 'ready', JSON.stringify(table));
          const l = table.lines.find((line) => line.lineId === lineId)!;
          return [l.ordered, l.taken, l.putBack, l.notAgain ?? '0', l.owed];
        };
        const slipLines = async (slipId: string) => {
          const slip = await w.app.runtime.entry.run(MANAGER, (view) =>
            slipStockPositionRead(gateway())(view, COMPANY, {
              entityId: SLIP,
              recordId: slipId,
            }),
          );
          assert.ok(slip?.status === 'ready', JSON.stringify(slip));
          return slip.lines;
        };
        const takeAll = async (recordId: string) => {
          w.succeeded(await w.take(recordId));
          const slip = (await w.slips(recordId)).find((s) =>
            s.state.endsWith('_ready'),
          )!;
          w.succeeded(await w.post(await w.review(slip.id)));
          return slip.id;
        };
        const draftBack = async (
          slipId: string,
          input: Record<string, unknown> = {},
        ) =>
          w.succeeded(
            await w.world.invoke(PUT_BACK, {
              recordId: slipId,
              ...input,
            } as Record<string, ImmutableJsonValue>),
          ).recordId;
        const confirmBack = async (returnId: string) => {
          const reviewed = await w.review(returnId, RETURN);
          w.succeeded(await w.post(reviewed, RETURN));
          return reviewed.review.summary;
        };
        const part = async (
          slipId: string,
          quantity: string,
          sendAgain: boolean,
        ) =>
          draftBack(slipId, {
            quantities: [
              { lineId: (await slipLines(slipId))[0]!.lineId, quantity },
            ],
            sendAgain,
          });
        const rollback = async (service = w.opened.service) => {
          try {
            return (await service.rollback()).status;
          } catch (error) {
            const e = error as { code?: string; message?: string };
            return `${String(e.code)}: ${String(e.message)}`;
          }
        };
        const partReturns = () =>
          w.ship(lineStockMember({ noun: 'parts' }, { partReturns: true }));
        const remark = (label: string) =>
          w.ship({
            kind: 'addField',
            entity: HOST,
            field: { label, type: 'text' },
          });
        const newOrder = async (name: string, qty: string) => {
          const o = await w.order(name, [
            { description: 'Kits', qty, item: kit },
          ]);
          return { id: o.recordId, line: o.lineIds[0]! };
        };

        const whole = await newOrder('WHOLE', '4');
        await confirmBack(await draftBack(await takeAll(whole.id)));
        const seven = await newOrder('SEVEN', '7');
        const slip = await takeAll(seven.id);

        await t.test(
          'before any such return it works, and whole returns stay whole',
          async () => {
            assert.deepEqual(await order(whole.id, whole.line), [
              ...['4', '4', '4', '0', '4'],
            ]);
            await partReturns();
            assert.equal(await rollback(), 'rolledBack');
            await remark('Remark one');
            assert.equal(await rollback(), 'rolledBack');
            assert.deepEqual(await order(whole.id, whole.line), [
              ...['4', '4', '4', '0', '4'],
            ]);
            assert.deepEqual(await order(seven.id, seven.line), [
              ...['7', '7', '0', '0', '0'],
            ]);
          },
        );

        await partReturns();

        await t.test(
          'while a return of a part waits it is refused, and the way out it names works',
          async () => {
            const waiting = await part(slip, '2', false);
            const said = await rollback();
            if (said === 'rolledBack') {
              // What a person would have had: the draft of 2, confirmed.
              const summary = await confirmBack(waiting);
              assert.fail(
                `rolled back with a return of 2 waiting; it then reads: ${summary} ${JSON.stringify(await order(seven.id, seven.line))}`,
              );
            }
            assert.match(
              said,
              /1 return with its own quantities waits.*Discard it, then roll back/u,
            );
            w.succeeded(
              await w.world.invoke(
                'custom_repair_order_lines_stock_return_action_discard',
                {
                  recordId: waiting,
                  expectedRevision: (
                    await w.world.read(
                      'custom_repair_order_lines_stock_return',
                      waiting,
                    )
                  ).revision,
                },
              ),
            );
            assert.equal(await rollback(), 'rolledBack');
            await partReturns();
          },
        );

        await t.test(
          'a return of 2 of 7, confirmed after the check and before the switch: the switch itself refuses',
          async () => {
            let confirmed = 0;
            class ConfirmsFirst extends PostgresReleaseActivationService {
              override async activate(
                ...args: Parameters<
                  PostgresReleaseActivationService['activate']
                >
              ) {
                if (confirmed === 0) {
                  confirmed += 1;
                  await confirmBack(await part(slip, '2', false));
                }
                return super.activate(...args);
              }
            }
            const racing = await openCustomizeService({
              databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
              tenantSlug: 'put-back-rollback',
              activationKernel: (runtimePool) => new ConfirmsFirst(runtimePool),
            });
            try {
              assert.match(
                await rollback(racing.service),
                /1 return used it to put goods back line by line/u,
                'the switch went through although a return used the change',
              );
              assert.equal(confirmed, 1, 'the return was not in between');
            } finally {
              await racing.close();
            }
          },
        );

        await t.test(
          'after 2 of 7 came back it is refused, and nothing is read otherwise',
          async () => {
            const before = await order(seven.id, seven.line);
            assert.deepEqual(before, ['7', '7', '2', '2', '0']);
            const status = await w.opened.service.status();
            const said = await rollback();
            assert.deepEqual(
              await order(seven.id, seven.line),
              before,
              'after the rollback the whole slip reads as back',
            );
            assert.match(said, /1 return used it to put goods back/u);
            assert.match(said, /still put a slip back whole/u);
            // The page says so instead of offering the button.
            assert.equal(status.rollbackAvailable, false);
            assert.match(
              String(status.rollbackRefused),
              /1 return used it to put goods back/u,
            );
          },
        );

        await t.test(
          'a later change that has nothing to do with it is rolled back as before, and keeps the setting',
          async () => {
            await remark('Remark two');
            assert.equal(await rollback(), 'rolledBack');
            assert.deepEqual(await order(seven.id, seven.line), [
              ...['7', '7', '2', '2', '0'],
            ]);
            await confirmBack(await part(slip, '1', true));
            assert.deepEqual(await order(seven.id, seven.line), [
              ...['7', '7', '3', '2', '1'],
            ]);
          },
        );

        await t.test(
          'the hold follows: goods the order never owed are held when it is raised',
          async () => {
            const held = await newOrder('HELD', '7');
            const move = async (local: string) =>
              w.succeeded(
                await w.world.invoke(`custom_repair_order_action_${local}`, {
                  recordId: held.id,
                  expectedRevision: (
                    await w.world.read('custom_repair_order', held.id)
                  ).revision,
                }),
              );
            const quantity = async (qty: string) =>
              w.succeeded(
                await w.world.invoke('custom_repair_order_lines_update', {
                  recordId: held.line,
                  expectedRevision: (
                    await w.world.read('custom_repair_order_lines', held.line)
                  ).revision,
                  patch: { [`${NS}field.custom_repair_order_lines_qty`]: qty },
                }),
              );
            const heldSlip = await takeAll(held.id);
            await quantity('5');
            await confirmBack(await part(heldSlip, '2', false));
            await quantity('6');
            await move('parts_used');
            const RESERVATION = `${NS}entity.reservation`;
            const field = (name: string) =>
              w.column(RESERVATION, `${NS}field.reservation_${name}`);
            const { rows } = await pool.query<{ quantity: string }>(
              `SELECT trim_scale(${field('quantity')})::text AS quantity FROM ${w.table(RESERVATION)}
                WHERE ${field('held_for_record')} = $1 AND ${field('state')} = $2`,
              [held.id, `${NS}option.reservation_state_active`],
            );
            assert.deepEqual(rows, [{ quantity: '1' }]);
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
