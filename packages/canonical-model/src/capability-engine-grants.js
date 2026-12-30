const L = 'northstar.ledger:';
const row = (capability, permission, resource, binding = '', explicitOnly = false) => Object.freeze({
    capabilityId: L + 'capability.' + capability,
    binding,
    permissionId: L + 'permission.' + permission,
    resourceId: L + 'capability.' + resource,
    explicitOnly,
});
export const CAPABILITY_ENGINE_GRANTS = Object.freeze([
    row('ledger_books_start', 'books_configure', 'books'),
    row('ledger_account_put', 'books_configure', 'books'),
    // SALES-TAX-T1 (migration 0296; owner, 2026-12-24): whoever may set up the
    // accounts may enter tax rates and the company's tax numbers.
    ...[
        'tax_catalog_read',
        'tax_catalog_write',
        'registration_read',
        'registration_write',
    ].map((permission) => Object.freeze({
        capabilityId: L + 'capability.ledger_account_put',
        binding: '',
        permissionId: 'northstar.tax:permission.' + permission,
        resourceId: 'northstar.tax:capability.tax_catalog',
        explicitOnly: false,
    })),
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
    row('ledger_intercompany_reverse', 'intercompany_post', 'journal', '', true),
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
    row('ledger_fixed_asset_accounts', 'assets_configure', 'fixed_assets', '', true),
    row('ledger_fixed_asset_register', 'assets_configure', 'fixed_assets', '', true),
    row('ledger_fixed_asset_run', 'assets_depreciate', 'fixed_assets', '', true),
    row('ledger_fixed_asset_dispose', 'assets_dispose', 'fixed_assets', '', true),
    // SUPPLIER-RETURN-1 (migration 0234): explicit-only, and its engine grant
    // is the operation's own permission, so it adds no further right.
    Object.freeze({
        capabilityId: 'northstar.returns:capability.supplier_return',
        binding: '',
        permissionId: 'northstar.app:permission.goods_receipt_return',
        resourceId: 'northstar.app:entity.goods_receipt',
        explicitOnly: true,
    }),
    row('ledger_report_read', 'journal_read', 'journal', L + 'read_model.journal_inquiry_v1'),
]);
import { byNameOnlyPermissions } from './permission-by-name.js';
const at = (value, ...path) => path.reduce((node, key) => typeof node === 'object' && node !== null
    ? node[key]
    : undefined, value);
/**
 * The app permissions a role's "all" never includes: those guarding any
 * operation (whatever its lifecycle) whose effect is an explicit-only
 * capability. Mirrors `explicit` in north_star_internal.staff_selected_grants.
 */
export function explicitOnlyPermissions(definition) {
    const explicit = new Set(CAPABILITY_ENGINE_GRANTS.filter((grant) => grant.explicitOnly && grant.binding === '').map((grant) => grant.capabilityId));
    const permissions = new Set();
    for (const op of definition.operations ?? []) {
        const permission = at(op, 'permission', 'targetId');
        if (at(op, 'effect', 'kind') === 'registeredCapabilityEffect' &&
            explicit.has(String(at(op, 'effect', 'capability', 'targetId'))) &&
            typeof permission === 'string')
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
export function engineGrantsForDefinition(definition, held) {
    const owed = new Map();
    for (const grant of CAPABILITY_ENGINE_GRANTS) {
        if (held.has(grant.permissionId))
            continue;
        const reached = grant.binding === ''
            ? (definition.operations ?? []).some((op) => at(op, 'lifecycle') !== 'retired' &&
                at(op, 'effect', 'kind') === 'registeredCapabilityEffect' &&
                at(op, 'effect', 'capability', 'targetId') ===
                    grant.capabilityId &&
                held.has(String(at(op, 'permission', 'targetId'))))
            : (definition.queries ?? []).some((query) => at(query, 'lifecycle') !== 'retired' &&
                at(query, 'readModel', 'capability', 'targetId') ===
                    grant.capabilityId &&
                at(query, 'readModel', 'binding') === grant.binding &&
                held.has(String(at(query, 'permission', 'targetId'))));
        if (reached)
            owed.set(grant.permissionId + '\u0000' + grant.resourceId, [
                grant.permissionId,
                grant.resourceId,
            ]);
    }
    return [...owed.values()];
}
