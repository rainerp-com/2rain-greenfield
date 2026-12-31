// postgres-suite: postgres-781 (estimate 150 s)
/**
 * DATES-PRICE-1 on PostgreSQL: the form that changes the dates of a booking
 * names what the next bill will ask, also after a hand-over that was billed was
 * taken back and the price changed since; what is billed too much or still owed
 * is reckoned beside it (DATES-CREDIT-1: credit-of-new-dates.test.ts).
 *
 * Worked out by hand: 90.00 a day, then 100.00 a day; a cart also has one fee of
 * 20.00. Hires and carts are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { handMark } from '../../packages/postgres-provider/src/billing-corrected.js';
import { COMPANY } from '../agent/agent-world.js';
import { done, put } from '../helpers/hire-corrections.js';
import { HIRE_INVOICE, hireInvoices } from '../helpers/hire-invoices.js';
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
const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'end',
  rule: 'Day rate',
  units: ['day'],
  prices: ['90'],
  corrections: true,
  dates: true,
  chargeStop: true,
} as const satisfies HireRule;
/** Two price rules: by the day, and one amount. */
const LOANS = {
  local: 'custom_loans',
  label: 'Loans',
  tools: 'Carts',
  schedule: 'end',
  rule: 'Loan rate',
  units: ['day'],
  prices: ['90'],
  corrections: true,
  dates: true,
  fee: 'Cleaning',
} as const satisfies HireRule;
/** Billed for the agreed time, whenever it goes out. */
const DEALS = {
  local: 'custom_deals',
  label: 'Deals',
  tools: 'Drills',
  schedule: 'end',
  rule: 'Deal rate',
  units: ['day'],
  prices: ['90'],
  dates: true,
  agreed: true,
} as const satisfies HireRule;
type Type = typeof HIRES | typeof LOANS | typeof DEALS;
type Hire = Awaited<ReturnType<Hires['hire']>>;
const slot = (type: Type) => `${type.local}_${type.tools.toLowerCase()}`;

const FIRST = '2026-06-01T09:00';
const THIRD = '2026-06-03T09:00';
/** Every hire is back on 3 June at noon: three started days for one that began
 * on the first, one for one that began that morning. */
const NOON = (from: string) => (from === FIRST ? 2 * DAY : 0) + 3 * HOUR;
/** Booked instead of the first one. */
const AGAIN = { start: '2026-06-03T16:00', end: '2026-06-06T15:00' };
/** The new dates: three days again, from an hour later. */
const NEW = { start: '2026-06-03T17:00', end: '2026-06-06T17:00' };
/** Only another end: two days, where three were billed. */
const TWO_DAYS = { start: AGAIN.start, end: '2026-06-05T09:00' };
/** Out since the first: until a later day. */
const LONGER = { start: FIRST, end: '2026-06-08T09:00' };
const STAYS = 'An invoice that was issued does not change.';
const SETTLES =
  'An invoice that was issued does not change; the next charge settles the difference.';
/** DATES-CREDIT-1: what was billed for an earlier booking, in Generate's words. */
const earlier = (cents: string) =>
  `CAD ${cents} is billed for an earlier booking of this record whose hand-over was taken back: give a credit for CAD ${cents} on HI.`;
/** What the form says of a rule by use; null: the price does not change. */
const price = (
  { end }: { readonly end: string },
  then: string,
  now: string | null,
  rest: string,
) =>
  `Price if it comes back on ${end.replace('T', ' ')}: CAD ${then} before tax. ${now === null ? 'That is the same as for the dates now.' : `For the dates now: CAD ${now}.`} It is billed by when it really goes out and comes back. ${rest}`;
const utc = (civil: string) => `${civil}:00-06:00`;
const sum = (all: readonly number[]) => all.reduce((a, b) => a + b, 0);

