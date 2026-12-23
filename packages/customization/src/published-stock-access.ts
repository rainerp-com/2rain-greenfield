import type { VersionedNormalizedApplicationPackage } from '@north-star/canonical-model';
import { documentStockDependencies } from '../../compiler/src/document-stock-dependencies.js';
import { DocumentPostingBinding } from '../../canonical-model/src/document-posting-schema.js';
import {
  itemFlowsOf,
  stockSettlementRead,
} from '../../canonical-model/src/item-flow.js';
import {
  LINE_STOCK_DRAFT_CAPABILITY,
  LineStockBinding,
} from '../../canonical-model/src/line-stock.js';

/**
 * BUILDER-STAFF-ACCESS-1: a read-only preflight for owner setup from blank.
 *
 * From a normalized published design and one stock action the owner chose
 * (a line-stock button, or a receipt's receive action matched to its source
 * lines), it lists the permissions that action needs, in three groups:
 *
 * - execute: the posting operation, the draft or preparation moves that put a
 *   document into the posting's starting state, all from released bindings;
 * - return: for an issue, the return posting and the put-back draft;
 * - read: the read-back of every listed operation, the posting engine's own
 *   read set (`documentStockDependencies`: document, lines, item, location,
 *   cost object and, when valued, cost inputs), the record and lines a
 *   stock document links to and, when a planning flow settles on the
 *   action, that flow's record and lines views.
 *
 * Every ID is read from the model's bindings; nothing is derived from a
 * label or an ID's spelling. Record authoring (create, open, close) and
 * every other operation are deliberately absent.
 *
 * Decisions are inputs, never outputs: the caller supplies current-policy
 * decisions it already evaluated. A requirement is `allowed` only when a
 * decision for exactly its permission and resource says ALLOW and none says
 * DENY. This reports what the supplied decisions say; it never claims a
 * grant is in effect, and it never proposes, creates or assigns one.
 */

export type StockAccessGroup = 'read' | 'execute' | 'return';

/** A decision the caller's policy evaluator already made. */
export interface StockAccessDecision {
  readonly permissionId: string;
  readonly resourceId: string;
  readonly decision: 'ALLOW' | 'DENY';
  readonly policyVersion: string;
}

export interface StockAccessRequirement {
  readonly permissionId: string;
  readonly action: string;
  readonly resourceId: string;
  /** The released operations, queries and relations that need it, sorted. */
  readonly because: readonly string[];
  /** What the supplied decisions say; `notEvaluated` when none applies. */
  readonly decision: 'allowed' | 'denied' | 'notEvaluated';
}

export type StockAccessRefusal =
  | 'decisions.shape'
  | 'decisions.mixedPolicy'
  | 'operation.missing'
  | 'operation.ambiguous'
  | 'operation.retired'
  | 'choice.notStockAction'
  | 'binding.unreadable'
  | 'binding.mismatch'
  | 'query.unbound'
  | 'permission.missing'
  | 'permission.retired'
  | 'permission.mismatch'
  | 'entity.retired'
  | 'read.unbound'
  | 'read.ambiguous';

export type PublishedStockAccess =
  | {
      readonly status: 'refused';
      readonly reason: StockAccessRefusal;
      /** The model node (or decision) the refusal is about. */
      readonly nodeId: string;
    }
  | {
      readonly status: 'listed';
      readonly direction: 'demand' | 'supply';
      readonly operationId: string;
      /** The one policy version of the supplied decisions; null when none. */
      readonly policyVersion: string | null;
      readonly requirements: {
        readonly read: readonly StockAccessRequirement[];
        readonly execute: readonly StockAccessRequirement[];
        /** Absent for incoming stock: a receipt has no return here. */
        readonly return?: readonly StockAccessRequirement[];
      };
      /** Permission IDs per group that no supplied decision allows. */
      readonly missing: {
        readonly read: readonly string[];
        readonly execute: readonly string[];
        readonly return?: readonly string[];
      };
      /** Supplied decisions that match no requirement; never used. */
      readonly unrelatedDecisions: readonly {
        readonly permissionId: string;
        readonly resourceId: string;
      }[];
    };

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value: unknown, key: string): Row[] =>
  isRow(value) && Array.isArray(value[key]) ? value[key].filter(isRow) : [];
const target = (value: unknown): string =>
  isRow(value) && typeof value.targetId === 'string' ? value.targetId : '';

