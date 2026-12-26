// postgres-suite: postgres-659 (estimate 300 s)
/**
 * PRICE-LIST-ANY-1 on PostgreSQL: a role that may not see what a supplier asks
 * learns it neither from the line, nor from its note, its amount or a refusal;
 * and a design that was live goes back, with the prices and amounts kept.
 *
 * Orders and buying are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BUY_LINES,
  BUYS,
  buyPrice,
  field,
  LINES,
  orderPrice,
  PRICE_SETUP,
  pricesWorld,
  SUPPLIER_PRICES,
  worksOut,
} from '../helpers/line-prices-fixture.js';
import { withProofWorld } from '../helpers/proof-world.js';
import {
  hide,
  permission,
  technicianRole,
} from '../helpers/role-reads-fixture.js';
import { technicianOf } from '../helpers/shown-prices-world.js';

test(
  'who may not see a supplier’s price learns none; a live design goes back',
  { timeout: 1_200_000 },
  (t) =>
    withProofWorld('line-prices-roles', PRICE_SETUP, async (w) => {
      const p = pricesWorld(w);
      const bolt = await p.item('Bolt', { price_cad: '11.00' });
      const customer = await w.party('Plain');
      const order = await p.order(customer, '2026-07-02');
      const old = await p.line(order, bolt, '12', { price: '7', amount: '85' });
      await w.ship([
        {
          name: 'Bought lines, technicians, and what they do not see',
          draft: () => buyPrice,
        },
      ]);
      await w.ship([
        {
          name: 'Technicians',
          // Who may add a supplier's price has to see it: they may not.
          draft: (authored: Record<string, unknown>) => {
            const { kind, role } = technicianRole(authored, [
              permission('party_read'),
              permission('item_read'),
              // They read orders, so they read what customers pay.
              permission('price_list_read'),
              permission('price_list_entry_read'),
              permission('price_list_assignment_read'),
            ]);
            return {
              kind,
              role: {
                ...role,
                applicationPermissions: role.applicationPermissions.filter(
                  (id) =>
                    !id.startsWith(permission(SUPPLIER_PRICES)) ||
                    id.endsWith('_read'),
                ),
              },
            };
          },
        },
      ]);
      const { read, ship, technician } = await technicianOf(w);
      await ship(
        'Technicians do not see what suppliers ask',
        hide(SUPPLIER_PRICES, field(`${SUPPLIER_PRICES}_price`)),
      );
      const supplier = await w.party('X');
      const offer = await p.supplierPrice(bolt, supplier, '1', '2.37', {
        supplier_item_number: 'X-77',
      });
      const buy = await p.order(supplier, '2026-07-02', 'CAD', BUYS);
      const line = await p.line(buy, bolt, '10', {}, BUY_LINES);

      await t.test('the owner reads 2.37, 23.70 and where from', async () => {
        assert.deepEqual(await p.shown(line, BUY_LINES), [
          '2.37',
          '23.70',
          'Price of this supplier, their number X-77',
        ]);
      });
      await t.test('a technician reads none of it', async () => {
        const seen = await read(BUY_LINES, line);
        for (const name of ['price', 'amount', 'price_comes_from'])
          assert.ok(
            (seen.withheldFieldIds ?? []).includes(
              field(`${BUY_LINES}_${name}`),
            ),
            name,
          );
        const listed = await read(SUPPLIER_PRICES, offer);
        for (const one of [seen, listed])
          assert.doesNotMatch(JSON.stringify(one.values), /2\.37|23\.7/u);
        assert.doesNotMatch(JSON.stringify(seen.values), /X-77/u);
      });

      await t.test(
        'nor how many and since when, hidden by themselves',
        async () => {
          await w.ship(
            [
              {
                name: 'They see the price, not from how many or since when',
                draft: () =>
                  hide(
                    SUPPLIER_PRICES,
                    field(`${SUPPLIER_PRICES}_from_quantity`),
                    field(`${SUPPLIER_PRICES}_valid_from`),
                  ),
              },
            ],
            'instead',
          );
          await technician();
          await p.supplierPrice(bolt, supplier, '100', '2.11', {
            valid_from: '2026-07-01',
          });
          const many = await p.line(buy, bolt, '120', {}, BUY_LINES);
          assert.match(
            String((await p.shown(many, BUY_LINES))[2]),
            /from 100, since 2026-07-01/u,
          );
          const seen = await read(BUY_LINES, many);
          assert.doesNotMatch(
            JSON.stringify(seen.values),
            /from 100|since 2026-07-01/u,
          );
        },
      );

      const orderRules = [
        { name: 'Orders from the lists', draft: () => orderPrice },
        {
          name: 'What an order line comes to',
          draft: () => worksOut(LINES, 'quantity', { savedRecords: 'keep' }),
        },
      ];
      for (const rule of orderRules) await w.ship([rule]);
      const priced = await p.line(order, bolt, '2');
      assert.deepEqual((await p.shown(priced)).slice(0, 2), ['11.00', '22.00']);
      assert.deepEqual((await p.shown(old)).slice(0, 2), ['7.00', '85.00']);

      await t.test(
        'the amount is typed again, and what is there stays',
        async () => {
          await w.ship([], 'instead');
          assert.deepEqual((await p.shown(priced)).slice(0, 2), [
            '11.00',
            '22.00',
          ]);
          await p.edit(priced, { quantity: '3', amount: '30' });
          assert.deepEqual((await p.shown(priced)).slice(0, 2), [
            '11.00',
            '30.00',
          ]);
          assert.deepEqual((await p.shown(old)).slice(0, 2), ['7.00', '85.00']);
        },
      );
      await t.test('without the rule no price is looked up', async () => {
        await w.ship([], 'instead');
        assert.deepEqual((await p.shown(priced)).slice(0, 2), [
          '11.00',
          '30.00',
        ]);
        await p.edit(priced, { quantity: '4' });
        assert.equal((await p.shown(priced))[0], '11.00');
        const typed = await p.line(order, bolt, '1', {
          price: '8',
          amount: '8',
        });
        assert.deepEqual((await p.shown(typed)).slice(0, 2), ['8.00', '8.00']);
      });
    }),
);
