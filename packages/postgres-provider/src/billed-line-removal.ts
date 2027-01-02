import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import {
  BILLING_GENERATE_CAPABILITY,
  BillingPlansSchema,
  type AuthoredBillingPlan,
} from '../../canonical-model/src/billing.js';
import { billedWithin } from '../../canonical-model/src/billing-family.js';
import { lineTableOf } from './billing-members.js';
import { invoiceTypesOf } from './docgen-open-drafts.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

/**
 * SEVERAL-UNITS-1: a line that is billed with its record and is removed. What
 * of it stands on a draft invoice is taken off in the same transaction, so the
 * draft of the other lines can still be issued; one on an issued invoice is
 * not removed (`docgen-invoiced-guard.ts`).
 */
type Storage = StorageTargetPayloadV1;
const parsed = new WeakMap<object, readonly AuthoredBillingPlan[]>();
const plansOf = (surface: unknown): readonly AuthoredBillingPlan[] => {
  if (typeof surface !== 'object' || surface === null) return [];
  const { billingPlans } = surface as { readonly billingPlans?: unknown };
  if (billingPlans === undefined) return [];
  let plans = parsed.get(surface);
  if (!plans) {
    plans = BillingPlansSchema.parse(billingPlans).filter(billedWithin);
    parsed.set(surface, plans);
  }
  return plans;
};

/** The rule by which lines of this type are billed with their record. */
const ruleOf = (surface: unknown, storage: Storage, lineEntityId: string) =>
  plansOf(surface).find(
    (plan) => lineTableOf(storage, plan)?.entity.entityId === lineEntityId,
  );
/** Whether anything of this release is billed that way. */
export const billsLines = (surface: unknown): boolean =>
  plansOf(surface).length > 0;
export const isBilledLine = (
  surface: unknown,
  storage: Storage,
  entityId: string,
): boolean => ruleOf(surface, storage, entityId) !== undefined;

/** The customer link of a record that is billed with its lines. */
export const customerOfLines = (
  surface: unknown,
  storage: Storage,
  entityId: string,
): string | undefined =>
  plansOf(surface).find(
    (plan) => lineTableOf(storage, plan)?.recordEntityId === entityId,
  )?.bindings!.agreedInterval!.customerFieldId;

/** The lines of whatever invoice type a rule drafted onto when they were made. */
const draftLineTypes = (operation: unknown, storage: Storage) =>
  invoiceTypesOf(operation, '').flatMap(({ item }) => {
    const type = storage.entities.find(
      (e) => e.entityId === item.lines!.entityId,
    );
    const parent = storage.relations.find(
      (r) => r.relationId === item.lines!.relationId,
    );
    return type?.legalEntity &&
      parent &&
      parent.sourceEntityId === type.entityId &&
      parent.targetEntityId === item.entityId
      ? [{ type, parent: identifier(parent.relationColumn.physicalName) }]
      : [];
  });

/** Its lines on drafts, each with the draft; the database's own answer. */
const drafted = async (
  client: PoolClient,
  entityId: string,
  recordId: string,
  company: string,
) =>
  (
    await client.query<{ line_id: string; item_id: string }>(
      `SELECT i.line_id::text, s.item_id::text
         FROM north_star_internal.open_item_line_invoiced($1,$2) i
         JOIN platform.open_item_supplied_state(ARRAY(SELECT line_id FROM north_star_internal.open_item_line_invoiced($1,$2))) s USING (line_id)
        WHERE NOT i.issued AND s.supplier=$3 AND s.legal_entity_id=$4 ORDER BY 2,1`,
      [entityId, recordId, BILLING_GENERATE_CAPABILITY, company],
    )
  ).rows;

/**
 * Before the line is written: the record's coverage, as Generate takes it, and
 * then its lines on drafts. Their drafts are left to the caller (what this
 * returns), who takes the company in between where the press needs it: an
 * existing line, then the company, then the header (ADR-0094 point 9), as an
 * edit of such a line and a line typed beside it do.
 */
