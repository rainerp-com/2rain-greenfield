"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fixtureGrantsSigningPermissions = exports.servicePublishesPapersList = exports.servicePublishesSigningDesign = exports.designChosenByStoredId = exports.reviewerIdReadFromStorage = exports.designsPostedNotClicked = exports.fixtureHostsStaffDraftWriter = exports.serviceSendsOwnerCommand = exports.serviceMaterializesApprovedStorage = exports.serviceActivatesApprovedRelease = exports.fixtureFabricatesReviewer = exports.serviceAppliesReviewerDecision = exports.operatorMakesReviewerEligible = exports.operatorInvitesFirstOwner = exports.fixtureSeedsFirstLocation = exports.operatorInstallsTenantWithCompany = exports.DebtLedger = exports.RETIRED_FROM_BLANK_DEBTS = exports.HOSTING_COMPANY_STEPS = exports.FROM_BLANK_DEBTS = void 0;
exports.assertDebts = assertDebts;
exports.operatorGrantsPublishedPermission = operatorGrantsPublishedPermission;
const strict_1 = __importDefault(require("node:assert/strict"));
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
/**
 * FROM-BLANK-JOURNEYS-1. The program scoreboard: every step of a from-blank
 * journey that the signed-in owner or the invited second person cannot yet do
 * through a signed-in request. Each debt is one function below; existing
 * helpers route the step through it, and a journey records each one it used
 * on the fixture's ledger. Removing a debt is a one-line change to this list
 * and to each journey's expected set.
 */
exports.FROM_BLANK_DEBTS = Object.freeze([
    'operatorInstallsTenantWithCompany',
    'operatorInvitesFirstOwner',
    'fixtureHostsStaffDraftWriter',
    'designsPostedNotClicked',
    'reviewerIdReadFromStorage',
    'designChosenByStoredId',
    'servicePublishesSigningDesign',
    'servicePublishesPapersList',
    'fixtureGrantsSigningPermissions',
]);
/**
 * OWNER-JOURNEYS-2: the two steps above that are the hosting company's job,
 * not the owner's, and stay by design: creating the tenant with its company,
 * and the attended invitation of the very first owner. The rest are gaps.
 */
