/**
 * COST-HOME-1: a business without the built-in purchase and sales orders, with
 * two of an owner's own record types that bring goods in at a cost, and a
 * person who holds everything the owner does but the rights left out.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Pool } from 'pg';
import { draftLinkedDocument } from '../../packages/customization/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  changed,
  entity,
  field,
  type Json,
  ns,
} from './part-for-record-designs.js';
import type { PartForRecordWorld } from './part-for-record-world.js';
import { withoutBuiltInOrders } from './without-built-in-orders.js';

export const DELIVERY = 'custom_deliveries';
export const withoutOrders = () =>
  withoutBuiltInOrders(
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Json,
  ).authored;

export const PURCHASE = 'custom_purchases';
/** A second kind of order, whose goods come by a type of arrival of its own. */
export const withPurchases = (authored: Json): Json =>
  changed(
    authored,
    draftLinkedDocument(
      authored,
      entity('location'),
      'Purchases',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        columns: [{ label: 'Unit', format: 'shortCode' }],
        headerReference: { label: 'Supplier', target: entity('party') },
        reference: { label: 'Product', target: entity('item') },
        stock: 'supply',
      },
    ),
  );

/** A second record type that brings goods in at a cost, as the form drafts it. */
export const deliveriesChange = (authored: Json) =>
  draftLinkedDocument(
    authored,
    entity('location'),
    'Deliveries',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Arrived',
      headerReference: { label: 'Source', target: entity(PURCHASE) },
      reference: { label: 'Product', target: entity('item') },
      stock: 'receiveAgainstSupplyWithCost',
    },
  );

type World = Pick<PartForRecordWorld, 'runtime' | 'world' | 'move' | 'post'> &
  Pick<PartForRecordWorld, 'main' | 'now' | 'supplier'>;

/** One delivery with one line, ordered and received. */
export async function deliver(
  w: World,
  line: { item: string; quantity: string; cost: string },
  at: ReturnType<World['now']>,
) {
  const order = await w.world.create(
    PURCHASE,
    { name: 'Purchase' },
    { supplier: w.supplier, location: w.main },
  );
  const { recordId: origin } = await w.world.create(
    `${PURCHASE}_lines`,
    {
      line_number: '1',
      description: 'Entry',
      requested: line.quantity,
      unit: 'EA',
    },
    { parent: order.recordId, product: line.item },
  );
  await w.move(PURCHASE, order.recordId, 'open');
  const { recordId } = await w.world.create(
    DELIVERY,
    { name: 'Delivery', currency: 'CAD', received_at: at },
    { source: order.recordId, location: w.main },
  );
  await w.world.create(
    `${DELIVERY}_lines`,
    {
      line_number: '1',
      description: 'Entry',
      arrived: line.quantity,
      unit: 'EA',
      unit_cost: line.cost,
    },
    {
      parent: recordId,
      product: line.item,
      origin,
      stock_location: w.main,
    },
  );
  await w.move(DELIVERY, recordId, 'mark_ready');
  const done = await w.post(
    `${ns}operation.${DELIVERY}_action_receive_stock`,
    recordId,
  );
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  return recordId;
}

const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
export type Person = typeof BUYER;
export const PEOPLE = { BUYER, MANAGER } as const;

/** What the value page answers a person for one item, or the refusal. */
export async function valueOf(
  runtime: World['runtime'],
  who: Person,
  item: string,
  kind: 'get' | 'list' = 'get',
): Promise<Record<string, unknown> | string> {
  try {
    const result = await runtime.entry.run(who, (view) => {
      const queryId = `${ns}query.inventory_value_${kind}`;
      const { operand } = registeredQueryFromPinnedView(
        view,
        queryId,
      )!.legalEntityScope!;
      return runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          includeArchived: false,
          [operand.parameterId]: COMPANY,
          ...(kind === 'get'
            ? { recordId: item }
            : {
                list: {
                  schemaVersion: SHARED_LIST_QUERY_VERSION,
                  cursor: null,
                  matchMode: 'substring',
                  pageSize: 100,
                  search: '',
                  sort: [],
                  relationLabels: [],
                },
              }),
        },
      });
    });
    const row = result.records.find(({ recordId }) => recordId === item)!;
    return Object.fromEntries(
      Object.entries(row.values)
        .filter(([key]) => key.includes(':metric.'))
        .map(([key, value]) => [key.split(':metric.')[1]!, value]),
    );
  } catch (error) {
    return `${(error as Error).name}: ${(error as Error).message}`;
  }
}

