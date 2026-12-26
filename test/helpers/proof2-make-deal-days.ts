/**
 * PROOF-2, SCENARIOS-MAKE.md: the scenarios about sections, extras, shares,
 * deposits and closing, one project each. Every expected figure is the
 * scenario's own.
 */
import assert from 'node:assert/strict';

import { FIGURES_SEEN } from '../../packages/canonical-model/src/credit-limit.js';
import { N } from './proof-names.js';

import {
  BILL,
  DEAL,
  PAYMENT,
  PRICE,
  SECTION,
  WORK,
} from './proof2-make-contract.js';
import { refused, type office } from './proof2-make-deal.js';

type Office = ReturnType<typeof office>;
const by = (one: string, other: string) =>
  (Number(one) - Number(other)).toFixed(2);

/** A project of these sections, agreed, each with a work order in hand. */
async function working(
  o: Office,
  name: string,
  sections: Parameters<Office['deal']>[1],
) {
  const deal = await o.deal(name, sections);
  await o.move(DEAL, deal.id, 'agree');
  const works = [];
  for (const { id } of deal.sections)
    works.push(await o.startByHand(deal.id, id));
  return { ...deal, works };
}
const issued = async (
  o: Office,
  section: Parameters<Office['billUpTo']>[0],
  upTo: string,
) => o.issue((await o.billUpTo(section, upTo)).documentId);
/** An extra asked and approved, with a work order started by hand. */
async function approvedExtra(o: Office, deal: string, agreed: string) {
  const extra = await o.section(deal, { name: 'Extra', agreed });
  await o.move(SECTION, extra.id, 'ask');
  await o.edit(SECTION, extra.id, { answer: 'R. Moss, order 118, phone' });
  await o.move(SECTION, extra.id, 'approve');
  return extra;
}
const startExtra = async (o: Office, deal: string, extra: string) => {
  const work = await o.create(
    WORK,
    { name: 'Extra' },
    { section: extra, project: deal },
  );
  await o.move(SECTION, extra, 'start_the_extra');
  return work;
};
const GATE = [
  { name: 'North', agreed: '8000', deposit: '2000' },
  { name: 'South', agreed: '2000', deposit: '500' },
] as const;

