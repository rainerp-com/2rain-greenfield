// postgres-suite: postgres-932 (estimate 150 s)
/**
 * ASKED-SHORT-1, an amount: a job needs five of an item and three are at its
 * place. Kept where a move holds the stock and refuses, and where goods are taken
 * and the stock engine refuses; a job that gets what it needs asks for nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ASKED_SHORT as A,
  ASKED_SHORT_SOURCE,
} from '../../packages/canonical-model/src/asked-short-source.js';
import { COMPANY } from '../agent/agent-world.js';
import { ASKED_LIST } from '../helpers/asked-short-world.js';
import { ent, fld } from '../helpers/line-stock-fixture.js';
import { MANAGER, prepareLineStockWorld } from '../helpers/line-stock-world.js';
import { readSourceView } from '../helpers/source-lists.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const op = (local: string) => `northstar.app:operation.custom_${local}`;

const cad = (entity: string, label: string) => ({
  kind: 'addField',
  entity,
  field: { label, type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
});

test('an amount, and not enough of it', { timeout: 900_000 }, (t) =>
  withEphemeralPostgres(
    'asked-short-stock',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(
        connection,
        pool,
        'asked-short-stock',
        {
          before: [
            cad(ent('repair_order'), 'Total'),
            cad(ent('repair_order_lines'), 'Amount'),
          ],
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
        await w.ship({
          kind: 'declareChangeHistory',
          entity: ent('repair_order'),
          show: true,
          of: 'askedShort',
          worth: fld('repair_order_lines_amount'),
        });
        const [ready] =
          (await w.opened.service.targets()).lists.find(
            ({ surfaceId }) => surfaceId === ASKED_SHORT_SOURCE,
          )?.ofSource?.ready ?? [];
        assert.ok(ready, 'Customize offers no ready list');
        await w.ship(
          ready.patches.length === 1
            ? ready.patches[0]
            : { kind: 'changeSet', patches: ready.patches },
        );
        const kept = async () => {
          await w.app.runtime.askedShort.settled();
          const { rows } = await pool.query<Record<string, string>>(
            `SELECT asking_type AS type, asking_id::text AS record, thing_id::text AS item, place_id::text AS place,
                    trim_scale(asked)::text AS asked, trim_scale(short)::text AS short, unit, worth::text
               FROM platform.asked_short ORDER BY asked_at`,
          );
          return rows;
        };
        const write = async (
          type: string,
          recordId: string,
          values: Record<string, string>,
          revision = 1,
        ) =>
          w.succeeded(
            await w.world.invoke(`custom_${type}_update`, {
              recordId,
              expectedRevision: revision,
              patch: Object.fromEntries(
                Object.entries(values).map(([k, v]) => [
                  fld(`${type}_${k}`),
                  v,
                ]),
              ),
            }),
          );
        const job = (name: string, qty: string) =>
          w.order(name, [{ description: 'Hose', qty, item: w.item }]);
        const use = (recordId: string, revision = 1) =>
          w.world
            .invoke('custom_repair_order_action_parts_used', {
              recordId,
              expectedRevision: revision,
            })
            .then(
              (done) => JSON.stringify(done),
              (error: unknown) => String(error),
            );

        await t.test('a move that holds: 12 asked for, 10 there', async () => {
          assert.equal(await w.onHand(), 10);
          const big = await job('JOB-BIG', '12');
          assert.match(await use(big.recordId), /Only 10 of/u);
          assert.deepEqual(await kept(), [
            {
              type: ent('repair_order'),
              record: big.recordId,
              item: w.item,
              place: w.van,
              asked: '12',
              short: '2',
              unit: w.baseUnit,
              // Its line says no amount: none is known, and it is not 0.00.
              worth: null,
            },
          ]);
        });
        await t.test('a job that gets it asks for nothing', async () => {
          assert.match(
            await use((await job('JOB-FITS', '8')).recordId),
            /succeeded/u,
          );
          assert.equal((await kept()).length, 1, 'what was to be had was kept');
        });
        await t.test(
          'two short lines of a job of 1,000.00: each its own amount',
          async () => {
            const cable = await w.stockItem('CABLE', '1');
            const { recordId, lineIds } = await w.order('JOB-TWO', [
              { description: 'Hose', qty: '12', item: w.item },
              { description: 'Cable', qty: '5', item: cable },
            ]);
            await write('repair_order', recordId, { total: '1000' });
            await write('repair_order_lines', lineIds[0]!, { amount: '120' });
            await write('repair_order_lines', lineIds[1]!, { amount: '50' });
            const before = (await kept()).length;
            // Eight are held by the job before: ten short of the twelve.
            assert.match(await use(recordId, 2), /Only 2 of/u);
            await write('repair_order_lines', lineIds[0]!, { qty: '1' }, 2);
            assert.match(await use(recordId, 2), /Only 1 of/u);
            assert.deepEqual(
              (await kept())
                .slice(before)
                .map(({ asked, short, worth }) => [asked, short, worth]),
              [
                ['12', '10', '100.00'],
                ['5', '4', '40.00'],
              ],
              'a line that was short was worth more than its own amount',
            );
          },
        );
        await t.test(
          'metres that a slip cannot take are told in metres',
          async () => {
            const pipe = await w.stockItem('PIPE', '6', 'm');
            // Another job is promised four of them.
            const other = await w.order('JOB-PROMISED', [
              { description: 'Pipe', qty: '4', item: pipe },
            ]);
            assert.match(await use(other.recordId), /succeeded/u);
            const { recordId, lineIds } = await w.order('JOB-PIPE', [
              { description: 'Pipe', qty: '5', item: pipe },
            ]);
            await write('repair_order_lines', lineIds[0]!, { amount: '50' });
            w.succeeded(await w.take(recordId));
            const [slip] = await w.slips(recordId);
            await assert.rejects(
              w
                .review(slip!.id)
                .then((reviewed) => w.post(reviewed))
                .then((done) => {
                  if ((done as { outcome?: string }).outcome !== 'succeeded')
                    throw new Error(JSON.stringify(done));
                }),
            );
            const row = (await kept()).at(-1);
            assert.deepEqual(
              [row?.record, row?.asked, row?.short, row?.unit, row?.worth],
              [recordId, '5', '3', 'm', '30.00'],
              'what a slip could not take has another unit than its item',
            );
            const { rows } = await w.app.runtime.entry.run(MANAGER, (view) =>
              readSourceView(
                w.app.runtime.queryGateway,
                view,
                ASKED_LIST,
                'All',
                COMPANY,
              ),
            );
            const told = rows.find((one) => one.recordId === recordId);
            assert.deepEqual(
              [A.asked, A.short, A.met].map((id) => told?.text[id] ?? null),
              ['5 m', '3 m', null],
            );
          },
        );
        await t.test(
          'taking what others are promised: asked on the job',
          async () => {
            const loose = await job('JOB-LOOSE', '5');
            w.succeeded(await w.take(loose.recordId));
            const [slip] = await w.slips(loose.recordId);
            await assert.rejects(
              w
                .review(slip!.id)
                .then((reviewed) => w.post(reviewed))
                .then((done) => {
                  if ((done as { outcome?: string }).outcome !== 'succeeded')
                    throw new Error(JSON.stringify(done));
                }),
            );
            const row = (await kept()).at(-1);
            assert.deepEqual(
              [row?.type, row?.record, row?.asked, row?.short],
              [ent('repair_order'), loose.recordId, '5', '3'],
              'the paper stands there and not the job that asked',
            );
            assert.equal(await w.onHand(), 10);
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
