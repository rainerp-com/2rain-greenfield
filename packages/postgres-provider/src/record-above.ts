/**
 * SECTIONS-ONE-BILL-1: the record above another one, that it belongs to, as a
 * section belongs to its job. The owner's design says so, never a name: the
 * record above has an action that waits for the records that link to it, or a
 * press that makes something for each of them, or they are kept as agreed with
 * it. A customer, a machine or a place that a record merely names is none.
 * (BILLED-STANDS-1 walks the same links downwards.)
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { CompiledKeptRecords } from '../../canonical-model/src/kept-records.js';
import type { CompiledMoveCondition } from '../../canonical-model/src/move-condition.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';

type View = Pick<RequestRuntimeView, 'projections'>;

/** The links of this record type to the record it belongs to. */
export function linksAbove(
  view: View,
  storage: Pick<StorageTargetPayloadV1, 'relations'>,
  entityId: string,
): readonly string[] {
  const named = new Set<string>();
  for (const { effect } of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const { conditions, keeps } = effect as {
      readonly conditions?: readonly CompiledMoveCondition[];
      readonly keeps?: CompiledKeptRecords;
    };
    for (const one of conditions ?? [])
      if (one.kind === 'linkedHereIn') named.add(one.relationId);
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
  return storage.relations
    .filter(
      (one) =>
        named.has(one.relationId) &&
        one.sourceEntityId === entityId &&
        one.targetEntityId !== entityId,
    )
    .map((one) => one.relationId)
    .sort();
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
  const links = linksAbove(view, storage, entityId).filter((id) => id !== not);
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
