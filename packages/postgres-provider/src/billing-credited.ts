import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import type { OpenItemTypeBinding } from '../../canonical-model/src/open-item.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as quoted,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

type Creditor = NonNullable<
  OpenItemTypeBinding['credits']
>['creditors'][number];

/**
 * BATCH-258 (CREDIT-PART-1 beside BILL-AT-CAP-1): what issued credit notes took
 * back of some invoice lines, in cents. A credit names the line it takes back
 * and stands from its issue until it is voided; what limits it stays the
 * database's own count (0241).
 */
export async function creditedOnLines(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  operations: unknown,
  scope: {
    readonly tenantId: string;
    readonly environmentId: string;
    readonly company: string;
  },
  invoiceEntityId: string,
  lineIds: readonly string[],
): Promise<bigint> {
  const each = await creditsOfLines(
    client,
    storage,
    operations,
    scope,
    invoiceEntityId,
    lineIds,
  );
  return each.reduce((sum, credit) => sum + credit.cents, 0n);
}

/** The same, credit line by credit line. */
export async function creditsOfLines(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  operations: unknown,
  scope: {
    readonly tenantId: string;
    readonly environmentId: string;
    readonly company: string;
  },
  invoiceEntityId: string,
  lineIds: readonly string[],
): Promise<
  readonly {
    readonly creditLineId: string;
    readonly invoiceLineId: string;
    readonly cents: bigint;
  }[]
> {
  if (!lineIds.length) return [];
  const creditors = new Map<string, Creditor>();
  for (const operation of operations as readonly {
    readonly openItem?: {
      readonly item?: { readonly credits?: OpenItemTypeBinding['credits'] };
    };
  }[]) {
    const credits = operation.openItem?.item?.credits;
    if (credits?.invoice.entityId === invoiceEntityId)
      for (const one of credits.creditors) creditors.set(one.entityId, one);
  }
  const missing = () => new Error('A credit note has no storage');
  const entity = (id: string) => {
    const found = storage.entities.find((e) => e.entityId === id);
    if (!found?.legalEntity) throw missing();
    return found;
  };
  const column = (id: string, field: string) => {
    const found = entity(id).columns.find((c) => c.canonicalFieldId === field);
    if (!found) throw missing();
    return quoted(found.physicalName);
  };
  const link = (id: string) => {
    const found = storage.relations.find((r) => r.relationId === id);
    if (!found) throw missing();
    return quoted(found.relationColumn.physicalName);
  };
  const found: {
    creditLineId: string;
    invoiceLineId: string;
    cents: bigint;
  }[] = [];
  for (const one of creditors.values()) {
    const { rows } = await withModuleRuntimeRole(client, () =>
      client.query<{ id: string; line: string; cents: string }>(
        `SELECT l.record_id::text AS id, l.${link(one.lineRelationId)}::text AS line,
                coalesce(round(l.${column(one.lines.entityId, one.lines.amountFieldId)}*100),0)::text AS cents
           FROM ${fulfillmentTable(entity(one.entityId))} h JOIN ${fulfillmentTable(entity(one.lines.entityId))} l
             ON (l.tenant_id,l.environment_id,l.${link(one.lines.relationId)})=(h.tenant_id,h.environment_id,h.record_id)
          WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${quoted(entity(one.entityId).legalEntity!.column)}=$3
            AND l.${link(one.lineRelationId)}=ANY($4::uuid[]) AND h.${column(one.entityId, one.stateFieldId)}=ANY($5)
            AND h.archived_at IS NULL AND l.archived_at IS NULL`,
        [
          scope.tenantId,
          scope.environmentId,
          scope.company,
          [...lineIds],
          one.live,
        ],
      ),
    );
    for (const row of rows)
      found.push({
        creditLineId: row.id,
        invoiceLineId: row.line,
        cents: BigInt(row.cents),
      });
  }
  return found;
}

/** CREDIT-AHEAD-1: the supplied key of one credit line for time not used:
 * record first, so a record's own are one prefix; then the invoice line and
 * how many such credits it had, so two presses never write the same twice. */
export const unusedTimeKey = (
  entityId: string,
  recordId: string,
  ...line: readonly [] | readonly [invoiceLineId: string, count: number]
) => JSON.stringify(['$unused', entityId, recordId, ...line]);

/** The credit lines the button for time not used made for one record, not
 * voided: those issued, and those that stand on a draft or stood on one that
 * was removed. */
export async function unusedTimeCreditLines(
  client: PoolClient,
  company: string,
  entityId: string,
  recordId: string,
): Promise<
  readonly {
    readonly creditLineId: string;
    readonly invoiceLineId: string;
    readonly count: number;
    readonly issued: boolean;
  }[]
> {
  const { rows } = await client.query<{
    credit_line: string;
    invoice_line: string;
    count: number;
    issued: boolean;
  }>(
    `SELECT s.line_id::text AS credit_line, s.supply_key::jsonb->>3 AS invoice_line,
            (s.supply_key::jsonb->>4)::int AS count, s.issued
       FROM platform.open_item_supplied_by_key_prefix($1,$2,$3) s WHERE NOT s.released`,
    [
      DOCGEN_CAPABILITY,
      company,
      `${unusedTimeKey(entityId, recordId).slice(0, -1)},`,
    ],
  );
  return rows.map((row) => ({
    creditLineId: row.credit_line,
    invoiceLineId: row.invoice_line,
    count: row.count,
    issued: row.issued,
  }));
}

/** PAUSE-RENT-1: the same while time goes on. Later bills take off the running
 * time themselves; `credited` is what was given back of the rest (`ended`). */
export function endedStillTooMuch<
  Over extends { readonly cents: string; readonly ended?: string },
>(over: Over, credited: bigint): Over | null {
  const ended = BigInt(over.ended ?? '0');
  const left = credited < ended ? ended - credited : 0n;
  const cents = BigInt(over.cents) - ended + left;
  return cents > 0n
    ? { ...over, cents: String(cents), ended: String(left) }
    : null;
}

/** What is still too much once credits were given; null when they cover it. */
export function stillTooMuch<
  Over extends { readonly cents: string; readonly goesOn: boolean },
>(over: Over, credited: bigint): Over | null {
  const left = BigInt(over.cents) - credited;
  return left > 0n ? { ...over, cents: String(left) } : null;
}
