/**
 * PROOF-2, SCENARIOS-REPAIR.md: parts that are held, ordered and taken for a
 * job, other costs, and finishing, each with the scenario's own figures and
 * its undo, over `proof2-repair-stock-steps.ts`.
 */
import assert from 'node:assert/strict';

import type { Workshop } from './proof2-repair-shop.js';
import {
  CHECK,
  COST,
  OUTSIDE,
  TASK,
  WORK,
} from './proof2-repair-stock-steps.js';
import { BILL, JOB, PART_LINE } from './proof-jobs.js';
import { N, field } from './proof-names.js';

type W = Workshop;
const COSTS = `${JOB}_job_invoice_from_jobs_other_costs_generate`;
const WORKS = `${JOB}_job_invoice_from_jobs_outside_work_generate`;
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

const soldAt = async (w: W, list: string, line: string) => {
  const { values } = await w.world.read(list, line);
  const value = values[field(`${list}_sold_at`)];
  return value === null || value === undefined
    ? null
    : Number(value).toFixed(2);
};
const noteOf = async (w: W, line: string) =>
  String(
    (await w.world.read(WORK, line)).values[
      field(`${WORK}_sold_at_comes_from`)
    ],
  );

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
  // Nobody types a price but the 0.00 of what is not billed.
  const prices: unknown[] = [];
  for (const [k, [list, what, paid, sold]] of (
    [
      [COST, 'Travel', '31.2'],
      [COST, 'Freight', '22'],
      [COST, 'Not billed', '10', '0'],
      [WORK, 'Grinding', '120'],
    ] as const
  ).entries()) {
    const line = await w.create(
      list,
      {
        line_number: String(k + 1),
        [list === COST ? 'cost' : 'work']: what,
        paid,
        ...(sold !== undefined && { sold_at: sold }),
      },
      { parent: id },
    );
    prices.push(await soldAt(w, list, line));
  }
  assert.deepEqual(prices, ['40.56', '28.60', '0.00', '144.00']);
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
    const work = await w.button(id, WORKS);
    assert.equal(work.documentId, draft, 'one draft');
    assert.deepEqual(await lines(w, draft!), FIVE);
    assert.equal(await w.totalOf(BILL, draft!), '395.16');
    return draft!;
  };
  const owed = Number(await w.owed());
  const first = await press();
  await w.issue(BILL, first);
  assert.equal((Number(await w.owed()) - owed).toFixed(2), '395.16');
  assert.equal((await w.bill(id)).draft, null, 'billed twice');
  for (const button of [COSTS, WORKS])
    assert.match(await w.said(w.button(id, button)), /Nothing new to bill/u);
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

/** S33: grinding ordered at 120.00 for a job; it is on the job at once. */
async function orderedOut(w: W, name: string) {
  const { id } = await w.job(name, []);
  const work = await w.item('Grinding', {
    inventory_policy: `${N}option.item_inventory_policy_non_stocked`,
  });
  const order = await w.order([
    { item: work, count: '1', cost: '120', forJob: id },
  ]);
  const [ordered] = order.lines as [string];
  const line = await w.create(
    WORK,
    { line_number: '1', work: 'Grinding' },
    { parent: id, ordered_as: ordered },
  );
  assert.equal(await soldAt(w, WORK, line), '144.00');
  return { id, ordered, line };
}
/** Posted, ordered and not billed, and both together, on the job's page. */
const together = async (w: W, id: string) =>
  /Posted and ordered together CAD (\S+) (\S+) (\S+)/u
    .exec(await w.recordPage(JOB, id))
    ?.slice(1) ?? null;
/** What the job cost so far beside its plan. */
const compared = async (w: W, id: string) =>
  /Total CAD CAD \S+ CAD (\S+)/u.exec(await w.recordPage(JOB, id))?.[1] ?? null;
/** S33 */
export async function anotherShop(w: W) {
  const { id, ordered, line } = await orderedOut(w, 'S33');
  assert.deepEqual(await together(w, id), ['0.00', '120.00', '120.00']);
  // Ordered, in no margin and in no comparison with the plan; and it is said.
  assert.deepEqual(await margin(w, id), ['0.00', '0.00', '0.00']);
  assert.match(
    await w.recordPage(JOB, id),
    /What is ordered is not posted and is in no margin on this page\./u,
  );
  assert.equal(await compared(w, id), null);
  const first = (await w.button(id, WORKS)).documentId!;
  assert.equal(await w.issue(BILL, first), '144.00');
  const bill = await w.outside(id, '135', ordered);
  // Never 255.00.
  assert.deepEqual(await together(w, id), ['135.00', '0.00', '135.00']);
  assert.deepEqual(await margin(w, id), ['0.00', '135.00', '135.00']);
  assert.equal(await compared(w, id), '135.00');
  assert.match(
    await w.recordPage(JOB, id),
    /ordered 120\.00, billed 135\.00 CAD, 15\.00 more\./u,
  );
  // What the customer was told and billed did not move by itself, and nobody
  // changed the line: it says nothing.
  assert.equal(await noteOf(w, line), 'Paid 120.00 plus 20 %');
  assert.equal(await soldAt(w, WORK, line), '144.00');
  assert.equal(await w.totalOf(BILL, first), '144.00');
  assert.match(await w.said(w.button(id, WORKS)), /Nothing new to bill/u);
  // A person decides about the difference; it is billed once.
  await w.create(
    WORK,
    { line_number: '2', work: 'Grinding, the rest', paid: '15', sold_at: '18' },
    { parent: id },
  );
  const second = (await w.button(id, WORKS)).documentId!;
  assert.equal(await w.issue(BILL, second), '18.00');
  assert.match(await w.said(w.button(id, WORKS)), /Nothing new to bill/u);
  assert.equal(await w.voided(OUTSIDE, bill), 'done');
  assert.deepEqual(await together(w, id), ['0.00', '120.00', '120.00']);
  assert.equal((await margin(w, id))[2], '0.00');
}
/** S33: billed at 110.00, cheaper than the 120.00 ordered. The bill names no
 * quantity, so the other 10.00 is still to come (ORDERED-PARTS-1). */
