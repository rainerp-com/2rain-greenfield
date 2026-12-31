// postgres-suite: postgres-967 (estimate 220 s)
/**
 * BLOCKS-PROOF-1 (c), (d), (e): the company of `blocks-proof-goods.ts` that
 * hires out, sells and repairs its pumps, on PostgreSQL, set up through
 * Customize alone. Stock is read as "at the depot / with customers".
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CHECK_PART,
  CHECK_WORK,
  GIVEN_UP,
  HIRE_STEPS,
  SALE,
} from '../helpers/blocks-proof-goods.js';
import { put } from '../helpers/hire-corrections.js';
import { later } from '../helpers/proof-hire-price.js';
import {
  CHECK,
  HIRE,
  INVOICE,
  PUMP,
  REPAIR,
  refusal,
  stocked,
} from '../helpers/proof-hire-stock.js';
import { N, at, field } from '../helpers/proof-world.js';
import { withCompany } from '../helpers/proof3-world.js';

/** What the page says before the yes, while what the return opened stands. */
const OPENED =
  /The return opened Checks Hire from .+ It has to be cancelled or archived first; if it is not, this is refused\./u;
const MANAGER = { cookie: 'northstar-demo-actor=manager' };

test('a hire business of blocks alone', { timeout: 1_060_000 }, (t) =>
  withCompany('blocks-proof-hire', HIRE_STEPS, async ({ w }) => {
    const alder = await w.party('Alder');
    const today = later(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
    const day = (n: number, time = '09:00') =>
      later(today, n).slice(0, 11) + time;
    const iso = (civil: string) => new Date(at(civil)).toISOString();
    let sets = 0;
    /** Three pumps of their own, in stock for a week: 3/0. */
    const three = () =>
      stocked(w, { code: `-B${String((sets += 1))}`, since: iso(day(-6)) });
    type Yard = Awaited<ReturnType<typeof three>>;
    const press = async (type: string, id: string, action: string) =>
      refusal(w.move(type, id, action));

    /** The page of a hire, posted to as a browser does. */
    const on = (id: string) => ({
      post: async (values: Record<string, string>) => {
        const url = w.urlOf(HIRE, id);
        const answer = await fetch(url, {
          method: 'POST',
          redirect: 'manual',
          headers: { ...MANAGER, origin: url.origin },
          body: new URLSearchParams(values),
        });
        return { status: answer.status, html: await answer.text() };
      },
    });
    /** "It never happened" of the last event of a hire: what is said. */
    const neverHappened = async (id: string) => {
      const review = await put(on(id), 'never', undefined, `${HIRE}_pump`);
      return review.press().then(
        (said) => (/data-task-result|: done/u.test(said) ? 'done' : said),
        () => review.shown,
      );
    };
    const checks = async () =>
      new Set(
        (await w.world.list(`${N}query.${CHECK}_list`)).map((r) => r.recordId),
      );
    /** Out three days ago and back now; the check its return opened. */
    const returned = async (y: Yard, pump: string) => {
      await w.clock(day(-6, '10:00'));
      const one = await y.booked(alder, pump, day(-3), day(3));
      await w.clock(Date.now());
      await one.out(iso(day(-3)));
      const before = await checks();
      await w.clock(Date.now());
      await one.back();
      const [check] = [...(await checks())].filter((id) => !before.has(id));
      return { hire: one.id, check: check! };
    };

    await t.test(
      '(c) a return is taken back, and is not once its check has hours or parts on it',
      async () => {
        const y = await three();
        const { hire, check } = await returned(y, y.p1);
        assert.equal(await y.pieces(), '3/0');
        assert.equal(await w.state(PUMP, y.p1), 'in_check');
        // While the check is open the return stands; the page says why.
        assert.match(await neverHappened(hire), OPENED);
        assert.equal(await y.pieces(), '3/0');
        await w.move(CHECK, check, 'call_off');
        assert.equal(await w.state(PUMP, y.p1), 'available');
        await w.clock(Date.now());
        assert.equal(await neverHappened(hire), 'done');
        assert.equal(await y.pieces(), '2/1');

        for (const [pump, list, values, sentence] of [
          [
            y.p2,
            CHECK_WORK,
            { work: 'Seal looked at', hours: '0.5' },
            /Somebody worked on this check: it is not called off\./u,
          ],
          [
            y.p3,
            CHECK_PART,
            { part: 'Seal' },
            /Parts were used on this check: it is not called off\./u,
          ],
        ] as const) {
          const next = await returned(y, pump);
          await w.create(
            list,
            { line_number: '1', ...values },
            { parent: next.check },
          );
          assert.match(await press(CHECK, next.check, 'call_off'), sentence);
          assert.match(await neverHappened(next.hire), OPENED);
          assert.equal(await w.state(PUMP, pump), 'in_check');
        }
        assert.equal(await y.pieces(), '2/1');
      },
    );

    await t.test(
      '(d) the sale of a used pump is taken back, and is not once it is billed',
      async () => {
        const y = await three();
        const sale = async (name: string, pump: string) => {
          const id = await w.create(
            SALE,
            { name, currency: 'CAD' },
            { customer: alder, pump },
          );
          await w.create(
            `${SALE}_lines`,
            {
              line_number: '1',
              what: 'Used pump',
              quantity: '1',
              amount: '5200',
            },
            { parent: id, thing: y.item, from: y.depot },
          );
          await w.move(SALE, id, 'set_it_aside');
          assert.equal(await w.state(PUMP, pump), 'sold');
          assert.equal(await y.pieces(), '3/0');
          await w.move(SALE, id, 'hand_over');
          return id;
        };
        const first = await sale('Sale 1', y.p1);
        // The hand-over took it out of stock; taking it back puts it there.
        assert.equal(await y.pieces(), '2/0');
        await w.move(SALE, first, 'take_back');
        assert.equal(await w.state(SALE, first), 'set_aside');
        assert.equal(await y.pieces(), '3/0');
        await w.move(SALE, first, 'let_it_go');
        assert.equal(await w.state(SALE, first), 'agreed');
        assert.equal(await w.state(PUMP, y.p1), 'available');
        assert.equal(await y.pieces(), '3/0');
        // It can be hired out again, and sold again.
        const second = await sale('Sale 2', y.p1);
        assert.equal(await y.pieces(), '2/0');
        await w.move(SALE, second, 'bill_it');
        const billed = (
          await w.world.list(`${N}query.${INVOICE}_lines_list`)
        ).map(({ values }) =>
          Number(values[field(`${INVOICE}_lines_amount`)]).toFixed(2),
        );
        assert.deepEqual(billed, ['5200.00']);
        assert.match(
          await press(SALE, second, 'take_back'),
          /"stopped":\{"code":"MODULE_OPERATION_PRECONDITION_REFUSED"/u,
        );
        assert.equal(await w.state(PUMP, y.p1), 'sold');
        assert.equal(await w.state(SALE, second), 'billed');
        assert.equal(await y.pieces(), '2/0');
      },
    );

    await t.test(
      '(e) a pump in repair is not worth it: with a note, it leaves',
      async () => {
        const y = await three();
        const repair = await w.create(
          REPAIR,
          { name: 'Shaft' },
          { pump: y.p1 },
        );
        await w.move(REPAIR, repair, 'take_the_pump_in');
        assert.match(
          await press(REPAIR, repair, 'give_up'),
          /Why not worth it/u,
        );
        assert.equal(await w.state(PUMP, y.p1), 'in_repair');
        await w.edit(REPAIR, repair, {
          why_not_worth_it: 'The shaft costs more than a new pump',
        });
        // Nothing says yet what leaves the stock: nothing happens at all.
        assert.match(
          await press(REPAIR, repair, 'give_up'),
          /Nothing on this record is left to take from stock\./u,
        );
        assert.equal(await w.state(REPAIR, repair), 'pump_is_in');
        assert.equal(await w.state(PUMP, y.p1), 'in_repair');
        await w.create(
          GIVEN_UP,
          { line_number: '1', what: 'The pump', quantity: '1' },
          { parent: repair, thing: y.item, from: y.depot },
        );
        await w.move(REPAIR, repair, 'give_up');
        assert.equal(await w.state(PUMP, y.p1), 'written_off');
        assert.equal(await y.pieces(), '2/0');
        // CANNOT BE SET UP: that one press takes back an action that also moved
        // another record. It says so, and nothing is put back by halves.
        assert.match(
          await press(REPAIR, repair, 'try_again'),
          /“Scrap from repair” moved another record with it, and that is not taken back in one press\. Nothing was undone\./u,
        );
        assert.equal(await w.state(REPAIR, repair), 'beyond_repair');
        assert.equal(await w.state(PUMP, y.p1), 'written_off');
        assert.equal(await y.pieces(), '2/0');
        // Nobody can hire it any more.
        await w.clock(Date.now());
        const hire = await y.hire(alder, day(1), day(2));
        await hire.move('agree');
        assert.match(
          await refusal(hire.hold(y.p1)),
          /booking\.resourceBlocked/u,
        );
        assert.equal(await y.pieces(), '2/0');
      },
    );
  }),
);