exports.HOSTING_COMPANY_STEPS = Object.freeze([
    'operatorInstallsTenantWithCompany',
    'operatorInvitesFirstOwner',
]);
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
exports.RETIRED_FROM_BLANK_DEBTS = Object.freeze([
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
]);
/** The debts one journey used, in list order, and how often each. */
class DebtLedger {
    #used = new Map();
    record(debt) {
        // OWNER-JOURNEYS-2: a retired shortcut is never silently reused.
        strict_1.default.ok(!exports.RETIRED_FROM_BLANK_DEBTS.includes(debt), 'a retired from-blank shortcut was used: ' + debt);
        strict_1.default.ok(exports.FROM_BLANK_DEBTS.includes(debt), 'unlisted debt ' + debt);
        this.#used.set(debt, (this.#used.get(debt) ?? 0) + 1);
    }
    used() {
        return exports.FROM_BLANK_DEBTS.filter((debt) => this.#used.has(debt));
    }
    /** OWNER-JOURNEYS-4: each debt used, with the number of times, in list order. */
    counts() {
        return Object.fromEntries(this.used().map((debt) => [debt, this.#used.get(debt)]));
    }
}
exports.DebtLedger = DebtLedger;
/**
 * Each journey states the exact set of debts it relied on. OWNER-JOURNEYS-4:
 * given as a count per debt, the number of uses must match as well (four
 * designs posted means four, not "some").
 */
function assertDebts(ledger, expectedSetOrCounts) {
    const counted = !Array.isArray(expectedSetOrCounts);
    const expected = (counted ? Object.keys(expectedSetOrCounts) : expectedSetOrCounts);
    // OWNER-JOURNEYS-4 (review B1): a name that is not on the list (a retired
    // or misspelt debt) is refused, not dropped; the scoreboard is exact.
    strict_1.default.deepEqual(expected.filter((debt) => !exports.FROM_BLANK_DEBTS.includes(debt)), [], 'expected a debt that is not on the list');
    strict_1.default.deepEqual(ledger.used(), exports.FROM_BLANK_DEBTS.filter((debt) => expected.includes(debt)), 'the journey used a different set of operator or service steps');
    if (counted)
        strict_1.default.deepEqual(ledger.counts(), Object.fromEntries(exports.FROM_BLANK_DEBTS.filter((debt) => expected.includes(debt)).map((debt) => [
            debt,
            expectedSetOrCounts[debt],
        ])), 'the journey used a debt a different number of times');
}
const via = (debt) => (debts, run) => {
    debts?.record(debt);
    return run();
};
// A real owner cannot create their own tenant, environment and company: the
// test installs the release and provisions the company scope as the operator.
exports.operatorInstallsTenantWithCompany = via('operatorInstallsTenantWithCompany');
// Retired: the owner creates the first location on its signed-in form. The
// fixture still seeds one for older tests (a fixture role and its location).
exports.fixtureSeedsFirstLocation = via('fixtureSeedsFirstLocation');
// A real owner cannot sign up: the operator issues the first owner invitation.
exports.operatorInvitesFirstOwner = via('operatorInvitesFirstOwner');
// Retired: the owner names the reviewer by passkey (decision kind
// `reviewer`). For older tests the operator adds the decision membership and
// the release approver eligibility.
exports.operatorMakesReviewerEligible = via('operatorMakesReviewerEligible');
// Retired: the staff worker process applies it. For older tests the test runs
// the operator's decision verifier to apply it (and a competing proof).
exports.serviceAppliesReviewerDecision = via('serviceAppliesReviewerDecision');
// Retired: an invited person enrols. Older tests: an approver made in SQL.
exports.fixtureFabricatesReviewer = via('fixtureFabricatesReviewer');
// Retired: the staff worker process makes it live. Older tests call the
// publishing service's activate directly.
exports.serviceActivatesApprovedRelease = via('serviceActivatesApprovedRelease');
// Retired: storage is prepared by the staff worker process's go-live. Older
// tests run the storage worker themselves.
exports.serviceMaterializesApprovedStorage = via('serviceMaterializesApprovedStorage');
// Retired: each verified design re-syncs the owner seat (OWNER-SEAT-1). For
// older tests the operator writes the grant to the owner role.
async function operatorGrantsPublishedPermission(debts, pool, realm, permissions, id) {
    debts?.record('operatorGrantsPublishedPermission');
    const permission = (0, current_policy_js_1.currentPolicyBindingsFromPermissions)(permissions).find((p) => p.permissionId === id);
    strict_1.default.ok(permission, 'missing plan grant ' + id);
    const grant = await pool.query(`INSERT INTO platform.current_policy_permission_grants
       (tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT tenant_id,environment_id,role_id,$3,$4 FROM platform.current_policy_roles
      WHERE tenant_id=$1 AND environment_id=$2 AND role_key='staff-owner' AND revoked_at IS NULL`, [realm.tenantId, realm.environmentId, id, permission.resourceId]);
    strict_1.default.equal(grant.rowCount, 1);
}
// Retired: the owner does each step on its page (staff-record-pages.ts).
// Older tests still send the owner's record entry, stock posting or document
// issue through the in-process gateway, with a confirmation the test obtains
// from the service, instead of a signed-in form request.
exports.serviceSendsOwnerCommand = via('serviceSendsOwnerCommand');
// OWNER-JOURNEYS-2, corrected BATCH-250B (OWNER-JOURNEYS-4 review W2) and
// STORAGE-ON-1: a deployment sends a design that adds a record type for
// review by default (staff-drafting.ts staffDraftingSetting). Save and Send for review run on the
// production drafting service (runtime login) inside the test's own ERP
// listener, and the worker's request step after Send for review is run by
// the fixture itself (`prepareRequested`, installer-owned publisher) unless
// the deployment's worker process took it first. Counted once per save or
// submit it serves. The click journeys (deployed processes) record none.
exports.fixtureHostsStaffDraftWriter = via('fixtureHostsStaffDraftWriter');
// OWNER-JOURNEYS-4 (review H3). The designs are not clicked: the test
// assembles each Builder form (previewLabel, chargeTarget, previewStock, ...)
// with a token it computes and posts it, preview, save and submit. Counted
// once per design sent for review.
exports.designsPostedNotClicked = via('designsPostedNotClicked');
// OWNER-JOURNEYS-4 (review H3). The owner names the reviewer by typing the
// reviewer's principal id, which the test read from storage, into the
// decision's target box; a person would pick the reviewer by name. Once.
exports.reviewerIdReadFromStorage = via('reviewerIdReadFromStorage');
// OWNER-JOURNEYS-4 (review H3). The reviewer approves the design the test
// chose: the preparation id is read from storage (staff_release_terms) and
// the pending row with that id is pressed. Counted once per approval.
exports.designChosenByStoredId = via('designChosenByStoredId');
// SIGN-HOSTED-PROOF-1. The signed-in Customize pages have no form for a
// document template, a signature slot or a sign link yet (RENTAL-JOURNEY-1
// P3), so the installer's Customize service publishes the record type and its
// contract before the staff realm exists. Counted once per company.
exports.servicePublishesSigningDesign = via('servicePublishesSigningDesign');
// SOURCES-MORE-1. Which papers were not sent is told by a list of the company's
// own, and a signed-in owner cannot make a list over an engine yet, so the
// installer's Customize service adds the ready one before the staff realm
// exists. Goes when that part opens.
exports.servicePublishesPapersList = via('servicePublishesPapersList');
// SIGN-HOSTED-PROOF-1. On an installed company nobody, the owner included,
// holds the document and signing permissions (RENTAL-JOURNEY-1 finding 1), so
// the fixture writes them to the owner's seat. Goes with P1 (DOC-GRANTS-1).
exports.fixtureGrantsSigningPermissions = via('fixtureGrantsSigningPermissions');
