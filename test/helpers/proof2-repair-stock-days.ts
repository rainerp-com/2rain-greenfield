/**
 * PROOF-2, SCENARIOS-REPAIR.md: parts that are held, ordered and taken for a
 * job, other costs, and finishing, each with the scenario's own figures and
 * its undo, over `proof2-repair-stock-steps.ts`.
 */
import assert from 'node:assert/strict';

import type { Workshop } from './proof2-repair-shop.js';
import { CHECK, COST, OUTSIDE, TASK } from './proof2-repair-stock-steps.js';
import { BILL, JOB, PART_LINE } from './proof-jobs.js';
import { N, field } from './proof-names.js';

type W = Workshop;
const COSTS = `${JOB}_job_invoice_from_jobs_other_costs_generate`;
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
const complete = (w: W, id: string) => w.move(JOB, id, 'complete');
const lines = async (w: W, invoice: string) =>
  (await w.linesOf(`${BILL}_lines`, invoice))
    .map(({ values }) => String(values[field(`${BILL}_lines_amount`)]))
    .sort();
/** "Parts", "Other cost" and "Cost" of the job's own page. */
const margin = async (w: W, id: string) =>
  /Currency Revenue Parts Other cost Cost CAD [\d,.]+ ([\d,.]+) ([\d,.]+) ([\d,.]+)/u
    .exec(await w.recordPage(JOB, id))
    ?.slice(1) ?? ['0.00', '0.00', '0.00'];

/** S14 */
export async function fiveOnOne(w: W) {
  const filter = await w.item('Filter S14');
  await w.buy(filter, '20', '7.5');
  const { id } = await w.job('S14', [
    { item: filter, needed: '3', price: '18' },
  ]);
  await w.setRates(id, '64', '30');
  await w.take(id);
  await w.clocked(id, 120);
  for (const [k, [cost, paid, sold]] of (
    [
      ['Travel', '31.2', '40.56'],
      ['Freight', '22', '28.6'],
      ['Grinding', '120', '144'],
      ['Not billed', '10', '0'],
    ] as const
  ).entries())
    await w.create(
      COST,
      { line_number: String(k + 1), cost, paid, sold_at: sold },
      { parent: id },
    );
  await complete(w, id);
  const FIVE = ['128.00', '144.00', '28.60', '40.56', '54.00'];
  const press = async () => {
    const { draft } = await w.bill(id);
    const costs = await w.button(id, COSTS);
    assert.equal(costs.documentId, draft, 'one draft');
    assert.match(
      costs.notes!.join(' '),
      /Not billed on S14 is 0\.00 and was not billed\./u,
    );
    assert.deepEqual(await lines(w, draft!), FIVE);
    assert.equal(await w.totalOf(BILL, draft!), '395.16');
    return draft!;
  };
  const owed = Number(await w.owed());
  const first = await press();
  await w.issue(BILL, first);
  assert.equal((Number(await w.owed()) - owed).toFixed(2), '395.16');
  assert.equal((await w.bill(id)).draft, null, 'billed twice');
  assert.match(await w.said(w.button(id, COSTS)), /Nothing new to bill/u);
  // Undo: void, and all five can be billed again, once.
  assert.equal(await w.voided(BILL, first), 'done');
  assert.equal((Number(await w.owed()) - owed).toFixed(2), '0.00');
  await press();
}

/** S27 */
export async function owedAndHeld(w: W) {
  const hose = await w.item('Hose S27');
  await w.buy(hose, '10', '4');
  const a = await w.job('S27 A', [{ item: hose, needed: '6' }]);
  const line = a.lines[0]!;
  assert.equal(await held(w, line), 6);
  const b = await w.job('S27 B', [{ item: hose, needed: '6' }], {
    open: false,
  });
  // Not 4 of 6 held: B is not opened, and told what is free.
  assert.match(
    await w.said(w.move(JOB, b.id, 'open')),
    /Only 4 of \S+ is free at this location; line 1 needs 6\. Nothing was held\./u,
  );
  assert.equal(await held(w, b.lines[0]!), 0);
  // Lowered while it holds: refused; back in Draft it lets go and is lowered.
  assert.match(
    await w.said(w.edit(PART_LINE, line, { needed: '4' })),
    /Parts are held for this record\. Release the hold before changing the lines\./u,
  );
  await w.move(JOB, a.id, 'back_to_draft');
  assert.equal(await held(w, line), 0);
  await w.edit(PART_LINE, line, { needed: '4' });
  await w.move(JOB, a.id, 'open');
  assert.equal(await held(w, line), 4);
  // 5 of the 4 owed: refused, by the press that asks for it.
  assert.match(
    await w.said(
      w.slip(a.id, { quantities: [{ lineId: line, quantity: '5' }] }),
    ),
    /Line 1: only 4 is left to take, not 5\./u,
  );
  const slip = await w.take(a.id);
  assert.equal(await w.shelf(hose), '6 / 24.00');
  assert.equal(await held(w, line), 0);
  // 7 with 6 on the shelf: never below zero.
  await w.edit(PART_LINE, b.lines[0]!, { needed: '7' });
  assert.match(await w.said(w.move(JOB, b.id, 'open')), /Only 6 of/u);
  assert.equal(await w.shelf(hose), '6 / 24.00');
  await w.putBack(slip, ['4']);
  assert.equal(await w.shelf(hose), '10 / 40.00');
  // Two lines of one part: 2 held for the first, none free for the second.
  const tight = await w.item('Hose S27 c');
  await w.buy(tight, '2', '4');
  const c = await w.job(
    'S27 C',
    [
      { item: tight, needed: '2' },
      { item: tight, needed: '2' },
    ],
    { open: false },
  );
  // So whether C's own hold may serve the second line does not come up.
  assert.match(
    await w.said(w.move(JOB, c.id, 'open')),
    /Only 0 of \S+ is free at this location; line 2 needs 2\./u,
  );
}

