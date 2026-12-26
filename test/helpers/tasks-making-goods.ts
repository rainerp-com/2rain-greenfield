/**
 * TASKS-MAKING: tasks 11, 12, 13, 16, 22 and 25 of the forty: from a quote to
 * the material on the work order. Each task is done with the text's own
 * amounts, taken back, and done once more, so that the next one can start.
 */
import assert from 'node:assert/strict';

import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { entity, field, type Json } from './proof-names.js';
import {
  ADD_COST,
  BILL,
  LIST,
  ORDER,
  OTHER,
  OTHER_PAYMENT,
  PART,
  PAYMENT,
  QUOTE,
  RECEIPT,
  REQUEST,
  SALE,
  SENT_BACK,
  UNDO_COST,
  WORK,
} from './tasks-making-shop.js';
import { cents, local, said, type Shop } from './tasks-making-world.js';

export const FLOOR = 'Shop floor';
export const OFFICE = 'Office';
export interface Things {
  readonly bar: string;
  readonly kit: string;
  readonly frame: string;
  readonly delmar: string;
  readonly steel: string;
  readonly carrier: string;
}
/** The goods and the people the tasks name. */
export const things = async (s: Shop): Promise<Things> => ({
  bar: await s.item('Steel bar'),
  kit: await s.item('Hinge kit'),
  frame: await s.item('Frame', {
    tracking: 'northstar.app:option.item_tracking_unit',
  }),
  delmar: await s.party('Delmar Gates'),
  steel: await s.party('Steel supplier'),
  carrier: await s.party('Carrier'),
});

/** 11: 4 frames at 310.00, quoted, and ordered by one press. */
export async function quoteToOrder(s: Shop, of: Things) {
  await s.day(3);
  await s.works(FLOOR);
  const omar = s.other;
  const before = await s.books();
  const quote = await omar.create(
    QUOTE,
    { name: 'Delmar Gates, 4 frames', currency: 'CAD' },
    { customer: of.delmar, location: s.place },
  );
  await omar.create(
    `${QUOTE}_lines`,
    {
      line_number: '1',
      description: 'Frame',
      ordered: '4',
      unit_price: '310',
    },
    { parent: quote, product: of.frame },
  );
  const make = async () =>
    omar.press(
      `${QUOTE}_sales_orders_generate`,
      await omar.onRecord(QUOTE, quote),
    );
  const orders = async () =>
    (await s.all(SALE)).filter(({ values }) =>
      String(values[field(`${SALE}_name`)]).startsWith('Delmar Gates'),
    );
  await make();
  const check = async (id: string) => {
    // It names the customer and the quote.
    assert.match(
      await omar.page(SALE, id),
      /Customer Delmar Gates .*Quote Delmar Gates, 4 frames /u,
    );
    const lines = await s.lines(SALE, id);
    assert.deepEqual(
      lines.map((one) =>
        ['ordered', 'unit_price', 'amount'].map((name) =>
          Number(one.values[field(`${SALE}_lines_${name}`)]).toFixed(2),
        ),
      ),
      [['4.00', '310.00', '1240.00']],
    );
  };
  const [first, ...more] = await orders();
  assert.equal(more.length, 0);
  await check(first!.recordId);
  // A second press makes no second order.
  assert.match(await said(make()), /this record already raised one/u);
  assert.equal((await orders()).length, 1);
  // Undo: the order is cancelled, and the quote can be ordered again, once.
  await omar.move(SALE, first!.recordId, 'cancel');
  await make();
  const again = (await orders()).filter(
    ({ recordId }) => recordId !== first!.recordId,
  );
  assert.equal(again.length, 1);
  await check(again[0]!.recordId);
  assert.match(await said(make()), /this record already raised one/u);
  assert.deepEqual(await s.books(), before, 'an entry was made');
  await omar.move(SALE, again[0]!.recordId, 'open');
  return again[0]!.recordId;
}

