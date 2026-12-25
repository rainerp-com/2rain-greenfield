/**
 * PROOF-2, SCENARIOS-REPAIR.md: hours, their price, corrections after the
 * bill, and parts of a job that holds nothing, each with the scenario's own
 * figures and its undo, over `proof2-repair-hours-steps.ts`.
 */
import assert from 'node:assert/strict';

import { LIST } from './proof2-repair-hours-steps.js';
import { day, type Workshop } from './proof2-repair-shop.js';
import { COST, ORDER, TAXED } from './proof2-repair-stock-steps.js';
import { BILL, CREDIT, JOB, PART_LINE } from './proof-jobs.js';
import { N, field } from './proof-names.js';

type W = Workshop;
const COSTS = `${JOB}_job_invoice_from_jobs_other_costs_generate`;
const complete = (w: W, id: string) => w.move(JOB, id, 'complete');
const amounts = async (w: W, invoice: string) =>
  (await w.linesOf(`${BILL}_lines`, invoice))
    .map(({ values }) => String(values[field(`${BILL}_lines_amount`)]))
    .sort();
const costs = async (w: W, id: string) => {
  const page = await w.recordPage(JOB, id);
  return {
    parts:
      /Currency Revenue Parts Other cost Cost Margin CAD [\d,.]+ ([\d,.]+)/u.exec(
        page,
      )?.[1] ?? '0.00',
    labour: /Margin after labour CAD ([\d,.]+)/u.exec(page)?.[1] ?? '0.00',
  };
};

/** What the accounts gained since, by code. */
const since = async (w: W) => {
  const before = await w.ledger();
  return async () =>
    Object.fromEntries(
      Object.entries(await w.ledger())
        .map(
          ([code, net]) =>
            [
              code,
              (Number(net) - Number(before[code] ?? 0)).toFixed(2),
            ] as const,
        )
        .filter(([, net]) => Number(net) !== 0),
    );
};
const setRate = async (w: W, party: string, rate: string) =>
  w.press('party_update', {
    ...(await w.onRecord('party', party)),
    patch: { [field('custom_party_own_hourly_rate')]: rate },
  });
/** The two buttons of a job; its draft and what it comes to. */
const billed = async (w: W, id: string) => {
  const { draft } = await w.bill(id);
  assert.ok(draft, 'nothing was drafted');
  return { draft, total: await w.totalOf(BILL, draft) };
};

/** S9 */
export async function hourlyPrice(w: W) {
  const birch = await w.party('Birch S9');
  await setRate(w, birch, '71');
  const oak = await w.party('Oak S9');
  const list = await w.create(LIST, { name: 'General', hourly_price: '64' });
  const job = async (of: string, values: object = {}) => {
    const { id } = await w.job('S9', [], {
      of,
      links: { price_list: list },
      values: { ...values },
    });
    await w.clocked(id, 90);
    return id;
  };
  const total = async (id: string) => (await billed(w, id)).total;
  assert.equal(await total(await job(birch)), '106.50');
  assert.equal(await total(await job(oak)), '96.00');
  assert.equal(await total(await job(birch, { typed_rate: '80' })), '120.00');
  // Dearer after the job was made and before it is billed: the job's price.
  const earlier = await job(birch);
  await setRate(w, birch, '75');
  const first = await billed(w, earlier);
  assert.equal(first.total, '106.50');
  // Undo: the draft away, and the hour and a half can be billed again.
  for (const { recordId } of await w.linesOf(`${BILL}_lines`, first.draft))
    assert.equal(await w.archive(`${BILL}_lines`, recordId), 'succeeded');
  assert.equal(await w.archive(BILL, first.draft), 'succeeded');
  assert.equal((await billed(w, earlier)).total, '106.50');
}