export async function holdBilledLine(
  client: PoolClient,
  payloads: { readonly surface: unknown; readonly operation: unknown },
  storage: Storage,
  scope: { readonly tenantId: string; readonly environmentId: string },
  entityId: string,
  recordId: string,
  selected?: string | null,
): Promise<() => Promise<void>> {
  const none = () => Promise.resolve();
  const plan = ruleOf(payloads.surface, storage, entityId);
  const table = plan && lineTableOf(storage, plan);
  if (!table) return none;
  const at = [scope.tenantId, scope.environmentId];
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ record: string; company: string }>(
      `SELECT ${identifier(table.parent)}::text AS record, ${identifier(table.entity.legalEntity!.column)}::text AS company
         FROM ${fulfillmentTable(table.entity)} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
           AND ($4::uuid IS NULL OR ${identifier(table.entity.legalEntity!.column)}=$4)`,
      [...at, recordId, selected ?? null],
    ),
  );
  if (!rows[0]) return none;
  if (rows.length !== 1) throw new Error('openItem.supplyTargetChanged');
  const company = rows[0].company;
  const { generateOperationId, documentEntityId } = plan.bindings!.drafts!;
  await client.query(
    'SELECT * FROM platform.billing_coverage_lock($1,$2,$3,$4)',
    [
      rows[0].company,
      table.recordEntityId,
      rows[0].record,
      generateOperationId,
    ],
  );
  const invoices = storage.entities.find(
    (e) => e.entityId === documentEntityId,
  );
  // Generate, which alone puts lines of this record on a draft or takes them
  // off, waits for the coverage; so these are all of them until the end.
  const lines = await drafted(client, entityId, recordId, company);
  if (!lines.length) return none;
  await lockedDraftLines(
    client,
    payloads.operation,
    storage,
    scope,
    company,
    lines,
  );
  return async () => {
    if (invoices)
      await withModuleRuntimeRole(client, () =>
        client.query(
          `SELECT 1 FROM ${fulfillmentTable(invoices)} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=ANY($4::uuid[])
            ORDER BY record_id FOR SHARE`,
          [...at, company, [...new Set(lines.map((row) => row.item_id))]],
        ),
      );
  };
}

// A rule may have drafted onto a different kind of invoice before it changed.
// Match each line to its actual draft in its own company before putting it away.
async function lockedDraftLines(
  client: PoolClient,
  operation: unknown,
  storage: Storage,
  scope: { readonly tenantId: string; readonly environmentId: string },
  company: string,
  lines: readonly { readonly line_id: string; readonly item_id: string }[],
) {
  const held = new Map<string, string[]>();
  const seen = new Set<string>();
  for (const { type, parent } of draftLineTypes(operation, storage)) {
    const table = fulfillmentTable(type);
    const { rows } = await withModuleRuntimeRole(client, () =>
      client.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${table}
          WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
            AND (record_id,${parent}) IN (SELECT * FROM unnest($4::uuid[], $5::uuid[]))
          ORDER BY record_id FOR NO KEY UPDATE`,
        [
          scope.tenantId,
          scope.environmentId,
          company,
          lines.map((one) => one.line_id),
          lines.map((one) => one.item_id),
        ],
      ),
    );
    if (!rows.length) continue;
    for (const { id } of rows) {
      if (seen.has(id)) throw new Error('openItem.supplyTargetChanged');
      seen.add(id);
    }
    held.set(
      table,
      rows.map((row) => row.id),
    );
  }
  if (seen.size !== lines.length)
    throw new Error('openItem.supplyTargetChanged');
  return held;
}

/** After the receipt of the removal: its lines come off their drafts and are
 * free again, under the name of the operation that removed it. */
export async function takeOffDrafts(
  client: PoolClient,
  payloads: { readonly surface: unknown; readonly operation: unknown },
  storage: Storage,
  scope: { readonly tenantId: string; readonly environmentId: string },
  entityId: string,
  recordId: string,
  company: string | undefined,
  by: { readonly operationId: string; readonly requestKey: string },
): Promise<void> {
  const plan = ruleOf(payloads.surface, storage, entityId);
  if (!plan) return;
  if (!company) throw new Error('openItem.supplyTargetChanged');
  const lines = await drafted(client, entityId, recordId, company);
  if (!lines.length) return;
  const ids = lines.map((row) => row.line_id);
  const held = await lockedDraftLines(
    client,
    payloads.operation,
    storage,
    scope,
    company,
    lines,
  );
  for (const [table, keys] of held)
    await withModuleRuntimeRole(client, () =>
      client.query(
        `UPDATE ${table} SET archived_at=clock_timestamp(), revision=revision+1
          WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=ANY($4::uuid[]) AND archived_at IS NULL`,
        [scope.tenantId, scope.environmentId, company, keys],
      ),
    );
  await client.query(
    "SELECT platform.open_item_supply_lines($1,$2,$3,'[]'::jsonb,$4::uuid[])",
    [BILLING_GENERATE_CAPABILITY, by.operationId, by.requestKey, ids],
  );
}
