// postgres-suite: postgres-493 (estimate 200 s)
/**
 * WAITING-STOCK-1 on PostgreSQL, round 2: goods that must leave go. What a
 * return to the supplier or a count takes beyond what is free, the holds of
 * free stock give up, the youngest line first, and the review names them
 * before the yes. What was bought for a line, what a person's move holds and
 * what a sale reserved refuses it as before.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  ns,
  SENT,
  withGoodsBack,
  withOrderingFor,
  withWaits,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

const said = async (work: Promise<unknown>) => {
  try {
    await work;
    return 'done';
  } catch (error) {
    return `${String((error as { code?: string }).code)}: ${String((error as Error).message)}`;
  }
};

test(
  'WAITING-STOCK-1: holds of free stock give way to goods that must leave',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'waiting-stock-leaves',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          withWaits(withGoodsBack(withOrderingFor())),
          'waiting-stock-leaves',
          connection,
          pool,
        );
        const { held, order, bring } = (() => {
          const s = waitingSteps(w);
          return {
            ...s,
            /** Bought for `line`, or for nobody: the order, and its truck. */
            order: async (item: string, quantity: string, line?: string) => {
              const o = await w.order(`Order ${randomUUID().slice(0, 6)}`, [
                { item, quantity, ...(line && { for: line }) },
              ]);
              const truck = await w.arrival('Truck', o.recordId, [
                { item, quantity, origin: o.lines[0]!, cost: '3' },
              ]);
              await w.receive(truck);
              return { ...o, truck };
            },
          };
        })();
        /** What the person reads before the yes to a return. */
        const review = (id: string) =>
          w.runtime.entry.run(
            w.manager,
            async (view) =>
              (
                await w.runtime.operationGateway.prepareIssueConfirmation(
                  view,
                  `${ns}operation.${SENT}_action_move_goods`,
                  id,
                  COMPANY,
                )
              ).review.summary,
          );
        /** A count of one item that finds `physical`, up to its Post. */
        const counted = async (item: string, physical: string) => {
          const id = randomUUID();
          const option = (name: string) => `${ns}option.stock_count_${name}`;
          await w.world.create(
            'stock_count',
            {
              kind: option('kind_initial'),
              state: option('state_draft'),
              location_id: w.main,
              counted_at: new Date().toISOString(),
              reason_code: 'PHYSICAL_COUNT',
              reason_narrative: 'Monthly count',
              count_type: option('count_type_opening'),
              counting_mode: option('counting_mode_open'),
            },
            {},
            id,
          );
          await w.world.create(
            'stock_count_line',
            {
              line_number: '1',
              item_id: item,
              unit_id: 'EA',
              physical_quantity: physical,
              expected_quantity: '0',
              counted_quantity: '0',
              variance_quantity: '0',
            },
            { session: id },
          );
          const press = async (action: string, revision: number) =>
            w.succeeded(
              await w.world.invoke(`stock_count_${action}`, {
                recordId: id,
                expectedRevision: revision,
              }),
            ).revision;
          const revision = await press('review', await press('start', 1));
          return {
            preview: () =>
              w.runtime.entry.run(w.manager, (view) =>
                w.runtime.operationGateway.previewTaskStep(
                  view,
                  `${ns}operation.stock_count_post`,
                  {
                    recordId: id,
                    expectedRevision: revision,
                    company: COMPANY,
                  },
                ),
              ),
            post: () => press('post', revision),
          };
        };
        try {
          await t.test('6 wrong parts go back', async () => {
            const seal = await w.item('SEAL');
            const k = await w.job('Job K', [[seal, '4']]);
            const l = await w.job('Job L', [[seal, '4']]);
            const o = await order(seal, '6');
            assert.deepEqual(await held(k, l), [4, 2]);
            const one = await w.sendBack(o.truck, o.lines, ['1']);
            assert.match(
              await review(one),
              /Free stock that is held for lines that wait gives way, the youngest line first: Job L, line 1: 1 of the 2 EA held\./u,
              'the review does not name whose hold gives way',
            );
            await w.confirmSent(one);
            assert.deepEqual(
              await held(k, l),
              [4, 1],
              'the youngest line did not give way first',
            );
            const rest = await w.sendBack(o.truck, o.lines, ['5']);
            assert.match(
              await review(rest),
              /Job L, line 1: 1 of the 1 EA held; Job K, line 1: 4 of the 4 EA held\./u,
            );
            await w.confirmSent(rest);
            assert.deepEqual(
              await held(k, l),
              [0, 0],
              'wrong goods could not go back',
            );
          });

          await t.test(
            'bought for one, the rest held for another',
            async () => {
              const pump = await w.item('PUMP');
              const old = await w.job('Oldest', [[pump, '4']]);
              const bought = await w.job('Bought for', [[pump, '3']]);
              const o = await order(pump, '5', bought.lines[0]!);
              assert.deepEqual(await held(old, bought), [2, 3]);
              await w.confirmSent(await w.sendBack(o.truck, o.lines, ['5']));
              assert.deepEqual(
                await held(old, bought),
                [0, 0],
                'the rest of an arrival could not go back',
              );
            },
          );

          await t.test('a count finds 3 of 4', async () => {
            const belt = await w.item('BELT');
            const k = await w.job('Count K', [[belt, '2']]);
            const l = await w.job('Count L', [[belt, '1']]);
            const m = await w.job('Count M', [[belt, '1']]);
            await bring(belt, '4');
            assert.deepEqual(await held(k, l, m), [2, 1, 1]);
            const count = await counted(belt, '3');
            const shown = await count.preview();
            assert.ok(shown?.kind === 'preview', JSON.stringify(shown));
            assert.match(
              shown.summary,
              /the youngest line first: Count M, line 1: 1 of the 1 EA held\./u,
              'the count does not say whose hold gives way',
            );
            await count.post();
            assert.deepEqual(
              await held(k, l, m),
              [2, 1, 0],
              'a count was refused, or took from another line',
            );
          });

          await t.test('what was bought for a line stays', async () => {
            const cap = await w.item('CAP');
            const own = await w.job('Its own', [[cap, '2']]);
            await order(cap, '2', own.lines[0]!);
            assert.deepEqual(await held(own), [2]);
            const count = await counted(cap, '1');
            assert.match(
              await said(count.post()),
              /FULFILLMENT_RESERVATION_SHORTAGE/u,
              'a count took what was bought for a line',
            );
            assert.deepEqual(await held(own), [2]);
          });
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
