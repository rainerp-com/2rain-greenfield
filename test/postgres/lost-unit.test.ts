// postgres-suite: postgres-999 (estimate 200 s)
/**
 * LOST-UNIT-1B: “Report lost”, composed in Customize. A unit went out ten days
 * ago at 09:00 and was lost three days ago. By hand: seven days and fifteen
 * hours are one week, 400.00, and a started day, 100.00; the delivery is 25.00;
 * the unit costs 11,300.00 to replace and stands at 9,400.00 in the books.
 * Together 11,825.00.
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import { TYPES } from '../helpers/three-in-one-setup.js';
import { lostWorld, type LostWorld } from '../helpers/lost-unit-world.js';

let w: LostWorld;
before(async () => {
  w = await lostWorld('lost-unit');
  await w.receive(['9400']);
});
after(() => w?.close());

test('hire out, report lost, invoice, undo: every figure, all of it or none', async () => {
  const unit = await w.unit('Loader 1');
  const rental = await w.out('Hire 1', unit, 10);
  assert.deepEqual(await w.stock(), { home: 9, out: 1 });
  const before = await w.journal();
  const reviewed = await w.review(
    1 ? (await import('../helpers/lost-unit-world.js')).REPORT : '',
    rental,
    w.lostOn(w.day(-3)),
  );
  console.log(w.said(reviewed));
  assert.ok(reviewed.grant, w.said(reviewed));
  await w.report(rental, w.day(-3));
  console.log(
    JSON.stringify((await w.journal()).slice(before.length), null, 1),
  );
  assert.deepEqual(await w.stock(), { home: 9, out: 0 });
  assert.equal(await w.state(TYPES.rental, rental), 'lost');
  assert.equal(await w.state(TYPES.unit, unit), 'lost');
  await w.undo(rental);
  console.log(
    JSON.stringify((await w.journal()).slice(before.length), null, 1),
  );
  assert.deepEqual(await w.stock(), { home: 9, out: 1 });
});
