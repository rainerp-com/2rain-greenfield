// postgres-suite: postgres-215 (estimate 200 s)
/**
 * GREEN-TAG-1, clicked: a returned unit that is not usable. The outcome opens
 * one repair with what failed and the unit stays blocked. A technician finds
 * the part, takes it from stock at cost and clocks time; the repair does not
 * finish while the part is not taken, the clock runs or a re-check is open.
 * Finished, the unit is bookable and its cost stands on the repair.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buy,
  invitePerson,
  move,
  newItem,
  newParty,
  takeParts,
  task,
} from '../helpers/three-in-one.js';
import {
  answerLine,
  openIn,
  readyToRent,
  refusedMove,
  rentOut,
  unitIs,
  withReturnedUnits,
} from '../helpers/returned-unit.js';
import { TECHNICIAN_ROLE } from '../helpers/three-in-one-setup.js';

const FINISH = 'Return unit to service';

test('a unit that is not usable is repaired, and the repair lets it go when its own work is settled', async (t) => {
  await withReturnedUnits(t, async (shop) => {
    const { o, mark } = shop;
    const { company, approver } = await readyToRent(shop, ['job']);
    await newItem(o, { sku: 'PART-AX19', name: 'Seal kit' });
    await buy(o, {
      name: 'Lot 2',
      item: 'Seal kit',
      quantity: '10',
      cost: '2.5',
    });
    await newParty(o, 'T-01', 'Terry Tech');
    await o.sidebar('Customers and suppliers');
    await o.open('Terry Tech');
    const contact = o.record();
    await o.taskWindow('Add role', { Role: 'Worker' });
    const technician = await invitePerson(shop, {
      name: 'Terry Tech',
      role: TECHNICIAN_ROLE.name,
      company,
      contact,
      computer: '127.0.0.4',
    });
    mark('company, unit, part and people');
    const rental = await rentOut(shop, approver, 'Rental 1');
    await o.visit(rental.address);
    await task(o, 'Return Fleet unit');
    await openIn(o, 'Unit checks', 'Rental 1', 'Being checked');
    await answerLine(o, 'Brakes hold', 'Fail');
    await answerLine(o, 'No oil leaks', 'Pass');
    await o.press('Not usable');
    assert.match(
      await o.text(),
      /The same confirmation also opens one Jobs record, with its lines\./u,
    );
    await o.press('Confirm Not usable');
    await unitIs(o, 'In repair');
    mark('not usable');

    await openIn(o, 'Jobs', 'Rental 1', 'Unit in repair');
    const job = o.address();
    console.log('JOB', await o.text());
    await o.press('Edit');
    console.log('EDIT', await o.text());
    await o.fill('Line 1 description', 'New seals');
    await o.fill('Line 1 quantity', '2');
    await o.fill('Line 1 charge', '0');
    await o.choose('Line 1 product', 'Seal', 'Seal kit');
    await o.press('Save draft');
    await o.visit(job);
    assert.match(
      await refusedMove(o, FINISH),
      /line 1 \(PART-AX19\) has 2 not taken from stock\./u,
    );
    await takeParts(o, technician, job, { quantity: '2', value: 'CAD -5.00' });
    mark('part planned and taken');

    await technician.visit(job);
    await task(technician, 'Clock in as Terry Tech');
    await o.visit(job);
    assert.match(
      await refusedMove(o, FINISH),
      /Someone is still clocked in on Rental 1\./u,
    );
    await task(technician, 'Clock out as Terry Tech', {
      Note: 'Seals fitted.',
    });
    await o.visit(job);
    assert.match(
      await refusedMove(o, FINISH),
      /line 1 \(Brakes hold\) is Open\. Stage must be Pass\./u,
    );
    await unitIs(o, 'In repair');
    await o.visit(job);
    await answerLine(o, 'Brakes hold', 'Pass');
    await move(o, FINISH);
    await unitIs(o, 'Available');
    mark('finished');

    // The cost stands on the repair; finished work takes no more lines.
    await o.visit(job);
    assert.deepEqual(
      (await o.tables()).find((table) => table.caption === 'Margin')?.rows,
      [['CAD', '0.00', '5.00', '0.00', '5.00', '-5.00']],
    );
    assert.ok(!(await o.offers('Edit')), 'a finished repair can be edited');
  });
});
