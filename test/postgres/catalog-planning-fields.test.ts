// postgres-suite: postgres-64 (estimate 80 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  fulfillmentColumn,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticRecordDto,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

/**
 * BOM-6a on real PostgreSQL, through the real gateways: the item's lead time
 * and preferred supplier are two nullable columns the materializer added;
 * they are written by the item's own update and read back by the planning
 * read beside the reorder levels and rule; unset reads as unstated, never 0;
 * the item get and list -- which every current page, form, picker and List
 * reads -- never carry them. Every expectation is checked against the stored
 * row, not against the read under test.
 */
const ns = 'northstar.app';
const LEAD_TIME = `${ns}:field.item_lead_time_days`;
const SUPPLIER = `${ns}:field.item_preferred_supplier_id`;

type Fixture = Parameters<Parameters<typeof withOrderEntryFixture>[0]>[0];

async function itemStorage() {
  const target = await governedStorageTarget();
  const item = target.entities.find(
    (value) => value.entityId === `${ns}:entity.item`,
  )!;
  return {
    table: fulfillmentTable(item),
    lead: fulfillmentColumn(item, 'item_lead_time_days'),
    supplier: fulfillmentColumn(item, 'item_preferred_supplier_id'),
    point: fulfillmentColumn(item, 'item_reorder_point'),
  };
}

async function stored(fixture: Fixture, itemId: string) {
  const s = await itemStorage();
  return (
    await fixture.pool.query<{
      revision: string;
      lead: string | null;
      supplier: string | null;
      point: string | null;
    }>(
      `SELECT revision::text AS revision, "${s.lead}"::text AS lead,
              "${s.supplier}" AS supplier, "${s.point}"::text AS point
         FROM ${s.table} WHERE record_id = $1`,
      [itemId],
    )
  ).rows[0]!;
}

/** The item's row in the planning read (one page; the demo has few items). */
async function planning(fixture: Fixture, itemId: string) {
  const record = (
    await read(fixture, 'item_planning_list', { includeArchived: false })
  ).find((value) => value.recordId === itemId);
  assert.ok(record, 'the item is in the planning read');
  return record;
}

async function read(
  fixture: Fixture,
  local: string,
  args: Record<string, ImmutableJsonValue>,
): Promise<readonly SemanticRecordDto[]> {
  return fixture.app.runtime.entry.run(
    { headers: {} },
    async (view) =>
      (
        (await fixture.app.runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: `${ns}:query.${local}`,
          arguments: args,
        } as never)) as { records: readonly SemanticRecordDto[] }
      ).records,
  );
}

/** The refusal a write raised: its code, message and subject. */
async function refusalOf(run: () => Promise<{ outcome: string }>) {
  try {
    const result = await run();
    assert.fail(`the write was not refused: ${JSON.stringify(result)}`);
  } catch (error) {
    if (error instanceof assert.AssertionError) throw error;
    const caught = error as {
      code?: unknown;
      message?: unknown;
      subjectId?: unknown;
    };
    return {
      code: String(caught.code ?? error),
      message: String(caught.message ?? ''),
      subject: String(caught.subjectId ?? ''),
    };
  }
}

async function update(
  fixture: Fixture,
  itemId: string,
  patch: Record<string, ImmutableJsonValue>,
) {
  const { revision } = await stored(fixture, itemId);
  return fixture.invoke('item_update', {
    recordId: itemId,
    expectedRevision: Number(revision),
    patch,
  });
}

