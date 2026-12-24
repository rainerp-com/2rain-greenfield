/**
 * COMPANY-RULES-1 (design note, 4): the record a rule's step made at an earlier
 * press, and that still stands. Read only; apart from the file that runs a rule,
 * which reaches no database.
 */
import type { PoolClient } from 'pg';

import { documentGenerationSchemas } from '../../canonical-model/src/document-generation.js';
import type { CompiledLinkedStep } from '../../canonical-model/src/linked-step.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';

/** A record the button of a rule's step made of this record, and that stands. */
export interface StandingRaised {
  readonly entityId: string;
  readonly recordId: string;
  readonly revision: number;
  readonly copies: readonly { readonly from: string; readonly to: string }[];
}

/**
 * The once-store's answer for one record, as `docgen-capability-executor.ts`
 * reads it: the record this button's type was raised into and that is not
 * archived. `share` holds it as it is until the press is done.
 */
export async function raisedStanding(
  client: PoolClient,
  storage: Parameters<typeof tableOf>[0],
  surfacePayload: unknown,
  step: Pick<CompiledLinkedStep, 'operationId'>,
  source: { readonly recordId: string; readonly company: string },
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
  share = false,
): Promise<StandingRaised | null> {
  const target = documentGenerationSchemas(CanonicalIdSchema)
    .documentGenerations.parse(
      (surfacePayload as { documentGenerations?: unknown }).documentGenerations,
    )
    ?.find(({ operationId }) => operationId === step.operationId)?.target;
  if (target?.kind !== 'create') return null;
  const { rows } = await client.query<{ id: string }>(
    `SELECT target_record_id::text AS id FROM platform.docgen_raised_for($1,$2)
      WHERE target_entity_id = $3 AND source_line_id IS NULL`,
    [source.company, source.recordId, target.entityId],
  );
  if (!rows.length) return null;
  const { table, revision } = tableOf(storage, target.entityId);
  const live = await withModuleRole(() =>
    client.query<{ id: string; revision: string }>(
      `SELECT record_id::text AS id, ${revision}::text AS revision FROM ${table}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND record_id = ANY($1::uuid[]) AND archived_at IS NULL
        ORDER BY record_id LIMIT 1${share ? ' FOR SHARE' : ''}`,
      [rows.map(({ id }) => id)],
    ),
  );
  const [found] = live.rows;
  return found
    ? {
        entityId: target.entityId,
        recordId: found.id,
        revision: Number(found.revision),
        copies: target.header.map(({ from, to }) => ({
          from: String(from),
          to: String(to),
        })),
      }
    : null;
}

const NAME = /^[a-z_][a-z0-9_]{0,62}$/u;
function tableOf(
  storage: {
    readonly entities: readonly {
      readonly entityId: string;
      readonly physicalTableName: string;
      readonly optimisticRevision: { readonly column: string };
    }[];
  },
  entityId: string,
) {
  const entity = storage.entities.find((one) => one.entityId === entityId);
  if (
    !entity ||
    !NAME.test(entity.physicalTableName) ||
    !NAME.test(entity.optimisticRevision.column)
  )
    throw new TypeError(`no storage for ${entityId}`);
  return {
    table: `north_star_module."${entity.physicalTableName}"`,
    revision: `"${entity.optimisticRevision.column}"`,
  };
}
