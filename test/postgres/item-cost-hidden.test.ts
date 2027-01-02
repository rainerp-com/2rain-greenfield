// postgres-suite: postgres-717 (estimate 100 s)
/**
 * COST-HIDDEN-1: an item's standard cost, and what is worked out from it, is
 * shown to a person who holds every read "Inventory value" is worked out
 * from, in one same company, and to nobody else. Real grants, an ordinary
 * staff login (the demo buyer with a smaller role, never the owner) and real
 * pages.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  SHARED_LIST_QUERY_VERSION,
  SharedListContractError,
} from '../../packages/runtime/src/list-behavior/index.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryExecutionContext,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  applicationShowingCosts,
  costField,
  ITEM,
  marginField,
  rolesOf,
} from '../helpers/item-cost-people.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

const ns = 'northstar.app';
const field = (local: string) => `${ns}:field.${local}`;
const COST = '7.31';
/** Price 12.5 less the cost. */
const MARGIN = '5.19';
const FIGURES = /7\.31|5\.19/u;
const COSTS = ['cad', 'usd', 'eur'].map((code) =>
  field(`item_standard_cost_${code}`),
);
const READS = [
  'item_read',
  'inventory_movement_read',
  'goods_receipt_read',
  'goods_receipt_line_read',
  'vendor_bill_read',
  'vendor_bill_line_read',
  'purchase_order_read',
  'purchase_order_line_read',
];

