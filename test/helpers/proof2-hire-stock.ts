/**
 * PROOF-2, SCENARIOS-HIRE.md: what goes wrong and is put right with pumps that
 * are stock, on PostgreSQL, over the company of `proof2-hire-stock-steps.ts`.
 * Each function is one scenario with three pumps and hires of its own.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { put } from './hire-corrections.js';
import { pauseSteps } from './pause-steps.js';
import { later, wall } from './proof-hire-price.js';
import {
  HIRE,
  INVOICE,
  JOB,
  PUMP,
  refusal,
  stocked,
} from './proof-hire-stock.js';
import { DAY, HOUR, N, at, type Json, type ProofWorld } from './proof-world.js';
import { generateWords } from './proof2-hire-money.js';
import { moneyTasks } from './proof2-hire-tasks.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const ROLE = `${HIRE}_pump`;
export const TAKEN = /booking\.(?:noLongerAvailable|capacityTaken)/u;

export async function openStock(w: ProofWorld, first = 0) {
  await w.books();
  const [alder, birk, cedar] = [
    await w.party('Alder'),
    await w.party('Birk'),
    await w.party('Cedar'),
  ];
  const pauses = pauseSteps(w as never, { local: HIRE, tools: 'Pump' });
  let set = first;
  /** Three pumps of its own, thirty days after the scenario before. */
  const scenario = async () => {
    const start = later('2027-06-01T09:00', 30 * set);
    set += 1;
    await w.clock(at(start) - 10 * DAY);
    const y = await stocked(w, { code: `-${String(set)}` });
    /** The n-th day of the scenario's month at a time of day. */
    const d = (n: number, time = '09:00') =>
      later(start, n - 1).slice(0, 11) + time;
    const go = (n: number, time?: string) => w.clock(d(n, time));
    return { ...y, d, go };
  };
  {
    const { hire } = await scenario();
    const holder = await hire(alder, '2027-06-01T09:00', '2027-06-02T09:00');
    await w.publish(HIRE, holder.id, 'Hire rate', {
      day: '90',
      week: '330',
      fourWeek: '840',
    });
  }
  /**
   * The same in the week that has just passed, for what is corrected
   * afterwards: a correction is made today, by the real clock, and stock is put
   * right at the moment a person does it, never at one to come. Day 1 was five
   * days ago.
   */
  const today = later(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
  let past = first;
  const earlier = async () => {
    const d = (n: number, time = '09:00') =>
      later(today, n - 6).slice(0, 11) + time;
    past += 1;
    const y = await stocked(w, {
      code: `-E${String(past)}`,
      since: iso(d(0, '06:00')),
    });
    /** A hire of that week, booked before it began; its hand-over and its
     * return are written down today, each with its time. */
    const booked = async (
      customer: string,
      pump: string,
      from: string,
      to: string,
    ) => {
      await w.clock(d(0, '07:00'));
      const one = await y.booked(customer, pump, from, to);
      await w.clock(Date.now());
      return one;
    };
    /** Another customer has the pump now, really since `from`: handed over
     * today and corrected. */
    const takenSince = async (customer: string, pump: string, from: string) => {
      // The form counts minutes, and stock is never recorded backwards: the
      // hire starts at the next minute, and is waited for.
      const minute = (Math.floor(Date.now() / 60_000) + 1) * 60_000;
      await w.clock(Date.now());
      const one = await y.booked(customer, pump, wall(minute), d(12));
      await sleep(minute + 500 - Date.now());
      await w.clock(Date.now());
      await one.out();
      await corrected(one.id, 'handOver', from);
      return one;
    };
    return { ...y, d, booked, takenSince };
  };
  /** The page of a hire, posted to as a browser does. */
  const on = (id: string) => ({
    recordId: id,
    post: async (values: Record<string, string>) => {
      const url = w.urlOf(HIRE, id);
      const answer = await fetch(url, {
        method: 'POST',
        redirect: 'manual',
        headers: { ...MANAGER.headers, origin: url.origin },
        body: new URLSearchParams(values),
      });
      return { status: answer.status, html: await answer.text() };
    },
  });
  /** One of the three buttons that put a hand-over or a return right: what
   * its review says, and the press. */
  const correct = (
    id: string,
    task: 'handOver' | 'back' | 'never',
    when?: string,
  ) => put(on(id), task, when, ROLE);
  /** The same pressed; it must go through. */
  const corrected = async (...given: Parameters<typeof correct>) => {
    const review = await correct(...given);
    const said = await review.press();
    assert.match(
      said,
      /data-task-result|: done/u,
      `${review.shown.slice(-900)} THEN ${said.slice(-700)}`,
    );
    return review.shown;
  };
  /** The same where it must not: everything the page says. */
  const uncorrected = async (...given: Parameters<typeof correct>) => {
    const review = await correct(...given);
    const said = await review.press().then(
      (text) => text,
      () => review.shown,
    );
    assert.doesNotMatch(said, /: done/u, 'it was corrected');
    return said;
  };
  /** A job's move that also moves the pump, at the clock or at an earlier
   * time the person types; what its review says. */
  const jobDone = async (
    job: string,
    action: 'delivered' | 'collected',
    civil?: string,
  ) => {
    const operationId = `${N}operation.${JOB}_action_${action}`;
    const { entry, operationGateway, operationMediation } = w.world.runtime;
    const prepared = await entry.run(MANAGER, (view) =>
      operationGateway.prepareMoveReview(
        view,
        operationMediation.issueInvocation(view, 'UI'),
        operationId,
        job,
        COMPANY,
        undefined,
        undefined,
        ...(civil
          ? ([
              {
                at: new Date(at(civil)).toISOString(),
                reason: 'Written down later',
              },
            ] as const)
          : []),
      ),
    );
    const review = JSON.stringify(prepared.review ?? prepared);
    if (!prepared.grant) return { done: false, review };
    const done = await entry.run(MANAGER, (view) =>
      operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: prepared.input ?? null,
          idempotencyKey: randomUUID(),
          confirmationGrant: prepared.grant!,
        },
        operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return { done: true, review };
  };
  const job = (hire: string, name: string, values: Json = {}) =>
    w.create(JOB, { name, ...values }, { hire });
  /** The rent of a hire, generated; the lines that stand. */
  const billed = async (
    one: { readonly id: string; readonly generate: () => Promise<string> },
    expected: readonly string[],
    message?: string,
  ) => {
    assert.equal(await one.generate(), 'succeeded', message);
    assert.deepEqual(await w.amounts(one.id), expected, message);
  };
  const { fee, press, balance, issued, credit } = moneyTasks(w);
  return {
    w,
    alder,
    birk,
    cedar,
    pauses,
    scenario,
    earlier,
    on,
    correct,
    corrected,
    uncorrected,
    jobDone,
    job,
    billed,
    fee,
    press,
    balance,
    issued,
    credit,
  };
}
export type Stock = Awaited<ReturnType<typeof openStock>>;
const iso = (civil: string) => new Date(at(civil)).toISOString();