/** S29 */
export async function notOurs(w: W) {
  const belt = await w.item('Their belt', {
    inventory_policy: `${N}option.item_inventory_policy_non_stocked`,
  });
  const { id } = await w.job('S29', [{ item: belt, needed: '1', price: '0' }]);
  assert.match(
    await w.said(w.take(id)),
    /Nothing on this record is left to take from stock\./u,
  );
  assert.deepEqual(await margin(w, id), ['0.00', '0.00', '0.00']);
  const before = await w.shelf(belt);
  const bill = await w.outside(id, '30');
  assert.deepEqual(await margin(w, id), ['0.00', '30.00', '30.00']);
  assert.equal(await w.shelf(belt), before);
  assert.equal(await w.voided(OUTSIDE, bill), 'done');
  assert.deepEqual(await margin(w, id), ['0.00', '0.00', '0.00']);
}

/** S33; returned is what the job costs before the other shop has billed. */
export async function anotherShop(w: W) {
  const { id } = await w.job('S33', []);
  const line = (n: string, cost: string, sold: string) =>
    w.create(
      COST,
      { line_number: n, cost, paid: '120', sold_at: sold },
      { parent: id },
    );
  await line('1', 'Grinding', '144');
  // The 120.00 is only written on the list.
  const [, before] = await margin(w, id);
  const first = (await w.button(id, COSTS)).documentId!;
  assert.equal(await w.issue(BILL, first), '144.00');
  const bill = await w.outside(id, '135');
  assert.deepEqual(await margin(w, id), ['0.00', '135.00', '135.00']);
  // The difference is typed by hand, and billed once.
  await line('2', 'Grinding, the rest', '18');
  const second = (await w.button(id, COSTS)).documentId!;
  assert.equal(await w.issue(BILL, second), '18.00');
  assert.match(await w.said(w.button(id, COSTS)), /Nothing new to bill/u);
  assert.equal(await w.voided(OUTSIDE, bill), 'done');
  assert.equal((await margin(w, id))[1], before);
  return before;
}
/** S33: billed at 110.00, cheaper than the 120.00 ordered. */
export async function cheaperShop(w: W) {
  const { id } = await w.job('S33 cheaper', []);
  await w.create(
    COST,
    { line_number: '1', cost: 'Grinding', paid: '120', sold_at: '144' },
    { parent: id },
  );
  const first = (await w.button(id, COSTS)).documentId!;
  assert.equal(await w.issue(BILL, first), '144.00');
  await w.outside(id, '110');
  assert.deepEqual(await margin(w, id), ['0.00', '110.00', '110.00']);
  // Nothing is credited by itself.
  assert.match(await w.said(w.button(id, COSTS)), /Nothing new to bill/u);
  assert.equal(await w.totalOf(BILL, first), '144.00');
  return w.recordPage(JOB, id);
}

