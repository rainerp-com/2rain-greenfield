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
  if (!lineIds.length) return 0n;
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
  let cents = 0n;
  for (const one of creditors.values()) {
    const { rows } = await withModuleRuntimeRole(client, () =>
      client.query<{ cents: string }>(
        `SELECT coalesce(round(sum(l.${column(one.lines.entityId, one.lines.amountFieldId)})*100),0)::text AS cents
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
    cents += BigInt(rows[0]!.cents);
  }
  return cents;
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
