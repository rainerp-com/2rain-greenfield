import assert from 'node:assert/strict';
import type { Pool, PoolClient } from 'pg';
import { currentPolicyBindingsFromPermissions } from '../../packages/postgres-provider/src/current-policy.js';

/**
 * FROM-BLANK-JOURNEYS-1. The program scoreboard: every step of a from-blank
 * journey that the signed-in owner or the invited second person cannot yet do
 * through a signed-in request. Each debt is one function below; existing
 * helpers route the step through it, and a journey records each one it used
 * on the fixture's ledger. Removing a debt is a one-line change to this list
 * and to each journey's expected set.
 */
export const FROM_BLANK_DEBTS = Object.freeze([
  'operatorInstallsTenantWithCompany',
  'fixtureSeedsFirstLocation',
  'operatorInvitesFirstOwner',
  'operatorGrantsOwnerInstalledPermissions',
  'operatorGrantsCustomizeAuthor',
  'operatorMakesReviewerEligible',
  'serviceAppliesReviewerDecision',
  'fixtureFabricatesReviewer',
  'serviceActivatesApprovedRelease',
  'serviceMaterializesApprovedStorage',
  'operatorGrantsPublishedPermission',
  'operatorGrantsTemporaryBookkeeper',
  'operatorDesignatesStockAccounts',
  'operatorDesignatesCostOfSales',
  'operatorEnablesStockBooksRoute',
  'serviceSendsOwnerCommand',
] as const);

export type FromBlankDebt = (typeof FROM_BLANK_DEBTS)[number];

/** The debts one journey used, in list order. */
export class DebtLedger {
  readonly #used = new Set<FromBlankDebt>();
  record(debt: FromBlankDebt) {
    assert.ok(FROM_BLANK_DEBTS.includes(debt), 'unlisted debt ' + debt);
    this.#used.add(debt);
  }
  used(): FromBlankDebt[] {
    return FROM_BLANK_DEBTS.filter((debt) => this.#used.has(debt));
  }
}

/** Each journey states the exact set of debts it relied on. */
export function assertDebts(
  ledger: DebtLedger,
  expected: readonly FromBlankDebt[],
) {
  assert.deepEqual(
    ledger.used(),
    FROM_BLANK_DEBTS.filter((debt) => expected.includes(debt)),
    'the journey used a different set of operator or service steps',
  );
}

type Ledger = DebtLedger | undefined;
const via =
  (debt: FromBlankDebt) =>
  <T>(debts: Ledger, run: () => Promise<T>): Promise<T> => {
    debts?.record(debt);
    return run();
  };

// A real owner cannot create their own tenant, environment and company: the
// test installs the release and provisions the company scope as the operator.
export const operatorInstallsTenantWithCompany = via(
  'operatorInstallsTenantWithCompany',
);

// A real owner cannot create the first location from a blank company: a
// fixture role seeds it, and the Builder is opened from that location's page.
export const fixtureSeedsFirstLocation = via('fixtureSeedsFirstLocation');

// A real owner cannot sign up: the operator issues the first owner invitation.
export const operatorInvitesFirstOwner = via('operatorInvitesFirstOwner');

// A real owner does not get the installed permissions by signing in: the
// operator grants every installed permission to the owner role.
export const operatorGrantsOwnerInstalledPermissions = via(
  'operatorGrantsOwnerInstalledPermissions',
);

// A real owner cannot give themselves the Customize author grant.
export const operatorGrantsCustomizeAuthor = via(
  'operatorGrantsCustomizeAuthor',
);

// A real owner cannot make an invited person a reviewer: the operator adds
// the decision membership and the release approver eligibility.
export const operatorMakesReviewerEligible = via(
  'operatorMakesReviewerEligible',
);

// A reviewer's passkey confirmation does not take effect by itself: the test
// runs the operator's decision verifier to apply it (and a competing proof).
export const serviceAppliesReviewerDecision = via(
  'serviceAppliesReviewerDecision',
);

// No second person at all: the fixture creates an approver account in SQL.
export const fixtureFabricatesReviewer = via('fixtureFabricatesReviewer');

// After approval, nothing a person does makes the release go live: the test
// calls the publishing service's activate directly.
export const serviceActivatesApprovedRelease = via(
  'serviceActivatesApprovedRelease',
);

// The storage worker for an approved release is run by the test.
export const serviceMaterializesApprovedStorage = via(
  'serviceMaterializesApprovedStorage',
);

// A real owner cannot grant themselves a newly published permission: the
// operator writes the grant to the owner role after each release.
export async function operatorGrantsPublishedPermission(
  debts: Ledger,
  pool: Pool,
  realm: { tenantId: string; environmentId: string },
  permissions: Parameters<typeof currentPolicyBindingsFromPermissions>[0],
  id: string,
) {
  debts?.record('operatorGrantsPublishedPermission');
  const permission = currentPolicyBindingsFromPermissions(permissions).find(
    (p) => p.permissionId === id,
  );
  assert.ok(permission, 'missing plan grant ' + id);
  const grant = await pool.query(
    `INSERT INTO platform.current_policy_permission_grants
       (tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT tenant_id,environment_id,role_id,$3,$4 FROM platform.current_policy_roles
      WHERE tenant_id=$1 AND environment_id=$2 AND role_key='staff-owner' AND revoked_at IS NULL`,
    [realm.tenantId, realm.environmentId, id, permission.resourceId],
  );
  assert.equal(grant.rowCount, 1);
}

// A real owner cannot hold books configuration: the operator adds a
// temporary company-scoped bookkeeping role and revokes it afterwards.
export const operatorGrantsTemporaryBookkeeper = via(
  'operatorGrantsTemporaryBookkeeper',
);

// A real owner cannot designate the inventory and received-not-billed
// accounts for stock posting: only the database setup operator can.
export async function operatorDesignatesStockAccounts(
  debts: Ledger,
  db: PoolClient,
  company: string,
  asset: string,
  clearing: string,
) {
  debts?.record('operatorDesignatesStockAccounts');
  await db.query('SELECT north_star_internal.stock_enrol_company($1,$2,$3)', [
    company,
    asset,
    clearing,
  ]);
}

// A real owner cannot designate the cost of sales account for stock issues.
export async function operatorDesignatesCostOfSales(
  debts: Ledger,
  db: PoolClient,
  company: string,
  expense: string,
) {
  debts?.record('operatorDesignatesCostOfSales');
  await db.query(
    'SELECT north_star_internal.stock_designate_cost_of_sales($1,$2)',
    [company, expense],
  );
}

// A real owner cannot switch on stock journals for a published stock action.
export async function operatorEnablesStockBooksRoute(
  debts: Ledger,
  db: PoolClient,
  company: string,
  operation: string,
) {
  debts?.record('operatorEnablesStockBooksRoute');
  await db.query(
    'SELECT north_star_internal.stock_enable_document_books($1,$2)',
    [company, operation],
  );
}

// The owner's record entry, stock posting or document issue is sent through
// the in-process gateway under the owner's session, with a confirmation the
// test obtains from the service, instead of a signed-in form request.
export const serviceSendsOwnerCommand = via('serviceSendsOwnerCommand');
