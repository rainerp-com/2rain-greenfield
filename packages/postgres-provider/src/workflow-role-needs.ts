/**
 * PROGRAMS-ROLE-1: what a role has to bring for a workflow that a record starts,
 * worked out from what was approved: its grants, its text, and the design that
 * is live. It names no workflow and no type, and it decides nothing: the gateway
 * asks every right by itself (`workflow-gateway.ts`). It says to a person what
 * is missing, before a run stands still for it.
 */
import { listsTold } from '../../canonical-model/src/engine-sources.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  type RegisteredSemanticQueryDefinition,
} from '../../runtime/src/semantic-query-gateway.js';
import { pinnedReads } from './workflow-engine-reads.js';

export interface RoleNeed {
  readonly permissionId: string;
  /** The record type it reads, or the act it does. */
  readonly of: string;
  /** It does it by itself; otherwise it reads. */
  readonly does: boolean;
}
export interface WorkflowRoleNeeds {
  readonly needs: readonly RoleNeed[];
  /** Types it names that every company shares: a role in one company opens none. */
  readonly shared: readonly string[];
}

export function workflowRoleNeeds(
  view: RequestRuntimeView,
  {
    grants,
    body,
  }: {
    readonly grants: {
      readonly queries: readonly string[];
      readonly operations: readonly string[];
      readonly reads?: readonly string[] | undefined;
    };
    /** Its text: which links it follows stands only there. */
    readonly body: string;
  },
): WorkflowRoleNeeds {
  const needs = new Map<string, RoleNeed>();
  const shared = new Set<string>();
  const list = (queryId: string | undefined) =>
    queryId === undefined
      ? undefined
      : registeredSemanticQueryFromPinnedView(view, queryId);
  const read = (query: RegisteredSemanticQueryDefinition | undefined) => {
    if (!query) return;
    if (!query.legalEntityScope) shared.add(query.sourceEntityId);
    else
      needs.set(query.permissionId, {
        permissionId: query.permissionId,
        of: query.sourceEntityId,
        does: false,
      });
  };
  const operations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const byType = new Map<string, RegisteredSemanticQueryDefinition>();
  const { queries } = view.projections.query.payload as unknown as {
    readonly queries: readonly { readonly queryId: string }[];
  };
  for (const { queryId } of queries) {
    const query = list(queryId);
    if (query?.lifecycle === 'active' && !byType.has(query.sourceEntityId))
      byType.set(query.sourceEntityId, query);
  }
  /** A link that its text names is followed: what stands there is read too. */
  const follow = (operation: (typeof operations)[number]) => {
    for (const { relationId, targetEntityId } of operation.inputContract
      ?.relationInputs ?? [])
      if (targetEntityId !== undefined && body.includes(relationId))
        read(byType.get(targetEntityId));
  };
  const makes = (operation: (typeof operations)[number], type: string) =>
    operation.effect.kind === 'createRecordEffect' &&
    operation.effect.entity.targetId === type;
  for (const queryId of grants.queries) {
    const query = list(queryId);
    read(query);
    const made =
      query && operations.find((one) => makes(one, query.sourceEntityId));
    if (made) follow(made);
  }
  for (const id of grants.operations) {
    const operation = operations.find(({ operationId }) => operationId === id);
    if (!operation) continue;
    needs.set(operation.permissionId, {
      permissionId: operation.permissionId,
      of: id,
      does: true,
    });
    read(list(operation.readBackQueryId));
    follow(operation);
    for (const { entityId } of operation.alone?.reads ?? [])
      read(byType.get(entityId));
  }
  const engines = pinnedReads(view);
  for (const id of grants.reads ?? []) {
    const source = engines.sources.get(id);
    const figure = engines.figures.get(id);
    const rests = [
      ...(source?.parts ?? []).map((part) => part.rests),
      ...(source?.columns ?? []).flatMap((column) =>
        column.rests ? [column.rests] : [],
      ),
      ...(figure ? [figure.rests] : []),
    ];
    for (const one of rests) {
      for (const queryId of listsTold(one)) read(list(queryId));
      for (const permissionId of one.permissionIds ?? [])
        needs.set(permissionId, { permissionId, of: id, does: false });
    }
  }
  return {
    needs: [...needs.values()].sort((a, b) =>
      a.permissionId < b.permissionId ? -1 : 1,
    ),
    shared: [...shared].sort(),
  };
}
