// postgres-suite: postgres-630 (estimate 380 s)
/**
 * PRICE-LIST-ANY-1 on PostgreSQL: the price with its every place, beside the
 * one a line shows, is told by no door to a role from which the price is
 * hidden, whenever it was hidden (split from `line-prices-roles`, BATCH-277).
 *
 * Orders and buying are a test case only (rule 17).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  changeSet,
  entity,
  field,
  LINES,
  orderPrice,
  ORDERS,
  PRICE_SETUP,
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
