// postgres-suite: postgres-803 (estimate 150 s)
/**
 * DATES-CREDIT-1 on PostgreSQL: what the form that changes the dates of a
 * booking says is to be credited, and what its next charge bills, is what
 * Generate says and bills afterwards: also where the invoice was for another
 * booking whose hand-over was taken back.
 *
 * Worked out by hand: 90.00 a day, then 100.00 a day; 900.00 for 28 days, then
 * 800.00 agreed on one record. Stays and turns are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { handMark } from '../../packages/postgres-provider/src/billing-corrected.js';
import { COMPANY } from '../agent/agent-world.js';
import { done, put } from '../helpers/hire-corrections.js';
import { HIRE_INVOICE, hireInvoices } from '../helpers/hire-invoices.js';
import { confirm, named, publish } from '../helpers/price-kind.js';
import {
  controls,
  DAY,
  HOUR,
  withHires,
  words,
  type HireRule,
  type Hires,
} from '../helpers/rate-hires.js';

const NS = 'northstar.app:';
const STAYS = {
  local: 'custom_stays',
  label: 'Stays',
  tools: 'Rooms',
  schedule: 'end',
  rule: 'Room rate',
  units: ['day'],
  prices: ['90'],
  corrections: true,
  dates: true,
} as const satisfies HireRule;
/** Billed 28 days at a time, each at the price of the day it opens, which can
 * be agreed on one record. */
const TURNS = {
  local: 'custom_turns',
  label: 'Turns',
  tools: 'Bays',
  kinds: 'Sizes',
  schedule: 'days28',
  eachPeriod: true,
  rule: 'Bay rate',
  // A day costs so much that 28 days are always the cheapest.
  units: ['day', 'fourWeek'],
  prices: [],
  corrections: true,
  dates: true,
} as const satisfies HireRule;
type Hire = Awaited<ReturnType<Hires['hire']>>;
const slot = (type: typeof STAYS | typeof TURNS) =>
  `${type.local}_${type.tools.toLowerCase()}`;

/** The date of every invoice and credit: after all of the time. */
const LAST = '2026-06-30';
const FIRST = '2026-06-01T09:00';
const THIRD = '2026-06-03T09:00';
/** 3 June at noon: three started days since the first, one since that morning. */
const NOON = 2 * DAY + 3 * HOUR;
interface Dates {
  readonly start: string;
  readonly end: string;
}
/** Booked instead of the first one. */
const AGAIN: Dates = { start: '2026-06-03T16:00', end: '2026-06-06T15:00' };
/** The new dates: three days, two days, and three days of a third booking. */
const THREE: Dates = { start: '2026-06-03T17:00', end: '2026-06-06T17:00' };
/** The first booking, two days instead of three, while a day still costs 90.00:
 * from the hour its wrong hand-over was taken back, because hours that are over
 * are refused. */
const SHORTER: Dates = { start: '2026-06-03T14:30', end: '2026-06-05T14:30' };
const TWO: Dates = { start: AGAIN.start, end: '2026-06-05T09:00' };
const THIRD_BOOKING: Dates = {
  start: '2026-06-05T09:00',
  end: '2026-06-08T09:00',
};
const LATER: Dates = { start: '2026-06-05T10:00', end: '2026-06-08T10:00' };

const STANDS = 'An invoice that was issued does not change.';
const SETTLES =
  'An invoice that was issued does not change; the next charge settles the difference.';
const EARLIER = /is billed for an earlier booking of this record/u;
/** Generate's own sentence. */
const earlier = (cents: string, on = 'HI') =>
  `CAD ${cents} is billed for an earlier booking of this record whose hand-over was taken back: give a credit for CAD ${cents} on ${on}.`;
const price = (
  { end }: Dates,
  then: string,
  now: string | null,
  rest: string,
) =>
  `Price if it comes back on ${end.replace('T', ' ')}: CAD ${then} before tax. ${now === null ? 'That is the same as for the dates now.' : `For the dates now: CAD ${now}.`} It is billed by when it really goes out and comes back. ${rest}`;
