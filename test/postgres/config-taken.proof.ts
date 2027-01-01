/**
 * SAY-2: what the engine of lines that take stock states, pressed. With
 * everything there an act goes; without each thing it is stated to need it is
 * refused, and by the code that the statement gives. By hand, on made-up orders
 * that no code names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe } from 'node:test';

import type { Pool } from 'pg';

import {
  STOCK_OUTSIDE,
  STOCK_SETTING,
} from '../../packages/canonical-model/src/config-blocks-goods.js';
import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import { buyingOrders } from '../../packages/postgres-provider/src/buying-orders.js';
import { commitConfirmedSteps } from '../../packages/postgres-provider/src/record-writer-transaction.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY } from '../agent/agent-world.js';
import { entity, field, id, operation } from '../helpers/config-made-up.js';
import { pressWay, sayWay } from '../helpers/config-ways.js';
import { dealsDesign, listDesign } from '../helpers/config-taken.js';
import { type Run } from '../helpers/config-world.js';

import {
  at,
  backOf,
  CALLS,
  day,
  HELD,
  option,
  OUT,
  SAID,
  SALES,
  shop,
  slipOf,
  WAITING,
  WAITS,
  type Desk,
  type Values,
} from '../helpers/config-taken-world.js';

const taken = async (desk: Desk) => {
  const { order, act, take, papers } = desk;
  const { ware, full, shelf } = await shop(desk);
  const some = await full('P1', 5);

  // What is asked of the lines.
  const left = `${SAID}Nothing on this record is left`;
  const none = await order(SALES, shelf, []);
  await take('no line', SALES, none.id, left);
  for (const [what, asked] of [
    ['nothing is asked', '0'],
    ['less than nothing is asked', '-1'],
  ] as const) {
    const one = await order(SALES, shelf, [[some, asked]]);
    await take(what, SALES, one.id, left);
  }
  const loose = await ware('P2', {
    inventory_policy: option('item_inventory_policy_non_stocked'),
  });
  const kept = await order(SALES, shelf, [[loose, '1']]);
  await take('a ware that is not kept in stock', SALES, kept.id, left);

  // The hold: all of it has to lie there, for nobody else.
  const free = `${HELD}is free at this location`;
  const much = await order(SALES, shelf, [[some, '11']], false);
  await act('more than lies there', SALES, 'action_open', much.id, free);
  const most = await order(SALES, shelf, [[some, '9']], false);
  await act('all there', SALES, 'action_open', most.id, null);
  const second = await order(SALES, shelf, [[some, '2']], false);
  await act('held for somebody else', SALES, 'action_open', second.id, free);
  await act(
    'while it holds',
    SALES,
    'archive',
    most.id,
    `${HELD}Release the hold`,
  );
  const held = `${HELD}before changing the lines`;
  await act('a held line', `${SALES}_lines`, 'update', most.lines[0]!, held, {
    asked: '1',
  });
  await act('a held line', `${SALES}_lines`, 'archive', most.lines[0]!, held);
  // Let go, others can have it.
  await act('it lets go', SALES, 'action_change', most.id, null);
  await act('free again', SALES, 'action_open', second.id, null);
  await act(
    'let go, and changed',
    `${SALES}_lines`,
    'update',
    most.lines[0]!,
    null,
    {
      asked: '4',
    },
  );
  await take('no more than a draft', SALES, most.id, `${SAID}only while the`);
  await act('all there', SALES, 'action_open', most.id, null);

  // How many of each line, as whoever takes it says.
  const [line] = most.lines as [string];
  const say = (quantity: string, more: Values = {}) => [
    { lineId: line, quantity, ...more },
  ];
  for (const [what, words, quantities] of [
    ['nothing', 'a number above zero', say('0')],
    ['a word', 'a number above zero', say('some')],
    ['more than is left', 'only 4 is left to take', say('5')],
    ['no line at all', 'for at least one line', []],
    ['a line twice', 'only once', [...say('1'), ...say('1')]],
    [
      ...(['a line of another order', 'not on this record'] as const),
      [{ lineId: second.lines[0]!, quantity: '1' }],
    ],
    [
      ...(['a number for a ware without', 'taken without one'] as const),
      say('1', { trackingNumber: 'X1' }),
    ],
  ] as const)
    await take(what, SALES, most.id, `${SAID}${words}`, quantities);

  // A slip that waits shuts the order and its lines.
  const first = await take('one of four', SALES, most.id, null, say('1'));
  assert.match((await papers.stage(slipOf(SALES), first))!, /_ready$/u);
  await take('one waits', SALES, most.id, `${SAID}is waiting`);
  for (const does of ['close', 'cancel', 'change'])
    await act('a slip waits', SALES, `action_${does}`, most.id, WAITING);
  await act('a slip waits', `${SALES}_lines`, 'update', line, WAITING, {
    asked: '5',
  });
  await act('a slip waits', `${SALES}_lines`, 'archive', line, WAITING);
  const more = await desk.make(
    `${SALES}_lines`,
    { line_number: '9', asked: '1' },
    { parent: most.id, ware: some },
  );
  assert.match(more.said, new RegExp(WAITING, 'u'));
  await desk.issue('all there', SALES, first, null);
  const rest = await take('the rest', SALES, most.id, null);
  await act('it is discarded', slipOf(SALES), 'action_discard', rest, null);
  const again = await take('the rest', SALES, most.id, null);
  await desk.issue('all there', SALES, again, null);
  await take('all of it is out', SALES, most.id, left);
  // What is out keeps the line as it is.
  for (const does of ['update', 'archive'] as const)
    await act(
      ...(['what is out', `${SALES}_lines`, does, line, OUT] as const),
      ...(does === 'update' ? [{ asked: '3' }] : []),
    );

  // All of it comes back, on the slip it left with.
  const back = await desk.back('all of it', SALES, again, null);
  await desk.back('one waits', SALES, again, `${SAID}is waiting`);
  await act('a return waits', SALES, 'action_close', most.id, WAITING);
  await desk.put('all there', SALES, back, null);
  await desk.back('it is back', SALES, again, `${SAID}already been put back`);
  await act('all there', SALES, 'action_close', most.id, null);
  await take('it is closed', SALES, most.id, `${SAID}only while the`);
  await desk.back('it is closed', SALES, first, `${SAID}only while the`);
};

/** One that holds nothing, takes from a place of each line, in its unit. */
const called = async (desk: Desk) => {
  const { order, act, take, books } = desk;
  const { full, shelf } = await shop(desk);
  const some = await full('P1', 3);
  const wrong = await order(CALLS, shelf, [[some, '1', { unit: 'kg' }]]);
  await take('another unit', CALLS, wrong.id, `${SAID}is counted in ea`);
  const one = await order(CALLS, shelf, [
    [some, '1', { unit: 'ea' }],
    [some, '1'],
  ]);
  const slip = await take('its unit, and none', CALLS, one.id, null);
  await desk.issue('all there', CALLS, slip, null);
  await act(
    'more than is out',
    `${CALLS}_lines`,
    'update',
    one.lines[0]!,
    null,
    {
      asked: '2',
    },
  );
  await act(
    'less than is out',
    `${CALLS}_lines`,
    'update',
    one.lines[0]!,
    OUT,
    {
      asked: '0',
    },
  );
  const much = await order(CALLS, shelf, [[some, '50']]);
  const short = await take('more than lies there', CALLS, much.id, null);
  await desk.issue(
    'more than lies there',
    CALLS,
    short,
    'INVENTORY_STOCK_NEGATIVE',
  );
  // It names no stage for it: called off, it takes nothing, and its slip goes.
  const off = await order(CALLS, shelf, [[some, '1']]);
  const late = await take('all there', CALLS, off.id, null);
  await act('a slip waits', CALLS, 'action_call_off', off.id, null);
  await desk.issue('its order is called off', CALLS, late, null);
  await take('it is called off', CALLS, off.id, `${SAID}is cancelled`);
  const home = await desk.back('called off', CALLS, late, null);
  await desk.put('called off', CALLS, home, null);

  // The moment it was written.
  const old = await order(CALLS, shelf, [[some, '1']]);
  const slow = await take('all there', CALLS, old.id, null);
  await books.closeStock(new Date().toISOString());
  await desk.issue('a closed month', CALLS, slow, 'INVENTORY_PERIOD_CLOSED');
  await books.closeStock('2020-01-01T00:00:00Z');
  await books.trusted(
    ['SET LOCAL session_replication_role = replica', []],
    [
      `UPDATE north_star_module.${physicalNameFor('table', entity(slipOf(CALLS)))}
          SET ${physicalNameFor('column', field(`${slipOf(CALLS)}_taken_at`))} = $2 WHERE record_id = $1`,
      [slow, `${day(1)}T12:00:00Z`],
    ],
    // As in a company that lets nobody go back a day.
    [
      'UPDATE platform.inventory_posting_configurations SET maximum_backdate_days = 0',
      [],
    ],
  );
  await desk.issue(
    'yesterday',
    CALLS,
    slow,
    'INVENTORY_BACKDATE_LIMIT_EXCEEDED',
  );
};

