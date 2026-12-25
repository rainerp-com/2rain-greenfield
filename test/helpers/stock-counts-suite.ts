// RUN-FASTER-1: what the two stock count test files share, moved unchanged from
// test/postgres/inventory-stock-counts.test.ts when it was split by files.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  fulfillmentColumn,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import { ModuleRuntimeInterpreterError } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { SemanticOperationPolicyDeniedError } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { type ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { governedStorageTarget } from './governed-storage-target.js';
import type { withOrderEntryFixture } from './order-entry-fixture.js';

export const ns = 'northstar.app';
/**
 * The demo seed's Vancouver warehouse: a second location, holding nothing
 * until the test finds stock there.
 */
export const VANCOUVER_WAREHOUSE = '71000000-0000-4000-8000-000000000023';

export type Fixture = Parameters<
  Parameters<typeof withOrderEntryFixture>[0]
>[0];

export const countField = (local: string) => `${ns}:field.stock_count_${local}`;
export const lineField = (local: string) =>
  `${ns}:field.stock_count_line_${local}`;
export const state = (local: string) =>
  `${ns}:option.stock_count_state_${local}`;
export const kind = (local: string) => `${ns}:option.stock_count_kind_${local}`;
export const refusal = (code: string, message?: RegExp) => (error: unknown) => {
  assert.ok(
    error instanceof InventoryPostingError,
    `expected ${code}, got ${String(error)}`,
  );
  assert.equal(error.code, code);
  if (message) assert.match(error.message, message);
  return true;
};
export const moduleRefusal = (code: string) => (error: unknown) => {
  assert.ok(
    error instanceof ModuleRuntimeInterpreterError,
    `expected ${code}, got ${String(error)}`,
  );
  assert.equal(error.code, code);
  return true;
};
export const commandDenied = (action: string) => (error: unknown) =>
  error instanceof SemanticOperationPolicyDeniedError &&
  error.operationId === `${ns}:operation.stock_count_${action}`;

/** A stored exact decimal as a person reads it: `-2`, not `-2.000…`. */
export function canonical(value: unknown): string {
  const text = String(value);
  return /^-?\d+\.\d+$/u.test(text)
    ? text.replace(/(\.\d*?[1-9])0+$|\.0+$/u, '$1')
    : text;
}

/**
 * Independent facts, read from PostgreSQL directly: on-hand of an item at a
 * location, a count's state and lines, the movements naming a source, and
 * the companion transactions the kernel writes.
 */