export async function cheaperShop(w: W) {
  const { id, ordered, line } = await orderedOut(w, 'S33 cheaper');
  await w.outside(id, '110', ordered);
  assert.deepEqual(await together(w, id), ['110.00', '10.00', '120.00']);
  assert.match(
    await w.recordPage(JOB, id),
    /ordered 120\.00, billed 110\.00 CAD\. The other 10\.00 still counts as ordered\./u,
  );
  // Not billed to the customer yet: the cost is put right, the price stays,
  // and the line says what it would be.
  await w.edit(WORK, line, { paid: '110' });
  assert.equal(await soldAt(w, WORK, line), '144.00');
  assert.match(
    await noteOf(w, line),
    /Since then: Paid 110\.00 plus 20 %, which makes 132\.00, 12\.00 less than here/u,
  );
  const first = (await w.button(id, WORKS)).documentId!;
  assert.equal(await w.issue(BILL, first), '144.00');
  // Nothing is credited by itself.
  assert.match(await w.said(w.button(id, WORKS)), /Nothing new to bill/u);
  assert.equal(await w.totalOf(BILL, first), '144.00');
}

/** MARKUP-1: a cost that changes while its line stands on a bill. */
export async function changedCost(w: W) {
  const { id } = await w.job('Changed cost', []);
  const line = await w.create(
    WORK,
    { line_number: '1', work: 'Grinding', paid: '120' },
    { parent: id },
  );
  const press = async () => (await w.button(id, WORKS)).documentId!;
  const draft = await press();
  assert.equal(await w.totalOf(BILL, draft), '144.00');
  // On a draft: the price stays until a person empties it, up and down; it is
  // worked out again then, and never comes off the bill.
  for (const [paid, said, price] of [
    [
      '135',
      /makes 162\.00, 18\.00 more than here\. Empty this field/u,
      '162.00',
    ],
    [
      '110',
      /makes 132\.00, 30\.00 less than here\. Empty this field/u,
      '132.00',
    ],
  ] as const) {
    const before = await soldAt(w, WORK, line);
    await w.edit(WORK, line, { paid });
    assert.equal(await soldAt(w, WORK, line), before);
    assert.match(await noteOf(w, line), said);
    await w.edit(WORK, line, { sold_at: null });
    assert.equal(await soldAt(w, WORK, line), price, 'it came off the bill');
    assert.equal(await press(), draft);
    assert.equal(await w.totalOf(BILL, draft), price);
  }
  assert.equal(await w.issue(BILL, draft), '132.00');
  // Issued: nobody can take it, so nobody is told to.
  for (const [paid, said] of [
    [
      '135',
      /It is on an issued bill, so it stays at 132\.00\. Now it would be 162\.00, 30\.00 more: put the difference on a line of its own/u,
    ],
    [
      '100',
      /It is on an issued bill, so it stays at 132\.00\. Now it would be 120\.00, 12\.00 less: give the difference back with a credit/u,
    ],
  ] as const) {
    await w.edit(WORK, line, { paid });
    assert.match(await noteOf(w, line), said);
    assert.match(
      await w.said(w.edit(WORK, line, { sold_at: null })),
      /issued/u,
    );
    assert.equal(await soldAt(w, WORK, line), '132.00');
    assert.equal(await w.totalOf(BILL, draft), '132.00');
  }
}
/** MARKUP-1 (R8): the bill and the books take the price as it was rounded. */
export async function roundedOnce(w: W) {
  const { id } = await w.job('Rounded once', []);
  const line = await w.create(
    WORK,
    { line_number: '1', work: 'Hole', paid: '0.34' },
    { parent: id },
  );
  // 0.408: 0.41, and never worked out again from the cost.
  assert.equal(await soldAt(w, WORK, line), '0.41');
  const owed = Number(await w.owed());
  const bill = (await w.button(id, WORKS)).documentId!;
  assert.deepEqual(await lines(w, bill), ['0.41']);
  assert.equal(await w.issue(BILL, bill), '0.41');
  assert.equal((Number(await w.owed()) - owed).toFixed(2), '0.41');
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
