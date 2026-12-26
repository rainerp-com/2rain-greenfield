/**
 * LOST-UNIT-2: what the trial found, case by case, on the company of
 * `lost-unit-world.ts` that keeps its stock in the books.
 */
import assert from 'node:assert/strict';

import type { LostCase } from './lost-unit-cases.js';
import { numberedItem } from './lost-unit-numbers.js';
import { REPORT } from './lost-unit-world.js';
import { taxCatalog } from './sales-tax-world.js';
import { taxRules } from './tax-rules-world.js';
import { TYPES } from './three-in-one-setup.js';

const ids = (rows: readonly { readonly id: string }[]) =>
  new Set<unknown>(rows.map(({ id }) => id));

/** On `LOST_BARE_STEPS`: a hand-over moves no stock and names no number. */
export const UNNUMBERED_CASES: readonly LostCase[] = [
  {
    name: 'a unit whose number nobody knows is refused by name, with what to do',
    async run(w) {
      const { item, stands } = await numberedItem(w, { 'S-7': '9000' });
      const unit = await w.unit('Loader 7', '11300', { stock_item: item });
      const rental = await w.out('Unnumbered', unit, 10);
      const known = await w.bills();
      const reviewed = await w.review(REPORT, rental, w.lostOn(w.day(-3)));
      assert.equal(reviewed.grant, undefined);
      assert.match(
        w.said(reviewed),
        new RegExp(
          `The item of ‹[^›]*${unit}› is followed by serial number, and nothing says which one it is.*in Customize, and to choose there which field is its number`,
          'u',
        ),
      );
      assert.deepEqual(await stands(), { 'S-7 home': 1 });
      assert.deepEqual(await w.bills(), known);
      assert.equal(await w.state(TYPES.rental, rental), 'agreed');
    },
  },
];

/** On `LOST_TAXED_STEPS`: tax A 10 % and tax B 4 %, both invented. Rent has
 * both, a delivery only A, and what is replaced what its rule says. */
export const TAX_CASES: readonly LostCase[] = [
  {
    name: 'on a taxed invoice each line takes the code of the company’s setting; one without is refused by its name',
    async run(w) {
      const {
        rows: [scope],
      } = await w.admin.query<{ t: string; e: string }>(
        'SELECT tenant_id::text AS t,environment_id::text AS e FROM platform.active_release_pointers LIMIT 1',
      );
      await taxCatalog(w.admin, [scope!.t, scope!.e, w.company]);
      const rules = taxRules({
        app: w.world,
        pool: w.admin,
        world: w.world,
      } as never);
      await rules.enter('Rent', 'BOTH');
      const unit = await w.unit('Loader T');
      const elsewhere = await w.out('Taxed 0', await w.unit('Loader 0'), 10);
      const rental = await w.out(
        'Taxed 1',
        unit,
        10,
        5,
        'CAD',
        undefined,
        '09:00',
        { used_at: 'Place 1' },
      );
      const known = new Set<unknown>((await w.bills()).map(({ id }) => id));
      const entries = (await w.journal()).length;
      const stock = await w.stock();
      const read = (id = rental) => w.review(REPORT, id, w.lostOn(w.day(-3)));
      // The order does not say where it is used, so no rule can answer.
      const nowhere = await read(elsewhere);
      assert.equal(nowhere.grant, undefined, w.said(nowhere));
      assert.match(w.said(nowhere), /names a place/u);
      // No rule for what is replaced: the line is named, and the setting.
      const unruled = await read();
      assert.equal(unruled.grant, undefined, w.said(unruled));
      for (const words of [
        /“[^”]*Loader T[^”]*”: there is no tax rule for “Replacement” in Place 1[.] Ask whoever keeps the Sales tax page/u,
        /The line of 25[.]00: there is no tax rule for “Delivery”/u,
      ])
        assert.match(w.said(unruled), words);
      assert.deepEqual(await w.stock(), stock);
      assert.equal((await w.journal()).length, entries);
      await rules.enter('Replacement', 'NONE');
      await rules.enter('Delivery', 'ONLY-A');
      // 500.00 at 14 %, 25.00 at 10 % and 11,300.00 without: 72.50 of tax.
      const reviewed = await w.report(rental, w.day(-3));
      assert.match(w.said(reviewed), /Total CAD 11897\.50/u);
      const [bill, ...others] = await w.bills(known);
      assert.deepEqual(others, []);
      assert.equal(Number(bill!.total), 11897.5);
      assert.deepEqual(
        (await w.journal()).slice(entries).map(({ lines }) => lines),
        [
          ['1200 C 940000', '5000 D 940000'],
          ['1100 D 1189750', '2100 C 5250', '2110 C 2000', '4000 C 1182500'],
        ],
      );
      await w.undo(rental);
      assert.deepEqual(
        (await w.journal()).slice(entries + 2).map(({ lines }) => lines),
        [
          ['1100 C 1189750', '2100 D 5250', '2110 D 2000', '4000 D 1182500'],
          ['1200 D 940000', '5000 C 940000'],
        ],
      );
      assert.deepEqual(await w.stock(), stock);
    },
  },
];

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