/** One that can be ordered for, and waits for its goods. */
const waited = async (desk: Desk) => {
  const { order, act, take, make, papers, met } = desk;
  const { full, ware, goods, seller, place, shelf } = await shop(desk);
  const some = await full('P1', 2);
  const wrong = await order(WAITS, shelf, [[some, '1', { unit: 'kg' }]], false);
  await act(
    'another unit',
    WAITS,
    'action_open',
    wrong.id,
    `${HELD}is counted in`,
  );
  // It holds what is there, and waits for the rest.
  const one = await order(WAITS, shelf, [[some, '6']], false);
  await act('some of it lies there', WAITS, 'action_open', one.id, null);
  const slip = await take('all of it', WAITS, one.id, null);
  const nobody = 'INVENTORY_STOCK_NEGATIVE';
  await desk.issue('not all lies there', WAITS, slip, nobody);
  for (let n = 0; n < 2; n += 1) await goods.came(seller, some, day(1));
  await desk.issue('it came in', WAITS, slip, null);

  // Some of it comes back.
  const [line] = (await papers.linesOf(slipOf(WAITS), slip)) as [string];
  const parts = (quantity: string, more: Values = {}): Values => ({
    ...{ sendAgain: true, quantities: [{ lineId: line, quantity }] },
    ...more,
  });
  await desk.back('no answer', WAITS, slip, `${SAID}sent again`);
  await desk.back('none', WAITS, slip, `${SAID}at least one line`, parts('0'));
  await desk.back('more', WAITS, slip, `${SAID}is still out`, parts('7'));
  await desk.back(
    ...(['a place that is offered', WAITS, slip] as const),
    `${SAID}offered again`,
    parts('1', { place: shelf }),
  );
  const aside = await place('Q1', {
    status: option('location_status_quarantine'),
  });
  for (const [what, given] of [
    ['one', parts('1')],
    ['one, set aside', parts('1', { sendAgain: false, place: aside })],
    ['the rest', { sendAgain: true }],
  ] as const) {
    const home = await desk.back(what, WAITS, slip, null, given);
    await desk.put(what, WAITS, home, null);
  }
  await desk.back('nothing is out', WAITS, slip, `${SAID}already`, {
    sendAgain: true,
  });
  // What is ordered for a line that is covered is asked once more.
  const other = await ware('P3');
  const few = await order(WAITS, shelf, [[other, '1']]);
  const order_ = await make(
    'oil_orders',
    { name: 'Oil', currency: 'CAD' },
    { seller, location: shelf },
  );
  const buy = async (what: string, code: string | null) => {
    const { said } = await make(
      'oil_orders_lines',
      {
        ...{ line_number: '1', description: 'Oil', unit: 'ea' },
        ...{ asked: '1', unit_price: '3' },
      },
      {
        ...{ parent: order_.recordId, ware: other },
        for_wick_waits: few.lines[0]!,
      },
    );
    met(what, operation('oil_orders_lines_create'), said, code);
  };
  await buy('what it needs', null);
  await buy('more than it needs', 'ORDERED_FOR_EXTRA');
  await buy('the same once more', null);
  // It lets go with a yes, and never without one.
  assert.notEqual(
    await papers.act(WAITS, 'action_change', one.id),
    'succeeded',
  );
  assert.equal(await papers.yes(WAITS, 'change', one.id), 'decided');
  await act('with a yes', WAITS, 'action_change', one.id, null);
  await take('it is a draft again', WAITS, one.id, `${SAID}only while the`);
};