/** 12: what 5 frames need, by their parts list. */
export async function whatIsNeeded(s: Shop, of: Things) {
  await s.day(4);
  await s.works(FLOOR);
  const omar = s.other;
  const before = await s.books();
  const list = await omar.create(
    LIST,
    { name: 'Frame', makes: '1' },
    { makes_item: of.frame },
  );
  for (const [n, item, qty, description] of [
    ['1', of.bar, '4', 'Steel bar'],
    ['2', of.kit, '1', 'Hinge kit'],
  ] as const)
    await omar.create(
      `${LIST}_lines`,
      { line_number: n, description, qty },
      { parent: list, item },
    );
  const create = () =>
    omar.create(
      WORK,
      { name: 'Five frames', how_many: '5' },
      { location: s.place, makes: of.frame, list },
    );
  let work = await create();
  const read = async () => {
    const page = await omar.page(WORK, work);
    const missing = (name: string) =>
      new RegExp(`${name}: (\\d+) EA still to order\\.`, 'u').exec(page)?.[1] ??
      '0';
    return [missing('Steel bar'), missing('Hinge kit')];
  };
  const needed = async () =>
    (await s.lines(WORK, work))
      .map(({ values }) => Number(values[field(`${PART}_needed`)]))
      .sort((a, b) => b - a);
  await omar.fill(WORK, 'list', work);
  assert.deepEqual(await needed(), [20, 5]);
  assert.deepEqual(
    [await s.shelf(of.bar), await s.shelf(of.kit)],
    ['0 / 0.00', '0 / 0.00'],
  );
  assert.deepEqual(await read(), ['20', '5']);
  // Undo: 4 instead of 5. The button fills an empty list only, so the two
  // lines are taken off first.
  await omar.edit(WORK, work, { how_many: '4' });
  const refill = async () => {
    for (const { recordId } of await s.lines(WORK, work))
      await omar.press(`${PART}_archive`, await omar.onRecord(PART, recordId));
    await omar.fill(WORK, 'list', work);
  };
  await refill();
  assert.deepEqual(await needed(), [16, 4]);
  assert.deepEqual(await read(), ['16', '4']);
  // Cancelled, nothing is needed. Only an open one can be cancelled.
  await omar.move(WORK, work, 'open');
  await omar.move(WORK, work, 'cancel');
  assert.deepEqual(await read(), ['0', '0']);
  // Once more, for the days that follow: opened, it waits for its parts.
  const again = await create();
  await omar.fill(WORK, 'list', again);
  await omar.move(WORK, again, 'open');
  work = again;
  assert.deepEqual(await needed(), [20, 5]);
  assert.deepEqual(await read(), ['20', '5']);
  assert.deepEqual(await s.books(), before, 'an entry was made');
  return work;
}

/** 13: asked by one person, answered by another. */
export async function askAndApprove(s: Shop, of: Things) {
  await s.day(4);
  await s.works(FLOOR);
  const omar = s.other;
  const before = await s.books();
  const request = await omar.create(REQUEST, {
    name: 'Bars and kits',
    currency: 'CAD',
  });
  const lines: string[] = [];
  for (const [n, product, quantity, unit_price, description] of [
    ['1', of.bar, '20', '14', 'Steel bar'],
    ['2', of.kit, '6', '22', 'Hinge kit'],
  ] as const)
    lines.push(
      await omar.create(
        `${REQUEST}_lines`,
        { line_number: n, description, quantity, unit_price },
        { parent: request, product },
      ),
    );
  const total = async () => Number(await s.value(REQUEST, request, 'total'));
  // Without a yes the press is refused, and the asker is offered no yes.
  assert.match(
    await said(omar.move(REQUEST, request, 'agree')),
    /MODULE_MOVE_APPROVAL_REQUIRED/u,
  );
  const first = await omar.ask(REQUEST, request, 'agree');
  assert.doesNotMatch(await omar.page(REQUEST, request), /\bApprove\b/u);
  assert.equal(
    (await omar.waiting()).filter(({ approvalId }) => approvalId === first)
      .length,
    0,
  );
  assert.notEqual(
    await omar.answer(first, true, 'Mine').catch(String),
    'decided',
  );
  assert.equal(await s.state(REQUEST, request), 'draft');
  assert.ok(
    (await s.nora.waiting()).some(({ approvalId }) => approvalId === first),
  );
  // Undo: refused with a reason; Omar changes it and asks again.
  assert.equal(await s.nora.answer(first, false, 'Four bars short'), 'decided');
  assert.match(await omar.page(REQUEST, request), /Four bars short/u);
  await omar.edit(`${REQUEST}_lines`, lines[0]!, { quantity: '24' });
  assert.equal(await total(), 468);
  assert.deepEqual(
    (await s.lines(REQUEST, request)).map(({ values }) =>
      Number(values[field(`${REQUEST}_lines_amount`)]).toFixed(2),
    ),
    ['336.00', '132.00'],
  );
  assert.match(
    await said(omar.move(REQUEST, request, 'agree')),
    /MODULE_MOVE_APPROVAL_REQUIRED/u,
  );
  const second = await omar.ask(REQUEST, request, 'agree');
  assert.equal(await s.nora.answer(second, true, 'Needed'), 'decided');
  await omar.move(REQUEST, request, 'agree');
  assert.equal(await s.state(REQUEST, request), 'agreed');
  assert.deepEqual(await s.books(), before, 'an entry was made');
  assert.equal(await s.shelf(of.bar), '0 / 0.00');
  return request;
}

