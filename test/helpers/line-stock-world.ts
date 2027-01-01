/**
 * PARTS-FROM-STOCK slice 1 on PostgreSQL: a fresh tenant, the repair order
 * built through the Customize service a person uses, "Lines take stock" on
 * its lines, and an item stocked at a van. Used by the PostgreSQL test and
 * the screenshot script.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { escapeIdentifier, type Pool } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { closingOnFailure } from './closing-on-failure.js';
import {
  ent,
  fld,
  hostChange,
  lineStockMember,
  rel,
} from './line-stock-fixture.js';

export const NS = 'northstar.app:';
export const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
export const SLIP = ent('repair_order_lines_stock_slip');
export const SLIP_LINES = ent('repair_order_lines_stock_slip_lines');
export const TAKE = 'custom_repair_order_lines_stock_draft_take';
export const ISSUE = `${NS}operation.custom_repair_order_lines_stock_slip_take`;
export const STATE = {
  ready: `${NS}state.custom_repair_order_lines_stock_slip_ready`,
  taken: `${NS}state.custom_repair_order_lines_stock_slip_taken`,
  discarded: `${NS}state.custom_repair_order_lines_stock_slip_discarded`,
} as const;
const SLIP_STATE = `${NS}derived_state_field.machine.custom_repair_order_lines_stock_slip`;

type Started = Awaited<ReturnType<typeof startComposedApplication>>;

interface LineStockConnection {
  user?: unknown;
  host?: unknown;
  port?: unknown;
  database?: unknown;
}

interface LineStockOptions {
  port?: number;
  lineStock?: boolean;
  /** LOT-EXPIRY-1: papers can be made; the database is marked for the demo. */
  documents?: true;
  /** CUSTOM-RESERVATION-SOURCE-1: hold stock on these moves. */
  hold?: { on: string[]; releaseOn?: string[] };
  /** APPROVAL-COMPOSES-1: changes shipped after the host, before line stock. */
  before?: readonly unknown[];
  /** PARTS-1: a release that has all of it from the start: nothing is shipped. */
  release?: unknown;
  /** SETS-1: false where a test brings a record type of its own. */
  host?: false;
  /** APPROVAL-COMPOSES-1: more keys on the line-stock member. */
  member?: Record<string, unknown>;
}

/** The caller closes the world it gets. When the set-up itself fails nobody
 *  gets one, so the web server and its database pools are closed here. */
export async function prepareLineStockWorld(
  connection: LineStockConnection,
  pool: Pool,
  slug: string,
  options: LineStockOptions = {},
) {
  const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
  if (options.documents)
    await pool.query(
      "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
    );
  const app = await startComposedApplication({
    databaseUrl,
    tenantSlug: slug,
    port: options.port ?? 0,
    ...(options.release !== undefined && {
      compiledApplication: options.release,
    }),
    ...(options.documents && { documentDemoScanner: true }),
  });
  return closingOnFailure(
    () => app.close(),
    async () => {
      const opened = await openCustomizeService({
        databaseUrl,
        tenantSlug: slug,
        ...(options.release !== undefined && {
          compiledApplication: options.release,
        }),
      });
      return closingOnFailure(
        () => opened.close(),
        () =>
          furnishLineStockWorld(
            { app, opened, databaseUrl },
            connection,
            pool,
            slug,
            options,
          ),
      );
    },
  );
}

