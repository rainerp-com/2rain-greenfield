import type { Pool } from 'pg';

import { whoActs } from '../../runtime/src/request-context.js';
import {
  authorizeCurrentPolicy,
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { FirstDay } from '../../canonical-model/src/first-day-words.js';
import { firstDayOf } from './first-day.js';
import { LEDGER_ACCOUNT_PUT_CAPABILITY } from './ledger-capability-executor.js';
import { withTrustedRequestRead } from './request-context.js';
import {
  PostgresTaxCatalog,
  TaxCatalogRefusal,
  TAX_CATALOG_READ_BINDING,
  TAX_CATALOG_RESOURCE_ID,
  TAX_CATALOG_WRITE_BINDING,
  TAX_REGISTRATION_READ_BINDING,
  TAX_REGISTRATION_WRITE_BINDING,
} from './tax-catalog.js';

/**
 * SALES-TAX-T2: what the Sales tax page asks of the tax catalog. It gives no
 * right: it says which of the person's own live rights the page may offer, and
 * the catalog and "Put account" decide again on every read and every yes.
 */
export interface TaxStanding {
  /** May enter rates, taxes and places, which every company shares. */
  readonly allCompanies: boolean;
  /** Companies whose numbers and accounts this person may keep. */
  readonly ready: readonly string[];
  /** May set up the accounts there, but the tax rights have not come yet. */
  readonly waiting: readonly string[];
}

export interface TaxSettingsScreens extends Pick<
  PostgresTaxCatalog,
  'readSettings' | 'readProofs' | 'review' | 'confirm'
> {
  /**
   * Every yes of the page passes here first, for the catalog and for the
   * account of a tax: only a person gives it. An AI employee may prepare a
   * review within its asker's rights; it never confirms one.
   */
  requirePerson(view: RequestRuntimeView): void;
  /** Whether the menu names the page for this person. */
  offered(view: RequestRuntimeView): Promise<boolean>;
  standing(
    view: RequestRuntimeView,
    companies: readonly string[],
  ): Promise<TaxStanding>;
  /** The application's own "Put account"; null where no page has it. */
  putAccount(view: RequestRuntimeView): string | null;
  /** BOOKS-WORDS-1: whether the page may speak of books and accounts. */
  firstDay(view: RequestRuntimeView, company: string): Promise<FirstDay>;
}

interface HeldRight {
  readonly permission: string;
  /** Null for every company. */
  readonly company: string | null;
}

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

export function taxSettingsScreens(
  pool: Pool,
  policy: CurrentPolicyGateway,
): TaxSettingsScreens {
  const catalog = new PostgresTaxCatalog(pool, policy);
  /** BOOKS-PARTS-1: its right decides who sets up accounts, whether or not a
   * page has the button. */
  const accountOperation = (view: RequestRuntimeView) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      (operation) =>
        operation.effect.kind === 'registeredCapabilityEffect' &&
        operation.effect.capability.targetId === LEDGER_ACCOUNT_PUT_CAPABILITY,
    );
  const held = async (view: RequestRuntimeView) => {
    const operation = accountOperation(view);
    if (!operation) return null;
    const context = trustedContextForRequestRuntimeView(view);
    const rows = await withTrustedRequestRead(
      pool,
      context,
      async (client) =>
        (
          await client.query<HeldRight>(HELD_RIGHTS, [
            context.tenantId,
            context.environmentId,
            context.principalId,
            TAX_CATALOG_RESOURCE_ID,
            [...new Set([...RATES, ...COMPANY])],
            operation.permissionId,
          ])
        ).rows,
    );
    /** Every one of these rights, each held for this company (or for all). */
    const all = (permissions: readonly string[], company: string | null) =>
      permissions.every((permission) =>
        rows.some(
          (row) =>
            row.permission === permission &&
            (row.company === null || row.company === company),
        ),
      );
    return { all, rows, put: operation.permissionId };
  };
  const requirePerson = (view: RequestRuntimeView) => {
    const context = trustedContextForRequestRuntimeView(view);
    if (whoActs(context).kind !== 'person')
      throw new TaxCatalogRefusal('tax.personRequired');
  };
  return {
    requirePerson,
    readSettings: (view, company) => catalog.readSettings(view, company),
    readProofs: (view, company, customers) =>
      catalog.readProofs(view, company, customers),
    review: (view, action, proposal, company) =>
      catalog.review(view, action, proposal, company),
    async confirm(view, reviewed, company) {
      requirePerson(view);
      return catalog.confirm(view, reviewed, company);
    },
    putAccount: (view) => {
      const operation = accountOperation(view);
      return operation?.lifecycle === 'active' ? operation.operationId : null;
    },
    firstDay: (view, company) =>
      withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => firstDayOf(client, company),
      ),
    async offered(view) {
      if (!accountOperation(view)) return false;
      // Asked on every page: for who holds the rights in every company the
      // page's own read snapshot already has the answer (SPEED-1).
      const { decision } = await authorizeCurrentPolicy(
        policy,
        view,
        TAX_REGISTRATION_WRITE_BINDING.permissionId,
        { kind: 'semanticOperationEligibilityPolicyInput' },
      );
      if (decision === 'ALLOW') return true;
      const rights = await held(view);
      return (
        rights !== null &&
        rights.rows.some(
          ({ permission, company }) =>
            permission === rights.put || rights.all(COMPANY, company),
        )
      );
    },
    async standing(view, companies) {
      const rights = await held(view);
      if (!rights) return { allCompanies: false, ready: [], waiting: [] };
      const ready = companies.filter((id) => rights.all(COMPANY, id));
      return {
        allCompanies: rights.all(RATES, null),
        ready,
        waiting: companies.filter(
          (id) => !ready.includes(id) && rights.all([rights.put], id),
        ),
      };
    },
  };
}