/** 1: the deposit used in step; each bill says its share of it. */
export async function depositInStep(o: Office) {
  const net = await o.since();
  const deal = await working(o, 'Gate', GATE);
  assert.equal(await o.price(deal.id), '10000.00');
  const [north, south] = deal.sections;
  const money = await o.receive('2500');
  await o.hold(money, deal.id, '2500');
  const held = async () =>
    by('0', (await net()).other_current_liability ?? '0');
  assert.equal(await held(), '2500.00');
  const step = async (
    section: NonNullable<typeof north>,
    upTo: string,
    [billed, used, owes, left]: readonly [string, string, string, string],
  ) => {
    const bill = await issued(o, section, upTo);
    assert.equal(
      await o.total(bill),
      billed,
      'a bill is not that share of the section',
    );
    if (used !== '0.00') {
      const page = await o.page(SECTION, section.id);
      assert.match(
        page,
        new RegExp(
          `deposit to take off this bill CAD ${used.replace(/\B(?=(\d{3})+\.)/gu, ',')}; money really applied to it so far CAD 0\\.00`,
          'u',
        ),
        page.slice(-1500),
      );
      assert.equal(await o.useHeld(money, bill, used), 'done');
      // Each use ends the hold on the whole deposit: the rest is held again.
      if (left !== '0.00') await o.hold(money, deal.id, left);
    }
    assert.equal(await o.balance(bill), owes);
    assert.equal(await held(), left);
    return bill;
  };
  await step(north!, '40', ['3200.00', '800.00', '2400.00', '1700.00']);
  await step(north!, '100', ['4800.00', '1200.00', '3600.00', '500.00']);
  const last = await step(south!, '100', [
    '2000.00',
    '500.00',
    '1500.00',
    '0.00',
  ]);
  const extra = await approvedExtra(o, deal.id, '700');
  assert.equal(await o.price(deal.id), '10700.00');
  await startExtra(o, deal.id, extra.id);
  await step(extra, '100', ['700.00', '0.00', '700.00', '0.00']);
  const books = await net();
  assert.equal(books.revenue, '-10700.00');
  // Undo: South's charge taken back, and its share of the deposit is free.
  assert.match(await o.voided(BILL, last), /openItem\.notOpen/u);
  assert.equal(
    await o.release(money, 'custom_payment_uses', 'applied', 'CAD 500.00'),
    303,
  );
  assert.equal(await o.voided(BILL, last), 'succeeded');
  await o.hold(money, deal.id, '500');
  assert.equal(await held(), '500.00');
  const free = /Billed so far.{0,300}/u.exec(await o.page(SECTION, south!.id));
  assert.match(String(free), /At most 100 % more, CAD 2,000\.00/u);
  // The deposit itself is refused while North uses it.
  assert.match(await o.voided(PAYMENT, money), /openItem\./u);
}
/** 1: 100.00 over three sections of 1,000.00, no cent left over. */
export async function depositCents(o: Office) {
  const deal = await working(
    o,
    'Thirds',
    ['33.33', '33.33', '33.34'].map((deposit, k) => ({
      name: `Part ${String(k + 1)}`,
      agreed: '1000',
      deposit,
    })),
  );
  const money = await o.receive('100');
  await o.hold(money, deal.id, '100');
  let left = 100;
  for (const [k, section] of deal.sections.entries()) {
    const used = ['33.33', '33.33', '33.34'][k]!;
    const bill = await issued(o, section, '100');
    assert.equal(await o.useHeld(money, bill, used), 'done');
    left -= Number(used);
    if (left > 0.001) await o.hold(money, deal.id, left.toFixed(2));
    assert.equal(await o.balance(bill), ['966.67', '966.67', '966.66'][k]);
  }
  assert.equal(await o.money(PAYMENT, money, 'balance'), '0.00');
}
/** 1: two people bill the same 40 % at one moment: one charge. */
export async function twoAtOnce(o: Office) {
  const { sections } = await working(o, 'Both', GATE);
  const said = await Promise.allSettled(
    [0, 1].map(() => o.billUpTo(sections[0]!, '40')),
  );
  const made = said.flatMap((one) =>
    one.status === 'fulfilled' ? [one.value.documentId] : [],
  );
  assert.ok(made.length, JSON.stringify(said));
  assert.equal(new Set(made).size, 1, 'two drafts of one share');
  await o.issue(made[0]!);
  assert.equal(await o.total(made[0]!), '3200.00');
  assert.match(
    await o.page(SECTION, sections[0]!.id),
    /Billed so far 40 %, CAD 3,200\.00 of CAD 8,000\.00/u,
  );
}

/** 30: 100.01 to 33, 66 and 100 percent: no cent lost, none twice. */
export async function percentCents(o: Office) {
  const { sections } = await working(o, 'Cents', [
    { name: 'All', agreed: '100.01' },
  ]);
  const all = sections[0]!;
  const bills: string[] = [];
  for (const [upTo, amount] of [
    ['33', '33.00'],
    ['66', '33.01'],
    ['100', '34.00'],
  ] as const) {
    const bill = await issued(o, all, upTo);
    assert.equal(await o.total(bill), amount, upTo);
    bills.push(bill);
  }
  for (const less of ['66', '50'])
    assert.match(
      await refused(o.billUpTo(all, less)),
      /is billed up to 100 % \(100\.01\) already, which is more than you typed/u,
    );
  assert.match(
    await refused(o.billUpTo(all, '101')),
    /cannot be billed above 100 %/u,
  );
  // Undo: the last charge taken back.
  assert.equal(await o.voided(BILL, bills[2]!), 'succeeded');
  assert.match(
    await o.page(SECTION, all.id),
    /Billed so far 66 %, CAD 66\.01 of CAD 100\.01/u,
  );
  return { all, bills };
}
const voidSaid = async (o: Office, bill: string) =>
  o
    .press(`${BILL}_action_void`, await o.onRecord(BILL, bill, {}))
    .catch((error: Error & { sentence?: string }) => {
      throw new Error(error.sentence ?? error.message);
    });