export interface Bought {
  readonly order: string;
  readonly lines: readonly [bars: string, kits: string];
  readonly first: string;
  readonly second: string;
  /** The received lines: 16 bars, 6 kits, 8 bars. */
  readonly arrived: readonly { readonly id: string; readonly of: 0 | 1 }[];
  readonly seen: Record<string, unknown>;
}
/** 16: ordered on day 7, 16 and 6 that day, 8 more on day 9. */
export async function inTwoParts(s: Shop, of: Things): Promise<Bought> {
  await s.day(7);
  await s.works(FLOOR);
  const omar = s.other;
  const goods = [
    [of.bar, '24', '14', '336', 'Steel bar'],
    [of.kit, '6', '22', '132', 'Hinge kit'],
  ] as const;
  const order = await omar.create(
    ORDER,
    { name: 'Bars and kits', currency: 'CAD' },
    { supplier: of.steel, location: s.place },
  );
  const lines: string[] = [];
  for (const [k, [product, ordered, unit_price, amount, description]] of [
    ...goods.entries(),
  ])
    lines.push(
      await omar.create(
        `${ORDER}_lines`,
        {
          line_number: String(k + 1),
          description,
          ordered,
          unit: 'EA',
          unit_price,
          amount,
        },
        { parent: order, product },
      ),
    );
  await omar.move(ORDER, order, 'open');
  const receive = async (name: string, counts: readonly (string | null)[]) => {
    const receipt = await omar.create(
      RECEIPT,
      { name, currency: 'CAD', received_at: s.moment() },
      { purchase_order: order, location: s.place },
    );
    const made: string[] = [];
    for (const [k, received] of counts.entries())
      if (received)
        made.push(
          // Omar's own is refused (`receivedLineRefused`), so Nora types it.
          await s.nora.create(
            `${RECEIPT}_lines`,
            {
              line_number: String(k + 1),
              description: goods[k]![4],
              received,
              unit: 'EA',
              unit_cost: goods[k]![2],
            },
            {
              parent: receipt,
              product: goods[k]![0],
              origin: lines[k]!,
              stock_location: s.place,
            },
          ),
        );
    await omar.move(RECEIPT, receipt, 'mark_ready');
    await omar.post(`${RECEIPT}_action_receive_stock`, receipt);
    return { receipt, made };
  };
  const stands = async () => ({
    bars: await s.shelf(of.bar),
    kits: await s.shelf(of.kit),
    books: await s.books(),
    coming: await onOrder(s, of.bar),
  });
  const before = await s.books();
  const one = await receive('First arrival', ['16', '6']);
  const day7 = await stands();
  await s.day(9);
  const two = await receive('Second arrival', ['8', null]);
  const day9 = await stands();
  // Undo: the second arrival goes back to the supplier.
  const back = await omar.create(
    SENT_BACK,
    { name: 'Second arrival, back', sent_back_at: s.moment() },
    { arrival: two.receipt },
  );
  await omar.create(
    `${SENT_BACK}_lines`,
    { line_number: '1', description: 'Steel bar', quantity: '8', unit: 'EA' },
    { parent: back, arrival_line: two.made[0]!, order_line: lines[0]! },
  );
  await omar.move(SENT_BACK, back, 'mark_ready');
  await omar.post(`${SENT_BACK}_action_move_goods`, back);
  const undone = await stands();
  const three = await receive('Second arrival again', ['8', null]);
  const again = await stands();
  return {
    order,
    lines: lines as unknown as Bought['lines'],
    first: one.receipt,
    second: three.receipt,
    arrived: [
      { id: one.made[0]!, of: 0 },
      { id: one.made[1]!, of: 1 },
      { id: three.made[0]!, of: 0 },
    ],
    seen: { before, day7, day9, undone, again },
  };
}
/** 16, as Omar is told when he types what arrived. */
export async function receivedLineRefused(s: Shop, of: Things) {
  await s.day(7);
  await s.works(FLOOR);
  const omar = s.other;
  const order = await omar.create(
    ORDER,
    { name: 'Two bars', currency: 'CAD' },
    { supplier: of.steel, location: s.place },
  );
  const line = await omar.create(
    `${ORDER}_lines`,
    {
      line_number: '1',
      description: 'Steel bar',
      ordered: '2',
      unit: 'EA',
      unit_price: '14',
      amount: '28',
    },
    { parent: order, product: of.bar },
  );
  await omar.move(ORDER, order, 'open');
  const receipt = await omar.create(
    RECEIPT,
    { name: 'Two bars', currency: 'CAD', received_at: s.moment() },
    { purchase_order: order, location: s.place },
  );
  const typed = (who: typeof omar) =>
    said(
      who.create(
        `${RECEIPT}_lines`,
        {
          line_number: '1',
          description: 'Steel bar',
          received: '2',
          unit: 'EA',
          unit_cost: '14',
        },
        {
          parent: receipt,
          product: of.bar,
          origin: line,
          stock_location: s.place,
        },
      ),
    );
  const said1 = await typed(omar);
  assert.equal(await typed(s.nora), 'done', 'the same line by the owner');
  // Nothing of it is wanted: the order is cancelled, nothing came.
  await omar
    .press(`${RECEIPT}_archive`, await omar.onRecord(RECEIPT, receipt))
    .catch(() => undefined);
  await omar.move(ORDER, order, 'cancel');
  return said1;
}
/** What "Stock by item" says is still to come of an item. */
export const onOrder = async (s: Shop, item: string) =>
  (await s.stockRow(item))['On order'];