/** Wares with numbers, who may, and a company that has no calendar. */
const others = async (desk: Desk) => {
  const { order, act, take, make, papers, books } = desk;
  const { full, ware, seller, shelf } = await shop(desk);
  await books.trackNumbers();
  const lot = await ware('L1', { tracking: option('item_tracking_batch') });
  const some = await full('P1', 5);
  const head = { name: 'Oil', currency: 'CAD' };
  const line = { line_number: '1', description: 'Oil', unit: 'ea' };
  const went = async (...given: Parameters<typeof make>) => {
    const { recordId, said } = await make(...given);
    assert.equal(said, 'succeeded', given[0]);
    return recordId;
  };
  const bought = await went('oil_orders', head, { seller, location: shelf });
  const asked = await went(
    'oil_orders_lines',
    { ...line, asked: '10', unit_price: '3' },
    { parent: bought, ware: lot },
  );
  const came = await went(
    'oil_arrivals',
    {
      ...head,
      received_at: {
        schemaVersion: 'northstar.date-time-value/v1',
        civil: `${day(3)}T09:00`,
      },
    },
    { order: bought, location: shelf },
  );
  await went(
    'oil_arrivals_lines',
    { ...line, arrived: '5', unit_cost: '3', lot_or_serial: 'L-1' },
    { parent: came, ware: lot, stock_location: shelf, origin: asked },
  );
  for (const [type, does, id] of [
    ['oil_orders', 'open', bought],
    ['oil_arrivals', 'mark_ready', came],
    ['oil_arrivals', 'receive_stock', came],
  ] as const)
    assert.equal(await papers.act(type, `action_${does}`, id), 'succeeded');
  const held = await order(SALES, shelf, [[lot, '1']], false);
  await act(
    ...(['a ware with numbers', SALES, 'action_open', held.id] as const),
    `${HELD}cannot hold numbered stock`,
  );
  const one = await order(CALLS, shelf, [[lot, '4']]);
  const [id_] = one.lines as [string];
  const which = `${SAID}Choose which numbers`;
  await take('no number', CALLS, one.id, which);
  const say = (more: Values = {}) => [{ lineId: id_, quantity: '1', ...more }];
  await take('no number, said how many', CALLS, one.id, which, say());
  await take(
    ...(['one that is not there', CALLS, one.id] as const),
    `${SAID}is not on hand`,
    say({ trackingNumber: 'L-9' }),
  );
  const numbered = await take(
    ...(['its number', CALLS, one.id, null] as const),
    say({ trackingNumber: 'L-1' }),
  );
  await desk.issue('its number', CALLS, numbered, null);

  // Who may write a slip, and who may confirm one.
  const sold = await order(SALES, shelf, [[some, '2']]);
  await desk.may('Stray packer', SALES, 'lines_stock_draft_take', sold.id);
  await desk.may('Packer', SALES, 'lines_stock_draft_take', sold.id);
  const [slip] = await papers.linking(slipOf(SALES), 'wick_sales', sold.id);
  await desk.may('Stray carrier', slipOf(SALES), 'take', slip!);
  await desk.may('Carrier', slipOf(SALES), 'take', slip!);

  // No calendar.
  const at = async () => {
    const { id } = await order(CALLS, shelf, [[some, '1']]);
    return { id, slip: await take('all there', CALLS, id, null) };
  };
  const [first, second, third] = [await at(), await at(), await at()];
  for (const { slip } of [second, third])
    await desk.issue('all there', CALLS, slip, null);
  const home = await desk.back('all there', CALLS, second.slip, null);
  const next = await order(CALLS, shelf, [[some, '1']]);
  await books.noCalendar();
  const undeclared = 'INVENTORY_TENANT_CALENDAR_UNDECLARED';
  await take('no calendar', CALLS, next.id, undeclared);
  await desk.back('no calendar', CALLS, third.slip, undeclared);
  const unavailable = 'Company calendar unavailable';
  await desk.issue('no calendar', CALLS, first.slip, unavailable);
  await desk.put('no calendar', CALLS, home, unavailable);
};

