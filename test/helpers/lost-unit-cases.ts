/**
 * LOST-UNIT-1B: what the owner was promised of “Report lost”, case by case, on
 * a company of `lost-unit-world.ts`. By hand: a hire that went out ten days ago
 * at 09:00 and was lost three days ago lasted seven days and fifteen hours: one
 * week, 400.00, and a started day, 100.00. The delivery is 25.00, the unit
 * costs 11,300.00 to replace and stands at 9,400.00 in the books.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { TYPES } from './three-in-one-setup.js';
import { REPORT, UNDO, at, type LostWorld } from './lost-unit-world.js';

export interface LostCase {
  readonly name: string;
  readonly run: (w: LostWorld) => Promise<void>;
}
const ids = (rows: readonly { readonly id: string }[]) =>
  new Set<unknown>(rows.map(({ id }) => id));
/** Refused, and nothing at all happened. */
async function refused(
  w: LostWorld,
  operation: string,
  rental: string,
  words: RegExp,
  given?: Parameters<LostWorld['review']>[2],
) {
  const [entries, stock, bills] = [
    (await w.journal()).length,
    await w.stock(),
    await w.bills(),
  ];
  const before = await w.state(TYPES.rental, rental);
  const reviewed = await w.review(operation, rental, given);
  assert.equal(reviewed.grant, undefined, w.said(reviewed));
  assert.match(w.said(reviewed), words);
  assert.equal((await w.journal()).length, entries);
  assert.deepEqual(await w.stock(), stock);
  assert.deepEqual(await w.bills(), bills);
  assert.equal(await w.state(TYPES.rental, rental), before);
}