/** The two invoices of one sentence in one order, whichever was numbered first. */
const sorted = (said: string) =>
  said.replace(
    'HI CAD 170.00, HI CAD 40.00 still stands',
    'HI CAD 40.00, HI CAD 170.00 still stands',
  );
/** Without the number of an invoice, which is made as it comes. */
const unnumbered = (said: string) => said.replace(/HI-\d+/gu, 'HI');
const sum = (all: readonly number[]) => all.reduce((a, b) => a + b, 0);
const utc = (civil: string) => `${civil}:00-06:00`;

/** The form that changes the dates: what it says of the price, and its yes. */
async function newDates(on: Hire, { start, end }: Dates) {
  const role = `${slot(STAYS)}_change_dates`;
  const action = { compositionAction: `${NS}action.${role}` };
  const form = await on.post(action);
  const taskToken = /name="taskToken" value="([^"]+)"/u.exec(form.html)?.[1];
  assert.ok(taskToken, words(form.html).slice(-900));
  const { html } = await on.post({
    ...action,
    taskToken,
    taskStage: 'prepare',
    [`${NS}input.${role}_when:start`]: start,
    [`${NS}input.${role}_when:end`]: end,
  });
  const preparedId = /name="preparedId" value="([^"]+)"/u.exec(html)?.[1];
  const raw = html
    .split(/<[^>]+>/u)
    .map((text) => words(text).trim())
    .find((text) =>
      /^(?:Price (?:if|for)|The price for|You may not see its price)/u.test(
        text,
      ),
    );
  assert.ok(preparedId && raw, words(html).slice(-1500));
  return {
    raw,
    says: unnumbered(raw),
    page: words(html),
    press: async () => {
      const pressed = await on.post({
        ...action,
        taskToken,
        preparedId,
        taskStage: 'confirm',
      });
      assert.match(words(pressed.html), /Change dates[^—]*: done/u);
    },
  };
}

