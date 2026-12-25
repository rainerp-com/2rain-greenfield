// postgres-suite: postgres-452 (estimate 120 s)
/**
 * MONEY-ASKS-1 on PostgreSQL: clocked time after "do not bill it again". At
 * 91.00 an hour 2 h are 182.00. Corrected to less, nothing is to credit;
 * corrected to more, only the difference is billed; "Bill it again" then bills
 * what is right by now, once.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { letGo, billAgain, NOTHING_TO_CREDIT } from '../helpers/let-go.js';
import { BILL, VISIT } from '../helpers/time-billing-fixture.js';
import { timeBillingWorld } from '../helpers/time-billing-world.js';
import {
  BACK,
  CORRECT,
  CORRECT_PERMISSION,
  correctionsRelease,
} from '../helpers/time-corrections-fixture.js';
import { named } from '../helpers/time-correctors.js';

/** On the company's own clock, as a person types it. */
const civil = (instant: number) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(instant)
    .replace(' ', 'T');

test(
  'clocked time after "do not bill it again"',
  { timeout: 900_000 },
  async () => {
    const s = await timeBillingWorld(
      'money-asks-let-go-time',
      correctionsRelease(),
    );
    const { w } = s;
    const { world } = w;
    await named(w, w.ana, [[CORRECT_PERMISSION(VISIT), VISIT]]);
    const amounts = async (bill: string) =>
      (await s.lines(bill)).map(([, amount]) => amount);
    const billed = async (name: string, day: string) => {
      const visit = await s.visit(name, '91');
      const start = Date.parse(`${day}T16:00:00Z`);
      const entryId = await s.clocked(
        w.ben,
        VISIT,
        visit,
        `${day}T16:00:00Z`,
        120,
      );
      const bill = (await s.press(VISIT, visit)).documentId!;
      assert.deepEqual(await amounts(bill), ['182.00']);
      assert.equal((await s.issue(bill, '182')).outcome, 'succeeded');
      // Later that day, so more hours can be entered.
      await w.clock(new Date(start + 5 * 3_600_000).toISOString());
      let revision = 2;
      /** The entry is so many minutes long from now on. */
      const lasts = async (minutes: number) => {
        const done = await w.invoke(w.ana.actor, CORRECT(VISIT), {
          recordId: visit,
          arguments: {
            act: 'correct',
            reason: 'Forgot to clock out',
            entryId,
            entryRevision: revision++,
            startedAt: civil(start),
            endedAt: civil(start + minutes * 60_000),
          },
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      return { visit, bill, lasts };
    };
    const credit = (visit: string) => s.refusedPress(VISIT, visit, w.ana, BACK);
    const TOO_MUCH =
      /billed too much, less|Credit it by hand|another type of invoice/u;

    // Down to 1 h: with the invoice standing, 91.00 goes back.
    const stands = await billed('Stands', '2025-01-06');
    await stands.lasts(60);
    assert.match(
      await s.refusedPress(VISIT, stands.visit),
      /CAD 91\.00 was billed too much/u,
    );

    const less = await billed('Less', '2025-01-07');
    await letGo(world, BILL, less.bill);
    assert.match(
      await s.refusedPress(VISIT, less.visit),
      /Nothing new to bill|no .*time/iu,
    );
    await less.lasts(60);
    const said = await s.refusedPress(VISIT, less.visit);
    assert.doesNotMatch(said, TOO_MUCH, 'waived money is asked back');
    assert.match(said, NOTHING_TO_CREDIT);
    const back = await credit(less.visit);
    assert.doesNotMatch(back, TOO_MUCH, 'waived money is credited');
    assert.match(back, NOTHING_TO_CREDIT);
    await billAgain(world, BILL, less.bill);
    const hour = (await s.press(VISIT, less.visit)).documentId!;
    assert.deepEqual(await amounts(hour), ['91.00']);

    // Up to 3 h: only the hour more; then down to 2:30, half of that hour back.
    const more = await billed('More', '2025-01-08');
    await letGo(world, BILL, more.bill);
    await more.lasts(180);
    const third = (await s.press(VISIT, more.visit)).documentId!;
    assert.deepEqual(await amounts(third), ['91.00']);
    assert.equal((await s.issue(third, '91')).outcome, 'succeeded');
    await more.lasts(150);
    assert.match(
      await s.refusedPress(VISIT, more.visit),
      /CAD 45\.50 was billed too much/u,
    );
    // Down to 1 h: the invoiced hour goes back whole, the waived one never.
    await more.lasts(60);
    const both = await s.refusedPress(VISIT, more.visit);
    assert.match(both, /CAD 91\.00 was billed too much/u);
    assert.match(both, NOTHING_TO_CREDIT);
    await more.lasts(180);
    await billAgain(world, BILL, more.bill);
    const two = (await s.press(VISIT, more.visit)).documentId!;
    assert.deepEqual(await amounts(two), ['182.00']);
  },
);