/** The received lines a bill names: 16 bars, 6 kits, 8 bars. */
const BILLED = [
  ['16', '14', '224', 'Steel bar'],
  ['6', '22', '132', 'Hinge kit'],
  ['8', '14', '112', 'Steel bar'],
] as const;
/** 22: the goods and the carriage, billed, matched, paid, and in the goods. */
export async function freightAndPay(s: Shop, of: Things, bought: Bought) {
  await s.day(10);
  await s.works(OFFICE);
  const priya = s.other;
  const stands = async () => ({
    bars: await s.shelf(of.bar),
    kits: await s.shelf(of.kit),
    books: await s.books(),
  });
  const movements = async () =>
    (
      await s.pool.query<{ id: string }>(
        'SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=ANY($1::uuid[]) ORDER BY recorded_at,movement_id',
        [[bought.first, bought.second]],
      )
    ).rows.map(({ id }) => id);
  const before = await stands();
  const once = async () => {
    const bill = await priya.create(
      BILL,
      { name: 'Bars and kits', currency: 'CAD', document_date: s.date() },
      { supplier: of.steel },
    );
    for (const [k, [billed, price, amount, description]] of BILLED.entries())
      await priya.create(
        `${BILL}_lines`,
        {
          line_number: String(k + 1),
          description,
          billed,
          unit: 'EA',
          price,
          amount,
        },
        {
          parent: bill,
          request: bought.lines[bought.arrived[k]!.of]!,
          delivery: bought.arrived[k]!.id,
          product: [of.bar, of.kit][bought.arrived[k]!.of]!,
        },
      );
    await priya.post(`${BILL}_action_issue`, bill);
    const billed = await stands();
    const freight = await priya.create(
      OTHER,
      { name: 'Carriage', currency: 'CAD', document_date: s.date() },
      { supplier: of.carrier },
    );
    await priya.create(
      `${OTHER}_lines`,
      { line_number: '1', item: 'Carriage', amount: '23.4' },
      { parent: freight },
    );
    await priya.post(`${OTHER}_action_issue`, freight);
    const carried = await stands();
    // "Add cost to stock", by value; the review shows every cent first.
    const args = {
      amount: '23.40',
      split: 'value',
      receipts: (await movements()).join(','),
    };
    const [review] = await s.scoped<{
      plan: { digest: string; lines: { share: string }[] };
    }>(
      `SELECT north_star_internal.stock_cost_plan((SELECT release_id FROM platform.active_release_pointers LIMIT 1),$1,$2,$3,$4) AS plan`,
      [s.company, entity(OTHER), freight, JSON.stringify(args)],
    );
    const added = await priya.press(
      local(ADD_COST),
      await priya.onRecord(OTHER, freight, {
        ...args,
        digest: review!.plan.digest,
      }),
    );
    const inStock = await stands();
    const paid: string[] = [];
    for (const [type, supplier, document, amount] of [
      [PAYMENT, of.steel, bill, '468'],
      [OTHER_PAYMENT, of.carrier, freight, '23.4'],
    ] as const) {
      const payment = await priya.create(
        type,
        {
          name: 'Paid',
          currency: 'CAD',
          document_date: s.date(),
          amount,
        },
        { supplier },
      );
      await priya.post(`${type}_action_issue`, payment);
      await priya.pay(type, payment, document, Number(amount).toFixed(2));
      paid.push(payment);
    }
    return {
      bill,
      freight,
      paid,
      billed,
      carried,
      shares: review!.plan.lines.map(({ share }) => cents(share)),
      added: added.capabilityResult,
      inStock,
      after: await stands(),
    };
  };
  const first = await once();
  return { before, first, priya };
}
void [UNDO_COST, deriveLineStockIds, WORK];
export type Keep = Json;