/** The button that drafts the credit for what came back. */
const credited = async (desk: Desk) => {
  const { make, act, take, papers, driver, met, books } = desk;
  const { full, ware, goods, seller, shelf } = await shop(desk);
  const some = await full('P1', 4);
  const DEALS = 'wick_deals';
  const went = async (...given: Parameters<typeof make>) => {
    const { recordId, said } = await make(...given);
    assert.equal(said, 'succeeded', given[0]);
    return recordId;
  };
  const buyer = await went('wick_buyer', { name: 'Wicks & Co' }, {});
  const deal = await went(
    DEALS,
    { name: 'A deal', currency: 'CAD' },
    { shelf, customer: buyer },
  );
  await went(
    `${DEALS}_lines`,
    { line_number: '1', note: 'Wicks', asked: '4', amount: '20' },
    { parent: deal, ware: some },
  );
  await act('all there', DEALS, 'action_open', deal, null);
  /** One press of a button on the deal, and what it made. */
  const button = async (
    what: string,
    makes: 'deal_bills' | 'deal_credits',
    code: string | null,
    who: Run = driver.owner(),
  ) => {
    const before = await papers.all(makes);
    const { revision } = await driver.at.world.read(`custom_${DEALS}`, deal);
    const does = operation(`${DEALS}_${makes}_generate`);
    met(
      what,
      does,
      await driver.invoke(
        who,
        does,
        { recordId: deal, expectedRevision: revision },
        false,
      ),
      code,
    );
    return (await papers.all(makes)).find((id) => !before.includes(id)) ?? '';
  };
  const said = (words: string) => `SEMANTIC_OPERATION_INPUT_INVALID|${words}`;
  const slip = await take('all there', DEALS, deal, null);
  await desk.issue('all there', DEALS, slip, null);
  await button('nothing is back', 'deal_credits', said('No confirmed return'));
  const [line] = (await papers.linesOf(slipOf(DEALS), slip)) as [string];
  const home = async (quantity: string) => {
    const one = await desk.back(quantity, DEALS, slip, null, {
      ...{ sendAgain: false, quantities: [{ lineId: line, quantity }] },
    });
    await desk.put(quantity, DEALS, one, null);
  };
  await home('2');
  await button('not billed', 'deal_credits', said('nothing was billed'));
  const bill = await button('all there', 'deal_bills', null);
  await button('billed on a draft', 'deal_credits', said('still a draft'));
  await act('its day', 'deal_bills', 'update', bill, null, {
    document_date: day(0),
  });
  await act('all there', 'deal_bills', 'action_issue', bill, null);
  const who = (role: string) =>
    [
      ...([`by a ${role}`, 'deal_credits'] as const),
      ...([null, desk.who(role)] as const),
    ] as const;
  const [what, makes, , blind] = who('Billless clerk');
  await button(what, makes, said('right to read the invoice'), blind);
  const credit = await button(...who('Handless clerk'));
  await button('one is a draft', 'deal_credits', said('open draft credit'));
  const [back] = (await papers.linesOf('deal_credits', credit)) as [string];
  for (const [quantity, code] of [
    ['0', said('cannot be below zero, or zero')],
    ['3', said('only 2 came back')],
    ['2', null],
  ] as const) {
    await act(quantity, 'deal_credits_lines', 'update', back, null, {
      quantity,
    });
    await act(quantity, 'deal_credits', 'action_issue', credit, code);
  }
  await button(
    'all is credited',
    'deal_credits',
    said('nothing left to credit'),
  );
  // Of two slips that wait, the one that is written later went first: at a cost
  // that stands since, the other has to be written anew; and so what comes back.
  const next = async () => {
    const one = await went(
      DEALS,
      { name: 'A deal', currency: 'CAD' },
      { shelf, customer: buyer },
    );
    await went(
      `${DEALS}_lines`,
      { line_number: '1', note: 'Wicks', asked: '1', amount: '5' },
      { parent: one, ware: some },
    );
    await act('all there', DEALS, 'action_open', one, null);
    return take('all there', DEALS, one, null);
  };
  const order = 'INVENTORY_DOCUMENT_COST_ORDER';
  const [early, late] = [await next(), await next()];
  await desk.issue('all there', DEALS, late, null);
  await desk.issue('one written later went', DEALS, early, order);
  await act('it is discarded', slipOf(DEALS), 'action_discard', early, null);
  const waits = await desk.back('all of it', DEALS, late, null, {
    sendAgain: true,
  });
  await desk.issue('all there', DEALS, await next(), null);
  await desk.put('others went since', DEALS, waits, order);
  await act('it is discarded', backOf(DEALS), 'action_discard', waits, null);

  // Outside the books nothing waits for a credit: so nothing comes in again.
  const came = await goods.came(seller, await ware('P2'), day(3));
  let from: string = came.arrival;
  let line_: string = came.came;
  for (const [type, code] of [
    ['oil_returned', null],
    ['oil_again', 'INVENTORY_DOCUMENT_RETURN_QUANTITY'],
  ] as const) {
    const one = await goods.back(type, from, `${day(1)}T10:00`, [
      [line_, came.asked, '1'],
    ]);
    assert.equal(
      await papers.act(type, 'action_mark_ready', one.id),
      'succeeded',
    );
    await act(
      'stock outside the books',
      type,
      'action_move_goods',
      one.id,
      code,
    );
    from = one.id;
    line_ = one.lines[0]!;
  }
  await home('1');
  await books.noCalendar();
  await button(
    ...(['no calendar', 'deal_credits'] as const),
    'SEMANTIC_OPERATION_EXECUTION_FAILED',
  );
};

