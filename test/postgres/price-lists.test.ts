// postgres-suite: postgres-sales
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { documentEditor } from '../../apps/web/src/document-editor.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { compileWorkflowUnattendedOperations } from '../../packages/postgres-provider/src/workflow-verification.js';
import { ModuleRuntimeInterpreterError } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  fulfillmentColumn,
  fulfillmentTable,
  quoteFulfillmentIdentifier as quote,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { copyRelationFixtureRow } from '../helpers/composed-application-suite.js';

import { workspaceRestricted } from '../../apps/web/src/workspace-entry.js';
import {
  type SemanticRecordDto,
  SemanticQueryPolicyDeniedError,
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

const ns = 'northstar.app';

type Fixture = Parameters<Parameters<typeof withOrderEntryFixture>[0]>[0];
const field = (name: string) => `${ns}:field.sales_order_line_${name}`;
const textDecimal = (value: unknown) =>
  String(value)
    .replace(/(\.\d*?)0+$/u, '$1')
    .replace(/\.$/u, '');
const refused = (code: string) => (error: unknown) =>
  error instanceof ModuleRuntimeInterpreterError && error.code === code;

async function renderEditor(
  fixture: Fixture,
  recordId?: string,
  selection?: { currency: string; quantity: string },
) {
  const { entry, operationGateway, queryGateway, operationMediation } =
    fixture.app.runtime;
  return entry.run({ headers: {} }, async (view) => {
    const surfaces = readCompiledSurfaceManifest(view).surfaces;
    const form = surfaces.find(
      (s) => s.surfaceId === ns + ':surface.sales_order_form',
    )!;
    const url = new URL('http://fixture.local/');
    if (recordId) url.searchParams.set('record', recordId);
    const render = async (submission: Record<string, string> | null) => {
      const response = await documentEditor(
        view,
        form,
        surfaces,
        url,
        fixture.scope,
        { queryGateway, operationGateway, operationMediation },
        submission,
      );
      assert.ok(response?.slots, 'the draft editor opened');
      return Object.values(response.slots).join('');
    };
    const html = await render(null);
    if (!selection) return html;
    const inputName = (local: string) => {
      const match = new RegExp('name="(draft:[^"]+:field.' + local + ')"').exec(
        html,
      );
      assert.ok(match, local);
      return match[1]!;
    };
    const hidden = (name: string) =>
      new RegExp('name="' + name + '" value="([^"]+)"').exec(html)![1]!;
    const preview = await render({
      draftSession: hidden('draftSession'),
      draftVersion: hidden('draftVersion'),
      draftAction: 'refresh',
      [inputName('sales_order_customer_party_id')]: fixture.customer,
      [inputName('sales_order_currency')]: selection.currency,
      [inputName('sales_order_line_item_id')]: fixture.item,
      [inputName('sales_order_line_ordered_quantity')]: selection.quantity,
    });
    const priceName = inputName('sales_order_line_unit_price');
    const input = [...preview.matchAll(/<input\b[^>]*>/gu)].find(([tag]) =>
      tag.includes('name="' + priceName + '"'),
    );
    assert.ok(input, 'previewed unit price');
    return textDecimal(/value="([^"]+)"/u.exec(input[0])![1]);
  });
}

