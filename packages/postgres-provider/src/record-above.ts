/**
 * SECTIONS-ONE-BILL-1: the record above another one, that it belongs to, as a
 * section belongs to its job. The owner's design says so, never a name
 * (`belongingLinks`). BILLED-STANDS-1 walks the same links downwards.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { CompiledKeptRecords } from '../../canonical-model/src/kept-records.js';
import type { CompiledMoveCondition } from '../../canonical-model/src/move-condition.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { invoiceTypesOf } from './docgen-open-drafts.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';

type View = Pick<RequestRuntimeView, 'projections'>;

/** One link by which a record belongs to another. */
export interface BelongingLink {
  readonly relationId: string;
  /** The record that belongs to the other one, which holds the link. */
  readonly entityId: string;
  readonly aboveEntityId: string;
}

/**
 * The one answer to "what belongs to a record", for a draft that sections
 * share (upwards) and for the bills that hold a record (`billed-stands.ts`,
 * downwards): the links of which an action of the record above needs at least
 * one, those a press of it makes something for each of, and those kept as
 * agreed with it. A rule that is content with none
 * ("every job is closed, or there is none") says when that record is free, not
 * that the work is a part of it: two jobs on one machine are two jobs. Nor does
 * anything belong to the customer that bills are made out to.
 */
export function belongingLinks(
  view: View,
  storage: Pick<StorageTargetPayloadV1, 'relations'>,
): readonly BelongingLink[] {
  const named = new Set<string>();
  for (const { effect } of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const { conditions, keeps } = effect as {
      readonly conditions?: readonly CompiledMoveCondition[];
      readonly keeps?: CompiledKeptRecords;
    };
    for (const one of conditions ?? [])
      if (
        one.kind === 'linkedHereIn' &&
        // A record one line names does not belong to it.
        !one.throughLines &&
        one.otherwise === 'refuse' &&
        one.whenNone !== 'allow'
      )
        named.add(one.relationId);
    for (const rule of keeps?.whileLinked ?? []) named.add(rule.relationId);
  }
  const { documentGenerations } = view.projections.surface.payload as {
    readonly documentGenerations?: readonly {
      readonly target?: {
        readonly perLinked?: { readonly relationId?: string };
      };
    }[];
  };
  for (const { target } of documentGenerations ?? [])
    if (target?.perLinked?.relationId) named.add(target.perLinked.relationId);
  const customers = new Set(
    invoiceTypesOf(view.projections.operation.payload, '').map(
      ({ item }) =>
        storage.relations.find(
          (r) => r.relationId === item.counterpartyRelationId,
        )?.targetEntityId,
    ),
  );
  return storage.relations
    .filter(
      (one) =>
        named.has(one.relationId) &&
        one.sourceEntityId !== one.targetEntityId &&
        !customers.has(one.targetEntityId),
    )
    .map((one) => ({
      relationId: one.relationId,
      entityId: one.sourceEntityId,
      aboveEntityId: one.targetEntityId,
    }))
    .sort((a, b) => (a.relationId < b.relationId ? -1 : 1));
}

/**
 * By record: what it belongs to, as one text that is equal for two records
 * exactly when they belong to the same; none for a record that belongs to
 * nothing. `not` is the link to the customer, which is no record above. Under
 * the module role.
 */
export async function recordsAbove(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: View,
  scope: { readonly tenantId: string; readonly environmentId: string },
  entityId: string,
  recordIds: readonly string[],
  not?: string,
): Promise<ReadonlyMap<string, string>> {
  const entity = storage.entities.find((e) => e.entityId === entityId);
  const links = belongingLinks(view, storage)
    .filter((one) => one.entityId === entityId && one.relationId !== not)
    .map((one) => one.relationId);
  if (!entity || !links.length || !recordIds.length) return new Map();
  const cells = links.map((id) => {
    const relation = storage.relations.find((r) => r.relationId === id)!;
    return `${identifier(relation.relationColumn.physicalName)}::text`;
  });
  const { rows } = await client.query<{ id: string; above: string[] }>(
    `SELECT record_id::text AS id,
            ARRAY(SELECT x FROM unnest(ARRAY[${cells.join(',')}]) x WHERE x IS NOT NULL ORDER BY x) AS above
       FROM ${fulfillmentTable(entity)}
      WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])`,
    [scope.tenantId, scope.environmentId, [...recordIds]],
  );
  return new Map(
    rows.flatMap(({ id, above }) =>
      above.length ? [[id, JSON.stringify(above)] as const] : [],
    ),
  );
}
