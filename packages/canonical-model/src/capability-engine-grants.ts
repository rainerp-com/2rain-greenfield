/**
 * OWNER-SEAT-1: the engine grants a registered capability needs, keyed by
 * capability (and, for a read model, its binding) only. The executor
 * factories' `engineGrants` and `reportReadRegistration` are the source; this
 * list is their data mirror for code that cannot load an executor (the role
 * guide), and `platform.capability_engine_grants` (migration 0192) is the SQL
 * mirror. `staff-owner-seat-boundaries.test.ts` pins all three equal.
 */
export interface CapabilityEngineGrant {
  readonly capabilityId: string;
  /** '' for an operation's capability; the read model's binding otherwise. */
  readonly binding: string;
  readonly permissionId: string;
  readonly resourceId: string;
  /**
   * Owner ruling 2026-12-18: no role receives this capability implicitly. A
   * role's "all" skips the app permission of every operation whose effect is
   * it; only a role naming that permission (or the owner seat) holds it.
   */
  readonly explicitOnly: boolean;
}

const L = 'northstar.ledger:';
const row = (
  capability: string,
  permission: string,
  resource: string,
  binding = '',
  explicitOnly = false,
): CapabilityEngineGrant =>
  Object.freeze({
    capabilityId: L + 'capability.' + capability,
    binding,
    permissionId: L + 'permission.' + permission,
    resourceId: L + 'capability.' + resource,
    explicitOnly,
  });

export const CAPABILITY_ENGINE_GRANTS: readonly CapabilityEngineGrant[] =
  Object.freeze([
    row('ledger_books_start', 'books_configure', 'books'),
    row('ledger_account_put', 'books_configure', 'books'),
    // SALES-TAX-T1 (migration 0296; owner, 2026-12-24): whoever may set up the
    // accounts may enter tax rates and the company's tax numbers.
    ...[
      'tax_catalog_read',
      'tax_catalog_write',
      'registration_read',
      'registration_write',
    ].map((permission) =>
      Object.freeze({
        capabilityId: L + 'capability.ledger_account_put',
        binding: '',
        permissionId: 'northstar.tax:permission.' + permission,
        resourceId: 'northstar.tax:capability.tax_catalog',
        explicitOnly: false,
      }),
    ),
    row('ledger_map_put', 'books_configure', 'books'),
    row('ledger_chart_setup', 'books_configure', 'books'),
    row('ledger_books_close', 'books_close', 'books'),
    row('ledger_books_close', 'journal_read', 'journal'),
    row('ledger_books_reopen', 'books_reopen', 'books'),
    row('general_ledger', 'journal_post', 'journal'),
    // STOCK-ACCOUNT-SETUP-1 (migration 0193): explicit-only.
    row('ledger_stock_setup', 'stock_setup', 'books', '', true),
    // INTERCOMPANY-2 (0192's catalog, batch 245). Post and reverse are
    // explicit-only (ENGINE-GRANTS-EXPLICIT-1, migration 0201).
    row('ledger_intercompany_designate', 'books_configure', 'books'),
    row('ledger_intercompany_designate', 'journal_read', 'journal'),
    row('ledger_intercompany_post', 'intercompany_post', 'journal', '', true),
    row('ledger_intercompany_post', 'journal_read', 'journal', '', true),
    row(
      'ledger_intercompany_reverse',
      'intercompany_post',
      'journal',
      '',
      true,
    ),
    // DEFERRED-REVENUE-1 (migration 0198).
    row('ledger_recognition_run', 'recognition_run', 'books'),
    row('ledger_recognition_reverse', 'recognition_run', 'books'),
    // BANK-RECONCILIATION-1 (migration 0199), explicit-only (0201).
    row('bank_deposit', 'bank_deposit', 'bank', '', true),
    row('bank_deposit_void', 'bank_deposit', 'bank', '', true),
    row('bank_statement', 'bank_reconcile', 'bank', '', true),
    row('bank_match', 'bank_reconcile', 'bank', '', true),
    row('bank_line_post', 'bank_reconcile', 'bank', '', true),
    row('bank_complete', 'bank_reconcile', 'bank', '', true),
    row('bank_reopen', 'bank_unreconcile', 'bank', '', true),
    row('bank_discard', 'bank_reconcile', 'bank', '', true),
    // FIXED-ASSETS-WIRING-1 (migration 0206): explicit-only.
    row(
      'ledger_fixed_asset_accounts',
      'assets_configure',
      'fixed_assets',
      '',
      true,
    ),
    row(
      'ledger_fixed_asset_register',
      'assets_configure',
      'fixed_assets',
      '',
      true,
    ),
    row(
      'ledger_fixed_asset_run',
      'assets_depreciate',
      'fixed_assets',
      '',
      true,
    ),
    row(
      'ledger_fixed_asset_dispose',
      'assets_dispose',
      'fixed_assets',
      '',
      true,
    ),
    // CURRENCY-1 (migration 0416): who types rates is named, never implied.
    row('currency_setup', 'books_configure', 'books'),
    row('currency_rate', 'currency_rates_write', 'currency', '', true),
    row('currency_account', 'books_configure', 'books'),
    row('currency_exchange', 'journal_post', 'journal'),
    row('currency_exchange_void', 'journal_post', 'journal'),
    row('currency_month_end', 'journal_post', 'journal'),
    // SUPPLIER-RETURN-1 (migration 0234): explicit-only, and its engine grant
    // is the operation's own permission, so it adds no further right.
    Object.freeze({
      capabilityId: 'northstar.returns:capability.supplier_return',
      binding: '',
      permissionId: 'northstar.app:permission.goods_receipt_return',
      resourceId: 'northstar.app:entity.goods_receipt',
      explicitOnly: true,
    }),
    row(
      'ledger_report_read',
      'journal_read',
      'journal',
      L + 'read_model.journal_inquiry_v1',
    ),
  ]);

import { byNameOnlyPermissions } from './permission-by-name.js';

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
 * The app permissions a role's "all" never includes: those guarding any
 * operation (whatever its lifecycle) whose effect is an explicit-only
 * capability. Mirrors `explicit` in north_star_internal.staff_selected_grants.
 */
export function explicitOnlyPermissions(definition: {
  readonly operations?: readonly Json[];
  readonly permissions?: readonly Json[];
}): ReadonlySet<string> {
  const explicit = new Set(
    CAPABILITY_ENGINE_GRANTS.filter(
      (grant) => grant.explicitOnly && grant.binding === '',
    ).map((grant) => grant.capabilityId),
  );
  const permissions = new Set<string>();
  for (const op of definition.operations ?? []) {
    const permission = at(op, 'permission', 'targetId');
    if (
      at(op, 'effect', 'kind') === 'registeredCapabilityEffect' &&
      explicit.has(String(at(op, 'effect', 'capability', 'targetId'))) &&
      typeof permission === 'string'
    )
      permissions.add(permission);
  }
  // LABOUR-COST-1: a permission declared given by name only (0216's
  // `permission_by_name_only`, the same set staff_selected_grants excludes).
  for (const permission of byNameOnlyPermissions(definition))
    permissions.add(permission);
  return permissions;
}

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
