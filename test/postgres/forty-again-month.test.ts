// postgres-suite: postgres-843 (estimate 270 s)
/**
 * FORTY-AGAIN-1: tasks 37, 38 and 40 of the forty everyday tasks, by clicking
 * in the real sign-in, over the last month that is over: what each machine
 * earned, the budget beside what happened, and the month closed, opened and
 * closed again; and of task 8 the month's share of the insurance, which waits
 * for the month's end. The record is docs/execution/packets/FORTY-AGAIN-1.md.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { DESK, OFFICE, TEN_STEPS } from '../helpers/forty-again-design.js';
import * as month from '../helpers/forty-again-month.js';
import { invitePerson, withThreeInOne } from '../helpers/three-in-one.js';
import { threeInOneInitial } from '../helpers/three-in-one-setup.js';

test('a month is read by machine, compared and closed', (t) =>
  withThreeInOne(
    t,
    async (shop) => {
      const company = await month.theMonth(shop);
      const theo = await invitePerson(shop, {
        name: 'Theo Marsh',
        role: DESK.name,
        company,
      });
      await theo.home();
      const priya = await invitePerson(shop, {
        name: 'Priya Holt',
        role: OFFICE.name,
        company,
        computer: '127.0.0.4',
      });
      await priya.home();
      shop.mark('the month, the desk and the office');
      await month.budgetEntered(shop);
      await month.hiresBilled(theo);
      await month.whatEachEarned(shop);
      shop.mark('37');
      await month.monthOfInsurance(shop, priya);
      shop.mark('8, its month');
      await month.depreciated(shop);
      await month.budgetCompared(shop);
      shop.mark('38');
      assert.deepEqual(await month.monthClosed(shop), {
        '1010': '28910.00',
        '1100': '1770.00',
        '1400': '1320.00',
        '1500': '28800.00',
        '1590': '-600.00',
        '3000': '-60000.00',
        '4000': '-1770.00',
        '6000': '970.00',
        '6200': '600.00',
      });
      shop.mark('40');
    },
    { worker: true, initial: () => threeInOneInitial(TEN_STEPS()) },
  ));
