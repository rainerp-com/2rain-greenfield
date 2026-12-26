import {
  orderStockFieldId,
  orderStockLines,
} from '../../canonical-model/src/order-action.js';
import inputs from '../../canonical-model/src/stock-cost-inputs.json' with { type: 'json' };
import { NO_COST_SOURCE } from '../../canonical-model/src/item-costs.js';
import {
  stockDocumentMembers,
  stockReceiveMembers,
  stockSendBackMembers,
} from '../../canonical-model/src/inventory-document-posting.js';
import {
  canonicalizeAndHash,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import {
  DocumentPostingBinding,
  STOCK_RECEIVE_BINDING_VERSION,
  STOCK_PRICED_RECEIVE_BINDING_VERSION,
  STOCK_FINISH_BINDING_VERSION,
  STOCK_TRANSFER_BINDING_VERSION,
  STOCK_PART_RETURN_BINDING_VERSION,
} from '../../canonical-model/src/document-posting-schema.js';

const access = {
  extends: 'ffd4e9f6103b5c6053c39b62fe64e69dd255cb0c86cfd349ae465ab25179b3d3',
  read: [
    'declaredHeader',
    'declaredLines',
    'declaredItem',
    'declaredLocation',
    'declaredCostObject',
    'currentReadGrants',
    'documentApproval',
    'movementFacts',
  ],
  write: [
    'declaredHeader',
    'documentApproval',
    'movementFacts',
    'recordTransitioned',
  ],
  version: 5,
} as const;

export const DOCUMENT_STOCK_DEPENDENCY_ROOT =
  canonicalizeAndHash(access).contentHash;

const mirrorAccess = {
  ...access,
  extends: DOCUMENT_STOCK_DEPENDENCY_ROOT,
  version: 6,
  read: [...access.read, 'originalPosting', 'originalMovements'],
  write: [...access.write, 'fullReturnLineage'],
} as const;
export const DOCUMENT_RETURN_DEPENDENCY_ROOT =
  canonicalizeAndHash(mirrorAccess).contentHash;

const valuedAccess = {
  extends: DOCUMENT_RETURN_DEPENDENCY_ROOT,
  version: 7,
  read: [
    ...mirrorAccess.read,
    'frozenCostComponents',
    'operationalCostInputs',
    'currencyMinorUnits',
  ],
  write: [...mirrorAccess.write, 'frozenCostComponents'],
} as const;
export const DOCUMENT_VALUED_DEPENDENCY_ROOT = canonicalizeAndHash({
  valuedAccess,
  inputs,
}).contentHash;

const receiveAccess = {
  extends: DOCUMENT_VALUED_DEPENDENCY_ROOT,
  version: 8,
  read: valuedAccess.read,
  write: [...valuedAccess.write, 'unpricedInflow'],
} as const;
export const DOCUMENT_RECEIVE_DEPENDENCY_ROOT =
  canonicalizeAndHash(receiveAccess).contentHash;

const pricedReceiveAccess = {
  extends: DOCUMENT_RECEIVE_DEPENDENCY_ROOT,
  version: 9,
  read: [...receiveAccess.read, 'actualUnitCost', 'receiptCurrency'],
  write: [...receiveAccess.write, 'pricedInflow'],
} as const;
export const DOCUMENT_PRICED_RECEIVE_DEPENDENCY_ROOT =
  canonicalizeAndHash(pricedReceiveAccess).contentHash;

const transferAccess = {
  extends: DOCUMENT_PRICED_RECEIVE_DEPENDENCY_ROOT,
  version: 10,
  read: [...pricedReceiveAccess.read, 'bookedUnit', 'bookingUse'],
  write: [...pricedReceiveAccess.write, 'bookingUse', 'unitTransfer'],
} as const;
export const DOCUMENT_TRANSFER_DEPENDENCY_ROOT =
  canonicalizeAndHash(transferAccess).contentHash;

const partReturnAccess = {
  extends: DOCUMENT_TRANSFER_DEPENDENCY_ROOT,
  version: 11,
  read: [...transferAccess.read, 'returnLines', 'returnedToDate'],
  write: [...transferAccess.write, 'partReturnLineage'],
} as const;
export const DOCUMENT_PART_RETURN_DEPENDENCY_ROOT =
  canonicalizeAndHash(partReturnAccess).contentHash;

const sendBackAccess = {
  extends: DOCUMENT_PART_RETURN_DEPENDENCY_ROOT,
  version: 12,
  read: [...partReturnAccess.read, 'arrivalLines', 'sentBackToDate'],
  write: [...partReturnAccess.write, 'supplierReturnLineage'],
} as const;
export const DOCUMENT_SEND_BACK_DEPENDENCY_ROOT =
  canonicalizeAndHash(sendBackAccess).contentHash;

const COST_FAMILIES = Object.values(inputs.sources).map((s) => s.family);
const MOVEMENTS = inputs.sources.movements.family;

/** COST-HOME-1: whether this release has any of the built-in receipts, bills
 * and purchase orders. One of them there asks for all: half a set is refused
 * where the reads are checked, never read as none. */
function hasBuiltInCosts(revision: VersionedNormalizedApplicationPackage) {
  const ns = revision.package.namespace;
  return COST_FAMILIES.some(
    (family) =>
      family !== MOVEMENTS &&
      revision.entities.some(
        (e) =>
          e.lifecycle !== 'retired' && e.entityId === `${ns}:entity.${family}`,
      ),
  );
}

/** One read a stock action asks for. `costSource`: it is asked only because
 * those records say what goods cost (a tick may stand in for it). */
export interface StockRead {
  entityId: string | null;
  queryId: string | null;
  permissionId: string | null;
  resourceId: string | null;
  costSource?: true;
}

/**
 * COST-HOME-1: where the built-in records are not in the release, what goods
 * cost is said by the owner's own documents that bring goods in at a cost:
 * every one of them, header and lines, with the read each uses itself. Who may
 * not read them all is not told a cost and presses no costed step without the
 * tick. Null where the built-in ones are there: they are asked, as ever.
 */
export function ownCostSources(
  revision: VersionedNormalizedApplicationPackage,
): StockRead[] | null {
  if (hasBuiltInCosts(revision)) return null;
  const found = new Map<string, StockRead>();
  for (const operation of revision.operations) {
    if (operation.lifecycle !== 'active' || !('documentPosting' in operation))
      continue;
    const parsed = DocumentPostingBinding.safeParse(operation.documentPosting);
    if (
      !parsed.success ||
      !('effect' in parsed.data) ||
      parsed.data.effect !== 'receive' ||
      parsed.data.costing !== 'actual'
    )
      continue;
    const block = parsed.data;
    const lines = revision.relations.find(
      (r) => r.relationId === block.lines.relation,
    )?.sourceEntity.targetId;
    for (const entityId of [block.header.entity, lines]) {
      if (!entityId || found.has(entityId)) continue;
      const query = revision.queries.find(
        (q) =>
          q.sourceEntity.targetId === entityId &&
          q.queryType === 'get' &&
          q.lifecycle === 'active' &&
          q.tier === 'q0' &&
          !('readModel' in q && q.readModel) &&
          (entityId !== block.header.entity ||
            q.queryId === operation.readBack.targetId),
      );
      const permission =
        query &&
        revision.permissions.find(
          (p) =>
            p.permissionId === query.permission.targetId &&
            p.lifecycle === 'active' &&
            p.action === 'read' &&
            p.resource.targetId === query.sourceEntity.targetId,
        );
      found.set(entityId, {
        entityId,
        queryId: query?.queryId ?? null,
        permissionId: permission?.permissionId ?? null,
        resourceId: permission?.resource.targetId ?? null,
        costSource: true,
      });
    }
  }
  return [...found.values()].sort((a, b) =>
    a.entityId! < b.entityId! ? -1 : 1,
  );
}

/**
 * COST-HOME-1: the released query that states what an item costs names every
 * read the answer is worked out from. The page, an item's standard cost and a
 * report over it all ask for that one list, so an owner's own arrivals stand
 * in it too, each under its record type's ID.
 */
export function costQueryReads(
  revision: VersionedNormalizedApplicationPackage,
): ReadonlyMap<
  string,
  { kind: 'queryReference'; schemaVersion: 'v6'; targetId: string }
> {
  const reference = (targetId: string) => ({
    kind: 'queryReference' as const,
    schemaVersion: 'v6' as const,
    targetId,
  });
  const own = ownCostSources(revision);
  // Nothing brings goods in at a cost: a read that is not in the release.
  const nobody = `${revision.package.namespace}:query.no_cost_source`;
  if (own?.length === 0) return new Map([[NO_COST_SOURCE, reference(nobody)]]);
  return new Map(
    (own ?? []).map(({ entityId, queryId }) => [
      entityId!,
      reference(queryId ?? nobody),
    ]),
  );
}

export const statesItemCost = (query: object): boolean =>
  'readModel' in query &&
  (query.readModel as { binding?: unknown } | undefined)?.binding ===
    inputs.binding;

export function costReads(
  revision: VersionedNormalizedApplicationPackage,
): StockRead[] {
  const own = ownCostSources(revision);
  const lines = orderStockLines(revision);
  const model = revision.queries.find(
    (q) =>
      q.lifecycle === 'active' &&
      'readModel' in q &&
      q.readModel?.binding === inputs.binding,
  );
  const asked = Object.values(inputs.sources).filter(
    ({ family }) => own === null || family === MOVEMENTS,
  );
  const reads = asked.map(({ family, fields }): StockRead => {
    const entityId = revision.package.namespace + ':entity.' + family;
    const operands = Object.values(fields).map((field) =>
      orderStockFieldId(lines, revision.package.namespace, family, field),
    );
    const ref =
      model && 'readModel' in model
        ? model.readModel?.queries[family]
        : undefined;
    const q =
      ref &&
      revision.queries.find(
        (q) =>
          q.queryId === ref.targetId &&
          q.sourceEntity.targetId === entityId &&
          q.lifecycle === 'active' &&
          q.queryType === 'list' &&
          operands.every((id) =>
            q.selections.some((s) => s.field.targetId === id),
          ) &&
          !('readModel' in q && q.readModel) &&
          'legalEntityScope' in q &&
          q.legalEntityScope?.cardinality === 'exactlyOne' &&
          q.filter.kind === 'booleanPredicate' &&
          q.filter.value === true,
      );
    const p =
      q &&
      revision.permissions.find(
        (p) => p.permissionId === q.permission.targetId,
      );
    return {
      entityId,
      queryId: q?.queryId ?? null,
      permissionId: p?.permissionId ?? null,
      resourceId: p?.resource.targetId ?? null,
    };
  });
  return own ? [...reads, ...own] : reads;
}

/** UNIT-STOCK-1: the unconditional get, and its read permission, for the unit,
 * its item or its locations. A missing one refuses the release. */
function unitRead(
  revision: VersionedNormalizedApplicationPackage,
  entityId: string | undefined,
) {
  const permissionOf = (id: string) =>
    revision.permissions.find(
      (p) =>
        p.permissionId === id &&
        p.lifecycle === 'active' &&
        p.action === 'read' &&
        entityId === p.resource.targetId,
    );
  const query = revision.queries.find(
    (q) =>
      q.sourceEntity.targetId === entityId &&
      q.queryType === 'get' &&
      q.lifecycle === 'active' &&
      q.tier === 'q0' &&
      !('readModel' in q && q.readModel) &&
      q.filter.kind === 'booleanPredicate' &&
      q.filter.value === true &&
      permissionOf(q.permission.targetId),
  );
  const permission = query && permissionOf(query.permission.targetId);
  return {
    entityId: entityId ?? null,
    queryId: query?.queryId ?? null,
    permissionId: permission?.permissionId ?? null,
    resourceId: permission?.resource.targetId ?? null,
  };
}

interface DocumentStockOperation {
  operationId: string;
  block: Extract<DocumentPostingBinding, { effect: string }>;
  reads: StockRead[];
  factReadQueryId?: string;
}

/** The receive members, when this release declares a fresh receive. */
export function receiveMembers(
  plan: ReturnType<typeof documentStockDependencies>,
) {
  if (!plan || !('members' in plan)) return undefined;
  const { movement, transaction } = plan.members;
  return 'receive' in movement && 'receive' in transaction
    ? { movement, transaction }
    : undefined;
}

/** The immutable storage chunk binds the additive dependency set to the concrete
 * operation, its declared fields and relations and the active get permissions. */
export function documentStockDependencies(
  revision: VersionedNormalizedApplicationPackage,
) {
  const operations = revision.operations.flatMap(
    (operation): DocumentStockOperation[] => {
      const block =
        'documentPosting' in operation &&
        DocumentPostingBinding.safeParse(operation.documentPosting);
      if (
        !block ||
        !block.success ||
        !('effect' in block.data) ||
        operation.lifecycle !== 'active'
      )
        return [];
      const b = block.data;
      const relation = (id: string | undefined) =>
        revision.relations.find((r) => r.relationId === id);
      if (b.effect === 'transfer')
        return [
          {
            operationId: operation.operationId,
            block: b,
            reads: [
              b.header.entity,
              ...new Set(
                [b.roles.item, b.roles.location, b.roles.outLocation].map(
                  (id) => relation(id)?.targetEntity.targetId,
                ),
              ),
            ].map((entityId) => unitRead(revision, entityId)),
          },
        ];
      const operationOf = (id: string) =>
        revision.operations.find((o) => o.operationId === id);
      const blockOf = (id: string) => {
        const found = operationOf(id);
        const parsed =
          found &&
          'documentPosting' in found &&
          DocumentPostingBinding.safeParse(found.documentPosting);
        return parsed && parsed.success && 'effect' in parsed.data
          ? parsed.data
          : undefined;
      };
      const original =
        b.effect === 'return'
          ? operationOf(b.issueOperation)
          : b.effect === 'sendBack'
            ? operationOf(b.receiveOperation)
            : b.effect === 'takeBack'
              ? operationOf(b.sendBackOperation)
              : undefined;
      // SUPPLIER-CREDIT-1: goods come in again out of a return, whose own lines
      // are lines of an arrival: both documents are read.
      const named = original && blockOf(original.operationId);
      const issue =
        b.effect === 'issue' || b.effect === 'receive'
          ? b
          : named?.effect === 'sendBack' && b.effect === 'takeBack'
            ? blockOf(named.receiveOperation)
            : named;
      if (
        !issue ||
        (issue.effect !== 'issue' && issue.effect !== 'receive') ||
        (b.effect === 'return' && issue.effect !== 'issue') ||
        ((b.effect === 'sendBack' || b.effect === 'takeBack') &&
          issue.effect !== 'receive')
      )
        return [];
      const targets = new Set([
        b.header.entity,
        issue.header.entity,
        relation(issue.lines.relation)?.sourceEntity.targetId,
        ...((b.effect === 'return' && 'lines' in b) ||
        b.effect === 'sendBack' ||
        b.effect === 'takeBack'
          ? [b.lines.entity]
          : []),
        ...(b.effect === 'takeBack' && named?.effect === 'sendBack'
          ? [named.header.entity, named.lines.entity]
          : []),
        ...[issue.roles.item, issue.roles.location, issue.roles.costObject].map(
          (id) => relation(id)?.targetEntity.targetId,
        ),
      ]);
      const reads = [...targets].sort().map((entityId): StockRead => {
        const query = revision.queries.find(
          (q) =>
            q.sourceEntity.targetId === entityId &&
            q.queryType === 'get' &&
            q.lifecycle === 'active' &&
            q.tier === 'q0' &&
            !('readModel' in q) &&
            (entityId !== b.header.entity ||
              q.queryId === operation.readBack.targetId) &&
            (!original ||
              entityId !== (named?.header.entity ?? issue.header.entity) ||
              q.queryId === original.readBack.targetId),
        );
        const permission =
          query &&
          revision.permissions.find(
            (p) =>
              p.permissionId === query.permission.targetId &&
              (b.effect !== 'receive' ||
                (p.lifecycle === 'active' &&
                  p.action === 'read' &&
                  p.resource.targetId === entityId)),
          );
        return {
          entityId: entityId ?? null,
          queryId: query?.queryId ?? null,
          permissionId: permission?.permissionId ?? null,
          resourceId: permission?.resource.targetId ?? null,
        };
      });
      let projectFacts = false;
      if (b.costing === 'movingAverage' || b.costing === 'actual') {
        // Record gets with a row predicate keep their own operand-level policy.
        // Only unconditional reference reads can project all frozen references.
        projectFacts = reads.every((r) =>
          revision.queries.some(
            (q) =>
              q.queryId === r.queryId &&
              q.filter.kind === 'booleanPredicate' &&
              q.filter.value,
          ),
        );
        // What the document reads itself is not asked twice.
        reads.push(
          ...costReads(revision).filter(
            (r) => !r.costSource || !targets.has(r.entityId!),
          ),
        );
      }
      return [
        {
          operationId: operation.operationId,
          block: b,
          reads,
          ...(projectFacts
            ? { factReadQueryId: operation.readBack.targetId }
            : {}),
        },
      ];
    },
  );
  const priced = operations.some(
    (o) =>
      o.block.bindingVersion === STOCK_PRICED_RECEIVE_BINDING_VERSION ||
      // MAKE-STOCK-1: finished goods read what a priced arrival reads.
      o.block.bindingVersion === STOCK_FINISH_BINDING_VERSION,
  );
  const partReturn = operations.some(
    (o) => o.block.bindingVersion === STOCK_PART_RETURN_BINDING_VERSION,
  );
  const sendBack = operations.some((o) => o.block.effect === 'sendBack');
  if (
    sendBack ||
    partReturn ||
    operations.some(
      (o) => o.block.bindingVersion === STOCK_TRANSFER_BINDING_VERSION,
    )
  ) {
    const ns = revision.package.namespace;
    const m = inputs.sources.movements;
    // The transfer uses the movement's own transfer member. A receive in the
    // same release keeps its fresh member; without one none is added.
    const members = sendBack
      ? stockSendBackMembers(ns)
      : operations.some((o) => o.block.effect === 'receive')
        ? stockReceiveMembers(ns)
        : stockDocumentMembers(ns);
    return {
      ...(sendBack
        ? {
            ...sendBackAccess,
            dependencySetRoot: DOCUMENT_SEND_BACK_DEPENDENCY_ROOT,
          }
        : partReturn
          ? {
              ...partReturnAccess,
              dependencySetRoot: DOCUMENT_PART_RETURN_DEPENDENCY_ROOT,
            }
          : {
              ...transferAccess,
              dependencySetRoot: DOCUMENT_TRANSFER_DEPENDENCY_ROOT,
            }),
      members: {
        ...members,
        reversalField: ns + ':field.' + m.family + '_' + m.fields.reversal,
      },
      operations,
    };
  }
  if (
    priced ||
    operations.some(
      (o) => o.block.bindingVersion === STOCK_RECEIVE_BINDING_VERSION,
    )
  ) {
    const ns = revision.package.namespace;
    const m = inputs.sources.movements;
    return {
      ...(priced
        ? {
            ...pricedReceiveAccess,
            dependencySetRoot: DOCUMENT_PRICED_RECEIVE_DEPENDENCY_ROOT,
          }
        : {
            ...receiveAccess,
            dependencySetRoot: DOCUMENT_RECEIVE_DEPENDENCY_ROOT,
          }),
      members: {
        ...stockReceiveMembers(ns),
        reversalField: ns + ':field.' + m.family + '_' + m.fields.reversal,
      },
      operations,
    };
  }
  if (operations.some((o) => o.block.bindingVersion === 'documentStock/v3')) {
    const ns = revision.package.namespace;
    const m = inputs.sources.movements;
    return {
      ...valuedAccess,
      dependencySetRoot: DOCUMENT_VALUED_DEPENDENCY_ROOT,
      members: {
        ...stockDocumentMembers(ns),
        reversalField: ns + ':field.' + m.family + '_' + m.fields.reversal,
      },
      operations,
    };
  }
  if (operations.some((o) => o.block.bindingVersion === 'documentStock/v2'))
    return {
      ...mirrorAccess,
      dependencySetRoot: DOCUMENT_RETURN_DEPENDENCY_ROOT,
      members: stockDocumentMembers(revision.package.namespace),
      operations,
    };
  return operations.length
    ? {
        ...access,
        dependencySetRoot: DOCUMENT_STOCK_DEPENDENCY_ROOT,
        operations,
      }
    : undefined;
}
