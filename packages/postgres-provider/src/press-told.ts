/**
 * LOST-UNIT-2: what a person who pressed too late, or may not press, is told.
 * Who did it since, from the record's own change documents, and only to a
 * person who may read that record; a colleague's name comes from the database's
 * own rule for it (0298). And which roles hold every right a press asks for: a
 * role's name and nothing of what it may see. It reads only.
 */
import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { companyRoleKey } from '../../canonical-model/src/role-reads.js';
import { readsStockCost } from '../../canonical-model/src/role-choices.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { stageLabel, undoingOf } from './press-steps.js';
import { withTrustedRequestRead } from './request-context.js';
import { doneByPrograms } from './standing-yes-told.js';

export interface ChangedSince {
  /** The action's own label; null: the record was edited. */
  readonly action: string | null;
  /** It is the very action that was pressed. */
  readonly same: boolean;
  readonly you: boolean;
  /** Null: automatic, or a person whose name is not for this reader. */
  readonly who: string | null;
  readonly at: string;
  /** Null: the record has no company, or no calendar is known. */
  readonly zone: string | null;
  /** LOST-SAYS-1: other records that this press moved, each with the stage it
   * brought them to. IDs: whoever tells them reads each name first. */
  readonly moved: readonly {
    readonly entityId: string;
    readonly recordId: string;
    readonly stage: string;
    /** The stage by its ID: told only while the record still has it. */
    readonly stageId: string;
  }[];
  /** LOST-SAYS-1: what is told took this earlier press back: who did it. */
  readonly undid?: Pick<ChangedSince, 'action' | 'you' | 'who' | 'at'>;
}
export interface PressTold {
  /** The actual business day of the company, read in the caller's scope. */
  businessDayOf(
    view: RequestRuntimeView,
    company: string,
  ): Promise<string | null>;
  /** LOST-SAYS-1: the zone of a company's own calendar, for the moments a page
   * tells; null where there is no company, or it has no calendar. */
  zoneOf(
    view: RequestRuntimeView,
    company: string | null,
  ): Promise<string | null>;
  /** The last press of `operationId` since the revision that was read, while it
   * stands: what took it back, or moved the record on after it, is told in its
   * place. Else the last change since; null when nothing is known, or it may not be told. */
  changedSince(
    view: RequestRuntimeView,
    company: string | null,
    record: { readonly entityId: string; readonly recordId: string },
    operationId: string,
    revision: number,
  ): Promise<ChangedSince | null>;
  /** The roles that hold the right to each of these actions, and to what their
   * confirmation reads. The first is the action that was pressed. */
  rolesFor(
    view: RequestRuntimeView,
    company: string,
    operationIds: readonly string[],
  ): Promise<readonly string[]>;
}

/** What the steps of one press moved beside its record: written by the same
 * transaction, so nothing of another press is among it. */
async function movedWith(
  client: PoolClient,
  view: RequestRuntimeView,
  press: { readonly id: string; readonly action: string },
): Promise<ChangedSince['moved']> {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const pressed = catalog.find(
    ({ operationId }) => operationId === press.action,
  )?.effect;
  const steps =
    pressed?.kind === 'transitionStateEffect'
      ? (pressed.linkedSteps ?? [])
      : [];
  const moves = steps.flatMap(({ operationId }) => {
    const effect = catalog.find((op) => op.operationId === operationId)?.effect;
    return effect?.kind === 'transitionStateEffect'
      ? [
          {
            operationId,
            entityId: effect.entity.targetId,
            to: effect.toStateId,
          },
        ]
      : [];
  });
  if (!moves.length) return [];
  const { rows } = await client.query<{
    action: string;
    entity: string;
    record: string;
  }>(
    `SELECT m.action_id AS action,m.record_type AS entity,m.record_id::text AS record
       FROM platform.trust_business_change_documents d
       JOIN platform.trust_business_change_documents m
         ON (m.tenant_id,m.environment_id)=(d.tenant_id,d.environment_id) AND m.xmin=d.xmin
        AND m.stored_order BETWEEN d.stored_order-500 AND d.stored_order+500
      WHERE (d.tenant_id,d.environment_id,d.change_document_id)=($1,$2,$3)
        AND m.action_id=ANY($4::text[]) AND m.record_type=ANY($5::text[]) AND m.invocation_outcome='SUCCEEDED'
      ORDER BY m.stored_order`,
    [
      view.tenantId,
      view.environmentId,
      press.id,
      moves.map(({ operationId }) => operationId),
      moves.map(({ entityId }) => entityId),
    ],
  );
  return rows.flatMap(({ action, entity, record }) => {
    const move = moves.find(({ operationId }) => operationId === action);
    return move && move.entityId === entity
      ? [
          {
            entityId: entity,
            recordId: record,
            stage: stageLabel(view, move.to),
            stageId: move.to,
          },
        ]
      : [];
  });
}