async function furnishLineStockWorld(
  {
    app,
    opened,
    databaseUrl,
  }: {
    app: Started;
    opened: Awaited<ReturnType<typeof openCustomizeService>>;
    databaseUrl: string;
  },
  connection: LineStockConnection,
  pool: Pool,
  slug: string,
  options: LineStockOptions,
) {
  const ship = async (change: unknown) => {
    const drafted = await opened.service.draft(change, 'visualBuilder');
    assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
    await opened.service.approve(drafted.patchId);
    const activated = await opened.service.activate(drafted.patchId);
    assert.equal(activated.status, 'activated', JSON.stringify(activated));
    return drafted;
  };
  const made = options.release !== undefined;
  if (!made && (options.host ?? true)) await ship(hostChange());
  for (const change of options.before ?? []) await ship(change);
  // BOM-5 reads the repair order without taking stock on it.
  if (!made && (options.lineStock ?? true))
    await ship(
      lineStockMember(
        { noun: 'parts' },
        {
          ...(options.hold ? { hold: options.hold } : {}),
          ...options.member,
        },
      ),
    );
  const world = worldOver(
    app.runtime,
    String(connection.database),
    databaseUrl,
    slug,
  );
  const succeeded = (result: {
    outcome: string;
    readBack?: { recordId: string; revision: number } | null;
  }) => {
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.readBack!;
  };

  // The item and the van, from the demo seed, and a second, non-stocked item.
  const seed = composedApplicationSeed('distributor');
  // The seed is already in the tenant (startComposedApplication seeds it).
  const seeded = (kind: string) =>
    seed.find((r) => r.operationId === `${NS}operation.${kind}_create`)!;
  const master = async (
    kind: string,
    values: Record<string, ImmutableJsonValue> = {},
  ) => {
    const record = seeded(kind);
    if (Object.keys(values).length === 0) return record.recordId;
    const recordId = randomUUID();
    succeeded(
      await world.invoke(`${kind}_create`, {
        recordId,
        values: {
          ...(record.values as Record<string, ImmutableJsonValue>),
          ...values,
        },
        relations: {},
      }),
    );
    return recordId;
  };
  const item = await master('item');
  const labour = await master('item', {
    [`${NS}field.item_sku`]: 'LABOUR-1',
    [`${NS}field.item_name`]: 'Labour',
    [`${NS}field.item_inventory_policy`]: `${NS}option.item_inventory_policy_non_stocked`,
  });
  const van = await master('location');
  const itemValues = (await world.read('item', item)).values;
  const sku = String(itemValues[`${NS}field.item_sku`]);
  const baseUnit = String(itemValues[`${NS}field.item_base_unit`]);

  // Opening stock: 10 at the van.
  const opening = randomUUID();
  const effective = new Date().toISOString();
  await world.create(
    'inventory_transaction',
    {
      actor_id: 'fixture',
      effective_at: effective,
      recorded_at: effective,
      reason_code: 'SETUP',
      reason_narrative: 'Opening balance',
      source_id: opening,
      source_type: 'inventoryTransaction',
      state: `${NS}option.inventory_transaction_state_draft`,
      type: `${NS}option.inventory_transaction_type_adjustment`,
    },
    {},
    opening,
  );
  await world.create(
    'inventory_transaction_line',
    {
      item_id: item,
      to_location_id: van,
      line_number: '1',
      quantity: '10',
      unit_id: baseUnit,
    },
    { transaction: opening },
  );

  const review = (record: string, operationId = ISSUE, company = COMPANY) =>
    app.runtime.entry.run(MANAGER, (view) =>
      app.runtime.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        record,
        company,
      ),
    );
  type Review = Awaited<ReturnType<typeof review>>;
  const post = (reviewed: Review, operationId = ISSUE) =>
    app.runtime.entry.run(MANAGER, (view) =>
      app.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: reviewed.review.input,
          confirmationGrant: reviewed.grant,
          idempotencyKey: randomUUID(),
        },
        app.runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  {
    const op = `${NS}operation.inventory_transaction_post`;
    const needsReview = await app.runtime.entry.run(MANAGER, async (view) =>
      requiresIssueReview(view, op),
    );
    const result = needsReview
      ? await post(await review(opening, op), op)
      : await world.invoke('inventory_transaction_post', {
          recordId: opening,
          expectedRevision: 1,
        });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  }

  /**
   * CUSTOM-RESERVATION-SOURCE-1: a new stocked item with `qty` on hand at
   * the van, posted as the opening balance was, so each scenario owns its
   * stock.
   */
  const stockItem = async (
    label: string,
    qty: string,
    unit = baseUnit,
    at = van,
  ) => {
    const itemId = await master('item', {
      [`${NS}field.item_sku`]: label,
      [`${NS}field.item_name`]: label,
      ...(unit !== baseUnit && { [`${NS}field.item_base_unit`]: unit }),
    });
    const transaction = randomUUID();
    const now = new Date().toISOString();
    await world.create(
      'inventory_transaction',
      {
        actor_id: 'fixture',
        effective_at: now,
        recorded_at: now,
        reason_code: 'SETUP',
        reason_narrative: `Opening balance ${label}`,
        source_id: transaction,
        source_type: 'inventoryTransaction',
        state: `${NS}option.inventory_transaction_state_draft`,
        type: `${NS}option.inventory_transaction_type_adjustment`,
      },
      {},
      transaction,
    );
    await world.create(
      'inventory_transaction_line',
      {
        item_id: itemId,
        to_location_id: at,
        line_number: '1',
        quantity: qty,
        unit_id: unit,
      },
      { transaction },
    );
    const op = `${NS}operation.inventory_transaction_post`;
    const needsReview = await app.runtime.entry.run(MANAGER, async (view) =>
      requiresIssueReview(view, op),
    );
    const result = needsReview
      ? await post(await review(transaction, op), op)
      : await world.invoke('inventory_transaction_post', {
          recordId: transaction,
          expectedRevision: 1,
        });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return itemId;
  };

  /** A repair order taking from the van, with its lines. */
  const order = async (
    name: string,
    lines: readonly {
      description: string;
      qty: string;
      item?: string;
      price?: string;
    }[],
  ) => {
    const recordId = randomUUID();
    succeeded(
      await world.invoke('custom_repair_order_create', {
        recordId,
        legalEntityId: COMPANY,
        values: { [fld('repair_order_name')]: name },
        relations: { [rel('repair_order_take_from')]: van },
      }),
    );
    const lineIds: string[] = [];
    for (const [index, line] of lines.entries()) {
      const lineId = randomUUID();
      lineIds.push(lineId);
      succeeded(
        await world.invoke('custom_repair_order_lines_create', {
          recordId: lineId,
          legalEntityId: COMPANY,
          values: {
            [fld('repair_order_lines_line_number')]: String(index + 1),
            [fld('repair_order_lines_description')]: line.description,
            [fld('repair_order_lines_qty')]: line.qty,
            ...(line.price
              ? { [fld('repair_order_lines_price')]: line.price }
              : {}),
          },
          relations: {
            [rel('repair_order_lines_parent')]: recordId,
            ...(line.item
              ? { [rel('repair_order_lines_item')]: line.item }
              : {}),
          },
        }),
      );
    }
    return { recordId, lineIds };
  };

  const take = (
    recordId: string,
    input: Record<string, unknown> = { recordId },
  ) => world.invoke(TAKE, input as Record<string, ImmutableJsonValue>);

  // The active release's storage plan: physical names for raw reads.
  const readPlan = async () =>
    (
      await pool.query<{
        plan: {
          entities: {
            entityId: string;
            physicalTableName: string;
            columns: { canonicalFieldId: string; physicalName: string }[];
          }[];
          relations: {
            relationId: string;
            relationColumn: { physicalName: string };
          }[];
        };
      }>(
        `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
         FROM platform.active_release_pointers p
         JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
         JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
         JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
          AND blob.artifact_kind = 'projectionChunk'
        WHERE p.tenant_id = $1
          AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
        [app.runtime.identity.tenantId],
      )
    ).rows[0]!.plan;
  let plan = await readPlan();
  /** Read the plan again after a later change is activated. */
  const reloadPlan = async () => {
    plan = await readPlan();
  };
  const table = (entityId: string) =>
    `north_star_module.${escapeIdentifier(plan.entities.find((e) => e.entityId === entityId)!.physicalTableName)}`;
  const column = (entityId: string, fieldId: string) =>
    escapeIdentifier(
      plan.entities
        .find((e) => e.entityId === entityId)!
        .columns.find((c) => c.canonicalFieldId === fieldId)!.physicalName,
    );
  const relation = (relationId: string) =>
    escapeIdentifier(
      plan.relations.find((r) => r.relationId === relationId)!.relationColumn
        .physicalName,
    );

  /** The slips of one record, from storage, oldest first. */
  const slips = async (recordId: string) =>
    (
      await pool.query<{ id: string; name: string; state: string; at: Date }>(
        `SELECT record_id::text AS id,
                ${column(SLIP, fld('repair_order_lines_stock_slip_name'))} AS name,
                ${column(SLIP, SLIP_STATE)} AS state,
                ${column(SLIP, fld('repair_order_lines_stock_slip_taken_at'))} AS at
           FROM ${table(SLIP)}
          WHERE ${relation(rel('repair_order_lines_stock_slip_repair_order'))} = $1
          ORDER BY 2`,
        [recordId],
      )
    ).rows;

  /** The lines of one slip, from storage. */
  const slipLines = async (slipId: string) =>
    (
      await pool.query<{
        quantity: string;
        unit: string;
        host_line: string;
        item: string;
      }>(
        `SELECT trim_scale(${column(SLIP_LINES, fld('repair_order_lines_stock_slip_lines_quantity'))})::text AS quantity,
                ${column(SLIP_LINES, fld('repair_order_lines_stock_slip_lines_unit'))} AS unit,
                ${relation(rel('repair_order_lines_stock_slip_lines_repair_order_line'))}::text AS host_line,
                ${relation(rel('repair_order_lines_stock_slip_lines_item'))}::text AS item
           FROM ${table(SLIP_LINES)}
          WHERE ${relation(rel('repair_order_lines_stock_slip_lines_parent'))} = $1
          ORDER BY 1`,
        [slipId],
      )
    ).rows;

  /** Make a waiting slip look prepared on an earlier day (no clock is moved). */
  const ageSlip = (slipId: string, days: number) =>
    pool.query(
      `UPDATE ${table(SLIP)}
          SET ${column(SLIP, fld('repair_order_lines_stock_slip_taken_at'))} =
              ${column(SLIP, fld('repair_order_lines_stock_slip_taken_at'))} - make_interval(days => $2)
        WHERE record_id = $1`,
      [slipId, days],
    );

  const onHand = async (itemId: string = item) => {
    const rows = await world.list(`${NS}query.posted_stock_balance_list`);
    return rows
      .filter(
        (row) =>
          row.values[`${NS}field.posted_stock_balance_item_id`] === itemId &&
          row.values[`${NS}field.posted_stock_balance_location_id`] === van,
      )
      .reduce(
        (sum, row) =>
          sum +
          Number(row.values[`${NS}field.posted_stock_balance_posted_quantity`]),
        0,
      );
  };

  const query = (queryId: string, args: Record<string, unknown>) =>
    app.runtime.entry.run(MANAGER, (view) =>
      app.runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: args as Record<string, ImmutableJsonValue>,
      }),
    );

  return {
    app,
    opened,
    ship,
    world,
    pool,
    succeeded,
    item,
    labour,
    van,
    sku,
    baseUnit,
    order,
    reloadPlan,
    stockItem,
    master,
    take,
    slips,
    review,
    post,
    onHand,
    slipLines,
    ageSlip,
    table,
    column,
    relation,
    query,
    async close() {
      await opened.close();
      await app.close();
    },
  };
}