test('an item’s standard cost is shown only to a person who may read what items cost', async (t) => {
  await withOrderEntryFixture(
    async (fixture) => {
      const { app, pool, scope } = fixture;
      const headers = { cookie: 'northstar-demo-actor=buyer' };
      const other = await fixture.create(
        'legal_entity',
        {
          code: 'OTHER',
          name: 'Other company',
          status: `${ns}:option.legal_entity_status_active`,
          is_default: false,
        },
        {},
        false,
      );
      const invoke = (
        queryId: string,
        args: Record<string, ImmutableJsonValue>,
        context: SemanticQueryExecutionContext = {},
      ) =>
        app.runtime.entry.run({ headers }, (view) =>
          app.runtime.queryGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: `${ns}:query.${queryId}`,
              arguments: args,
            },
            context,
          ),
        );
      const list = (
        queryId: string,
        more: Record<string, ImmutableJsonValue> = {},
        company: Record<string, ImmutableJsonValue> = {},
      ) =>
        invoke(queryId, {
          ...company,
          includeArchived: false,
          list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 50,
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
            ...more,
          },
        });
      const inCompany = (queryId: string) =>
        list(
          queryId,
          {},
          {
            [`${ns}:parameter.${queryId}_legal_entity_scope`]: scope,
          },
        );
      const item = async (context: SemanticQueryExecutionContext = {}) =>
        (await invoke('item_get', { recordId: ITEM }, context)).records[0]!;
      const page = async (parameters: Record<string, string>) => {
        const response = await fetch(
          `${app.baseUrl}/?${new URLSearchParams(parameters)}`,
          { headers },
        );
        return { html: await response.text(), status: response.status };
      };
      const items = (more: Record<string, string> = {}) =>
        page({ surface: `${ns}:surface.item_list`, ...more });
      const detail = () =>
        page({
          surface: `${ns}:surface.item_detail`,
          record: ITEM,
          [`${ns}:parameter.posted_stock_balance_list_legal_entity_scope`]:
            scope,
        });
      const update = async (
        patch: Record<string, ImmutableJsonValue>,
        key = randomUUID(),
        revision?: number,
      ) =>
        fixture.invoke(
          'item_update',
          {
            recordId: ITEM,
            expectedRevision: revision ?? (await item()).revision,
            patch,
          },
          key,
        );
      const byCost = {
        sort: [{ fieldId: costField, direction: 'ascending' }],
      };
      /** Reads an item every way there is, and says who sees the figure. */
      const everyWay = async () => [
        await item(),
        ...(await Promise.all([
          list('item_list'),
          inCompany('item_stock_list'),
          inCompany('item_buying_list'),
          invoke('item_search', { text: 'OFF-100', matchMode: 'substring' }),
          invoke('item_resolve', { text: 'OFF-100' }),
        ]).then((answers) =>
          answers.flatMap(({ records }) => {
            const row = records.find(({ recordId }) => recordId === ITEM);
            return row ? [row] : [];
          }),
        )),
      ];

      const put = await update({ [costField]: COST });
      assert.equal(Number(put.readBack!.values[costField]), Number(COST));
      const principalId = await app.runtime.entry.run(
        { headers },
        (view) => view.principalId,
      );
      const give = await rolesOf(pool, app.runtime.identity, principalId);

      await t.test('who holds the reads keeps every figure', async () => {
        await give({ company: null });
        const seen = await everyWay();
        assert.ok(seen.length >= 5, 'the item is not on the lists');
        for (const record of seen) {
          assert.equal(Number(record.values[costField]), Number(COST));
          assert.ok(!('withheldFieldIds' in record));
        }
        assert.equal(Number((await item()).values[marginField]), 5.19);
        assert.ok((await list('item_list', byCost)).records.length > 1);
        const shown = await items();
        assert.match(shown.html, /7\.31/u);
        assert.match(shown.html, /5\.19/u);
        assert.doesNotMatch(shown.html, /data-withheld-fields/u);
        assert.match((await detail()).html, /7\.31/u);
      });

      for (const missing of READS.slice(1))
        await t.test(`without ${missing} no read holds it`, async () => {
          await give({ company: null, without: [missing] });
          const record = await item();
          for (const fieldId of [...COSTS, marginField]) {
            assert.ok(!(fieldId in record.values), fieldId);
            assert.ok(record.withheldFieldIds?.includes(fieldId), fieldId);
          }
          assert.equal(record.values[field('item_sku')], 'OFF-100');
        });

      await give({ company: null, without: ['vendor_bill_read'] });

      await t.test('every list, search and pick leaves it out', async () => {
        for (const record of await everyWay()) {
          assert.ok(!(costField in record.values));
          assert.ok(record.withheldFieldIds?.includes(costField));
          assert.doesNotMatch(JSON.stringify(record), FIGURES);
        }
      });

      await t.test('no sort, filter, search or label tells it', async () => {
        const refused = (error: unknown) =>
          error instanceof SharedListContractError &&
          error.code === 'LIST_FIELD_NOT_AUTHORIZED';
        await assert.rejects(list('item_list', byCost), refused, 'sorted');
        await assert.rejects(
          list('item_list', {
            fieldFilters: [{ fieldId: costField, value: COST }],
          }),
          { code: 'MODULE_LIST_FIELD_INVALID' },
          'filtered',
        );
        await assert.rejects(
          list('item_alias_list', {
            relationLabels: [
              {
                relationId: `${ns}:relation.item_alias_item`,
                queryId: `${ns}:query.item_list`,
                fieldId: costField,
              },
            ],
          }),
          refused,
          'named by a link',
        );
        const found = await list('item_list', { search: COST });
        assert.equal(found.records.length, 0, 'searched');
      });

      await t.test('the pages leave it out and say so once', async () => {
        for (const { html, status } of [await items(), await detail()]) {
          assert.equal(status, 200);
          assert.doesNotMatch(html, FIGURES);
          assert.match(html, /OFF-100/u);
          assert.equal(html.split('data-withheld-fields').length, 2);
          assert.equal(html.match(/not shown to you/gu)?.length, 1);
          assert.match(html, /Standard cost \(CAD\)[^<]*: not shown to you\./u);
        }
        const csv = await items({ export: 'csv' });
        assert.doesNotMatch(csv.html, FIGURES);
      });

      await t.test(
        'a write returns no figure, nor does its retry',
        async () => {
          const key = randomUUID();
          const { revision } = await item();
          for (const attempt of ['first', 'retry']) {
            const { readBack } = await update(
              { [field('item_description')]: 'Ruled pages' },
              key,
              revision,
            );
            assert.ok(readBack, attempt);
            assert.ok(!(costField in readBack.values), attempt);
            assert.ok(readBack.withheldFieldIds?.includes(costField), attempt);
            assert.doesNotMatch(JSON.stringify(readBack), FIGURES);
          }
        },
      );

      await t.test('saving the form never clears it', async () => {
        const address = `${app.baseUrl}/?${new URLSearchParams({
          surface: `${ns}:surface.item_form`,
          record: ITEM,
        })}`;
        const html = await (await fetch(address, { headers })).text();
        assert.doesNotMatch(html, FIGURES);
        assert.doesNotMatch(html, /name="value:[^"]*item_standard_cost/u);
        assert.match(html, /data-withheld-fields/u);
        const form = new URLSearchParams();
        const main = html.slice(html.indexOf('data-surface-id'));
        for (const [tag] of main.matchAll(/<input\b[^>]*>/gu)) {
          const read = (name: string) =>
            new RegExp(` ${name}="([^"]*)"`, 'u').exec(tag)?.[1];
          const name = read('name');
          if (name && read('type') !== 'checkbox')
            form.set(name, read('value') ?? '');
        }
        for (const [, name, body] of main.matchAll(
          /<select\b[^>]* name="([^"]*)"[^>]*>([\s\S]*?)<\/select>/gu,
        ))
          form.set(
            name!,
            /<option value="([^"]*)" selected/u.exec(body!)?.[1] ?? '',
          );
        for (const [, name, body] of main.matchAll(
          /<textarea\b[^>]* name="([^"]*)"[^>]*>([\s\S]*?)<\/textarea>/gu,
        ))
          form.set(name!, body!);
        form.set(`value:${field('item_name')}`, 'Field notebook, ruled');
        const saved = await fetch(address, {
          method: 'POST',
          headers: { ...headers, origin: app.baseUrl },
          body: form,
        });
        const answer = await saved.text();
        assert.ok(saved.status < 400, answer.slice(0, 2000));
        assert.doesNotMatch(answer, FIGURES);
        const now = await item();
        assert.equal(
          now.values[field('item_name')],
          'Field notebook, ruled',
          'the form was not saved',
        );
      });

      await t.test(
        'it starts a purchase line’s price only for who may write the line',
        async () => {
          const context = {
            itemCostStartsPriceOf: `${ns}:operation.purchase_order_line_create`,
          };
          assert.equal(
            Number((await item(context)).values[costField]),
            Number(COST),
          );
          await give({
            company: null,
            without: ['vendor_bill_read', 'purchase_order_line_create'],
          });
          assert.ok(!(costField in (await item(context)).values));
          await give({ company: null, without: ['vendor_bill_read'] });
          assert.ok(
            !(
              costField in
              (
                await item({
                  itemCostStartsPriceOf: `${ns}:operation.no_such_operation`,
                })
              ).values
            ),
          );
        },
      );

      await t.test(
        'the reads count only together, in one company',
        async () => {
          const bills = ['vendor_bill_read', 'vendor_bill_line_read'];
          // All of them in one company: there "Inventory value" is shown.
          await give(
            { company: null, without: bills },
            { company: scope, only: READS },
          );
          assert.equal(Number((await item()).values[costField]), Number(COST));
          // Half in one company and half in another: shown nowhere.
          await give(
            { company: null, without: [...bills, 'goods_receipt_read'] },
            { company: scope, only: bills },
            { company: other.recordId, only: ['goods_receipt_read'] },
          );
          assert.ok(!(costField in (await item()).values));
          // A role of one company alone, as an owner gives it.
          const lists = ['item_stock_list', 'item_buying_list'];
          await give({ company: scope });
          for (const id of lists)
            for (const record of (await inCompany(id)).records)
              assert.ok(costField in record.values, id);
          await give({ company: scope, without: bills });
          for (const id of lists) {
            const { records } = await inCompany(id);
            assert.ok(id !== 'item_stock_list' || records.length > 0);
            for (const record of records)
              assert.ok(!(costField in record.values), id);
          }
        },
      );

      // The owner of the figure still has it: nothing above changed it.
      await give({ company: null });
      assert.equal(Number((await item()).values[costField]), Number(COST));
      assert.equal(Number((await item()).values[marginField]), Number(MARGIN));
    },
    'demo',
    0,
    0,
    applicationShowingCosts(),
  );
});