export async function storage(
  fixture: Fixture,
  companyId: string = fixture.scope,
) {
  const target = await governedStorageTarget();
  const entity = (local: string) =>
    target.entities.find(
      (value) => value.entityId === `${ns}:entity.${local}`,
    )!;
  const column = (local: string, name: string) =>
    fulfillmentColumn(entity(local), name);
  const scope = [
    fixture.app.runtime.identity.tenantId,
    fixture.app.runtime.identity.environmentId,
    companyId,
  ];
  const balance = entity('posted_stock_balance');
  const onHand = async (location: string) =>
    new Map(
      (
        await fixture.pool.query<{ item: string; quantity: string }>(
          `SELECT ${column('posted_stock_balance', 'posted_stock_balance_item_id')} AS item,
                  ${column('posted_stock_balance', 'posted_stock_balance_posted_quantity')}::text AS quantity
             FROM ${fulfillmentTable(balance)}
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${balance.legalEntity!.column} = $3
              AND ${column('posted_stock_balance', 'posted_stock_balance_location_id')} = $4
              AND ${balance.archive.archivedAtColumn} IS NULL`,
          [...scope, location],
        )
      ).rows.map((row) => [row.item, canonical(row.quantity)]),
    );
  const count = entity('stock_count');
  const stored = async (recordId: string) =>
    (
      await fixture.pool.query<Record<string, unknown>>(
        `SELECT ${count.optimisticRevision.column}::integer AS revision,
                ${column('stock_count', 'stock_count_state')} AS state,
                ${column('stock_count', 'stock_count_number')} AS number,
                to_char(${column('stock_count', 'stock_count_counted_at')} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "countedAt"
           FROM ${fulfillmentTable(count)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${count.legalEntity!.column} = $3
            AND ${count.recordIdentity.column} = $4`,
        [...scope, recordId],
      )
    ).rows[0];
  const line = entity('stock_count_line');
  const session = target.relations.find(
    (value) => value.relationId === `${ns}:relation.stock_count_line_session`,
  )!.relationColumn.physicalName;
  const lines = async (recordId: string) =>
    (
      await fixture.pool.query<{
        recordId: string;
        revision: number;
        line: string;
        item: string;
        physical: string | null;
        expected: string;
        counted: string;
        variance: string;
        reversal: string | null;
      }>(
        `SELECT ${line.recordIdentity.column}::text AS "recordId",
                ${line.optimisticRevision.column}::integer AS revision,
                ${column('stock_count_line', 'stock_count_line_line_number')}::text AS line,
                ${column('stock_count_line', 'stock_count_line_item_id')} AS item,
                ${column('stock_count_line', 'stock_count_line_physical_quantity')}::text AS physical,
                ${column('stock_count_line', 'stock_count_line_expected_quantity')}::text AS expected,
                ${column('stock_count_line', 'stock_count_line_counted_quantity')}::text AS counted,
                ${column('stock_count_line', 'stock_count_line_variance_quantity')}::text AS variance,
                ${column('stock_count_line', 'stock_count_line_reversal_of_movement_id')} AS reversal
           FROM ${fulfillmentTable(line)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${line.legalEntity!.column} = $3
            AND ${session} = $4
            AND ${line.archive.archivedAtColumn} IS NULL
          ORDER BY ${column('stock_count_line', 'stock_count_line_line_number')}`,
        [...scope, recordId],
      )
    ).rows.map((row) => ({
      ...row,
      physical: row.physical === null ? null : canonical(row.physical),
      expected: canonical(row.expected),
      counted: canonical(row.counted),
      variance: canonical(row.variance),
    }));
  const movement = entity('inventory_movement');
  const movements = async (source: string) =>
    (
      await fixture.pool.query<{
        movementId: string;
        item: string;
        location: string;
        delta: string;
        role: string;
      }>(
        `SELECT ${movement.recordIdentity.column}::text AS "movementId",
                ${column('inventory_movement', 'inventory_movement_item_id')} AS item,
                ${column('inventory_movement', 'inventory_movement_location_id')} AS location,
                ${column('inventory_movement', 'inventory_movement_quantity_delta')}::text AS delta,
                ${column('inventory_movement', 'inventory_movement_posting_role')} AS role
           FROM ${fulfillmentTable(movement)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${movement.legalEntity!.column} = $3
            AND ${column('inventory_movement', 'inventory_movement_source_id')} = $4
          ORDER BY ${column('inventory_movement', 'inventory_movement_source_line')}`,
        [...scope, source],
      )
    ).rows.map((row) => ({
      ...row,
      delta: canonical(row.delta),
      role: row.role.split(':option.inventory_posting_role_')[1]!,
    }));
  const transaction = entity('inventory_transaction');
  const companions = async () =>
    (
      await fixture.pool.query<{ recordId: string; number: string }>(
        `SELECT ${transaction.recordIdentity.column}::text AS "recordId",
                ${column('inventory_transaction', 'inventory_transaction_number')} AS number
           FROM ${fulfillmentTable(transaction)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${transaction.legalEntity!.column} = $3
            AND ${column('inventory_transaction', 'inventory_transaction_number')} LIKE 'SC-%'`,
        scope,
      )
    ).rows;
  return { companions, lines, movements, onHand, stored };
}

/** One page of a declared list query, in the fixture's company. */
export async function listed(
  fixture: Fixture,
  query: string,
  extra: Record<string, ImmutableJsonValue> = {},
  companyId: string = fixture.scope,
) {
  return fixture.app.runtime.entry.run({ headers: {} }, (view) =>
    fixture.app.runtime.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: `${ns}:query.${query}`,
      arguments: {
        includeArchived: false,
        [`${ns}:parameter.${query}_legal_entity_scope`]: companyId,
        list: {
          cursor: null,
          matchMode: 'substring',
          pageSize: 100,
          relationLabels: [],
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          search: '',
          sort: [],
          ...extra,
        },
      },
    }),
  );
}