export const LOST_CASES: readonly LostCase[] = [
  {
    name: 'every figure before the yes, one invoice, cost out, a later booking named, and all of it back',
    async run(w) {
      const unit = await w.unit('Loader 1');
      const rental = await w.out('Hire 1', unit, 10);
      const later = await w.agreedRental(w.make, 'Later hire', at(20), at(25));
      await w.book(later, unit, at(20), at(25));
      const stock = await w.stock();
      const known = ids(await w.bills());
      const entries = (await w.journal()).length;

      const reviewed = await w.review(REPORT, rental, w.lostOn(w.day(-3)));
      const said = w.said(reviewed);
      assert.ok(reviewed.grant, said);
      assert.match(
        said,
        new RegExp(
          `The booking ends on ${w.day(-3)}, and time is charged until the end of that day, 24:00`,
          'u',
        ),
      );
      assert.match(
        said,
        new RegExp(
          `booked for later: ‹[^›]*${later}›, ${w.day(20)} to ${w.day(25)}`,
          'u',
        ),
      );
      assert.match(said, /CAD -9400\.00/u);
      assert.match(said, /Total CAD 11825\.00/u);
      assert.equal((await w.journal()).length, entries, 'nothing yet');

      const key = randomUUID();
      const done = await w.confirm(REPORT, reviewed, key);
      assert.equal(done.outcome, 'succeeded');
      // The same request again does nothing twice.
      await w.confirm(REPORT, reviewed, key);
      const written = (await w.journal()).slice(entries);
      assert.deepEqual(
        written.map(({ day, lines }) => ({ day, lines })),
        [
          { day: w.day(0), lines: ['1200 C 940000', '5000 D 940000'] },
          { day: w.day(0), lines: ['1100 D 1182500', '4000 C 1182500'] },
        ],
      );
      const bills = await w.bills(known);
      assert.equal(bills.length, 1);
      assert.equal(bills[0]!.state, 'open');
      assert.deepEqual(
        bills[0]!.lines.map(({ amount }) => Number(amount)),
        [11300, 500, 25],
      );
      assert.deepEqual(await w.stock(), { ...stock, out: stock.out - 1 });
      assert.equal(await w.state(TYPES.rental, rental), 'lost');
      assert.equal(await w.state(TYPES.unit, unit), 'lost');
      assert.equal((await w.booking(rental)).state, 'returned');
      // The later booking keeps its unit, its hours and its stage, marked.
      assert.equal((await w.booking(later)).state, 'confirmed');
      assert.equal(await w.state(TYPES.rental, later), 'agreed');
      assert.deepEqual(await w.marked(later), [unit]);
      assert.deepEqual(await w.marked(rental), []);

      const undone = await w.undo(rental);
      assert.match(w.said(undone), /is made void, dated today/u);
      const all = (await w.journal()).slice(entries);
      assert.deepEqual(
        all.slice(2).map(({ day, lines }) => ({ day, lines })),
        [
          { day: w.day(0), lines: ['1100 C 1182500', '4000 D 1182500'] },
          { day: w.day(0), lines: ['1200 D 940000', '5000 C 940000'] },
        ],
      );
      assert.deepEqual(await w.stock(), stock);
      assert.equal(await w.state(TYPES.rental, rental), 'agreed');
      assert.equal(await w.state(TYPES.unit, unit), 'available');
      assert.equal((await w.booking(rental)).state, 'inUse');
      const after = await w.bills(known);
      assert.deepEqual(
        after.map(({ number, state }) => ({ number, state })),
        [{ number: bills[0]!.number, state: 'void' }],
      );
      assert.deepEqual(await w.marked(later), []);

      // Reported again for another day: the time is charged once, by that day.
      const again = ids(await w.bills());
      await w.report(rental, w.day(-9));
      assert.deepEqual(
        (await w.bills(again)).map(({ lines }) =>
          lines.map(({ amount }) => Number(amount)),
        ),
        [[11300, 200, 25]],
      );
      await w.undo(rental);
      // And it can come back as if nothing had been.
      await w.moveUnit(rental, 'return');
      assert.deepEqual(await w.stock(), {
        home: stock.home + 1,
        out: stock.out - 1,
      });
    },
  },
  {
    name: 'no replacement price is refused with what to fill in; 0.00 is a price',
    async run(w) {
      const unit = await w.unit('Loader 2', null);
      const rental = await w.out('Hire 2', unit, 10);
      await refused(
        w,
        REPORT,
        rental,
        /has no Replacement price\. Fill it in on that record/u,
        w.lostOn(w.day(-3)),
      );
      await w.world.invoke(`${TYPES.unit}_update`, {
        recordId: unit,
        expectedRevision: await w.revision(TYPES.unit, unit),
        patch: { [`northstar.app:field.${TYPES.unit}_replacement_price`]: '0' },
      });
      const known = ids(await w.bills());
      const stock = await w.stock();
      const entries = (await w.journal()).length;
      const key = randomUUID();
      const reviewed = await w.report(rental, w.day(-3), key);
      // Asked again, it says the same and does nothing.
      assert.equal(
        (await w.confirm(REPORT, reviewed, key)).outcome,
        'succeeded',
      );
      const [bill, ...others] = await w.bills(known);
      assert.deepEqual(others, []);
      assert.equal(Number(bill!.total), 525);
      assert.equal(bill!.state, 'open');
      assert.equal(await w.state(TYPES.unit, unit), 'lost');
      // That invoice is the undo's too, though no line of the loss is on it:
      // money used on it is named, and it is made void with the rest.
      const paid = await w.pay(bill!.id, '100');
      await refused(
        w,
        UNDO,
        rental,
        new RegExp(
          `Invoice ${bill!.number!} cannot be made void: ${paid.number} is used on it`,
          'u',
        ),
      );
      await paid.release();
      await w.undo(rental);
      assert.equal((await w.bills(known))[0]!.state, 'void');
      assert.equal(await w.state(TYPES.unit, unit), 'available');
      assert.deepEqual(await w.stock(), stock);
      const all = (await w.journal()).slice(entries).map(({ lines }) => lines);
      assert.deepEqual(all.slice(0, 2), [
        ['1200 C 940000', '5000 D 940000'],
        ['1100 D 52500', '4000 C 52500'],
      ]);
      assert.deepEqual(all.slice(-2), [
        ['1100 C 52500', '4000 D 52500'],
        ['1200 D 940000', '5000 C 940000'],
      ]);
    },
  },
  {
    name: 'a day to come, one before it went out and no day at all are refused in words',
    async run(w) {
      const rental = await w.out('Hire 3', await w.unit('Loader 3'), 6);
      for (const [day, words] of [
        [w.day(1), /is still to come/u],
        [w.day(-7), new RegExp(`It went out on ${w.day(-6)}`, 'u')],
        ['', /Enter Lost on/u],
      ] as const)
        await refused(w, REPORT, rental, words, day ? w.lostOn(day) : {});
      // Lost on the day it went out, and lost today.
      const reviewed = await w.review(REPORT, rental, w.lostOn(w.day(-6)));
      assert.match(w.said(reviewed), /Total CAD 11425\.00/u);
      await w.report(rental, w.day(0));
    },
  },
  {
    name: 'lost today: a minute that passes between reading and the yes changes nothing',
    async run(w) {
      const rental = await w.out('Hire 12', await w.unit('Loader 12'), 10);
      const known = ids(await w.bills());
      const reviewed = await w.review(REPORT, rental, w.lostOn(w.day(0)));
      assert.ok(reviewed.grant, w.said(reviewed));
      assert.match(
        w.said(reviewed),
        /time is charged until \d\d:\d\d of that day, now/u,
      );
      const total = /Total CAD ([0-9]+[.][0-9]{2})/u.exec(w.said(reviewed))![1];
      await w.daysBack(-70 / 86_400, async () => {
        const done = await w.confirm(REPORT, reviewed);
        assert.equal(done.outcome, 'succeeded');
      });
      assert.equal(Number((await w.bills(known))[0]!.total), Number(total));
    },
  },
  {
    name: 'an ended hire takes no Return and no second report; its rent is not billed again',
    async run(w) {
      const rental = await w.out('Hire 4', await w.unit('Loader 4'), 10);
      await w.report(rental, w.day(-3));
      const known = ids(await w.bills());
      const { id, revision } = await w.booking(rental);
      await assert.rejects(
        w.press(rental, 'return', {
          bookingId: id,
          bookingRevision: revision,
          reason: null,
        }),
      );
      await w.generate(rental);
      assert.deepEqual(await w.bills(known), []);
    },
  },
  {
    name: 'a payment used on the invoice stops the undo by name, and lets go of it',
    async run(w) {
      const rental = await w.out('Hire 5', await w.unit('Loader 5'), 10);
      const known = ids(await w.bills());
      await w.report(rental, w.day(-3));
      const [bill] = await w.bills(known);
      const paid = await w.pay(bill!.id, '100');
      await refused(
        w,
        UNDO,
        rental,
        new RegExp(
          `Invoice ${bill!.number!} cannot be made void: ${paid.number} is used on it`,
          'u',
        ),
      );
      await paid.release();
      await w.undo(rental);
    },
  },
  {
    name: 'a credit of the rent stops the undo by name, also on an earlier invoice',
    async run(w) {
      const rental = await w.out('Hire 6', await w.unit('Loader 6'), 10);
      const known = ids(await w.bills());
      await w.report(rental, w.day(-3));
      const [bill] = await w.bills(known);
      const rent = bill!.lines.find(({ amount }) => Number(amount) === 500)!;
      const credit = await w.credit(bill!.id, rent.id, '100');
      const number = await w.numberOf(TYPES.credit, credit);
      await refused(w, UNDO, rental, new RegExp(number, 'u'));
    },
  },
  {
    name: 'a closed day is refused in words, for the report and for the undo',
    async run(w) {
      const rental = await w.out('Hire 7', await w.unit('Loader 7'), 10);
      await w.closed(w.day(0));
      await refused(w, REPORT, rental, /closed/iu, w.lostOn(w.day(-3)));
      await w.closed(null);
      await w.report(rental, w.day(-3));
      await w.closed(w.day(0));
      await refused(w, UNDO, rental, /closed/iu);
      await w.closed(null);
      await w.undo(rental);
    },
  },
  {
    name: 'two people press at the same moment: one loss, one invoice',
    async run(w) {
      const rental = await w.out('Hire 8', await w.unit('Loader 8'), 10);
      const known = ids(await w.bills());
      const [one, two] = [
        await w.review(REPORT, rental, w.lostOn(w.day(-3))),
        await w.review(REPORT, rental, w.lostOn(w.day(-4))),
      ];
      const pressed = await Promise.allSettled([
        w.confirm(REPORT, one),
        w.confirm(REPORT, two),
      ]);
      assert.equal(
        pressed.filter(({ status }) => status === 'fulfilled').length,
        1,
        JSON.stringify(pressed).slice(0, 900),
      );
      assert.equal((await w.bills(known)).length, 1);
    },
  },
  {
    name: 'a price in another currency than the hire is refused in words',
    async run(w) {
      const dollars = await w.out(
        'Hire 10',
        await w.unit('Loader 10'),
        10,
        5,
        'USD',
      );
      await refused(
        w,
        REPORT,
        dollars,
        /is in CAD and this record is in USD/u,
        w.lostOn(w.day(-3)),
      );
    },
  },
  {
    name: 'who may not take stock out is refused, told so, and never told the cost',
    async run(w) {
      const rental = await w.out('Hire 11', await w.unit('Loader 11'), 10);
      await w.without(`${TYPES.rental}_lines_stock_slip_take`, async () => {
        const reviewed = await w.review(REPORT, rental, w.lostOn(w.day(-3)));
        assert.equal(reviewed.grant, undefined);
        assert.match(w.said(reviewed), /^permission: /mu);
        assert.doesNotMatch(JSON.stringify(reviewed), /9400/u);
      });
      await w.report(rental, w.day(-3));
      // Nor does the undo leave out a part that its person may not do.
      for (const right of [
        `${TYPES.rental}_lines_stock_return_put_back`,
        `${TYPES.invoice}_action_void`,
      ])
        await w.without(right, async () => {
          const reviewed = await w.review(UNDO, rental);
          assert.equal(reviewed.grant, undefined, w.said(reviewed));
          assert.match(w.said(reviewed), /^permission: /mu);
          assert.doesNotMatch(JSON.stringify(reviewed), /9400/u);
          assert.equal(await w.state(TYPES.rental, rental), 'lost');
        });
      await w.undo(rental);
    },
  },
];

