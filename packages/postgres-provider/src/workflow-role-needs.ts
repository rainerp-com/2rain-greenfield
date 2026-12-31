/**
 * PROGRAMS-ROLE-1: what a role has to bring for a workflow that a record starts,
 * worked out from what was approved: its grants, its text, and the design that
 * is live. It names no workflow and no type, and it decides nothing: the gateway
 * asks every right by itself (`workflow-gateway.ts`). It says to a person what
 * is missing, before a run stands still for it.
 */
import { listsTold } from '../../canonical-model/src/engine-sources.js';
import { programSharedReadPermissionId } from '../../canonical-model/src/program-rights.js';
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
  /** Of these, the marks for types that every company shares, by the type: the
   * role needs that tick beside the read. */
  readonly shared: ReadonlyMap<string, string>;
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
  const shared = new Map<string, string>();
  const list = (queryId: string | undefined) =>
    queryId === undefined
      ? undefined
      : registeredSemanticQueryFromPinnedView(view, queryId);
  const read = (query: RegisteredSemanticQueryDefinition | undefined) => {
    if (!query) return;
    const { permissionId, sourceEntityId: of } = query;
    needs.set(permissionId, { permissionId, of, does: false });
    if (query.legalEntityScope) return;
    const mark = programSharedReadPermissionId(of);
    needs.set(mark, { permissionId: mark, of, does: false });
    shared.set(of, mark);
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
  /** What it makes under a record: a rule may ask what stands there. (Where a
   * link of a record leads is a column of that record, and asks no right.) */
  const follow = (operation: (typeof operations)[number]) => {
    for (const { relationId, targetEntityId } of operation.inputContract
      ?.relationInputs ?? [])
      if (targetEntityId !== undefined && body.includes(relationId))
        read(byType.get(targetEntityId));
  };
  for (const queryId of grants.queries) {
    read(list(queryId));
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
    shared,
  };
}
