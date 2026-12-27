// postgres-suite: postgres-290 (estimate 369 s)
import '../helpers/use-orders-design.js';
import { pricedValues } from '../../packages/canonical-model/src/starting-value-schema.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CanonicalIdSchema } from '../../packages/canonical-model/src/schemas.js';
import { documentEditor } from '../../apps/web/src/document-editor.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import {
  parseCompiledApplication,
  ensureScope,
  provisionLocalDemoReleaseAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { compileWorkflowUnattendedOperations } from '../../packages/postgres-provider/src/workflow-verification.js';
import {
  ModuleRuntimeInterpreterError,
  PostgresModuleRuntimeInterpreter,
  readResolvedValue,
  validateSelectionSources,
} from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  fulfillmentColumn,
  fulfillmentTable,
  quoteFulfillmentIdentifier as quote,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import {
  copyRelationFixtureRow,
  connectionUrl,
  createRuntime,
} from '../helpers/composed-application-suite.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { ReleaseVerificationIntegrityError } from '../../packages/postgres-provider/src/release-verification-service.js';

import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { workspaceRestricted } from '../../apps/web/src/workspace-entry.js';
import {
  type SemanticRecordDto,
  SemanticQueryPolicyDeniedError,
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { partyStorageTarget } from '../fixtures/g2/party/compiler.js';
import {
  pricedVisitPatch,
  servicePricingFixture,
  serviceField,
} from '../helpers/price-source-fixture.js';
import { datedProgressApplication } from '../helpers/dated-progress-fixture.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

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
  selection?: {
    currency: string;
    quantity: string;
    now?: Date;
    saveDefault?: 'declared' | 'omitted';
    enteredDate?: string;
    expectedDay?: string;
    expectedPrice?: string;
    removeSource?: () => Promise<void>;
    fields?: {
      form: string;
      saveName?: string;
      date: string;
      party: string;
      currency: string;
      item: string;
      quantity: string;
      price: string;
    };
  },
) {
  const { entry, operationGateway, queryGateway, operationMediation } =
    fixture.app.runtime;
  return entry.run({ headers: {} }, async (view) => {
    const fields = selection?.fields ?? {
      form: 'sales_order_form',
      date: 'sales_order_order_date',
      party: 'sales_order_customer_party_id',
      currency: 'sales_order_currency',
      item: 'sales_order_line_item_id',
      quantity: 'sales_order_line_ordered_quantity',
      price: 'sales_order_line_unit_price',
    };
    const surfaces = readCompiledSurfaceManifest(view).surfaces;
    const compiledForm = surfaces.find(
      (s) => s.surfaceId === ns + ':surface.' + fields.form,
    )!;
    // Exercise both valid presentations against the same operations and clock.
    const editor = compiledForm.documentEditor!;
    const form =
      selection?.saveDefault === 'omitted'
        ? {
            ...compiledForm,
            documentEditor: {
              ...editor,
              headerFields: editor.headerFields.map((field) => {
                if (field.fieldId !== ns + ':field.sales_order_order_date')
                  return field;
                const { dateOnly, ...rest } = field;
                assert.equal(dateOnly, true);
                return rest;
              }),
            },
          }
        : compiledForm;
    const url = new URL('http://fixture.local/');
    if (recordId) url.searchParams.set('record', recordId);
    const render = async (submission: Record<string, string> | null) => {
      const response = await documentEditor(
        view,
        form,
        surfaces,
        url,
        fixture.scope,
        {
          queryGateway,
          operationGateway,
          operationMediation,
          companyCivilDays: fixture.app.runtime.companyCivilDays,
          ...(selection?.now && { clock: () => selection.now! }),
        },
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
    const hidden = (name: string, form = html) =>
      new RegExp('name="' + name + '" value="([^"]+)"').exec(form)![1]!;
    const postedDefaults: Record<string, string> = {};
    if (selection.saveDefault) {
      for (const local of [
        'sales_order_order_date',
        'sales_order_requested_date',
      ]) {
        const name = inputName(local);
        const tag = [...html.matchAll(/<input\b[^>]*>/gu)].find(([input]) =>
          input.includes(`name="${name}"`),
        );
        assert.ok(tag);
        const value = /value="([^"]+)"/u.exec(tag[0])?.[1];
        assert.ok(value, 'a declared date default is blank');
        postedDefaults[name] = value;
      }
    }
    const preview = await render({
      ...postedDefaults,
      ...(fields.saveName && { [inputName(fields.saveName)]: 'Plumbing' }),
      ...(selection.enteredDate && {
        [inputName(fields.date)]: selection.enteredDate,
      }),
      draftSession: hidden('draftSession'),
      draftVersion: hidden('draftVersion'),
      draftAction: 'refresh',
      [inputName(fields.party)]: fixture.customer,
      [inputName(fields.currency)]: selection.currency,
      [inputName(fields.item)]: fixture.item,
      [inputName(fields.quantity)]: selection.quantity,
    });
    if (fields.saveName) {
      const cell = /<td data-label="Unit price"[^>]*>(.*?)<\/td>/su.exec(
        preview,
      )?.[1];
      assert.ok(
        cell && cell.includes('8.75'),
        'owner price preview missed the dated break: ' + String(cell),
      );
      assert.ok(!cell.includes('<input'), 'price preview offered an override');
      const outputId = /<output id="([^"]+)"/u.exec(cell)?.[1];
      const itemPicker = /<td data-label="Item"[^>]*>(.*?)<\/td>/su.exec(
        preview,
      )?.[1];
      const targets = /data-reference-dependents="([^"]+)"/u
        .exec(itemPicker ?? '')?.[1]
        ?.split(' ');
      assert.ok(
        outputId && targets?.includes(outputId),
        'item picker cannot refresh the rendered price',
      );
      const saved = await documentEditor(
        view,
        form,
        surfaces,
        url,
        fixture.scope,
        {
          queryGateway,
          operationGateway,
          operationMediation,
          companyCivilDays: fixture.app.runtime.companyCivilDays,
        },
        {
          draftSession: hidden('draftSession', preview),
          draftVersion: hidden('draftVersion', preview),
          draftAction: 'save',
        },
      );
      assert.equal(saved?.statusCode, 303, saved?.html?.slice(0, 1600));
      return inputName(fields.saveName).split(':')[1]!;
    }
    const priceName = inputName(fields.price);
    const input = [...preview.matchAll(/<input\b[^>]*>/gu)].find(([tag]) =>
      tag.includes('name="' + priceName + '"'),
    );
    assert.ok(input, 'previewed unit price');
    const displayed = /value="([^"]+)"/u.exec(input[0])?.[1];
    assert.ok(displayed, 'the previewed line has no price');
    if (selection.saveDefault) {
      const saved = await documentEditor(
        view,
        form,
        surfaces,
        url,
        fixture.scope,
        {
          queryGateway,
          operationGateway,
          operationMediation,
          companyCivilDays: fixture.app.runtime.companyCivilDays,
        },
        {
          draftSession: hidden('draftSession', preview),
          draftVersion: hidden('draftVersion', preview),
          draftAction: 'save',
        },
      );
      assert.equal(saved?.statusCode, 303, saved?.html);
      const orderId = inputName('sales_order_order_date').split(':')[1];
      const target = await governedStorageTarget();
      const entity = (local: string) =>
        target.entities.find((e) => e.entityId === ns + ':entity.' + local)!;
      const line = entity('sales_order_line'),
        head = entity('sales_order');
      const result = await fixture.pool.query(
        `SELECT h.${quote(fulfillmentColumn(head, 'sales_order_pricing_date'))}::text AS day,
          h.${quote(fulfillmentColumn(head, 'sales_order_order_date'))} AS entered,
          (h.${quote(fulfillmentColumn(head, 'sales_order_requested_date'))} AT TIME ZONE 'UTC')::date - h.${quote(fulfillmentColumn(head, 'sales_order_pricing_date'))} AS delivery_days,
          l.${quote(fulfillmentColumn(line, 'sales_order_line_unit_price'))}::text AS price
         FROM ${fulfillmentTable(head)} h JOIN ${fulfillmentTable(line)} l ON
           l.${quote(target.relations.find((r) => r.relationId === ns + ':relation.sales_order_line_order')!.relationColumn.physicalName)}=h.record_id
         WHERE h.record_id=$1 AND h.legal_entity_id=$2 AND l.legal_entity_id=h.legal_entity_id`,
        [orderId, fixture.scope],
      );
      assert.deepEqual(
        result.rows.map((r) => [r.day, textDecimal(r.price)]),
        [
          [
            selection.expectedDay ?? '2020-04-17',
            selection.expectedPrice ?? '7',
          ],
        ],
        'saved order lost its company civil day',
      );
      if (selection.enteredDate)
        assert.equal(
          result.rows[0]?.entered.toISOString(),
          new Date(selection.enteredDate + 'Z').toISOString(),
          'explicit UTC input lost its instant',
        );
      if (!selection.enteredDate)
        assert.equal(
          result.rows[0]?.delivery_days,
          21,
          'delivery default lost its 21-day interval',
        );
    }
    if (selection.removeSource) {
      await selection.removeSource();
      const refused = await render({
        draftSession: hidden('draftSession', preview),
        draftVersion: hidden('draftVersion', preview),
        draftAction: 'save',
        [priceName]: displayed,
      });
      assert.match(
        refused,
        /MODULE_RESOLVED_VALUE_UNAVAILABLE/u,
        'an untouched preview whose source vanished became a manual price',
      );
    }
    return textDecimal(displayed);
  });
}