test(
  'DATES-CREDIT-1: the form that changes the dates asks for the credit and names the charge that Generate does',
  { timeout: 1_200_000 },
  async (t) => {
    await withHires(
      'credit-of-new-dates',
      [STAYS, TURNS],
      false,
      async (w) => {
        const { app, pool, world, hire, customer } = w;
        const books = await hireInvoices({ app, pool, world });
        /** The newest price, published at a moment of the test's clock. */
        const publishedAt = async (at: string) => {
          const client = await pool.connect();
          try {
            await client.query('SET session_replication_role = replica');
            await client.query(
              `UPDATE platform.billing_rate_tables SET published_at=$1::timestamptz
                WHERE published_at=(SELECT max(published_at) FROM platform.billing_rate_tables)`,
              [at],
            );
            await client.query('RESET session_replication_role');
          } finally {
            client.release();
          }
        };
        const dayPrice = async (amount: string, at: string) => {
          await publish(first, null, [amount]);
          await publishedAt(at);
        };
        const first = await hire(STAYS, FIRST, 3);
        /** The test's clock, so many hours after that noon. */
        const at = (hours: number) => first.elapsed(NOON + hours * HOUR);
        const now = () => at(3.5);
        const step = async (on: Hire, verb: string, args: object) =>
          on.ref(await on.step(verb, args as never));
        const standing = async (on: Hire, states = ['confirmed', 'inUse']) => {
          const { rows } = await pool.query<{
            bookingId: string;
            revision: number;
          }>(
            `SELECT f.booking_id::text AS "bookingId",f.revision FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
              WHERE o.record_id=$1 AND f.state=ANY($2)`,
            [on.recordId, states],
          );
          return rows[0]!;
        };
        type Stay = Awaited<ReturnType<typeof billed>>;
        type Bill = {
          readonly invoice: string;
          readonly line: string;
          readonly cents: number;
        };
        /** What Generate drafted that is not issued yet, issued. */
        const issue = async (stay: { on: Hire; bills: Bill[] }) => {
          const drafted = (await stay.on.lines()).filter(
            ({ line }) => !stay.bills.some((bill) => bill.line === line),
          );
          assert.equal(drafted.length, 1, JSON.stringify(drafted));
          const [bill] = drafted.map((one) => ({
            ...one,
            cents: Number(one.cents),
          }));
          await books.issue(bill!, LAST, String(bill!.cents / 100));
          stay.bills.push(bill!);
        };
        /** Out from the first or the third of June until that noon, billed. */
        const billed = async (name: string, from = FIRST) => {
          const party = await customer(name);
          const on = await hire(STAYS, from, 3, party);
          await on.out(NOON - (from === FIRST ? 0 : 2 * DAY));
          await at(1);
          await on.generate();
          const stay = { on, party, bills: [] as Bill[], credited: 0 };
          await issue(stay);
          return stay;
        };
        const takeBack = async ({ on }: Stay) => {
          for (let k = 0; k < 2; k += 1)
            await done(
              (await put(on, 'never', undefined, slot(STAYS))).press(),
            );
        };
        /** The booking is called off and another one made. */
        const bookedAgain = async ({ on }: Stay, interval = AGAIN) => {
          await step(on, 'cancel', {
            ...on.ref(await standing(on)),
            reason: 'The wrong one',
          });
          const held = await step(on, 'hold', {
            resourceId: await on.unit(),
            quantity: '1',
            interval: { kind: 'time', ...interval },
          });
          await step(on, 'confirm', held);
        };
        const credit = async (stay: Stay, amount: number, bill = 0) => {
          await (
            await books.credit(
              stay.party,
              stay.bills[bill]!,
              String(amount),
              LAST,
            )
          ).issue();
          stay.credited += amount * 100;
        };
        /** 40.00 by hand on an invoice of its own, for its booking. */
        const billByHand = async (
          stay: Stay,
          states?: Parameters<typeof standing>[1],
        ) => {
          const mark = handMark(
            (await standing(stay.on, states)).bookingId,
            STAYS.rule,
          );
          const [invoice, line] = [randomUUID(), randomUUID()];
          const field = (name: string) => `${NS}field.${HIRE_INVOICE}_${name}`;
          await books.invoke(`${HIRE_INVOICE}_create`, {
            recordId: invoice,
            legalEntityId: COMPANY,
            values: { [field('currency')]: 'CAD' },
            relations: {
              [`${NS}relation.${HIRE_INVOICE}_customer`]: stay.party,
            },
          });
          await books.invoke(`${HIRE_INVOICE}_lines_create`, {
            recordId: line,
            legalEntityId: COMPANY,
            values: {
              [field('lines_item')]: `By hand ${mark}`,
              [field('lines_line_number')]: '1',
              [field('lines_amount')]: '40',
            },
            relations: {
              [`${NS}relation.${HIRE_INVOICE}_lines_parent`]: invoice,
            },
          });
          await books.issue({ invoice, line }, '2026-06-03', '40');
          stay.bills.push({ invoice, line, cents: 4000 });
        };
        /** Out and back, and what Generate says and bills then. */
        const outAndBilled = async (
          { on, bills }: Stay,
          out: number,
          back: number,
        ) => {
          await at(out);
          const goes = await step(on, 'start', {
            ...on.ref(await standing(on)),
            reason: null,
          });
          await at(back);
          await step(on, 'return', { ...goes, reason: null });
          await at(20 * 24);
          const { shown, press } = await on.prepare();
          await press();
          const drafted = (await on.lines()).filter(
            ({ line }) => !bills.some((bill) => bill.line === line),
          );
          const bill = sum(drafted.map(({ cents }) => Number(cents))) / 100;
          return { shown, bill: bill.toFixed(2) };
        };
        /** What the customer is asked in the end. */
        const ends = ({ bills, credited }: Stay) =>
          ((sum(bills.map(({ cents }) => cents)) - credited) / 100).toFixed(2);
        /** The sentence of the form, with its invoice, is in Generate's words. */
        const saidAlike = (raw: string, shown: string) => {
          const said =
            /CAD \d+\.\d\d is billed for an earlier booking of this record.*? on HI-\d+(?: or HI-\d+)*\./u.exec(
              raw,
            )?.[0];
          assert.ok(said, `the form does not say it: ${raw}`);
          assert.ok(shown.includes(said), `${said}\n${shown}`);
        };

        await dayPrice('90', '2024-01-01');
        const [whole, partly, same, sameCredited, stays, unseen, mixed] = [
          await billed('Whole'),
          await billed('Partly'),
          await billed('Same'),
          await billed('Same, credited'),
          await billed('Dates stay'),
          await billed('Unseen'),
          await billed('Same, by hand'),
        ] as const;
        const third = await billed('Third', THIRD);
        const byHand = await billed('By hand', THIRD);
        await billByHand(mixed, ['returned']);
        await credit(mixed, 100);
        await at(2);
        for (const stay of [
          mixed,
          whole,
          partly,
          same,
          sameCredited,
          stays,
          unseen,
          third,
          byHand,
        ])
          await takeBack(stay);
        await t.test(
          'the same booking out again, 100.00 credited and 40.00 by hand: the next charge bills 10.00, and the customer ends at 180.00',
          async () => {
            const asked = await newDates(mixed.on, SHORTER);
            const invoiced =
              'CAD 310.00 is invoiced (HI CAD 40.00, HI CAD 170.00 still stands) and CAD 100.00 of it was credited (HC CAD 100.00). It costs CAD 180.00, and CAD 210.00 stands billed. The next charge bills CAD 10.00 by itself. That is CAD 40.00 too much: give a credit for CAD 40.00 on HI or HI.';
            assert.equal(
              sorted(asked.says.replace(/HC-\d+/gu, 'HC')),
              price(SHORTER, '180.00', '270.00', `${STANDS} ${invoiced}`),
            );
            await asked.press();
            const { shown, bill } = await outAndBilled(mixed, 3, 43);
            assert.ok(
              sorted(unnumbered(shown).replace(/HC-\d+/gu, 'HC')).includes(
                invoiced,
              ),
              shown,
            );
            assert.equal(bill, '10.00');
            await credit(mixed, 40, 1);
            await issue(mixed);
            assert.equal(ends(mixed), '180.00');
          },
        );
        await dayPrice('100', utc('2026-06-03T14:00'));

        await t.test(
          'billed for another booking: all 270.00 is to be credited, and the customer ends at 200.00 for two days',
          async () => {
            await now();
            await whole.on.startAt(THIRD);
            await bookedAgain(whole);
            const asked = await newDates(whole.on, TWO);
            assert.equal(
              asked.says,
              price(TWO, '200.00', '300.00', `${STANDS} ${earlier('270.00')}`),
            );
            await asked.press();
            const { shown, bill } = await outAndBilled(whole, 5, 43);
            saidAlike(asked.raw, shown);
            assert.equal(bill, '200.00');
            await credit(whole, 270);
            await issue(whole);
            assert.equal(ends(whole), '200.00');
            assert.doesNotMatch(
              (await whole.on.prepare()).shown,
              /give a credit|by hand|earlier booking/u,
            );
          },
        );
        await t.test(
          'part of the credit was given before the form is opened: the other 170.00',
          async () => {
            await now();
            await credit(partly, 100);
            await partly.on.startAt(THIRD);
            await bookedAgain(partly);
            const asked = await newDates(partly.on, TWO);
            assert.equal(
              asked.says,
              price(TWO, '200.00', '300.00', `${STANDS} ${earlier('170.00')}`),
            );
            await asked.press();
            const { shown, bill } = await outAndBilled(partly, 5, 43);
            saidAlike(asked.raw, shown);
            assert.equal(bill, '200.00');
            await credit(partly, 170);
            await issue(partly);
            assert.equal(ends(partly), '200.00');
          },
        );
        for (const [name, stay, before, left] of [
          ['as before: the same booking out again', same, 0, '70.00'],
          [
            'as before: the same booking out again, 40.00 credited already',
            sameCredited,
            40,
            '30.00',
          ],
        ] as const)
          await t.test(`${name}, only the difference`, async () => {
            await now();
            if (before) await credit(stay, before);
            const asked = await newDates(stay.on, TWO);
            const stands = (270 - before).toFixed(2);
            const credits = before
              ? ` and CAD ${before.toFixed(2)} of it was credited (HC CAD ${before.toFixed(2)})`
              : '';
            assert.equal(
              asked.says.replace(/HC-\d+/gu, 'HC'),
              price(
                TWO,
                '200.00',
                '270.00',
                `${STANDS} CAD 270.00 is invoiced (HI CAD ${stands} still stands)${credits}. It costs CAD 200.00, and CAD ${stands} stands billed. That is CAD ${left} too much: give a credit for CAD ${left} on HI.`,
              ),
            );
            await asked.press();
            const { shown, bill } = await outAndBilled(stay, 5, 43);
            assert.match(
              unnumbered(shown),
              new RegExp(
                `That is CAD ${left} too much.*give a credit for CAD ${left} on HI\\.`,
                'u',
              ),
            );
            assert.doesNotMatch(shown, EARLIER);
            assert.equal(bill, '0.00');
            await credit(stay, Number(left));
            assert.equal(ends(stay), '200.00');
          });
        await t.test(
          'a third booking after two were taken back: what stands of both is to be credited',
          async () => {
            await now();
            await bookedAgain(third);
            const second = await outAndBilled(third, 4.5, 24);
            await issue(third);
            await at(25);
            await takeBack(third);
            await bookedAgain(third, THIRD_BOOKING);
            // 90.00 for the first; the second went out on another day too.
            const both = (90 + Number(second.bill)).toFixed(2);
            t.diagnostic(`the second was billed ${second.bill}`);
            const asked = await newDates(third.on, LATER);
            assert.equal(
              asked.says,
              price(
                LATER,
                '300.00',
                '270.00',
                `${STANDS} ${earlier(both, 'HI or HI')}`,
              ),
            );
            await asked.press();
            const { shown, bill } = await outAndBilled(third, 47, 117);
            saidAlike(asked.raw, shown);
            assert.equal(bill, '300.00');
            await credit(third, 90, 0);
            await credit(third, Number(second.bill), 1);
            await issue(third);
            assert.equal(ends(third), '300.00');
          },
        );
        await t.test(
          'billed by hand beside it: the next charge bills 300.00, and what is by hand still counts',
          async () => {
            await now();
            await bookedAgain(byHand);
            await billByHand(byHand);
            const asked = await newDates(byHand.on, THREE);
            assert.equal(
              asked.says,
              price(
                THREE,
                '300.00',
                '270.00',
                `${STANDS} ${earlier('90.00')} CAD 40.00 is invoiced (HI CAD 40.00 still stands). It costs CAD 300.00, and CAD 40.00 stands billed. The next charge bills CAD 300.00 by itself. That is CAD 40.00 too much: give a credit for CAD 40.00 on HI.`,
              ),
            );
            await asked.press();
            const { shown, bill } = await outAndBilled(byHand, 6, 70);
            saidAlike(asked.raw, shown);
            assert.equal(bill, '300.00');
          },
        );
        await t.test(
          'the dates stay as they are: Generate bills what the form names for the dates now',
          async () => {
            await now();
            await bookedAgain(stays);
            const asked = await newDates(stays.on, THREE);
            assert.equal(
              asked.says,
              price(
                THREE,
                '300.00',
                '270.00',
                `${STANDS} ${earlier('270.00')}`,
              ),
            );
            // The form is left without a yes.
            const { shown, bill } = await outAndBilled(stays, 5, 70);
            t.diagnostic(`for the dates now 270.00, billed ${bill}`);
            assert.equal(bill, '270.00');
            saidAlike(asked.raw, shown);
            // So does the form that corrects its return.
            const correction = await put(
              stays.on,
              'back',
              '2026-06-06T09:00',
              slot(STAYS),
            );
            saidAlike(correction.shown, shown);
          },
        );
        await t.test(
          'who may not read the prices, or the invoices, is told none of it',
          async () => {
            await now();
            await bookedAgain(unseen);
            const without = async (permission: string) => {
              const change = (to: string) =>
                pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at=${to}
                    WHERE permission_id LIKE $1`,
                  [`${NS}permission.${permission}`],
                );
              const changed = await change('transaction_timestamp()');
              assert.ok(changed.rowCount, permission);
              try {
                return await newDates(unseen.on, TWO);
              } finally {
                await change('NULL');
              }
            };
            const noPrice = await without(`${STAYS.local}%billing_quote`);
            assert.equal(
              noPrice.says,
              'You may not see its price. Ask somebody who may before you confirm.',
            );
            assert.doesNotMatch(noPrice.page, /CAD \d|earlier booking|HI-\d/u);
            const noInvoice = await without(`${HIRE_INVOICE}_read`);
            assert.equal(
              noInvoice.says,
              price(
                TWO,
                '180.00',
                '270.00',
                'An invoice that was issued does not change; ask somebody who may see it whether a credit is needed.',
              ),
            );
            assert.doesNotMatch(noInvoice.page, /earlier booking|HI-\d/u);
          },
        );
        await t.test(
          'nothing was billed for the first booking: no word of it',
          async () => {
            const on = await hire(STAYS, THIRD, 3);
            await on.out(3 * HOUR);
            await at(2);
            const stay = { on, party: '', bills: [], credited: 0 };
            await takeBack(stay);
            await now();
            await bookedAgain(stay);
            assert.equal(
              (await newDates(on, THREE)).says,
              price(THREE, '300.00', null, SETTLES),
            );
          },
        );
        await t.test(
          'a draft of 900.00 waits while 800.00 was agreed: the next charge bills 800.00',
          async () => {
            const on = await hire(TURNS as never, FIRST, 70);
            const small = await named(w, 'sizes', 'Small');
            on.next.kind = small;
            on.next.booking = await on.book();
            await publish(on, 'group', ['500', '900']);
            await publishedAt('2024-01-02');
            await on.out(null);
            await on.elapsed(28 * DAY + HOUR);
            await on.generate();
            const stay = { on, bills: [] as Bill[] };
            await issue(stay);
            await on.elapsed(55 * DAY);
            await step(on, 'return', {
              ...on.ref(await standing(on)),
              reason: null,
            });
            await on.elapsed(56 * DAY + HOUR);
            await on.generate();
            assert.deepEqual(
              (await on.lines()).map(({ cents }) => cents),
              ['90000', '90000'],
            );
            await confirm(
              on,
              await on.post({
                ...controls(
                  await on.get(true),
                  'name="priceAmount0"',
                  'name="priceKind" value="record"',
                ),
                priceAmount0: '500',
                priceAmount1: '800',
              }),
            );
            await publishedAt(utc('2026-07-27T09:30'));
            await on.elapsed(57 * DAY);
            const correction = await put(
              on,
              'back',
              '2026-07-25T10:00',
              slot(TURNS),
            );
            const said = unnumbered(correction.shown);
            assert.ok(
              said.includes('Price: CAD 1700.00 before tax.'),
              said.slice(-1500),
            );
            assert.ok(
              said.includes(
                'CAD 900.00 is invoiced (HI CAD 900.00 still stands). The next charge bills the other CAD 800.00.',
              ),
              said.slice(-1500),
            );
            await done(correction.press());
            await on.generate();
            const live = (await on.lines()).filter(
              ({ line }) => !stay.bills.some((bill) => bill.line === line),
            );
            t.diagnostic(live.map(({ cents }) => cents).join());
            // The draft of 900.00 is drafted again, for 800.00.
            const { rows } = await pool.query<{ cents: string }>(
              `SELECT l.cents::text AS cents FROM platform.billing_charge_lines l
                 JOIN platform.open_item_supplied_lines s USING (line_id)
                WHERE l.line_id=ANY($1::uuid[]) AND s.released_at IS NULL`,
              [live.map(({ line }) => line)],
            );
            assert.deepEqual(
              rows.map(({ cents }) => cents),
              ['80000'],
            );
          },
        );
      },
      { onTestClock: true, installed: true, credits: true },
    );
  },
);
