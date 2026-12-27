/**
 * PROOF-2, SCENARIOS-MAKE.md: the scenarios of the workshop: what is built
 * goes into stock and into the fleet, hours belong to a task, parts are
 * ordered, held, taken and put back, and what a work order cost. Every
 * expected figure is the scenario's own; where the program gives another one,
 * the function returns it and its test says so.
 */
import { withRunningClocks } from '../../packages/canonical-model/src/time-totals.js';
import assert from 'node:assert/strict';

import {
  CART,
  JOB,
  OUTSIDE,
  PART,
  PRICE,
  SECTION,
  TASK,
  TYPES,
} from './proof2-make-build.js';
import { day, refused, type Workshop } from './proof2-make-world.js';
import { N } from './proof-names.js';
import { unitStockWorld } from './unit-stock-world.js';

const NONE = '0 / 0.00';
/** The live records of units, by their number. */
const fleetOf = async (w: Workshop) =>
  new Map(
    (await w.world.list(`${N}query.${CART}_list`)).map((unit) => [
      String(unit.values[`${N}field.${CART}_name`]),
      unit.recordId,
    ]),
  );
const list = async (w: Workshop, type: string) =>
  (await w.world.list(`${N}query.${type}_list`)).length;
/** The page of a work order from its money on. */
const moneyOf = async (w: Workshop, job: string) => {
  const page = await w.page(JOB, job);
  return page.slice(page.indexOf('Profit and loss'));
};
/** An amount agreed on a work order, billed to 100 % and issued. */
const billed = async (w: Workshop, job: string, agreed: string) => {
  const price = await w.create(
    PRICE,
    { line_number: '1', section: 'All', agreed },
    { parent: job },
  );
  const bill = (
    await w.press(`${JOB}_customer_invoices_generate`, {
      ...(await w.onRecord(JOB, job)),
      shares: [{ lineId: price, upTo: '100' }],
    })
  ).capabilityResult as { documentId: string };
  await w.edit(TYPES.invoice, bill.documentId, { document_date: day() });
  await w.posted(`${TYPES.invoice}_action_issue`, bill.documentId);
  return bill.documentId;
};