/** The press that makes draft orders out of the list of what is short, with the
 * pool of the application itself. */
async function orderer(desk: Desk) {
  const { driver, papers } = desk;
  const { ware, shelf } = await shop(desk);
  const { entry, queryGateway, operationGateway, operationMediation } =
    driver.at.runtime;
  const { pool } = (entry as unknown as { loader: { pool: Pool } }).loader;
  const orders = buyingOrders(
    ...([pool, queryGateway, operationGateway, operationMediation] as const),
  );
  const some = await ware('P1');
  const from = await papers.common('party' as never, {
    ...{ number: 'S-1', name: 'Wicks & Co', contact_summary: 'By phone' },
  });
  const items = [{ itemId: some, unit: 'ea' }];
  return {
    mark: () =>
      driver.owner()(async (view) => {
        const answer = await orders.read(view, COMPANY, items);
        assert.ok(answer !== 'withheld');
        return answer.facts.get(some)!.mark;
      }),
    /** One draft for three of the ware, by somebody who read the list so. */
    press: (seen: string, who: Run = driver.owner()): Promise<string> =>
      who((view) =>
        commitConfirmedSteps(
          pool,
          trustedContextForRequestRuntimeView(view),
          randomUUID(),
          () =>
            orders.make(view, COMPANY, randomUUID(), new Map([[some, seen]]), [
              {
                ...{ supplierId: from, name: 'Wicks', currency: null },
                ...{ placeId: shelf, expected: null },
                lines: [
                  {
                    ...{ itemId: some, item: 'A ware', unit: 'ea' },
                    ...{ quantity: '3', price: '2', expected: null },
                  },
                ],
              },
            ]),
        ),
      ).then(
        ({ status }) => (status === 'made' ? 'succeeded' : status),
        (error: Error) => error.message,
      ),
  };
}
const ORDERS = `orders into ${entity('wick_buys')}`;
const listed = async (desk: Desk) => {
  const { met, papers } = desk;
  const { mark, press } = await orderer(desk);
  const first = await mark();
  met('all there', ORDERS, await press(first), null);
  met('ordered since it was read', ORDERS, await press(first), 'changed');
  met('read again', ORDERS, await press(await mark()), null);
  // Whoever may not make both, or read both, makes none.
  const { by } = checkConfig(listDesign()).can.find(
    ({ act }) => act.actId === ORDERS,
  )!;
  for (const [role, may] of [
    ['Buyer', true],
    ['Lineless buyer', false],
    ['Mechanic/Driver', false],
  ] as const) {
    const before = (await papers.all('wick_buys')).length;
    const said = await press(await mark(), desk.who(role));
    desk.told(`${role}: ${said}`);
    assert.equal(said === 'succeeded', may, role);
    assert.equal(by.includes(`somebody with the role “${role}”`), may, role);
    assert.equal((await papers.all('wick_buys')).length - before, may ? 1 : 0);
  }
};
/** An order that needs what the list does not put in: none is made. */
const listless = async (desk: Desk) => {
  const { mark, press } = await orderer(desk);
  assert.match(await press(await mark()), /required .* is missing/u);
  const [found] = checkConfig(listDesign(true)).findings.filter(
    ({ subject }) => subject === ORDERS,
  );
  assert.equal(found?.answer, 'doesNotHold');
  assert.match(found.story, /“Asked by” has to be filled in/u);
};