/** S22 the hand-over was typed wrong. */
export async function handOverWrong(s: Stock) {
  const { w, alder, birk, corrected, uncorrected, billed } = s;
  const y = await s.earlier();
  const one = await y.booked(alder, y.p1, y.d(1), y.d(5));
  await one.out(iso(y.d(1)));
  await one.back(iso(y.d(5)));
  await w.clock(Date.now());
  await billed(one, ['330.00']);
  const said = await corrected(one.id, 'handOver', y.d(2));
  assert.match(said, /270\.00/u, said);
  await billed(one, ['270.00']);
  assert.equal(await y.pieces(), '3/0');
  // P-2 was with Birk until the first at 08:00: Alder cannot have had it at 07:00.
  const before = await y.booked(birk, y.p2, y.d(0), y.d(1, '08:00'));
  await before.out(iso(y.d(0)));
  await before.back(iso(y.d(1, '08:00')));
  const after = await y.takenSince(alder, y.p2, y.d(1));
  assert.match(
    await uncorrected(after.id, 'handOver', y.d(1, '07:00')),
    /was out for somebody else then: Hires Hire from .+ Nothing was changed\./u,
  );
  assert.equal(await y.pieces(), '2/1');
  // Undo: back to the first.
  await corrected(one.id, 'handOver', y.d(1));
  await billed(one, ['330.00']);
  // On an issued invoice: the invoice stays, and what is too much is named.
  const [charge] = await w.charges(one.id);
  assert.equal(
    await w.issue(INVOICE, charge!.invoice, y.d(5).slice(0, 10)),
    'succeeded',
  );
  assert.match(
    await corrected(one.id, 'handOver', y.d(2)),
    /It costs CAD 270\.00, and CAD 330\.00 stands billed\. That is CAD 60\.00 too much: give a credit for CAD 60\.00 on HI-/u,
  );
  // S38 too: credited once, 270.00 is owed, and nothing more is billed.
  const today = y.d(5).slice(0, 10);
  await s.credit(alder, charge!.invoice, '60', today);
  await w.clock(Date.now());
  assert.equal(await s.balance(INVOICE, charge!.invoice), '270.00');
  await billed(one, ['330.00']);
}

