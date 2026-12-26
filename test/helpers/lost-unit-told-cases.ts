/**
 * LOST-UNIT-2: what the trial found, case by case, on the company of
 * `lost-unit-world.ts` that keeps its stock in the books.
 */
import assert from 'node:assert/strict';

import type { LostCase } from './lost-unit-cases.js';
import { LOSSES } from './lost-unit-design.js';
import { numberedItem } from './lost-unit-numbers.js';
import { NS } from '../agent/agent-world.js';
import { REPORT, UNDO, type LostWorld } from './lost-unit-world.js';
import { taxCatalog } from './sales-tax-world.js';
import { taxRules } from './tax-rules-world.js';
import { TYPES } from './three-in-one-setup.js';

const ids = (rows: readonly { readonly id: string }[]) =>
  new Set<unknown>(rows.map(({ id }) => id));

/** While `run` goes on, the manager's role has not got the right. */
export async function managerWithout(
  w: LostWorld,
  right: string,
  run: () => Promise<void>,
): Promise<void> {
  const set = (value: string) =>
    w.admin.query(
      `UPDATE platform.current_policy_permission_grants g SET revoked_at=${value}
         FROM platform.current_policy_roles r
        WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
          AND r.role_key='local-demo-manager' AND g.permission_id=$1`,
      [`${NS}:permission.${right}`],
    );
  assert.equal((await set('clock_timestamp()')).rowCount, 1, right);
  try {
    await run();
  } finally {
    await set('NULL');
  }
}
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

/** What an undo is stopped by, told by its numbers to who may read them. */
const PLAIN =
  /What this action billed was used or credited since, so it cannot be taken back\. Nothing was undone\. Ask somebody who may read the invoices/u;
async function plainWithout(
  w: LostWorld,
  rental: string,
  types: readonly string[],
  secret: readonly string[],
): Promise<void> {
  for (const type of types)
    await managerWithout(w, `${type}_read`, async () => {
      const reviewed = await w.review(UNDO, rental);
      assert.equal(reviewed.grant, undefined);
      const said = w.said(reviewed);
      assert.match(said, PLAIN, `without the right to ${type}: ${said}`);
      for (const one of secret) assert.ok(!said.includes(one), said);
    });
}

/** On the company that keeps its stock in the books. */
export const READ_CASES: readonly LostCase[] = [
  {
    name: 'who may undo but not read invoices, credits or payments reads that something stands in the way, and no number, amount or day',
    async run(w) {
      const rental = await w.out('Reads', await w.unit('Loader R'), 10);
      const known = ids(await w.bills());
      await w.report(rental, w.day(-3));
      const [bill] = await w.bills(known);
      const rent = bill!.lines.find(({ amount }) => Number(amount) === 500)!;
      const paid = await w.pay(bill!.id, '50');
      await plainWithout(
        w,
        rental,
        [TYPES.invoice, TYPES.payment],
        [bill!.number!, paid.number],
      );
      await paid.release();
      const credit = await w.numberOf(
        TYPES.credit,
        await w.credit(bill!.id, rent.id, '100'),
      );
      assert.match(w.said(await w.review(UNDO, rental)), new RegExp(credit));
      await plainWithout(
        w,
        rental,
        [TYPES.invoice, TYPES.credit],
        [bill!.number!, credit, '100.00', '20'],
      );
    },
  },
];

/** Where the time is billed every seven days: a week is on an invoice of its
 * own before the loss. */
export const EARLIER_CASES: readonly LostCase[] = [
  {
    name: 'a credit of an earlier week: given before the loss and only used later it stops no undo; given after it, it does, by name to who may read it',
    async run(w) {
      const rental = await w.out('Earlier', await w.unit('Loader E'), 10);
      const known = ids(await w.bills());
      await w.generate(rental);
      await w.generate(rental);
      const week = (await w.bills(known)).find(
        ({ lines }) => Number(lines[0]!.amount) === 400,
      )!;
      await w.date(week.id);
      await w.post(TYPES.invoice, week.id);
      const number = await w.numberOf(TYPES.invoice, week.id);
      const line = (await w.bills()).find(({ id }) => id === week.id)!
        .lines[0]!;
      const before = await w.credit(week.id, line.id, '100');
      await w.report(rental, w.day(-2));
      await w.useCredit(before, week.id, '100');
      const billed = await w.bills(known);
      await w.undo(rental);
      // The week and its credit stand as they did.
      assert.deepEqual(
        (await w.bills(known)).filter(({ state }) => state !== 'void'),
        billed.filter(({ id }) => id === week.id),
      );
      // Reported again, and credited after that.
      await w.report(rental, w.day(-2));
      const since = await w.numberOf(
        TYPES.credit,
        await w.credit(week.id, line.id, '50'),
      );
      const reviewed = await w.review(UNDO, rental);
      assert.equal(reviewed.grant, undefined);
      assert.match(
        w.said(reviewed),
        new RegExp(
          `since then credit ${since} gave back CAD 50[.]00 of invoice ${number}, [^;.]*20[0-9]{2}[.] .* Void credit ${since} first`,
          'u',
        ),
      );
      await plainWithout(
        w,
        rental,
        [TYPES.invoice, TYPES.credit],
        [number, since, '50.00', '20'],
      );
    },
  },
];

/** On `LOST_DATES_STEPS`, whose second action bills the loss and no rent. */
export const ALONE_CASES: readonly LostCase[] = [
  {
    name: 'a price of 0.00 stands on the invoice beside another line that is billed, and alone it makes none',
    async run(w) {
      const alone = `${NS}:operation.${TYPES.rental}_action_bill_the_loss_alone`;
      const billed = async (label: string, before?: string) => {
        const rental = await w.out(
          label,
          await w.unit(`Loader ${label}`, '0'),
          10,
          5,
          'CAD',
          undefined,
          '09:00',
          {},
          async (order) =>
            before &&
            w.world.create(
              LOSSES,
              {
                line_number: '1',
                what: 'Cleaning',
                quantity: '0',
                unit: 'EA',
                charge: before,
              },
              { parent: order },
            ),
        );
        const known = ids(await w.bills());
        const reviewed = await w.review(alone, rental, w.lostOn(w.day(-4)));
        assert.ok(reviewed.grant, w.said(reviewed));
        assert.match(w.said(reviewed), /› is charged at 0\.00/u);
        await w.confirm(alone, reviewed);
        return (await w.bills(known)).map(({ lines }) =>
          lines.map(({ amount }) => Number(amount)),
        );
      };
      assert.deepEqual(await billed('Beside', '40'), [[40, 0]]);
      assert.deepEqual(await billed('Alone'), []);
    },
  },
];