test(
  'G15 prices and evidence follow the declared sources through the generic record effect',
  { timeout: 300_000 },
  async (t) => {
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
          currency: currency.toUpperCase(),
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
                    value: currency.toUpperCase(),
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

      const header = (currency: string, date = new Date().toISOString()) =>
        fixture.create('sales_order', {
          customer_party_id: fixture.customer,
          order_date: date,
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
      const auto = await create(order.recordId, '4');
      assert.deepEqual(
        evidence(auto),
        base,
        'stored currency code did not select the assigned list',
      );
      const first = await create(order.recordId, '4', {
        unit_price: '11.0000',
      });
      assert.deepEqual(
        evidence(first),
        base,
        'create did not resolve the echoed preview',
      );
      const bulkLine = await create(order.recordId, '12');
      assert.deepEqual(evidence(bulkLine), bulk);
      assert.match(
        await renderEditor(fixture),
        /value="USD"[^>]*>USD · US dollar<\/option>/u,
      );
      const otherCurrency = await header('USD');
      const exportLine = await create(otherCurrency.recordId, '4');
      assert.deepEqual(
        evidence(exportLine),
        ['7', 'list', '7', exportList, entries.get('EXPORT1'), null],
        'USD list was compared by display label',
      );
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
      await assert.rejects(
        create(order.recordId, '4', { unit_price: '10.999999999999999999' }),
        refused('PRICE_BELOW_FLOOR'),
        'below-floor override accepted',
      );
      await fixture.measure('deny', undefined, undefined, 'price_override');
      await assert.rejects(
        create(order.recordId, '4', { unit_price: '13' }),
        refused('MODULE_RESOLVED_OVERRIDE_DENIED'),
        'override without permission accepted',
      );
      await fixture.measure('allow', undefined, undefined, 'price_override');
      const override = await create(order.recordId, '4', { unit_price: '13' });
      const manual = [
        '13',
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
      const atBreak = await create((await header('CAD')).recordId, '12', {
        unit_price: '10',
      });
      await assert.rejects(
        update(atBreak, { ordered_quantity: '4' }),
        refused('PRICE_BELOW_FLOOR'),
        'retained override fell below its refreshed floor',
      );
      const forged = {
        price_source_revision: '700',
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
      const reentered = await create(order.recordId, '4');
      assert.deepEqual(
        evidence(
          await update(reentered, {
            ordered_quantity: '12',
            unit_price: { enteredValue: '11.00' },
          }),
        ),
        [
          '11',
          'override',
          '9.5',
          wholesale,
          entries.get('WHOLESALE10'),
          identity,
        ],
        'a deliberately re-entered old price overrides the new quantity break',
      );
      for (const [field, value] of [
        ['currency', 'CAD'],
        ['customer_party_id', other.recordId],
        ['order_date', '2025-10-01T12:00:00.000Z'],
      ]) {
        await assert.rejects(
          fixture.invoke('sales_order_update', {
            recordId: otherCurrency.recordId,
            expectedRevision: otherCurrency.revision,
            patch: { [ns + ':field.sales_order_' + field]: value! },
          }),
          refused('MODULE_RESOLUTION_HEADER_LOCKED'),
          'header change retained the previous prices',
        );
      }
      const repriced = await create(otherCurrency.recordId, '12');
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
        ['13', 'override', '6', volume, entries.get('VOLUME20'), identity],
        'quantity change repriced an override',
      );
      const returned = await update(frozen, { unit_price: '6.000' });
      assert.deepEqual(
        evidence(returned),
        ['6', 'list', '6', volume, entries.get('VOLUME20'), null],
        'entering the current source price clears the override',
      );
      const liveManual = await update(returned, { unit_price: '13' });
      const replacement = await tenant('item', {
        sku: 'G15-REPLACEMENT',
        name: 'Replacement item',
        base_unit: 'EA',
        price_cad: '25',
      });
      const importerOrder = await header('CAD');
      for (const explicit of [false, true]) {
        const original = await create(importerOrder.recordId, '4', {
          unit_price: '30',
        });
        const changed = await update(
          original,
          {
            item_id: replacement.recordId,
            unit_price: explicit ? { enteredValue: '30.00' } : '30.00',
          },
          'manager',
        );
        assert.deepEqual(
          evidence(changed).slice(0, 5),
          explicit
            ? ['30', 'override', '25', null, replacement.recordId]
            : ['25', 'item', '25', null, replacement.recordId],
          'an importer scalar echo became a new override',
        );
        if (!explicit)
          assert.equal(changed.values[field('price_override_actor')], null);
      }
      for (const price of [undefined, '25.0000', '26']) {
        const original = await create((await header('CAD')).recordId, '4', {
          unit_price: '13',
        });
        const swapped = await update(original, {
          item_id: replacement.recordId,
          ...(price === undefined ? {} : { unit_price: price }),
        });
        assert.deepEqual(
          evidence(swapped),
          price === '26'
            ? ['26', 'override', '25', null, replacement.recordId, identity]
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
      // Both inserts are live in separate transactions. The later writer has already
      // captured its snapshot before the first commits and releases the rule lock.
      const raceList = await list('RACE', 'cad', 'inactive', '10', [], []);
      const racers = await Promise.all([
        fixture.pool.connect(),
        fixture.pool.connect(),
      ]);
      const raceRow = entity('price_list_entry');
      const parentColumn = storage.relations.find(
        (r) => r.relationId === ns + ':relation.price_list_entry_price_list',
      )!.relationColumn.physicalName;
      try {
        const rule = await fixture.app.runtime.entry.run(
          { headers: {} },
          async (view) => {
            const op = parsePinnedOperationCatalog(
              view.projections.operation.payload,
            ).find(
              (o) =>
                o.operationId === ns + ':operation.sales_order_line_create',
            )!;
            assert.ok('inputContract' in op);
            const r = pricedValues(op.inputContract!.resolvedValues)[0]!;
            return { ...r, selectionPolicy: r.selectionPolicy! };
          },
        );
        const ids = [randomUUID(), randomUUID()];
        const columns = [
          'item_id',
          'minimum_quantity',
          'unit_price',
          'valid_from',
        ].map((n) =>
          quote(fulfillmentColumn(raceRow, 'price_list_entry_' + n)),
        );
        for (const [i, conn] of racers.entries()) {
          await conn.query(
            i === 0
              ? 'BEGIN ISOLATION LEVEL READ COMMITTED'
              : 'BEGIN ISOLATION LEVEL REPEATABLE READ',
          );
          await conn.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            [
              fixture.app.runtime.identity.tenantId,
              fixture.app.runtime.identity.environmentId,
            ],
          );
          await conn.query(
            `INSERT INTO ${fulfillmentTable(raceRow)} (tenant_id,environment_id,record_id,${quote(parentColumn)},${columns.join(',')})
            VALUES($1,$2,$3,$4,$5,1,9,$6)`,
            [
              fixture.app.runtime.identity.tenantId,
              fixture.app.runtime.identity.environmentId,
              ids[i],
              raceList,
              fixture.item,
              i === 0 ? '2020-01-01' : '2020-01-02',
            ],
          );
        }
        await validateSelectionSources(
          racers[0]!,
          storage,
          raceRow,
          [rule],
          ids[0]!,
        );
        const later = assert.rejects(
          validateSelectionSources(
            racers[1]!,
            storage,
            raceRow,
            [rule],
            ids[1]!,
          ),
          refused('MODULE_RESOLVED_VALUE_ISOLATION'),
          'snapshot isolation admitted two overlapping writes',
        );
        await racers[0]!.query('COMMIT');
        await later;
      } finally {
        for (const conn of racers) {
          await conn.query('ROLLBACK');
          conn.release();
        }
      }
      const datedList = await list('DATED', 'cad', 'active', '150', [], []);
      const activeDay = '2020-04-17';
      const relation = { price_list: datedList };
      const datedRow = {
        item_id: fixture.item,
        minimum_quantity: '1',
        unit_price: '7',
        valid_from: activeDay,
        valid_to: activeDay,
      };
      const contractEntry = await tenant(
        'price_list_entry',
        datedRow,
        relation,
      );
      await assert.rejects(
        tenant(
          'price_list_entry',
          { ...datedRow, valid_from: '2020-04-16' },
          relation,
        ),
        refused('PRICE_ROW_OVERLAP'),
        'overlapping live rows were admitted',
      );
      await tenant(
        'price_list_assignment',
        {
          party_id: fixture.customer,
          valid_from: activeDay,
          valid_to: activeDay,
        },
        relation,
      );
      const historic = await header('CAD', activeDay);
      const historical = await create(historic.recordId, '4');
      assert.deepEqual(
        evidence(historical).slice(0, 4),
        ['7', 'list', '7', datedList],
        'order date did not select the contract',
      );
      assert.equal(
        evidence(await update(historical, { ordered_quantity: '5' }))[0],
        '7',
        're-price used today',
      );
      const later = await header('CAD', '2020-04-18');
      assert.equal(evidence(await create(later.recordId, '4'))[0], '11');
      await seedBusinessCalendar(fixture.pool, {
        tenantId: fixture.app.runtime.identity.tenantId,
        timeZone: 'America/Edmonton',
        boundary: '04:00',
      });
      for (const [utc, expected] of [
        ['2020-04-18T05:59:59.000Z', '7'],
        ['2020-04-18T06:00:00.000Z', '11'],
      ] as const) {
        const datedOrder = await header('CAD', utc);
        assert.equal(
          evidence(await create(datedOrder.recordId, '4'))[0],
          expected,
          'instant was not captured as the company civil date',
        );
      }
      // 02:00 UTC on April 18 is 20:00 on April 17 in Edmonton.
      for (const saveDefault of ['declared', 'omitted'] as const) {
        assert.equal(
          await renderEditor(fixture, undefined, {
            currency: 'CAD',
            quantity: '4',
            now: new Date('2020-04-18T02:00:00Z'),
            saveDefault,
          }),
          '7',
          'the new order preview used the UTC day',
        );
      }
      for (const [utc, expectedDay, expectedPrice] of [
        ['2020-04-18T05:59:00Z', '2020-04-17', '7'],
        ['2020-04-18T06:01:00Z', '2020-04-18', '11'],
      ] as const) {
        for (const saveDefault of ['declared', 'omitted'] as const) {
          assert.equal(
            await renderEditor(fixture, undefined, {
              currency: 'CAD',
              quantity: '4',
              now: new Date(utc),
              saveDefault,
              expectedDay,
              expectedPrice,
            }),
            expectedPrice,
            'preview crossed Edmonton midnight',
          );
        }
      }
      for (const time of ['00:00:00', '00:00:01']) {
        assert.equal(
          await renderEditor(fixture, undefined, {
            currency: 'CAD',
            quantity: '4',
            now: new Date('2020-04-18T02:00:00Z'),
            saveDefault: 'omitted',
            enteredDate: '2020-04-17T' + time,
            expectedDay: '2020-04-16',
            expectedPrice: '11',
          }),
          '11',
          'explicit UTC preview applied the next day’s contract',
        );
      }
      // A purchase order without dated pricing uses November 30 at 18:00 Edmonton.
      // Not a nested test: one that an earlier failure keeps from running cannot be
      // accounted for by a control.
      {
        const {
          entry,
          operationGateway,
          operationMediation,
          queryGateway,
          companyCivilDays,
        } = fixture.app.runtime;
        await entry.run({ headers: {} }, async (view) => {
          const surfaces = readCompiledSurfaceManifest(view).surfaces;
          const form = surfaces.find(
            (s) => s.surfaceId === ns + ':surface.purchase_order_form',
          )!;
          const createLine = parsePinnedOperationCatalog(
            view.projections.operation.payload,
          ).find(
            (op) =>
              op.operationId === ns + ':operation.purchase_order_line_create',
          );
          assert.ok(createLine && 'inputContract' in createLine);
          assert.ok(
            !pricedValues(createLine.inputContract?.resolvedValues).some(
              (rule) => rule.selectionPolicy,
            ),
          );
          const page = await documentEditor(
            view,
            form,
            surfaces,
            new URL('http://fixture.local/'),
            fixture.scope,
            {
              operationGateway,
              operationMediation,
              queryGateway,
              companyCivilDays,
              clock: () => new Date('2026-11-30T18:00:00-07:00'),
            },
          );
          assert.ok(page?.slots, page?.html);
          const html = Object.values(page.slots).join('');
          assert.match(
            html,
            /name="draft:[^"]+:field\.purchase_order_order_date" value="2026-11-30"/u,
          );
          assert.match(
            html,
            /name="draft:[^"]+:field\.purchase_order_expected_date" value="2026-12-14T00:00:00"/u,
          );
        });
      }
      const twin = await list(
        'TWIN',
        'cad',
        'active',
        '150',
        [],
        [fixture.customer],
      );
      await assert.rejects(
        tenant(
          'price_list_entry',
          { ...datedRow, unit_price: '6.9' },
          { price_list: twin },
        ),
        refused('PRICE_ROW_AMBIGUOUS'),
        'equal ranked rows were admitted',
      );
      // Previously imported data may already have a tie: the read must refuse
      // regardless of the identities or values of the two rows.
      const twinEntry = randomUUID();
      const datedEntity = entity('price_list_entry');
      const listLink = storage.relations.find(
        (r) => r.relationId === ns + ':relation.price_list_entry_price_list',
      )!;
      await copyRelationFixtureRow(
        fixture.pool,
        datedEntity.physicalTableName,
        contractEntry.recordId,
        {
          record_id: twinEntry,
          [listLink.relationColumn.physicalName]: twin,
          [fulfillmentColumn(datedEntity, 'price_list_entry_unit_price')]:
            '6.9',
        },
      );
      await assert.rejects(
        create(historic.recordId, '5'),
        refused('PRICE_ROW_AMBIGUOUS'),
        'an existing tie was broken by identity or price',
      );
      await fixture.invoke('price_list_entry_archive', {
        recordId: twinEntry,
        expectedRevision: contractEntry.revision,
      });
      const companyRow = storage.entities.find((e) => e.legalEntityMaster)!;
      const listsOnly = async (enabled: boolean) =>
        fixture.invoke('legal_entity_update', {
          recordId: fixture.scope,
          expectedRevision: Number(
            (
              await fixture.pool.query(
                `SELECT ${quote(companyRow.optimisticRevision.column)} AS rev FROM ${fulfillmentTable(companyRow)} WHERE record_id=$1`,
                [fixture.scope],
              )
            ).rows[0].rev,
          ),
          patch: { [ns + ':field.legal_entity_lists_only']: enabled },
        });
      await listsOnly(true);
      await assert.rejects(
        create(euro.recordId, '4', { unit_price: '42' }),
        refused('PRICE_UNRESOLVED'),
        'list-only company fell through',
      );
      await listsOnly(false);
      // The clerk accepts the rendered amount. Clear the item's EUR price between
      // the GET and save, after the preview and before the actual line operation.
      assert.equal(
        await renderEditor(fixture, undefined, {
          currency: 'EUR',
          quantity: '4',
          removeSource: async () => {
            await fixture.pool.query(
              `UPDATE ${fulfillmentTable(entity('item'))} SET ${quote(fulfillmentColumn(entity('item'), 'item_price_eur'))}=NULL WHERE record_id=$1`,
              [fixture.item],
            );
          },
        }),
        '8.5',
      );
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
      const foreignCompany = 'ffffffff-ffff-4fff-bfff-ffffffffffff';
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
      const collision = await header('CAD');
      const collisionLine = await create(collision.recordId, '1');
      const lineEntity = entity('sales_order_line');
      const headerEntity = entity('sales_order');
      const archivedTwin = await fixture.invoke('sales_order_line_archive', {
        recordId: collisionLine.recordId,
        expectedRevision: collisionLine.revision,
      });
      assert.ok(archivedTwin.readBack?.archived);
      await copyRelationFixtureRow(
        fixture.pool,
        headerEntity.physicalTableName,
        collision.recordId,
        {
          legal_entity_id: foreignCompany,
          [fulfillmentColumn(
            headerEntity,
            'derived_state_field.machine.sales_order_lifecycle',
          )]: ns + ':state.sales_order_released',
          [fulfillmentColumn(headerEntity, 'sales_order_number')]:
            'G15-COLLISION',
        },
      );
      await copyRelationFixtureRow(
        fixture.pool,
        lineEntity.physicalTableName,
        collisionLine.recordId,
        { legal_entity_id: foreignCompany, archived_at: null },
      );
      const twins = async () =>
        (
          await fixture.pool.query(
            `SELECT legal_entity_id, revision, archived_at IS NOT NULL AS archived,
                ${quote(fulfillmentColumn(lineEntity, 'sales_order_line_ordered_quantity'))}::text AS quantity
           FROM ${fulfillmentTable(lineEntity)} WHERE record_id=$1 ORDER BY legal_entity_id`,
            [collisionLine.recordId],
          )
        ).rows;
      const beforeEditTwins = await twins();
      assert.deepEqual(
        beforeEditTwins.map((r) => [
          r.legal_entity_id,
          Number(r.revision),
          r.archived,
        ]),
        [
          [fixture.scope, archivedTwin.readBack.revision, true],
          [foreignCompany, archivedTwin.readBack.revision, false],
        ],
      );
      await assert.rejects(
        fixture.create(
          'sales_order_line',
          {
            item_id: fixture.item,
            unit_id: 'EA',
            line_number: '2',
            ordered_quantity: '1',
          },
          { order: collision.recordId },
          true,
          randomUUID(),
          foreignCompany,
        ),
        refused('MODULE_OPERATION_PRECONDITION_REFUSED'),
        'line create accepted another company’s draft',
      );
      await assert.rejects(
        update(archivedTwin.readBack, { ordered_quantity: '2' }),
        refused('MODULE_OPERATION_PRECONDITION_REFUSED'),
        'line edit accepted another company’s draft',
      );
      assert.deepEqual(await twins(), beforeEditTwins);
      // Insert a second live match on a separate connection after the writer
      // has locked and authorized A. Its UPDATE must still affect only A.
      const racing = await create(collision.recordId, '1');
      const executor = PostgresModuleRuntimeInterpreter.prototype;
      const execute = executor.executeWithRecordCompany;
      const seam = t.mock.method(
        executor,
        'executeWithRecordCompany',
        function (
          this: PostgresModuleRuntimeInterpreter,
          ...[request, authorize]: Parameters<typeof execute>
        ) {
          return execute.call(this, request, async (owner) => {
            const epoch = await authorize(owner);
            assert.equal(owner, fixture.scope);
            await copyRelationFixtureRow(
              fixture.pool,
              lineEntity.physicalTableName,
              racing.recordId,
              { legal_entity_id: foreignCompany },
            );
            return epoch;
          });
        },
      );
      try {
        await assert.doesNotReject(
          update(racing, { ordered_quantity: '2' }),
          'an edit matched a line inserted after authorization',
        );
      } finally {
        seam.mock.restore();
      }
      const afterRace = await fixture.pool.query(
        `SELECT legal_entity_id, revision, ${quote(fulfillmentColumn(lineEntity, 'sales_order_line_ordered_quantity'))}::text AS quantity
           FROM ${fulfillmentTable(lineEntity)} WHERE record_id=$1 ORDER BY legal_entity_id`,
        [racing.recordId],
      );
      assert.deepEqual(
        afterRace.rows.map((r) => [
          r.legal_entity_id,
          Number(r.revision),
          textDecimal(r.quantity),
        ]),
        [
          [fixture.scope, racing.revision + 1, '2'],
          [foreignCompany, racing.revision, '1'],
        ],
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
      // Catalog currently shares these entity families across the tenant. Exercise
      // the identical compiled lookup with an owner on either source independently.
      await fixture.app.runtime.entry.run({ headers: {} }, async (view) => {
        const createLine = parsePinnedOperationCatalog(
          view.projections.operation.payload,
        ).find(
          (op) => op.operationId === ns + ':operation.sales_order_line_create',
        )!;
        assert.ok('inputContract' in createLine);
        const rule = pricedValues(createLine.inputContract!.resolvedValues)[0]!;
        const listSource = entity('price_list'),
          assignmentSource = entity('price_list_assignment');
        const owner = entity('sales_order').legalEntity!;
        const scoped = {
          ...storage,
          entities: storage.entities.map((e) =>
            e === listSource || e === assignmentSource
              ? { ...e, legalEntity: owner }
              : e,
          ),
        };
        const client = await fixture.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            [
              fixture.app.runtime.identity.tenantId,
              fixture.app.runtime.identity.environmentId,
            ],
          );
          for (const e of [listSource, assignmentSource]) {
            await client.query(
              `ALTER TABLE ${fulfillmentTable(e)} ADD COLUMN ${quote(owner.column)} uuid`,
            );
            await client.query(
              `GRANT SELECT (${quote(owner.column)}) ON ${fulfillmentTable(e)} TO north_star_module_runtime`,
            );
            await client.query(
              `UPDATE ${fulfillmentTable(e)} SET ${quote(owner.column)}=$1`,
              [fixture.scope],
            );
          }
          await client.query(
            `UPDATE ${fulfillmentTable(company)} SET ${quote(fulfillmentColumn(company, 'legal_entity_lists_only'))}=true WHERE record_id=$1`,
            [fixture.scope],
          );
          const lookup = async () => {
            await client.query('SET LOCAL ROLE north_star_module_runtime');
            try {
              return await readResolvedValue(
                client,
                scoped,
                entity('sales_order_line'),
                rule,
                {
                  recordId: randomUUID(),
                  expectedRevision: null,
                  patch: {},
                  systemInput: null,
                  relations: { [rule.parentRelationId]: order.recordId },
                },
                {
                  [rule.referenceFieldId]: fixture.item,
                  [rule.rows.quantityFieldId]: '4',
                },
                fixture.scope,
              );
            } finally {
              await client.query('RESET ROLE');
            }
          };
          assert.equal((await lookup())?.table, wholesale);
          const refusals: string[] = [];
          for (const source of [listSource, assignmentSource]) {
            for (const ownerId of [foreignCompany, randomUUID()]) {
              await client.query(
                `UPDATE ${fulfillmentTable(source)} SET ${quote(owner.column)}=$1`,
                [ownerId],
              );
              await assert.rejects(lookup(), (error) => {
                assert.ok(error instanceof ModuleRuntimeInterpreterError);
                assert.equal(error.code, 'PRICE_UNRESOLVED');
                refusals.push(JSON.stringify([error.message, error]));
                return true;
              });
            }
            await client.query(
              `UPDATE ${fulfillmentTable(source)} SET ${quote(owner.column)}=$1`,
              [fixture.scope],
            );
          }
          assert.equal(
            new Set(refusals).size,
            1,
            'foreign and unknown source owners must be indistinguishable',
          );
        } finally {
          try {
            await client.query('ROLLBACK');
          } finally {
            client.release();
          }
        }
      });
      const release = await fixture.invoke('sales_order_release', {
        recordId: order.recordId,
        expectedRevision: order.revision,
      });
      assert.equal(release.outcome, 'succeeded');
      await assert.rejects(
        update(liveManual, { ordered_quantity: '2' }),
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
      const sourceId = entries.get('WHOLESALE1')!;
      const beforeEdit = await fixture.invoke('price_list_entry_update', {
        recordId: sourceId,
        expectedRevision: 1,
        patch: { [ns + ':field.price_list_entry_unit_price']: '10' },
      });
      assert.equal(beforeEdit.readBack?.revision, 2);
      const storedSource = async (id: string) => {
        const line = entity('sales_order_line');
        const cols = [
          'unit_price',
          'price_source_row_id',
          'price_source_revision',
        ].map(
          (n) =>
            quote(fulfillmentColumn(line, 'sales_order_line_' + n)) + '::text',
        );
        return (
          await fixture.pool.query({
            text: `SELECT ${cols.join(',')} FROM ${fulfillmentTable(line)} WHERE record_id=$1`,
            values: [id],
            rowMode: 'array',
          })
        ).rows[0];
      };
      const releasedSource = await storedSource(fromForged.recordId);
      assert.ok(releasedSource);
      assert.deepEqual(
        [textDecimal(releasedSource[0]), ...releasedSource.slice(1)],
        ['11', sourceId, '1'],
        'released line lost its winning source revision',
      );
      const newWinner = await create((await header('CAD')).recordId, '1');
      assert.deepEqual(
        [
          textDecimal(newWinner.values[field('unit_price')]),
          newWinner.values[field('price_source_revision')],
        ],
        ['10', '2'],
        'new draft did not capture the edited source revision',
      );
      await fixture.invoke('price_list_entry_update', {
        recordId: sourceId,
        expectedRevision: 2,
        patch: { [ns + ':field.price_list_entry_unit_price']: '11' },
      });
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
          'Manual price',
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
    readCompiledRelease('apps/web/release/app.compiled'),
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

test(
  'a deferred progress source update checks the stored dated entry and rolls back its receipt',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(
      async (f) => {
        const parent = await f.create('custom_rate_contract', {
          name: 'Service contract',
          rank: '1',
        });
        const entry = (line: string, start: string, end: string) =>
          f.create(
            'custom_rate_contract_lines',
            {
              line_number: line,
              item: f.item,
              minimum: '1',
              rate: '15',
              start,
              end,
            },
            { parent: parent.recordId },
          );
        const jan = await entry('1', '2020-01-01', '2020-01-31');
        await entry('2', '2020-02-01', '2020-02-29');
        const key = randomUUID();
        const amend = (end: string) =>
          f.invoke(
            'custom_rate_contract_lines_update',
            {
              recordId: jan.recordId,
              expectedRevision: jan.revision,
              patch: { [ns + ':field.custom_rate_contract_lines_end']: end },
            },
            key,
          );
        await assert.rejects(
          amend('2020-02-01'),
          refused('PRICE_ROW_OVERLAP'),
          'deferred update admitted overlapping validity',
        );
        const accepted = await amend('2020-01-30');
        assert.equal(accepted.readBack?.revision, jan.revision + 1);
        assert.equal(
          accepted.readBack.values[
            ns + ':field.custom_rate_contract_lines_end'
          ],
          '2020-01-30',
        );
      },
      'demo',
      0,
      0,
      datedProgressApplication(),
    );
  },
);

test(
  'verification refuses a create read-back that omits the ranked source revision',
  { timeout: 300_000 },
  async () => {
    const authored = JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    );
    const get = authored.queries.find(
      (q: { queryId: string }) =>
        q.queryId === ns + ':query.sales_order_line_get',
    );
    const revision = field('price_source_revision');
    const selections = get.selections.filter(
      (s: { field: { targetId: string } }) => s.field.targetId !== revision,
    );
    assert.equal(selections.length, get.selections.length - 1);
    get.selections = selections;
    const candidate = rentalApplication(authored, []);
    await withEphemeralPostgres(
      'g15-missing-revision',
      async ({ connection }) => {
        await assert.rejects(
          async () => {
            const runtime = await createRuntime(
              candidate,
              connectionUrl(connection),
              'g15-missing-revision',
            );
            await runtime.close();
          },
          (error: unknown) =>
            error instanceof ReleaseVerificationIntegrityError &&
            error.code === 'VERIFICATION_SOURCE_REVISION_MISSING' &&
            error.message.includes(revision),
          'verification admitted a missing source revision',
        );
      },
    );
  },
);

test(
  'a line takes its day when added across Edmonton midnight in either date control',
  { timeout: 300_000 },
  async () => {
    const authored = JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    );
    const headerDate = ns + ':field.sales_order_order_date';
    const lineDate = CanonicalIdSchema.parse(field('service_date'));
    const orderDate = authored.fields.find(
      (f: { fieldId: string }) => f.fieldId === headerDate,
    );
    authored.fields.push({
      ...orderDate,
      fieldId: lineDate,
      label: 'Service date',
      entity: {
        ...orderDate.entity,
        targetId: ns + ':entity.sales_order_line',
      },
      orderKey: 140,
      presence: 'optional',
    });
    for (const query of authored.queries.filter((q: { queryId: string }) =>
      [
        ns + ':query.sales_order_line_get',
        ns + ':query.sales_order_line_list',
      ].includes(q.queryId),
    )) {
      const first = query.selections[0];
      query.selections.push({
        ...first,
        field: { ...first.field, targetId: lineDate },
        selectionId: first.selectionId + '_service_date',
        orderKey: 1000,
      });
    }
    await withOrderEntryFixture(
      async (fixture) => {
        await seedBusinessCalendar(fixture.pool, {
          tenantId: fixture.app.runtime.identity.tenantId,
          timeZone: 'America/Edmonton',
          boundary: '04:00',
        });
        const {
          entry,
          operationGateway,
          operationMediation,
          queryGateway,
          companyCivilDays,
        } = fixture.app.runtime;
        await entry.run({ headers: {} }, async (view) => {
          const surfaces = readCompiledSurfaceManifest(view).surfaces;
          const base = surfaces.find(
            (s) => s.surfaceId === ns + ':surface.sales_order_form',
          )!;
          const editor = base.documentEditor!;
          for (const dateOnly of [true, false]) {
            const fieldDate = dateOnly ? { dateOnly: true as const } : {};
            const form = {
              ...base,
              documentEditor: {
                ...editor,
                headerFields: editor.headerFields.map((f) =>
                  f.fieldId === headerDate
                    ? {
                        fieldId: f.fieldId,
                        label: f.label,
                        defaultDaysFromToday: 0,
                        ...fieldDate,
                      }
                    : f,
                ),
                lineFields: [
                  ...editor.lineFields,
                  {
                    fieldId: lineDate,
                    label: 'Service date',
                    defaultDaysFromToday: 0,
                    ...fieldDate,
                  },
                ],
              },
            };
            const render = async (
              at: string,
              submission: Record<string, string> | null,
            ) => {
              const response = await documentEditor(
                view,
                form,
                surfaces,
                new URL('http://fixture.local/'),
                fixture.scope,
                {
                  operationGateway,
                  operationMediation,
                  queryGateway,
                  companyCivilDays,
                  clock: () => new Date(at),
                },
                submission,
              );
              assert.ok(response?.slots, response?.html);
              return Object.values(response.slots).join('');
            };
            const dates = (html: string, id: string) =>
              Array.from(html.matchAll(/<input\b[^>]*>/gu), ([tag]) => tag)
                .filter((tag) => tag.includes(id + '"'))
                .map((tag) => /value="([^"]+)"/u.exec(tag)![1]);
            const opened = await render('2020-04-18T05:59:00Z', null);
            const added = await render('2020-04-18T06:01:00Z', {
              draftAction: 'add',
              draftSession: /name="draftSession" value="([^"]+)"/u.exec(
                opened,
              )![1]!,
              draftVersion: /name="draftVersion" value="([^"]+)"/u.exec(
                opened,
              )![1]!,
            });
            const first = dateOnly ? '2020-04-17' : '2020-04-17T06:00:00';
            const firstLine = dateOnly ? '2020-04-17' : '2020-04-17T00:00:00';
            const next = dateOnly ? '2020-04-18' : '2020-04-18T00:00:00';
            assert.deepEqual(dates(opened, headerDate), [first]);
            assert.deepEqual(dates(opened, lineDate), [firstLine]);
            assert.deepEqual(dates(added, headerDate), [first]);
            assert.deepEqual(
              dates(added, lineDate),
              [firstLine, next],
              'added line retained the editor opening day',
            );
          }
        });
      },
      'demo',
      0,
      0,
      rentalApplication(authored, []),
    );
  },
);

