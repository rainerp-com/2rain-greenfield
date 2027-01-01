/**
 * SAY-2-CURE: the designs of the independent read, and what the list of guards
 * found beside them, pressed on PostgreSQL at the gateway by the people they name.
 * What was refused in silence is refused by a code that its act states now, and each
 * has its right twin: with the way out that is stated it goes. By hand.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe } from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { STOCK_SETTING } from '../../packages/canonical-model/src/config-blocks-goods.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import { COMPANY } from '../agent/agent-world.js';
import { operation } from '../helpers/config-made-up.js';
import { chooseStock } from '../helpers/config-stock-chosen.js';
import { DESIGNS } from '../helpers/config-taken-reader.js';
import {
  at,
  backOf,
  day,
  option,
  SAID,
  shop,
  slipOf,
  type Desk,
} from '../helpers/config-taken-world.js';
import { openDailyStock } from '../helpers/daily-stock-world.js';

const REPAIRS = 'kite_repairs';
const SALES = 'kite_sales';
const BUILDS = 'kite_builds';
const OUTSIDE = {
  companies: [
    {
      name: 'north',
      settings: { [STOCK_SETTING]: 'no', books: 'notBegun' },
      setUp: [CALENDAR.id],
    },
  ],
};
const REFUSED = 'INVENTORY_STOCK_ACCOUNTING_REFUSED|';

/** What the pages of stock write, straight into their tables. */
const keptBy = ({ books }: Desk) => {
  const anyhow = (sql: string, values: readonly unknown[]) =>
    books.trusted(
      ['SET LOCAL session_replication_role = replica', []],
      [sql, values],
    );
  return {
    holdPlace: (place: string) =>
      anyhow(
        `INSERT INTO platform.stock_holds(tenant_id,environment_id,company_id,place_id,to_supplier,reason,principal_id,request_key)
         VALUES (:scope,$1,$2,false,'Cracked seals',gen_random_uuid(),$3)`,
        [COMPANY, place, randomUUID()],
      ),
    holdLot: (ware: string, lot: string) =>
      anyhow(
        `INSERT INTO platform.stock_holds(tenant_id,environment_id,company_id,item_id,lot,to_supplier,reason,principal_id,request_key)
         VALUES (:scope,$1,$2,$3,false,'Cracked seals',gen_random_uuid(),$4)`,
        [COMPANY, ware, lot, randomUUID()],
      ),
    release: () =>
      anyhow(
        `INSERT INTO platform.stock_hold_releases(tenant_id,environment_id,hold_id,reason,principal_id,request_key)
         SELECT tenant_id,environment_id,hold_id,'It is good',gen_random_uuid(),$1 FROM platform.stock_holds h
           WHERE NOT EXISTS (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=h.hold_id)`,
        [randomUUID()],
      ),
    /** The lots of this ware have a day, and this one of it is over. */
    pastItsDay: async (ware: string, lot: string) => {
      await anyhow(
        `INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,state,from_day,door,principal_id,changed_at)
         VALUES (:scope,$1,'northstar.stock:part.expiry',$2,'begun','-infinity','owner',gen_random_uuid(),clock_timestamp())`,
        [COMPANY, ware],
      );
      await anyhow(
        `INSERT INTO platform.stock_lot_dates(tenant_id,environment_id,company_id,item_id,principal_id,lot,expires_on)
         VALUES (:scope,$1,$2,gen_random_uuid(),$3,'2020-01-31')`,
        [COMPANY, ware, lot],
      );
    },
  };
};
/** Two of a ware come in under this lot. */
async function lotCame(
  desk: Desk,
  seller: string,
  place: string,
  ware: string,
  lot: string,
) {
  const { make, papers } = desk;
  const went = async (...given: Parameters<typeof make>) => {
    const { recordId, said } = await make(...given);
    assert.equal(said, 'succeeded', given[0]);
    return recordId;
  };
  const line = { line_number: '1', description: 'Oil', unit: 'ea' };
  const head = { name: 'Oil', currency: 'CAD' };
  const order = await went('oil_orders', head, { seller, location: place });
  const asked = await went(
    'oil_orders_lines',
    { ...line, asked: '10', unit_price: '3' },
    { parent: order, ware },
  );
  const arrival = await went(
    'oil_arrivals',
    {
      ...head,
      received_at: {
        schemaVersion: 'northstar.date-time-value/v1',
        civil: `${day(3)}T09:00`,
      },
    },
    { order, location: place },
  );
  await went(
    'oil_arrivals_lines',
    { ...line, arrived: '2', unit_cost: '3', lot_or_serial: lot },
    { parent: arrival, ware, stock_location: place, origin: asked },
  );
  for (const [type, does, one] of [
    ['oil_orders', 'open', order],
    ['oil_arrivals', 'mark_ready', arrival],
    ['oil_arrivals', 'receive_stock', arrival],
  ] as const)
    assert.equal(await papers.act(type, `action_${does}`, one), 'succeeded');
}

