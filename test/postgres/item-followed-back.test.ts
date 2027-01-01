// postgres-suite: postgres-869 (estimate 150 s)
/**
 * PARTS-2-FOLLOWED: goods left while their item was only counted, and come back
 * after the company began to follow it by batch; and the other way round. The
 * record type is one that an owner built; the parts are made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { escapeIdentifier, type Pool } from 'pg';

import {
  offerTakeQuantities,
  takeQuantities,
  takeQuantityProblems,
} from '../../apps/web/src/take-quantities.js';
import type { SurfaceComposition } from '../../packages/canonical-model/src/index.js';
import { slipStockPositionRead } from '../../packages/postgres-provider/src/line-stock-position-read.js';
import {
  documentStockBinding,
  readDocumentStock,
} from '../../packages/postgres-provider/src/document-stock.js';
import { linesMoved } from '../../packages/postgres-provider/src/item-followed.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  adjusted,
  BATCHES,
  followedStorage,
  followedWorld,
  PIECES,
  said,
} from '../helpers/followed-world.js';
import {
  MANAGER,
  NS,
  prepareLineStockWorld,
  SLIP,
  SLIP_LINES,
  TAKE,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { putBackSteps } from '../helpers/put-back-steps.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';
import { itemsOf, ledger } from '../helpers/tracked-documents.js';

const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';

test(
  'PARTS-2-FOLLOWED: a return across a start names a number, across an end it has none',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'item-followed-back',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'item-followed-back',
          { member: { partReturns: true } },
        );
        try {
          const scope = {
            tenantId: w.app.runtime.identity.tenantId,
            environmentId: w.app.runtime.identity.environmentId,
          };
          const seat = await seatStaffAccount(pool, scope, 'staff-owner');
          await switchStockTracking(pool, scope, seat, COMPANY);
          const follow = followedWorld(pool, scope, seat);
          const wax = await itemsOf(w)('none', 'WAX');
          await adjusted(w.world, COMPANY, wax, w.van, [[null, '11']]);
          const { confirmBack } = await putBackSteps(w);
          const taken = async (name: string, qty: string, number?: string) => {
            const order = await w.order(name, [
              { description: 'Wax', qty, item: wax },
            ]);
            const lineId = order.lineIds[0]!;
            w.succeeded(
              await w.world.invoke(TAKE, {
                recordId: order.recordId,
                quantities: [
                  {
                    lineId,
                    quantity: qty,
                    ...(number && { trackingNumber: number }),
                  },
                ],
              }),
            );
            const slip = (await w.slips(order.recordId))[0]!;
            w.succeeded(await w.post(await w.review(slip.id)));
            const { rows } = await pool.query<{ line: string }>(
              'SELECT source_line_id::text AS line FROM platform.inventory_movement_facts WHERE source_record_id=$1',
              [slip.id],
            );
            return { slip: slip.id, line: rows[0]!.line };
          };
          const putBack = (
            of: { slip: string; line: string },
            quantity: string,
            trackingNumber?: string,
          ) =>
            w.world.invoke(PUT_BACK, {
              recordId: of.slip,
              quantities: [
                {
                  lineId: of.line,
                  quantity,
                  ...(trackingNumber && { trackingNumber }),
                },
              ],
              sendAgain: false,
            } as Record<string, ImmutableJsonValue>);

          // Friday: only counted. Four come back in parts, one waits.
          const before = await taken('BEFORE', '4');
          const waits = await taken('WAITS', '1');
          assert.deepEqual(await ledger(pool, wax, w.van), { '-': '6' });

          // Monday: what lies there is written over to a batch, and it begins.
          await follow.declare();
          await follow.carry();
          await adjusted(w.world, COMPANY, wax, w.van, [[null, '-6']]);
          await follow.begin(COMPANY, BATCHES, wax);
          assert.equal((await follow.of(COMPANY, wax)).mode, 'batch');
          await adjusted(w.world, COMPANY, wax, w.van, [['L-1', '6']]);
          assert.match(
            await said(adjusted(w.world, COMPANY, wax, w.van, [[null, '1']])),
            /INVENTORY_TRACKING_NUMBER_REQUIRED/u,
          );

          // The form of the button asks for it, and says so when it is left out.
          const { queryGateway, stockNumbers } = w.app.runtime;
          const read = {
            slipStockPosition: slipStockPositionRead(queryGateway),
          };
          const formOf = (of: { slip: string }) =>
            w.app.runtime.entry.run(MANAGER, async (view) => {
              const record = { entityId: SLIP, recordId: of.slip };
              const offered = await offerTakeQuantities(
                view,
                read,
                {
                  description: 'Put back',
                  inputs: [],
                  steps: [
                    { operation: { targetId: `${NS}operation.${PUT_BACK}` } },
                  ],
                } as unknown as SurfaceComposition['actions'][number],
                COMPANY,
                record,
                () => Promise.resolve([]),
                stockNumbers as never,
              );
              assert.ok(offered);
              return {
                ...offered,
                problems: (typed: Record<string, string>) =>
                  takeQuantityProblems(
                    view,
                    read,
                    offered.action,
                    COMPANY,
                    record,
                    typed,
                  ),
              };
            });
          const form = await formOf(before);
          const asked = form.action.inputs.find(({ label }) =>
            label.includes('the batch it comes in as'),
          );
          assert.ok(asked, form.action.inputs.map((i) => i.label).join(' | '));
          assert.deepEqual(
            takeQuantities(form.action, {
              ...form.inputs,
              [asked.inputId]: ' L-1 ',
            }),
            [{ lineId: before.line, quantity: '4', trackingNumber: 'L-1' }],
          );
          assert.match(
            (
              await w.app.runtime.entry.run(MANAGER, () =>
                form.problems(form.inputs),
              )
            ).get(asked.inputId) ?? '',
            /Say under which number/u,
          );

          // Back across the start: a number has to be said, and is kept.
          assert.match(
            await said(putBack(before, '1')),
            /went out before its item was followed by batch.*Batch not known/u,
          );
          const firstBack = w.succeeded(
            await putBack(before, '1', 'L-1'),
          ).recordId;
          await confirmBack(firstBack);
          await w.app.runtime.entry.run(MANAGER, (view) =>
            sameIds(pool, view, before, firstBack, wax),
          );
          await confirmBack(
            w.succeeded(await putBack(before, '2', 'Batch not known')).recordId,
          );
          assert.deepEqual(await ledger(pool, wax, w.van), {
            'BATCH NOT KNOWN': '2',
            'L-1': '7',
          });

          // Taken after the start it comes back as it went, and as nothing else.
          const after = await taken('AFTER', '3', 'L-1');
          assert.ok(
            (await formOf(after)).action.inputs.every(
              ({ label }) => !label.includes('it comes in as'),
            ),
            'nothing more is asked of what left after the start',
          );
          assert.match(
            await said(putBack(after, '1', 'L-2')),
            /took L-1, not L-2/u,
          );
          await confirmBack(w.succeeded(await putBack(after, '1')).recordId);
          assert.deepEqual(await ledger(pool, wax, w.van), {
            'BATCH NOT KNOWN': '2',
            'L-1': '5',
          });

          // A separate draft names one batch. Its review is still correct today.
          const late = w.succeeded(
            await putBack(waits, '1', 'Batch not known'),
          ).recordId;
          const operation = `${NS}operation.custom_repair_order_lines_stock_return_put_back`;
          const approved = await w.review(late, operation);

          // The end: what lies there loses its number, and so does what comes back.
          await adjusted(w.world, COMPANY, wax, w.van, [
            ['L-1', '-5'],
            ['Batch not known', '-2'],
          ]);
          await follow.end(COMPANY, BATCHES, wax);
          await adjusted(w.world, COMPANY, wax, w.van, [[null, '7']]);
          assert.match(
            await said(putBack(after, '1', 'L-1')),
            /not followed by number any more/u,
          );
          await confirmBack(w.succeeded(await putBack(after, '1')).recordId);
          // And what left before both, too.
          await confirmBack(w.succeeded(await putBack(before, '1')).recordId);
          assert.deepEqual(await ledger(pool, wax, w.van), { '-': '9' });

          // Each piece by its own number: one at a time, and nobody may not know it.
          const last = await taken('PIECES', '2');
          await adjusted(w.world, COMPANY, wax, w.van, [[null, '-7']]);
          await follow.begin(COMPANY, PIECES, wax);
          assert.match(
            await said(w.review(late, operation)),
            /INVENTORY_TRACKING_NUMBER_REQUIRED|Tracking changed/u,
            'a stale draft kept the old batch as a serial',
          );
          assert.notEqual(
            await said(w.post(approved, operation).then(w.succeeded)),
            'posted',
            'a review from before the change posted a stale batch',
          );
          assert.deepEqual(await ledger(pool, wax, w.van), {});
          assert.match(
            await said(putBack(last, '1')),
            /Give the number of the piece/u,
          );
          for (const answer of ['Batch not known', ' batch   NOT known '])
            assert.match(
              await said(putBack(last, '1', answer)),
              /is for batches. Give the number of the piece/u,
              'the batch placeholder became a serial',
            );
          assert.match(
            await said(putBack(last, '2', 'P-1')),
            /P-1 is one piece/u,
          );
          await confirmBack(
            w.succeeded(await putBack(last, '1', 'P-1')).recordId,
          );
          assert.match(
            await said(
              putBack(last, '1', 'P-1').then((drafted) =>
                confirmBack(w.succeeded(drafted).recordId),
              ),
            ),
            /INVENTORY_TRACKING_UNIT_DUPLICATE|more than once/u,
          );
          assert.deepEqual(await ledger(pool, wax, w.van), { 'P-1': '1' });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);

/** In a rolled-back fixture two document types use the same IDs, and a second
 * company has the same movement IDs with a different time and number. */