/** 30: the first charge taken back before the last one. */
export async function firstBeforeLast(o: Office) {
  const { all, bills } = await percentCents(o);
  const said = await refused(voidSaid(o, bills[0]!));
  assert.match(said, /Parts are taken back last first/u);
  assert.equal(await o.voided(BILL, bills[1]!), 'succeeded');
  assert.equal(await o.voided(BILL, bills[0]!), 'succeeded');
  // Undone in turn: all of it is billed once.
  const rest = await issued(o, all, '100');
  assert.equal(await o.total(rest), '100.01');
}

const TASKS = {
  two: [
    { task: 'Weld', planned: '8.4', person: 'Ana', note: 'Outside' },
    { task: 'Grind', planned: '1.25', person: 'Ben', note: 'Fine' },
  ],
  one: [{ task: 'Paint', planned: '3', person: 'Ana', note: 'Grey' }],
} as const;
const THREE = [
  { name: 'North', agreed: '8000', tasks: TASKS.two },
  { name: 'South', agreed: '2000', tasks: TASKS.one },
  { name: 'Notes', agreed: '0' },
] as const;
const taskCells = (values: Readonly<Record<string, unknown>>) =>
  Object.entries(values)
    .filter(([key]) => /_(?:task|planned|person|note)$/u.test(key))
    .map(([, value]) => String(value))
    .join(' ');

/** 11: the button of each section copies its tasks, and makes one only. */
export async function workBySection(o: Office) {
  const deal = await o.deal('Lone', THREE);
  await o.move(DEAL, deal.id, 'agree');
  const [north, south] = deal.sections;
  const said = await Promise.all(
    [0, 1].map(() => refused(o.makeWork(north!.id))),
  );
  assert.equal(said.filter((one) => one === 'done').length, 1, String(said));
  await o.makeWork(south!.id);
  assert.match(
    await refused(o.makeWork(south!.id)),
    /this record already raised one/u,
  );
  const made: Record<string, string[]> = {};
  for (const { recordId, values } of await o.worksOf('Lone '))
    made[String(values['northstar.app:field.custom_work_orders_name'])] = (
      await o.linesOf(WORK, recordId)
    )
      .map((line) => taskCells(line.values))
      .sort();
  assert.deepEqual(made, {
    'Lone North': ['Grind 1.25 Ben Fine', 'Weld 8.40 Ana Outside'],
    'Lone South': ['Paint 3.00 Ana Grey'],
  });
  // Undo: cancelled with a reason, and the project is a quote again.
  assert.match(
    await refused(o.move(DEAL, deal.id, 'back_to_quote')),
    /Work orders Lone (?:North|South) is New/u,
  );
  for (const { recordId } of await o.worksOf('Lone ')) {
    await o.edit(WORK, recordId, { reason: 'Drawing withdrawn' });
    await o.move(WORK, recordId, 'cancel');
  }
  await o.move(DEAL, deal.id, 'back_to_quote');
  // The press works again, once (SECTIONS-ONE-BILL-1).
  await o.move(DEAL, deal.id, 'agree');
  await o.makeWork(north!.id);
  assert.match(
    await refused(o.makeWork(north!.id)),
    /this record already raised one/u,
  );
}
/** 11: one press on the project; what it makes today. */
export async function onePress(o: Office) {
  const deal = await o.deal('Work', THREE);
  assert.match(await refused(o.makeWorks(deal.id)), /not available/u);
  await o.move(DEAL, deal.id, 'agree');
  const said = await Promise.all(
    [0, 1].map(() => refused(o.makeWorks(deal.id))),
  );
  assert.equal(said.filter((one) => one === 'done').length, 1, String(said));
  assert.match(
    await refused(o.makeWorks(deal.id)),
    /there is nothing to make\. Nothing is made for Work Notes: there are no lines to copy\./u,
  );
  const counts: [string, number][] = [];
  for (const { recordId, values } of await o.worksOf('Work '))
    counts.push([
      String(values['northstar.app:field.custom_work_orders_name']),
      (await o.linesOf(WORK, recordId)).length,
    ]);
  return counts.sort();
}