test(
  'service visit preview and writer resolve catalog prices under the service permission',
  { timeout: 300_000 },
  async () => {
    const fixture = servicePricingFixture();
    const custom = applyCustomizationPatches(fixture.authored, [
      pricedVisitPatch(),
    ]);
    assert.ok(custom.status === 'applied');
    const application = rentalApplication(
      custom.authored,
      custom.permissionBindings,
    );
    const target = partyStorageTarget(
      parseCompiledApplication(application).application.compiled,
    );
    const line = target.entities.find(
      (e) => e.entityId === ns + ':entity.custom_service_visit_lines',
    )!;
    await withOrderEntryFixture(
      async (f) => {
        const schedule = await f.create(
          'price_list',
          {
            code: 'FIELD',
            name: 'On site',
            currency: 'CAD',
            priority: '20',
            status: ns + ':option.price_list_status_active',
          },
          {},
          false,
        );
        const relation = { price_list: schedule.recordId };
        const day = '2020-04-17';
        await f.create(
          'price_list_assignment',
          {
            party_id: f.customer,
            valid_from: day,
            valid_to: day,
          },
          relation,
          false,
        );
        const entry = (minimum: string, rate: string) =>
          f.create(
            'price_list_entry',
            {
              item_id: f.item,
              minimum_quantity: minimum,
              unit_price: rate,
              valid_from: day,
              valid_to: day,
            },
            relation,
            false,
          );
        const short = await entry('1', '11');
        const long = await entry('4', '8.75');
        const preview = await renderEditor(f, undefined, {
          currency: 'CAD',
          quantity: '5',
          enteredDate: day,
          fields: {
            form: 'custom_service_visit_form',
            date: 'custom_service_visit_visit_day',
            party: 'custom_service_visit_client',
            currency: 'custom_service_visit_denomination',
            item: 'custom_service_visit_lines_service',
            quantity: 'custom_service_visit_lines_hours',
            price: 'custom_service_visit_lines_rate',
          },
        });
        assert.equal(preview, '8.75', 'service preview missed the dated break');
        const visit = (date: string) =>
          f.create('custom_service_visit', {
            name: 'Repair',
            client: f.customer,
            denomination: 'CAD',
            visit_day: date,
          });
        const job = (parent: string, fields: Record<string, string> = {}) =>
          f.create(
            'custom_service_visit_lines',
            {
              line_number: '1',
              service: f.item,
              hours: '5',
              ...fields,
            },
            { parent },
          );
        const first = await visit(day);
        // No supplied rate. The server must replace forged evidence.
        const work = await job(first.recordId, {
          origin: 'override',
          entry: randomUUID(),
          version: '700',
          approved_by: 'forged',
          quoted: '0.01',
          schedule: randomUUID(),
        });
        const cols = [
          'rate',
          'quoted',
          'origin',
          'schedule',
          'entry',
          'version',
          'approved_by',
        ].map(
          (name) =>
            quote(
              fulfillmentColumn(line, 'custom_service_visit_lines_' + name),
            ) + '::text',
        );
        const stored = async (recordId: string) => {
          const result = await f.pool.query({
            text: `SELECT ${cols.join(',')} FROM ${fulfillmentTable(line)} WHERE record_id=$1`,
            values: [recordId],
            rowMode: 'array',
          });
          assert.equal(result.rows.length, 1);
          const [rate, quoted, ...basis] = result.rows[0]!;
          return [textDecimal(rate), textDecimal(quoted), ...basis];
        };
        assert.deepEqual(
          await stored(work.recordId),
          [
            '8.75',
            '8.75',
            'list',
            schedule.recordId,
            long.recordId,
            String(long.revision),
            null,
          ],
          'service writer lost the price or winning evidence',
        );
        const update = (revision: number, field: string, value: string) =>
          f.invoke('custom_service_visit_lines_update', {
            recordId: work.recordId,
            expectedRevision: revision,
            patch: { [serviceField(field)]: value },
          });
        const less = await update(work.revision, 'hours', '2');
        assert.deepEqual(
          await stored(work.recordId),
          [
            '11',
            '11',
            'list',
            schedule.recordId,
            short.recordId,
            String(short.revision),
            null,
          ],
          'changing hours missed the original service day',
        );
        const after = await job((await visit('2020-04-18')).recordId);
        assert.deepEqual(
          (await stored(after.recordId)).slice(0, 5),
          ['12.5', '12.5', 'item', null, f.item],
          'outside the contract the service uses the item price',
        );
        const revision = less.readBack!.revision;
        await f.measure(
          'deny',
          undefined,
          undefined,
          'custom_service_visit_override',
        );
        await assert.rejects(
          update(revision, 'rate', '14'),
          refused('MODULE_RESOLVED_OVERRIDE_DENIED'),
          'service override accepted without its own permission',
        );
        await f.measure(
          'allow',
          undefined,
          undefined,
          'custom_service_visit_override',
        );
        await assert.rejects(
          update(revision, 'rate', '10'),
          refused('PRICE_BELOW_FLOOR'),
        );
        await update(revision, 'rate', '14');
        assert.deepEqual(
          await stored(work.recordId),
          [
            '14',
            '11',
            'override',
            schedule.recordId,
            short.recordId,
            String(short.revision),
            f.app.runtime.identity.principalId,
          ],
          'service override lost its actor or reference price',
        );

        // A forged scalar ID must never obtain an item fallback. A
        // supplier alone is not a customer. Check both entry and reprice.
        const ownerVisit = (customer: string) =>
          f.create('custom_site_visit', {
            name: 'Callout',
            customer,
            currency: 'CAD',
            pricing_date: day,
          });
        const ownerLine = (parent: string) =>
          f.create(
            'custom_site_visit_lines',
            {
              line_number: '1',
              item: f.item,
              hours: '5',
            },
            { parent },
          );
        const blocked = refused('MODULE_RESOLVED_VALUE_UNAVAILABLE');
        await assert.rejects(
          ownerVisit(randomUUID()),
          blocked,
          'missing customer accepted',
        );
        const party = await f.create(
          'party',
          {
            number: 'P-VISIT',
            name: 'Field contact',
          },
          {},
          false,
          'a' + randomUUID().slice(1),
        );
        const other = party.recordId;
        await f.create(
          'party_role',
          {
            kind: ns + ':option.supplier',
            status: ns + ':option.active',
          },
          { party: other },
          false,
        );
        await assert.rejects(
          ownerVisit(other),
          blocked,
          'supplier counted as a customer',
        );
        const role = await f.create(
          'party_role',
          {
            kind: ns + ':option.customer',
            status: ns + ':option.active',
          },
          { party: other },
          false,
        );
        await f.create(
          'price_list_assignment',
          {
            party_id: other,
            valid_from: day,
            valid_to: day,
          },
          relation,
          false,
        );
        await assert.rejects(
          ownerVisit(other.toUpperCase()),
          blocked,
          'noncanonical customer could bypass the assigned price',
        );
        const approved = await ownerVisit(other);
        const rated = await ownerLine(approved.recordId);
        assert.equal(
          textDecimal(
            rated.values[ns + ':field.custom_site_visit_lines_unit_price'],
          ),
          '8.75',
        );
        await f.invoke('party_role_update', {
          expectedRevision: role.revision,
          recordId: role.recordId,
          patch: { [ns + ':field.party_role_status']: ns + ':option.inactive' },
        });
        await assert.rejects(
          ownerVisit(other),
          blocked,
          'inactive customer accepted',
        );
        await assert.rejects(
          f.invoke('custom_site_visit_lines_update', {
            expectedRevision: rated.revision,
            recordId: rated.recordId,
            patch: { [ns + ':field.custom_site_visit_lines_hours']: '6' },
          }),
          blocked,
          'a price was resolved after the customer role ended',
        );

        const agent = new OperationsAgentSession({
          immediateEdits: firstPartyImmediateEdits(),
          runtime: f.app.runtime,
          companyId: f.scope,
          personHeaders: { cookie: 'northstar-demo-actor=manager' },
          autoApproveReversible: true,
          approve: () => Promise.resolve(false),
        });
        const plan = await agent.call('erp_plan', {
          intents: [
            {
              operationId: 'custom_site_visit_create',
              values: {
                custom_site_visit_name: 'Visit',
                custom_site_visit_customer: f.customer,
                custom_site_visit_currency: 'CAD',
                custom_site_visit_pricing_date: day,
              },
            },
          ],
        });
        assert.match(
          JSON.stringify(plan.content),
          /did not come from a lookup/u,
          'agent accepted a customer without lookup: ' +
            JSON.stringify(plan.content),
        );

        // The owner created a second, independently priced type from the form.
        // Exercise the actual Save action and inspect its physical row.
        const visitId = await renderEditor(f, undefined, {
          currency: 'CAD',
          quantity: '5',
          enteredDate: day,
          fields: {
            form: 'custom_site_visit_form',
            saveName: 'custom_site_visit_name',
            date: 'custom_site_visit_pricing_date',
            party: 'custom_site_visit_customer',
            currency: 'custom_site_visit_currency',
            item: 'custom_site_visit_lines_item',
            quantity: 'custom_site_visit_lines_hours',
            price: 'custom_site_visit_lines_unit_price',
          },
        });
        const jobs = target.entities.find(
          (e) => e.entityId === ns + ':entity.custom_site_visit_lines',
        )!;
        const parentColumn = target.relations.find(
          (r) =>
            r.relationId === ns + ':relation.custom_site_visit_lines_parent',
        )!.relationColumn.physicalName;
        const output = [
          'unit_price',
          'reference_price',
          'source_row',
          'source_revision',
          'price_basis',
          'approved_by',
        ].map(
          (name) =>
            quote(fulfillmentColumn(jobs, 'custom_site_visit_lines_' + name)) +
            '::text',
        );
        const read = async () => {
          const result = await f.pool.query({
            text:
              'SELECT record_id,revision,' +
              output.join(',') +
              ' FROM ' +
              fulfillmentTable(jobs) +
              ' WHERE ' +
              quote(parentColumn) +
              '=$1 AND legal_entity_id=$2',
            values: [visitId, f.scope],
            rowMode: 'array',
          });
          assert.equal(result.rows.length, 1);
          const [recordId, rev, price, ref, ...rest] = result.rows[0]!;
          assert.deepEqual(
            [textDecimal(price), textDecimal(ref), ...rest],
            [
              '8.75',
              '8.75',
              long.recordId,
              String(long.revision),
              'list',
              null,
            ],
            'owner price or evidence missing after save',
          );
          return { recordId, expectedRevision: Number(rev) };
        };
        const saved = await read();
        const denied = async () => {
          for (const actor of ['buyer', 'manager'] as const)
            await assert.rejects(
              f.invoke(
                'custom_site_visit_lines_update',
                {
                  ...saved,
                  patch: {
                    [ns + ':field.custom_site_visit_lines_unit_price']: '15',
                  },
                },
                randomUUID(),
                actor,
              ),
              refused('MODULE_RESOLVED_OVERRIDE_DENIED'),
              'automatic role grants allowed a custom catalog override',
            );
        };
        await denied();
        await provisionLocalDemoReleaseAuthorization(
          f.pool,
          await ensureScope(f.pool, 'order-entry', 'production'),
          parseCompiledApplication(application).application
            .normalizedDefinitionBytes,
          CAPABILITY_EXECUTOR_FACTORIES,
        );
        await denied();
        assert.deepEqual(await read(), saved);
      },
      'demo',
      0,
      0,
      application,
    );
  },
);