async function sameIds(
  pool: Pool,
  view: RequestRuntimeView,
  before: { slip: string; line: string },
  firstBack: string,
  wax: string,
) {
  const ctx = trustedContextForRequestRuntimeView(view);
  const storage = await followedStorage(pool, view);
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(
    (op) =>
      op.operationId ===
      `${NS}operation.custom_repair_order_lines_stock_return_put_back`,
  )!;
  assert.ok('documentPosting' in operation);
  const binding = documentStockBinding(storage, operation);
  const { movement, number } = binding.movementNumber!;
  const other = randomUUID();
  const later = '2099-12-31T10:00:00Z';
  const answer = binding.header.entityId;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
      [ctx.tenantId, ctx.environmentId, ctx.principalId],
    );
    const moved = (entityId: string, recordId = before.slip) =>
      linesMoved(client, COMPANY, { entityId, recordId }, [before.line]);
    assert.equal((await moved(SLIP)).get(before.line)?.item, wax);
    assert.equal(
      (await moved('other:entity.slip')).size,
      0,
      'a line from another slip type was returned',
    );
    assert.equal(
      (await moved(SLIP, randomUUID())).size,
      0,
      'a line from another slip was returned',
    );

    // As in the stock history tests, copy just the stored rows that the
    // reader asks about. Restore the triggers before exercising the reader.
    const copy = async (table: string, match: string, changes: object) => {
      const { rows } = await client.query<{ names: string }>(
        "SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) AS names FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' AND attidentity=''",
        [table],
      );
      const { names } = rows[0]!;
      return (
        await client.query(
          `INSERT INTO ${table}(${names}) SELECT ${names} FROM (
          SELECT (jsonb_populate_record(o,$1::jsonb)).* FROM ${table} o WHERE ${match}) copies`,
          [JSON.stringify(changes), COMPANY, before.slip, firstBack],
        )
      ).rowCount;
    };
    await client.query("SET LOCAL session_replication_role='replica'");
    assert.equal(
      await copy(
        `north_star_module.${escapeIdentifier(movement.physicalTableName)}`,
        'o.legal_entity_id=$2 AND o.record_id IN (SELECT movement_id FROM platform.inventory_movement_facts WHERE company_id=$2 AND source_record_id IN ($3,$4))',
        {
          legal_entity_id: randomUUID(),
          [number]: 'ANOTHER',
          [movement.factStorage!.fieldColumns.recordedAt]: later,
        },
      ),
      2,
    );
    assert.equal(
      await copy(
        'platform.inventory_movement_facts',
        'o.company_id=$2 AND o.source_record_id=$3 AND o.source_record_id<>$4',
        {
          movement_id: randomUUID(),
          transaction_id: randomUUID(),
          source_entity_id: 'other:entity.slip',
          source_line_entity_id: 'other:entity.line',
          item_id: other,
          recorded_at: later,
        },
      ),
      1,
    );
    await client.query("SET LOCAL session_replication_role='origin'");
    await client.query('SET LOCAL ROLE north_star_module_runtime');
    assert.equal(
      (await moved('other:entity.slip')).get(before.line)?.item,
      other,
    );
    assert.equal((await moved(SLIP)).get(before.line)?.item, wax);
    const given = async (header: string, line: string) =>
      (
        await client.query<{ number: string; movement: string | null }>(
          'SELECT number,movement FROM north_star_internal.stock_back_numbers($1,$2,$3,$4)',
          [COMPANY, header, firstBack, line],
        )
      ).rows;
    for (const [header, line] of [
      ['other:entity.return', SLIP_LINES],
      [answer, 'other:entity.line'],
    ] as const) {
      await client.query(
        'SELECT north_star_internal.stock_back_number_set($1,$2,$3,$4,$5,$6,clock_timestamp())',
        [COMPANY, header, firstBack, line, before.line, 'ANOTHER'],
      );
      assert.deepEqual(await given(header, line), [
        { number: 'ANOTHER', movement: null },
      ]);
    }
    const own = await given(answer, SLIP_LINES);
    assert.equal(own.length, 1);
    assert.ok(own[0]!.movement);
    assert.equal(own[0]!.number, 'L-1');
    const image = await readDocumentStock(
      client,
      ctx,
      binding,
      COMPANY,
      firstBack,
      false,
    );
    assert.deepEqual(
      image.lines.map((l) => [l.id, l.trackingNumber]),
      [[before.line, 'L-1']],
    );
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}
