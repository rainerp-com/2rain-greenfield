import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import type { OpenItemTypeBinding } from '../../canonical-model/src/open-item.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as quoted,
} from './fulfillment.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';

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
/** The issued credit notes that take some invoice lines back. */
async function notesOn(
  client: PoolClient,
  { storage, operations, scope }: CreditReads,
  invoiceEntityId: string,
  lineIds: readonly string[],
) {
  const notes: { noteId: string; cents: bigint; creditor: Creditor }[] = [];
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
      client.query<{ note: string; cents: string }>(
        `SELECT h.record_id::text AS note, round(sum(l.${column(one.lines.entityId, one.lines.amountFieldId)})*100)::text AS cents
           FROM ${fulfillmentTable(entity(one.entityId))} h JOIN ${fulfillmentTable(entity(one.lines.entityId))} l
             ON (l.tenant_id,l.environment_id,l.${link(one.lines.relationId)})=(h.tenant_id,h.environment_id,h.record_id)
          WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${quoted(entity(one.entityId).legalEntity!.column)}=$3
            AND l.${link(one.lineRelationId)}=ANY($4::uuid[]) AND h.${column(one.entityId, one.stateFieldId)}=ANY($5)
            AND h.archived_at IS NULL AND l.archived_at IS NULL
          GROUP BY h.record_id`,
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
        noteId: row.note,
        cents: BigInt(row.cents ?? 0),
        creditor: one,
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
  const notes = await notesOn(
    client,
    { storage, operations, scope },
    invoiceEntityId,
    lineIds,
  );
  return notes.reduce((sum, { cents }) => sum + cents, 0n);
}

export interface DatedCredit {
  readonly cents: bigint;
  /** When it was issued. */
  readonly at: string;
}
/** HIRE-CORRECT-1: the same, each with when it was issued, by its own change
 * documents. One that does not say it counts from the beginning. */
export async function creditNotesOnLines(
  client: PoolClient,
  reads: CreditReads,
  invoiceEntityId: string,
  lineIds: readonly string[],
): Promise<readonly DatedCredit[]> {
  const notes = await notesOn(client, reads, invoiceEntityId, lineIds);
  const at = new Map<string, string>();
  for (const { entityId, stateFieldId, live } of new Set(
    notes.map(({ creditor }) => creditor),
  )) {
    const { rows } = await client.query<{ id: string; at: Date }>(
      `SELECT d.record_id AS id, min(d.recorded_at) AS at
         FROM platform.trust_business_change_documents d
        WHERE (d.tenant_id,d.environment_id)=($1,$2) AND d.record_type=$3 AND d.record_id=ANY($4::text[])
          AND d.invocation_outcome='SUCCEEDED' AND EXISTS (SELECT FROM jsonb_array_elements(d.changes) c
            WHERE c->>'fieldId'=$5 AND c#>>'{newState,value}'=ANY($6::text[]))
        GROUP BY d.record_id`,
      [
        reads.scope.tenantId,
        reads.scope.environmentId,
        entityId,
        notes.map(({ noteId }) => noteId),
        auditFieldId(stateFieldId),
        live,
      ],
    );
    for (const row of rows) at.set(row.id, row.at.toISOString());
  }
  return notes.map(({ noteId, cents }) => ({
    cents,
    at: at.get(noteId) ?? new Date(0).toISOString(),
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