/** A job of 3 filters and two hours, taken and clocked, and completed. */
async function pump(w: W, name: string, price = '18') {
  const filter = await w.item(`Filter ${name}`);
  await w.buy(filter, '20', '7.5');
  const { id } = await w.job(name, [{ item: filter, needed: '3', price }], {
    values: { typed_rate: '64' },
  });
  await w.take(id);
  await w.clocked(id, 120);
  await complete(w, id);
  assert.equal(await w.shelf(filter), '17 / 127.50');
  assert.deepEqual(await costs(w, id), { parts: '22.50', labour: '60.00' });
  return id;
}
/** S12 on a job without a mark: it is free only as long as nobody bills it. */
export async function freeOfCharge(w: W) {
  const gained = await since(w);
  const id = await pump(w, 'S12');
  assert.equal((await gained())['1100'], undefined, 'something is owed');
  // Undo: it is billed after all.
  assert.equal((await billed(w, id)).total, '182.00');
  // Priced at 0.00, the part is left out of a bill and named.
  const none = await pump(w, 'S12 at nothing', '0');
  assert.match(
    await w.said(w.button(none, w.TAKEN)),
    /Part on S12 at nothing is 0\.00 and was not billed\. Nothing new to bill/u,
  );
}
/**
 * S13: the agreed price is a line of the other costs, billed by itself. The
 * buttons for the real work stay beside it: what they bill is returned, 0.00
 * expected, and what the customer owes then, 150.00 expected.
 */
export async function agreedPrice(w: W) {
  const id = await pump(w, 'S13');
  const gained = await since(w);
  // The list is written while the job is open.
  await w.move(JOB, id, 'reopen');
  await w.create(
    COST,
    { line_number: '1', cost: 'Agreed price', paid: '0', sold_at: '150' },
    { parent: id },
  );
  await complete(w, id);
  const first = (await w.button(id, COSTS)).documentId!;
  assert.deepEqual(await amounts(w, first), ['150.00']);
  assert.equal(await w.issue(BILL, first), '150.00');
  assert.deepEqual(await costs(w, id), { parts: '22.50', labour: '60.00' });
  await w.move(JOB, id, 'reopen');
  await w.clocked(id, 30);
  await complete(w, id);
  assert.match(await w.said(w.button(id, COSTS)), /Nothing new to bill/u);
  const { draft: beside } = await w.bill(id);
  const more = beside ? await w.issue(BILL, beside) : '0.00';
  const owed = (await gained())['1100'];
  if (beside) assert.equal(await w.voided(BILL, beside), 'done');
  // Undo: void, no agreed price, and the real work is billed: 182.00 and the
  // half hour more, 32.00.
  assert.equal(await w.voided(BILL, first), 'done');
  const [line] = await w.linesOf(COST, id);
  await w.move(JOB, id, 'reopen');
  assert.equal(await w.archive(COST, line!.recordId), 'succeeded');
  await complete(w, id);
  assert.equal((await billed(w, id)).total, '214.00');
  return { more, owed };
}