/** B3: goods that lie there, and are not free. */
const notFree = async (desk: Desk) => {
  const { order, take, act, books, driver } = desk;
  const { full, ware, place, seller, shelf } = await shop(desk);
  const kept = keptBy(desk);
  const some = await full('K1', 3);
  // Six lie there, and five are held for a repair.
  const repair = await order(REPAIRS, shelf, [[some, '5']]);
  const sale = await order(SALES, shelf, [[some, '3']]);
  const slip = await take('three', SALES, sale.id, null);
  await desk.issue(
    'held for a repair',
    SALES,
    slip,
    'FULFILLMENT_RESERVATION_SHORTAGE',
  );
  // The way out: the repair lets go.
  await act('it lets go', REPAIRS, 'action_change', repair.id, null);
  await desk.issue('let go', SALES, slip, null);

  // The place is held back, and let go.
  const cellar = await place('W2');
  assert.ok(cellar);
  const next = await order(SALES, shelf, [[some, '1']]);
  const held = await take('one', SALES, next.id, null);
  await kept.holdPlace(shelf);
  await desk.issue(
    'the place is held',
    SALES,
    held,
    'INVENTORY_STOCK_HELD|Everything',
  );
  const wants = await order(REPAIRS, shelf, [[some, '1']], false);
  await act(
    ...(['the place is held', REPAIRS, 'action_open', wants.id] as const),
    'LINE_STOCK_HOLD_REFUSED|is free at this location',
  );
  await kept.release();
  await desk.issue('released', SALES, held, null);

  // A lot: held back, and past its day.
  await books.trackNumbers();
  const { rows } = await driver.at.pool.query<{ t: string; e: string }>(
    'SELECT tenant_id::text AS t,environment_id::text AS e FROM platform.active_release_pointers LIMIT 1',
  );
  await openDailyStock(
    driver.at.pool,
    { tenantId: rows[0]!.t, environmentId: rows[0]!.e },
    ['lotExpiry', 'stockHold'],
  );
  const lots = await ware('L1', { tracking: option('item_tracking_batch') });
  await lotCame(desk, seller, shelf, lots, 'L-1');
  await lotCame(desk, seller, shelf, lots, 'L-2');
  const takeLot = async (lot: string) => {
    const one = await order(SALES, shelf, [[lots, '1']]);
    return take(lot, SALES, one.id, null, [
      { lineId: one.lines[0]!, quantity: '1', trackingNumber: lot },
    ]);
  };
  const first = await takeLot('L-1');
  await kept.holdLot(lots, 'L-1');
  await desk.issue(
    'the lot is held',
    SALES,
    first,
    'INVENTORY_STOCK_HELD|Number L-1',
  );
  await desk.issue('another lot', SALES, await takeLot('L-2'), null);
  await kept.release();
  await kept.pastItsDay(lots, 'L-1');
  await desk.issue('past its day', SALES, first, 'INVENTORY_LOT_EXPIRED');
};

/** B1: who may see what goods cost. `goes`: whether the bench may. */
const seesCosts = (name: string, goes: boolean) => async (desk: Desk) => {
  const { order, driver, papers } = desk;
  const { full, shelf } = await shop(desk);
  const some = await full('K1', 2);
  const one = await order(BUILDS, shelf, [[some, '1']]);
  const slip = await desk.take('one', BUILDS, one.id, null);
  const press = async (type: string, does: string, recordId: string) => {
    const { revision } = await driver.at.world.read(`custom_${type}`, recordId);
    return driver
      .invoke(
        desk.who('Bench'),
        operation(`${type}_${does}`),
        { recordId, expectedRevision: revision },
        false,
      )
      .catch(
        (error: Error & { details?: object }) =>
          `${error.message} ${JSON.stringify(error.details)}`,
      );
  };
  const { can } = checkConfig(DESIGNS[name]!(), OUTSIDE);
  for (const [type, does] of [
    [slipOf(BUILDS), 'take'],
    [backOf(BUILDS), 'put_back'],
  ] as const) {
    const recordId =
      does === 'take' ? slip : await desk.back('all of it', BUILDS, slip, null);
    const said = await press(type, does, recordId);
    desk.told(`Bench, ${name}, ${does}: ${said}`);
    const may = can
      .find(({ act }) => act.actId === operation(`${type}_${does}`))!
      .by.includes('somebody with the role “Bench”');
    assert.deepEqual([said === 'succeeded', may], [goes, goes], said);
    if (goes) continue;
    // The owner sees it.
    assert.equal(await papers.act(type, does, recordId), 'succeeded');
  }
};

/** B2: a check of the company on what is asked. */
const held = (asked: string, goes: boolean) => async (desk: Desk) => {
  const { make, papers, take } = desk;
  const { full, shelf } = await shop(desk);
  const some = await full('K1', 2);
  const { recordId } = await make(REPAIRS, { name: 'A' }, { shelf });
  const line = (value: string) =>
    make(
      `${REPAIRS}_lines`,
      { line_number: '1', asked: value },
      { parent: recordId, ware: some },
    );
  const { said } = await line(goes ? '-1' : '1');
  assert.notEqual(said, 'succeeded');
  assert.equal((await line(asked)).said, 'succeeded');
  assert.equal(await papers.act(REPAIRS, 'action_open', recordId), 'succeeded');
  const slip = await take(
    ...(['what it asks', REPAIRS, recordId] as const),
    goes ? null : `${SAID}Nothing on this record is left`,
  );
  if (goes) await desk.issue('what it asks', REPAIRS, slip, null);
};

