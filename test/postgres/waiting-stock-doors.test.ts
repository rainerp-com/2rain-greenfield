// postgres-suite: postgres-494 (estimate 600 s)
/**
 * WAITING-STOCK-1 on PostgreSQL, round 2: the doors that write stock, each by
 * itself, in a business whose lines wait from Open on. Goods finished into
 * stock and goods taken in again serve the line that waits; goods set aside
 * serve nobody.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { draftRecordAdditions } from '../../packages/customization/src/index.js';
import { finishDesign, finishWorld, IDS } from '../helpers/finish-world.js';
import { BILL } from '../helpers/part-for-record-books.js';
import {
  AGAIN,
  changed,
  entity,
  JOB,
  ns,
  SENT,
  withGoodsBack,
  withWaits,
} from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

const RETURN = `${JOB}_lines_stock_return`;

test(
  'WAITING-STOCK-1: finished, taken in again and set aside',
  { timeout: 900_000 },
  async (t) => {
    const base = withGoodsBack(finishDesign());
    const change = draftRecordAdditions(base, entity(JOB), {
      partReturns: true,
    });
    await withEphemeralPostgres(
      'waiting-stock-doors',
      async ({ connection, pool }) => {
        const w = await finishWorld(
          'waiting-stock-doors',
          connection,
          pool,
          withWaits(changed(base, change), 'Open'),
        );
        const { held } = waitingSteps(w);
        try {
          for (const type of [SENT, AGAIN])
            await w.books.enable(`${ns}operation.${type}_action_move_goods`);

          await t.test('goods finished into stock', async () => {
            const [bolt, cart] = [await w.item('BOLT'), await w.item('CART')];
            await w.shelf([[bolt, '4', '2']]);
            const draft = await w.job('Offer for a cart', [[cart, '1']], true);
            const waits = await w.job('Waits for a cart', [[cart, '1']]);
            const made = await w.making('Makes 2', cart, '2', [[bolt, '4']]);
            await w.take(made.recordId);
            await w.posted(
              IDS.finish,
              await w.finished(made.recordId, cart, '2'),
            );
            assert.deepEqual(
              await held(draft, waits),
              [0, 1],
              'what was made did not go to the open line that waits',
            );
          });

          await t.test('goods taken in again', async () => {
            const cog = await w.item('COG');
            const o = await w.order('Cogs', [{ item: cog, quantity: '2' }]);
            const truck = await w.arrival('Cog truck', o.recordId, [
              { item: cog, quantity: '2', origin: o.lines[0]!, cost: '4' },
            ]);
            await w.receive(truck);
            const [received] = await w.linesOf('custom_arrivals', truck);
            await w.issue(
              BILL,
              { description: 'Cogs', billed: '2', price: '4', unit: 'EA' },
              { request: o.lines[0]!, delivery: received!, product: cog },
              '8',
            );
            const sent = await w.sendBack(truck, o.lines, ['2']);
            await w.confirmSent(sent);
            const waits = await w.job('Waits for a cog', [[cog, '1']]);
            const { recordId } = await w.world.create(
              AGAIN,
              { name: 'Again', taken_in_at: w.now() },
              { return: sent },
            );
            await w.world.create(
              `${AGAIN}_lines`,
              {
                line_number: '1',
                description: 'Entry',
                quantity: '2',
                unit: 'EA',
              },
              {
                parent: recordId,
                return_line: (await w.linesOf(SENT, sent))[0]!,
                order_line: o.lines[0]!,
              },
            );
            await w.move(AGAIN, recordId, 'mark_ready');
            await w.confirmAgain(recordId);
            assert.deepEqual(
              await held(waits),
              [1],
              'goods taken in again did not go to the line that waits',
            );
          });

          await t.test('goods set aside', async () => {
            const hose = await w.item('HOSE');
            const damaged = await w.made('location', {
              code: 'DAMAGED',
              name: 'Damaged bay',
              type: `${ns}option.warehouse`,
              status: `${ns}option.location_status_damaged`,
            });
            await w.shelf([[hose, '2', '3']]);
            const taker = await w.job('Takes', [[hose, '2']]);
            const slip = await w.take(taker.recordId);
            // Somebody planned to take a hose from the damaged bay itself.
            const { recordId: odd } = await w.world.create(
              JOB,
              { name: 'From the damaged bay' },
              { customer: w.customer, location: damaged },
            );
            const { recordId: line } = await w.world.create(
              `${JOB}_lines`,
              { line_number: '1', description: 'Part', needed: '1' },
              { parent: odd, product: hose },
            );
            await w.move(JOB, odd, 'open');
            const [slipLine] = await w.linesOf(`${JOB}_lines_stock_slip`, slip);
            const { recordId } = w.succeeded(
              await w.press(
                `${ns}operation.${JOB}_lines_stock_draft_put_back`,
                {
                  recordId: slip,
                  quantities: [{ lineId: slipLine!, quantity: '1' }],
                  sendAgain: false,
                  place: damaged,
                },
              ),
            );
            await w.posted(`${ns}operation.${RETURN}_put_back`, recordId);
            assert.equal(
              await w.heldFor(line),
              0,
              'what was set aside is held for a line',
            );
          });
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