/** S2 c, d, e and S24: today nobody can add, change or remove an entry. */
export async function lateHours(w: W) {
  const presses = (w.authored.operations as { operationId: string }[])
    .map(({ operationId }) => operationId.split('operation.')[1]!)
    .filter((one) => /^custom_jobs_.*(?:clock|time|entr|hour)/u.test(one));
  assert.deepEqual(presses.sort(), [
    `${JOB}_clock_in`,
    `${JOB}_clock_out`,
    `${JOB}_job_invoice_time_generate`,
  ]);
  const hose = await w.item('Hose S2');
  await w.buy(hose, '10', '4');
  const { id } = await w.job(
    'Tractor',
    [{ item: hose, needed: '5', price: '11' }],
    { values: { typed_rate: '64' } },
  );
  await w.take(id);
  await w.clocked(id, 180);
  await complete(w, id);
  const gained = await since(w);
  const { draft, total } = await billed(w, id);
  assert.equal(total, '247.00');
  await w.issue(BILL, draft);
  const HOURS = { parts: '20.00', labour: '90.00' };
  // c: the forgotten half hour is a typed line; the hours stay 3.00.
  await w.move(JOB, id, 'reopen');
  await w.create(
    COST,
    { line_number: '1', cost: 'Half an hour', paid: '0', sold_at: '32' },
    { parent: id },
  );
  await complete(w, id);
  const second = (await w.button(id, COSTS)).documentId!;
  assert.equal(await w.issue(BILL, second), '32.00');
  assert.equal((await gained())['1100'], '279.00');
  assert.deepEqual(await costs(w, id), HOURS);
  assert.equal(await w.voided(BILL, second), 'done');
  // d: half an hour too much is a credit on the time line; the hours stay.
  const time = (await w.linesOf(`${BILL}_lines`, draft)).find(
    ({ values }) => values[field(`${BILL}_lines_amount`)] === '192.00',
  );
  const credit = await w.create(
    CREDIT,
    { name: 'Half an hour', currency: 'CAD' },
    { customer: w.customer, invoice: draft },
  );
  await w.create(
    `${CREDIT}_lines`,
    { line_number: '1', item: 'Half an hour', amount: '32' },
    { parent: credit, invoice_line: time!.recordId },
  );
  assert.equal(await w.issue(CREDIT, credit), '32.00');
  assert.equal((await gained())['1100'], '215.00');
  assert.deepEqual(await costs(w, id), HOURS);
}

/** S21 */
export async function oneClock(w: W) {
  const one = await w.job('S21 one', []);
  const two = await w.job('S21 two', []);
  const entry = await w.clockIn(one.id);
  assert.match(await w.said(w.clockIn(two.id)), /timeClock\.alreadyClockedIn/u);
  await w.clockOut(one.id, entry, 5);
  const both = await Promise.all([
    w.said(w.clockIn(two.id)),
    w.said(w.clockIn(two.id)),
  ]);
  assert.deepEqual(both.map((said) => said === 'done').sort(), [false, true]);
  assert.equal(await w.stopClock(two.id), 1);
}
/** S21, target: a clock on a job nobody works on. */
export async function clockAnywhere(w: W) {
  const draft = await w.job('S21 draft', [], { open: false });
  const gone = await w.job('S21 gone', []);
  await w.move(JOB, gone.id, 'cancel');
  const closed = await w.job('S21 closed', []);
  await w.move(JOB, closed.id, 'close');
  const said: string[] = [];
  for (const { id } of [draft, gone, closed]) {
    said.push(await w.said(w.clockIn(id)));
    await w.stopClock(id);
  }
  assert.deepEqual(said, ['done', 'done', 'done']);
}
/** S23 */
export async function typedAndClocked(w: W) {
  const { id } = await w.job('S23', []);
  await w.clocked(id, 70);
  const together = () => w.value(JOB, id, 'hours_in_all');
  await w.edit(JOB, id, { typed_hours: '1.25' });
  assert.equal(await w.value(JOB, id, 'clocked_hours'), '1.1667');
  assert.equal(await together(), '2.4167');
  await w.edit(JOB, id, { typed_hours: null });
  assert.equal(await together(), '1.1667');
}

