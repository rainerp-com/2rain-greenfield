/**
 * LOST-UNIT-2: what the trial found, case by case, on the company of
 * `lost-unit-world.ts` that keeps its stock in the books.
 */
import assert from 'node:assert/strict';

import type { LostCase } from './lost-unit-cases.js';
import { numberedItem } from './lost-unit-numbers.js';
import { REPORT } from './lost-unit-world.js';
import { TYPES } from './three-in-one-setup.js';

const ids = (rows: readonly { readonly id: string }[]) =>
  new Set<unknown>(rows.map(({ id }) => id));

export const NUMBER_CASES: readonly LostCase[] = [
  {
    name: 'a unit followed by serial number: exactly that number leaves, is read before the yes, and comes back',
    async run(w) {
      const { item, stands } = await numberedItem(w, {
        'S-1': '9000',
        'S-2': '8000',
      });
      const unit = await w.unit('S-1', '11300', { stock_item: item });
      const rental = await w.out('Numbered 1', unit, 10);
      assert.deepEqual(await stands(), { 'S-1 out': 1, 'S-2 home': 1 });
      // What it is called now is not what went out.
      await w.world.invoke(`${TYPES.unit}_update`, {
        recordId: unit,
        expectedRevision: await w.revision(TYPES.unit, unit),
        patch: { [`northstar.app:field.${TYPES.unit}_name`]: 'S-2' },
      });
      const entries = (await w.journal()).length;
      const known = ids(await w.bills());
      const reviewed = await w.review(REPORT, rental, w.lostOn(w.day(-3)));
      assert.ok(reviewed.grant, w.said(reviewed));
      assert.match(w.said(reviewed), /serial number S-1 leaves stock/u);
      // Stock is kept at the average of its item: 9,000.00 and 8,000.00.
      assert.match(w.said(reviewed), /CAD -8500\.00/u);
      assert.deepEqual(await stands(), { 'S-1 out': 1, 'S-2 home': 1 });
      const done = await w.confirm(REPORT, reviewed);
      assert.equal(done.outcome, 'succeeded');
      assert.deepEqual(await stands(), { 'S-2 home': 1 });
      assert.deepEqual(
        (await w.journal()).slice(entries).map(({ lines }) => lines),
        [
          ['1200 C 850000', '5000 D 850000'],
          ['1100 D 1182500', '4000 C 1182500'],
        ],
      );
      assert.equal(Number((await w.bills(known))[0]!.total), 11825);
      const undone = await w.undo(rental);
      assert.match(w.said(undone), /Its serial number S-1 comes back/u);
      assert.deepEqual(await stands(), { 'S-1 out': 1, 'S-2 home': 1 });
      assert.deepEqual(
        (await w.journal()).slice(entries + 2).map(({ lines }) => lines),
        [
          ['1100 C 1182500', '4000 D 1182500'],
          ['1200 D 850000', '5000 C 850000'],
        ],
      );
      // The same one can be lost again, and come back as if nothing had been.
      await w.report(rental, w.day(-9));
      assert.deepEqual(await stands(), { 'S-2 home': 1 });
      await w.undo(rental);
      await w.moveUnit(rental, 'return');
      assert.deepEqual(await stands(), { 'S-1 home': 1, 'S-2 home': 1 });
    },
  },
  {
    name: 'a unit of a lot: one of that lot leaves, and comes back to it',
    async run(w) {
      const { item, stands } = await numberedItem(
        w,
        { 'LOT-A': '100', 'LOT-B': '200' },
        'batch',
      );
      const unit = await w.unit('LOT-B', '300', { stock_item: item });
      const rental = await w.out('Lot 1', unit, 10);
      const reviewed = await w.report(rental, w.day(-3));
      assert.match(w.said(reviewed), /lot number LOT-B leaves stock/u);
      assert.deepEqual(await stands(), { 'LOT-A home': 5, 'LOT-B home': 4 });
      await w.undo(rental);
      assert.deepEqual(await stands(), {
        'LOT-A home': 5,
        'LOT-B home': 4,
        'LOT-B out': 1,
      });
    },
  },
];
