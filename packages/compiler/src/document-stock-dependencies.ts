import { stockDocumentMembers } from '../../canonical-model/src/inventory-document-posting.js';
import {
  canonicalizeAndHash,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { DocumentPostingBinding } from '../../canonical-model/src/document-posting-schema.js';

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

/** The immutable storage chunk binds the additive dependency set to the concrete
 * operation, its declared fields and relations and the active get permissions. */
export function documentStockDependencies(
  revision: VersionedNormalizedApplicationPackage,
) {
  const operations = revision.operations.flatMap((operation) => {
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
    const original =
      b.effect === 'return' &&
      revision.operations.find((o) => o.operationId === b.issueOperation);
    const parsed =
      original &&
      'documentPosting' in original &&
      DocumentPostingBinding.safeParse(original.documentPosting);
    const issue =
      b.effect === 'issue'
        ? b
        : parsed &&
            parsed.success &&
            'effect' in parsed.data &&
            parsed.data.effect === 'issue'
          ? parsed.data
          : null;
    if (!issue) return [];
    const targets = new Set([
      b.header.entity,
      issue.header.entity,
      relation(issue.lines.relation)?.sourceEntity.targetId,
      ...[issue.roles.item, issue.roles.location, issue.roles.costObject].map(
        (id) => relation(id)?.targetEntity.targetId,
      ),
    ]);
    const reads = [...targets].sort().map((entityId) => {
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
            entityId !== issue.header.entity ||
            q.queryId === original.readBack.targetId),
      );
      const permission =
        query &&
        revision.permissions.find(
          (p) => p.permissionId === query.permission.targetId,
        );
      return {
        entityId: entityId ?? null,
        queryId: query?.queryId ?? null,
        permissionId: permission?.permissionId ?? null,
        resourceId: permission?.resource.targetId ?? null,
      };
    });
    return [{ operationId: operation.operationId, block: b, reads }];
  });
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
