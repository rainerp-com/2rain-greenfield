/**
 * SAY-2: what the engine of lines that take stock states, pressed. With
 * everything there an act goes; without each thing it is stated to need it is
 * refused, and by the code that the statement gives. By hand, on made-up orders
 * that no code names.
 */
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import {
  entity,
  field,
  id,
  operation,
  relation,
} from '../helpers/config-made-up.js';
import { booksOf, goodsOf, papersOf } from '../helpers/config-papers-world.js';
import { presses } from '../helpers/config-press.js';
import { takenDesign } from '../helpers/config-taken.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
  type Run,
} from '../helpers/config-world.js';

type Values = Record<string, ImmutableJsonValue>;
type Row = readonly [ware: string, asked: string, says?: Values];
const day = (back: number) =>
  new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
const [SALES, CALLS, WAITS] = ['wick_sales', 'wick_calls', 'wick_waits'];
const slipOf = (type: string) => `${type}_lines_stock_slip`;
const backOf = (type: string) => `${type}_lines_stock_return`;

const made = takenDesign();
/** Presses on orders, their slips and what comes back, by local names. */
function deskOf(
  world: ConfigWorld,
  { met, told }: { met: Met; told: (one: string) => void },
) {
  const driver = new ConfigDriver(world, made, checkConfig(made), true);
  const papers = papersOf(world, driver);
  const make = async (local: string, values: Values, links: Values) => {
    const named = (all: Values, of: typeof field) =>
      Object.fromEntries(
        Object.entries(all).map(([key, one]) => [of(`${local}_${key}`), one]),
      );
    return papers.create(
      operation(`${local}_create`),
      named(values, field),
      named(links, relation),
    );
  };
  /** What a press made of this type, and what was said to it. */
  const making = async (type: string, press: () => Promise<string>) => {
    const before = await papers.all(type);
    const said = await press();
    const one = (await papers.all(type)).find((id) => !before.includes(id));
    return { said, id: one ?? '' };
  };
  const draft = (does: string, input: Values, who: Run = driver.owner()) =>
    driver.invoke(who, operation(does), input, false);
  return {
    ...{ driver, make, met, told, books: booksOf(world) },
    papers: {
      ...papers,
      /** Those of a type that name this record. */
      linking: async (type: string, link: string, recordId: string) =>
        (
          await world.pool.query<{ id: string }>(
            `SELECT record_id::text AS id FROM north_star_module.${physicalNameFor('table', entity(type))}
              WHERE ${physicalNameFor('column', `${relation(`${type}_${link}`)}/target-record-id`)} = $1`,
            [recordId],
          )
        ).rows.map(({ id }) => id),
      yes: (type: string, does: string, recordId: string) =>
        presses(world, driver).yesOfMyOwn(
          type,
          `${type}_action_${does}`,
          recordId,
        ),
    },
    /** An order with these lines; opened where that is asked. */
    async order(
      type: string,
      place: string,
      rows: readonly Row[],
      open = type !== CALLS,
    ) {
      const { recordId, said } = await make(
        type,
        { name: 'An order' },
        type === CALLS ? {} : { shelf: place },
      );
      assert.equal(said, 'succeeded');
      const lines: string[] = [];
      for (const [at, [ware, asked, says = {}]] of rows.entries()) {
        const line = await make(
          `${type}_lines`,
          { line_number: String(at + 1), asked, ...says },
          {
            ...{ parent: recordId, ware },
            ...(type === CALLS ? { shelf: place } : {}),
          },
        );
        assert.equal(line.said, 'succeeded');
        lines.push(line.recordId);
      }
      if (open)
        assert.equal(
          await papers.act(type, 'action_open', recordId),
          'succeeded',
        );
      return { id: recordId, lines };
    },
    /** One act on a record, met or refused by a code that is stated. */
    async act(
      what: string,
      type: string,
      does: string,
      recordId: string,
      code: string | null,
      values?: Values,
    ) {
      met(
        what,
        operation(`${type}_${does}`),
        await papers.act(type, does, recordId, values),
        code,
      );
    },
    /** The button that writes a slip; the slip. */
    async take(
      what: string,
      type: string,
      recordId: string,
      code: string | null,
      quantities?: readonly Values[],
      who?: Run,
    ) {
      const does = `${type}_lines_stock_draft_take`;
      const { said, id: slip } = await making(slipOf(type), () =>
        draft(does, { recordId, ...(quantities && { quantities }) }, who),
      );
      met(what, operation(does), said, code);
      return slip;
    },
    /** And the one that writes what comes back; the return. */
    async back(
      what: string,
      type: string,
      recordId: string,
      code: string | null,
      more: Values = {},
    ) {
      const does = `${type}_lines_stock_draft_put_back`;
      const { said, id: one } = await making(backOf(type), () =>
        draft(does, { recordId, ...more }),
      );
      met(what, operation(does), said, code);
      return one;
    },
    issue(what: string, type: string, slip: string, code: string | null) {
      return this.act(what, slipOf(type), 'take', slip, code);
    },
    who: (role: string) =>
      world.people.get(`somebody with the role “${role}”`)!,
    /** Whether somebody with this role may; what is said to nobody is a no. */
    async may(role: string, type: string, does: string, recordId: string) {
      const { revision } = await world.world.read(`custom_${type}`, recordId);
      const said = await driver.invoke(
        this.who(role),
        operation(`${type}_${does}`),
        does.startsWith('lines_stock_draft')
          ? { recordId }
          : { recordId, expectedRevision: revision },
        false,
      );
      told(`${role}, ${type} ${does}: ${said}`);
      const by = checkConfig(made)
        .can.find(({ act }) => act.actId === operation(`${type}_${does}`))!
        .by.includes(`somebody with the role “${role}”`);
      assert.equal(said === 'succeeded', by, `${role} ${does}: ${said}`);
    },
    put(what: string, type: string, one: string, code: string | null) {
      return this.act(what, backOf(type), 'put_back', one, code);
    },
  };
}
type Met = (
  what: string,
  actId: string,
  said: string,
  code: string | null,
) => void;
type Desk = ReturnType<typeof deskOf>;