class Refused extends Error {
  constructor(
    readonly reason: StockAccessRefusal,
    readonly nodeId: string,
  ) {
    super(reason + ' ' + nodeId);
  }
}
const refuse = (reason: StockAccessRefusal, nodeId: string): never => {
  throw new Refused(reason, nodeId);
};

export function publishedStockAccess(
  application: VersionedNormalizedApplicationPackage,
  operationId: string,
  decisions: readonly StockAccessDecision[],
): PublishedStockAccess {
  try {
    return listAccess(application, operationId, decisions);
  } catch (error) {
    if (error instanceof Refused)
      return Object.freeze({
        status: 'refused',
        reason: error.reason,
        nodeId: error.nodeId,
      });
    throw error;
  }
}

function listAccess(
  application: VersionedNormalizedApplicationPackage,
  operationId: string,
  decisions: readonly StockAccessDecision[],
): PublishedStockAccess {
  const policyVersion = checkDecisions(decisions);
  const operations = rows(application, 'operations');
  const queries = rows(application, 'queries');
  const permissions = rows(application, 'permissions');
  const relations = rows(application, 'relations');
  const machines = rows(application, 'stateMachines');
  const entities = rows(application, 'entities');

  const one = (list: Row[], key: string, id: string, kind: 'operation') => {
    const found = list.filter((row) => row[key] === id);
    if (found.length === 0) refuse(`${kind}.missing`, id);
    if (found.length > 1) refuse(`${kind}.ambiguous`, id);
    const row = found[0]!;
    if (row.lifecycle !== 'active') refuse(`${kind}.retired`, id);
    return row;
  };
  const operation = (id: string) =>
    one(operations, 'operationId', id, 'operation');
  const relation = (id: string) => {
    const found = relations.filter((r) => r.relationId === id);
    if (found.length !== 1 || found[0]!.lifecycle !== 'active')
      refuse('binding.mismatch', id);
    return found[0]!;
  };
  const linkTo = (id: string, from: string) => {
    const r = relation(id);
    if (target(r.sourceEntity) !== from) refuse('binding.mismatch', id);
    return target(r.targetEntity);
  };
  const posting = (op: Row) => {
    const parsed = DocumentPostingBinding.safeParse(op.documentPosting);
    if (
      !parsed.success ||
      !('effect' in parsed.data) ||
      'custody' in parsed.data
    )
      return refuse('binding.unreadable', String(op.operationId));
    return parsed.data;
  };

  // The chosen action is a released stock button on a record's lines (the
  // draft that fills an issue slip) or a receipt's receive action.
  const selected = operation(operationId);
  const read = stockSettlementRead(application, operationId);
  if (!read) {
    const block = isRow(selected.documentPosting)
      ? selected.documentPosting
      : {};
    return refuse(
      Object.hasOwn(selected, 'lineStock') || block.effect === 'receive'
        ? 'binding.unreadable'
        : 'choice.notStockAction',
      operationId,
    );
  }
  // A planning flow that settles on the action must count the same lines.
  const flows = itemFlowsOf(application).filter(
    (flow) => flow.settledStockOperationId === operationId,
  );
  if (flows.length > 1) refuse('binding.mismatch', operationId);
  const flow = flows[0];
  if (
    flow &&
    (flow.direction !== read.direction ||
      flow.parentRelationId !== read.hostParentRelationId ||
      flow.itemRelationId !== read.hostItemRelationId ||
      flow.quantityFieldId !== read.hostQuantityFieldId)
  )
    refuse('binding.mismatch', flow.figureId);
  const host = read.hostEntityId;
  const hostLines = read.hostLineEntityId;
  const parent = relation(read.hostParentRelationId);
  if (
    parent.ownership !== 'parentScopedChild' ||
    target(parent.sourceEntity) !== hostLines ||
    target(parent.targetEntity) !== host
  )
    refuse('binding.mismatch', read.hostParentRelationId);

  const requirements = new Map<string, Map<string, Mutable>>();
  const add = (
    group: StockAccessGroup,
    permissionId: string,
    resourceId: string,
    action: 'read' | null,
    because: string,
  ) => {
    const entity = entities.filter((e) => e.entityId === resourceId);
    if (entity.length !== 1 || entity[0]!.lifecycle !== 'active')
      refuse('entity.retired', resourceId);
    const found = permissions.filter((p) => p.permissionId === permissionId);
    if (found.length !== 1)
      refuse('permission.missing', permissionId || because);
    const p = found[0]!;
    if (p.lifecycle !== 'active') refuse('permission.retired', permissionId);
    if (
      target(p.resource) !== resourceId ||
      (action !== null && p.action !== action)
    )
      refuse('permission.mismatch', permissionId);
    const byId = requirements.get(group) ?? new Map<string, Mutable>();
    requirements.set(group, byId);
    const entry = byId.get(permissionId) ?? {
      permissionId,
      action: String(p.action),
      resourceId,
      because: new Set<string>(),
    };
    entry.because.add(because);
    byId.set(permissionId, entry);
  };
  // A view is a released query whose source is exactly the expected entity.
  const readable = new Map<string, string>();
  const view = (queryId: string, entityId: string) => {
    const found = queries.filter((q) => q.queryId === queryId);
    const q = found[0];
    if (
      found.length !== 1 ||
      q!.lifecycle !== 'active' ||
      target(q!.sourceEntity) !== entityId
    )
      return refuse('query.unbound', queryId);
    const permissionId = target(q!.permission);
    add('read', permissionId, entityId, 'read', queryId);
    if (!readable.has(entityId)) readable.set(entityId, permissionId);
  };
  // An operation runs under its permission and reads back one known type.
  const runs = (
    group: StockAccessGroup,
    op: Row,
    resourceId: string,
    readsEntity: string,
  ) => {
    add(group, target(op.permission), resourceId, null, String(op.operationId));
    view(target(op.readBack), readsEntity);
  };
  // A type reached only by a link: the one read permission of its queries.
  const entityRead = (entityId: string) => {
    const found = new Set(
      queries
        .filter(
          (q) =>
            q.lifecycle === 'active' && target(q.sourceEntity) === entityId,
        )
        .map((q) => target(q.permission)),
    );
    if (found.size === 0) refuse('read.unbound', entityId);
    if (found.size > 1) refuse('read.ambiguous', entityId);
    return [...found][0]!;
  };
  // Moves into the posting's starting state, on the document's own machine.
  const preparation = (
    group: StockAccessGroup,
    entityId: string,
    from: string,
  ) => {
    const machine = machines.filter(
      (m) => m.lifecycle === 'active' && target(m.entity) === entityId,
    );
    if (machine.length !== 1) refuse('binding.mismatch', entityId);
    const into = new Set(
      rows(machine[0], 'transitions')
        .filter((t) => target(t.toState) === from)
        .map((t) => String(t.transitionId)),
    );
    for (const op of operations) {
      const effect = isRow(op.effect) ? op.effect : {};
      if (
        op.lifecycle === 'active' &&
        effect.kind === 'transitionStateEffect' &&
        into.has(target(effect.transition))
      )
        runs(group, op, entityId, entityId);
    }
  };
  // The posting engine's own read set for one posting operation.
  const dependencies = documentStockDependencies(application);
  const engineReads = (postingOperationId: string) => {
    const found = dependencies?.operations.filter(
      (o) => o.operationId === postingOperationId,
    );
    if (!found || found.length !== 1)
      return refuse('binding.unreadable', postingOperationId);
    for (const r of found[0]!.reads) {
      if (!r.entityId || !r.queryId || !r.permissionId || !r.resourceId)
        return refuse('read.unbound', r.entityId ?? postingOperationId);
      if (r.resourceId !== r.entityId)
        refuse('permission.mismatch', r.permissionId);
      add('read', r.permissionId, r.entityId, 'read', r.queryId);
      if (!readable.has(r.entityId)) readable.set(r.entityId, r.permissionId);
    }
  };
  const lineEntity = (block: { header: { entity: string } }, rel: string) => {
    const r = relation(rel);
    if (
      r.ownership !== 'parentScopedChild' ||
      target(r.targetEntity) !== block.header.entity
    )
      refuse('binding.mismatch', rel);
    return target(r.sourceEntity);
  };
  const links: [string, string, string][] = [];

  if (read.direction === 'demand') {
    const parsed = LineStockBinding.safeParse(selected.lineStock);
    if (!parsed.success) return refuse('binding.unreadable', operationId);
    const binding = parsed.data;
    const issueOp = operation(binding.slip.issueOperation);
    const returnOp = operation(binding.return.returnOperation);
    const issue = posting(issueOp);
    const back = posting(returnOp);
    if (
      issue.effect !== 'issue' ||
      back.effect !== 'return' ||
      !('lines' in issue) ||
      issue.header.entity !== read.slipEntityId ||
      back.header.entity !== read.returnEntityId ||
      lineEntity(issue, issue.lines.relation) !== read.lineEntityId ||
      binding.host.entity !== host ||
      binding.host.lineEntity !== hostLines ||
      ('lines' in back ? lineEntity(back, back.lines.relation) : undefined) !==
        read.returnLine?.entityId
    )
      refuse('binding.mismatch', operationId);
    const slip = issue.header.entity;
    const returned = back.header.entity;
    // Both drafts run on the line-stock capability and fill a slip.
    const draft = (op: Row, readsEntity: string) => {
      const effect = isRow(op.effect) ? op.effect : {};
      if (
        effect.kind !== 'registeredCapabilityEffect' ||
        target(effect.capability) !== LINE_STOCK_DRAFT_CAPABILITY
      )
        refuse('binding.mismatch', String(op.operationId));
      runs(op === selected ? 'execute' : 'return', op, slip, readsEntity);
    };
    draft(selected, slip);
    runs('execute', issueOp, slip, slip);
    preparation('execute', slip, issue.state.from);
    runs('return', returnOp, returned, returned);
    preparation('return', returned, back.state.from);
    // The return needs exactly one active put-back draft, and the runtime
    // pairs it with this take only under the take's own permission.
    const drafts = operations.filter((op) => {
      const effect = isRow(op.effect) ? op.effect : {};
      const q = queries.find((x) => x.queryId === target(op.readBack));
      return (
        op !== selected &&
        effect.kind === 'registeredCapabilityEffect' &&
        target(effect.capability) === LINE_STOCK_DRAFT_CAPABILITY &&
        target(q?.sourceEntity) === returned
      );
    });
    const putBack = drafts.filter((op) => op.lifecycle === 'active');
    if (putBack.length === 0)
      refuse(
        drafts.length ? 'operation.retired' : 'operation.missing',
        drafts.length ? String(drafts[0]!.operationId) : returned,
      );
    if (putBack.length > 1)
      refuse('operation.ambiguous', String(putBack[1]!.operationId));
    if (target(putBack[0]!.permission) !== target(selected.permission))
      refuse('permission.mismatch', target(putBack[0]!.permission));
    draft(putBack[0]!, returned);
    engineReads(issueOp.operationId as string);
    engineReads(returnOp.operationId as string);
    // Both drafts read the record through one of its gets, which the
    // binding does not name, so every active get must need the same read.
    const hostGets = queries.filter(
      (q) =>
        q.lifecycle === 'active' &&
        q.queryType === 'get' &&
        target(q.sourceEntity) === host,
    );
    const hostReads = new Set(hostGets.map((q) => target(q.permission)));
    if (hostReads.size === 0) refuse('read.unbound', host);
    if (hostReads.size > 1) refuse('read.ambiguous', host);
    for (const q of hostGets) view(String(q.queryId), host);
    links.push(
      [binding.slip.host, slip, host],
      [binding.slip.hostLine, read.lineEntityId, hostLines],
      [binding.return.host, returned, host],
      [read.returnSlipRelationId, returned, slip],
      // RETURN-PART-1: reading return lines goes with reading the return.
      ...(read.returnLine
        ? [
            [
              read.returnLine.originalLineRelationId,
              read.returnLine.entityId,
              read.lineEntityId,
            ] as [string, string, string],
          ]
        : []),
      ...('lines' in back && 'place' in back.lines && back.lines.place
        ? [
            [back.lines.place, back.lines.entity, ''] as [
              string,
              string,
              string,
            ],
          ]
        : []),
      [binding.host.item, hostLines, ''],
      [
        binding.host.location.relation,
        binding.host.location.on === 'line' ? hostLines : host,
        '',
      ],
    );
  } else {
    const receipt = posting(selected);
    if (
      receipt.effect !== 'receive' ||
      !('lines' in receipt) ||
      receipt.header.entity !== read.slipEntityId ||
      lineEntity(receipt, receipt.lines.relation) !== read.lineEntityId
    )
      refuse('binding.mismatch', operationId);
    runs('execute', selected, receipt.header.entity, receipt.header.entity);
    preparation('execute', receipt.header.entity, receipt.state.from);
    engineReads(operationId);
    links.push(
      [read.slipHostRelationId, receipt.header.entity, host],
      [read.lineOriginRelationId, read.lineEntityId, hostLines],
      [read.hostItemRelationId, hostLines, ''],
    );
  }
  // The planning flow's own record and lines views, when one is published.
  if (flow) {
    view(flow.recordQueryId, host);
    view(flow.lineQueryId, hostLines);
  }
  // The settlement list reads the query gateway checks on their own.
  view(read.lineQueryId, read.lineEntityId);
  view(read.slipQueryId, read.slipEntityId);
  if (read.direction === 'demand')
    view(read.returnQueryId, read.returnEntityId);
  if (read.direction === 'demand' && read.returnLine)
    view(read.returnLine.queryId, read.returnLine.entityId);
  // SUPPLIER-CREDIT-1: what went back of an arrival, and came in again.
  if (read.direction === 'supply')
    for (const back of [read.sentBack, read.takenBack])
      if (back) {
        view(back.queryId, back.entityId);
        view(back.lineQueryId, back.lineEntityId);
      }
  // Every link a stock view follows must reach a listed, readable type.
  const item = linkTo(read.lineItemRelationId, read.lineEntityId);
  for (const [relationId, from, expected] of links) {
    const to = linkTo(relationId, from);
    if (expected && to !== expected) refuse('binding.mismatch', relationId);
    if (relationId === read.hostItemRelationId && to !== item)
      refuse('binding.mismatch', relationId);
    const permissionId = readable.get(to) ?? entityRead(to);
    add('read', permissionId, to, 'read', relationId);
    readable.set(to, permissionId);
  }
  return decide(
    read.direction,
    operationId,
    requirements,
    decisions,
    policyVersion,
  );
}