const task = (
  o: Office,
  work: string,
  name: string,
  done: boolean,
  more = {},
) =>
  o.create(
    `${WORK}_lines`,
    {
      line_number: String(1 + Math.floor(Math.random() * 9e5)),
      task: name,
      status: `northstar.app:option.custom_work_orders_lines_status_${done ? 'done' : 'open'}`,
    },
    { parent: work, ...more },
  );

/** 13: a finished work order makes the next section ready; a person starts it. */
export async function whatFollows(o: Office) {
  // A name of its own, so that its work orders are told from others.
  const name = `Follow ${String(Date.now())}`;
  const deal = await o.deal(name, [
    { name: 'North', agreed: '100' },
    { name: 'South', agreed: '100', tasks: TASKS.one },
  ]);
  await o.move(DEAL, deal.id, 'agree');
  const [north, south] = deal.sections;
  const work = await o.create(
    WORK,
    { name: 'North' },
    { section: north!.id, project: deal.id, next: south!.id },
  );
  await o.move(SECTION, north!.id, 'start_work');
  await task(o, work, 'Weld', true);
  await o.move(WORK, work, 'start');
  assert.equal(await o.state(SECTION, south!.id), 'part_of_the_job');
  await o.move(WORK, work, 'finish_before_the_next');
  assert.equal(await o.state(SECTION, south!.id), 'ready');
  const works = async () => (await o.worksOf(`${name} South`)).length;
  assert.equal(await works(), 0, 'nobody has said yes yet');
  await o.makeWork(south!.id);
  // Finished once more: no second one.
  await o.move(WORK, work, 'reopen');
  await o.move(WORK, work, 'finish_before_the_next');
  assert.match(await refused(o.makeWork(south!.id)), /already raised one/u);
  // Cancelled, and North finished again: still no new one by itself.
  const made = (await o.worksOf(`${name} South`)).find(
    (one) => o.stateOf(one) === 'new',
  );
  await o.edit(WORK, made!.recordId, { reason: 'Later' });
  await o.move(WORK, made!.recordId, 'cancel');
  await o.move(WORK, work, 'reopen');
  await o.move(WORK, work, 'finish_before_the_next');
  assert.equal(await works(), 1);
  // Undo: a person makes another, once (SECTIONS-ONE-BILL-1). The rule on the
  // section asks that EVERY work order is live, so beside a cancelled one the
  // section is not marked as in work, and a cancelled one with tasks is not
  // put away.
  await o.makeWork(south!.id);
  assert.match(await refused(o.makeWork(south!.id)), /already raised one/u);
  assert.equal(await works(), 2);
  assert.match(
    await refused(o.move(SECTION, south!.id, 'start_what_is_ready')),
    / South is Cancelled/u,
  );
}

/** 15 and 16: an extra answered, and its work alone, joined or waiting. */
export async function extras(o: Office) {
  const deal = await working(o, 'Extra', GATE);
  const [open] = deal.works;
  await task(o, open!, 'Weld', false);
  const extra = await o.section(deal.id, {
    name: 'Extra Rail',
    agreed: '700',
    tasks: TASKS.two,
  });
  await o.move(SECTION, extra.id, 'ask');
  assert.equal(await o.price(deal.id), '10000.00');
  assert.match(
    await refused(o.move(SECTION, extra.id, 'approve')),
    /“Answer” on Extra Rail is empty/u,
  );
  await o.edit(SECTION, extra.id, { answer: 'R. Moss, order 118, phone' });
  await o.move(SECTION, extra.id, 'approve');
  assert.equal(await o.price(deal.id), '10700.00');
  await o.move(SECTION, extra.id, 'back_to_waiting');
  await o.move(SECTION, extra.id, 'decline');
  assert.equal(await o.price(deal.id), '10000.00');
  await o.move(SECTION, extra.id, 'ask_again');
  await o.move(SECTION, extra.id, 'approve');
  // Waiting: approved, and no work order.
  assert.equal((await o.worksOf('Extra Rail')).length, 0);
  // Alone: one new work order with its two tasks.
  await o.makeWork(extra.id);
  const [alone] = await o.worksOf('Extra Rail');
  assert.equal((await o.linesOf(WORK, alone!.recordId)).length, 2);
  // Its work order is made: declining is refused, until that is cancelled.
  assert.match(
    await refused(o.move(SECTION, extra.id, 'drop')),
    /Work orders Extra Rail is New/u,
  );
  await o.edit(WORK, alone!.recordId, { reason: 'Not now' });
  await o.move(WORK, alone!.recordId, 'cancel');
  await o.move(SECTION, extra.id, 'drop');
  assert.equal(await o.price(deal.id), '10000.00');
  // Joined to the open work order: its tasks are typed there, and name it.
  const joined = await approvedExtra(o, deal.id, '350');
  const lines = [];
  for (const { task: name } of TASKS.two)
    lines.push(await task(o, open!, name, false, { section: joined.id }));
  assert.equal((await o.linesOf(WORK, open!)).length, 3);
  // Undo: the two taken off again; the work order is as before.
  for (const line of lines)
    assert.equal(await o.archive(`${WORK}_lines`, line), 'succeeded');
  assert.equal((await o.linesOf(WORK, open!)).length, 1);
}