test(
  'BOM-6a: lead time and preferred supplier are stored nullable, written by the item update, read by the planning read only, unset never zero',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(async (fixture) => {
      // The materializer's two columns: an integer and a text, both nullable.
      const s = await itemStorage();
      const [schema, table] = s.table
        .split('.')
        .map((part) => part.replace(/^"|"$/gu, ''));
      const columns = (
        await fixture.pool.query<{
          column_name: string;
          data_type: string;
          is_nullable: string;
          column_default: string | null;
        }>(
          `SELECT column_name, data_type, is_nullable, column_default
             FROM information_schema.columns
            WHERE table_schema = $1 AND table_name = $2
              AND column_name = ANY($3::text[])
            ORDER BY column_name`,
          [schema, table, [s.lead, s.supplier]],
        )
      ).rows;
      assert.equal(columns.length, 2, JSON.stringify(columns));
      const lead = columns.find((c) => c.column_name === s.lead)!;
      const supplier = columns.find((c) => c.column_name === s.supplier)!;
      assert.match(lead.data_type, /integer|bigint|numeric/u);
      assert.equal(lead.is_nullable, 'YES');
      assert.equal(lead.column_default, null);
      assert.match(supplier.data_type, /text|character varying/u);
      assert.equal(supplier.is_nullable, 'YES');
      assert.equal(supplier.column_default, null);

      // Unset: the stored row holds nothing and the planning read says so.
      const before = await stored(fixture, fixture.item);
      assert.equal(before.lead, null);
      assert.equal(before.supplier, null);
      const unset = await planning(fixture, fixture.item);
      assert.equal(unset.recordId, fixture.item);
      assert.equal(unset.values[LEAD_TIME], null, 'unset lead time read as 0');
      assert.equal(unset.values[SUPPLIER], null);

      // Written by the item's own update, read back by the planning read
      // beside the item's reorder point, equal to the stored row.
      const written = await update(fixture, fixture.item, {
        [LEAD_TIME]: '14',
        [SUPPLIER]: fixture.customer,
        [`${ns}:field.item_reorder_point`]: '20',
      });
      assert.equal(written.outcome, 'succeeded', JSON.stringify(written));
      const row = await stored(fixture, fixture.item);
      assert.equal(row.lead, '14');
      assert.equal(row.supplier, fixture.customer);
      const planned = await planning(fixture, fixture.item);
      assert.equal(String(planned.values[LEAD_TIME]), row.lead);
      assert.equal(planned.values[SUPPLIER], row.supplier);
      assert.equal(
        Number(planned.values[`${ns}:field.item_reorder_point`]),
        Number(row.point),
      );

      // Whole days only: a fraction is refused as an invalid field value,
      // naming the lead time, and nothing is written.
      const fraction = await refusalOf(() =>
        update(fixture, fixture.item, { [LEAD_TIME]: '2.5' }),
      );
      assert.equal(fraction.code, 'MODULE_FIELD_VALUE_INVALID');
      assert.equal(fraction.subject, LEAD_TIME);
      assert.equal((await stored(fixture, fixture.item)).lead, '14');

      // A negative lead time is refused by name and nothing is written.
      const negative = await refusalOf(() =>
        update(fixture, fixture.item, { [LEAD_TIME]: '-5' }),
      );
      assert.equal(negative.code, 'MODULE_VALIDATION_REFUSED');
      assert.match(negative.message, /Lead time cannot be negative\./u);
      assert.equal((await stored(fixture, fixture.item)).lead, '14');
      // Zero days is a stated lead time, not a refusal.
      const zero = await update(fixture, fixture.item, { [LEAD_TIME]: '0' });
      assert.equal(zero.outcome, 'succeeded', JSON.stringify(zero));
      assert.equal((await stored(fixture, fixture.item)).lead, '0');

      // Cleared, it is unstated again -- not zero.
      const cleared = await update(fixture, fixture.item, {
        [LEAD_TIME]: null,
      });
      assert.equal(cleared.outcome, 'succeeded', JSON.stringify(cleared));
      assert.equal((await stored(fixture, fixture.item)).lead, null);
      assert.equal(
        (await planning(fixture, fixture.item)).values[LEAD_TIME],
        null,
      );

      // The reads every current screen, picker and List uses never carry the
      // two fields, though the item now holds a supplier.
      const get = (
        await read(fixture, 'item_get', { recordId: fixture.item })
      )[0]!;
      const listed = await read(fixture, 'item_list', {
        includeArchived: false,
      });
      assert.ok(listed.some((record) => record.recordId === fixture.item));
      for (const record of [get, ...listed])
        for (const id of [LEAD_TIME, SUPPLIER])
          assert.equal(
            Object.hasOwn(record.values, id),
            false,
            `${id} reached a current screen's read`,
          );
    });
  },
);
