// postgres-suite: postgres-672 (estimate 300 s)
/**
 * PRICE-LIST-ANY-1 on PostgreSQL: a role that may not see what a supplier asks
 * learns it neither from the line, nor from its note, its amount or a refusal;
 * and a design that was live goes back, with the prices and amounts kept.
 *
 * Orders and buying are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  BUY_LINES,
  BUYS,
  buyPrice,
  changeSet,
  entity,
  field,
  LINES,
  orderPrice,
  ORDERS,
  PRICE_SETUP,
  SUPPLIER_PRICES,
  worksOut,
} from '../helpers/line-prices-fixture.js';
import { pricesWorld } from '../helpers/line-prices-world.js';
import { withProofWorld } from '../helpers/proof-world.js';
import {
  hide,
  permission,
  technicianRole,
} from '../helpers/role-reads-fixture.js';
import { BEN, technicianOf } from '../helpers/shown-prices-world.js';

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

      await w.ship([
        {
          name: 'Order lines start from the lists; what they come to',
          draft: () =>
            changeSet([
              orderPrice,
              worksOut(LINES, 'quantity', { savedRecords: 'keep' }),
            ]),
        },
      ]);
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

test(
  'an exact price is told by no door to whom the price is hidden from',
  { timeout: 900_000 },
  (t) =>
    withProofWorld('line-prices-exact', PRICE_SETUP, async (w) => {
      const p = pricesWorld(w);
      const washer = await p.item('Washer');
      const customer = await w.party('Plain');
      await p.priceList('W', {
        of: washer,
        prices: [['1', '0.125']],
        customers: [customer],
      });
      const EXACT = field(`${LINES}_price_exact`);
      const amount = worksOut(LINES, 'quantity', { savedRecords: 'keep' });
      (amount.value.expression.right as { fieldId: string }).fieldId = EXACT;
      await w.ship([
        {
          name: 'Prices with every place',
          draft: () => changeSet([{ ...orderPrice, places: 'all' }, amount]),
        },
        {
          name: 'What was changed on an order',
          draft: () => ({
            kind: 'declareChangeHistory',
            entity: entity(ORDERS),
            show: true,
          }),
        },
      ]);
      await w.ship([
        {
          name: 'Technicians, who write no line',
          draft: (authored: Record<string, unknown>) => {
            const { kind, role } = technicianRole(
              authored,
              [
                'party',
                'item',
                'price_list',
                'price_list_entry',
                'price_list_assignment',
              ].map((one) => permission(`${one}_read`)),
            );
            return {
              kind,
              role: {
                ...role,
                applicationPermissions: role.applicationPermissions.filter(
                  (id) =>
                    !id.startsWith(permission(LINES)) || id.endsWith('_read'),
                ),
              },
            };
          },
        },
      ]);
      const { ship, technician } = await technicianOf(w);
      await technician();
      const order = await p.order(customer, '2026-07-02');
      const line = await p.line(order, washer, '1000');
      // The history then tells the amount of before.
      await w.edit(LINES, line, { what: 'Looked at', quantity: '2000' });

      type Asked = Record<string, unknown>;
      const as = <T>(actor: string, body: (view: never) => Promise<T>) =>
        w.app.runtime.entry.run(
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
          body as never,
        ) as Promise<T>;
      const ask = (actor: string, query: string, args: Asked) =>
        as(actor, (view) =>
          w.app.runtime.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: `northstar.app:query.${LINES}_${query}`,
            arguments: {
              [`northstar.app:parameter.${LINES}_${query}_legal_entity_scope`]:
                COMPANY,
              ...args,
            },
          } as never),
        );
      const list = (actor: string, more: Asked = {}) =>
        ask(actor, 'list', {
          includeArchived: false,
          list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 25,
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
            ...more,
          },
        });
      const html = async (actor: string) =>
        (
          await fetch(String(w.urlOf(ORDERS, order)), {
            headers: { cookie: `northstar-demo-actor=${actor}` },
          })
        ).text();
      const assistant = (actor: string) =>
        new OperationsAgentSession({
          immediateEdits: firstPartyImmediateEdits(),
          runtime: w.app.runtime as never,
          personHeaders: { cookie: `northstar-demo-actor=${actor}` },
          companyId: COMPANY,
          businessCalendar: {
            timeZone: 'America/New_York',
            businessDayBoundary: '00:00',
          },
          autoApproveReversible: true,
          approve: async () => true,
        }).call('erp_query', {
          queryId: `northstar.app:query.${LINES}_get`,
          arguments: { recordId: line },
        });
      const doors = {
        record: (actor: string) => ask(actor, 'get', { recordId: line }),
        // Search, reports and a download read this same list; lines have no
        // download of their own.
        list: (actor: string) => list(actor),
        page: html,
        history: (actor: string) =>
          as(actor, (view) =>
            w.app.runtime.recordChanges(
              view,
              COMPANY,
              // The page of the order tells those of its lines.
              { entityId: entity(ORDERS), recordId: order },
              true,
            ),
          ),
        assistant,
      };
      const FIGURES = /0?\.1250*\b|\b125\.0/u;
      const told = async (actor: string) => {
        const found: string[] = [];
        for (const [door, open] of Object.entries(doors))
          if (FIGURES.test(JSON.stringify(await open(actor)))) found.push(door);
        return found;
      };
      const every = Object.keys(doors);
      await t.test(
        'while the price is shown, every door tells it',
        async () => {
          assert.deepEqual(await told('manager'), every);
          assert.deepEqual(await told(BEN), every);
          assert.equal(
            (await list(BEN, { search: '0.125' })).records.length,
            1,
          );
        },
      );
      await t.test('hidden later, no door tells it', async () => {
        await ship('No prices for them', hide(LINES, field(`${LINES}_price`)));
        assert.deepEqual(await told('manager'), every);
        assert.deepEqual(await told(BEN), []);
        // The doors are open: they read the line, without its price.
        assert.match(JSON.stringify(await list(BEN)), /Looked at/u);
        assert.equal((await list(BEN, { search: '0.125' })).records.length, 0);
        await assert.rejects(
          list(BEN, { sort: [{ fieldId: EXACT, direction: 'ascending' }] }),
        );
      });
      await t.test('given back, both are told again', async () => {
        await ship('Prices for them again', hide(LINES));
        assert.deepEqual(await told(BEN), every);
      });
    }),
);
