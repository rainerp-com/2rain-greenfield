import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import type { RollupDeclaration } from './line-totals-schema.js';
import { declaredAggregateWrite } from './custody.js';

type PackageV6 = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;

/**
 * G13's classifier for a direct server write. An opaque capability may insert
 * records in its target's module and dependents of that target. An explicit
 * bound covers only its own child and exact parent relation. Other writers
 * remain in the set even when a bounded operation also writes the child.
 */
export function directlyWrittenEntityIds(
  revision: Pick<
    PackageV6,
    'relations' | 'entities' | 'operations' | 'permissions' | 'queries'
  >,
  bound?: Pick<RollupDeclaration, 'entityId' | 'relationId' | 'maximumLines'>,
): ReadonlySet<string> {
  const entities = new Map<string, PackageV6['entities'][number]>(
    revision.entities.map((entity) => [entity.entityId, entity] as const),
  );
  const permissions = new Map<string, PackageV6['permissions'][number]>(
    revision.permissions.map(
      (permission) => [permission.permissionId, permission] as const,
    ),
  );
  const queries = new Map<string, PackageV6['queries'][number]>(
    revision.queries.map((query) => [query.queryId, query] as const),
  );
  const targets = new Set<string>();
  const declaredWrites = new Set<string>();
  for (const operation of revision.operations) {
    if (operation.effect.kind !== 'registeredCapabilityEffect') continue;
    const write = declaredAggregateWrite(operation);
    if (write) {
      // This writer inserts the parent. It caps its child only on the stated
      // parent relation, under the lock used for that exact aggregate.
      declaredWrites.add(write.parentEntityId);
      if (
        !bound ||
        write.parentEntityId !== bound.entityId ||
        write.relationId !== bound.relationId ||
        write.maximumLines !== bound.maximumLines
      )
        declaredWrites.add(write.childEntityId);
      continue;
    }
    const resource = permissions.get(operation.permission.targetId)?.resource;
    if (resource) targets.add(resource.targetId);
    const readBack = queries.get(operation.readBack.targetId);
    if (readBack && 'sourceEntity' in readBack)
      targets.add(readBack.sourceEntity.targetId);
  }
  const targetModules = new Set(
    [...targets].flatMap((entityId) => {
      const entity = entities.get(entityId);
      return entity ? [entity.module.targetId] : [];
    }),
  );
  const out = new Set<string>(
    revision.entities
      .filter((entity) => targetModules.has(entity.module.targetId))
      .map((entity) => entity.entityId),
  );
  for (const target of targets) if (entities.has(target)) out.add(target);
  for (let grew = true; grew;) {
    grew = false;
    for (const relation of revision.relations)
      if (
        out.has(relation.targetEntity.targetId) &&
        !out.has(relation.sourceEntity.targetId)
      ) {
        out.add(relation.sourceEntity.targetId);
        grew = true;
      }
  }
  const roles = revision as {
    openItems?: readonly {
      readonly entityId: string;
      readonly lines?: { readonly relationId: string } | undefined;
    }[];
    openItemApplications?: readonly { readonly entityId: string }[];
  };
  for (const item of roles.openItems ?? []) {
    out.add(item.entityId);
    const lines = item.lines
      ? revision.relations.find(
          (relation) => relation.relationId === item.lines!.relationId,
        )
      : undefined;
    if (lines) out.add(lines.sourceEntity.targetId);
  }
  for (const application of roles.openItemApplications ?? [])
    out.add(application.entityId);
  for (const id of declaredWrites) out.add(id);
  return out;
}