interface Mutable {
  permissionId: string;
  action: string;
  resourceId: string;
  because: Set<string>;
}

function checkDecisions(decisions: readonly StockAccessDecision[]) {
  if (!Array.isArray(decisions)) return refuse('decisions.shape', '');
  const versions = new Set<string>();
  for (const d of decisions) {
    if (
      !isRow(d) ||
      typeof d.permissionId !== 'string' ||
      typeof d.resourceId !== 'string' ||
      typeof d.policyVersion !== 'string' ||
      !d.policyVersion ||
      (d.decision !== 'ALLOW' && d.decision !== 'DENY')
    )
      return refuse('decisions.shape', isRow(d) ? String(d.permissionId) : '');
    versions.add(d.policyVersion);
  }
  if (versions.size > 1)
    return refuse('decisions.mixedPolicy', [...versions].sort().join(' '));
  return versions.size ? [...versions][0]! : null;
}

function decide(
  direction: 'demand' | 'supply',
  operationId: string,
  requirements: Map<string, Map<string, Mutable>>,
  decisions: readonly StockAccessDecision[],
  policyVersion: string | null,
): PublishedStockAccess {
  const used = new Set<StockAccessDecision>();
  const group = (name: StockAccessGroup) =>
    Object.freeze(
      [...(requirements.get(name)?.values() ?? [])]
        .sort((a, b) => (a.permissionId < b.permissionId ? -1 : 1))
        .map((r): StockAccessRequirement => {
          const applies = decisions.filter(
            (d) =>
              d.permissionId === r.permissionId &&
              d.resourceId === r.resourceId,
          );
          for (const d of applies) used.add(d);
          return Object.freeze({
            permissionId: r.permissionId,
            action: r.action,
            resourceId: r.resourceId,
            because: Object.freeze([...r.because].sort()),
            decision: applies.some((d) => d.decision === 'DENY')
              ? 'denied'
              : applies.length
                ? 'allowed'
                : 'notEvaluated',
          });
        }),
    );
  const read = group('read');
  const execute = group('execute');
  const back = direction === 'demand' ? group('return') : undefined;
  const missing = (list: readonly StockAccessRequirement[]) =>
    Object.freeze(
      list.filter((r) => r.decision !== 'allowed').map((r) => r.permissionId),
    );
  return Object.freeze({
    status: 'listed',
    direction,
    operationId,
    policyVersion,
    requirements: Object.freeze({
      read,
      execute,
      ...(back ? { return: back } : {}),
    }),
    missing: Object.freeze({
      read: missing(read),
      execute: missing(execute),
      ...(back ? { return: missing(back) } : {}),
    }),
    unrelatedDecisions: Object.freeze(
      decisions
        .filter((d) => !used.has(d))
        .map((d) =>
          Object.freeze({
            permissionId: d.permissionId,
            resourceId: d.resourceId,
          }),
        ),
    ),
  });
}
