/**
 * OWNER-SEAT-1: the engine grants a registered capability needs, keyed by
 * capability (and, for a read model, its binding) only. The executor
 * factories' `engineGrants` and `reportReadRegistration` are the source; this
 * list is their data mirror for code that cannot load an executor (the role
 * guide), and `platform.capability_engine_grants` (migration 0184) is the SQL
 * mirror. `staff-owner-seat-boundaries.test.ts` pins all three equal.
 */
export interface CapabilityEngineGrant {
  readonly capabilityId: string;
  /** '' for an operation's capability; the read model's binding otherwise. */
  readonly binding: string;
  readonly permissionId: string;
  readonly resourceId: string;
}

const L = 'northstar.ledger:';
const row = (
  capability: string,
  permission: string,
  resource: string,
  binding = '',
): CapabilityEngineGrant =>
  Object.freeze({
    capabilityId: L + 'capability.' + capability,
    binding,
    permissionId: L + 'permission.' + permission,
    resourceId: L + 'capability.' + resource,
  });

export const CAPABILITY_ENGINE_GRANTS: readonly CapabilityEngineGrant[] =
  Object.freeze([
    row('ledger_books_start', 'books_configure', 'books'),
    row('ledger_account_put', 'books_configure', 'books'),
    row('ledger_map_put', 'books_configure', 'books'),
    row('ledger_chart_setup', 'books_configure', 'books'),
    row('ledger_books_close', 'books_close', 'books'),
    row('ledger_books_close', 'journal_read', 'journal'),
    row('ledger_books_reopen', 'books_reopen', 'books'),
    row('general_ledger', 'journal_post', 'journal'),
    row(
      'ledger_report_read',
      'journal_read',
      'journal',
      L + 'read_model.journal_inquiry_v1',
    ),
  ]);

type Json = unknown;
const at = (value: Json, ...path: string[]): Json =>
  path.reduce<Json>(
    (node, key) =>
      typeof node === 'object' && node !== null
        ? (node as Record<string, Json>)[key]
        : undefined,
    value,
  );

/**
 * The engine grants owed to a holder of `held` permission IDs in a normalized
 * definition: for each active operation of a held permission whose effect is a
 * registered capability, and each active query of a held permission whose read
 * model is registered, that registration's grants not already held.
 */
export function engineGrantsForDefinition(
  definition: {
    readonly operations?: readonly Json[];
    readonly queries?: readonly Json[];
  },
  held: ReadonlySet<string>,
): readonly (readonly [string, string])[] {
  const owed = new Map<string, readonly [string, string]>();
  for (const grant of CAPABILITY_ENGINE_GRANTS) {
    if (held.has(grant.permissionId)) continue;
    const reached =
      grant.binding === ''
        ? (definition.operations ?? []).some(
            (op) =>
              at(op, 'lifecycle') !== 'retired' &&
              at(op, 'effect', 'kind') === 'registeredCapabilityEffect' &&
              at(op, 'effect', 'capability', 'targetId') ===
                grant.capabilityId &&
              held.has(String(at(op, 'permission', 'targetId'))),
          )
        : (definition.queries ?? []).some(
            (query) =>
              at(query, 'lifecycle') !== 'retired' &&
              at(query, 'readModel', 'capability', 'targetId') ===
                grant.capabilityId &&
              at(query, 'readModel', 'binding') === grant.binding &&
              held.has(String(at(query, 'permission', 'targetId'))),
          );
    if (reached)
      owed.set(grant.permissionId + '\u0000' + grant.resourceId, [
        grant.permissionId,
        grant.resourceId,
      ]);
  }
  return [...owed.values()];
}