/**
 * S22, S38 as written: 330.00 credited whole, and the next bill is 270.00. Left
 * as billed, the page tells a person to do it by hand; with "Bill it again" at
 * the credit (CREDIT-FREES-1) the button bills it.
 */
export async function creditedWhole(s: Stock) {
  const { w, alder, corrected, billed } = s;
  const y = await s.earlier();
  const one = await y.booked(alder, y.p1, y.d(1), y.d(5));
  await one.out(iso(y.d(1)));
  await one.back(iso(y.d(5)));
  await w.clock(Date.now());
  await billed(one, ['330.00']);
  const [charge] = await w.charges(one.id);
  const day = y.d(5).slice(0, 10);
  assert.equal(await w.issue(INVOICE, charge!.invoice, day), 'succeeded');
  await corrected(one.id, 'handOver', y.d(2));
  await s.credit(alder, charge!.invoice, '330', day);
  await w.clock(Date.now());
  assert.equal(await s.balance(INVOICE, charge!.invoice), '0.00');
  assert.match(
    await generateWords(w, HIRE, one.id),
    /No charge bills what was credited again: bill CAD 270\.00 by hand, and write “[0-9A-F]+” in the text of that invoice line, so that it is counted here\./u,
  );
  await billed(one, ['330.00']);

  // CREDIT-FREES-1: "Bill it again" at that credit frees the time, and one
  // press drafts the 270.00 it costs now, once.
  const two = await y.booked(alder, y.p2, y.d(1), y.d(5));
  await two.out(iso(y.d(1)));
  await two.back(iso(y.d(5)));
  await w.clock(Date.now());
  await billed(two, ['330.00']);
  const [wrong] = await w.charges(two.id);
  assert.equal(await w.issue(INVOICE, wrong!.invoice, day), 'succeeded');
  await corrected(two.id, 'handOver', y.d(2));
  await s.credit(alder, wrong!.invoice, '330', day, true, 'bill');
  await w.clock(Date.now());
  assert.equal(await s.balance(INVOICE, wrong!.invoice), '0.00');
  await billed(two, ['270.00']);
  const [right] = await w.charges(two.id);
  assert.notEqual(right!.invoice, wrong!.invoice);
  assert.equal(await w.issue(INVOICE, right!.invoice, day), 'succeeded');
  await billed(two, ['270.00']);
}