/** S34 */
export async function finishing(w: W) {
  const filter = await w.item('Filter S34');
  await w.buy(filter, '20', '7.5');
  const { id, lines: parts } = await w.job('S34', [
    { item: filter, needed: '3', price: '18' },
  ]);
  await w.take(id, { quantities: [{ lineId: parts[0]!, quantity: '2' }] });
  const task = (name: string) => w.create(TASK, { name }, { job: id });
  const [drain, weld] = [await task('Drain'), await task('Weld')];
  const run = await w.create(
    CHECK,
    { line_number: '1', question: 'Test run' },
    { parent: id },
  );
  const refused = async (action: string, why: RegExp) =>
    assert.match(await w.said(w.move(JOB, id, action)), why);
  await w.move(TASK, drain, 'finish');
  await refused('complete', /Job tasks Weld is Open/u);
  await w.move(TASK, weld, 'finish');
  const entry = await w.clockIn(id);
  await refused('complete', /Someone is still clocked in on S34/u);
  await w.clockOut(id, entry, 5);
  await refused('complete', /line 1 \(Test run\) has no Answer/u);
  await w.edit(CHECK, run, { answer: `${N}option.${CHECK}_answer_good` });
  await complete(w, id);
  await refused('close_completed', /has 1 not taken from stock/u);
  await refused('close_anyway', /“Reason” on S34 is empty/u);
  await w.edit(JOB, id, { reason: 'enough' });
  const running = await w.clockIn(id);
  await refused('close_anyway', /Someone is still clocked in on S34/u);
  await w.clockOut(id, running, 5);
  // Reopen asks for a reason too.
  await w.edit(JOB, id, { reason: null });
  await refused('reopen', /“Reason” on S34 is empty/u);
  await w.edit(JOB, id, { reason: 'enough' });
  await w.move(JOB, id, 'close_anyway');
  assert.equal(await w.state(JOB, id), 'closed_early');
  assert.match(
    await w.said(w.edit(JOB, id, { reason: 'no' })),
    /MODULE_OPERATION_PRECONDITION_REFUSED/u,
  );
  await w.move(JOB, id, 'open_again');
  assert.equal(await w.state(JOB, id), 'open');
  assert.equal(await w.shelf(filter), '18 / 135.00');
}
/** S34: Complete and a new task at one moment; exactly one goes through. */
export async function atOnce(w: W) {
  for (let round = 0; round < 3; round += 1) {
    const { id } = await w.job(`S34 at once ${String(round)}`, []);
    const both = await Promise.all([
      w.said(complete(w, id)),
      w.said(w.create(TASK, { name: 'Late' }, { job: id })),
    ]);
    assert.equal(
      both.filter((one) => one === 'done').length,
      1,
      both.join(' | '),
    );
  }
}
/** S36: a job on an issued invoice is not cancelled. */
export async function cancelBilled(w: W) {
  const { id } = await w.job('S36', []);
  await w.create(
    COST,
    { line_number: '1', cost: 'Look', paid: '0', sold_at: '50' },
    { parent: id },
  );
  const bill = (await w.button(id, COSTS)).documentId!;
  await w.issue(BILL, bill);
  assert.match(
    await w.said(w.move(JOB, id, 'cancel')),
    /“Cancel” cannot go ahead: issued job invoice JI-\d+ stands on this record/u,
  );
  assert.equal(await w.state(BILL, bill), 'open', 'issued, and not void');
  // Void, and it is cancelled.
  assert.equal(await w.voided(BILL, bill), 'done');
  assert.equal(await w.said(w.move(JOB, id, 'cancel')), 'done');
  assert.match(await w.said(w.button(id, COSTS)), /Cancelled/u);
  // A new job with nothing on it can be archived.
  const empty = await w.job('S36 empty', [], { open: false });
  assert.equal(await w.archive(JOB, empty.id), 'succeeded');
}
/** S26: a part added to an open job is held at once. */
export async function asksForAPart(w: W) {
  const filter = await w.item('Filter S26');
  await w.buy(filter, '20', '7.5');
  const { id } = await w.job('S26', []);
  const line = await w.line(id, 1, { item: filter, needed: '2' });
  assert.equal(await held(w, line), 2);
  // And a part nobody has in the catalogue cannot be asked for.
  assert.match(
    await w.said(
      w.create(
        PART_LINE,
        {
          line_number: '2',
          description: 'bracket, about 20 cm',
          needed: '1',
          price: '0',
          charge: '0',
        },
        { parent: id },
      ),
    ),
    /MODULE_REQUIRED_RELATION_MISSING/u,
  );
  // Undo: she removes the line.
  assert.equal(await w.archive(PART_LINE, line), 'succeeded');
  assert.equal(await held(w, line), 0);
  assert.equal(await w.shelf(filter), '20 / 150.00');
}
/** S37: a Draft job is not billed. */
export async function draftBill(w: W) {
  const { id } = await w.job('S37', [], { open: false });
  await w.create(
    COST,
    { line_number: '1', cost: 'Look', paid: '0', sold_at: '50' },
    { parent: id },
  );
  assert.match(await w.said(w.button(id, COSTS)), /Draft/u);
  assert.match(await w.said(w.button(id, w.TAKEN)), /Nothing new to bill/u);
}

/**
 * S41: what the other company has, before and after all of this. It holds no
 * stock: the demo's host records stock for its first company only
 * (`INVENTORY_POSTING_CONFIGURATION_UNDECLARED` for another one).
 */
export async function southfield(w: W) {
  const filter = await w.item('Filter of Southfield');
  const { id } = await w.job(
    'Southfield',
    [{ item: filter, needed: '3', price: '18' }],
    { open: false },
  );
  await w.clocked(id, 30);
  const bill = await w.create(
    BILL,
    { name: 'Southfield', currency: 'CAD' },
    { customer: w.customer },
  );
  await w.create(
    `${BILL}_lines`,
    { line_number: '1', item: 'Work', amount: '100' },
    { parent: bill },
  );
  await w.issue(BILL, bill);
  return async () => ({
    shelf: await w.shelf(filter),
    books: await w.ledger(),
    jobs: await w.all(JOB),
    invoices: await w.all(BILL),
    held: (await w.all('reservation')).length,
    page: await w.recordPage(JOB, id),
  });
}