test(
  'G15 prices and evidence follow the declared sources through the generic record effect',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(async (fixture) => {
      const tenant = (
        local: string,
        values: Record<string, ImmutableJsonValue>,
        relations: Record<string, string> = {},
      ) => fixture.create(local, values, relations, false);
      const entries = new Map<string, string>();
      const list = async (
        code: string,
        currency: 'cad' | 'usd',
        status: 'active' | 'inactive',
        priority: string,
        breaks: readonly (readonly [string, string])[],
        customers: readonly string[],
      ) => {
        const created = await tenant('price_list', {
          code,
          name: `${code} prices`,
          currency: `${ns}:option.price_list_currency_${currency}`,
          priority,
          status: `${ns}:option.price_list_status_${status}`,
        });
        for (const [minimum, price] of breaks) {
          const entry = await tenant(
            'price_list_entry',
            {
              item_id: fixture.item,
              minimum_quantity: minimum,
              unit_price: price,
            },
            { price_list: created.recordId },
          );
          entries.set(code + minimum, entry.recordId);
        }
        for (const party of customers)
          await tenant(
            'price_list_assignment',
            { party_id: party },
            { price_list: created.recordId },
          );
        return created.recordId;
      };
      const other = await tenant('party', {
        number: 'P-PRICE',
        name: 'Unlisted customer',
      });
      const wholesale = await list(
        'WHOLESALE',
        'cad',
        'active',
        '10',
        [
          ['1', '11'],
          ['10', '9.5'],
        ],
        [fixture.customer],
      );
      const retail = await list(
        'RETAIL',
        'cad',
        'active',
        '1',
        [['1', '12']],
        [fixture.customer, other.recordId],
      );
      const exportList = await list(
        'EXPORT',
        'usd',
        'active',
        '20',
        [['1', '7']],
        [fixture.customer],
      );
      await list(
        'PROMO',
        'cad',
        'inactive',
        '99',
        [['1', '5']],
        [fixture.customer],
      );
      const plain = (value: unknown) => {
        const text = String(value);
        return text.includes('.')
          ? text.replace(/0+$/u, '').replace(/\.$/u, '')
          : text;
      };
      // The editor's own read of the tables a header party may be priced from.
      const tables = (party: string, currency: 'cad' | 'usd') =>
        fixture.app.runtime.entry.run({ headers: {} }, async (view) =>
          (
            await workspaceRestricted(
              view,
              fixture.app.runtime.queryGateway,
              `${ns}:query.price_list_list`,
              null,
              {
                relatedFilter: {
                  queryId: `${ns}:query.price_list_assignment_list`,
                  relationId: `${ns}:relation.price_list_assignment_price_list`,
                  fieldFilters: [
                    {
                      fieldId: `${ns}:field.price_list_assignment_party_id`,
                      value: party,
                    },
                  ],
                },
                fieldFilters: [
                  {
                    fieldId: `${ns}:field.price_list_currency`,
                    value: `${ns}:option.price_list_currency_${currency}`,
                  },
                  {
                    fieldId: `${ns}:field.price_list_status`,
                    value: `${ns}:option.price_list_status_active`,
                  },
                ],
              },
            )
          )
            .map((record) =>
              String(record.values[`${ns}:field.price_list_code`]),
            )
            .sort(),
        );
      assert.deepEqual(await tables(fixture.customer, 'cad'), [
        'RETAIL',
        'WHOLESALE',
      ]);
      assert.deepEqual(await tables(fixture.customer, 'usd'), ['EXPORT']);
      assert.deepEqual(await tables(other.recordId, 'cad'), ['RETAIL']);
      // A list's breaks for one item, through its owned relation.
      const breaks = (priceList: string) =>
        fixture.app.runtime.entry.run({ headers: {} }, async (view) =>
          (
            await workspaceRestricted(
              view,
              fixture.app.runtime.queryGateway,
              `${ns}:query.price_list_entry_list`,
              null,
              {
                parentScope: {
                  relationId: `${ns}:relation.price_list_entry_price_list`,
                  recordId: priceList,
                },
                fieldFilters: [
                  {
                    fieldId: `${ns}:field.price_list_entry_item_id`,
                    value: fixture.item,
                  },
                ],
              },
            )
          )
            .map(
              (record) =>
                `${plain(record.values[`${ns}:field.price_list_entry_minimum_quantity`])}@${plain(record.values[`${ns}:field.price_list_entry_unit_price`])}`,
            )
            .sort(),
        );
      assert.deepEqual(await breaks(wholesale), ['10@9.5', '1@11']);
      assert.deepEqual(await breaks(retail), ['1@12']);

      const header = (currency: string) =>
        fixture.create('sales_order', {
          customer_party_id: fixture.customer,
          order_date: new Date().toISOString(),
          requested_date: null,
          currency,
          notes: null,
          ship_to_name: 'Dock',
          ship_to_street: '1 Main St',
          ship_to_city: 'Calgary',
          ship_to_region: 'AB',
          ship_to_postal_code: 'T2P 0A1',
          ship_to_country: 'Canada',
        });
      const order = await header('CAD');
      let number = 0;
      const create = (
        parent: string,
        quantity: string,
        values: Record<string, ImmutableJsonValue> = {},
      ) =>
        fixture.create(
          'sales_order_line',
          {
            item_id: fixture.item,
            unit_id: 'EA',
            line_number: String(++number),
            ordered_quantity: quantity,
            ...values,
          },
          { order: parent },
        );
      const update = async (
        record: Pick<SemanticRecordDto, 'recordId' | 'revision'>,
        patch: Record<string, ImmutableJsonValue>,
        actor: 'buyer' | 'manager' = 'buyer',
      ) => {
        const result = await fixture.invoke(
          'sales_order_line_update',
          {
            recordId: record.recordId,
            expectedRevision: record.revision,
            patch: Object.fromEntries(
              Object.entries(patch).map(([key, value]) => [field(key), value]),
            ),
          },
          undefined,
          actor,
        );
        assert.ok(result.readBack);
        return result.readBack;
      };
      const evidence = (record: SemanticRecordDto) => {
        const val = (name: string) => record.values[field(name)];
        return [
          textDecimal(val('unit_price')),
          val('price_basis'),
          val('list_price') === null ? null : textDecimal(val('list_price')),
          val('price_list_id'),
          val('price_source_row_id'),
          val('price_override_actor'),
        ];
      };
      const base = [
        '11',
        'list',
        '11',
        wholesale,
        entries.get('WHOLESALE1'),
        null,
      ];
      const bulk = [
        '9.5',
        'list',
        '9.5',
        wholesale,
        entries.get('WHOLESALE10'),
        null,
      ];
      const first = await create(order.recordId, '4', {
        unit_price: '11.0000',
      });
      assert.deepEqual(
        evidence(first),
        base,
        'create did not resolve the echoed preview',
      );
      const auto = await create(order.recordId, '4');
      assert.deepEqual(evidence(auto), base);
      const bulkLine = await create(order.recordId, '12');
      assert.deepEqual(evidence(bulkLine), bulk);
      const otherCurrency = await header('USD');
      const exportLine = await create(otherCurrency.recordId, '4');
      assert.deepEqual(evidence(exportLine), [
        '7',
        'list',
        '7',
        exportList,
        entries.get('EXPORT1'),
        null,
      ]);
      const euro = await header('EUR');
      const fallback = await create(euro.recordId, '4');
      assert.deepEqual(evidence(fallback), [
        '8.5',
        'item',
        '8.5',
        null,
        fixture.item,
        null,
      ]);
      for (const [record, currency, quantity] of [
        [auto, 'CAD', '4'],
        [bulkLine, 'CAD', '12'],
        [exportLine, 'USD', '4'],
        [fallback, 'EUR', '4'],
      ] as const) {
        assert.equal(
          evidence(record)[0],
          await renderEditor(fixture, undefined, { currency, quantity }),
          'operation price must match the real editor preview',
        );
      }
      const identity = fixture.app.runtime.identity.principalId;
      const override = await create(order.recordId, '4', { unit_price: '8' });
      const manual = [
        '8',
        'override',
        '11',
        wholesale,
        entries.get('WHOLESALE1'),
        identity,
      ];
      assert.deepEqual(
        evidence(override),
        manual,
        'override lost its actor, basis or reference price',
      );
      const forged = {
        price_basis: 'override',
        price_source_row_id: randomUUID(),
        price_override_actor: 'forged',
        list_price: '0.01',
        price_list_id: randomUUID(),
      };
      const fromForged = await create(order.recordId, '4', forged);
      assert.deepEqual(
        evidence(fromForged),
        base,
        'create trusted supplied evidence',
      );
      assert.deepEqual(
        evidence(await update(fromForged, forged)),
        base,
        'update trusted supplied evidence',
      );
      assert.deepEqual(
        evidence(await update(auto, { ordered_quantity: '12' })),
        bulk,
      );
      assert.deepEqual(
        evidence(
          await update(first, { ordered_quantity: '12', unit_price: '11.00' }),
        ),
        bulk,
      );
      // The editor saves the changed header before the line carrying its fresh preview.
      const cadPreview = await renderEditor(fixture, undefined, {
        currency: 'CAD',
        quantity: '4',
      });
      const headerChange = await fixture.invoke('sales_order_update', {
        recordId: otherCurrency.recordId,
        expectedRevision: otherCurrency.revision,
        patch: { [ns + ':field.sales_order_currency']: 'CAD' },
      });
      assert.equal(headerChange.outcome, 'succeeded');
      const echoed = await update(exportLine, { unit_price: cadPreview });
      assert.deepEqual(
        evidence(echoed),
        base,
        'fresh header preview was stored as an override',
      );
      const repriced = await update(echoed, { ordered_quantity: '12' });
      assert.deepEqual(evidence(repriced), bulk);

      const volume = await list(
        'VOLUME',
        'cad',
        'active',
        '20',
        [['20', '6']],
        [fixture.customer],
      );
      const frozen = await update(
        override,
        { ordered_quantity: '20' },
        'manager',
      );
      assert.deepEqual(
        evidence(frozen),
        ['8', 'override', '6', volume, entries.get('VOLUME20'), identity],
        'quantity change repriced an override',
      );
      const replacement = await tenant('item', {
        sku: 'G15-REPLACEMENT',
        name: 'Replacement item',
        base_unit: 'EA',
        price_cad: '25',
      });
      for (const price of [undefined, '8.00', '25.0000', '21']) {
        const original = await create(otherCurrency.recordId, '4', {
          unit_price: '8',
        });
        const swapped = await update(original, {
          item_id: replacement.recordId,
          ...(price === undefined ? {} : { unit_price: price }),
        });
        assert.deepEqual(
          evidence(swapped),
          price === '21'
            ? ['21', 'override', '25', null, replacement.recordId, identity]
            : ['25', 'item', '25', null, replacement.recordId, null],
        );
      }
      assert.match(
        await renderEditor(fixture, order.recordId),
        /data-saved-basis>Saved basis: override</u,
      );

      await fixture.measure('deny', undefined, undefined, 'price_list_read');
      await assert.rejects(
        tables(fixture.customer, 'cad'),
        SemanticQueryPolicyDeniedError,
      );
      await assert.doesNotReject(async () => {
        assert.deepEqual(evidence(await create(order.recordId, '4')), base);
      }, 'write resolution was filtered by caller read policy');
      await fixture.measure('allow', undefined, undefined, 'price_list_read');
      const missing = await header('GBP');
      assert.deepEqual(
        evidence(await create(missing.recordId, '1', { unit_price: '42' })),
        ['42', 'override', null, null, null, identity],
      );
      await assert.rejects(
        create(missing.recordId, '1'),
        refused('MODULE_RESOLVED_VALUE_UNAVAILABLE'),
      );

      const storage = await governedStorageTarget();
      const entity = (local: string) =>
        storage.entities.find((e) => e.entityId === ns + ':entity.' + local)!;
      const archived = await fixture.invoke('sales_order_line_archive', {
        recordId: repriced.recordId,
        expectedRevision: repriced.revision,
      });
      assert.equal(archived.outcome, 'succeeded');
      const unknownId = randomUUID();
      const storedLines = async () =>
        (
          await fixture.pool.query(
            `SELECT * FROM ${fulfillmentTable(entity('sales_order_line'))} WHERE record_id IN ($1, $2)`,
            [repriced.recordId, unknownId],
          )
        ).rows;
      const before = await storedLines();
      assert.equal(before.length, 1);
      const updateErrors: string[] = [];
      for (const recordId of [unknownId, repriced.recordId]) {
        await assert.rejects(
          update({ recordId, revision: repriced.revision + 1 }, forged),
          (err: unknown) => {
            assert.ok(err instanceof ModuleRuntimeInterpreterError);
            assert.equal(err.code, 'MODULE_RECORD_NOT_FOUND');
            assert.equal(err.message, 'module record was not found');
            updateErrors.push(JSON.stringify([err.message, err]));
            return true;
          },
        );
      }
      assert.equal(updateErrors[0], updateErrors[1]);
      assert.deepEqual(
        await storedLines(),
        before,
        'missing-row update stored forged evidence',
      );
      const company = storage.entities.find((e) => e.legalEntityMaster)!;
      const foreignCompany = randomUUID();
      const foreignOrder = randomUUID();
      await copyRelationFixtureRow(
        fixture.pool,
        company.physicalTableName,
        fixture.scope,
        {
          record_id: foreignCompany,
          [company.legalEntityMaster!.fieldColumns.code]: 'G15-FOREIGN',
          [company.legalEntityMaster!.fieldColumns.isDefault]: false,
        },
      );
      await copyRelationFixtureRow(
        fixture.pool,
        entity('sales_order').physicalTableName,
        order.recordId,
        {
          record_id: foreignOrder,
          legal_entity_id: foreignCompany,
          [fulfillmentColumn(entity('sales_order'), 'sales_order_number')]:
            'G15-FOREIGN',
        },
      );
      const errors: string[] = [];
      for (const parent of [foreignOrder, randomUUID()]) {
        await assert.rejects(create(parent, '1'), (err: unknown) => {
          assert.ok(err instanceof ModuleRuntimeInterpreterError);
          errors.push(
            JSON.stringify([err.code, err.message, err.subjectId, err.details]),
          );
          return true;
        });
      }
      assert.equal(
        errors[0],
        errors[1],
        'foreign and unknown parents must be indistinguishable',
      );
      const release = await fixture.invoke('sales_order_release', {
        recordId: order.recordId,
        expectedRevision: order.revision,
      });
      assert.equal(release.outcome, 'succeeded');
      await assert.rejects(
        update(frozen, { ordered_quantity: '2' }),
        refused('MODULE_OPERATION_PRECONDITION_REFUSED'),
      );
      await assert.rejects(
        create(order.recordId, '1'),
        refused('MODULE_OPERATION_PRECONDITION_REFUSED'),
      );

      // An unreadable winning row refuses even though the item has a valid fallback.
      const entry = entity('price_list_entry');
      const price = quote(
        fulfillmentColumn(entry, 'price_list_entry_unit_price'),
      );
      const draft = await header('CAD');
      const untouched = await create(draft.recordId, '1');
      await fixture.pool.query(
        `UPDATE ${fulfillmentTable(entry)} SET ${price}='NaN'::numeric WHERE record_id=$1`,
        [entries.get('WHOLESALE1')],
      );
      assert.deepEqual(
        evidence(await update(untouched, { discount_percent: '2' })),
        base,
        'an unrelated patch must keep its saved price',
      );
      await assert.rejects(
        create(draft.recordId, '1'),
        refused('MODULE_RESOLVED_VALUE_READ_FAILED'),
        'unreadable ranked price fell through to the item',
      );
      // A failed statement also rolls back. Both failures must leave just the
      // previously saved line on this draft.
      await fixture.pool.query(
        `ALTER TABLE ${fulfillmentTable(entry)} RENAME COLUMN ${price} TO g15_hidden_value`,
      );
      try {
        await assert.rejects(
          create(draft.recordId, '1'),
          refused('MODULE_RESOLVED_VALUE_READ_FAILED'),
        );
      } finally {
        await fixture.pool.query(
          `ALTER TABLE ${fulfillmentTable(entry)} RENAME COLUMN g15_hidden_value TO ${price}`,
        );
      }
      const link = storage.relations.find(
        (r) => r.relationId === ns + ':relation.sales_order_line_order',
      )!;
      const held = await fixture.pool.query(
        `SELECT record_id FROM ${fulfillmentTable(entity('sales_order_line'))} WHERE ${quote(link.relationColumn.physicalName)}=$1`,
        [draft.recordId],
      );
      assert.deepEqual(held.rows, [{ record_id: untouched.recordId }]);
      const lines = await fixture.app.runtime.entry.run(
        { headers: {} },
        (view) => {
          const definition = registeredSemanticQueryFromPinnedView(
            view,
            `${ns}:query.commercial_order_lines`,
          )!;
          return fixture.app.runtime.queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: definition.queryId,
            arguments: {
              includeArchived: false,
              [definition.legalEntityScope!.operand.parameterId]: fixture.scope,
              list: {
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                cursor: null,
                matchMode: 'substring',
                pageSize: 100,
                search: '',
                sort: [
                  {
                    fieldId: `${ns}:field.sales_order_line_line_number`,
                    direction: 'ascending',
                  },
                ],
                relationLabels: [],
                parentScope: {
                  relationId: `${ns}:relation.sales_order_line_order`,
                  recordId: order.recordId,
                },
              },
            },
          });
        },
      );
      assert.deepEqual(
        lines.records.map(
          (record) => record.values[`${ns}:metric.price_basis`],
        ),
        [
          'Price list',
          'Price list',
          'Price list',
          'Manual price',
          'Price list',
          'Price list',
        ],
      );
    });
  },
);

test('G15 a Sales line grant is ineligible for unattended creation and the worker dispatches admitted writes through the generic interpreter', () => {
  const {
    application: { compiled },
  } = parseCompiledApplication(
    JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
  );
  const operation = ns + ':operation.sales_order_line_create';
  assert.deepEqual(
    compileWorkflowUnattendedOperations(
      {
        artifacts: compiled.bundle.artifacts,
        release: { contentHash: compiled.releaseRoot },
      },
      { operations: [operation], queries: [] },
    ),
    {},
  );
  const worker = readFileSync(
    'packages/postgres-provider/src/workflow-gateway.ts',
    'utf8',
  );
  assert.match(
    worker,
    /const interpreter = new PostgresModuleRuntimeInterpreter\(/u,
  );
  assert.match(
    worker,
    /new SemanticOperationGateway\(\s*intersection,\s*interpreter,\s*mediation,?\s*\);\s*const result = await gateway.invoke\(/u,
  );
});
