import type { PoolClient } from 'pg';

import type { StorageAsked } from '../../compiler/src/storage.js';
import { refuseUnasked } from './musts-asked.js';
import { askMadeOfParts } from './part-ask.js';

/**
 * ADR-0073 A1, owner ruling 2026-11-21. A governed writer names every
 * company-owned record it inserts, so a `recordCreated` subscription on that
 * record type never misses one, including each line a single command creates.
 * The occurrence is recorded only while the trust service or the posting
 * kernel holds the transaction's creation action, and that writer's own outbox
 * row seals it to the committed event. The company comes from the stored row.
 *
 * Every insert into a managed table is listed in
 * `test/architecture/record-creation-writers.test.ts`; a new one fails there
 * until it calls this or states why its rows are not record creations.
 */
export async function recordCreations(
  client: PoolClient,
  entity: {
    readonly entityId: string;
    readonly physicalTableName: string;
    readonly legalEntity?: unknown;
    readonly recordIdentity?: { readonly column: string };
    readonly asksNew?: readonly StorageAsked[];
  },
  company: string,
  recordIds: readonly string[],
): Promise<void> {
  if (recordIds.length === 0) return;
  // Asked of a type that every company shares, too: nothing waits for it.
  if (entity.asksNew?.length)
    await refuseUnasked(client, entity, recordIds, company);
  if (!entity.legalEntity) return;
  // PARTS-2: made by whichever press, line fill, step or rule.
  await askMadeOfParts(client, entity.entityId, company);
  // The function refuses outside a governed write or after the seal, and
  // when a named record is not stored in this company: never a silent 0.
  await client.query(
    'SELECT north_star_internal.record_creations($1, $2, $3, $4::uuid, $5::uuid[])',
    [
      entity.physicalTableName,
      entity.recordIdentity?.column ?? 'record_id',
      entity.entityId,
      company,
      recordIds,
    ],
  );
}

/**
 * ADR-0073 A1 recordTransitioned, owner ruling O1 (2026-11-27). The generic
 * transition writer names each move it makes, after its UPDATE and inside its
 * governed write, so a `recordTransitioned` subscription never misses one. The
 * company is the one the UPDATE wrote (RETURNING); the definer re-reads the
 * stored row in that company and requires it to be in `toStateId` (B2). The
 * from-state is the compiled constant the UPDATE pinned in its WHERE (B3).
 *
 * The open-item writer supplies its locked pre-image and returned state at
 * the tail of the command. The admitted writers are listed in
 * `test/architecture/record-state-writers.test.ts`.
 */
export async function recordTransitions(
  client: PoolClient,
  entity: {
    readonly entityId: string;
    readonly physicalTableName: string;
    readonly legalEntity?: unknown;
    readonly recordIdentity?: { readonly column: string };
  },
  stateColumn: string,
  company: string,
  recordId: string,
  fromStateId: string,
  toStateId: string,
): Promise<void> {
  if (!entity.legalEntity) return;
  await client.query(
    'SELECT north_star_internal.record_transitions($1, $2, $3, $4, $5::uuid, $6::uuid, $7, $8)',
    [
      entity.physicalTableName,
      entity.recordIdentity?.column ?? 'record_id',
      stateColumn,
      entity.entityId,
      company,
      recordId,
      fromStateId,
      toStateId,
    ],
  );
}