/** S23 it never left. */
export async function neverLeft(s: Stock) {
  const { w, alder, cedar, corrected, uncorrected } = s;
  const y = await s.earlier();
  const one = await y.booked(alder, y.p1, y.d(1), y.d(9));
  await one.out(iso(y.d(1)));
  assert.equal(await y.pieces(), '2/1');
  await corrected(one.id, 'never');
  assert.equal(await y.pieces(), '3/0');
  assert.match(
    await one.generate(),
    /It was never handed over, so there is nothing to charge\./u,
  );
  assert.deepEqual(await w.amounts(one.id), []);
  // Undo: handed over again, by its booking as it is now.
  await one.step('start', {
    ...(await bookingNow(s, one.id)),
    effectiveAt: iso(y.d(1)),
    reason: 'It did leave',
  });
  assert.equal(await y.pieces(), '2/1');
  // Exchanged: refused.
  const two = await y.booked(alder, y.p2, y.d(1), y.d(4));
  await two.out(iso(y.d(1)));
  await two.exchange(y.p3, iso(y.d(2)));
  assert.match(
    await uncorrected(two.id, 'never'),
    /came by an exchange, .+An exchange cannot be put right here\. Nothing was changed\./u,
  );
  assert.equal(await y.pieces(), '1/2');
  // Back already: the return is what never happened, not the hand-over.
  const v = await s.earlier();
  const three = await v.booked(cedar, v.p3, v.d(1), v.d(2));
  await three.out(iso(v.d(1)));
  await three.back(iso(v.d(2)));
  assert.match(
    (await s.correct(three.id, 'never')).shown,
    /It has been out since .+ and still is\. Press Return when it comes back\./u,
  );
}
/**
 * S23, the undo once the agreed hours are over: handed over again at its real
 * time, 2/1, and the rent of those days is billed. Cured by HIRE-FAULTS-2.
 */
export async function neverLeftThenOver(s: Stock) {
  const { alder, corrected, billed } = s;
  const y = await s.earlier();
  const one = await y.booked(alder, y.p1, y.d(1), y.d(4));
  await one.out(iso(y.d(1)));
  await corrected(one.id, 'never');
  assert.equal(await y.pieces(), '3/0');
  await one.step('start', {
    ...(await bookingNow(s, one.id)),
    effectiveAt: iso(y.d(1)),
    reason: 'It did leave',
  });
  assert.equal(await y.pieces(), '2/1');
  await one.back(iso(y.d(4)));
  assert.equal(await y.pieces(), '3/0');
  await billed(one, ['270.00']);
}
const bookingNow = async ({ w }: Stock, id: string) => {
  const { rows } = await w.pool.query<{
    id: string;
    revision: number;
    state: string;
  }>(
    `SELECT f.booking_id AS id, f.revision::int, f.state FROM platform.booking_commitments f
       JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      WHERE o.record_id=$1`,
    [id],
  );
  return { bookingId: rows[0]!.id, bookingRevision: rows[0]!.revision };
};
type One = Awaited<
  ReturnType<Awaited<ReturnType<Stock['scenario']>>['booked']>
>;
const backNow = async (s: Stock, one: One) =>
  one.step('return', { ...(await bookingNow(s, one.id)), reason: null });

/** S24 the return was typed wrong. */
export async function returnWrong(s: Stock) {
  const { w, alder, birk, corrected, uncorrected, billed } = s;
  const y = await s.earlier();
  const one = await y.booked(alder, y.p1, y.d(1), y.d(5));
  await one.out(iso(y.d(1)));
  await one.back(iso(y.d(5)));
  await w.clock(Date.now());
  await billed(one, ['330.00']);
  await corrected(one.id, 'back', y.d(4));
  await billed(one, ['270.00']);
  assert.equal(await y.pieces(), '3/0');
  assert.match(
    await uncorrected(one.id, 'back', y.d(0, '10:00')),
    /would have come back on .+, before it went out on .+\. Nothing was changed\./u,
  );
  // P-1's next hire started on day 5 at 11:00: the first was not back at 12:00.
  await y.takenSince(birk, y.p1, y.d(5, '11:00'));
  assert.match(
    await uncorrected(one.id, 'back', y.d(5, '12:00')),
    /was out for somebody else then: Hires Hire from .+ and still\..+Nothing was changed\./u,
  );
  await billed(one, ['270.00']);
  await corrected(one.id, 'back', y.d(5));
  await billed(one, ['330.00']);
}