/**
 * The count as the editor and the record page drive it: the header with the
 * values its first save writes, each command on the posting route, each line
 * written as the editor writes one.
 */
export function counts(fixture: Fixture, companyId: string = fixture.scope) {
  const create = async (
    location: string,
    options: {
      readonly kind?: string;
      readonly mode?: 'blind' | 'open';
      readonly narrative?: string;
      readonly state?: string;
      readonly supersedes?: string;
      readonly type?: 'annual' | 'correction' | 'cycle' | 'opening';
    } = {},
  ) =>
    fixture.create(
      'stock_count',
      {
        kind: kind(options.kind ?? 'initial'),
        state: state(options.state ?? 'draft'),
        location_id: location,
        counted_at: new Date().toISOString(),
        reason_code: 'PHYSICAL_COUNT',
        reason_narrative:
          options.narrative ?? 'Cycle count by the stock count test',
        count_type: `${ns}:option.stock_count_count_type_${options.type ?? 'cycle'}`,
        counting_mode: `${ns}:option.stock_count_counting_mode_${options.mode ?? 'open'}`,
      },
      options.supersedes ? { supersedes: options.supersedes } : {},
      true,
      randomUUID(),
      companyId,
    );
  const command = (
    action: 'cancel' | 'post' | 'reopen' | 'review' | 'start',
    recordId: string,
    expectedRevision: number,
    key = randomUUID(),
  ) =>
    fixture.invoke(
      `stock_count_${action}`,
      { recordId, expectedRevision },
      key,
    );
  const enter = (
    line: { readonly recordId: unknown; readonly revision: unknown },
    physical: string,
  ) =>
    fixture.invoke('stock_count_line_update', {
      recordId: String(line.recordId),
      expectedRevision: Number(line.revision),
      patch: { [lineField('physical_quantity')]: physical },
    });
  const found = (
    count: string,
    item: string,
    lineNumber: string,
    physical: string,
  ) =>
    fixture.create(
      'stock_count_line',
      {
        line_number: lineNumber,
        item_id: item,
        unit_id: 'EA',
        physical_quantity: physical,
        // The editor's line create values: Review replaces all three.
        expected_quantity: '0',
        counted_quantity: '0',
        variance_quantity: '0',
      },
      { session: count },
      true,
      randomUUID(),
      companyId,
    );
  return { command, create, enter, found };
}

export async function buyerPolicy(fixture: Fixture) {
  const { tenantId, environmentId, principalId } = fixture.app.runtime.identity;
  const [buyer] = (
    await fixture.pool.query<{ role_id: string }>(
      `SELECT role_id FROM platform.current_policy_roles
      WHERE tenant_id = $1 AND environment_id = $2 AND role_key = 'local-demo-full-release'`,
      [tenantId, environmentId],
    )
  ).rows;
  assert.ok(buyer);
  const role = [tenantId, environmentId, buyer.role_id];
  return {
    scope: (companyId: string) =>
      fixture.pool.query(
        `UPDATE platform.current_policy_memberships SET legal_entity_id = $5
        WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3 AND principal_id = $4`,
        [...role, principalId, companyId],
      ),
    only: (permissions: string[]) =>
      fixture.pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
        WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3
          AND permission_id <> ALL($4::text[])`,
        [...role, permissions],
      ),
    revoke: (action: string, revoked: boolean) =>
      fixture.pool.query(
        `UPDATE platform.current_policy_permission_grants
          SET revoked_at = CASE WHEN $5 THEN clock_timestamp() ELSE NULL END
        WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3 AND permission_id = $4`,
        [...role, `${ns}:permission.stock_count_${action}`, revoked],
      ),
  };
}

export const countLinesOf = (recordId: string) => ({
  parentScope: {
    relationId: `${ns}:relation.stock_count_line_session`,
    recordId,
  },
});
