/**
 * COMPANY-RULES-1 (design note, 4): the record a rule's step made at an earlier
 * press, and that still stands. Read only; apart from the file that runs a rule,
 * which reaches no database.
 */
import type { PoolClient } from 'pg';

import {
  documentGenerationSchemas,
  raisedTable,
} from '../../canonical-model/src/document-generation.js';
import type { CompiledLinkedStep } from '../../canonical-model/src/linked-step.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import { raisedAgainst } from './docgen-per-linked.js';

/** A record the button of a rule's step made of this record, and that stands. */
export interface StandingRaised {
  readonly entityId: string;
  readonly recordId: string;
  readonly revision: number;
  readonly copies: readonly { readonly from: string; readonly to: string }[];
}

/**
 * The once-store's answer for one record, by the store's own rule (0274), as
 * the button itself asks it: what stands in the way of one more made from the
 * line table this button copies. A record another button made from its own line
 * table does not. `share` holds the answer as it is until the press is done.
 *
 * BATCH-267: when the rule does not ask for the step (`asked` false), a person
 * is told to look at the record that stands, so only one this button made may be
 * named. The store does not say which button made a record: where another
 * button's record would answer for this one too, nothing is named.
 */
export async function raisedStanding(
  client: PoolClient,
  storage: Parameters<typeof tableOf>[0],
  surfacePayload: unknown,
  step: Pick<CompiledLinkedStep, 'operationId'>,
  source: { readonly recordId: string; readonly company: string },
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
  { asked = true, share = false } = {},
): Promise<StandingRaised | null> {
  const buttons =
    documentGenerationSchemas(CanonicalIdSchema).documentGenerations.parse(
      (surfacePayload as { documentGenerations?: unknown }).documentGenerations,
    ) ?? [];
  const button = buttons.find(
    ({ operationId }) => operationId === step.operationId,
  );
  const target = button?.target;
  if (!button || target?.kind !== 'create') return null;
  const sourceTable = raisedTable(button);
  if (
    !asked &&
    !target.mark &&
    buttons.some(
      ({ operationId, sourceEntityId, target: other }) =>
        operationId !== button.operationId &&
        other.kind === 'create' &&
        other.entityId === target.entityId &&
        (other.perLinked !== undefined ||
          (sourceEntityId === button.sourceEntityId &&
            other.perLine === undefined &&
            (!sourceTable || !other.lines)) ||
          (sourceEntityId === button.sourceEntityId &&
            other.lines?.fromRelationId === sourceTable)),
    )
  )
    return null;
  const rows = await raisedAgainst(client, [
    {
      legalEntityId: source.company,
      sourceEntityId: button.sourceEntityId,
      sourceRecordId: source.recordId,
      sourceLineId: null,
      targetEntityId: target.entityId,
      operationId: button.operationId,
      sourceTable,
    },
  ]);
  if (!rows.length) return null;
  const { table, revision } = tableOf(storage, target.entityId);
  const live = await withModuleRole(() =>
    client.query<{ id: string; revision: string }>(
      `SELECT record_id::text AS id, ${revision}::text AS revision FROM ${table}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND record_id = ANY($1::uuid[]) AND archived_at IS NULL
        ORDER BY record_id LIMIT 1${share ? ' FOR SHARE' : ''}`,
      [rows.map((row) => row.target)],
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