/** 29: every task done, then the section, then ready to bill. */
export async function doneThenBilled(o: Office) {
  const deal = await working(o, 'Done', GATE);
  const [work] = deal.works;
  const first = await task(o, work!, 'Weld', true);
  const second = await task(o, work!, 'Grind', false);
  await o.move(WORK, work!, 'start');
  assert.match(
    await refused(o.move(WORK, work!, 'finish')),
    /MODULE_TRANSITION_GUARD_REFUSED/u,
  );
  const status = (id: string, to: string) =>
    o.edit(`${WORK}_lines`, id, {
      status: `northstar.app:option.custom_work_orders_lines_status_${to}`,
    });
  await status(second, 'done');
  await o.move(WORK, work!, 'finish');
  await o.move(SECTION, deal.sections[0]!.id, 'finish');
  assert.equal(await o.state(SECTION, deal.sections[0]!.id), 'done');
  // SMALL-GAPS-275: listed as ready to bill, by the stage the owner named.
  const ready = await o.readyToBill(SECTION);
  // Undo: the work again, one task open; it cannot be finished.
  await o.move(WORK, work!, 'reopen');
  await status(first, 'open');
  assert.match(
    await refused(o.move(WORK, work!, 'finish')),
    /MODULE_TRANSITION_GUARD_REFUSED/u,
  );
  await o.move(SECTION, deal.sections[0]!.id, 'work_again');
  return { ready, again: await o.readyToBill(SECTION) };
}

/** 31: when a section can be billed. */
export async function whenBilled(o: Office) {
  const deal = await o.deal('When', GATE);
  const north = deal.sections[0]!;
  const NOT_NOW =
    /is Part of the job; bill it once it is In work or Done\. Press “Start work” first\./u;
  assert.match(await refused(o.billUpTo(north, '40')), NOT_NOW);
  await o.move(DEAL, deal.id, 'agree');
  assert.match(await refused(o.billUpTo(north, '40')), NOT_NOW);
  assert.match(
    await refused(o.move(SECTION, north.id, 'start_work')),
    /MODULE_TRANSITION_GUARD_REFUSED/u,
  );
  const work = await o.startByHand(deal.id, north.id);
  const bill = await issued(o, north, '40');
  assert.equal(await o.total(bill), '3200.00');
  // Undo: the charge and the work order taken back, and by two presses more
  // the section is no longer in work.
  assert.equal(await o.voided(BILL, bill), 'succeeded');
  await o.edit(WORK, work, { reason: 'Drawing withdrawn' });
  await o.move(WORK, work, 'cancel');
  await o.move(DEAL, deal.id, 'back_to_quote');
  await o.move(SECTION, north.id, 'take_back_the_start');
  assert.match(await refused(o.billUpTo(north, '40')), NOT_NOW);
}

/** 31, the undo alone: the charge and the only work order are taken back, and
 * "Bill up to" is pressed again. */
