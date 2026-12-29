// postgres-suite: postgres-748 (estimate 300 s)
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
        { billed: '10', billed_price: '12', billed_amount: '120', ...more },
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
      const paper = await checked('PART', { billed: '6', billed_amount: '72' });
      assert.deepEqual(await wrote(paper, 'book_it'), [
        `${dayOf(ago(5))}: inventory_asset 12000, accrued_liability -12000`,
        `${dayOf(ago(1))}: accrued_liability 7200, payable -7200`,
      ]);
      await w.agree('a part is billed');
      const { posted } = (await w.undoOf(R.paper, paper))[0]!;
      assert.deepEqual(
        posted.map(({ kind, entityId }) => [kind, entityId]),
        [
          ['moved', id('entity', R.arrival)],
          ['issued', id('entity', R.bill)],
        ],
        'the goods, then the bill',
      );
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

    await t.test('the goods stand on a later day than the bill', async () => {
      const item = await w.item('LATER');
      const paper = async (more = {}) => {
        const one = await w.paper(item, {
          billed: '10',
          billed_price: '12',
          billed_amount: '120',
          dated: dayOf(ago(4)),
          ...more,
        });
        await w.move(R.paper, one, 'check');
        return one;
      };
      const moved = await paper({ came: dayOf(ago(2)), dated: dayOf(ago(1)) });
      await wrote(moved, 'book_it');
      const told = async (one: string) =>
        ((await w.look(one, press('book_it'))).review.actionLines ?? [])
          .flatMap(({ notes }) => notes ?? [])
          .join(' ');
      const late = await paper();
      assert.match(
        await told(late),
        new RegExp(
          `It is ${dayOf(ago(4))}, before its goods come in on ${dayOf(ago(2))}\\. On the days between, the books show these goods as billed and not received`,
          'u',
        ),
      );
      assert.deepEqual(await wrote(late, 'book_it'), [
        `${dayOf(ago(2))}: inventory_asset 12000, accrued_liability -12000`,
        `${dayOf(ago(4))}: accrued_liability 12000, payable -12000`,
      ]);
      // Another price follows the goods, so the bill waits for them.
      const dearer = await paper({ billed_price: '13', billed_amount: '130' });
      assert.match(
        await told(dearer),
        new RegExp(
          `It is ${dayOf(ago(2))}, the day its goods come in, and not ${dayOf(ago(4))}: it says another price`,
          'u',
        ),
      );
      assert.deepEqual(await wrote(dearer, 'book_it'), [
        `${dayOf(ago(2))}: inventory_asset 12000, accrued_liability -12000`,
        `${dayOf(ago(2))}: accrued_liability 12000, inventory_asset 1000, payable -13000`,
      ]);
      await w.agree('a later day, another price');
    });

    await t.test('without the right to one of its steps', async () => {
      const paper = await checked('RIGHT');
      const looked = await w.look(paper, press('book_it'));
      assert.ok(looked.grant);
      const before = [
        await w.journal(),
        ...(await Promise.all([R.order, R.arrival, R.bill].map(w.all))),
      ];
      const nothing = async () =>
        assert.deepEqual(
          [
            await w.journal(),
            ...(await Promise.all([R.order, R.arrival, R.bill].map(w.all))),
          ],
          before,
        );
      for (const right of [
        `${R.arrival}_action_receive_stock`,
        `${R.bill}_action_issue`,
      ]) {
        const taken = await w.pool.query<{ id: string }>(
          `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
            WHERE permission_id LIKE '%' || $1 AND revoked_at IS NULL RETURNING permission_id AS id`,
          [right],
        );
        assert.ok(taken.rowCount, right);
        // The yes was given while they still had it.
        await assert.rejects(w.say(looked, press('book_it')));
        await nothing();
        const again = await w.look(paper, press('book_it'));
        assert.equal(again.grant, undefined);
        assert.ok(
          again.review.actionLines?.some(
            ({ operationId, outcome }) =>
              operationId.endsWith(right) && outcome === 'permission',
          ),
          `the review does not say which right is missing: ${right}`,
        );
        await nothing();
        await w.pool.query(
          `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
            WHERE permission_id LIKE '%' || $1`,
          [right],
        );
      }
      await wrote(paper, 'book_it');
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
