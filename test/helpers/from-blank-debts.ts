import assert from 'node:assert/strict';
import type { Pool } from 'pg';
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
  'operatorInvitesFirstOwner',
  'fixtureHostsStaffDraftWriter',
] as const);

/**
 * OWNER-JOURNEYS-2: the two steps above that are the hosting company's job,
 * not the owner's, and stay by design: creating the tenant with its company,
 * and the attended invitation of the very first owner. The rest are gaps.
 */
export const HOSTING_COMPANY_STEPS = Object.freeze([
  'operatorInstallsTenantWithCompany',
  'operatorInvitesFirstOwner',
] as const satisfies readonly FromBlankDebt[]);

export type FromBlankDebt = (typeof FROM_BLANK_DEBTS)[number];

/**
 * Retired by OWNER-SEAT-1 with STOCK-ACCOUNT-SETUP-1 (2026-12-18): the install
 * seat now gives the owner every installed permission, the Customize author
 * grant and books configuration, and the seated owner sets up stock
 * accounting (accounts, cost of sales, each action's route) on the company
 * task. Neither journey uses these steps; the operator fixtures that remain
 * for older journeys live in their own helpers and record no debt.
 *
 * Retired by OWNER-JOURNEYS-2 (2026-12-19), from the second line on: the owner
 * creates the first location on its signed-in form, invites the reviewer, who
 * enrols and signs in as a separate person, and names them design reviewer by
 * passkey; the deployment's staff worker process (`staff services`, its own
 * database logins) applies each passkey decision, prepares storage and makes
 * the approved design live; every published permission is already on the
 * owner seat. The fixture still offers these shortcuts to older tests; a
 * from-blank journey that reaches one fails (DebtLedger.record).
 *
 * Retired by OWNER-JOURNEYS-3 (2026-12-20), the last line: every business
 * step of both journeys (parties, each document with its lines, Open, Mark
 * ready, Receive stock, Take entries from stock, Take from stock, Bill lines,
 * the invoice date, each Issue and its preview) is done on a page of the
 * deployed staff ERP (staff-record-pages.ts), each preview read from its page.
 */
export const RETIRED_FROM_BLANK_DEBTS = Object.freeze([
  'operatorGrantsOwnerInstalledPermissions',
  'operatorGrantsCustomizeAuthor',
  'operatorGrantsTemporaryBookkeeper',
  'operatorDesignatesStockAccounts',
  'operatorDesignatesCostOfSales',
  'operatorEnablesStockBooksRoute',
  'fixtureSeedsFirstLocation',
  'operatorMakesReviewerEligible',
  'serviceAppliesReviewerDecision',
  'fixtureFabricatesReviewer',
  'serviceActivatesApprovedRelease',
  'serviceMaterializesApprovedStorage',
  'operatorGrantsPublishedPermission',
  'serviceSendsOwnerCommand',
] as const);

export type RetiredFromBlankDebt = (typeof RETIRED_FROM_BLANK_DEBTS)[number];

/** The debts one journey used, in list order. */
export class DebtLedger {
  readonly #used = new Set<FromBlankDebt>();
  record(debt: FromBlankDebt | RetiredFromBlankDebt) {
    // OWNER-JOURNEYS-2: a retired shortcut is never silently reused.
    assert.ok(
      !(RETIRED_FROM_BLANK_DEBTS as readonly string[]).includes(debt),
      'a retired from-blank shortcut was used: ' + debt,
    );
    assert.ok(
      (FROM_BLANK_DEBTS as readonly string[]).includes(debt),
      'unlisted debt ' + debt,
    );
    this.#used.add(debt as FromBlankDebt);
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
  // OWNER-JOURNEYS-4 (review B1): a name that is not on the list (a retired
  // or misspelt debt) is refused, not dropped; the scoreboard is exact.
  assert.deepEqual(
    expected.filter(
      (debt) => !(FROM_BLANK_DEBTS as readonly string[]).includes(debt),
    ),
    [],
    'expected a debt that is not on the list',
  );
  assert.deepEqual(
    ledger.used(),
    FROM_BLANK_DEBTS.filter((debt) => expected.includes(debt)),
    'the journey used a different set of operator or service steps',
  );
}

type Ledger = DebtLedger | undefined;
const via =
  (debt: FromBlankDebt | RetiredFromBlankDebt) =>
  <T>(debts: Ledger, run: () => Promise<T>): Promise<T> => {
    debts?.record(debt);
    return run();
  };

// A real owner cannot create their own tenant, environment and company: the
// test installs the release and provisions the company scope as the operator.
export const operatorInstallsTenantWithCompany = via(
  'operatorInstallsTenantWithCompany',
);

// Retired: the owner creates the first location on its signed-in form. The
// fixture still seeds one for older tests (a fixture role and its location).
export const fixtureSeedsFirstLocation = via('fixtureSeedsFirstLocation');

// A real owner cannot sign up: the operator issues the first owner invitation.
export const operatorInvitesFirstOwner = via('operatorInvitesFirstOwner');

// Retired: the owner names the reviewer by passkey (decision kind
// `reviewer`). For older tests the operator adds the decision membership and
// the release approver eligibility.
export const operatorMakesReviewerEligible = via(
  'operatorMakesReviewerEligible',
);

// Retired: the staff worker process applies it. For older tests the test runs
// the operator's decision verifier to apply it (and a competing proof).
export const serviceAppliesReviewerDecision = via(
  'serviceAppliesReviewerDecision',
);

// Retired: an invited person enrols. Older tests: an approver made in SQL.
export const fixtureFabricatesReviewer = via('fixtureFabricatesReviewer');

// Retired: the staff worker process makes it live. Older tests call the
// publishing service's activate directly.
export const serviceActivatesApprovedRelease = via(
  'serviceActivatesApprovedRelease',
);

// Retired: storage is prepared by the staff worker process's go-live. Older
// tests run the storage worker themselves.
export const serviceMaterializesApprovedStorage = via(
  'serviceMaterializesApprovedStorage',
);

// Retired: each verified design re-syncs the owner seat (OWNER-SEAT-1). For
// older tests the operator writes the grant to the owner role.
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

// Retired: the owner does each step on its page (staff-record-pages.ts).
// Older tests still send the owner's record entry, stock posting or document
// issue through the in-process gateway, with a confirmation the test obtains
// from the service, instead of a signed-in form request.
export const serviceSendsOwnerCommand = via('serviceSendsOwnerCommand');

// OWNER-JOURNEYS-2. Production's ERP process (`staff erp`, staff-main.ts)
// opens the Builder without a draft writer, so Save and Send for review exist
// only where the test hosts the installer-owned customization service and
// hands its draft and submit methods to the ERP listener. STAFF-DRAFTS-DESIGN-1
// designs who writes drafts in production.
export const fixtureHostsStaffDraftWriter = via('fixtureHostsStaffDraftWriter');