const at = (name: string, work: (desk: Desk) => Promise<void>) =>
  test(name, { timeout: 500_000 }, async (t) => {
    const { acts } = together(made);
    /** All that came out otherwise, told together. */
    const no: string[] = [];
    let pressed = 0;
    const met: Met = (what, actId, said, code) => {
      pressed += 1;
      t.diagnostic(`${actId.split('custom_')[1]!}, ${what}: ${said}`);
      const [stated, words = ''] = (code ?? '').split('|') as [string, string?];
      if (
        code === null
          ? said !== 'succeeded'
          : !said.includes(stated) || !said.includes(words)
      )
        no.push(`${actId}, ${what}: ${said}`);
      else if (
        code !== null &&
        !acts.get(actId)!.needs.some(({ refusal }) => refusal === stated)
      )
        no.push(`${actId}, ${what}: ${code} is stated by nobody`);
    };
    await withConfigWorld(
      `taken-${name.replaceAll(/\W+/gu, '-').toLowerCase()}`,
      made,
      hireRelease(made),
      (world) => work(deskOf(world, { met, told: (one) => t.diagnostic(one) })),
    );
    t.diagnostic(`${String(pressed)} presses`);
    assert.deepEqual(no, []);
  });

const SAID = 'LINE_STOCK_DRAFT_REFUSED|';
const HELD = 'LINE_STOCK_HOLD_REFUSED|';
const WAITING = 'LINE_STOCK_SLIP_WAITING';
const OUT = 'LINE_STOCK_PARTS_OUT';
const option = (one: string) => id(`option.${one}`);

/** Places, wares, and a seller whose goods come in. */
async function shop(desk: Desk) {
  const { papers } = desk;
  const place = (code: string, more: Values = {}) =>
    papers.common('location', {
      ...{ code, name: 'A place', type: option('warehouse') },
      ...more,
    });
  const ware = (sku: string, more: Values = {}) =>
    papers.common('item', { sku, name: 'A ware', base_unit: 'ea', ...more });
  const shelf = await place('W1');
  const goods = goodsOf(papers, shelf);
  const seller = await goods.seller();
  return {
    ...{ place, ware, shelf, goods, seller },
    /** So many of this ware come in; two at a time. */
    async full(sku: string, times: number) {
      const one = await ware(sku);
      for (let n = 0; n < times; n += 1) await goods.came(seller, one, day(3));
      return one;
    },
  };
}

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

describe('what lines that take stock state is what the application does', () => {
  at('Lines that hold and take', taken);
  at('Lines that only take', called);
  at('Lines that wait', waited);
  at('Numbers, rights and a calendar', others);
});
