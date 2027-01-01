// postgres-suite: postgres-583 (estimate 200 s)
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
import { setTimeout as sleep } from 'node:timers/promises';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  JOB,
  ns,
  SENT,
  waitsChange,
  withGoodsBack,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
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
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'waiting-stock-leaves',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          withGoodsBack(withOrderingFor()),
          waitsChange('Draft'),
          'waiting-stock-leaves',
          connection,
          pool,
        );
        const { held, order, bring, take, counted } = (() => {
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
        const goodsBack = `${ns}operation.${SENT}_action_move_goods`;
        const reviewed = (id: string) =>
          w.runtime.entry.run(w.manager, (view) =>
            w.runtime.operationGateway.prepareIssueConfirmation(
              view,
              goodsBack,
              id,
              COMPANY,
            ),
          );
        /** What the person reads before the yes to a return. */
        const review = async (id: string) =>
          (await reviewed(id)).review.summary;
        /** The yes to what was read then. */
        const yes = ({
          review: { input },
          grant,
        }: Awaited<ReturnType<typeof reviewed>>) =>
          w.runtime.entry.run(w.manager, (view) =>
            w.runtime.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: goodsBack,
                input,
                confirmationGrant: grant,
                idempotencyKey: randomUUID(),
              },
              w.runtime.operationMediation.issueInvocation(view, 'UI'),
            ),
          );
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

          await t.test('the yes is to the names that were shown', async () => {
            const ring = await w.item('RING');
            const k = await w.job('Ring K', [[ring, '2']]);
            const l = await w.job('Ring L', [[ring, '2']]);
            const o = await order(ring, '4');
            assert.deepEqual(await held(k, l), [2, 2]);
            const one = await w.sendBack(o.truck, o.lines, ['1']);
            const read = await reviewed(one);
            assert.match(
              read.review.summary,
              /first: Ring L, line 1: 1 of the 2/u,
              'the review of 1 ring does not name the youngest',
            );
            // Meanwhile L is cancelled, and a job of today gets its two.
            const m = await w.job('Ring M', [[ring, '2']]);
            await w.move(JOB, l.recordId, 'cancel');
            assert.deepEqual(await held(k, l, m), [2, 0, 2]);
            assert.match(
              await said(yes(read)),
              /INVENTORY_DOCUMENT_REVIEW_CHANGED/u,
              'another record than the one that was named gave way',
            );
            assert.deepEqual(await held(k, l, m), [2, 0, 2]);
            const again = await reviewed(one);
            assert.match(
              again.review.summary,
              /first: Ring M, line 1: 1 of the 2/u,
              'the second review does not name who is youngest now',
            );
            assert.equal((await yes(again)).outcome, 'succeeded');
            assert.deepEqual(await held(k, l, m), [2, 0, 1]);
          });

          await t.test(
            'the rest of a hold goes before an older one',
            async () => {
              const cog = await w.item('COG');
              const k = await w.job('Cog K', [[cog, '4']]);
              const l = await w.job('Cog L', [[cog, '8']], true);
              await bring(cog, '8');
              // Four more for L, which then needs no more, and one for nobody.
              const o = await w.order('More cogs', [
                { item: cog, quantity: '4', for: l.lines[0]! },
                { item: cog, quantity: '1' },
              ]);
              await w.setNeeded(l.lines[0]!, '4');
              const truck = await w.arrival('More cogs', o.recordId, [
                { item: cog, quantity: '4', origin: o.lines[0]!, cost: '3' },
                { item: cog, quantity: '1', origin: o.lines[1]!, cost: '3' },
              ]);
              await w.receive(truck);
              // All five are free, and sold.
              const sold = await w.job('Sold', [[cog, '5']]);
              await take(sold.recordId);
              assert.deepEqual(await held(k, l), [4, 4]);
              // A return is dated to the minute, and after the sale.
              // A timer may end a moment early, in the minute of the sale itself.
              const minute = Math.floor(Date.now() / 60_000);
              while (Math.floor(Date.now() / 60_000) === minute)
                await sleep(60_000 - (Date.now() % 60_000));
              const back = await w.sendBack(
                truck,
                o.lines,
                ['3', '1'],
                w.now(0),
              );
              assert.match(
                await review(back),
                /the youngest line first: Cog L, line 1: 1 of the 4 EA held\./u,
                'the review names another than the younger line',
              );
              await w.confirmSent(back);
              assert.deepEqual(
                await held(k, l),
                [4, 0],
                'an older record gave way before the rest of a younger one',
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

          await t.test('the choice is taken back', async () => {
            const nut = await w.item('NUT');
            const k = await w.job('Nut K', [[nut, '2']]);
            const l = await w.job('Nut L', [[nut, '2']]);
            const o = await order(nut, '4');
            assert.deepEqual(await held(k, l), [2, 2]);
            await w.publish(waitsChange(null));
            const one = await w.sendBack(o.truck, o.lines, ['1']);
            assert.match(
              await review(one),
              /first: Nut L, line 1: 1 of the 2/u,
              'the review of a return no longer names who gives way',
            );
            await w.confirmSent(one);
            const count = await counted(nut, '2');
            const shown = await count.preview();
            assert.ok(shown?.kind === 'preview', JSON.stringify(shown));
            assert.match(
              shown.summary,
              /first: Nut L, line 1: 1 of the 1/u,
              'the review of a count no longer names who gives way',
            );
            await count.post();
            assert.deepEqual(
              await held(k, l),
              [2, 0],
              'goods could not leave beside holds of a choice taken back',
            );
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
