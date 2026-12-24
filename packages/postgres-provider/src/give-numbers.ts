import type { Pool, PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  parsePinnedOperationCatalog,
  type RegisteredOperationAssignedField,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import { runNumbering } from './active-numbering.js';
import { uuidV5 } from './linked-step-runner.js';
import {
  ModuleRuntimeInterpreterError,
  nextNumberNow,
  numberText,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { withTrustedRequestTransaction } from './request-context.js';

/**
 * NUMBER-OWN-1: "Give numbers to the records without one". A person who may
 * edit the records of a type presses it; each record is saved by the type's
 * own update, in a transaction of its own, oldest first, so the right, the
 * stage, an approval and the checks of the type hold and its history says who
 * gave the number. What one press does not reach the next one does: a record
 * that has a number is never asked again, and a refused save uses none up.
 */
export const NUMBERS_PER_PRESS = 200;

/** Where the next press goes on: after the last record this one tried. */
export interface NumberingPlace {
  readonly made: string;
  readonly recordId: string;
}
export interface NumberingOfferNow {
  readonly typeLabel: string;
  /** Live records of the company without a number. */
  readonly count: number;
  readonly first: string;
  readonly last: string;
}
export type LeftOutReason = 'stage' | 'approval' | 'changed' | 'refused';
export interface NumberingDone {
  readonly given: number;
  readonly first: string | null;
  readonly last: string | null;
  readonly leftOut: Readonly<Partial<Record<LeftOutReason, number>>>;
  /** Absent when every record was tried. */
  readonly next?: NumberingPlace;
}
export interface RecordNumberingGateway {
  /** Null where nothing is to be numbered, or the type is not. Whoever may
   * not edit these records is told so before anything is counted. */
  offer(
    view: RequestRuntimeView,
    entityId: string,
    company: string | null,
  ): Promise<NumberingOfferNow | 'notAllowed' | null>;
  give(
    view: RequestRuntimeView,
    ask: {
      readonly entityId: string;
      readonly company: string | null;
      readonly requestKey: string;
      readonly after?: NumberingPlace;
    },
  ): Promise<NumberingDone | 'notAllowed' | 'unavailable'>;
}

type Entity = StorageTargetPayloadV1['entities'][number];
const quoted = (name: string) => `"${name.replace(/"/gu, '""')}"`;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

const reasonOf = (error: unknown): LeftOutReason | null => {
  for (let e: unknown = error, depth = 0; e && depth < 4; depth += 1) {
    if (e instanceof ModuleRuntimeInterpreterError)
      return e.code === 'MODULE_REVISION_CONFLICT'
        ? 'changed'
        : e.code === 'MODULE_OPERATION_PRECONDITION_REFUSED' ||
            e.code === 'MODULE_RECORD_KEPT'
          ? 'stage'
          : 'refused';
    e = (e as { cause?: unknown }).cause;
  }
  return null;
};

export function createRecordNumberingGateway(options: {
  readonly pool: Pool;
  readonly operationGateway: SemanticOperationGateway;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly release: (releaseId: string) => Promise<{
    readonly storage: StorageTargetPayloadV1;
    readonly definition: unknown;
  }>;
}): RecordNumberingGateway {
  const { pool, operationGateway, mediation } = options;

  /**
   * The type, and two companies that are not the same question: `company`, whose
   * records are listed and whose right is asked (null for a shared type), and
   * `series`, whose numbers are counted (null where one series counts all).
   */
  const typeOf = async (
    view: RequestRuntimeView,
    entityId: string,
    asked: string | null,
  ) => {
    const catalog = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const operation = (kind: 'createRecordEffect' | 'updateRecordEffect') =>
      catalog.find(
        (op) =>
          op.lifecycle === 'active' &&
          op.effect.kind === kind &&
          op.effect.entity.targetId === entityId,
      );
    const field = operation(
      'createRecordEffect',
    )?.inputContract?.assignedFields?.find((one) => one.earlier === 'inOrder');
    const update = operation('updateRecordEffect');
    // Asked of the catalog alone: a type that is not numbered reads nothing.
    if (!field || !update) return null;
    const { storage, definition } = await options.release(
      view.release.releaseId,
    );
    const entity = storage.entities.find((one) => one.entityId === entityId);
    if (!entity) return null;
    const company = entity.legalEntity ? asked : null;
    if (entity.legalEntity && !UUID.test(company ?? '')) return null;
    const series = field.scope === 'legalEntity' ? company : null;
    const label = (
      definition as { entities: readonly { entityId: string; label: string }[] }
    ).entities.find((one) => one.entityId === entityId)!.label;
    return { field, update, entity, label, company, series };
  };

  const read = <T>(
    view: RequestRuntimeView,
    run: (client: PoolClient) => Promise<T>,
  ) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      run,
      'read committed',
    );

  /** Live records without a number; their company, if any, $1. */
  const bare = (
    entity: Entity,
    field: RegisteredOperationAssignedField,
    company: string | null,
  ) => {
    const column = quoted(
      entity.columns.find((one) => one.canonicalFieldId === field.fieldId)!
        .physicalName,
    );
    return `FROM north_star_module.${quoted(entity.physicalTableName)} AS r
      WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
        AND r.environment_id = north_star_internal.trusted_environment_id()
        ${company === null ? '' : `AND r.${quoted(entity.legalEntity!.column)} = $1::uuid`}
        AND r.archived_at IS NULL
        AND (r.${column} IS NULL OR btrim(r.${column}) = '')`;
  };

  const mayGive = async (
    view: RequestRuntimeView,
    operationId: string,
    company: string | null,
  ) =>
    (await operationGateway.previewTaskEligibility(
      view,
      [operationId],
      company,
    )) === 'eligible';

  /**
   * The next records to try, oldest first by the time of their first history
   * line (the table keeps none of its own), then by ID; one without a line
   * comes last. Only the runtime login may read the history.
   */
  const following = async (
    view: RequestRuntimeView,
    entity: Entity,
    field: RegisteredOperationAssignedField,
    company: string | null,
    after: NumberingPlace | undefined,
  ) =>
    read(view, async (client) => {
      const { rows: found } = await withModuleRuntimeRole(client, () =>
        client.query<{ id: string; revision: string }>(
          `SELECT r.${quoted(entity.recordIdentity.column)}::text AS id,
                  r.${quoted(entity.optimisticRevision.column)}::text AS revision
             ${bare(entity, field, company)}`,
          company === null ? [] : [company],
        ),
      );
      if (found.length === 0) return [];
      const { rows } = await client.query<{
        id: string;
        revision: string;
        made: string;
      }>(
        `SELECT * FROM (
           SELECT asked.id, asked.revision,
                  coalesce(to_char(first.made AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), '9999') AS made
             FROM unnest($2::text[], $3::text[]) AS asked(id, revision)
             LEFT JOIN LATERAL (
               SELECT min(d.recorded_at) AS made
                 FROM platform.trust_business_change_documents d
                WHERE d.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
                  AND d.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
                  AND d.record_type = $1 AND d.record_id = asked.id
             ) first ON true
         ) placed
         WHERE $4::text IS NULL OR (made COLLATE "C", id COLLATE "C") > ($4::text COLLATE "C", $5::text COLLATE "C")
         ORDER BY made COLLATE "C", id COLLATE "C"
         LIMIT $6`,
        [
          entity.entityId,
          found.map((row) => row.id),
          found.map((row) => row.revision),
          after?.made ?? null,
          after?.recordId ?? null,
          NUMBERS_PER_PRESS + 1,
        ],
      );
      return rows;
    });

  return Object.freeze({
    async offer(
      view: RequestRuntimeView,
      entityId: string,
      asked: string | null,
    ) {
      const type = await typeOf(view, entityId, asked);
      if (!type) return null;
      const { field, update, entity, label, company, series } = type;
      if (!(await mayGive(view, update.operationId, company)))
        return 'notAllowed';
      const { count, next } = await read(view, (client) =>
        withModuleRuntimeRole(client, async () => {
          const { rows } = await client.query<{ n: string }>(
            `SELECT count(*)::text AS n ${bare(entity, field, company)}`,
            company === null ? [] : [company],
          );
          const count = Number(rows[0]!.n);
          return {
            count,
            next:
              count === 0
                ? 0n
                : await nextNumberNow(client, entity, field, series),
          };
        }),
      );
      return count === 0
        ? null
        : {
            typeLabel: label,
            count,
            first: numberText(field, next),
            last: numberText(field, next + BigInt(count) - 1n),
          };
    },
    async give(
      view: RequestRuntimeView,
      ask: Parameters<RecordNumberingGateway['give']>[1],
    ) {
      const type = UUID.test(ask.requestKey)
        ? await typeOf(view, ask.entityId, ask.company)
        : null;
      if (!type) return 'unavailable';
      const { field, update, entity, company } = type;
      if (!(await mayGive(view, update.operationId, company)))
        return 'notAllowed';
      const rows = await following(view, entity, field, company, ask.after);
      const leftOut: Partial<Record<LeftOutReason, number>> = {};
      const numbers: string[] = [];
      const tried = rows.slice(0, NUMBERS_PER_PRESS);
      for (const { id, revision } of tried) {
        const input = {
          recordId: id,
          expectedRevision: Number(revision),
          patch: {},
        };
        const leave = (reason: LeftOutReason) => {
          leftOut[reason] = (leftOut[reason] ?? 0) + 1;
        };
        try {
          const done = await runNumbering(
            { entityId: entity.entityId, recordId: id, field },
            () =>
              operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: update.operationId,
                  input,
                  confirmationGrant:
                    update.confirmation === 'humanRequired'
                      ? mediation.issueOrdinaryGrant(
                          view,
                          update.operationId,
                          input,
                        )
                      : null,
                  idempotencyKey: uuidV5(ask.requestKey, id),
                },
                mediation.issueInvocation(view, 'UI', company),
              ),
          );
          const number = done.readBack?.values[field.fieldId];
          if (done.outcome === 'succeeded' && typeof number === 'string')
            numbers.push(number);
          else leave('approval');
        } catch (error) {
          const reason = reasonOf(error);
          if (!reason) throw error;
          leave(reason);
        }
      }
      const last = tried.at(-1);
      return {
        given: numbers.length,
        first: numbers[0] ?? null,
        last: numbers.at(-1) ?? null,
        leftOut,
        ...(last &&
          rows.length > tried.length && {
            next: { made: last.made, recordId: last.id },
          }),
      };
    },
  });
}
