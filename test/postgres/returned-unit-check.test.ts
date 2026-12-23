// postgres-suite: postgres-274 (estimate 185 s)
/**
 * GREEN-TAG-1, clicked: a rented unit comes back. The same confirmation puts
 * it out of booking and opens one check with the questions of its kind. The
 * check does not let it go while a question that must pass is unanswered or
 * failed. Usable with a note, it is booked and handed over again with a
 * warning, and what failed waits on one repair. Checked again, it is ready.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  agreeRental,
  bookingClockBack,
  move,
  quoteRental,
  task,
  twoDays,
  wall,
} from '../helpers/three-in-one.js';
import {
  answerLine,
  openIn,
  readyToRent,
  refusedMove,
  rentOut,
  UNIT,
  unitIs,
  withReturnedUnits,
} from '../helpers/returned-unit.js';

const CAUTION =
  /Loader 1 is marked: Usable with a note\. You can still confirm\./u;

test('a returned unit is checked, goes out again with a warning, and is checked again', async (t) => {
  await withReturnedUnits(t, async (shop) => {
    const { o, mark } = shop;
    const { approver } = await readyToRent(shop);
    mark('company, kind, unit and approver');
    const rental = await rentOut(shop, approver, 'Rental 1');
    mark('out');

    // 1. One confirmation: back in stock, out of booking, one check.
    await o.visit(rental.address);
    assert.match(
      await task(o, 'Return Fleet unit'),
      /The same confirmation also opens one Unit checks record, with its lines\. If it cannot be opened, nothing is recorded\./u,
    );
    assert.ok(
      !(await o.offers('Return Fleet unit')),
      'it can be returned twice',
    );
    // The next hire begins with the first minute after the return.
    const opens = wall(1);
    await unitIs(o, 'In repair');
    mark('back');

    // 2. The questions of its kind, answered one press each.
    await openIn(o, 'Unit checks', 'Rental 1', 'Being checked');
    assert.deepEqual(
      (await o.table('Answers')).rows.map((row) => row.slice(0, 4)),
      [
        ['1', 'Brakes hold', 'Yes', 'Open'],
        ['2', 'No oil leaks', 'Yes', 'Open'],
        ['3', 'Paint is clean', 'No', 'Open'],
      ],
    );
    const check = o.address();
    await answerLine(o, 'Brakes hold', 'Pass');
    await answerLine(o, 'No oil leaks', 'Fail');
    assert.match(
      await refusedMove(o, 'Ready'),
      /Ready is not possible now\. line 2 \(No oil leaks\) is Fail\. Stage must be Pass or Not applicable\. Nothing was changed\./u,
    );
    await o.visit(check);
    await answerLine(o, 'No oil leaks', 'Pass after fail');
    await answerLine(o, 'Paint is clean', 'Fail');
    mark('answered');

    // 3. Usable with a warning: bookable, and one repair for what failed.
    await o.visit(check);
    await move(o, 'Usable with a note');
    await unitIs(o, 'Usable with a note');
    await openIn(o, 'Jobs', 'Rental 1', 'Open');
    assert.deepEqual(
      (await o.table('Findings')).rows.map((row) => row.slice(0, 3)),
      [['1', 'Paint is clean', 'Open']],
    );
    const next = twoDays();
    const second = {
      name: 'Rental 2',
      address: await quoteRental(o, 'Rental 2', next),
    };
    await agreeRental(o, approver, second);
    while (wall(0) < opens) await new Promise((r) => setTimeout(r, 500));
    await bookingClockBack(shop, 0.05, async () => {
      assert.match(
        await task(o, 'Hold Fleet unit', {
          Start: opens,
          End: next[1],
          'Which Fleet units': UNIT,
        }),
        CAUTION,
      );
      await task(o, 'Confirm Fleet unit');
    });
    await o.visit(second.address);
    assert.match(await task(o, 'Hand over Fleet unit'), CAUTION);
    mark('out again with a warning');

    // The noted unit comes back the same way, and is ready.
    await o.visit(second.address);
    await task(o, 'Return Fleet unit');
    await unitIs(o, 'In repair');
    await openIn(o, 'Unit checks', 'Rental 2', 'Being checked');
    await answerLine(o, 'Brakes hold', 'Pass');
    await answerLine(o, 'No oil leaks', 'Not applicable');
    await move(o, 'Ready');
    await unitIs(o, 'Available');
    mark('ready');
  });
});
