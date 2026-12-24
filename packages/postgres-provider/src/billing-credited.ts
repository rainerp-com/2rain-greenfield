import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import type { OpenItemTypeBinding } from '../../canonical-model/src/open-item.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as quoted,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

type Creditor = NonNullable<
  OpenItemTypeBinding['credits']
>['creditors'][number];

/** What a read of credit notes goes by. */
export interface CreditReads {
  readonly storage: StorageTargetPayloadV1;
  readonly operations: unknown;
  readonly scope: {
    readonly tenantId: string;
    readonly environmentId: string;
    readonly company: string;
  };
}
/** The issued credit lines that take some invoice lines back, each with the
 * number of its note. */
export async function creditLinesOn(
  client: PoolClient,
  { storage, operations, scope }: CreditReads,
  invoiceEntityId: string,
  lineIds: readonly string[],
) {
  const notes: { number: string; lineId: string; cents: bigint }[] = [];
  if (!lineIds.length) return notes;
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
  for (const one of creditors.values()) {
    const { rows } = await withModuleRuntimeRole(client, () =>
      client.query<{ number: string | null; line: string; cents: string }>(
        `SELECT h.${column(one.entityId, one.numberFieldId)}::text AS number, l.${link(one.lineRelationId)}::text AS line,
                coalesce(round(l.${column(one.lines.entityId, one.lines.amountFieldId)}*100),0)::text AS cents
           FROM ${fulfillmentTable(entity(one.entityId))} h JOIN ${fulfillmentTable(entity(one.lines.entityId))} l
             ON (l.tenant_id,l.environment_id,l.${link(one.lines.relationId)})=(h.tenant_id,h.environment_id,h.record_id)
          WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${quoted(entity(one.entityId).legalEntity!.column)}=$3
            AND l.${link(one.lineRelationId)}=ANY($4::uuid[]) AND h.${column(one.entityId, one.stateFieldId)}=ANY($5)
            AND h.archived_at IS NULL AND l.archived_at IS NULL ORDER BY 1,2`,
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
      notes.push({
        number: row.number ?? 'A credit note',
        lineId: row.line,
        cents: BigInt(row.cents),
      });
  }
  return notes;
}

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
  scope: CreditReads['scope'],
  invoiceEntityId: string,
  lineIds: readonly string[],
): Promise<bigint> {
  const notes = await creditLinesOn(
    client,
    { storage, operations, scope },
    invoiceEntityId,
    lineIds,
  );
  return notes.reduce((sum, { cents }) => sum + cents, 0n);
}

/** HIRE-CORRECT-1: what of other credit notes was used on some invoices. They
 * name no line, so nobody can tell what of an invoice they were for. */
export async function looseCreditsOn(
  client: PoolClient,
  { storage, operations, scope }: CreditReads,
  invoiceEntityId: string,
  invoiceIds: readonly string[],
): Promise<readonly { readonly number: string; readonly cents: string }[]> {
  const bindings = (
    operations as readonly {
      readonly openItem?: {
        readonly item?: { readonly credits?: OpenItemTypeBinding['credits'] };
      };
    }[]
  ).flatMap(({ openItem }) =>
    openItem?.item?.credits?.invoice.entityId === invoiceEntityId
      ? [openItem.item.credits]
      : [],
  );
  const byLine = new Set(
    bindings.flatMap(({ creditors }) => creditors.map((one) => one.entityId)),
  );
  const uses = new Map(
    bindings.flatMap((one) =>
      one.uses
        .filter(({ credit }) => !byLine.has(credit.entityId))
        .map((use) => [use.application.entityId, use] as const),
    ),
  );
  const missing = () => new Error('A credit note has no storage');
  const entity = (id: string) =>
    storage.entities.find((e) => e.entityId === id) ?? missingEntity();
  const missingEntity = (): never => {
    throw missing();
  };
  const column = (id: string, field: string) =>
    quoted(
      (
        entity(id).columns.find((c) => c.canonicalFieldId === field) ??
        missingEntity()
      ).physicalName,
    );
  const link = (id: string) =>
    quoted(
      (storage.relations.find((r) => r.relationId === id) ?? missingEntity())
        .relationColumn.physicalName,
    );
  const found: { number: string; cents: string }[] = [];
  for (const { application, credit } of uses.values()) {
    const { rows } = await withModuleRuntimeRole(client, () =>
      client.query<{ number: string | null; cents: string }>(
        `SELECT c.${column(credit.entityId, credit.numberFieldId)}::text AS number, round(sum(a.${column(application.entityId, application.amountFieldId)})*100)::text AS cents
           FROM ${fulfillmentTable(entity(application.entityId))} a JOIN ${fulfillmentTable(entity(credit.entityId))} c
             ON (c.tenant_id,c.environment_id,c.record_id)=(a.tenant_id,a.environment_id,a.${link(application.sourceRelationId)})
          WHERE a.tenant_id=$1 AND a.environment_id=$2 AND c.${quoted((entity(credit.entityId).legalEntity ?? missingEntity()).column)}=$3
            AND a.${link(application.targetRelationId)}=ANY($4::uuid[]) AND a.archived_at IS NULL
          GROUP BY 1 ORDER BY 1`,
        [scope.tenantId, scope.environmentId, scope.company, [...invoiceIds]],
      ),
    );
    for (const row of rows)
      found.push({ number: row.number ?? 'A credit note', cents: row.cents });
  }
  return found;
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