/** On `LOST_BARE_STEPS`: no stock moves at a hand-over, none is in the books,
 * and the time is billed every seven days, until the agreed end. */
export const LOST_BARE_CASES: readonly LostCase[] = [
  {
    name: 'a unit that is not in stock takes none out; one that is leaves from where it is kept, without an entry',
    async run(w) {
      const none = await w.newItem();
      const unit = await w.unit('Loader 1', '700', { stock_item: none });
      const rental = await w.out('Hire 1', unit, 10);
      const known = ids(await w.bills());
      const entries = (await w.journal()).length;
      const reviewed = await w.report(rental, w.day(-3));
      assert.match(w.said(reviewed), /is not in stock, so nothing is taken/u);
      // Fourteen days at least, by the price rule: told, and not charged.
      assert.match(
        w.said(reviewed),
        /lost before a minimum of its price rule was reached, so that minimum is not charged/u,
      );
      const [bill] = await w.bills(known);
      // Seven days, a started one and the delivery, whatever was agreed.
      assert.equal(Number(bill!.total), 700 + 400 + 100 + 25);
      assert.equal((await w.journal()).length, entries + 1);
      await w.undo(rental);
      assert.equal(await w.state(TYPES.unit, unit), 'available');

      const kept = await w.unit('Loader 2');
      const second = await w.out('Hire 2', kept, 10);
      const stock = await w.stock();
      const before = (await w.journal()).length;
      await w.report(second, w.day(-3));
      assert.deepEqual(await w.stock(), { ...stock, home: stock.home - 1 });
      assert.equal((await w.journal()).length, before + 1, 'the invoice alone');
      await w.undo(second);
      assert.deepEqual(await w.stock(), stock);
    },
  },
  {
    name: 'rent billed past the loss is named with its invoice and amount, never netted; its credit stops the undo',
    async run(w) {
      const rental = await w.out('Hire 3', await w.unit('Loader 3'), 10);
      const known = ids(await w.bills());
      // By hand each press drafts one period: the delivery, then the week.
      await w.generate(rental);
      await w.generate(rental);
      const early = (await w.bills(known)).find(
        ({ lines }) => Number(lines[0]!.amount) === 400,
      );
      assert.ok(early, 'a week is due');
      await w.date(early.id);
      await w.post(TYPES.invoice, early.id);
      const number = await w.numberOf(TYPES.invoice, early.id);
      // Out for two days and fifteen hours: three days, 300.00, not 400.00.
      const reviewed = await w.review(REPORT, rental, w.lostOn(w.day(-8)));
      const said = w.said(reviewed);
      assert.ok(reviewed.grant, said);
      assert.match(said, new RegExp(number, 'u'));
      assert.match(said, /100\.00/u);
      await w.confirm(REPORT, reviewed);
      // Every charge stands once, and nothing is taken off by itself.
      assert.deepEqual(
        (await w.bills(known))
          .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
          .sort((a, b) => a - b),
        [25, 400, 11300],
      );
      const rent = (await w.bills()).find(({ id }) => id === early.id)!
        .lines[0]!;
      const credit = await w.credit(early.id, rent.id, '100');
      const named = await w.numberOf(TYPES.credit, credit);
      await refused(w, UNDO, rental, new RegExp(named, 'u'));
    },
  },
  {
    name: 'rent on a draft is billed once',
    async run(w) {
      const rental = await w.out('Hire 4', await w.unit('Loader 4'), 10);
      const known = ids(await w.bills());
      await w.generate(rental);
      await w.report(rental, w.day(-3));
      const bills = await w.bills(known);
      assert.deepEqual(
        bills
          .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
          .sort((a, b) => a - b),
        [25, 100, 400, 11300],
      );
    },
  },
  {
    name: 'rent on a draft that a person edited is billed once, and the draft stays theirs',
    async run(w) {
      const rental = await w.out('Hire 14', await w.unit('Loader 14'), 10);
      const known = ids(await w.bills());
      await w.generate(rental);
      await w.generate(rental);
      const drafts = await w.bills(known);
      const week = drafts.find(({ lines }) =>
        lines.some(({ amount }) => Number(amount) === 400),
      )!;
      await w.date(week.id);
      await w.world.create(
        `${TYPES.invoice}_lines`,
        { line_number: '90', amount: '15' },
        { parent: week.id },
      );
      await w.report(rental, w.day(-3));
      assert.deepEqual(
        (await w.bills(known))
          .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
          .sort((a, b) => a - b),
        [15, 25, 100, 400, 11300],
      );
    },
  },
  {
    name: 'an undo refuses when the press did more than the steps of today',
    async run(w) {
      const rental = await w.out('Hire 16', await w.unit('Loader 16'), 10);
      const key = randomUUID();
      await w.report(rental, w.day(-3), key);
      // FIXTURE: as if the owner had put another step in the place of one since.
      const client = await w.admin.connect();
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role=replica');
      const { rowCount } = await client.query(
        `UPDATE platform.semantic_operation_receipts SET idempotency_key=
             CASE WHEN action_id LIKE '%_customer_invoices_generate' THEN gen_random_uuid() ELSE idempotency_key END
          WHERE xmin=(SELECT xmin FROM platform.semantic_operation_receipts WHERE idempotency_key=$1)`,
        [key],
      );
      await client.query('COMMIT');
      client.release();
      assert.ok(rowCount! > 5, 'the press and its steps are one commit');
      await refused(w, UNDO, rental, /changed in Customize since it was/u);
    },
  },
  {
    name: 'an exchanged unit: a day before that one went out is refused',
    async run(w) {
      const [first, second] = [
        await w.unit('Loader 5'),
        await w.unit('Loader 6'),
      ];
      const rental = await w.out('Hire 5', first, 10);
      await w.exchange(rental, second, 5);
      await refused(
        w,
        REPORT,
        rental,
        new RegExp(`It went out on ${w.day(-5)}`, 'u'),
        w.lostOn(w.day(-7)),
      );
      await w.report(rental, w.day(-3));
      assert.equal(await w.state(TYPES.unit, first), 'available');
      assert.equal(await w.state(TYPES.unit, second), 'lost');
      await w.undo(rental);
      assert.equal((await w.booking(rental)).state, 'inUse');
    },
  },
  {
    name: 'a unit in stock whose cost is not fully known is refused, with what is missing',
    async run(w) {
      const unit = await w.unit('Loader 9', '11300', {
        stock_item: w.uncosted,
      });
      const rental = await w.out('Hire 9', unit, 10);
      await refused(
        w,
        REPORT,
        rental,
        /The cost of .* in stock is not fully known .* Enter the missing cost/u,
        w.lostOn(w.day(-3)),
      );
    },
  },
  {
    name: 'a booking that began after the loss and before the press counts as a later one',
    async run(w) {
      const unit = await w.unit('Loader 12');
      // Agreed until five days ago, and still out.
      const next = await w.agreedRental(w.make, 'Next hire', at(-2), at(4));
      const rental = await w.out('Hire 12', unit, 10, -5, 'CAD', {
        rental: next,
        from: -2,
        until: 4,
      });
      const reviewed = await w.report(rental, w.day(-3));
      assert.match(
        w.said(reviewed),
        new RegExp(`booked for later: ‹[^›]*${next}›, ${w.day(-2)}`, 'u'),
      );
      assert.deepEqual(await w.marked(next), [unit]);
      // It stood there before the report and relies on nothing of it.
      await w.undo(rental);
      assert.equal((await w.booking(rental)).state, 'inUse');
      assert.equal(await w.state(TYPES.unit, unit), 'available');
      assert.deepEqual(await w.marked(next), []);
    },
  },
  {
    name: 'a booking that is over and may still be written down as gone out is named and marked',
    async run(w) {
      const unit = await w.unit('Loader 15');
      const next = await w.agreedRental(w.make, 'Missed hire', at(-2), at(-1));
      const rental = await w.out('Hire 15', unit, 10, -5, 'CAD', {
        rental: next,
        from: -2,
        until: -1,
      });
      const reviewed = await w.report(rental, w.day(-3));
      assert.match(
        w.said(reviewed),
        new RegExp(`booked for later: ‹[^›]*${next}›, ${w.day(-2)}`, 'u'),
      );
      assert.deepEqual(await w.marked(next), [unit]);
      await w.undo(rental);
    },
  },
];

