// postgres-suite: postgres-64 (estimate 200 s)
/**
 * PARTS-FROM-STOCK-S2 on PostgreSQL (`docs/design-notes/PARTS-FROM-STOCK.md`
 * §4.4): a repair order whose "Parts used" move takes the parts from stock,
 * built through the Customize service a person uses (quantity only, a
 * company not enrolled in stock accounting, 10 of an item at the van).
 *
 * - The move commits only after its stock did (MFG read amendment 9): with a
 *   stocked line not taken, or a slip waiting, it refuses by name, moves
 *   nothing and leaves the record where it was.
 * - Once a person confirms the slip, the van moves by the lines' quantity
 *   exactly once and the move commits; a second confirmation refuses.
 * - A raised quantity after the take is not settled until the difference is
 *   taken; the total moved equals the line exactly.
 * - The stock lock refuses the confirmation by name; the move stays refused
 *   until the slip posts.
 * Each step makes its own repair order, so a control kills only its steps.
 * - Lines with no item or a non-stocked item never hold the move.
 * - Fix round: more taken than a line now needs (a cut, a removed line)
 *   never holds the move, and Take lists it as to put back; another
 *   company's lines and slips under the same record ID never hold or free it.
 *
 * A repair order is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';

import { ent, fld, rel } from '../helpers/line-stock-fixture.js';
import {
  SLIP,
  SLIP_LINES,
  SLIP_STATE,
  STATE,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { requireNothingWaiting } from '../../packages/postgres-provider/src/line-stock-guard.js';
import { lineStockTaskHooks } from '../../packages/postgres-provider/src/line-stock-draft.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const RO_STATE = `${NS}:derived_state_field.machine.custom_repair_order`;
const state = (local: string) => `${NS}:state.custom_repair_order_${local}`;

const rejected = async (promise: Promise<unknown>) => {
  try {
    const r = (await promise) as {
      outcome?: string;
      error?: { code?: string; message?: string };
    };
    return `${r.error?.code ?? r.outcome}: ${r.error?.message ?? ''}`;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    return `${String(e.code)}: ${String(e.message)}`;
  }
};

test(
  'PARTS-FROM-STOCK-S2: "Parts used" takes the parts from stock and commits only after them',
  { timeout: 1_200_000 },
  async (t) => {
    // ATOMIC-TASK S1: on a take-on-move record, Take and confirm are done
    // only by the move's Task (test/postgres/atomic-task.test.ts). This
    // suite proves the line guard (the backstop) with them done on their own,
    // as a record from before that change has them.
    lineStockTaskHooks.standaloneOnMove = true;
    t.after(() => {
      lineStockTaskHooks.standaloneOnMove = false;
    });
    await withEphemeralPostgres(
      'line-stock-move',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'line-stock-move',
          {
            member: {
              take: {
                when: 'move',
                moves: [
                  `${NS}:operation.custom_repair_order_action_parts_used`,
                ],
              },
            },
          },
        );
        const where = async (recordId: string) =>
          (await w.world.read('custom_repair_order', recordId)).values[
            RO_STATE
          ];
        const revision = async (recordId: string) =>
          (await w.world.read('custom_repair_order', recordId)).revision;
        const partsUsed = async (recordId: string) =>
          w.world.invoke('custom_repair_order_action_parts_used', {
            recordId,
            expectedRevision: await revision(recordId),
          });
        const confirm = async (recordId: string) => {
          const slips = await w.slips(recordId);
          const slip = slips.find((s) => s.state === STATE.ready)!;
          return w.post(await w.review(slip.id));
        };
        try {
          // Each step has its own repair order, so each stands alone.
          const hose = (name: string, qty = '2') =>
            w.order(name, [
              { description: 'Hydraulic hose', qty, item: w.item, price: '85' },
              {
                description: 'Labour',
                qty: '1.5',
                item: w.labour,
                price: '135',
              },
              { description: 'Shop supplies', qty: '1' },
            ]);

          await t.test(
            'with a stocked line not taken, the move refuses by name and nothing moves',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-M1');
              assert.match(
                await rejected(partsUsed(rp.recordId)),
                /LINE_STOCK_NOT_SETTLED: Take the parts from stock first: line 1 needs 2 more\./u,
              );
              assert.equal(await where(rp.recordId), state('open'));
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            'while the slip waits, the move refuses by name and nothing moves',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-M2');
              w.succeeded(await w.take(rp.recordId));
              assert.match(
                await rejected(partsUsed(rp.recordId)),
                /LINE_STOCK_NOT_SETTLED: Parts slip RP-M2\/1 is waiting\. Take it from stock first\./u,
              );
              assert.equal(await where(rp.recordId), state('open'));
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            'a person confirms the slip: the van moves by 2 exactly once, then the move commits',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-M3');
              w.succeeded(await w.take(rp.recordId));
              const [slip] = await w.slips(rp.recordId);
              const reviewed = await w.review(slip!.id);
              w.succeeded(await w.post(reviewed));
              assert.equal(await w.onHand(), before - 2);
              // The same confirmation again moves nothing more.
              await rejected(w.post(reviewed));
              assert.equal(await w.onHand(), before - 2);
              w.succeeded(await partsUsed(rp.recordId));
              assert.equal(await where(rp.recordId), state('parts_used'));
              assert.equal(await w.onHand(), before - 2);
            },
          );

          await t.test(
            'the stock lock refuses the confirmation by name; the move stays refused and nothing moves',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-M4');
              w.succeeded(await w.take(rp.recordId));
              const [lock] = await w.world.list(
                `${NS}:query.inventory_period_lock_list`,
              );
              assert.ok(lock, 'the company has its stock lock');
              const closedThrough = `${NS}:field.inventory_period_lock_closed_through`;
              w.succeeded(
                await w.world.invoke('advance_period_lock', {
                  recordId: lock.recordId,
                  expectedRevision: lock.revision,
                  patch: {
                    [closedThrough]: new Date(
                      Date.now() + 3_600_000,
                    ).toISOString(),
                  },
                }),
              );
              try {
                assert.match(
                  await rejected(confirm(rp.recordId)),
                  /INVENTORY_PERIOD_CLOSED/u,
                );
                assert.match(
                  await rejected(partsUsed(rp.recordId)),
                  /LINE_STOCK_NOT_SETTLED: Parts slip RP-M4\/1 is waiting/u,
                );
                assert.equal(await w.onHand(), before);
                assert.equal(await where(rp.recordId), state('open'));
              } finally {
                const current = await w.world.read(
                  'inventory_period_lock',
                  lock.recordId,
                );
                w.succeeded(
                  await w.world.invoke('reopen_period', {
                    recordId: lock.recordId,
                    expectedRevision: current.revision,
                    patch: { [closedThrough]: null },
                  }),
                );
              }
            },
          );

          await t.test(
            'a quantity raised after the take holds the move until the difference is taken; the total is exact',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-M5', '1.25');
              w.succeeded(await w.take(rp.recordId));
              w.succeeded(await confirm(rp.recordId));
              w.succeeded(
                await w.world.invoke('custom_repair_order_lines_update', {
                  recordId: rp.lineIds[0]!,
                  expectedRevision: 1,
                  patch: { [fld('repair_order_lines_qty')]: '3' },
                }),
              );
              assert.match(
                await rejected(partsUsed(rp.recordId)),
                /LINE_STOCK_NOT_SETTLED: Take the parts from stock first: line 1 needs 1\.75 more\./u,
              );
              assert.equal(await where(rp.recordId), state('open'));
              w.succeeded(await w.take(rp.recordId));
              const second = (await w.slips(rp.recordId)).find(
                (x) => x.state === STATE.ready,
              )!;
              assert.deepEqual(
                (await w.slipLines(second.id)).map((l) => l.quantity),
                ['1.75'],
              );
              w.succeeded(await confirm(rp.recordId));
              w.succeeded(await partsUsed(rp.recordId));
              assert.equal(await w.onHand(), before - 3);
            },
          );

          await t.test(
            'lines with no item or a non-stocked item never hold the move',
            async () => {
              const before = await w.onHand();
              const rp = await w.order('RP-M6', [
                { description: 'Labour', qty: '2', item: w.labour },
                { description: 'Rags', qty: '1' },
              ]);
              w.succeeded(await partsUsed(rp.recordId));
              assert.equal(await where(rp.recordId), state('parts_used'));
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            'a quantity cut after the take never holds the move; the Take button lists the rest as to put back',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-M7', '2');
              w.succeeded(await w.take(rp.recordId));
              w.succeeded(await confirm(rp.recordId));
              assert.equal(await w.onHand(), before - 2);
              w.succeeded(
                await w.world.invoke('custom_repair_order_lines_update', {
                  recordId: rp.lineIds[0]!,
                  expectedRevision: 1,
                  patch: { [fld('repair_order_lines_qty')]: '1' },
                }),
              );
              assert.match(
                await rejected(w.take(rp.recordId)),
                /LINE_STOCK_DRAFT_REFUSED: Nothing on this record is left to take from stock\. To put back \(coming soon\): line 1, 1\./u,
              );
              w.succeeded(await partsUsed(rp.recordId));
              assert.equal(await where(rp.recordId), state('parts_used'));
              assert.equal(await w.onHand(), before - 2);
            },
          );

          await t.test(
            'a line removed after the take never holds the move; the Take button lists it as to put back',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-M8', '1');
              w.succeeded(await w.take(rp.recordId));
              w.succeeded(await confirm(rp.recordId));
              w.succeeded(
                await w.world.invoke('custom_repair_order_lines_archive', {
                  recordId: rp.lineIds[0]!,
                  expectedRevision: 1,
                }),
              );
              assert.match(
                await rejected(w.take(rp.recordId)),
                /LINE_STOCK_DRAFT_REFUSED: Nothing on this record is left to take from stock\. To put back \(coming soon\): 1 from a removed or changed line\./u,
              );
              w.succeeded(await partsUsed(rp.recordId));
              assert.equal(await where(rp.recordId), state('parts_used'));
              assert.equal(await w.onHand(), before - 1);
            },
          );

          await t.test(
            "two companies, one record ID: another company's lines and slips never hold or free the move",
            async () => {
              // A move on a record ID that exists in two companies is refused
              // before the guard (the writer needs exactly one stored row), so
              // the guard's own company filter is proved by calling it, in a
              // read committed transaction, as the move's write would.
              const { tenantId, environmentId } = w.app.runtime.identity;
              const catalog = await w.app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                async (view) => view.projections.operation.payload,
              );
              const guard = async (recordId: string) => {
                const client = await w.pool.connect();
                try {
                  await client.query('BEGIN');
                  await requireNothingWaiting(
                    client,
                    w.plan as unknown as StorageTargetPayloadV1,
                    catalog,
                    {
                      operationId: `${NS}:operation.custom_repair_order_action_parts_used`,
                      effectKind: 'transitionStateEffect',
                      entityId: ent('repair_order'),
                      recordId,
                      relations: {},
                      company: () => Promise.resolve(COMPANY),
                    },
                    (code, message) =>
                      Object.assign(new Error(message), { code }),
                  );
                  return 'moves';
                } catch (error) {
                  const e = error as { code?: string; message?: string };
                  return `${String(e.code)}: ${String(e.message)}`;
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              };
              const other = crypto.randomUUID();
              w.succeeded(
                await w.world.invoke('legal_entity_create', {
                  recordId: other,
                  values: {
                    'northstar.app:field.legal_entity_code': 'LSM-B',
                    'northstar.app:field.legal_entity_name': 'Second company',
                    'northstar.app:field.legal_entity_is_default': false,
                    'northstar.app:field.legal_entity_status':
                      'northstar.app:option.legal_entity_status_active',
                  },
                }),
              );
              const inB = async (
                local: string,
                recordId: string,
                values: Record<string, string>,
                relations: Record<string, string> = {},
              ) =>
                w.succeeded(
                  await w.world.invoke(`custom_repair_order${local}_create`, {
                    recordId,
                    legalEntityId: other,
                    values,
                    relations,
                  }),
                );

              // (a) Hold: A's line is taken; B reuses A's record ID with a
              // stocked line never taken. A's move is not held.
              const rpA = await hose('RP-M9A', '1');
              w.succeeded(await w.take(rpA.recordId));
              w.succeeded(await confirm(rpA.recordId));
              assert.equal(await guard(rpA.recordId), 'moves');
              await inB('', rpA.recordId, {
                [fld('repair_order_name')]: 'B-1',
              });
              await inB(
                '_lines',
                crypto.randomUUID(),
                {
                  [fld('repair_order_lines_line_number')]: '1',
                  [fld('repair_order_lines_qty')]: '5',
                },
                {
                  [rel('repair_order_lines_parent')]: rpA.recordId,
                  [rel('repair_order_lines_item')]: w.item,
                },
              );
              assert.equal(
                await guard(rpA.recordId),
                'moves',
                "company B's untaken line never holds A's move",
              );

              // (b) Free: A's line is not taken; B reuses A's record and line
              // IDs and holds a Taken slip naming that line for its full
              // quantity. A's move is still held.
              const rpC = await hose('RP-M9C', '1');
              await inB('', rpC.recordId, {
                [fld('repair_order_name')]: 'B-2',
              });
              await inB(
                '_lines',
                rpC.lineIds[0]!,
                {
                  [fld('repair_order_lines_line_number')]: '1',
                  [fld('repair_order_lines_qty')]: '1',
                },
                {
                  [rel('repair_order_lines_parent')]: rpC.recordId,
                  [rel('repair_order_lines_item')]: w.item,
                },
              );
              const bSlip = crypto.randomUUID();
              await w.pool.query(
                `INSERT INTO ${w.table(SLIP)}
                   (tenant_id, environment_id, legal_entity_id, record_id, revision, archived_at,
                    ${w.column(SLIP, fld('repair_order_lines_stock_slip_name'))},
                    ${w.column(SLIP, fld('repair_order_lines_stock_slip_taken_at'))},
                    ${w.relation(rel('repair_order_lines_stock_slip_repair_order'))},
                    ${w.column(SLIP, SLIP_STATE)})
                 VALUES ($1, $2, $3, $4, 1, NULL, 'B-SLIP/1', now(), $5, $6)`,
                [
                  tenantId,
                  environmentId,
                  other,
                  bSlip,
                  rpC.recordId,
                  STATE.taken,
                ],
              );
              await w.pool.query(
                `INSERT INTO ${w.table(SLIP_LINES)}
                   (tenant_id, environment_id, legal_entity_id, record_id, revision, archived_at,
                    ${w.relation(rel('repair_order_lines_stock_slip_lines_parent'))},
                    ${w.column(SLIP_LINES, fld('repair_order_lines_stock_slip_lines_line_number'))},
                    ${w.column(SLIP_LINES, fld('repair_order_lines_stock_slip_lines_quantity'))},
                    ${w.column(SLIP_LINES, fld('repair_order_lines_stock_slip_lines_unit'))},
                    ${w.relation(rel('repair_order_lines_stock_slip_lines_item'))},
                    ${w.relation(rel('repair_order_lines_stock_slip_lines_location'))},
                    ${w.relation(rel('repair_order_lines_stock_slip_lines_repair_order_line'))})
                 VALUES ($1, $2, $3, $4, 1, NULL, $5, '1', 1, $6, $7, $8, $9)`,
                [
                  tenantId,
                  environmentId,
                  other,
                  crypto.randomUUID(),
                  bSlip,
                  w.baseUnit,
                  w.item,
                  w.van,
                  rpC.lineIds[0],
                ],
              );
              assert.equal(
                await guard(rpC.recordId),
                'LINE_STOCK_NOT_SETTLED: Take the parts from stock first: line 1 needs 1 more.',
                "company B's Taken slip never frees A's move",
              );
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
