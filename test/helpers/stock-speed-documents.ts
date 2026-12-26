/**
 * STOCK-SPEED-1: documents of a company whose supplier also delivers straight
 * to the customer (an arrival and a slip in one act). Goods come to the shelf,
 * are taken for a job, put back and sent back, and some presses are refused;
 * every stock statement is compared with its text from before the repair.
 */
import assert from 'node:assert/strict';

import { withDirect } from './direct-delivery-designs.js';
import {
  directBooks,
  directSteps,
  RECEIVE,
  refusal,
  SEND_BACK,
  STOCK,
  stockDifference,
} from './direct-delivery-world.js';
import { withBills } from './part-for-record-books.js';
import { partForRecordWorld } from './part-for-record-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { answersBeforeAndNow } from './stock-speed-answers.js';

/** `books`: the company keeps its stock in the books. */
export async function pairedDocuments(slug: string, books: boolean) {
  // Before the first connection: each keeps the `query` it began with.
  const twins = answersBeforeAndNow();
  await withEphemeralPostgres(
    slug,
    async ({ connection, pool }) => {
      const w = await partForRecordWorld(
        withBills(withDirect()),
        slug,
        connection,
        pool,
      );
      try {
        const d = directSteps(w, pool);
        const deliver = async (name: string, item: string, count: number) => {
          const job = await d.job(
            name,
            Array.from({ length: count }, () => [item, '2', true] as const),
          );
          const order = await w.order(
            name,
            job.lines.map((line) => ({
              item,
              quantity: '2',
              for: line,
              rate: '80',
            })),
          );
          const truck = await w.arrival(
            name,
            order.recordId,
            order.lines.map((origin, k) => ({
              item,
              quantity: '2',
              origin,
              // Thirds of a cent, so that a share that is off would show.
              cost: `${String(10 + k)}.3333`,
            })),
            w.now(0),
          );
          return { job, order, truck };
        };
        const shelf = async (name: string, item: string, cost: string) => {
          const order = await w.order(name, [
            { item, quantity: '9', rate: '7' },
          ]);
          const truck = await w.arrival(name, order.recordId, [
            {
              item,
              quantity: '9',
              origin: order.lines[0]!,
              cost,
            },
          ]);
          return { order, truck };
        };
        const round = async (name: string) => {
          const item = await w.item(`${name}-A`);
          const goods = await shelf(`${name} shelf`, item, '7.77');
          await w.receive(goods.truck);
          assert.match(
            await refusal(w.tryReceive(goods.truck)),
            /./u,
            'the same truck came twice',
          );
          // More than came, then some of it.
          const sent = async (quantity: string) =>
            refusal(
              w
                .sendBack(goods.truck, [goods.order.lines[0]!], [quantity])
                .then((id) => w.trySent(id)),
            );
          assert.doesNotMatch(await sent('99'), /"succeeded"/u);
          assert.match(await sent('3'), /"succeeded"/u);
          const job = await d.job(`${name} job`, [[item, '4', false]]);
          const slip = await w.takeSlip(job.recordId);
          await w.confirmTake(slip);
          await w.posted(
            STOCK.returnOperationId,
            w.succeeded(
              await w.press(STOCK.putBackOperationId, { recordId: slip }),
            ).recordId,
          );
          assert.equal(await d.onHand(item), 6);

          const direct = await deliver(
            `${name} straight`,
            await w.item(`${name}-B`),
            3,
          );
          await d.confirm(RECEIVE, await d.review(RECEIVE, direct.truck));
          twins.same();
          return direct;
        };
        const kept = books ? await directBooks(w, pool) : undefined;
        const direct = await round(books ? 'BOOKS' : 'PLAIN');
        const back = await w.sendBack(
          direct.truck,
          direct.order.lines,
          direct.order.lines.map(() => '2'),
          w.now(0),
        );
        await d.confirm(SEND_BACK, await d.review(SEND_BACK, back));
        if (kept) {
          assert.ok(Object.keys(await kept.ledger()).length);
          const [row] = await stockDifference(w, pool);
          assert.equal(row!.first, null);
        }
        assert.ok(twins.seen.refused || !books, 'nothing was refused');
        twins.same({
          basis: 6,
          book: books ? 10 : 6,
          check: 8,
          finish: 8,
          constraints: 1,
        });
      } finally {
        await w.runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ).finally(() => twins.stop());
}