/** The buyer with exactly one role: the manager's grants less `without`. */
export async function roleOf(w: World, pool: Pool) {
  const { tenantId: t, environmentId: e } = w.runtime.identity;
  const id = (who: Person) =>
    w.runtime.entry.run(who, (view) => Promise.resolve(view.principalId));
  const [person, boss] = [await id(BUYER), await id(MANAGER)];
  const { rows: all } = await pool.query<{ p: string; r: string }>(
    `SELECT DISTINCT g.permission_id AS p, g.resource_id AS r
       FROM platform.current_policy_memberships m
       JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
      WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
        AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
    [t, e, boss],
  );
  return async (
    without: readonly string[],
    more: readonly (readonly [string, string])[] = [],
    /** Null: in every company, as the value page asks for the item. */
    company: string | null = null,
  ) => {
    const cut = new Set(without.map((local) => `${ns}permission.${local}`));
    for (const id of cut)
      assert.ok(
        all.some(({ p }) => p === id),
        `the owner does not hold ${id}`,
      );
    await pool.query(
      `UPDATE platform.current_policy_memberships SET revoked_at = now()
        WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
      [t, e, person],
    );
    const role = randomUUID();
    await pool.query(
      'INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)',
      [t, e, role, `cost-home-${role}`],
    );
    const grants = [
      // Nor the books, where every cost stands.
      ...all
        .filter(
          ({ p }) =>
            !cut.has(p) &&
            !p.startsWith('northstar.ledger:') &&
            !p.includes('bookkeeping'),
        )
        .map(({ p, r }) => [p, r] as const),
      ...more,
    ];
    await pool.query(
      `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         SELECT $1, $2, $3, p, r FROM unnest($4::text[], $5::text[]) x(p, r)`,
      [t, e, role, grants.map(([p]) => p), grants.map(([, r]) => r)],
    );
    await pool.query(
      `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
         VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`,
      [t, e, person, role, company],
    );
  };
}

export const review = (
  { runtime }: World,
  who: Person,
  operationId: string,
  record: string,
) =>
  runtime.entry.run(who, (view) =>
    runtime.operationGateway.prepareIssueConfirmation(
      view,
      operationId,
      record,
      COMPANY,
    ),
  );
export type Reviewed = Awaited<ReturnType<typeof review>>;

export const press = (
  { runtime }: World,
  who: Person,
  operationId: string,
  reviewed: Reviewed,
) =>
  runtime.entry.run(who, (view) =>
    runtime.operationGateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: reviewed.review.input,
        confirmationGrant: reviewed.grant,
        idempotencyKey: randomUUID(),
      },
      runtime.operationMediation.issueInvocation(view, 'UI'),
    ),
  );

/** One record by its plain get, as this person reads it. */
export const recordOf = (
  { runtime }: World,
  who: Person,
  type: string,
  recordId: string,
) =>
  runtime.entry.run(who, async (view) => {
    const queryId = `${ns}query.${type}_get`;
    const scope = registeredQueryFromPinnedView(
      view,
      queryId,
    )?.legalEntityScope;
    const { records } = await runtime.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        recordId,
        ...(scope && { [scope.operand.parameterId]: COMPANY }),
      },
    });
    return records[0]!;
  });

/** The cents one posted document moved, as stored. */
export const centsOf = async (pool: Pool, record: string) =>
  (
    await pool.query<{ minor: string | null }>(
      `SELECT sum(k.minor_delta)::text AS minor FROM platform.inventory_movement_facts m
         JOIN platform.inventory_cost_components k USING (tenant_id, environment_id, company_id, movement_id)
        WHERE m.source_record_id = $1`,
      [record],
    )
  ).rows[0]!.minor;
export const STANDARD_COST = field('item_standard_cost_cad');

/**
 * COST-HIDDEN-1's rule as this person: what the database answers for items'
 * costs (freight, finished goods, the plan) and for a count's or an opening
 * stock's amounts, and whether the item shows its standard cost.
 */
export async function costsToldTo(
  w: World,
  pool: Pool,
  who: Person,
  item: string,
) {
  const view = await w.runtime.entry.run(who, (v) => Promise.resolve(v));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const [name, value] of [
      ['tenant_id', view.tenantId],
      ['environment_id', view.environmentId],
      ['principal_id', view.principalId],
    ] as const)
      await client.query('SELECT set_config($1, $2, true)', [
        `north_star.${name}`,
        value,
      ]);
    const { rows } = await client.query<{ costs: boolean; counts: boolean }>(
      `SELECT north_star_internal.stock_cost_right($1, $2) AS costs,
              north_star_internal.stock_difference_costs_read($1, $2) AS counts`,
      [COMPANY, view.release.releaseId],
    );
    return {
      ...rows[0]!,
      standard: STANDARD_COST in (await recordOf(w, who, 'item', item)).values,
    };
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}
