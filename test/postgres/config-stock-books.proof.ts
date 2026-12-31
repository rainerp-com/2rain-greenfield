/**
 * SAY-2: the acts of stock in a company that keeps its stock in the books,
 * pressed: goods in, goods back to whoever sold them, in again, out of stock and
 * back. With everything there each goes; without each thing it is stated to need
 * it is refused, by the code that is stated. By hand, on made-up types.
 */
import assert from 'node:assert/strict';
import { describe } from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { stockActOn } from '../../packages/canonical-model/src/config-blocks-stock-books.js';
import { STOCK_SETTING } from '../../packages/canonical-model/src/config-blocks-goods.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import { COMPANY } from '../agent/agent-world.js';
import { operation } from '../helpers/config-made-up.js';
import { dealsDesign, takenDesign } from '../helpers/config-taken.js';
import {
  at,
  CALLS,
  day,
  shop,
  slipOf,
  type Desk,
  type Values,
} from '../helpers/config-taken-world.js';

const SETUP = 'northstar.app:operation.bookkeeping_stock_setup';
/** The page “Choose the accounts of stock”: an act by its words there. */
async function choose(
  { driver }: Desk,
  act: string,
  { cost = false } = {},
): Promise<string> {
  const typed = {
    ...{ operationId: act, inventoryAccount: '1200' },
    ...{ clearingAccount: '2100', permanent: 'yes' },
    costOfSalesAccount: cost ? '5000' : '',
  };
  const steps = [
    {
      operation: { targetId: SETUP },
      bindings: Object.keys(typed).map((name) => ({
        path: ['arguments', name],
        value: { source: 'input', inputId: name },
      })),
    },
  ];
  const { runtime, world } = driver.at;
  const shown = await driver.owner()((view) =>
    runtime.taskInputReview.review(view, { steps } as never, COMPANY, typed),
  );
  if (shown?.kind !== 'reviewed') return JSON.stringify(shown);
  const { revision } = await world.read('legal_entity', COMPANY);
  return driver.invoke(
    driver.owner(),
    SETUP,
    {
      ...{ recordId: COMPANY, expectedRevision: revision },
      arguments: { ...typed, ...(shown as { inputs: Values }).inputs },
    },
    false,
  );
}
const OFF = 'INVENTORY_STOCK_ACTION_NOT_ENABLED';
const REFUSED = 'INVENTORY_STOCK_ACCOUNTING_REFUSED|';
const BACK = 'INVENTORY_DOCUMENT_RETURN_QUANTITY|';
const [DEALS, IN, OUT, AGAIN] = [
  ...['wick_deals', 'oil_arrivals', 'oil_returned', 'oil_again'],
] as [string, string, string, string];
const RECEIVE = 'Receive stock (Oil arrivals)';

/** The books begin, and the accounts that stock is booked on are there. */
async function begun(desk: Desk, first: string) {
  const { books } = desk;
  const account = async (...given: Parameters<typeof books.account>) =>
    void (await books.account(...given));
  assert.match(await choose(desk, RECEIVE), /No active Inventory asset/u);
  await books.start(first);
  await books.home('CAD');
  await account('inventory_asset', '1200');
  await account('accrued_liability', '2100');
  await account('cost_of_sales', '5000');
  await account('payable');
  await account('expense');
}