/** 2: two carts of 420.00, 131.00 and 102.00, and 6.5 hours at 38.00. */
async function twoCarts(w: Workshop) {
  const frame = await w.item('FRAME');
  const axle = await w.item('AXLE');
  const cart = await w.item('CART', {
    tracking: `${N}option.item_tracking_unit`,
  });
  await (
    await w.buy([
      [frame, '10', '140'],
      [axle, '10', '65.5'],
    ])
  ).receive();
  const net = await w.since();
  const job = await w.job(
    'Two carts',
    [
      [frame, '3'],
      [axle, '2'],
    ],
    { how_many: '2' },
    { makes: cart, rents_out_at: await w.outPlace() },
  );
  const slip = await w.take(job.id);
  await w.payRate(job.id, '38', day(40));
  await w.clocked(JOB, job.id, 390);
  await w.outside(job.id, '102');
  assert.deepEqual(
    [await w.shelf(frame), await w.shelf(axle)],
    ['7 / 980.00', '8 / 524.00'],
  );
  return { frame, axle, cart, job, slip, net };
}
/** The cost without labour, over both carts; then everything back. */
export async function cartsWithoutLabour(
  w: Workshop,
  /** What the accounts gained while the carts are built. */
  whileBuilding: (net: Readonly<Record<string, string>>) => void,
) {
  const { frame, axle, cart, job, slip, net } = await twoCarts(w);
  // The parts and the coating stand on the work order until it is finished.
  const building = await net();
  whileBuilding(building);
  assert.match(
    await moneyOf(w, job.id),
    /0 of 2 finished and in stock\. CAD 653\.00 of cost stands on this record/u,
  );
  // 41: a number is asked for, and one line at a time.
  assert.match(
    await refused(w.finish(job.id, cart, [['1']])),
    /INVENTORY_TRACKING_NUMBER_REQUIRED/u,
  );
  assert.match(
    await refused(
      w.finish(job.id, cart, [
        ['1', 'CART-01'],
        ['1', 'CART-02'],
      ]),
    ),
    /one line at a time: one item, one quantity/u,
  );
  assert.equal(await w.shelf(cart), NONE);
  const first = await w.finish(job.id, cart, [['1', 'CART-01']]);
  assert.equal(
    await w.shelf(cart),
    '1 / 326.50',
    'one cart does not carry half of the cost',
  );
  assert.notEqual(
    await refused(w.finish(job.id, cart, [['1', 'CART-01']])),
    'done',
    'a number was used twice',
  );
  const second = await w.finish(job.id, cart, [['1', 'CART-02']]);
  assert.equal(await w.shelf(cart), '2 / 653.00');
  assert.deepEqual(await net(), { '1200': '102.00', '2000': '-102.00' });
  // A second press makes nothing.
  assert.match(
    await refused(w.finish(job.id, cart, [['1', 'CART-03']])),
    /All 2 of this record are already finished/u,
  );
  assert.equal(await w.shelf(cart), '2 / 653.00');

  // Out on hire, the finish is not undone; back again, it is.
  const units = await unitStockWorld(w.world, w.pool, {
    role: 'equipment',
    values: {},
  });
  // 41: the finish made the record of each cart, and no other.
  const fleet = await fleetOf(w);
  assert.deepEqual([...fleet.keys()].sort(), ['CART-01', 'CART-02']);
  const unit = fleet.get('CART-01')!;
  const visit = await units.confirmedVisit(unit);
  const gone = await visit.handOver();
  assert.match(
    await refused(w.takeOut(first, ['1'])),
    /were moved to another place after these were finished/u,
    'the finish of a cart that is out on hire was undone',
  );
  assert.equal(await w.shelf(cart), '2 / 653.00');
  await visit.giveBack(gone.revision);
  const held = await w.shelf(cart);
  for (const one of [second, first]) await w.takeOut(one, ['1']);
  assert.equal(await w.shelf(cart), NONE);
  assert.equal((await fleetOf(w)).size, 0, 'a record stayed without its cart');
  assert.deepEqual(await net(), building);
  await w.putBack(slip, ['3', '2']);
  assert.deepEqual(
    [await w.shelf(frame), await w.shelf(axle)],
    ['10 / 1400.00', '10 / 655.00'],
  );
  assert.deepEqual(await net(), { '2000': '-102.00', '6000': '102.00' });
  /** What the stock says of both carts once one is in the fleet. */
  return held;
}
/** One of the two sold for 700.00: what its sale cost. */
export async function cartSold(w: Workshop) {
  const { cart, job, net } = await twoCarts(w);
  await w.finish(job.id, cart, [['1', 'CART-11']]);
  const second = await w.finish(job.id, cart, [['1', 'CART-12']]);
  const before = await net();
  await w.sell(cart, '700', 'CART-12');
  const after = await net();
  assert.equal(after['4000'], '-700.00');
  assert.equal(await w.shelf(cart), '1 / 326.50');
  // What is sold is not taken out of stock again, and it is named.
  assert.match(
    await refused(w.takeOut(second, ['1'])),
    /CART-12 stays in stock\. Stock of this item left after these goods were finished/u,
  );
  assert.ok((await fleetOf(w)).has('CART-12'));
  return { before: before['5000'] ?? '0.00', cost: after['5000'] };
}
/** 2: 1,000.00 over three units. */
export async function thirds(w: Workshop) {
  const bar = await w.item('BAR');
  const wheel = await w.item('WHEEL');
  await (await w.buy([[bar, '1', '1000']])).receive();
  const job = await w.job(
    'Three wheels',
    [[bar, '1']],
    { how_many: '3' },
    { makes: wheel },
  );
  await w.take(job.id);
  const values = [];
  let before = 0;
  for (let k = 0; k < 3; k += 1) {
    await w.finish(job.id, wheel, [['1']]);
    const now = Number((await w.shelf(wheel)).split(' / ')[1]);
    assert.ok(now - before < 334, 'one of three units carries all of the cost');
    values.push((now - before).toFixed(2));
    before = now;
  }
  assert.equal(before, 1000);
  return values.sort().reverse();
}
/** 41: each finished unit is a record, made once, and archived it stays so. */
export async function unitRecords(w: Workshop) {
  const { cart, job } = await twoCarts(w);
  const before = await fleetOf(w);
  const made = async () =>
    [...(await fleetOf(w)).keys()].filter((name) => !before.has(name)).sort();
  assert.match(
    await refused(w.finish(job.id, cart, [['1']])),
    /INVENTORY_TRACKING_NUMBER_REQUIRED/u,
  );
  assert.deepEqual(await made(), []);
  await w.finish(job.id, cart, [['1', 'SN-1']]);
  const second = await w.finish(job.id, cart, [['1', 'SN-2']]);
  const both = await made();
  assert.notEqual(await refused(w.finishAgain(second)), 'done');
  assert.notEqual(
    await refused(w.finish(job.id, cart, [['1', 'SN-1']])),
    'done',
  );
  assert.deepEqual(await made(), both);
  // Undo: SN-2 is archived before use. SN-1 stays; pressing makes no SN-2.
  await w.archive(CART, (await fleetOf(w)).get('SN-2')!);
  assert.notEqual(await refused(w.finishAgain(second)), 'done');
  return { both, after: await made() };
}

