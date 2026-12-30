/**
 * OUTSIDE-1-A1: a "when" that is never so switches a rule off, and nobody sees
 * it. So whoever writes or reviews one reads of how many of the last records it
 * would have been asked, counted at that moment by the reader the action itself
 * uses. It is told beside the change and is no part of what is signed.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { compiledAskedWhen } from '../../canonical-model/src/asked-when.js';
import { rows } from '../../canonical-model/src/record-fact.js';
import type { CustomizationPatch } from '../../customization/src/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { recordsAsked } from './asked-when-read.js';
import {
  totalsOf,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';

/** The records looked at: those that changed last. */
const LAST = 100;
/** How far back it looks for them, past those that are archived or gone. */
const LOOKED_THROUGH = 1_000;

export async function askedOfLastSentence(
  client: PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
  live: {
    readonly releaseId: string;
    readonly definition: unknown;
    readonly storage: StorageTargetPayloadV1;
    /** The live queries, by which a total is worked out. */
    readonly view: Pick<RequestRuntimeView, 'projections'>;
  },
  patch: CustomizationPatch,
): Promise<string | null> {
  if (patch.kind !== 'guardMove' || !patch.askedWhen) return null;
  const { entity: entityId, askedWhen } = patch;
  const entity = live.storage.entities.find((one) => one.entityId === entityId);
  const asked = compiledAskedWhen(live.definition, entityId, askedWhen);
  // A field or a type of this very change holds nothing yet.
  if (!entity || 'rule' in asked) return null;
  const label = String(
    rows(live.definition, 'entities').find((one) => one.entityId === entityId)
      ?.label ?? 'Records',
  );
  const { rows: last } = await client.query<{ id: string }>(
    `SELECT record_id AS id FROM platform.trust_business_change_documents
      WHERE tenant_id = $1 AND environment_id = $2 AND record_type = $3
        AND invocation_outcome = 'SUCCEEDED'
      GROUP BY record_id ORDER BY max(stored_order) DESC LIMIT $4`,
    [scope.tenantId, scope.environmentId, entityId, LOOKED_THROUGH],
  );
  const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
  const { legalEntity } = entity;
  return withModuleRuntimeRole(client, async () => {
    const { rows: there } = await client.query<{
      id: string;
      company: string | null;
    }>(
      `SELECT ${quoted(entity.recordIdentity.column)}::text AS id,
              ${legalEntity ? `${quoted(legalEntity.column)}::text` : 'NULL::text'} AS company
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${quoted(entity.archive.archivedAtColumn)} IS NULL
          AND ${quoted(entity.recordIdentity.column)}::text = ANY($1::text[])
        ORDER BY array_position($1::text[], ${quoted(entity.recordIdentity.column)}::text)
        LIMIT ${String(LAST)}`,
      [last.map(({ id }) => id.toLowerCase())],
    );
    if (!there.length)
      return `There is no ${label} record yet, so nobody can say how often this would be asked.`;
    let found = 0;
    for (const company of new Set(there.map((one) => one.company))) {
      const [of] = await recordsAsked(
        client,
        live.storage,
        { entityId, company, releaseId: live.releaseId },
        there.flatMap((one) => (one.company === company ? [one.id] : [])),
        [asked],
        totalsOf(
          client,
          live.storage,
          live.view as RequestRuntimeView,
          entityId,
          company,
        ),
      );
      found += of!.size;
    }
    const many =
      there.length === 1 ? 'the one' : `the last ${String(there.length)}`;
    return `Of ${many} ${label} that changed last, it would be asked of ${String(found)} as they are now.${
      found === 0
        ? ' As it is written, it would have stopped nobody. Look whether that is meant.'
        : found === there.length
          ? ' That is every one of them.'
          : ''
    }`;
  });
}