/** The price of new dates on the form: what it says, and its yes. */
async function newDates(
  on: Hire,
  { start, end }: { readonly start: string; readonly end: string },
  type: Type = HIRES,
) {
  const role = `${slot(type)}_change_dates`;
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
  const says = html
    .split(/<[^>]+>/u)
    .map((text) => words(text).trim())
    .find((text) => /^(?:Price (?:if|for)|The price for) /u.test(text));
  assert.ok(preparedId && says, words(html).slice(-1500));
  return {
    /** Without the number of an invoice, which is made as it comes. */
    says: says.replace(/HI-\d+/gu, 'HI'),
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
/** The price it names for the new dates. */
const named = (says: string) => {
  const [, then] = /: CAD (\d+\.\d\d) before tax\./u.exec(says) ?? [];
  assert.ok(then, says);
  return then;
};

test(
  'DATES-PRICE-1: the form that changes the dates names what the next bill asks',
  { timeout: 1_200_000 },
  async (t) => {
    await withHires(
      'price-of-new-dates',
      [HIRES, LOANS, DEALS],
      false,
      async ({ app, pool, world, hire, customer }) => {
        const publish = async (
          on: Hire,
          rule: string,
          amount: string,
          at: string,
        ) => {
          const form = controls(
            await on.get(true),
            'name="priceAmount0"',
            `name="pricePlan" value="${rule}"`,
          );
          const shown = await on.post({
            ...form,
            priceAmount0: amount,
            priceFrom: '2026-01-01',
          });
          const answer = await on.post(
            controls(shown.html, 'confirmationGrant'),
          );
          assert.equal(answer.status, 303, words(answer.html));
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
        /** The test's clock, so many hours after that noon. */
        const at = (hours: number) => first.elapsed(NOON(FIRST) + hours * HOUR);
        /** The booking that stands on it. */
        const standing = async (on: Hire) => {
          const { rows } = await pool.query<{
            bookingId: string;
            revision: number;
          }>(
            `SELECT f.booking_id::text AS "bookingId",f.revision FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
              WHERE o.record_id=$1 AND f.state IN ('confirmed','inUse')`,
            [on.recordId],
          );
          return rows[0]!;
        };
        const step = async (on: Hire, verb: string, args: object) =>
          on.ref(await on.step(verb, args as never));
        const cents = async (on: Hire) =>
          (await on.lines()).map((line) => Number(line.cents));
        const takeBack = async (on: Hire, type: Type = HIRES, times = 2) => {
          await at(2);
          for (let k = 0; k < times; k += 1)
            await done((await put(on, 'never', undefined, slot(type))).press());
        };
        /** Out for three started days, and billed for them. */
        const billed = async (
          { type = HIRES as Type, issued = true, days = 3, from = THIRD } = {},
          party?: string,
        ) => {
          const on = await hire(type, from, days, party);
          await on.out(NOON(from));
          await at(1);
          await on.generate();
          if (issued) await on.issue();
          return on;
        };
        /** The first booking is called off and another one made. */
        const bookedAgain = async (on: Hire) => {
          await step(on, 'cancel', {
            ...on.ref(await standing(on)),
            reason: 'The wrong one',
          });
          const held = await step(on, 'hold', {
            resourceId: await on.unit(),
            quantity: '1',
            interval: { kind: 'time', ...AGAIN },
          });
          await step(on, 'confirm', held);
        };
        const now = () => at(3.5);
        /** Out and back at the new dates, and everything it is billed after. */
        const outAndBilled = async (on: Hire, days: number, type: Type) => {
          if (type === DEALS) {
            await at(20 * 24);
            const shown = await on.generate();
            return { shown, cents: sum(await cents(on)) };
          }
          await at(5);
          const out = await step(on, 'start', {
            ...on.ref(await standing(on)),
            reason: null,
          });
          await at(days * 24 - 5);
          await step(on, 'return', { ...out, reason: null });
          await at(20 * 24);
          const { shown, press } = await on.prepare();
          await press();
          return { shown, cents: sum(await cents(on)) };
        };
        /** An invoice a person makes, issued, for the booking that stands. */
        const books = await hireInvoices({ app, pool, world });
        const byHand = async (on: Hire, party: string, amount: string) => {
          const mark = handMark((await standing(on)).bookingId, HIRES.rule);
          const [invoice, line] = [randomUUID(), randomUUID()];
          const field = (name: string) => `${NS}field.${HIRE_INVOICE}_${name}`;
          await books.invoke(`${HIRE_INVOICE}_create`, {
            recordId: invoice,
            legalEntityId: COMPANY,
            values: { [field('currency')]: 'CAD' },
            relations: { [`${NS}relation.${HIRE_INVOICE}_customer`]: party },
          });
          await books.invoke(`${HIRE_INVOICE}_lines_create`, {
            recordId: line,
            legalEntityId: COMPANY,
            values: {
              [field('lines_item')]: `By hand ${mark}`,
              [field('lines_line_number')]: '1',
              [field('lines_amount')]: amount,
            },
            relations: {
              [`${NS}relation.${HIRE_INVOICE}_lines_parent`]: invoice,
            },
          });
          await books.issue({ invoice, line }, '2026-06-03', amount);
        };

        const first = await hire(HIRES, FIRST, 3);
        const loan = await hire(LOANS, FIRST, 3);
        const deal = await hire(DEALS, FIRST, 3);
        await publish(first, HIRES.rule, '90', '2024-01-01');
        await publish(loan, LOANS.rule, '90', '2024-01-01');
        await publish(loan, LOANS.fee, '20', '2024-01-02');
        await publish(deal, DEALS.rule, '90', '2024-01-01');
        const people = [
          await customer('By hand one'),
          await customer('By hand two'),
        ] as const;

        const moved = await billed();
        const shorter = await billed({ from: FIRST });
        const drafted = await billed({ issued: false });
        const sameBooking = await billed();
        const twice = await billed();
        const loanMoved = await billed({ type: LOANS });
        const handAgain = await billed({}, people[0]);
        for (const on of [
          moved,
          shorter,
          drafted,
          sameBooking,
          twice,
          handAgain,
        ])
          await takeBack(on);
        await takeBack(loanMoved, LOANS);
        const otherCustomer = await billed();
        await takeBack(otherCustomer);
        /** Agreed for that morning alone and drafted at noon; booked longer. */
        const agreed = await hire(DEALS, THIRD, 0.1);
        await agreed.book(3);
        await at(1);
        await agreed.generate();
        // Only the return is taken back: it is out, billed, and put right.
        const corrected = await billed({ days: 5, from: FIRST });
        const handOut = await billed({ days: 5, from: FIRST }, people[1]);
        for (const on of [corrected, handOut]) await takeBack(on, HIRES, 1);
        const loanOut = await billed({ type: LOANS, days: 5, from: FIRST });
        await takeBack(loanOut, LOANS, 1);
        const out = await hire(HIRES, FIRST, 5);
        await out.out(null);
        const stopped = await hire(HIRES, FIRST, 5);
        await stopped.out(null);
        await stopped.elapsed(DAY + HOUR);
        await step(stopped, 'charge_stop', {
          ...stopped.ref(await standing(stopped)),
          reason: 'They called',
          pauseReason: 'operatorRequested',
        });
        const neverOut = await hire(HIRES, THIRD, 3);
        await neverOut.book();
        await at(2);
        await publish(first, HIRES.rule, '100', utc('2026-06-03T14:00'));
        await publish(loan, LOANS.rule, '100', utc('2026-06-03T14:01'));
        await publish(deal, DEALS.rule, '100', utc('2026-06-03T14:02'));

        /** Asked on the form, taken, then really out, back and billed. */
        const asBilled = async (
          on: Hire,
          dates: typeof NEW,
          days: number,
          /** What was billed for the hand-over that was taken back. */
          before: number,
          type: Type = HIRES,
        ) => {
          const asked = await newDates(on, dates, type);
          t.diagnostic(asked.says);
          await asked.press();
          const bill = await outAndBilled(on, days, type);
          const real = ((bill.cents - before) / 100).toFixed(2);
          t.diagnostic(`asked ${named(asked.says)}, billed ${real}`);
          assert.equal(named(asked.says), real, 'asked is not billed');
          return { says: asked.says, shown: bill.shown };
        };

        /** Billed, taken back and booked again: the invoice is of another
         * booking, and what is booked now is billed whole. */
        await t.test(
          'billed, taken back and booked again: 300.00, as the bill asks',
          async () => {
            await now();
            await bookedAgain(moved);
            const { says } = await asBilled(moved, NEW, 3, 9000);
            assert.equal(
              says,
              price(NEW, '300.00', '270.00', `${STAYS} ${earlier('90.00')}`),
            );
          },
        );
        await t.test('only a draft was made for the first one', async () => {
          await now();
          const { says } = await asBilled(drafted, NEW, 3, 9000);
          assert.equal(says, price(NEW, '300.00', '270.00', SETTLES));
        });
        await t.test(
          'a draft by the agreed time, before the change',
          async () => {
            await now();
            const { says } = await asBilled(agreed, NEW, 3, 9000, DEALS);
            assert.equal(
              says,
              `Price for the new dates: CAD 300.00 before tax. For the dates now: CAD 90.00. ${SETTLES}`,
            );
          },
        );
        await t.test('two price rules: both are asked so', async () => {
          await now();
          await bookedAgain(loanMoved);
          const { says } = await asBilled(loanMoved, NEW, 3, 11000, LOANS);
          assert.equal(
            says,
            price(
              NEW,
              '320.00',
              '290.00',
              `${STAYS} ${earlier('20.00')} ${earlier('90.00')}`,
            ),
          );
        });
        await t.test(
          'the same booking, moved: the bill keeps the price it was billed at, and so does the form',
          async () => {
            await now();
            const { says } = await asBilled(sameBooking, NEW, 3, 0);
            assert.equal(says, price(NEW, '270.00', null, SETTLES));
          },
        );
        await t.test(
          'for less than was billed for another booking: all of it is to be credited, as Generate says',
          async () => {
            await now();
            await shorter.startAt(THIRD);
            await bookedAgain(shorter);
            const { says, shown } = await asBilled(shorter, TWO_DAYS, 2, 27000);
            assert.equal(
              says,
              price(
                TWO_DAYS,
                '200.00',
                '300.00',
                `${STAYS} ${earlier('270.00')}`,
              ),
            );
            assert.match(
              shown,
              /CAD 270\.00 is billed for an earlier booking of this record whose hand-over was taken back: give a credit for CAD 270\.00/u,
            );
          },
        );
        await t.test(
          'two hand-overs that were both taken back: no price, and why',
          async () => {
            await now();
            await bookedAgain(twice);
            await at(4.5);
            const goes = await step(twice, 'start', {
              ...twice.ref(await standing(twice)),
              reason: null,
            });
            await at(24);
            await step(twice, 'return', { ...goes, reason: null });
            await twice.generate();
            await twice.issue();
            for (let k = 0; k < 2; k += 1)
              await done((await put(twice, 'never')).press());
            assert.equal(
              (await newDates(twice, NEW)).says,
              'The price for these dates could not be worked out. It has more than one hand-over that was taken back, so what its next charge keeps cannot be told.',
            );
          },
        );
        await t.test(
          'billed by hand after a booking was taken back: it counts, and the next charge bills all of the time',
          async () => {
            await now();
            await bookedAgain(handAgain);
            await byHand(handAgain, people[0], '40');
            assert.equal(
              (await newDates(handAgain, NEW)).says,
              price(
                NEW,
                '300.00',
                '270.00',
                `${STAYS} ${earlier('90.00')} CAD 40.00 is invoiced (HI CAD 40.00 still stands). It costs CAD 300.00, and CAD 40.00 stands billed. The next charge bills CAD 300.00 by itself. That is CAD 40.00 too much: give a credit for CAD 40.00 on HI.`,
              ),
            );
          },
        );
        await t.test(
          'as before: billed by hand beside a return that was taken back',
          async () => {
            await now();
            await byHand(handOut, people[1], '40');
            assert.equal(
              (await newDates(handOut, LONGER)).says,
              price(
                LONGER,
                '630.00',
                '450.00',
                `${STAYS} CAD 310.00 is invoiced (HI CAD 40.00, HI CAD 270.00 still stands). It costs CAD 270.00 by now, and CAD 310.00 stands billed. That is CAD 40.00 too much: time still to come may use it up; once it is back, for what is left give a credit for CAD 40.00 on HI or HI.`,
              ),
            );
          },
        );
        await t.test(
          'an invoice of the customer before: the form stays as it was',
          async () => {
            await now();
            // As it stands stored: no page of these types moves the link.
            const {
              rows: [stored],
            } = await pool.query<{ table: string; customer: string }>(
              `SELECT ent->>'physicalTableName' AS "table", rel#>>'{relationColumn,physicalName}' AS customer
                 FROM platform.active_release_pointers p,
                      LATERAL north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload') storage,
                      jsonb_array_elements(storage->'entities') ent, jsonb_array_elements(storage->'relations') rel
                WHERE ent->>'entityId'=$1 AND rel->>'relationId'=$2`,
              [
                `${NS}entity.${HIRES.local}`,
                `${NS}relation.${HIRES.local}_customer`,
              ],
            );
            const moved = await pool.query(
              `UPDATE north_star_module."${stored!.table}" SET "${stored!.customer}"=$2, revision=revision+1 WHERE record_id=$1`,
              [otherCustomer.recordId, people[1]],
            );
            assert.equal(moved.rowCount, 1);
            assert.equal(
              (await newDates(otherCustomer, NEW)).says,
              price(NEW, '300.00', null, SETTLES),
            );
          },
        );
        // What the form said before this change, to the word.
        for (const [name, on, type, dates, says] of [
          [
            'never out',
            neverOut,
            HIRES,
            NEW,
            price(NEW, '300.00', null, SETTLES),
          ],
          [
            'out, and not billed yet',
            out,
            HIRES,
            LONGER,
            price(LONGER, '700.00', '500.00', SETTLES),
          ],
          [
            'out, billed and put right: the next bill keeps its price',
            corrected,
            HIRES,
            LONGER,
            price(
              LONGER,
              '630.00',
              '450.00',
              `${STAYS} CAD 270.00 is invoiced (HI CAD 270.00 still stands). Nothing more is owed.`,
            ),
          ],
          [
            'out with a stop',
            stopped,
            HIRES,
            LONGER,
            price(LONGER, '200.00', null, SETTLES),
          ],
          [
            'out with two price rules',
            loanOut,
            LOANS,
            LONGER,
            price(
              LONGER,
              '650.00',
              '470.00',
              `${STAYS} CAD 20.00 is invoiced (HI CAD 20.00 still stands). Nothing more is owed. CAD 270.00 is invoiced (HI CAD 270.00 still stands). Nothing more is owed.`,
            ),
          ],
        ] as const)
          await t.test(`as before: ${name}`, async () => {
            await now();
            const asked = await newDates(on, dates, type);
            assert.equal(asked.says, says);
            if (on !== corrected) return;
            // Back on 8 June: seven days at the price of the first three.
            await asked.press();
            await at(4 * 24 + 20);
            await step(on, 'return', {
              ...on.ref(await standing(on)),
              reason: null,
            });
            await at(20 * 24);
            await on.generate();
            assert.equal(sum(await cents(on)), 63000);
          });
      },
      { onTestClock: true, installed: true },
    );
  },
);