export async function billedWithoutWork(o: Office) {
  const deal = await o.deal('Without', GATE);
  const north = deal.sections[0]!;
  await o.move(DEAL, deal.id, 'agree');
  const work = await o.startByHand(deal.id, north.id);
  const bill = await issued(o, north, '40');
  assert.equal(await o.voided(BILL, bill), 'succeeded');
  await o.edit(WORK, work, { reason: 'Drawing withdrawn' });
  await o.move(WORK, work, 'cancel');
  return refused(o.billUpTo(north, '40'));
}

/** 33: sections billed one after the other: how many drafts they stand on. */
export async function oneInvoice(o: Office) {
  const deal = await working(o, 'One', [
    { name: 'A', agreed: '2400' },
    { name: 'B', agreed: '1500' },
    { name: 'C', agreed: '700' },
  ]);
  const drafts = new Set<string>();
  for (const one of deal.sections)
    drafts.add((await o.billUpTo(one, '100')).documentId);
  const [draft] = drafts;
  const total = await o.drafted(draft!);
  assert.equal(await o.balance(await o.issue(draft!)), total);
  return { drafts: drafts.size, total };
}

/** 38 and 39: what stops a cancelled work order and the way back to a quote. */
export async function goingBack(o: Office) {
  const deal = await working(o, 'Back', GATE);
  const [work, other] = deal.works;
  assert.match(
    await refused(o.move(DEAL, deal.id, 'back_to_quote')),
    /Work orders By hand is New/u,
  );
  assert.match(
    await refused(o.move(WORK, work!, 'cancel')),
    /“Reason” on By hand is empty/u,
  );
  for (const one of [work!, other!]) {
    await o.edit(WORK, one, { reason: 'Drawing withdrawn' });
    await o.move(WORK, one, 'cancel');
  }
  assert.equal(await o.shown(WORK, work!, 'reason'), 'Drawing withdrawn');
  // A deposit held for the project stops it too.
  const money = await o.receive('2500');
  const held = await o.hold(money, deal.id, '2500');
  assert.match(
    await refused(o.move(DEAL, deal.id, 'back_to_quote')),
    /Deposits held Held is/u,
  );
  assert.equal(await o.release(money, 'custom_deposit_uses', 'held'), 303);
  assert.equal(await o.voided('custom_deposits_held', held), 'succeeded');
  await o.move(DEAL, deal.id, 'back_to_quote');
  assert.equal(await o.price(deal.id), '10000.00');
  await o.move(DEAL, deal.id, 'agree');
  assert.equal(await o.price(deal.id), '10000.00');
  // Undo: a new work order for the section.
  await o.create(
    WORK,
    { name: 'New' },
    { section: deal.sections[0]!.id, project: deal.id },
  );
}
/** 38, 39 with 3,200.00 billed: today nothing stops either. */
export async function goneBackBilled(o: Office) {
  const deal = await working(o, 'Billed', GATE);
  await issued(o, deal.sections[0]!, '40');
  const said = [];
  for (const work of deal.works) {
    await o.edit(WORK, work, { reason: 'Drawing withdrawn' });
    said.push(await refused(o.move(WORK, work, 'cancel')));
  }
  said.push(await refused(o.move(DEAL, deal.id, 'back_to_quote')));
  return said;
}