const booked = async (desk: Desk) => {
  const { act, make, papers, take, books } = desk;
  const { ware, goods, seller, shelf } = await shop(desk);
  await begun(desk, day(5));
  const design = dealsDesign();
  const on: string[] = [];
  /** Whether the check lets it go, with what is switched on so far. */
  const goes = (type: string, does: string) =>
    !checkConfig(design, {
      companies: [
        {
          name: 'north',
          settings: { [STOCK_SETTING]: 'yes', books: 'begun' },
          setUp: [CALENDAR.id, ...on.map(stockActOn)],
        },
      ],
    }).findings.some(
      ({ subject, answer }) =>
        subject === operation(`${type}_${does}`) && answer === 'doesNotHold',
    );
  /** Refused until it is switched on, and it goes from then on. */
  const switched = async (
    type: string,
    does: string,
    label: string,
    id: string,
    more: { cost?: boolean } = {},
  ) => {
    assert.ok(!goes(type, does), label);
    await act('not switched on', type, does, id, OFF);
    assert.equal(await choose(desk, label, more), 'succeeded', label);
    on.push(operation(`${type}_${does}`));
    assert.ok(goes(type, does), label);
    await act('switched on', type, does, id, null);
  };
  const went = async (...given: Parameters<typeof make>) => {
    const { recordId, said } = await make(...given);
    assert.equal(said, 'succeeded', given[0]);
    return recordId;
  };
  /** Two of a ware come in, ready to be received. */
  const came = async (one: string, on_: string, currency = 'CAD') => {
    const line = { line_number: '1', description: 'Oil', unit: 'ea' };
    const order = await went(
      'oil_orders',
      { name: 'Oil', currency },
      { seller, location: shelf },
    );
    const asked = await went(
      'oil_orders_lines',
      { ...line, asked: '10', unit_price: '3' },
      { parent: order, ware: one },
    );
    const arrival = await went(
      IN,
      {
        ...{ name: 'Oil', currency },
        received_at: {
          schemaVersion: 'northstar.date-time-value/v1',
          civil: `${on_}T09:00`,
        },
      },
      { order, location: shelf },
    );
    const lines = await went(
      `${IN}_lines`,
      { ...line, arrived: '2', unit_cost: '3' },
      { parent: arrival, ware: one, stock_location: shelf, origin: asked },
    );
    for (const [type, does, id] of [
      ['oil_orders', 'open', order],
      [IN, 'mark_ready', arrival],
    ] as const)
      assert.equal(await papers.act(type, `action_${does}`, id), 'succeeded');
    return { ware: one, asked, arrival, came: lines };
  };
  const RECEIVES = 'action_receive_stock';
  // The accounts are chosen with the first act, whichever that is.
  assert.equal(
    await choose(desk, 'Put back in stock (Wick deals lines return)', {
      cost: true,
    }),
    'succeeded',
  );
  on.push(operation('wick_deals_lines_stock_return_put_back'));
  const some = await came(await ware('P1'), day(3));
  await switched(IN, RECEIVES, RECEIVE, some.arrival);
  for (const [what, when, currency, code] of [
    ['another currency', day(3), 'USD', `${REFUSED}kept in CAD`],
    ['before the books', day(6), 'CAD', 'INVENTORY_POSTING_STORAGE_REJECTED'],
  ] as const) {
    const one = await came(await ware(what), when, currency);
    await act(what, IN, RECEIVES, one.arrival, code);
  }

  // Out of stock, and back.
  const buyer = await went('wick_buyer', { name: 'Wicks & Co' }, {});
  const slip = async (one: string) => {
    const deal = await went(
      DEALS,
      { name: 'A deal', currency: 'CAD' },
      { shelf, customer: buyer },
    );
    await went(
      `${DEALS}_lines`,
      { line_number: '1', note: 'Wicks', asked: '1', amount: '20' },
      { parent: deal, ware: one },
    );
    await act('all there', DEALS, 'action_open', deal, null);
    return take('all there', DEALS, deal, null);
  };
  const first = await slip(some.ware);
  const takes = 'Take from stock (Wick deals lines slip)';
  await switched(slipOf(DEALS), 'take', takes, first, { cost: true });
  const home = await desk.back('all of it', DEALS, first, null, {
    sendAgain: true,
  });
  await desk.put('all there', DEALS, home, null);

  // Back to whoever sold them, and in again: only what was billed.
  const moment = (back: number, time: string) => `${day(back)}T${time}`;
  const move = async (
    type: 'oil_returned' | 'oil_again',
    from: string,
    when: string,
    ...rows: Parameters<typeof goods.back>[3]
  ) => {
    const one = await goods.back(type, from, when, rows);
    assert.equal(
      await papers.act(type, 'action_mark_ready', one.id),
      'succeeded',
    );
    return one;
  };
  const MOVES = 'action_move_goods';
  const loose = await came(await ware('P2'), day(3));
  await act('all there', IN, RECEIVES, loose.arrival, null);
  const sent = await move(
    OUT as 'oil_returned',
    loose.arrival,
    moment(2, '10:00'),
    [...([loose.came, loose.asked, '1'] as const)],
  );
  await switched(OUT, MOVES, 'Send goods back (Oil returned)', sent.id);
  const never = await move(AGAIN as 'oil_again', sent.id, moment(1, '10:00'), [
    ...([sent.lines[0]!, loose.asked, '1'] as const),
  ]);
  await act('nobody had billed it', AGAIN, MOVES, never.id, BACK);

  const billed = await came(await ware('P3'), day(3));
  await act('all there', IN, RECEIVES, billed.arrival, null);
  const bill = await goods.bill(seller, day(2), billed);
  assert.equal(await papers.press('oil_bills', 'issue', bill), 'succeeded');
  const gone = await move(
    OUT as 'oil_returned',
    billed.arrival,
    moment(1, '10:00'),
    [...([billed.came, billed.asked, '2'] as const)],
  );
  const early = await move(AGAIN as 'oil_again', gone.id, moment(1, '11:00'), [
    ...([gone.lines[0]!, billed.asked, '1'] as const),
  ]);
  await act(
    ...(['it is not gone yet', AGAIN, MOVES, early.id] as const),
    'INVENTORY_DOCUMENT_UNAVAILABLE',
  );
  await act('billed, and all there', OUT, MOVES, gone.id, null);
  await switched(AGAIN, MOVES, 'Take goods in again (Oil again)', early.id);
  // One of nothing is refused by the count beside it already, at “Mark ready”.
  const more = await move(AGAIN as 'oil_again', gone.id, moment(1, '12:00'), [
    ...([gone.lines[0]!, billed.asked, '2'] as const),
  ]);
  await act(
    ...(['more than went', AGAIN, MOVES, more.id] as const),
    `${BACK}of this line is still waiting`,
  );
  assert.equal(await papers.act(AGAIN, 'action_reopen', more.id), 'succeeded');
  for (const [what, when, code] of [
    ['a day to come', moment(-2, '10:00'), 'INVENTORY_FORWARD_DATE_REFUSED'],
    ['before it went', moment(2, '10:00'), 'INVENTORY_DOCUMENT_COST_ORDER'],
  ] as const) {
    const one = await move(AGAIN as 'oil_again', gone.id, when, [
      ...([gone.lines[0]!, billed.asked, '1'] as const),
    ]);
    await act(what, AGAIN, MOVES, one.id, code);
    assert.equal(await papers.act(AGAIN, 'action_reopen', one.id), 'succeeded');
  }

  // Closed books refuse no arrival; its goods wait with it.
  await books.close(day(0));
  const shut = await came(await ware('P4'), day(1));
  await act('closed books', IN, RECEIVES, shut.arrival, null);
  const waits = await slip(shut.ware);
  await desk.issue('its arrival waits', DEALS, waits, REFUSED);
  const held = await move(
    OUT as 'oil_returned',
    shut.arrival,
    moment(0, '00:10'),
    [...([shut.came, shut.asked, '1'] as const)],
  );
  await act('its arrival waits', OUT, MOVES, held.id, `${REFUSED}still waits`);

  const last = await move(AGAIN as 'oil_again', gone.id, moment(0, '00:20'), [
    ...([gone.lines[0]!, billed.asked, '1'] as const),
  ]);
  await books.closeStock(new Date().toISOString());
  await act('a closed month', AGAIN, MOVES, last.id, 'INVENTORY_PERIOD_CLOSED');
  await books.noCalendar();
  await act(
    ...(['no calendar', AGAIN, MOVES, last.id] as const),
    'Company calendar unavailable',
  );
};

/** Lines that keep a quantity and no cost: in the books they never leave. */
const costless = async (desk: Desk) => {
  const { order, take } = desk;
  const { ware, shelf, goods, seller } = await shop(desk);
  await begun(desk, day(5));
  const label = 'Take from stock (Wick calls lines slip)';
  assert.match(await choose(desk, label), /Choose one of these stock actions/u);
  assert.equal(await choose(desk, RECEIVE), 'succeeded');
  const some = await ware('P1');
  await goods.came(seller, some, day(3));
  const one = await order(CALLS, shelf, [[some, '1']]);
  const slip = await take('the slip itself asks nothing', CALLS, one.id, null);
  await desk.issue('it keeps no cost', CALLS, slip, REFUSED);
};

describe('what acts of stock state for the books is what the application does', () => {
  at('Stock in the books', booked, dealsDesign);
  at('Stock in the books without cost', costless, takenDesign);
});