/** S1, and what the list found beside it: stock in the books. */
const inTheBooks = async (desk: Desk) => {
  const { order, books, act, papers } = desk;
  const { ware, goods, seller, shelf } = await shop(desk);
  await books.start(day(5));
  await books.home('CAD');
  for (const [kind, code] of [
    ['inventory_asset', '1200'],
    ['accrued_liability', '2100'],
    ['cost_of_sales', '5000'],
  ] as const)
    await books.account(kind, code);
  for (const [label, cost] of [
    ['Receive stock (Oil arrivals)', false],
    ['Send goods back (Oil returned)', false],
    ['Take goods in again (Oil again)', false],
    ['Take from stock (Kite builds lines slip)', true],
    ['Put back in stock (Kite builds lines return)', true],
  ] as const)
    assert.equal(await chooseStock(desk, label, { cost }), 'succeeded', label);
  const active = (code: string, on: boolean) =>
    books.trusted([
      `UPDATE platform.ledger_accounts SET active=$3
        WHERE (tenant_id,environment_id)=(:scope) AND company_id=$1 AND account_code=$2`,
      [COMPANY, code, on],
    ]);
  const slipFor = async (one: string) => {
    const build = await order(BUILDS, shelf, [[one, '1']]);
    return desk.take('one', BUILDS, build.id, null);
  };
  // Two in, two builds; the account of the first is switched off since.
  const [some, other] = [await ware('K1'), await ware('K2')];
  await goods.came(seller, some, day(3));
  await goods.came(seller, other, day(3));
  const [first, second, third] = [
    ...[await slipFor(some), await slipFor(some), await slipFor(other)],
  ] as [string, string, string];
  await active('5000', false);
  await desk.issue('it waits for its account', BUILDS, first, null);
  await desk.issue('an earlier slip waits', BUILDS, second, REFUSED);
  // What went with a slip that waits cannot come back.
  const home = await desk.back('all of it', BUILDS, first, null, {
    sendAgain: true,
  });
  await desk.put('its slip waits', BUILDS, home, REFUSED);
  await active('5000', true);
  // The way out keeps the next ware from waiting; what waits already stays.
  await desk.issue('in use again, another ware', BUILDS, third, null);
  await desk.issue('in use again, it waits still', BUILDS, second, REFUSED);

  // An arrival of nothing, or at less than nothing.
  const zero = await goods.came(seller, await ware('K3'), day(3), false);
  const says = async (what: string, values: Record<string, string>) => {
    assert.equal(
      await papers.act('oil_arrivals', 'action_reopen', zero.arrival),
      'succeeded',
    );
    const said = await papers.act(
      ...(['oil_arrivals_lines', 'update', zero.came, values] as const),
    );
    desk.told(`${what}, typed: ${said}`);
    if (said !== 'succeeded') return false;
    const ready = await papers.act(
      ...(['oil_arrivals', 'action_mark_ready', zero.arrival] as const),
    );
    desk.told(`${what}, ready: ${ready}`);
    return ready === 'succeeded';
  };
  if (await says('at less than nothing', { unit_cost: '-1' }))
    await act(
      ...(['at less than nothing', 'oil_arrivals'] as const),
      ...(['action_receive_stock', zero.arrival] as const),
      'INVENTORY_POSTING_INPUT_INVALID',
    );

  // Goods that go back: closed books, and an account that is used no more.
  const came = await goods.came(seller, await ware('K4'), day(3));
  const gone = await goods.back(
    'oil_returned',
    came.arrival,
    `${day(1)}T10:00`,
    [[came.came, came.asked, '1']],
  );
  assert.equal(
    await papers.act('oil_returned', 'action_mark_ready', gone.id),
    'succeeded',
  );
  const send = (what: string, code: string | null) =>
    act(what, 'oil_returned', 'action_move_goods', gone.id, code);
  await active('2100', false);
  await send('an account is used no more', REFUSED);
  await active('2100', true);
  await books.close(day(1));
  await send('closed books', REFUSED);
};

describe('what the read found left out is stated as the application does it', () => {
  at('R1 goods that are not free', notFree, DESIGNS.R1);
  at('R2 stock in the books', inTheBooks, DESIGNS.R2);
  at('W1 who may see costs', seesCosts('W1', false), DESIGNS.W1);
  for (const twin of ['W1, with the tick', 'W1, who sees it'])
    at(twin, seesCosts(twin, true), DESIGNS[twin]);
  at('W2 a minus', held('-1', false), DESIGNS.W2);
  at('W2, above nothing', held('1', true), DESIGNS['W2, above nothing']);
});