export function createPressTold({
  pool,
  queryGateway,
  storage,
}: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
}): PressTold {
  /** The record as this reader may read it; null where they may not. */
  const recordSeen = async (
    view: RequestRuntimeView,
    company: string | null,
    record: { readonly entityId: string; readonly recordId: string },
  ) => {
    const readId = `${record.entityId.replace(':entity.', ':query.')}_get`;
    const scope = registeredSemanticQueryFromPinnedView(
      view,
      readId,
    )?.legalEntityScope;
    const seen = await queryGateway
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: readId,
        arguments: {
          recordId: record.recordId,
          includeArchived: true,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }),
        },
      })
      .catch(() => null);
    return (
      seen?.records.find(({ recordId }) => recordId === record.recordId) ?? null
    );
  };
  return {
    async businessDayOf(view, company) {
      return withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (await companyAccountHorizon(client, company)).businessDate,
      ).catch(() => null);
    },
    async zoneOf(view, company) {
      if (company === null) return null;
      return withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => (await companyAccountHorizon(client, company)).zone,
      ).catch(() => null);
    },
    async changedSince(view, company, record, operationId, revision) {
      const readId = `${record.entityId.replace(':entity.', ':query.')}_get`;
      const get = registeredSemanticQueryFromPinnedView(view, readId);
      const own = registeredQueryFromPinnedView(view, readId);
      if (!get || !own) return null;
      const scope = get.legalEntityScope;
      if (scope && company === null) return null;
      if (!(await recordSeen(view, company, record))) return null;
      const context = trustedContextForRequestRuntimeView(view);
      const catalog = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      );
      const labels = new Map(
        catalog.map((op) => [op.operationId, op.label] as const),
      );
      const moves = new Set(
        catalog.flatMap(({ operationId: id, effect }) =>
          effect.kind === 'transitionStateEffect' && id !== operationId
            ? [id]
            : [],
        ),
      );
      const told = await withTrustedRequestRead(
        pool,
        context,
        async (client) => {
          const { rows } = await client.query<{
            id: string;
            action: string;
            at: Date;
            human: string | null;
          }>(
            `SELECT d.change_document_id::text AS id, d.action_id AS action, d.recorded_at AS at,
                  coalesce(d.initiating_human_id,CASE d.execution_principal_kind WHEN 'HUMAN' THEN d.execution_principal_id END)::text AS human
             FROM platform.trust_business_change_documents d
            WHERE (d.tenant_id,d.environment_id,d.record_type,d.record_id)=($1,$2,$3,$4)
              AND d.invocation_outcome='SUCCEEDED' AND d.revision>$5
            ORDER BY d.stored_order DESC LIMIT 20`,
            [
              context.tenantId,
              context.environmentId,
              record.entityId,
              record.recordId,
              revision,
            ],
          );
          const at = rows.findIndex(({ action }) => action === operationId);
          // The newest first: the last move of this record after that press.
          const moved = rows
            .slice(0, Math.max(at, 0))
            .find(({ action }) => moves.has(action));
          const last = moved ?? rows[Math.max(at, 0)];
          if (!last) return null;
          const undone =
            moved && undoingOf(view, operationId).includes(moved.action)
              ? rows[at]
              : undefined;
          const { rows: people } = await client.query<{
            principal: string | null;
            name: string | null;
          }>(
            `SELECT principal_id::text AS principal, name
             FROM platform.record_change_people($1,$2,$3,$4)`,
            [
              own.permissionId,
              record.entityId,
              scope ? company : null,
              [last.id, ...(undone ? [undone.id] : [])],
            ],
          );
          const programs = await doneByPrograms(client, [
            last.id,
            ...(undone ? [undone.id] : []),
          ]);
          const tell = (row: typeof last) => ({
            action: labels.get(row.action) ?? null,
            you: !programs.has(row.id) && row.human === context.principalId,
            who:
              programs.get(row.id) ??
              people.find(({ principal }) => principal === row.human)?.name ??
              null,
            at: row.at.toISOString(),
          });
          const same = at >= 0 && !moved;
          return {
            ...tell(last),
            same,
            zone:
              company === null
                ? null
                : (await companyAccountHorizon(client, company)).zone,
            moved: same ? await movedWith(client, view, last) : [],
            ...(undone ? { undid: tell(undone) } : {}),
          };
        },
      );
      if (!told?.moved.length) return told;
      // A stage is told only of a record that has it now, as this reader reads
      // it: an undo or another move may have come since.
      const stands = await Promise.all(
        told.moved.map(async (one) =>
          Object.values(
            (await recordSeen(view, company, one))?.values ?? {},
          ).includes(one.stageId),
        ),
      );
      return { ...told, moved: told.moved.filter((_, k) => stands[k]) };
    },
    async rolesFor(view, company, operationIds) {
      const asked = new Set(operationIds);
      const catalog = new Map(
        parsePinnedOperationCatalog(view.projections.operation.payload).map(
          (op) => [op.operationId, op.permissionId] as const,
        ),
      );
      // The pressed action's own right first: who has not got it is told none.
      const rights = new Set(
        operationIds.flatMap((id) => catalog.get(id) ?? []),
      );
      const costs = new Set<string>();
      // Stock at cost: what its confirmation shows is asked of the reader too.
      const target = await storage(view.release.releaseId);
      for (const { operationId, reads } of target?.documentStock?.operations ??
        [])
        if (asked.has(operationId))
          for (const read of reads)
            if (read.permissionId && readsStockCost(read))
              costs.add(read.permissionId);
      if (!rights.size) return [];
      const context = trustedContextForRequestRuntimeView(view);
      const { rows } = await withTrustedRequestRead(pool, context, (client) =>
        client.query<{ role_key: string }>(
          'SELECT role_key FROM platform.roles_holding($1,$2,$3)',
          [company, [...rights], [...costs]],
        ),
      );
      return [...new Set(rows.map(({ role_key }) => companyRoleKey(role_key)))];
    },
  };
}
