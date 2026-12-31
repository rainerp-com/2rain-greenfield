// postgres-suite: postgres-597 (estimate 164 s)
/**
 * TOGETHER-1, slice 2, on PostgreSQL: goods bought for 600.00 that one company
 * sells to another for 1,000.00 are no sale of the two together and stand in
 * stock for 600.00; half of them sold for 650.00 cost 300.00. What cannot be
 * taken out is named. The record types are made in Customize by this test.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  CREDIT,
  INVOICE,
  ownBillsDesign,
} from '../helpers/own-company-bills-design.js';
import { BILL, withOwnBills } from '../helpers/own-company-bills-world.js';
import { placesType, togetherReport } from '../helpers/together-designs.js';
import { goodsBooks, goodsDesign } from '../helpers/together-goods-world.js';
import { harbour } from '../helpers/together-world.js';

type Json = Record<string, unknown>;
const HOME = 'Default legal entity';
const AWAY = 'Quayside Rentals';
const before = [
  ...ownBillsDesign().changes.map((c) => c.patch as unknown as Json),
  placesType(),
];
const more = goodsDesign(before);
const design = [...before, ...more];
const INCOME = togetherReport(design, 'income_together', { label: 'Income' });
const BALANCE = togetherReport(design, 'balance_together', {
  label: 'Balance',
});
const DIFFERS = togetherReport(design, 'differs_together', {
  label: 'Differs',
});

test('goods between companies as one', { timeout: 900_000 }, async (t) => {
  await withOwnBills(
    'together-goods',
    async (w) => {
      const h = await harbour(w);
      // An invoice finds its income by itself only where there is one account.
      await w.asOwner(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,false)',
        [
          w.rental,
          w.accounts.get(`${w.rental} 4500`),
          '4500',
          'northstar.ledger:role.revenue',
          'Quay fees',
        ],
      );
      const g = await goodsBooks(w, [w.shop, w.rental]);
      for (const company of [w.shop, w.rental])
        for (const [number, line] of [
          ['1100', 'Owed by customers'],
          ['1200', 'Goods'],
          ['2000', 'Owed to suppliers'],
          ['2100', 'Arrived, not billed'],
          ['4000', 'Sales'],
          ['5000', 'Cost of goods'],
          ['6000', 'Costs'],
        ] as const)
          await h.place(company, number, line);
      const customer = await w.supplier('Quayside');
      const supplier = await w.supplier('Harbour Repairs');
      const mill = await w.supplier('Mill');
      const skipper = await w.supplier('Skipper');
      await w.nameThem(w.shop, customer, null);
      await w.nameThem(w.rental, null, supplier);
      const rope = await g.item('Rope');
      await g.arrive(w.shop, mill, rope, '10', '60');
      const order = await g.sell(w.shop, customer, rope, '10', '100');
      const invoice = await g.bill(w.shop, order);

      const amounts = async (report: Json) => {
        const page = await h.read(report);
        const lines = new Map<string, number>();
        for (const row of page.rows) {
          // A line of two companies has a sum of its own, without a company.
          if (!row[2]) continue;
          const cents = row.at(-1)?.replaceAll(/[ ,A-Z]/gu, '');
          lines.set(row[1]!, (lines.get(row[1]!) ?? 0) + Number(cents));
        }
        return { ...page, of: (line: string) => lines.get(line) ?? 0 };
      };

      await t.test('an invoice without a bill there is named', async () => {
        const { text, of } = await amounts(INCOME);
        assert.match(
          text,
          new RegExp(
            `${HOME} billed ${AWAY} 1,?000\\.00 CAD with INV-\\d+, and no bill that stands was made from it there`,
            'u',
          ),
        );
        assert.equal(of('Sales'), 1000);
        const { rows } = await h.read(DIFFERS);
        assert.ok(
          rows.some((row) => /No bill that stands/u.test(row.join(' '))),
          JSON.stringify(rows),
        );
      });

      w.drafted(await w.confirm(invoice, await w.review(invoice)));
      const bill = (await w.bills()).at(-1)!.id;
      const arrival = await g.arrive(w.rental, supplier, rope, '10', '0');
      await t.test('its bill is a draft: named, nothing out', async () => {
        const { text, of } = await amounts(INCOME);
        assert.match(text, /because the two do not come to the same/u);
        assert.equal(of('Sales'), 1000);
      });

      await w.issue(BILL, bill, undefined, w.rental);
      await t.test('booked as a cost there: income and cost go', async () => {
        const { of, text } = await amounts(INCOME);
        assert.deepEqual(
          [of('Sales'), of('Costs'), of('Cost of goods')],
          [0, 0, -600],
        );
        assert.doesNotMatch(text, /stays an income/u);
      });

      await g.addToStock(w.rental, bill, '1000', arrival);
      await t.test('all on its shelf: sales 0.00, stock 600.00', async () => {
        const income = await amounts(INCOME);
        assert.deepEqual(
          ['Sales', 'Costs', 'Cost of goods'].map(income.of),
          [0, 0, 0],
        );
        const { of, rows } = await amounts(BALANCE);
        assert.equal(of('Goods'), 600);
        assert.equal(of('Gain between own companies still in the goods'), 400);
        assert.equal(rows.at(-1)?.at(-1), '0.00 CAD');
      });

      await t.test('who may not read what goods cost is told so', () =>
        w.without(
          'northstar.app:permission.inventory_movement_read',
          async () => {
            const { text, of } = await amounts(INCOME);
            assert.match(text, /because what the goods cost may not be read/u);
            assert.equal(of('Sales'), 1000);
          },
        ),
      );

      await t.test('who may not read the bills has nothing taken out', () =>
        w.without(`northstar.app:permission.${BILL}_read`, async () => {
          const { text, of } = await amounts(INCOME);
          assert.match(text, /could not be read whole/u);
          assert.doesNotMatch(text, /INV-/u);
          assert.equal(of('Sales'), 1000);
        }),
      );

      const out = await g.sell(w.rental, skipper, rope, '5', '130');
      await g.bill(w.rental, out);
      await t.test(
        'half sold for 650.00: cost 300.00, stock 300.00',
        async () => {
          const income = await amounts(INCOME);
          assert.deepEqual(
            ['Sales', 'Costs', 'Cost of goods'].map(income.of),
            [650, 0, -300],
          );
          const { of, rows } = await amounts(BALANCE);
          assert.equal(of('Goods'), 300);
          assert.equal(rows.at(-1)?.at(-1), '0.00 CAD');
        },
      );

      await t.test('the other half is sold back: still 300.00', async () => {
        await w.nameThem(w.rental, supplier, null, w.shop);
        await w.nameThem(w.shop, null, customer, w.rental);
        const back = await g.bill(
          w.rental,
          await g.sell(w.rental, supplier, rope, '5', '100'),
        );
        const made = w.drafted(
          await w.confirm(back, await w.review(back, w.rental), w.rental),
        );
        const home = await g.arrive(w.shop, customer, rope, '5', '0');
        await w.issue(BILL, made.billId, undefined, w.shop);
        await g.addToStock(w.shop, made.billId, '500', home);
        const income = await amounts(INCOME);
        assert.deepEqual(
          ['Sales', 'Costs', 'Cost of goods'].map(income.of),
          [650, 0, -300],
        );
        const { of, rows } = await amounts(BALANCE);
        assert.equal(of('Goods'), 300);
        assert.equal(of('Gain between own companies still in the goods'), 200);
        assert.equal(rows.at(-1)?.at(-1), '0.00 CAD');
      });

      await t.test('the database answers nobody else', async () => {
        const asked = [
          [w.shop, w.rental],
          [w.rental, w.shop],
        ].map(([seller, buyer]) => ({
          seller,
          invoice: w.id('entity', INVOICE),
          buyer,
          bill: w.id('entity', BILL),
        }));
        const ask = (
          companies: readonly string[],
          {
            tenant,
            pairs = asked,
            what = "->>'kind'",
          }: { tenant?: string; pairs?: unknown[]; what?: string } = {},
        ) =>
          w.as(async (view) => {
            const client = await w.pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                [tenant ?? view.tenantId, view.environmentId, view.principalId],
              );
              const { rows } = await client.query<{ a: unknown }>(
                `SELECT platform.ledger_together_goods($1::uuid[],$2,$3,$4,'2100-01-01',$5::jsonb,$1::uuid[])${what} AS a`,
                [
                  companies,
                  view.release.releaseId,
                  view.pointer.fence,
                  view.entryPolicyVersion,
                  JSON.stringify(pairs),
                ],
              );
              return rows[0]!.a;
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          });
        assert.equal(await ask([w.shop, w.rental]), 'goods');
        // A company of nobody here, and one alone.
        assert.equal(
          await ask([w.shop, '10000000-0000-4000-8000-00000000dead']),
          null,
        );
        assert.equal(await ask([w.shop]), null);
        // The same two, asked from another tenant.
        assert.equal(
          await ask([w.shop, w.rental], { tenant: randomUUID() }),
          null,
        );
        // Nothing of a pair that the program did not name, or whose bills or
        // credits this person may not read, whoever names it.
        const numbers = "->'papers' @? '$[*].number'";
        const both = [w.shop, w.rental];
        assert.equal(await ask(both, { what: numbers }), true);
        assert.equal(await ask(both, { what: numbers, pairs: [] }), false);
        for (const type of [BILL, CREDIT])
          await w.without(`northstar.app:permission.${type}_read`, async () =>
            assert.equal(await ask(both, { what: numbers }), false, type),
          );
      });

      await t.test(
        'too much between them: the statement stays, and says so',
        async () => {
          await w.pool.query(
            `CREATE OR REPLACE FUNCTION platform.ledger_together_goods(companies uuid[], released uuid, pinned_fence bigint, epoch text, through_day date, asked jsonb, costed uuid[])
             RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN PERFORM pg_sleep(30); RETURN NULL; END $$`,
          );
          const { text, of } = await amounts(INCOME);
          assert.match(text, /too much between these companies/u);
          assert.equal(of('Sales'), 2150);
        },
      );
    },
    [placesType(), ...more, INCOME, BALANCE, DIFFERS],
  );
});