/** 26 and 28: 4 clamps at 7.25, 2.25 hours at 38.00, 98.00 outside, 600.00. */
export async function costAndMargin(w: Workshop) {
  const clamp = await w.item('CLAMP');
  await (await w.buy([[clamp, '10', '7.25']])).receive();
  const net = await w.since();
  const job = await w.job('Section', [[clamp, '4']]);
  const slip = await w.take(job.id);
  assert.deepEqual(await net(), { '1200': '-29.00', '5000': '29.00' });
  await w.clocked(JOB, job.id, 135);
  await w.payRate(job.id, '38', day(40));
  await w.outside(job.id, '98');
  await billed(w, job.id, '600');
  const one = (figures: string) =>
    new RegExp(
      `Currency Billed Posted cost Labour \\(not posted\\) All cost Margin CAD ${figures.replaceAll('.', '\\.')} `,
      'u',
    );
  const whole = one('600.00 127.00 85.50 212.50 387.50');
  const page = await moneyOf(w, job.id);
  assert.match(page, whole);
  assert.equal(
    page.match(/Margin (?:CAD|after)|less cost/gu)?.length,
    1,
    'more than one margin stands on the page',
  );
  // Another rate from tomorrow changes nothing.
  await w.payRate(job.id, '40', day(-1));
  assert.match(await moneyOf(w, job.id), whole);
  // Undo: one clamp back, then all of them.
  await w.putBack(slip, ['1']);
  assert.equal((await net())['5000'], '21.75');
  await w.putBack(slip, ['3']);
  assert.equal((await net())['5000'], undefined);
  assert.match(
    await moneyOf(w, job.id),
    one('600.00 98.00 85.50 183.50 416.50'),
  );
  return / 212\.50 ([\d,.]+\d) /u.exec(page)?.[1];
}
/** 36: a work order of 130.00 in parts is closed: nothing is billed by it. */
export async function neverInvoices(w: Workshop) {
  const part = await w.item('KIT');
  await (await w.buy([[part, '1', '130']])).receive();
  const job = await w.job('W-1', [[part, '1']]);
  const net = await w.since();
  await w.take(job.id);
  await w.clocked(JOB, job.id, 300);
  const invoices = await list(w, TYPES.invoice);
  await w.move(JOB, job.id, 'close');
  assert.equal(await list(w, TYPES.invoice), invoices);
  const cost = { '1200': '-130.00', '5000': '130.00' };
  assert.deepEqual(await net(), cost);
  const open = await w.job('Section of W-1', []);
  const invoice = await billed(w, open.id, '600');
  assert.deepEqual(await net(), {
    ...cost,
    '1100': '600.00',
    '4000': '-600.00',
  });
  // Undo: the invoice void, the cost stays.
  assert.equal(
    await w.tried(
      `${TYPES.invoice}_action_void`,
      await w.onRecord(TYPES.invoice, invoice, {}),
    ),
    'succeeded',
  );
  assert.deepEqual(await net(), cost);
}
/** 27: outside work ordered at 102.00 and billed at 98.00. */
export async function outsideWork(w: Workshop) {
  const coating = await w.item('COATING', {
    inventory_policy: `${N}option.item_inventory_policy_non_stocked`,
  });
  const job = await w.job('Coated', [[coating, '1']], {}, {}, false);
  await w.buy([[coating, '1', '102']], { forLine: job.lines[0]! });
  const ordered = await w.page(JOB, job.id);
  const net = await w.since();
  const bill = await w.outside(job.id, '98');
  assert.match(
    await moneyOf(w, job.id),
    /Cost CAD 0\.00 0\.00 98\.00 98\.00 /u,
  );
  assert.deepEqual(await net(), { '2000': '-98.00', '6000': '98.00' });
  // Undo: the bill void, nothing of it is left on the work order.
  assert.equal(
    await w.tried(
      `${OUTSIDE}_action_void`,
      await w.onRecord(OUTSIDE, bill, {}),
    ),
    'succeeded',
  );
  assert.deepEqual(await net(), {});
  assert.match(await moneyOf(w, job.id), /Cost CAD 0\.00 0\.00 0\.00 0\.00 /u);
  return ordered;
}