/** S28 */
export async function lots(w: W) {
  await w.followNumbers();
  const oil = await w.item('Oil', {
    tracking: `${N}option.item_tracking_batch`,
  });
  const drill = await w.item('Drill', {
    tracking: `${N}option.item_tracking_unit`,
  });
  const put = async (
    item: string,
    count: string,
    cost: string,
    number: string,
  ) => (await w.order([{ item, count, cost }])).receive([count], [number]);
  await put(oil, '12', '1', 'L7');
  await put(oil, '5', '1', 'L8');
  await put(drill, '1', '40', 'D1');
  await put(drill, '1', '40', 'D2');
  const j = await w.job('S28', [{ item: oil, needed: '3' }]);
  assert.match(
    await w.said(w.take(j.id)),
    /is followed by lot or serial number\. Choose which numbers to take\./u,
  );
  const of = (lineId: string, quantity: string, trackingNumber: string) => ({
    quantities: [{ lineId, quantity, trackingNumber }],
  });
  await w.take(j.id, of(j.lines[0]!, '3', 'L7'));
  assert.deepEqual(await w.numbers(oil), { L7: '9', L8: '5' });
  const a = await w.job('S28 a', [{ item: drill, needed: '1' }]);
  const b = await w.job('S28 b', [{ item: drill, needed: '1' }]);
  const slip = await w.take(a.id, of(a.lines[0]!, '1', 'D1'));
  assert.equal(await w.shelf(drill), '1 / 40.00');
  assert.equal((await costs(w, a.id)).parts, '40.00');
  assert.match(
    await w.said(w.take(b.id, of(b.lines[0]!, '1', 'D1'))),
    /number D1 is not on hand/u,
  );
  await w.putBack(slip, ['1']);
  assert.deepEqual(await w.numbers(drill), { D1: '1', D2: '1' });
}
/** S30 */
export async function broken(w: W) {
  const hose = await w.item('Hose S30');
  const bin = await w.place('BROKEN', {
    status: `${N}option.location_status_damaged`,
  });
  await w.buy(hose, '10', '4');
  const {
    id,
    lines: [line],
  } = await w.job('S30', [{ item: hose, needed: '3' }]);
  const first = await w.take(id);
  await w.buy(hose, '7', '6');
  assert.equal(await w.shelf(hose), '14 / 70.00');
  await w.edit(PART_LINE, line!, { needed: '5' });
  const second = await w.take(id);
  assert.equal(await w.shelf(hose), '12 / 60.00');
  assert.equal((await costs(w, id)).parts, '22.00');
  await w.putBack(second, ['2']);
  assert.equal(await w.shelf(hose), '14 / 70.00');
  assert.equal((await costs(w, id)).parts, '12.00');
  await w.edit(PART_LINE, line!, { needed: '3' });
  // One of the first three comes back broken, to a place nothing is taken from.
  assert.match(
    await w.said(w.putBack(first, ['1'], false, w.main)),
    /Stock in this place is offered again/u,
  );
  await w.putBack(first, ['1'], false, bin);
  assert.equal(await w.shelf(hose), '15 / 74.00');
  assert.equal(await w.at(hose, w.main), 14);
  assert.equal(await w.at(hose, bin), 1);
  assert.equal((await costs(w, id)).parts, '8.00');
  // Undo: two more leave at the average of that moment, 74.00 / 15 with the
  // broken one in it: 9.87, not 10.00.
  await w.edit(PART_LINE, line!, { needed: '5' });
  await w.take(id);
  assert.equal(await w.at(hose, w.main), 12);
  assert.equal(await w.shelf(hose), '13 / 64.13');
}
/** S30: a line whose parts are out is lowered and removed without a word. */
export async function lineGone(w: W) {
  const hose = await w.item('Hose S30 b');
  await w.buy(hose, '10', '4');
  const { id, lines } = await w.job('S30 b', [{ item: hose, needed: '5' }]);
  const slip = await w.take(id);
  assert.equal(
    await w.said(w.edit(PART_LINE, lines[0]!, { needed: '1' })),
    'done',
  );
  assert.equal(await w.archive(PART_LINE, lines[0]!), 'succeeded');
  // The parts are not lost: they stay the job's cost, and come back by slip.
  assert.equal((await costs(w, id)).parts, '20.00');
  await w.putBack(slip, ['5']);
  assert.equal(await w.shelf(hose), '10 / 40.00');
  assert.equal((await costs(w, id)).parts, '0.00');
}
/** S31, first case */
export async function average(w: W) {
  const hose = await w.item('Hose S31');
  await w.buy(hose, '8', '4');
  await w.buy(hose, '4', '7');
  assert.equal(await w.shelf(hose), '12 / 60.00');
  const { id } = await w.job('S31', [{ item: hose, needed: '3' }]);
  const slip = await w.take(id);
  assert.equal(await w.shelf(hose), '9 / 45.00');
  assert.equal((await costs(w, id)).parts, '15.00');
  await w.putBack(slip, ['3']);
  assert.equal(await w.shelf(hose), '12 / 60.00');
}
/** How many are held for a line. */
const held = async (w: W, line: string) =>
  (await w.all('reservation'))
    .filter(
      ({ values }) =>
        values[field('reservation_held_for_line')] === line &&
        String(values[field('reservation_state')]).endsWith('_active'),
    )
    .reduce(
      (sum, { values }) => sum + Number(values[field('reservation_quantity')]),
      0,
    );
