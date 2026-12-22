import { STATED_TOTAL_CAPABILITY } from '../../packages/canonical-model/src/stated-total.js';
import type { Authored } from './line-totals-fixture.js';

/** Isolate a lower operation reader on the composed fixture. The comparison
 * query becomes a stored query, so omit the detail layout that reads its metrics. */
export function withoutStatedTotal<T extends Authored>(authored: T): T {
  const source: Authored = structuredClone(authored);
  const overridePermissions = new Set<string>();
  for (const rule of source.resolvedValues ?? []) {
    if (rule.selectionPolicy)
      overridePermissions.add(rule.selectionPolicy.overridePermissionId);
    delete rule.selectionPolicy;
    for (const match of rule.tiers.tables.match) delete match.allowedValues;
  }
  source.permissions = source.permissions.filter(
    (permission: Authored) => !overridePermissions.has(permission.permissionId),
  );
  source.capabilityRequirements = source.capabilityRequirements.filter(
    (requirement: Authored) =>
      requirement.capabilityId !== STATED_TOTAL_CAPABILITY,
  );
  for (const query of source.queries as Authored[]) {
    if (query.readModel?.binding !== STATED_TOTAL_CAPABILITY) continue;
    delete query.readModel;
    for (const surface of source.surfaces as Authored[]) {
      if (surface.dataSource?.targetId === query.queryId)
        delete surface.composition;
    }
  }
  return source as T;
}

/** A fixture that measures readers below ranked price resolution. */
export function withoutCommerceReaders<T extends Authored>(authored: T): T {
  const source = withoutStatedTotal(authored);
  delete source.resolvedValues;
  return withoutAccountChoice(source) as T;
}

/**
 * ACCOUNT-MAP-1: the shipped "Choose account" operation and its page need the
 * account-map reader, above the readers these fixtures measure. A fixture's
 * own operation over the same capability keeps it. The permission stays: the
 * package's permission bindings still name it.
 */
function withoutAccountChoice(source: Authored): Authored {
  const choice = ':operation.bookkeeping_account_choose';
  const removed = (source.operations as Authored[]).find((operation) =>
    operation.operationId.endsWith(choice),
  );
  if (!removed) return source;
  source.operations = source.operations.filter(
    (operation: Authored) => operation !== removed,
  );
  source.surfaces = source.surfaces.filter(
    (surface: Authored) => !JSON.stringify(surface).includes(choice),
  );
  const operations = source.operations as Authored[];
  const capability = removed.effect.capability.targetId;
  if (!operations.some((o) => o.effect?.capability?.targetId === capability))
    source.capabilityRequirements = source.capabilityRequirements.filter(
      (c: Authored) => c.capabilityId !== capability,
    );
  return source;
}