/** 23: a missing part is ordered and kept for the work order. */
export async function missingParts(w: Workshop) {
  const valve = await w.item('VALVE');
  await (await w.buy([[valve, '2', '10']])).receive();
  const job = await w.job('Valves', [[valve, '5']], {}, {}, false);
  const page = () => w.page(JOB, job.id);
  assert.match(await page(), /Sample VALVE: 3 EA still to order\./u);
  // The 2 on the shelf are held at once, and the page says what is short.
  await w.move(JOB, job.id, 'open');
  const opened = await page();
  const order = await w.buy([[valve, '3', '12']], { forLine: job.lines[0]! });
  assert.match(await page(), /Line 1 · Sample VALVE Order 3 EA — 0 EA/u);
  await order.receive();
  assert.match(
    await page(),
    /5 EA here and held for this record\. Nobody else can take it\./u,
  );
  const other = await w.job('Other', [[valve, '1']]);
  assert.match(
    await w.page(JOB, other.id),
    /Sample VALVE: 1 EA still to order\./u,
  );
  const net = await w.since();
  const slip = await w.take(job.id);
  assert.equal((await net())['5000'], '56.00');
  assert.equal(await w.shelf(valve), NONE);
  await w.putBack(slip, ['5']);
  assert.deepEqual(await net(), {});
  assert.equal(await w.shelf(valve), '5 / 56.00');
  return opened;
}
/** 24: six that name nobody, and two work orders that wait for four each. */
export async function whoWaits(w: Workshop) {
  const seal = await w.item('SEAL');
  const [k, l] = [
    await w.job('K', [[seal, '4']], {}, {}, false),
    await w.job('L', [[seal, '4']], {}, {}, false),
  ];
  await (await w.buy([[seal, '6', '1']])).receive();
  const here = async (id: string) =>
    /(\d+) EA here and held for this record/u.exec(
      await w.page(JOB, id),
    )?.[1] ?? '0';
  const held = [await here(k.id), await here(l.id)];
  // Whoever presses Open first gets them, here the younger one; the other
  // opens too and holds the 2 that are left.
  await w.move(JOB, l.id, 'open');
  await w.move(JOB, k.id, 'open');
  assert.deepEqual([await here(l.id), await here(k.id)], ['4', '2']);
  // Undo: what the cancelled one lets go serves the one that still waits.
  await w.edit(JOB, l.id, { reason: 'Later' });
  await w.move(JOB, l.id, 'cancel');
  assert.deepEqual([await here(l.id), await here(k.id)], ['0', '4']);
  return held;
}
/** 25: parts and materials, each needed once; and what is not stock. */
export async function kitParts(w: Workshop) {
  const [latch, bolt, tube] = [
    await w.item('LATCH'),
    await w.item('BOLT'),
    await w.item('TUBE'),
  ];
  const service = await w.item('SERVICE', {
    inventory_policy: `${N}option.item_inventory_policy_non_stocked`,
  });
  await (
    await w.buy([
      [latch, '2', '3'],
      [bolt, '8', '1'],
      [tube, '30', '3.2'],
    ])
  ).receive();
  const job = await w.job('Kit', [
    [latch, '2'],
    [bolt, '8'],
    [tube, '30'],
  ]);
  const page = await w.page(JOB, job.id);
  for (const [name, count] of [
    ['LATCH', '2'],
    ['BOLT', '8'],
    ['TUBE', '30'],
  ] as const) {
    assert.match(
      page,
      new RegExp(`Sample ${name} EA ${count} 0 0 ${count}`, 'u'),
    );
    assert.equal(
      page.match(new RegExp(`· Sample ${name} EA`, 'gu'))?.length,
      1,
    );
  }
  // Undo: cancelled, nothing is held, and stock is as it was.
  await w.edit(JOB, job.id, { reason: 'Not wanted' });
  await w.move(JOB, job.id, 'cancel');
  assert.deepEqual(
    [await w.shelf(latch), await w.shelf(bolt), await w.shelf(tube)],
    ['2 / 6.00', '8 / 8.00', '30 / 96.00'],
  );
  await w.job('Free again', [[tube, '30']]);
  return refused(w.job('Bought in', [[service, '1']]));
}

