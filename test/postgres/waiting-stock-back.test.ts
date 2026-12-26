// postgres-suite: postgres-417 (estimate 170 s)
/**
 * WAITING-STOCK-1 on PostgreSQL, in a business whose records hold stock when
 * they are opened: a put-back serves its own record first; another company's
 * record gets nothing of the same item at the same place; an item followed by
 * number is given to nobody by itself; and the arrival's page says for whom
 * what it brought is held, to a person who may read it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Pool } from 'pg';
import { supplyWords } from '../../apps/web/src/ordered-for.js';
import { orderedForRead } from '../../packages/postgres-provider/src/ordered-for-read.js';
import { withReadSnapshot } from '../../packages/postgres-provider/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  ARRIVAL,
  entity,
  field,
  JOB,
  ns,
  withOrderingFor,
  withWaits,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

test(
  'WAITING-STOCK-1: put back, two companies, numbers and the pages',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'waiting-stock-back',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          withWaits(withOrderingFor(true)),
          'waiting-stock-back',
          connection,
          pool,
        );
        const reader = new Pool({
          ...connection,
          user: 'north_star_runtime',
          max: 4,
        });
        const { bring, held, take, putBack } = waitingSteps(w);
        const reads = (hidden?: string) =>
          orderedForRead(
            {
              previewEligibility: (view, queryId, company) =>
                queryId === hidden
                  ? Promise.resolve('denied' as never)
                  : w.runtime.queryGateway.previewEligibility(
                      view,
                      queryId,
                      company,
                    ),
              invoke: (...asked) => w.runtime.queryGateway.invoke(...asked),
            },
            reader,
          );
        const as = <T>(read: (view: RequestRuntimeView) => Promise<T>) =>
          w.runtime.entry.run(w.manager, (view) =>
            withReadSnapshot(reader, () => read(view)),
          );
        const from = (recordId: string, hidden?: string) =>
          as((view) =>
            reads(hidden).forArrival(view, COMPANY, {
              entityId: entity(ARRIVAL),
              recordId,
            }),
          );
        try {
          await t.test('the pages name record, line and quantity', async () => {
            const seal = await w.item('SEAL');
            const k = await w.job('K', [[seal, '4']], true);
            const l = await w.job('L', [[seal, '4']], true);
            const arrived = await bring(seal, '6');
            assert.deepEqual(await held(k, l), [4, 2]);
            const hold = (
              job: { readonly recordId: string },
              name: string,
              quantity: string,
              ended: string | null = null,
            ) => ({
              quantity,
              unit: 'EA',
              item: 'Sample SEAL',
              record: {
                entityId: entity(JOB),
                recordId: job.recordId,
                name,
                lineNumber: 1,
              },
              ended,
            });
            assert.deepEqual(await from(arrived), {
              status: 'ready',
              letGo: false,
              holds: [hold(k, 'K', '4'), hold(l, 'L', '2')],
            });
            assert.deepEqual(
              await from(arrived, `${ns}query.reservation_list`),
              { status: 'withheld' },
              'a person who may not read reservations is told what is held',
            );
            const supply = await as((view) =>
              reads().forRecord(view, COMPANY, {
                entityId: entity(JOB),
                recordId: l.recordId,
              }),
            );
            assert.deepEqual(supplyWords(supply!)!.notes, [
              'Line 1 · Sample SEAL: 2 EA here and held for this record. Nobody else can take it.',
              'Line 1 · Sample SEAL: 2 EA still to order.',
            ]);
            // Opening K holds nothing more: it has its 4. Taken, the page of
            // the arrival still says for whom they were.
            await w.move(JOB, k.recordId, 'open');
            assert.deepEqual(await held(k, l), [4, 2]);
            await take(k.recordId);
            const after = await from(arrived);
            assert.ok(after?.status === 'ready');
            assert.match(String(after.holds[0]?.ended), /^Taken on /u);
            assert.equal(after.holds[0]?.quantity, '4');
            const blind = await from(
              arrived,
              `${ns}query.${JOB}_lines_stock_slip_list`,
            );
            assert.ok(blind?.status === 'ready');
            assert.equal(
              blind.holds[0]?.ended,
              'Taken from stock',
              'the name of a slip is told to a person who may not read slips',
            );
          });

          await t.test('put back: its own record holds it again', async () => {
            const belt = await w.item('BELT');
            const old = await w.job('Older draft', [[belt, '1']], true);
            await bring(belt, '4');
            const opened = await w.job('Opened', [[belt, '3']]);
            assert.deepEqual(await held(old, opened), [1, 3]);
            const slip = await take(opened.recordId);
            const more = await w.job('Waits', [[belt, '2']], true);
            await putBack(slip);
            assert.deepEqual(
              await held(old, opened, more),
              [1, 3, 0],
              'a record that holds lost what it put back to another',
            );
          });

          await t.test('another company waits for the same item', async () => {
            const cap = await w.item('CAP');
            const theirs = await w.job('Company B', [[cap, '5']], true);
            const ours = await w.job('Company A', [[cap, '5']], true);
            const other = randomUUID();
            w.succeeded(
              await w.world.invoke('legal_entity_create', {
                recordId: other,
                relations: {},
                values: {
                  [field('legal_entity_name')]: 'Second company',
                  [field('legal_entity_code')]: 'SECOND',
                  [field('legal_entity_is_default')]: false,
                  [field('legal_entity_status')]:
                    `${ns}option.legal_entity_status_active`,
                },
              }),
            );
            // Items and places are shared; the job is company B's from now on.
            const session = await pool.connect();
            try {
              await session.query('SET session_replication_role = replica');
              for (const [type, id] of [
                [JOB, theirs.recordId],
                [`${JOB}_lines`, theirs.lines[0]!],
              ] as const)
                assert.equal(
                  (
                    await session.query(
                      `UPDATE ${w.table(entity(type)).name} SET legal_entity_id=$2 WHERE record_id=$1`,
                      [id, other],
                    )
                  ).rowCount,
                  1,
                );
            } finally {
              await session.query('RESET session_replication_role');
              session.release();
            }
            await bring(cap, '3');
            assert.deepEqual(
              await held(theirs, ours),
              [0, 3],
              'stock of one company was held for a record of another',
            );
          });

          await t.test('an item followed by number', async () => {
            const [tenantId, environmentId] = w.scope as [string, string];
            const scope = { tenantId, environmentId };
            await switchStockTracking(
              pool,
              scope,
              await seatStaffAccount(pool, scope, 'staff-owner'),
              COMPANY,
            );
            const lot = await w.item('LOT', {
              tracking: `${ns}option.item_tracking_batch`,
            });
            const j = await w.job('Waits for a lot', [[lot, '4']], true);
            const o = await w.order('Lots', [{ item: lot, quantity: '4' }]);
            const { recordId } = await w.world.create(
              ARRIVAL,
              { name: 'Lot truck', currency: 'CAD', received_at: w.now() },
              { source: o.recordId, location: w.main },
            );
            await w.world.create(
              `${ARRIVAL}_lines`,
              {
                line_number: '1',
                description: 'Entry',
                arrived: '4',
                unit: 'EA',
                unit_cost: '3',
                lot_or_serial: 'LOT-7',
              },
              {
                parent: recordId,
                product: lot,
                origin: o.lines[0]!,
                stock_location: w.main,
              },
            );
            await w.move(ARRIVAL, recordId, 'mark_ready');
            await w.receive(recordId);
            assert.deepEqual(
              await held(j),
              [0],
              'a numbered item was held though nobody chose its number',
            );
            assert.equal(await from(recordId), null);
          });
        } finally {
          await reader.end();
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
