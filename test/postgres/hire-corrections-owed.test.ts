// postgres-suite: postgres-114 (estimate 528 s)
/**
 * HIRE-CORRECT-1, review round 1: whose charge an invoice was, and what of a
 * credit is owed again. Worked out by hand at 30.00 for each started day: 7 days
 * are 210.00, 5 days 150.00, 8 days 240.00 and one day 30.00.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { usedOn } from '../helpers/credit-ahead-world.js';
import { done, put, says } from '../helpers/hire-corrections.js';
import {
  HIRE_INVOICE,
  hireInvoices,
  publishedEarlier,
} from '../helpers/hire-invoices.js';
import {
  controls,
  DAY,
  type HireRule,
  type Hires,
  withHires,
  words,
} from '../helpers/rate-hires.js';
import { readyPages } from '../helpers/ready-to-bill.js';

const NS = 'northstar.app:';
const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'end',
  rule: 'Day rate',
  units: ['day'],
  prices: ['30'],
  corrections: true,
} as const satisfies HireRule;
const AGREED = '2026-05-04T10:00';
type Hire = Awaited<ReturnType<Hires['hire']>>;

test(
  'what was billed belongs to its booking, and what of a credit is owed again is said by the day',
  { timeout: 1_200_000 },
  async (t) => {
    await withHires(
      'hire-corrections-owed',
      [HIRES],
      false,
      async (hires) => {
        const { app, pool, world, hire, customer } = hires;
        const first = await hire(HIRES, AGREED, 2);
        const form = controls(
          await first.get(true),
          'name="priceAmount0"',
          `name="pricePlan" value="${HIRES.rule}"`,
        );
        const priced = await first.post({
          ...form,
          priceAmount0: '30',
          priceFrom: '2026-01-01',
        });
        assert.equal(
          (await first.post(controls(priced.html, 'confirmationGrant'))).status,
          303,
          words(priced.html),
        );
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const { use } = usedOn(books);
        const ready = readyPages({ app, pool }, HIRES.local);
        const credit = async (
          party: string,
          line: Parameters<typeof books.credit>[1],
          amount: string,
          day = '2026-05-12',
        ) => (await books.credit(party, line, amount, day)).issue();
        /** Out for 7 days, back, and 210.00 issued on day 8. */
        const issued = async (name: string) => {
          const party = await customer(name);
          const on = await hire(HIRES, AGREED, 90, party);
          await on.out(7 * DAY);
          await on.elapsed(8 * DAY);
          await on.generate();
          const [line] = await ready.standing(on);
          assert.equal(line!.cents, '21000');
          await books.issue(line!, '2026-05-12', '210');
          return { party, on, line: line! };
        };
        const takeBack = async (on: Hire) => {
          await done((await put(on, 'never')).press());
          await done((await put(on, 'never')).press());
        };
        /** A booking step by the record's own operation. */
        const step = async (on: Hire, verb: string, args: object) => {
          const result = await world.invoke(`custom_hires_tools_${verb}`, {
            recordId: on.recordId,
            expectedRevision: (await world.read(HIRES.local, on.recordId))
              .revision,
            arguments: args as never,
          });
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          const { bookingId, revision } = result.capabilityResult as {
            bookingId: string;
            revision: number;
          };
          return { bookingId, bookingRevision: revision };
        };
        /** The booking is called off, and the right unit is booked, goes out on
         * that day and is back 5 days later. */
        const bookedAgain = async (on: Hire, day = 9) => {
          const { rows } = await pool.query<{ id: string; revision: number }>(
            `SELECT f.booking_id::text AS id,f.revision FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`,
            [on.recordId],
          );
          await step(on, 'cancel', {
            bookingId: rows[0]!.id,
            bookingRevision: rows[0]!.revision,
            reason: 'The wrong one',
          });
          const held = await step(on, 'hold', {
            resourceId: await on.unit(),
            quantity: '1',
            interval: {
              kind: 'time',
              start: `2026-05-${String(4 + day).padStart(2, '0')}T10:00`,
              end: '2026-06-13T10:00',
            },
          });
          const agreed = await step(on, 'confirm', held);
          await on.elapsed(day * DAY);
          const out = await step(on, 'start', { ...agreed, reason: null });
          await on.elapsed((day + 5) * DAY);
          await step(on, 'return', { ...out, reason: null });
        };
        /** An invoice a person makes: one line, issued. */
        const byHand = async (party: string, amount: string, text: string) => {
          const [invoice, line] = [randomUUID(), randomUUID()];
          const field = (name: string) => `${NS}field.${HIRE_INVOICE}_${name}`;
          await books.invoke(`${HIRE_INVOICE}_create`, {
            recordId: invoice,
            legalEntityId: COMPANY,
            values: { [field('currency')]: 'CAD' },
            relations: {
              [`${NS}relation.${HIRE_INVOICE}_customer`]: party,
            },
          });
          await books.invoke(`${HIRE_INVOICE}_lines_create`, {
            recordId: line,
            legalEntityId: COMPANY,
            values: {
              [field('lines_item')]: text,
              [field('lines_amount')]: amount,
              [field('lines_line_number')]: '1',
            },
            relations: {
              [`${NS}relation.${HIRE_INVOICE}_lines_parent`]: invoice,
            },
          });
          await books.issue({ invoice, line }, '2026-05-18', amount);
          return { invoice, line };
        };
        const markIn = (shown: string) => {
          const mark = /write “([0-9A-F]{8})”/u.exec(shown)?.[1];
          assert.ok(
            mark,
            `what is owed again is not said, with no mark for a bill by hand: ${shown}`,
          );
          return mark;
        };
        const cents = async (on: Hire) =>
          (await on.lines()).map((l) => l.cents).sort();

        await t.test(
          'the credited charge of a booking that was called off takes nothing off the next one: 150.00 is drafted',
          async () => {
            const { on, party, line } = await issued('Booked again');
            await takeBack(on);
            await credit(party, line, '210');
            await bookedAgain(on);
            const shown = await on.generate();
            assert.doesNotMatch(shown, /Nothing new to charge|by hand/u);
            says(shown, 'CAD 150.00');
            assert.deepEqual(await cents(on), ['15000', '21000']);
            says(await on.prepare().then((p) => p.shown), 'Nothing new to');
          },
        );

        await t.test(
          'what of that charge is not credited yet is said beside the next one, and never taken off it',
          async () => {
            const { on, party, line } = await issued('Half credited');
            await takeBack(on);
            await credit(party, line, '60');
            await bookedAgain(on);
            says(
              await on.generate(),
              'CAD 150.00 is billed for an earlier booking of this record whose hand-over was taken back: give a credit for CAD 150.00 on ',
            );
            assert.deepEqual(await cents(on), ['15000', '21000']);
          },
        );

        await t.test(
          'credited before or after it is taken back, and out again on the same booking for 5 days: the next charge bills 150.00, once, and nothing is by hand',
          async () => {
            for (const first of ['credit', 'takeBack']) {
              const { on, party, line } = await issued(`Again, ${first} first`);
              if (first === 'credit') await credit(party, line, '210');
              await takeBack(on);
              if (first !== 'credit') await credit(party, line, '210');
              says(await on.refused(), 'What was billed was credited.');
              await on.elapsed(9 * DAY);
              await on.move('start');
              await on.elapsed(10 * DAY);
              assert.doesNotMatch(
                words(await on.get()),
                /by hand|CAD 210\.00 more/u,
              );
              await on.elapsed(14 * DAY);
              await on.move('return');
              const shown = await on.generate();
              says(shown, 'CAD 150.00');
              assert.doesNotMatch(shown, /by hand|Nothing new to charge/u);
              assert.deepEqual(await cents(on), ['15000', '21000'], first);
              const again = (await on.prepare()).shown;
              says(again, 'Nothing new to charge.');
              assert.doesNotMatch(again, /by hand|give a credit/u);
            }
          },
        );

        await t.test(
          'out again while a credit stands: only what it costs by now is to be billed by hand, 30.00, and a day later 60.00',
          async () => {
            const { on, party, line } = await issued('Out by now');
            // Out from day 3: 4 days are 120.00.
            await done((await put(on, 'handOver', '2026-05-07T10:00')).press());
            await credit(party, line, '90');
            await done((await put(on, 'never')).press());
            says(words(await on.get()), 'bill CAD 30.00 by hand');
            await on.elapsed(9 * DAY);
            says(words(await on.get()), 'bill CAD 60.00 by hand');
          },
        );

        await t.test(
          'credited, billed by hand, and credited again on the first invoice: 60.00 is owed the second time too',
          async () => {
            const { on, party, line } = await issued('To and fro');
            const fiveDays = '2026-05-09T10:00';
            const sevenDays = '2026-05-11T10:00';
            const move = async (when: string, ...said: string[]) => {
              const moved = await put(on, 'back', when);
              says(moved.shown, ...said);
              await done(moved.press());
            };
            await move(fiveDays, 'give a credit for CAD 60.00 on ');
            await credit(party, line, '60');
            await move(sevenDays, 'bill CAD 60.00 by hand');
            const mark = markIn((await on.prepare()).shown);
            await byHand(party, '80', 'A broken window');
            says(words(await on.get()), 'bill CAD 60.00 by hand');
            await byHand(party, '40', `Two days (${mark.toLowerCase()})`);
            says(words(await on.get()), 'bill CAD 20.00 by hand');
            await byHand(party, '20', `The rest ${mark}`);
            says((await on.prepare()).shown, 'Nothing new to charge.');
            await move(fiveDays, 'give a credit for CAD 60.00 on ');
            await credit(party, line, '60');
            await move(sevenDays, 'bill CAD 60.00 by hand');
            const { shown } = await on.prepare();
            says(shown, 'CAD 150.00 stands billed', 'bill CAD 60.00 by hand');
            assert.doesNotMatch(shown, /Nothing new to charge/u);
          },
        );

        await t.test(
          'a credit for another reason is counted, named by its number, and said to be left out',
          async () => {
            const { on, party, line } = await issued('Bad service');
            await credit(party, line, '50');
            // Nothing was corrected, so nothing is asked of it.
            assert.doesNotMatch((await on.prepare()).shown, /by hand/u);
            await done((await put(on, 'back', '2026-05-10T10:00')).press());
            // 6 days are 180.00, and 160.00 stands.
            says(
              (await on.prepare()).shown,
              'CAD 50.00 of it was credited (HC-',
              'bill CAD 20.00 by hand',
              'If a credit was given for another reason, leave that much out.',
            );
          },
        );

        await t.test(
          'billed by hand for a booking that was taken back and booked again: that it is to be credited is said until it is',
          async () => {
            const { on, party, line } = await issued('By hand, then again');
            await done((await put(on, 'back', '2026-05-09T10:00')).press());
            await credit(party, line, '60');
            await done((await put(on, 'back', '2026-05-11T10:00')).press());
            const mark = markIn((await on.prepare()).shown);
            const own = await byHand(party, '60', `Two days ${mark}`);
            await takeBack(on);
            says(
              await on.refused(),
              'CAD 210.00 is billed: give a credit for CAD 210.00 on ',
            );
            await credit(party, line, '150');
            await bookedAgain(on, 15);
            says(
              await on.generate(),
              'CAD 60.00 is billed for an earlier booking of this record whose hand-over was taken back: give a credit for CAD 60.00 on ',
            );
            await credit(party, own, '60', '2026-05-18');
            assert.doesNotMatch(
              (await on.prepare()).shown,
              /earlier booking of this record/u,
            );
          },
        );

        await t.test(
          'a credit that names no line is named with its amount after a take-back and in the reminder, and the whole is not asked again beside it',
          async () => {
            const { on, party, line } = await issued('Goodwill');
            await use('custom_goodwill', party, line.invoice, '210');
            await takeBack(on);
            const named =
              /GW-\d+ CAD 210\.00 was used on HI-\S+ already and names no line\. If that was for this, nothing is left to credit;/u;
            const refused = await on.refused();
            says(refused, 'It was never handed over. CAD 210.00 is billed:');
            assert.match(refused, named);
            assert.doesNotMatch(refused, /give a credit for CAD 210/u);
            // Out again, from day 9 to day 14: 150.00 on the same booking.
            await on.elapsed(9 * DAY);
            await on.move('start');
            await on.elapsed(14 * DAY);
            await on.move('return');
            const again = (await on.prepare()).shown;
            says(again, 'CAD 60.00 too much');
            assert.match(again, /GW-\d+ CAD 210\.00/u);
            assert.doesNotMatch(again, /give a credit for CAD 60/u);
            // Booked again: the reminder of the earlier booking names it too.
            const again2 = await issued('Goodwill, then again');
            await use(
              'custom_goodwill',
              again2.party,
              again2.line.invoice,
              '50',
            );
            await takeBack(again2.on);
            await bookedAgain(again2.on);
            const reminder = await again2.on.generate();
            says(
              reminder,
              'CAD 210.00 is billed for an earlier booking of this record whose hand-over was taken back: GW-',
              'give a credit for the rest, CAD 160.00, on HI-',
            );
            assert.deepEqual(await cents(again2.on), ['15000', '21000']);
            // A payment is no credit, and is not named as one.
            const paid = await issued('Paid');
            await use(
              'custom_hire_payment',
              paid.party,
              paid.line.invoice,
              '210',
            );
            await takeBack(paid.on);
            says(
              await paid.on.refused(),
              'CAD 210.00 is billed: give a credit for CAD 210.00 on HI-',
            );
          },
        );
        await t.test(
          'issued, and the hand-over was before the record begins: one way out is said, and followed it bills 240.00',
          async () => {
            const { on, line } = await issued('Out a day before');
            const early = await put(on, 'handOver', '2026-05-03T10:00');
            const way =
              'Void those charges, change its start to 3 May, then generate charges again.';
            says(early.shown, way);
            assert.doesNotMatch(early.shown, /Change its start/u);
            await done(early.press());
            says(await on.refused(), way);
            await books.voidInvoice(line.invoice);
            await on.startAt('2026-05-03T10:00');
            await on.generate();
            assert.deepEqual(await cents(on), ['21000', '24000']);
          },
        );

        await t.test(
          'an invoice that is paid in part: it stays as it is, and what is too much of it is said as before',
          async () => {
            const { on, party, line } = await issued('Paid in part');
            const type = 'custom_hire_payment';
            const id = randomUUID();
            const field = (name: string) => `${NS}field.${type}_${name}`;
            await books.invoke(`${type}_create`, {
              recordId: id,
              legalEntityId: COMPANY,
              values: {
                [field('name')]: 'Bank transfer',
                [field('currency')]: 'CAD',
                [field('document_date')]: '2026-05-12',
                [field('amount')]: '100',
              },
              relations: { [`${NS}relation.${type}_customer`]: party },
            });
            const { postingDigest } = await previewPosting(
              pool,
              world,
              `${type}_action_issue`,
              id,
            );
            await books.invoke(`${type}_action_issue`, {
              recordId: id,
              expectedRevision: await books.revision(type, id),
              arguments: { total: '100', postingDigest },
            });
            await books.invoke('custom_use_hire_payment_create', {
              recordId: id,
              expectedRevision: await books.revision(type, id),
              arguments: {
                lines: [
                  {
                    applicationId: randomUUID(),
                    target: line.invoice,
                    amount: '100',
                  },
                ],
              },
            });
            const invoice = () => world.read(HIRE_INVOICE, line.invoice);
            const before = await invoice();
            const earlier = await put(on, 'back', '2026-05-09T10:00');
            says(
              earlier.shown,
              'That is CAD 60.00 too much: HI-',
              '60.00 too much. For it, give a credit for CAD 60.00 on HI-',
            );
            await done(earlier.press());
            const after = await invoice();
            assert.deepEqual(
              [after.revision, after.values],
              [before.revision, before.values],
            );
            await credit(party, line, '60');
            says((await on.prepare()).shown, 'Nothing new to charge.');
          },
        );

        await t.test(
          'a draft from before cannot be issued after a correction, and after a take-back the page says to archive it',
          async () => {
            const on = await hire(HIRES, AGREED, 90, await customer('Drafted'));
            await on.out(7 * DAY);
            await on.elapsed(8 * DAY);
            await on.generate();
            const [line] = await ready.standing(on);
            await done((await put(on, 'back', '2026-05-09T10:00')).press());
            await assert.rejects(
              books.issue(line!, '2026-05-12', '210'),
              /changed|again|stale/iu,
            );
            await takeBack(on);
            const refused = await on.refused();
            says(
              refused,
              'It was never handed over, so there is nothing to charge.',
              'still asks CAD 210.00 for it and can no longer be issued: archive that draft, its lines first.',
            );
            await books.invoke(`${HIRE_INVOICE}_lines_archive`, {
              recordId: line!.line,
              expectedRevision: await books.revision(
                HIRE_INVOICE + '_lines',
                line!.line,
              ),
            });
            await books.invoke(`${HIRE_INVOICE}_archive`, {
              recordId: line!.invoice,
              expectedRevision: await books.revision(
                HIRE_INVOICE,
                line!.invoice,
              ),
            });
            assert.doesNotMatch(await on.refused(), /archive that draft/u);
          },
        );
      },
      { onTestClock: true, credits: true, payments: true },
    );
  },
);