/** 37: a job closes when everything is billed or dropped. */
export async function closing(o: Office) {
  const deal = await working(o, 'Close', GATE);
  const [north, south] = deal.sections;
  await issued(o, north!, '100');
  const first = await issued(o, south!, '40');
  const extra = await approvedExtra(o, deal.id, '700');
  assert.equal(await o.price(deal.id), '10700.00');
  await o.move(SECTION, north!.id, 'finish');
  await o.move(SECTION, north!.id, 'all_billed');
  const said = await refused(o.move(DEAL, deal.id, 'close'));
  assert.match(said, /Close South is In work/u);
  assert.match(said, /Extra is Approved/u);
  assert.doesNotMatch(said, /North/u);
  await o.move(SECTION, extra.id, 'drop');
  assert.equal(await o.price(deal.id), '10000.00');
  return { deal, south: south!, first };
}
export async function closedWhenBilled(o: Office) {
  const { deal, south } = await closing(o);
  await issued(o, south, '100');
  await o.move(SECTION, south.id, 'finish');
  await o.move(SECTION, south.id, 'all_billed');
  await o.move(DEAL, deal.id, 'close');
  // Undo: agreed again, and every amount is the same.
  await o.move(DEAL, deal.id, 'reopen');
  assert.equal(await o.state(DEAL, deal.id), 'agreed');
  assert.equal(await o.price(deal.id), '10000.00');
  assert.match(
    await o.page(SECTION, south.id),
    /Billed so far 100 %, CAD 2,000\.00 of CAD 2,000\.00/u,
  );
}
/** 37 with South at 40 %: a person calls it billed, and the project closes. */
export async function closedTooEarly(o: Office) {
  const { deal, south } = await closing(o);
  await o.move(SECTION, south.id, 'finish');
  const said = [
    await refused(o.move(SECTION, south.id, 'all_billed')),
    await refused(o.move(DEAL, deal.id, 'close')),
  ];
  assert.match(
    await o.page(SECTION, south.id),
    /At most 60 % more, CAD 1,200\.00, is still to bill/u,
  );
  return said;
}
/** 32: how much deposit a project may hold. */
export async function depositSize(o: Office) {
  const deal = await working(o, 'Deposit', GATE);
  const money = await o.receive('1800');
  await o.hold(money, deal.id, '1800');
  const more = await o.receive('10000.01');
  return {
    tooMuch: await refused(o.hold(more, deal.id, '10000.01')),
    second: await refused(o.hold(await o.receive('100'), deal.id, '100')),
  };
}

/**
 * 35: a customer with a limit of 12,000.00 and 1,500.00 unpaid. A job of
 * 10,700.00 is not agreed, but for a reason; a deposit makes room again.
 */
export async function overTheLimit(o: Office, customer: string) {
  await o.edit('party', customer, {
    credit_limit: '12000',
    default_currency: `${N}option.party_default_currency_cad`,
  });
  const first = await working(o, 'Unpaid', [{ name: 'A', agreed: '1500' }]);
  const bill = await issued(o, first.sections[0]!, '100');
  assert.equal(await o.balance(bill), '1500.00');
  const project = await o.create(
    DEAL,
    { name: 'Over', currency: 'CAD' },
    { customer },
  );
  const include = async (name: string, agreed: string) => {
    const { id, line } = await o.section(project, { name, agreed });
    return { id, line, said: await refused(o.move(SECTION, id, 'include')) };
  };
  const large = await include('Gate', '10700');
  assert.match(
    large.said,
    /together CAD 12,200\.00\. The limit is CAD 12,000\.00, so CAD 200\.00 is over\. Nothing was changed\./u,
  );
  assert.equal(await o.price(project), '0.00');
  // The owner lets it through with a reason, seeing the figures.
  const through = 'include_over_the_limit';
  await o.edit(SECTION, large.id, { why_over_the_limit: 'Agreed by phone' });
  const { runtime } = o.app;
  const figures = await runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) =>
      runtime.operationGateway.previewCreditFigures(
        view,
        `${N}operation.${SECTION}_action_${through}`,
        large.id,
        o.company,
      ),
  );
  await o.press(`${SECTION}_action_${through}`, {
    ...(await o.onRecord(SECTION, large.id)),
    [FIGURES_SEEN]: figures!.seen,
  });
  assert.equal(await o.price(project), '10700.00');
  // 2,500.00 received: 9,700.00 is used, and 2,300.00 more fits.
  const deposit = await o.receive('2500');
  assert.match((await include('Cent', '2300.01')).said, /CAD 0\.01 is over/u);
  const fits = await include('Fits', '2300');
  assert.equal(fits.said, 'done');
  // Undo: the work called off and the deposit taken back: 1,500.00 is used.
  for (const { id, line } of [large, fits]) {
    assert.equal(await o.archive(PRICE, line), 'succeeded');
    assert.equal(await o.archive(SECTION, id), 'succeeded');
  }
  assert.equal(await o.voided(PAYMENT, deposit), 'succeeded');
  assert.match((await include('Cent', '10500.01')).said, /CAD 0\.01 is over/u);
  assert.equal((await include('Again', '10500')).said, 'done');
}
