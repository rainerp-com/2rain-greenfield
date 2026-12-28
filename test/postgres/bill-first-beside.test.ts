// postgres-suite: postgres-853 (estimate 300 s)
/**
 * BILL-FIRST-1 on PostgreSQL: a supplier's bill is booked in the press that
 * takes its goods in, and beside no other goods. The way to the check at the end
 * of the transaction is the company's own list; each of its clauses is then
 * asked by itself, on rows changed inside that very transaction.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  besideOthers,
  BOOK_IT,
  billFirstDesign,
  D,
  id,
  looseArrivals,
  looseBills,
  looseReturns,
  R,
  step,
} from '../helpers/bill-first-design.js';
import { claimChecked } from '../helpers/bill-first-planted.js';
import {
  ago,
  dayOf,
  instantOf,
  withBillFirst,
} from '../helpers/bill-first-world.js';

const press = (action: string) =>
  id('operation', `${R.paper}_action_${action}`);
const receive = id('operation', `${D.arrival}_action_receive_stock`);
const sendBack = id('operation', `${D.sent}_action_move_goods`);

type Step = Parameters<typeof step>[3];
const lists: readonly (readonly [action: string, beside: readonly Step[]])[] = [
  ['Book it', []],
  [
    'Book with other goods',
    [
      {
        operation: `${D.arrival}_action_receive_stock`,
        link: `${R.paper}_other_goods`,
      },
    ],
  ],
  [
    'Book with goods back',
    [
      {
        operation: `${D.sent}_action_move_goods`,
        link: `${R.paper}_goods_back`,
      },
    ],
  ],
];
const design = lists.reduce(
  (of, [action, beside]) =>
    [...BOOK_IT, ...beside].reduce<typeof of>(
      (list, one) => step(list, R.paper, action, one),
      of,
    ),
  besideOthers(
    looseReturns(looseBills(looseArrivals(billFirstDesign({ parts: true })))),
  ),
);

test('BILL-FIRST-1: a bill beside its own goods, and no others', async (t) => {
  await withBillFirst('bill-first-beside', design, async (w) => {
    await w.account('5100', 'purchase_price_variance');
    for (const op of [w.operation.receive, receive, sendBack])
      await w.books.enable(op);
    const checked = async (sku: string, more = {}, links = {}) => {
      const paper = await w.paper(
        await w.item(sku),
        { billed: '10', billed_amount: '120', ...more },
        links,
      );
      await w.move(R.paper, paper, 'check');
      return paper;
    };
    /** The entries one press wrote. */
    const wrote = async (paper: string, action: string) => {
      const before = (await w.journal()).length;
      const looked = await w.look(paper, press(action));
      assert.ok(
        looked.grant,
        JSON.stringify(looked.review, (_key, value: unknown) =>
          value instanceof Error ? value.message : value,
        ),
      );
      await w.say(looked, press(action));
      return (await w.journal()).slice(before);
    };
    /** Goods that came without an order, ready to be taken in. */
    const loose = async (sku: string) => {
      const item = await w.item(sku);
      const arrival = await w.create(
        D.arrival,
        { name: 'Loose', currency: 'CAD', received_at: instantOf(ago(3)) },
        {
          location: w.location,
          paper: await w.paper(item),
          supplier: w.supplierId,
        },
      );
      const line = await w.create(
        `${D.arrival}_lines`,
        {
          line_number: '1',
          description: 'Reeds',
          received: '10',
          unit: 'EA',
          unit_cost: '12',
          amount: '120',
        },
        { parent: arrival, product: item, stock_location: w.location },
      );
      await w.move(D.arrival, arrival, 'mark_ready');
      return { arrival, line };
    };
    /** Stopped at the end of the transaction, before a yes is asked. */
    const refused = async (paper: string, action: string) => {
      const before = [await w.journal(), await w.all(R.bill)];
      const { grant, review } = await w.look(paper, press(action));
      assert.equal(grant, undefined, 'a yes was offered');
      const stop: unknown = review.stopped;
      assert.equal(
        stop instanceof Error ? stop.message : stop,
        'billClaim.postingRequired',
      );
      assert.deepEqual([await w.journal(), await w.all(R.bill)], before);
    };

    await t.test('6 of the 10 that came are on the bill', async () => {
      assert.deepEqual(
        await wrote(
          await checked('PART', { billed: '6', billed_amount: '72' }),
          'book_it',
        ),
        [
          `${dayOf(ago(5))}: inventory_asset 12000, accrued_liability -12000`,
          `${dayOf(ago(1))}: accrued_liability 7200, payable -7200`,
        ],
      );
      await w.agree('a part is billed');
    });

    await t.test('goods that are not on the bill come in too', async () => {
      const { arrival } = await loose('BESIDE');
      const paper = await checked('MAIN', {}, { other_goods: arrival });
      await refused(paper, 'book_with_other_goods');
    });

    await t.test('other goods go back in the same press', async () => {
      const { arrival, line } = await loose('BACK');
      await w.confirm(arrival, receive);
      const back = await w.create(
        D.sent,
        { name: 'Back', sent_back_at: instantOf(new Date()) },
        { arrival },
      );
      await w.create(
        `${D.sent}_lines`,
        { line_number: '1', description: 'Broken', quantity: '2', unit: 'EA' },
        { parent: back, arrival_line: line },
      );
      await w.move(D.sent, back, 'mark_ready');
      const paper = await checked('AWAY', {}, { goods_back: back });
      await refused(paper, 'book_with_goods_back');
    });

    await t.test('each clause of the check at the end', async () => {
      const said = await claimChecked(w.pool);
      const paper = await checked('CLAUSES');
      await wrote(paper, 'book_it');
      const no = 'billClaim.postingRequired';
      assert.deepEqual(await said(), {
        'as it is': 'passes',
        'a line with a cost is not on the bill': no,
        'goods that left': no,
        'another company': no,
        'taking an arrival back': no,
        'an older arrival, released now': no,
        'no goods that anybody owes for': no,
        'one entry for both': no,
        'the bill is made void': no,
      });
    });
  });
});
