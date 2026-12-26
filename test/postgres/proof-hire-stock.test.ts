// postgres-suite: postgres-227 (estimate 409 s)
/**
 * PROOF-1, SCENARIOS-HIRE.md S14 to S16, S18 to S24, S26 to S30 and S44, with
 * pumps that are stock: booking, hand-over, return, exchange, check, repair,
 * loss, and removing a hire. "TODAY WRONG" states what the program does now
 * and what the scenario expects; it turns red when the cure is in. S16, S18,
 * S20 and S44 were turned round by HIRE-RIGHT-1.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import {
  CHECK,
  CHECK_STEPS,
  HIRE,
  INVOICE,
  JOB,
  PUMP,
  REPAIR,
  deliveredHandsOver,
  refusal,
  stocked,
} from '../helpers/proof-hire-stock.js';
import { later } from '../helpers/proof-hire-price.js';
import {
  DAY,
  N,
  at,
  when,
  withProofWorld,
  words,
  type Json,
} from '../helpers/proof-world.js';

const BLOCKED = /booking\.resourceBlocked/u;
const TAKEN = /booking\.(?:noLongerAvailable|capacityTaken)/u;

test('hires of pumps that are stock', { timeout: 900_000 }, async (t) => {
  await withProofWorld('proof-hire-stock', CHECK_STEPS, async (w) => {
    await w.books();
    const alder = await w.party('Alder');
    const birk = await w.party('Birk');
    const cedar = await w.party('Cedar');
    const state = (pump: string) => w.state(PUMP, pump);
    const all = (type: string) => w.world.list(`${N}query.${type}_list`);
    /** The records of a type that `run` adds. */
    const opened = async (type: string, run: () => Promise<unknown>) => {
      const before = new Set((await all(type)).map((r) => r.recordId));
      await run();
      return (await all(type))
        .map((r) => r.recordId)
        .filter((id) => !before.has(id));
    };
    const remove = async (type: string, id: string) =>
      w.tried(`${type}_archive`, await w.onRecord(type, id));

    // Typed late runs by the real clock, before any test moves it on.
    const today = later(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
    const day = (n: number, time = '09:00') =>
      later(today, n).slice(0, 11) + time;
    const iso = (civil: string) => new Date(at(civil)).toISOString();
    const late = await stocked(w, { code: '-L', since: iso(day(-6)) });
    {
      const holder = await late.hire(alder, day(-6), day(-5));
      await w.publish(HIRE, holder.id, 'Hire rate', {
        day: '90',
        week: '330',
        fourWeek: '840',
      });
    }
    /** Agreed and booked some days ago; now it is today. */
    const bookedEarlier = async (pump: string, from: number, to: number) => {
      await w.clock(day(-6, '10:00'));
      const one = await late.booked(birk, pump, day(from), day(to));
      await w.clock(Date.now());
      return one;
    };

    await t.test('S20 a hand-over typed late, the hire still on', async () => {
      const one = await bookedEarlier(late.p1, -3, 2);
      await one.out(iso(day(-3)));
      assert.equal(await late.pieces(), '2/1');
      await w.clock(Date.now());
      await one.back(iso(day(-1)));
      assert.equal(await late.pieces(), '3/0');
      assert.equal(await one.generate(), 'succeeded');
      assert.deepEqual(await one.amounts(), ['180.00']);
    });
    await t.test(
      'S20 a hand-over typed after the agreed end is recorded, once',
      async () => {
        const one = await bookedEarlier(late.p2, -4, -3);
        // Not for now, which is after the agreed end; and never for a time
        // before or after the agreed hours.
        for (const at of [undefined, iso(day(-5)), iso(day(-2))])
          assert.match(await refusal(one.out(at)), /booking\.invalidStart/u);
        // Behind the clock's own step only: a page from before the booking was
        // confirmed is still an old page.
        assert.match(
          await refusal(
            one.step('start', {
              bookingId: one.booking()!.bookingId,
              bookingRevision: one.booking()!.revision - 1,
              effectiveAt: iso(day(-4)),
              reason: 'Written down later',
            }),
          ),
          /booking\.staleRevision/u,
          'a page older than the confirmation handed it over',
        );
        assert.equal(await late.pieces(), '3/0');
        await one.out(iso(day(-4)));
        assert.equal(await late.pieces(), '2/1');
        // The same press again moves nothing.
        assert.match(
          await refusal(one.out(iso(day(-4)))),
          /booking\.invalidStart/u,
        );
        assert.equal(await late.pieces(), '2/1');
        await one.back(iso(day(-3)));
        assert.equal(await late.pieces(), '3/0');
        assert.equal(await one.generate(), 'succeeded');
        assert.deepEqual(await one.amounts(), ['90.00']);
        assert.equal(await one.generate(), 'succeeded');
        assert.deepEqual(await one.amounts(), ['90.00']);
      },
    );
    await t.test(
      'S20 the same after another booking settled it: the page still offers it',
      async () => {
        const one = await bookedEarlier(late.p3, -4, -3);
        const [inside, outside] = (await late.pieces()).split('/').map(Number);
        const other = await late.hire(cedar, day(2), day(3));
        await other.move('agree');
        await other.hold(late.p3);
        const page = await one.page();
        assert.ok(page.includes('Hold Pump'));
        assert.ok(page.includes('Hand over Pump'));
        assert.ok(!page.includes('Return Pump'));
        // Two people at once: one hand-over.
        const said = await Promise.all(
          [0, 1].map(() => refusal(one.out(iso(day(-4, '15:00'))))),
        );
        assert.equal(said.filter((x) => x === 'done').length, 1, String(said));
        assert.equal(
          await late.pieces(),
          `${String(inside! - 1)}/${String(outside! + 1)}`,
        );
        await one.back(iso(day(-2, '15:00')));
        assert.equal(await one.generate(), 'succeeded');
        assert.deepEqual(await one.amounts(), ['180.00']);
        // The next customer's booking stands.
        const { rows } = await w.pool.query<{ state: string }>(
          'SELECT state FROM platform.booking_commitments WHERE booking_id=$1',
          [other.booking()!.bookingId],
        );
        assert.deepEqual(rows, [{ state: 'hold' }]);
      },
    );
    await t.test(
      'S20 not for a time another customer had the pump, held or handed over',
      async () => {
        const y = await stocked(w, { code: '-M', since: iso(day(-6)) });
        await w.clock(day(-6, '10:00'));
        const one = await y.booked(birk, y.p1, day(-5), day(-4));
        const next = await y.booked(cedar, y.p1, day(-3), day(2));
        await w.clock(Date.now());
        await next.out(iso(day(-3)));
        const before = await y.pieces();
        assert.match(await refusal(one.out(iso(day(-5)))), TAKEN);
        assert.equal(await y.pieces(), before);
        // Only booked for the next customer: the same.
        await w.clock(day(-6, '10:00'));
        const two = await y.booked(birk, y.p2, day(-5), day(-4));
        await y.booked(cedar, y.p2, day(-3), day(2));
        await w.clock(Date.now());
        assert.match(await refusal(two.out(iso(day(-5)))), TAKEN);
        assert.equal(await y.pieces(), before);
      },
    );

    // Every scenario below has three pumps of its own, one week after another.
    let month = Date.parse('2027-06-01T15:00:00Z');
    let set = 0;
    const scenario = async () => {
      const start = later('2027-06-01T09:00', 30 * set);
      month = at(start);
      set += 1;
      await w.clock(month - 10 * DAY);
      const y = await stocked(w, { code: `-${String(set)}` });
      const d = (n: number) => later(start, n - 1);
      return { ...y, d, go: (n: number) => w.clock(d(n)) };
    };
    const agreed = async (
      y: Awaited<ReturnType<typeof scenario>>,
      customer: string,
      from: number,
      to: number,
    ) => {
      const one = await y.hire(customer, y.d(from), y.d(to));
      await one.move('agree');
      return one;
    };

    const post = async (type: string, id: string, body: Json) => {
      const url = w.urlOf(type, id);
      const answer = await fetch(url, {
        method: 'POST',
        headers: {
          cookie: 'northstar-demo-actor=manager',
          origin: url.origin,
        },
        body: new URLSearchParams(body as Record<string, string>),
      });
      return answer.text();
    };
    /** Presses a button of the record's page, and its Confirm, as words. */
    const pressed = async (type: string, id: string, action: string) => {
      const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
      const operation = `${N}operation.${type}_${action}`;
      const form = (html: string) =>
        html
          .split('<form')
          .find(
            (one) =>
              one.includes(`value="${operation}"`) ||
              one.includes('confirmationGrant'),
          )
          ?.split('</form>')[0];
      const fields = (html: string) =>
        Object.fromEntries(
          [
            ...html.matchAll(
              /<(?:input|button)[^>]*name="([^"]+)"[^>]*value="([^"]*)"/gu,
            ),
          ].map(([, name, value]) => [name!, value!]),
        );
      const first = form(
        await (await fetch(w.urlOf(type, id), manager)).text(),
      );
      assert.ok(first, `the page offers no ${action}`);
      const answer = await post(type, id, fields(first));
      const confirm = form(answer);
      return words(
        confirm?.includes('confirmationGrant')
          ? await post(type, id, fields(confirm))
          : answer,
      );
    };
    /** What a person reads before they hold a pump. */
    const holdReview = async (
      id: string,
      pump: string,
      start: string,
      end: string,
    ) => {
      const compositionAction = `${N}action.${HIRE}_pump_hold`;
      const input = `${N}input.${HIRE}_pump_hold`;
      const task = await post(HIRE, id, { compositionAction });
      return words(
        await post(HIRE, id, {
          compositionAction,
          taskToken: /name="taskToken" value="([^"]+)"/u.exec(task)![1]!,
          taskStage: 'prepare',
          [`${input}_when:start`]: start,
          [`${input}_when:end`]: end,
          [`${input}_resource`]: pump,
        }),
      );
    };

    await t.test('S20 hand-over and return', async () => {
      const y = await scenario();
      const one = await y.booked(alder, y.p1, y.d(1), y.d(4));
      await y.go(1);
      await one.out();
      assert.equal(await y.pieces(), '2/1');
      assert.match(await refusal(one.out()), /booking\.invalidStart/u);
      assert.equal(await y.pieces(), '2/1');
      await y.go(4);
      await one.back();
      assert.equal(await y.pieces(), '3/0');
      assert.match(await refusal(one.back()), /booking\.closed/u);
      assert.equal(await one.generate(), 'succeeded');
      assert.deepEqual(await one.amounts(), ['270.00']);
      const [charge] = await w.charges(one.id);
      assert.equal(
        await w.issue(INVOICE, charge!.invoice, y.d(4).slice(0, 10)),
        'succeeded',
      );
      assert.equal(await w.voided(INVOICE, charge!.invoice), 'succeeded');
      assert.equal(await y.pieces(), '3/0');
      assert.equal(await w.state(HIRE, one.id), 'agreed');
    });

    await t.test('S14 one pump, no two hires at once', async () => {
      const y = await scenario();
      await y.booked(alder, y.p1, y.d(1), y.d(4));
      const second = await y.booked(birk, y.p1, y.d(4), y.d(6));
      const third = await agreed(y, cedar, 3, 5);
      assert.match(await refusal(third.hold(y.p1)), TAKEN);
      // The page says who has it, before anything is confirmed.
      const review = await holdReview(third.id, y.p1, y.d(3), y.d(5));
      assert.match(
        review,
        /P-1-\d+ is not available: booked .* by Hires Hire from /u,
      );
      const both = [await agreed(y, alder, 1, 3), await agreed(y, birk, 1, 3)];
      const said = await Promise.all(both.map((h) => refusal(h.hold(y.p2))));
      assert.equal(said.filter((one) => one === 'done').length, 1);
      assert.equal(said.filter((one) => TAKEN.test(one)).length, 1);
      assert.match(
        await refusal(
          w.create(HIRE, {
            name: 'Nobody',
            currency: 'CAD',
            starts_at: when(y.d(1)),
            ends_at: when(y.d(2)),
          }),
        ),
        /MODULE_REQUIRED_RELATION_MISSING/u,
      );
      const backwards = await agreed(y, alder, 5, 4);
      assert.match(
        await refusal(backwards.hold(y.p3)),
        /booking\.elapsedInterval/u,
      );
      // Undo: Birk cancels; the 3rd is still Alder's, the 4th is free.
      await second.cancel();
      assert.match(await refusal(third.hold(y.p1)), TAKEN);
      await (await agreed(y, cedar, 4, 5)).hold(y.p1);
    });

    await t.test('S15 which pumps cannot be booked', async () => {
      const y = await scenario();
      for (const [move, undo] of [
        ['report_lost', 'found_again'],
        ['move_to_another_depot', 'arrive'],
      ] as const) {
        await w.move(PUMP, y.p1, move);
        const one = await agreed(y, alder, 1, 2);
        assert.match(await refusal(one.hold(y.p1)), BLOCKED, move);
        await w.move(PUMP, y.p1, undo);
        await one.hold(y.p1);
        await one.cancel();
      }
      await w.move(PUMP, y.p1, 'note_a_remark');
      const noted = await agreed(y, alder, 1, 2);
      await noted.hold(y.p1);
      await noted.cancel();
      // Confirmed, then lost before the hand-over.
      const one = await y.booked(birk, y.p2, y.d(1), y.d(3));
      await w.move(PUMP, y.p2, 'report_lost');
      await y.go(1);
      assert.match(await refusal(one.out()), BLOCKED);
      assert.equal(await y.pieces(), '3/0');
      await w.move(PUMP, y.p2, 'write_off');
      const last = await agreed(y, alder, 5, 6);
      assert.match(await refusal(last.hold(y.p2)), BLOCKED);
    });

    await t.test(
      'S6 and S15 kept past the agreed end, the next customer booked',
      async () => {
        const y = await scenario();
        const one = await y.booked(alder, y.p1, y.d(1), y.d(4));
        const next = await y.booked(birk, y.p1, y.d(5), y.d(7));
        await y.go(1);
        await one.out();
        await y.go(5);
        // Nobody else gets it, not even who booked it, until it is back.
        assert.match(await refusal(next.out()), TAKEN);
        const other = await y.hire(cedar, later(y.d(5), 0.1), y.d(6));
        await other.move('agree');
        assert.match(await refusal(other.hold(y.p1)), TAKEN);
        assert.equal(await y.pieces(), '2/1');
        await y.go(6);
        await one.back();
        assert.equal(await y.pieces(), '3/0');
        assert.equal(await one.generate(), 'succeeded');
        assert.deepEqual(await one.amounts(), ['330.00']);
      },
    );

    await t.test(
      'S16 a pump in repair is booked for later, and handed over only when it is back',
      async () => {
        const y = await scenario();
        const repair = await w.create(
          REPAIR,
          { name: 'Repair' },
          { pump: y.p3 },
        );
        await w.move(REPAIR, repair, 'take_the_pump_in');
        assert.equal(await state(y.p3), 'in_repair');
        // The words come before the yes.
        const one = await agreed(y, alder, 6, 9);
        const review = await holdReview(one.id, y.p3, y.d(6), y.d(9));
        assert.match(review, /P-3-\d+ is In repair now\. It can be booked/u);
        assert.doesNotMatch(review, /is not available/u);
        await one.hold(y.p3);
        await one.confirm();
        // Its day comes, and it is still in repair.
        await y.go(6);
        assert.match(await refusal(one.out()), BLOCKED);
        assert.equal(await y.pieces(), '3/0');
        // Nor is it booked from now on.
        const now = await y.hire(birk, later(y.d(5), 0.5), y.d(7));
        await now.move('agree');
        assert.notEqual(await refusal(now.hold(y.p3)), 'done');
        await w.move(REPAIR, repair, 'finish');
        await one.out();
        assert.equal(await y.pieces(), '2/1');
        await y.go(9);
        await one.back();
        // Undo: cancelled, the pump stays in repair and nothing else changes.
        await w.move(PUMP, y.p2, 'send_to_repair');
        const two = await y.booked(cedar, y.p2, y.d(12), y.d(13));
        await two.cancel();
        assert.equal(await state(y.p2), 'in_repair');
      },
    );

    await t.test('S18 changing the end of a hire that is out', async () => {
      const y = await scenario();
      const one = await y.booked(alder, y.p1, y.d(1), y.d(4));
      await y.booked(cedar, y.p1, y.d(7), y.d(9));
      await y.go(1);
      await one.out();
      const to = async (n: number) => {
        const { rows } = await w.pool.query<{ revision: number }>(
          'SELECT revision::int FROM platform.booking_commitments WHERE booking_id=$1',
          [one.booking()!.bookingId],
        );
        return refusal(
          one.step('change_interval', {
            bookingId: one.booking()!.bookingId,
            bookingRevision: rows[0]!.revision,
            interval: { kind: 'time', start: y.d(1), end: y.d(n) },
          }),
        );
      };
      const agreedEnd = async () => {
        const [end] = (
          await w.pool.query<{ end: Date }>(
            'SELECT upper(agreed_interval) AS "end" FROM platform.booking_commitments WHERE booking_id=$1',
            [one.booking()!.bookingId],
          )
        ).rows;
        return end!.end.getTime();
      };
      assert.equal(await to(6), 'done');
      assert.match(await to(9), TAKEN);
      assert.equal(await agreedEnd(), at(y.d(6)));
      assert.match(await to(0), /booking\.elapsedInterval/u);
      assert.equal(await to(4), 'done');
      assert.equal(await agreedEnd(), at(y.d(4)));
    });
    await t.test(
      'S18 the end of the hire is the end of its booking, and never another',
      async () => {
        const y = await scenario();
        const one = await y.booked(alder, y.p1, y.d(1), y.d(4));
        await y.booked(cedar, y.p1, y.d(7), y.d(9));
        const ends = (n: number) =>
          refusal(w.edit(HIRE, one.id, { ends_at: when(y.d(n)) }));
        assert.match(
          await ends(9),
          /MODULE_BOOKED_DATE_KEPT “Ends at” is also the end of this record's booking \(Pump\).*cancel the booking, change the dates here and hold Pump again\./u,
        );
        await y.go(1);
        await one.out();
        assert.match(
          await ends(9),
          /Pump is handed over already, so what counts now is when it really comes back: record that with Return\./u,
        );
        // The other fields of the hire can still be written.
        await w.edit(HIRE, one.id, { name: 'Alder, June' });
        const { values } = await w.world.read(HIRE, one.id);
        const end = values[`${N}field.${HIRE}_ends_at`] as { instant: string };
        const { rows } = await w.pool.query<{ end: Date }>(
          'SELECT upper(agreed_interval) AS "end" FROM platform.booking_commitments WHERE booking_id=$1',
          [one.booking()!.bookingId],
        );
        assert.equal(rows[0]!.end.getTime(), at(y.d(4)));
        assert.equal(Date.parse(end.instant), at(y.d(4)));
        // Once it is back, the dates are the hire's own again.
        await y.go(5);
        await one.back();
        assert.equal(await ends(3), 'done');
      },
    );

    await t.test('S19 calling a booking off', async () => {
      const y = await scenario();
      const one = await y.booked(alder, y.p1, y.d(1), y.d(3));
      const job = await w.create(JOB, { name: 'Deliver' }, { hire: one.id });
      assert.match(
        await refusal(one.move('back_to_draft')),
        /MODULE_MOVE_BOOKINGS_OPEN .*Pump \(confirmed\)\. Cancel or return the booking first/u,
      );
      await one.cancel();
      await one.move('back_to_draft');
      assert.equal(await y.pieces(), '3/0');
      // The unused delivery job is not called off by it; a person does that.
      assert.equal(await w.state(JOB, job), 'planned');
      await w.move(JOB, job, 'call_off');
      const out = await y.booked(birk, y.p2, y.d(1), y.d(3));
      await y.go(1);
      await out.out();
      assert.match(
        await refusal(out.move('back_to_draft')),
        /Pump \(in use\).*a booking in use is returned, not cancelled/u,
      );
      await one.move('agree');
      const again = await y.booked(alder, y.p1, y.d(2), y.d(3));
      assert.ok(again.id);
    });

    await t.test(
      'S21 a delivery job may hand over a pump that is stock (run in hire-right-delivery)',
      () => {
        const made = applyCustomizationPatches(w.authored() as never, [
          deliveredHandsOver.draft({}) as never,
        ]);
        assert.equal(
          made.status,
          'applied',
          JSON.stringify(made).slice(0, 900),
        );
      },
    );

    await t.test(
      'S22 to S26: a hire has a button that corrects, takes back or stops the rent only once its owner adds it (run in proof2-hire-stock)',
      () => {
        const made = (
          w.authored().operations as readonly {
            readonly booking?: { readonly operation?: string };
          }[]
        ).flatMap((operation) => operation.booking?.operation ?? []);
        assert.deepEqual([...new Set(made)].sort(), [
          'cancel',
          'changeInterval',
          'confirm',
          'hold',
          'return',
          'start',
          'swap',
        ]);
      },
    );

    await t.test(
      'S27 and S28 exchange, then the check, then the repair, then the bill',
      async () => {
        const y = await scenario();
        const one = await y.booked(alder, y.p1, y.d(1), y.d(11));
        await y.go(1);
        await one.out();
        await y.go(5);
        const [check, ...more] = await opened(CHECK, () => one.exchange(y.p2));
        assert.ok(check && !more.length, 'the exchange opens one check');
        assert.equal(await y.pieces(), '2/1');
        assert.deepEqual(
          [await state(y.p1), await state(y.p2)],
          ['in_check', 'available'],
        );
        const next = await agreed(y, cedar, 12, 13);
        assert.match(await refusal(next.hold(y.p1)), BLOCKED);
        // Two points, one of them failed: a repair opens with that one.
        const points: string[] = [];
        for (const point of ['Seal', 'Hose'])
          points.push(
            await w.create(
              `${CHECK}_lines`,
              { line_number: String(points.length + 1), point },
              { parent: check },
            ),
          );
        await w.move(`${CHECK}_lines`, points[0]!, 'failed');
        await w.move(`${CHECK}_lines`, points[1]!, 'good');
        await w.edit(CHECK, check, { damage: true, note: 'Seal torn' });
        const [repair] = await opened(REPAIR, () =>
          w.move(CHECK, check, 'damaged'),
        );
        const findings = await w.world.list(`${N}query.${REPAIR}_lines_list`, {
          parentScope: {
            recordId: repair!,
            relationId: `${N}relation.${REPAIR}_lines_parent`,
          },
        });
        assert.deepEqual(
          findings.map((f) => f.values[`${N}field.${REPAIR}_lines_finding`]),
          ['Seal'],
        );
        assert.match(await refusal(next.hold(y.p1)), BLOCKED);
        await w.move(REPAIR, repair!, 'finish');
        assert.equal(await state(y.p1), 'available');
        // Exchanged again, for the third; one bill for the whole hire.
        await y.go(7);
        await one.exchange(y.p3);
        await y.go(11);
        await one.back();
        assert.equal(await y.pieces(), '3/0');
        for (let press = 0; press < 2; press += 1)
          assert.equal(await one.generate(), 'succeeded');
        assert.deepEqual(await one.amounts(), ['600.00']);
      },
    );

    await t.test('S28 a check that finds the pump in order', async () => {
      const y = await scenario();
      const one = await y.booked(alder, y.p1, y.d(1), y.d(3));
      await y.go(1);
      await one.out();
      await y.go(3);
      const [check] = await opened(CHECK, () => one.back());
      assert.equal(await y.pieces(), '3/0');
      const next = await agreed(y, birk, 4, 5);
      assert.match(await refusal(next.hold(y.p1)), BLOCKED);
      await w.move(CHECK, check!, 'in_order');
      await next.hold(y.p1);
    });

    await t.test('S29 closing: refused while the pump is out', async () => {
      const y = await scenario();
      const one = await y.booked(alder, y.p1, y.d(1), y.d(3));
      await y.go(1);
      await one.out();
      assert.match(
        await refusal(one.move('close')),
        /MODULE_MOVE_BOOKINGS_OPEN .*Pump \(in use\)/u,
      );
      await y.go(3);
      await one.back();
      await one.move('close');
      await one.move('reopen');
      assert.equal(await w.state(HIRE, one.id), 'agreed');
    });
    await t.test(
      'TODAY WRONG S29: a lost pump that is written off stays in stock, 2/1, expected 2/0; its hire cannot be closed without a return, expected closed',
      async () => {
        // Written off by hand on the pump's own page: this company has no “Report
        // lost” list, whose action (LOST-UNIT-2) does take the unit out of stock.
        // By the real clock: an adjustment of stock is recorded when it is made.
        const y = await stocked(w, { code: '-W', since: iso(day(-6)) });
        await w.clock(day(-6, '10:00'));
        const one = await y.booked(alder, y.p1, day(-3), day(-1));
        await w.clock(Date.now());
        await one.out(iso(day(-3)));
        await w.move(PUMP, y.p1, 'report_lost');
        await w.move(PUMP, y.p1, 'write_off');
        assert.equal(await state(y.p1), 'written_off');
        assert.match(
          await refusal(one.move('close')),
          /MODULE_MOVE_BOOKINGS_OPEN .*Pump \(in use\)/u,
        );
        // Written off as a pump; the stock still says it is with customers.
        assert.equal(await y.pieces(), '2/1');
        // Nor does a write-off of the stock itself take it out.
        assert.match(
          await refusal(y.writtenOff('1')),
          /INVENTORY_STOCK_BOOKED.*is out with somebody on a booking, so it is not free to take\. Nothing was moved\. Return it or cancel its booking first/u,
        );
        assert.equal(await y.pieces(), '2/1');
        // The same write-off of a pump nobody has goes through.
        await y.writtenOff('1', y.depot);
        assert.equal(await y.pieces(), '1/1');
      },
    );

    await t.test('S30 lost at the customer, and found again', async () => {
      const y = await scenario();
      const one = await y.booked(alder, y.p1, y.d(1), y.d(9));
      await y.go(1);
      await one.out();
      await y.go(3);
      await w.move(PUMP, y.p1, 'report_lost');
      const next = await agreed(y, birk, 10, 11);
      assert.match(await refusal(next.hold(y.p1)), BLOCKED);
      // The rent runs on until it is back.
      await w.move(PUMP, y.p1, 'found_again');
      await y.go(4);
      const [check] = await opened(CHECK, () => one.back());
      assert.equal(await one.generate(), 'succeeded');
      assert.deepEqual(await one.amounts(), ['270.00']);
      await w.move(CHECK, check!, 'in_order');
      await next.hold(y.p1);
    });

    await t.test('S44 removing a hire', async () => {
      const y = await scenario();
      const empty = await y.hire(alder, y.d(1), y.d(2));
      const { values, revision } = await w.world.read(HIRE, empty.id);
      assert.equal(await remove(HIRE, empty.id), 'succeeded');
      assert.equal(
        await w.tried(`${HIRE}_restore`, {
          recordId: empty.id,
          expectedRevision: revision + 1,
        }),
        'succeeded',
      );
      assert.deepEqual((await w.world.read(HIRE, empty.id)).values, values);
      const one = await y.booked(alder, y.p1, y.d(1), y.d(3));
      const said: Json = { booked: await remove(HIRE, one.id) };
      await y.go(1);
      await one.out();
      said.out = await remove(HIRE, one.id);
      await y.go(3);
      await one.back();
      said.returned = await remove(HIRE, one.id);
      await one.generate();
      said.drafted = await remove(HIRE, one.id);
      await one.move('close');
      said.closed = await remove(HIRE, one.id);
      const why = [
        ['booked', /^MODULE_ARCHIVE_BOOKED .*Cancel the booking first/u],
        ['out', /^MODULE_ARCHIVE_BOOKED .*still out\. Return it first/u],
        ['returned', /^MODULE_ARCHIVE_RESTRICTED /u],
        ['drafted', /^MODULE_ARCHIVE_RESTRICTED /u],
        ['closed', /^MODULE_ARCHIVE_RESTRICTED /u],
      ] as const;
      for (const [when, reason] of why)
        assert.match(String(said[when]), reason);
      // What a person reads: which kinds of record are in the way, by name.
      assert.match(
        await pressed(HIRE, one.id, 'archive'),
        /This record is still used by: .+\. Archive those first\./u,
      );
      for (const [when, answer] of Object.entries(said))
        assert.notEqual(answer, 'succeeded', `removed while ${when}`);
    });
  });
});
