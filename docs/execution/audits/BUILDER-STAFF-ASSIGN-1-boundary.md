# BUILDER-STAFF-ASSIGN-1 · assigning an owner-published stock action to a second staff member

Boundary record, 2026-12-16, on baseline `codex/owner-reuse-evidence` `0bce34d18`. **No product code changed.** The regression is `test/postgres/staff-published-assignment.test.ts`, with one control in `test/evidence/BUILDER-STAFF-ASSIGN-1.expected-red.json`.

## Result

A second staff member **cannot** receive the role that covers an owner-published stock action through the company role assignment path, as the pilot realm stands. The path exists end to end in product code. Its first step is refused, because no staff member holds grant authority, and nothing a staff member can do gives it to anyone. The positive proof (a signed decision, the assignment, then scoped eligibility before and after) is therefore not built. Building it would require adding a power, which this packet does not do.

## What the regression proves, with no simulated sign-in

In one pilot realm (`withStaffBrowser`, drafts on):

1. **Owner sign-in:** the owner enrolls from the bootstrap invitation and signs in, with a Chromium virtual passkey, through the real identity and ERP origins.
2. **Publication:** the owner-built issue plan (the `custom_dispatch_orders` plan of `staffFulfilledSale`) is published by the existing Builder path. The live release carries the issue action.
3. **Covering role:** the catalog's Admin version on the live release (`north_star_internal.staff_role_catalog`) holds the issue permission pair.
4. **Second staff member:** the owner invites one through `/staff`, and they enroll on a passkey of their own.
5. **Owner's session:** on `/decisions`, the owner's signed-in session is accepted by `/choices`.
   - `/company-roles` for the company is refused.
   - `/review` of a grant of that Admin version to the member is refused.
   - Both answer `403 {"message":"Staff access could not be verified."}`.
6. **Facts afterwards:**
   - The owner holds `staff-owner`, has no release approver eligibility, and passes the role ceiling.
   - There are no grant proofs and no company assignments.
   - The member holds no grant of the issue pair.

**Control (`staff-assign-owner-eligibility`):** letting a staff owner grant without eligibility (0118, line 84) makes the same session list the roles, including the Admin version. The test then fails with "the owner was offered company roles without grant authority". The refusal is therefore the grant authority, not a session or freshness check. The HTTP layer answers every refusal with the same generic 403 (`apps/api/src/staff-identity-http.ts:536`), so the control is what names the cause.

**Disclosed setup:** step 2 uses the existing Builder fixture (`planningSession`), which signs the owner in to the ERP with a stored session row (`test/helpers/staff-preview-client.ts:8-38`). Publication approval uses `approveSubmittedField` (`test/helpers/staff-decision-checks.ts:1049-1065`), which gives a throwaway approver eligibility. Both are the baseline's publication path. Neither touches the assignment path, and nothing in steps 1 and 3-6 is simulated.

## The missing connection

`north_star_internal.staff_membership_authority` (`db/migrations/0118_staff_company_memberships.sql:67-107`) decides who may grant or revoke a company role:

- **A staff owner (lines 83-85)** may grant only if their latest `platform.release_approver_eligibility_events` row is eligible. Revoke needs no eligibility.
- **Anyone else (lines 87-107)** needs a live company assignment that holds `northstar.runtime:permission.staff_company_manage` in that company, and must hold every pair the subject holds there.
- **The ceiling (lines 109-122)** exempts a staff owner. Anyone else may grant only pairs they hold in that company.

So the first company manager must be granted by an eligible staff owner. Eligibility is written only by `platform.set_release_approver_eligibility` (`db/migrations/0004_release_activation_contracts.sql:735`, redefined in `0033_definer_search_paths.sql:1242`), which is revoked from PUBLIC with no grant to any service login (`0004:1106`). Its only product caller is `ensureReleaseApprover` (`packages/postgres-provider/src/composed-application-runtime.ts:1739-1757`). That runs for the composition's own local approver identity (line 1765) and, in local demo mode, its demo manager (line 433). Neither is a pilot staff account.

The pilot bootstrap (`bootstrapStaff`, `apps/api/src/staff-identity.ts:286`) creates the staff owner without eligibility, and no staff-facing route sets it.

**Missing connection:** an audited way for the operator, or the realm's own staff, to make the pilot staff owner an eligible grantor. Equivalently, an owner-specific grant rule that does not depend on release approver eligibility. Which is right is a product decision. Until one exists, no company role assignment can start in a pilot realm, and tests that assign roles (`test/postgres/staff-company-memberships.test.ts:125-135`) call `set_release_approver_eligibility` and rename a role to `staff-owner` directly as setup.

## The rest of the path, once a grantor exists (code references; not run here)

1. **Role choice:** `/company-roles` → `StaffIdentity.companyRoleChoices` (`apps/api/src/staff-identity.ts:506`) → `platform.staff_company_role_choices` (0118:206-218) lists the live catalog versions. The UI puts the chosen version into the grant targets (`apps/api/src/staff-identity-http.ts:105-119`).
2. **Review:** `/review` → `StaffIdentity.review` (`staff-identity.ts:522`). The terms come from `staff_membership_target` (0118:124-151), which re-checks the ceiling against that exact catalog version.
3. **Signature:** "Confirm with passkey" → `StaffIdentity.begin`/`finish` (`staff-identity.ts:543`, `621`) issues `platform.staff_issue_decision` (`db/migrations/0092_staff_decision_kinds.sql:163`), after the kind authority check (`0092:102-109`, `135`).
4. **Apply:** the verifier login runs `runDecisionVerifier` → `applyStaffDecision` (`apps/api/src/staff-decisions.ts:250`, `107`) → `platform.staff_apply_decision` (0118:227-276). `staff_consume_membership` (0118:153-191) creates the sealed role version and its grants from the catalog, then the company assignment. If the grantor's ceiling changed meanwhile, the receipt records `role-ceiling-changed` instead.
5. **Subject access:** the member signs in to the ERP, and scoped eligibility for the issue action in that company comes from the current policy, via `previewTaskEligibility` or `readPublishedStockAccess` (`packages/postgres-provider/src/published-stock-access-read.ts`).

**Ceiling note for later:** a manager assigned an earlier Admin version holds a sealed copy of its grants (0118:54-65). After the owner publishes the stock action, the new Admin version adds pairs that manager lacks, so the ceiling (0118:109-122) refuses that manager the new version. Only an eligible owner, or a manager already on the new version, can assign it.

## Next step

Once the product adds the eligibility connection, the regression's refusal flips into the positive proof, using the same fixture and sessions:
- select the Admin version on `/company-roles`;
- confirm with the owner's passkey;
- run the verifier once;
- compare the member's signed-in eligibility for the issue action before the grant, after it, and after a revoke.