/** S25 the rent stops before the pump is back. */
export async function rentStops(s: Stock) {
  const { w, alder, cedar, pauses, billed, jobDone } = s;
  const y = await s.scenario();
  const one = await y.booked(alder, y.p1, y.d(1), y.d(20));
  const on = { recordId: one.id };
  await y.go(1);
  await one.out();
  await y.go(6);
  // Before the hand-over: refused.
  assert.match(
    await refusal(pauses.stop(on, iso(y.d(0)))),
    /booking\.inconsistentTimeline/u,
  );
  await pauses.stop(on, iso(y.d(8)));
  const collection = await s.job(one.id, 'Collect');
  await y.go(9);
  assert.equal(await y.pieces(), '2/1');
  const other = await y.hire(cedar, y.d(9, '10:00'), y.d(11));
  await other.move('agree');
  assert.match(await refusal(other.hold(y.p1)), TAKEN);
  await y.go(10);
  const done = await jobDone(collection, 'collected');
  assert.ok(done.done, done.review);
  assert.equal(await w.state(JOB, collection), 'done');
  assert.equal(await y.pieces(), '3/0');
  await billed(one, ['330.00']);
  await billed(one, ['330.00'], 'pressed again');
  const free = await y.hire(cedar, y.d(10, '10:00'), y.d(11));
  await free.move('agree');
  await free.hold(y.p1);
  // Without a recorded stop the rent ends when it was collected: 9 days.
  const two = await y.booked(alder, y.p2, y.d(11), y.d(20));
  await y.go(11);
  await two.out();
  await y.go(20);
  await jobDone(await s.job(two.id, 'Collect'), 'collected');
  await billed(two, ['510.00']);
  // Collected on day 7, a stop planned for day 8: 6 days, one week.
  const z = await s.scenario();
  const three = await z.booked(alder, z.p3, z.d(1), z.d(20));
  await z.go(1);
  await three.out();
  await z.go(6);
  await pauses.stop({ recordId: three.id }, iso(z.d(8)));
  await z.go(7);
  const early = await jobDone(await s.job(three.id, 'Collect'), 'collected');
  assert.ok(early.done, early.review);
  await billed(three, ['330.00']);
  // Undo: the stop is taken back before the collection; the rent runs on.
  const four = await z.booked(alder, z.p1, z.d(8), z.d(20));
  await z.go(8);
  await four.out();
  await z.go(10);
  await pauses.stop({ recordId: four.id }, iso(z.d(12)));
  await pauses.step({ recordId: four.id }, 'charge_go_on');
  await z.go(17);
  await jobDone(await s.job(four.id, 'Collect'), 'collected');
  await billed(four, ['510.00']);
}

