// postgres-suite: postgres-726 (estimate 370 s)
/**
 * BATCH-277: LINK-START-1 beside PRICE-LIST-ANY-1. The words a price list
 * leaves on a line, "The price is 0.125, more decimal places than this field
 * keeps", tell the price itself. A role without cost and price reads none of
 * them: not on the record, in a list, by a search or in the answer of its own
 * save. Orders and buying are a test case only.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { outcome } from '../helpers/billing-drafts-world.js';
import {
  BUY_LINES,
  BUYS,
  buyPrice,
  changeSet,
  entity,
  field,
  PRICE_SETUP,
  relation,
  SUPPLIER_PRICES,
} from '../helpers/line-prices-fixture.js';
import { pricesWorld } from '../helpers/line-prices-world.js';
import { N, withProofWorld } from '../helpers/proof-world.js';
import {
  hide,
  permission,
  technicianRole,
} from '../helpers/role-reads-fixture.js';
import { BEN, technicianOf } from '../helpers/shown-prices-world.js';
import { typed } from '../helpers/starting-values-world.js';

type Json = Record<string, unknown>;
/** Bought besides, where a price had to be filled in until it started so. */
const MORE = `${BUYS}_extras`;
const EXTRAS = [
  {
    kind: 'addLineTable',
    entity: entity(BUYS),
    label: 'Extras',
    fields: [
      { label: 'What', type: 'text' },
      { label: 'Quantity', type: 'decimal', scale: 2 },
      {
        label: 'Price',
        type: 'money',
        currency: { kind: 'stored', fieldId: field(`${BUYS}_currency`) },
        required: true,
      },
    ],
  },
  {
    kind: 'addLink',
    entity: entity(MORE),
    target: entity('item'),
    label: 'Item',
    required: false,
  },
];
const extraPrice = {
  ...buyPrice,
  entity: entity(MORE),
  fieldId: field(`${MORE}_price`),
  from: `supplierPrices ${relation(`${MORE}_item`)}`,
  quantityField: field(`${MORE}_quantity`),
};
const TOLD = /0\.125|0\.13|0\.12|decimal places|\bW\b|X-77/u;

test(
  'a price in the words of a line reaches nobody who may not see it',
  { timeout: 1_200_000 },
  (t) =>
    withProofWorld('batch-277-price-words', PRICE_SETUP, async (w) => {
      const p = pricesWorld(w);
      await w.ship([
        { name: 'Extras', draft: () => changeSet(EXTRAS) },
        {
          name: 'Lines start from a price',
          draft: () => changeSet([buyPrice, extraPrice]),
        },
      ]);
      await w.ship([
        {
          name: 'Technicians',
          draft: (authored: Json) => {
            const { kind, role } = technicianRole(authored, [
              permission('party_read'),
              permission('item_read'),
            ]);
            return {
              kind,
              role: {
                ...role,
                // Who may write a supplier's price has to see it.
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
      const { ship, read } = await technicianOf(w);
      await ship(
        'Technicians do not see what suppliers ask',
        hide(SUPPLIER_PRICES, field(`${SUPPLIER_PRICES}_price`)),
      );
      const ben = <T>(body: (view: never) => Promise<T>) =>
        w.app.runtime.entry.run(
          { headers: { cookie: `northstar-demo-actor=${BEN}` } },
          body as never,
        ) as Promise<T>;
      const save = (operation: string, input: Json) =>
        ben((view) => {
          const { operationGateway, operationMediation } = w.app.runtime;
          return operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: `${N}operation.${operation}`,
              input: input as never,
              idempotencyKey: randomUUID(),
              confirmationGrant: null,
            },
            operationMediation.issueInvocation(view, 'UI', COMPANY),
          );
        });
      const edit = async (type: string, recordId: string, values: Json) =>
        save(`${type}_update`, {
          recordId,
          expectedRevision: await w.revision(type, recordId),
          patch: Object.fromEntries(
            Object.entries(typed(values)).map(([key, value]) => [
              field(`${type}_${key}`),
              value,
            ]),
          ),
        });

      const washer = await p.item('Washer');
      const supplier = await w.party('Fine');
      await p.supplierPrice(washer, supplier, '1', '0.125', {
        supplier_item_number: 'X-77',
      });
      const buy = await p.order(supplier, '2026-07-02', 'CAD', BUYS);
      const line = await p.line(buy, washer, '1000', {}, BUY_LINES);
      const words = async () => (await p.shown(line, BUY_LINES))[2];
      const FROM = field(`${BUY_LINES}_price_comes_from`);

      await t.test('the owner reads the price in the words', async () => {
        assert.match(
          String(await words()),
          /^The price is 0\.125, more decimal places than this field keeps/u,
        );
      });

      await t.test('their own save answers without them', async () => {
        const { readBack } = await edit(BUY_LINES, line, { what: 'Called' });
        assert.equal(readBack!.values[field(`${BUY_LINES}_what`)], 'Called');
        assert.doesNotMatch(JSON.stringify(readBack), TOLD);
        assert.ok(readBack!.withheldFieldIds!.includes(FROM));
        assert.match(String(await words()), /0\.125/u, 'they still stand');
      });

      await t.test('nor when the price is asked again', async () => {
        const said = await outcome(
          edit(BUY_LINES, line, { quantity: '2000' }).then((done) => {
            assert.doesNotMatch(JSON.stringify(done.readBack), TOLD);
            return done;
          }),
        );
        assert.doesNotMatch(said, TOLD);
      });

      await t.test('nor on the record, in a list or by a search', async () => {
        assert.doesNotMatch(
          JSON.stringify((await read(BUY_LINES, line)).values),
          TOLD,
        );
        const listed = (search: string) =>
          ben((view) =>
            w.app.runtime.queryGateway.invoke(view, {
              schemaVersion: 'northstar.semantic-query-request/v1',
              queryId: `${N}query.${BUY_LINES}_list`,
              arguments: {
                [`${N}parameter.${BUY_LINES}_list_legal_entity_scope`]: COMPANY,
                includeArchived: false,
                list: {
                  cursor: null,
                  matchMode: 'substring',
                  pageSize: 25,
                  relationLabels: [],
                  schemaVersion: SHARED_LIST_QUERY_VERSION,
                  search,
                  sort: [],
                },
              },
            } as never),
          );
        const all = await listed('');
        assert.equal(all.records.length, 1);
        assert.doesNotMatch(JSON.stringify(all.records), TOLD);
        assert.equal((await listed('0.125')).records.length, 0);
      });

      await t.test('nor on a line they make themselves', async () => {
        const input = (recordId: string) => ({
          recordId,
          legalEntityId: COMPANY,
          values: Object.fromEntries(
            Object.entries(typed({ line_number: '1', quantity: '10' })).map(
              ([key, value]) => [field(`${MORE}_${key}`), value],
            ),
          ),
          relations: {
            [relation(`${MORE}_parent`)]: buy,
            [relation(`${MORE}_item`)]: washer,
          },
        });
        // With the rule the price may stay empty, and the line says why.
        assert.equal(
          await w.tried(`${MORE}_create`, input(randomUUID())),
          'succeeded',
        );
        const { readBack } = await save(`${MORE}_create`, input(randomUUID()));
        assert.equal(readBack!.values[field(`${MORE}_line_number`)], '1');
        assert.doesNotMatch(JSON.stringify(readBack), TOLD);
      });
    }),
);