/** S32 */
export async function bought(w: W) {
  const part = await w.item('Part S32');
  const a = await w.job('S32', [{ item: part, needed: '3' }]);
  const line = a.lines[0]!;
  const order = (forLine: string, item = part) =>
    w.order([{ item, count: '5', cost: '7.5', forLine }]);
  await (await order(line)).receive();
  assert.equal(await held(w, line), 3);
  assert.equal(await w.shelf(part), '5 / 37.50');
  const slip = await w.take(a.id);
  assert.equal(await held(w, line), 0);
  assert.equal(await w.shelf(part), '2 / 15.00');
  assert.equal((await costs(w, a.id)).parts, '22.50');
  // Undo, but for the return to the supplier, which this company did not add.
  await w.putBack(slip, ['3'], true);
  assert.equal(await w.shelf(part), '5 / 37.50');
  assert.equal((await costs(w, a.id)).parts, '0.00');
  // Cancelled before the goods came: all of them are free.
  const other = await w.item('Part S32 b');
  const b = await w.job('S32 b', [{ item: other, needed: '3' }]);
  const late = await order(b.lines[0]!, other);
  await w.move(JOB, b.id, 'cancel');
  await late.receive();
  assert.equal(await w.shelf(other), '5 / 37.50');
  assert.equal(await held(w, b.lines[0]!), 0);
}
/** S32, target: goods that name no job go to who waits longest. */
export async function oldestFirst(w: W) {
  const part = await w.item('Part S32 c');
  const [a, b] = [
    await w.job('S32 older', [{ item: part, needed: '2' }]),
    await w.job('S32 later', [{ item: part, needed: '2' }]),
  ];
  await w.buy(part, '3', '1');
  assert.deepEqual(
    [await held(w, a.lines[0]!), await held(w, b.lines[0]!)],
    [0, 0],
  );
}
/** S35 */
export async function stillToCome(w: W) {
  const part = await w.item('Part S35');
  const { id, lines } = await w.job('S35', [{ item: part, needed: '5' }]);
  const line = lines[0]!;
  const order = await w.order([
    { item: part, count: '5', cost: '1', forLine: line },
  ]);
  await order.receive(['3']);
  assert.equal(await held(w, line), 3);
  await w.take(id, { quantities: [{ lineId: line, quantity: '1' }] });
  assert.equal(await held(w, line), 2);
  await w.move(JOB, id, 'close');
  assert.equal(await held(w, line), 0);
  assert.equal(await w.shelf(part), '2 / 2.00');
  // TODAY WRONG: the 2 still to come stay on the order, and it says so.
  assert.match(
    await w.recordPage(ORDER, order.id),
    /No longer needed there: the record is Closed\. What arrives is free stock\./u,
  );
}
/** S15, and what a taxed invoice does to the books. */
export async function tax(w: W) {
  await w.registerTax();
  for (const [code, taxed, total] of [
    ['GST', '1.01', '21.11'],
    ['ZERO', '0.00', '20.10'],
  ] as const) {
    const id = await w.create(
      TAXED,
      { name: `S15 ${code}`, currency: 'CAD', document_date: day() },
      { customer: w.customer },
    );
    for (const n of ['1', '2'])
      await w.create(
        `${TAXED}_lines`,
        { line_number: n, item: 'Work', amount: '10.05', tax_code: code },
        { parent: id },
      );
    const gained = await since(w);
    await w.post(`${TAXED}_action_issue`, id);
    assert.deepEqual(
      [await w.value(TAXED, id, 'tax'), await w.value(TAXED, id, 'total')],
      [taxed, total],
    );
    assert.deepEqual(await gained(), {
      '1100': total,
      ...(taxed !== '0.00' && { '2100': `-${taxed}` }),
      '4000': '-20.10',
    });
    assert.equal(await w.voided(TAXED, id), 'done');
    assert.deepEqual(await gained(), {});
  }
}
/** S37 */
export async function dueDay(w: W) {
  const id = await w.create(
    BILL,
    { name: 'S37', currency: 'CAD', document_date: '2027-01-05' },
    { customer: w.customer },
  );
  assert.equal(await w.value(BILL, id, 'due_on'), '2027-01-19');
}
/** S38 */
export async function voiding(w: W) {
  const { id } = await w.job('S38', []);
  await w.create(
    COST,
    { line_number: '1', cost: 'Work', paid: '0', sold_at: '182' },
    { parent: id },
  );
  const bill = (await w.button(id, COSTS)).documentId!;
  const gained = await since(w);
  assert.equal(await w.issue(BILL, bill), '182.00');
  const [line] = await w.linesOf(`${BILL}_lines`, bill);
  assert.match(
    await w.said(w.edit(`${BILL}_lines`, line!.recordId, { amount: '1' })),
    /“Amount” was issued and cannot change\./u,
  );
  // Void asks no reason, and always frees the work: "Let it go" is nowhere.
  assert.equal(await w.voided(BILL, bill), 'done');
  assert.deepEqual(await gained(), {});
  const again = (await w.button(id, COSTS)).documentId!;
  assert.deepEqual(await amounts(w, again), ['182.00']);
}
/** S1 f: the visit is an entry of the other costs, billed whole and once. */
export async function visit(w: W) {
  const { id } = await w.job('S1 f', []);
  const entry = (n: string, cost: string, sold: string) =>
    w.create(
      COST,
      { line_number: n, cost, paid: '0', sold_at: sold },
      { parent: id },
    );
  const site = await entry('1', 'Site visit', '90');
  const first = (await w.button(id, COSTS)).documentId!;
  assert.equal(await w.issue(BILL, first), '90.00');
  assert.match(
    await w.said(w.edit(COST, site, { sold_at: '110' })),
    /“Sold at” cannot change: it is on issued job invoice \S+\. Void that invoice first/u,
  );
  assert.match(await w.said(w.button(id, COSTS)), /Nothing new to bill/u);
  await entry('2', 'Site visit, the rest', '20');
  const second = (await w.button(id, COSTS)).documentId!;
  assert.deepEqual(await amounts(w, second), ['20.00']);
  assert.match(await w.said(w.button(id, COSTS)), /Nothing new to bill/u);
}
/** S1 h: an invoice typed for the same work is named by its number. */
export async function typedFirst(w: W) {
  const id = await pump(w, 'S1 h');
  const typed = await w.create(
    BILL,
    { name: 'Pump S1 h', currency: 'CAD' },
    { customer: w.customer },
  );
  await w.create(
    `${BILL}_lines`,
    { line_number: '1', item: 'Pump', amount: '182' },
    { parent: typed },
  );
  await w.issue(BILL, typed);
  const number = String(await w.value(BILL, typed, 'number'));
  const { notes } = await w.button(id, w.TAKEN);
  assert.match(
    notes!.join(' '),
    new RegExp(
      `Check .*${number}.*typed by hand.* of the same customer before you issue the new draft`,
      'u',
    ),
  );
}