/** S26 out of order while it is with the customer. */
export async function outOfOrder(s: Stock) {
  const { alder, pauses, billed } = s;
  const y = await s.scenario();
  const one = await y.booked(alder, y.p1, y.d(1), y.d(11));
  const on = { recordId: one.id };
  await y.go(1);
  await one.out();
  await y.go(5);
  assert.match(
    await refusal(pauses.down(on, iso(y.d(0)))),
    /booking\.inconsistentTimeline/u,
  );
  assert.match(
    await refusal(pauses.down(on, iso(y.d(6)))),
    /booking\.effectiveTimeOutsideBound/u,
  );
  await pauses.down(on, iso(y.d(4)));
  await y.go(6);
  // Down and not yet ended: stopped up to now.
  assert.match(await one.page(), /not charged: unit down \(since /u);
  await y.go(7);
  await pauses.step(on, 'works_again');
  await y.go(11);
  await backNow(s, one);
  await billed(one, ['330.00']);
  const [charge] = await s.w.charges(one.id);
  const [line] = await s.w.linesOf(INVOICE, charge!.invoice);
  assert.match(
    String(line!.values[`${N}field.${INVOICE}_lines_item`]),
    /^3 days not charged: unit down \(/u,
  );
  // Undo: the down time taken back before the bill is issued.
  await pauses.undo(on);
  await billed(one, ['600.00']);
}

/** S21 the delivery job puts the hire out; the collection job takes it back. */
export async function deliveryJob(s: Stock) {
  const { w, alder, birk, jobDone, billed } = s;
  const y = await s.scenario();
  const one = await y.booked(alder, y.p1, y.d(1), y.d(4));
  const job = await s.job(one.id, 'Bring it');
  await y.go(1, '10:15');
  const done = await jobDone(job, 'delivered');
  for (const id of [y.p1, y.depot]) assert.ok(done.review.includes(id));
  assert.equal(await w.state(JOB, job), 'done');
  assert.equal(await y.pieces(), '2/1');
  // The office was first with another one: the job moves no second pump.
  const two = await y.booked(birk, y.p2, y.d(2), y.d(4));
  const late = await s.job(two.id, 'Bring it');
  await y.go(2, '10:00');
  await two.out();
  assert.equal(await y.pieces(), '1/2');
  await y.go(2, '10:20');
  assert.notEqual(await w.state(JOB, late), 'done');
  const again = await jobDone(late, 'delivered');
  assert.ok(again.done, again.review);
  assert.equal(await w.state(JOB, late), 'done');
  assert.match(again.review, /"outcome":"alreadyOut"/u);
  assert.match(again.review, /"handedOverAt":"[^"]+T1[67]:00:00\+00:00"/u);
  assert.equal(await y.pieces(), '1/2');
  await y.go(4, '10:15');
  const back = await jobDone(await s.job(one.id, 'Collect'), 'collected');
  assert.ok(back.done);
  assert.equal(await y.pieces(), '2/1');
  await billed(one, ['270.00']);
  void HOUR;
}

/** S30 a charge for a pump that was lost, billed once and credited. */
export async function lostCharge(s: Stock) {
  const { w, alder, fee, press, issued, credit, balance } = s;
  const y = await s.scenario();
  const one = await y.booked(alder, y.p1, y.d(1), y.d(9));
  await y.go(1);
  await one.out();
  await y.go(3);
  await w.move(PUMP, y.p1, 'report_lost');
  // Nothing is charged for the pump by itself; a person adds the charge.
  assert.deepEqual(await press(one.id), []);
  const line = await fee(one.id, 'Pump lost', '1', '4500');
  assert.deepEqual(await press(one.id), ['4500.00']);
  assert.deepEqual(await press(one.id), ['4500.00'], 'billed twice');
  const invoice = await issued(one.id, y.d(3).slice(0, 10));
  assert.equal(await balance(INVOICE, invoice), '4500.00');
  await y.go(4);
  await credit(alder, invoice, '4500.00', y.d(4).slice(0, 10));
  assert.equal(await balance(INVOICE, invoice), '0.00');
  void line;
}

/** S40 two pumps on one order: a hire books one pump at a time. */
export async function twoPumps(s: Stock) {
  const { alder } = s;
  const y = await s.scenario();
  const one = await y.booked(alder, y.p1, y.d(1), y.d(11));
  assert.match(
    await refusal(one.hold(y.p2, y.d(1), y.d(5))),
    /booking\.slotOccupied/u,
  );
  assert.equal(await y.pieces(), '3/0');
}

/** S19 a delivery job with half an hour of recorded work is closed, and kept. */
export async function workKept(s: Stock) {
  const { w, alder } = s;
  const y = await s.scenario();
  const one = await y.booked(alder, y.p1, y.d(1), y.d(3));
  const job = await s.job(one.id, 'Bring it', { hours_worked: '0.5' });
  await one.cancel();
  await one.move('back_to_draft');
  await w.move(JOB, job, 'call_off');
  assert.equal(await w.state(JOB, job), 'called_off');
  const { values } = await w.world.read(JOB, job);
  assert.equal(Number(values[`${N}field.${JOB}_hours_worked`]), 0.5);
  assert.equal(await y.pieces(), '3/0');
  assert.deepEqual(await w.amounts(one.id), []);
}