describe('what lines that take stock state is what the application does', () => {
  at('Lines that hold and take', taken);
  at('Lines that only take', called);
  at('Lines that wait', waited);
  at('Numbers, rights and a calendar', others);
  at('A credit for what came back', credited, dealsDesign);
  at('Orders from a list', listed, listDesign);
  at('A list that lacks a must', listless, () => listDesign(true));
});

/** CHECK-JOIN-2: a slip begins where the button that writes it leaves it, so the
 * check can give a way for each act of it. Each goes. */
const everyWay =
  (...types: readonly string[]) =>
  async (desk: Desk) => {
    const { shelf, full } = await shop(desk);
    const report = checkConfig(desk.design, {
      companies: [
        {
          name: 'north',
          settings: { [STOCK_SETTING]: STOCK_OUTSIDE, books: 'notBegun' },
          setUp: [CALENDAR.id],
        },
      ],
    });
    const ways = types.flatMap((type) =>
      ['', '_lines', '_lines_stock_slip', '_lines_stock_return'].flatMap(
        (one) => {
          assert.equal(report.types.get(entity(type + one)), 'holds');
          return report.ways.get(entity(type + one)) ?? [];
        },
      ),
    );
    const no: string[] = [];
    let wares = 0;
    for (const way of ways) {
      const said = await pressWay(
        ...([desk.world, desk.driver, way] as const),
        async ({ act, yes, entityId }, recordId, who) => {
          // What comes back is asked beside the button, where a type asks it.
          if (act.actId.includes('_stock_draft_'))
            return desk.driver.invoke(
              who,
              act.actId,
              {
                recordId,
                ...(act.actId ===
                operation(`${WAITS}_lines_stock_draft_put_back`)
                  ? { sendAgain: true }
                  : {}),
              },
              false,
            );
          if (!yes || act.to === undefined) return undefined;
          // Somebody else says yes first.
          const type = entityId.split('custom_')[1]!;
          const does = act.actId.split(`custom_${type}_`)[1]!;
          const said = await desk.papers.yes(
            type,
            does.replace('action_', ''),
            recordId,
          );
          return said === 'decided'
            ? desk.papers.act(type, does, recordId)
            : said;
        },
        async ({ entityId }) =>
          entityId === id('entity.location')
            ? shelf
            : entityId === id('entity.item')
              ? full(`W${String((wares += 1))}`, 9)
              : undefined,
      );
      if (said) no.push(`${sayWay(way)}\n    ${said}`);
    }
    desk.told(
      `${String(ways.length)} ways, ${String(ways.flat().length)} steps, ${String(no.length)} refused`,
    );
    assert.deepEqual(no, []);
  };
at('every way of an order that holds, and its slips', everyWay(SALES));
at('every way of one that holds nothing', everyWay(CALLS));
at('every way of one that waits, and comes back in parts', everyWay(WAITS));