/** On `LOST_DATES_STEPS`: the time is billed by the order's own dates. */
export const LOST_DATES_CASES: readonly LostCase[] = [
  {
    name: 'by the dates of the order: the time stops with the loss',
    async run(w) {
      const rental = await w.out('Hire 1', await w.unit('Loader 1'), 10);
      const known = ids(await w.bills());
      const reviewed = await w.report(rental, w.day(-3));
      assert.doesNotMatch(w.said(reviewed), /goes on with it/u);
      assert.deepEqual(
        (await w.bills(known))
          .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
          .sort((a, b) => a - b),
        [25, 100, 400, 11300],
      );
      const later = ids(await w.bills());
      await w.generate(rental);
      assert.deepEqual(await w.bills(later), []);
    },
  },
  {
    name: 'by the dates of the order: what was billed past the loss is named, and the report goes on',
    async run(w) {
      const rental = await w.out('Hire 2', await w.unit('Loader 2'), 10);
      const known = ids(await w.bills());
      await w.generate(rental);
      await w.generate(rental);
      const early = (await w.bills(known)).find(({ lines }) =>
        lines.some(({ amount }) => Number(amount) === 400),
      )!;
      await w.date(early.id);
      await w.post(TYPES.invoice, early.id);
      const number = await w.numberOf(TYPES.invoice, early.id);
      const reviewed = await w.review(REPORT, rental, w.lostOn(w.day(-8)));
      const said = w.said(reviewed);
      assert.ok(reviewed.grant, said);
      assert.match(said, new RegExp(number, 'u'));
      assert.match(said, /100\.00/u);
      await w.confirm(REPORT, reviewed);
      assert.deepEqual(
        (await w.bills(known))
          .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
          .sort((a, b) => a - b),
        [25, 400, 11300],
      );
    },
  },
  {
    name: 'one of two units is lost: the time by the dates of the order goes on, and the page says so',
    async run(w) {
      const rental = await w.out('Hire 3', await w.unit('Loader 3'), 10);
      await w.spare(rental, await w.unit('Loader 4'), 5);
      const known = ids(await w.bills());
      const reviewed = await w.report(rental, w.day(-8));
      assert.match(w.said(reviewed), /goes on with it/u);
      // The first week is whole: it is not cut at the third day.
      assert.deepEqual(
        (await w.bills(known))
          .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
          .sort((a, b) => a - b),
        [25, 400, 11300],
      );
      await w.undo(rental);
    },
  },
];
