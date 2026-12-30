import { agentDelegationOf, standingAuthorityOf, } from '../../runtime/src/request-context.js';
import { authorizeCurrentPolicy, trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { LEDGER_ACCOUNT_PUT_CAPABILITY } from './ledger-capability-executor.js';
import { withTrustedRequestRead } from './request-context.js';
import { PostgresTaxCatalog, TaxCatalogRefusal, TAX_CATALOG_READ_BINDING, TAX_CATALOG_RESOURCE_ID, TAX_CATALOG_WRITE_BINDING, TAX_REGISTRATION_READ_BINDING, TAX_REGISTRATION_WRITE_BINDING, } from './tax-catalog.js';
const RATES = [
    TAX_CATALOG_READ_BINDING.permissionId,
    TAX_CATALOG_WRITE_BINDING.permissionId,
];
const COMPANY = [
    TAX_CATALOG_READ_BINDING.permissionId,
    TAX_REGISTRATION_READ_BINDING.permissionId,
    TAX_REGISTRATION_WRITE_BINDING.permissionId,
];
/** The same three revocation checks as every live policy decision. */
const HELD_RIGHTS = `SELECT DISTINCT g.permission_id AS permission, m.legal_entity_id AS company
  FROM platform.current_policy_memberships m
  JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
  JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
 WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
   AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
   AND ((g.resource_id = $4 AND g.permission_id = ANY($5)) OR g.permission_id = $6)`;
export function taxSettingsScreens(pool, policy) {
    const catalog = new PostgresTaxCatalog(pool, policy);
    const accountOperation = (view) => parsePinnedOperationCatalog(view.projections.operation.payload).find((operation) => operation.lifecycle === 'active' &&
        operation.effect.kind === 'registeredCapabilityEffect' &&
        operation.effect.capability.targetId === LEDGER_ACCOUNT_PUT_CAPABILITY);
    const held = async (view) => {
        const operation = accountOperation(view);
        if (!operation)
            return null;
        const context = trustedContextForRequestRuntimeView(view);
        const rows = await withTrustedRequestRead(pool, context, async (client) => (await client.query(HELD_RIGHTS, [
            context.tenantId,
            context.environmentId,
            context.principalId,
            TAX_CATALOG_RESOURCE_ID,
            [...new Set([...RATES, ...COMPANY])],
            operation.permissionId,
        ])).rows);
        /** Every one of these rights, each held for this company (or for all). */
        const all = (permissions, company) => permissions.every((permission) => rows.some((row) => row.permission === permission &&
            (row.company === null || row.company === company)));
        return { all, rows, put: operation.permissionId };
    };
    const requirePerson = (view) => {
        // The runtime's own two claims of somebody other than a person acting.
        const context = trustedContextForRequestRuntimeView(view);
        if (agentDelegationOf(context) ?? standingAuthorityOf(context))
            throw new TaxCatalogRefusal('tax.personRequired');
    };
    return {
        requirePerson,
        readSettings: (view, company) => catalog.readSettings(view, company),
        readProofs: (view, company, customers) => catalog.readProofs(view, company, customers),
        review: (view, action, proposal, company) => catalog.review(view, action, proposal, company),
        async confirm(view, reviewed, company) {
            requirePerson(view);
            return catalog.confirm(view, reviewed, company);
        },
        putAccount: (view) => accountOperation(view)?.operationId ?? null,
        async offered(view) {
            if (!accountOperation(view))
                return false;
            // Asked on every page: for who holds the rights in every company the
            // page's own read snapshot already has the answer (SPEED-1).
            const { decision } = await authorizeCurrentPolicy(policy, view, TAX_REGISTRATION_WRITE_BINDING.permissionId, { kind: 'semanticOperationEligibilityPolicyInput' });
            if (decision === 'ALLOW')
                return true;
            const rights = await held(view);
            return (rights !== null &&
                rights.rows.some(({ permission, company }) => permission === rights.put || rights.all(COMPANY, company)));
        },
        async standing(view, companies) {
            const rights = await held(view);
            if (!rights)
                return { allCompanies: false, ready: [], waiting: [] };
            const ready = companies.filter((id) => rights.all(COMPANY, id));
            return {
                allCompanies: rights.all(RATES, null),
                ready,
                waiting: companies.filter((id) => !ready.includes(id) && rights.all([rights.put], id)),
            };
        },
    };
}