/** 38: what stops a work order from being cancelled. */
export async function cancelling(w: Workshop) {
  const part = await w.item('PIN');
  await (await w.buy([[part, '1', '5']])).receive();
  const job = await w.job('Stop', [[part, '1']]);
  assert.match(
    await refused(w.move(JOB, job.id, 'cancel')),
    /“Reason” on Stop is empty/u,
  );
  await w.edit(JOB, job.id, { reason: 'Drawing withdrawn' });
  const entry = await w.clockIn(JOB, job.id);
  assert.match(await refused(w.move(JOB, job.id, 'cancel')), /clocked in/u);
  await w.clockOut(JOB, job.id, entry, 30);
  const slip = await w.take(job.id);
  assert.match(
    await refused(w.move(JOB, job.id, 'cancel')),
    /still has parts from stock/u,
  );
  await w.putBack(slip, ['1']);
  await w.move(JOB, job.id, 'cancel');
  assert.equal(await w.state(JOB, job.id), 'cancelled');
}

/** 22 and 12: hours belong to a task, and to its section. */
export async function hoursOfTasks(w: Workshop) {
  const section = (name: string) => w.create(SECTION, { name });
  const [p, q] = [await section('P'), await section('Q')];
  const job = await w.job('W-12', []);
  let n = 0;
  const task = (name: string, of: string, planned?: string) =>
    w.create(
      TASK,
      {
        line_number: String((n += 1)),
        task: name,
        ...(planned && { planned }),
      },
      { parent: job.id, of_section: of },
    );
  const weld = await task('Weld', p, '2');
  const grind = await task('Grind', p);
  const paint = await task('Paint', q, '2');
  const hours = async (type: string, id: string, onPage = false) => {
    const record = await w.world.read(type, id);
    const { values } = onPage ? withRunningClocks(record) : record;
    const key = Object.keys(values).find((one) =>
      /_hours(?:_so_far)?$/u.test(one),
    );
    return Number(values[key!] ?? 0).toFixed(2);
  };
  await w.clocked(TASK, weld, 90);
  await w.clocked(TASK, grind, 45);
  assert.equal(await hours(SECTION, p), '2.25');
  // One clock at a time.
  const running = await w.clockIn(TASK, weld);
  assert.match(
    await refused(w.press(`${TASK}_clock_in`, { recordId: grind })),
    /timeClock\.alreadyClockedIn/u,
  );
  await w.runsOn(30);
  const withRunning = {
    shown: await hours(SECTION, p, true),
    ended: await hours(SECTION, p),
  };
  await w.clockOut(TASK, weld, running, 30);
  assert.equal(await hours(SECTION, p), '2.75');
  // 12: another section on the same work order.
  await w.clocked(TASK, grind, 15);
  await w.clocked(TASK, paint, 120);
  assert.deepEqual(
    [
      await hours(JOB, job.id),
      await hours(SECTION, p),
      await hours(SECTION, q),
    ],
    ['5.00', '3.00', '2.00'],
  );
  return withRunning;
}
void PART;
