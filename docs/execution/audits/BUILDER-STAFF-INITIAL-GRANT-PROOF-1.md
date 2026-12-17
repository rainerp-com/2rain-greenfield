# BUILDER-STAFF-INITIAL-GRANT-PROOF-1: a selected permission set cannot be granted through signed-in controls

Baseline: `origin/main` at `9e57e223d17a08a7933434f49cf1ca279296b921`, read in
place. No code was changed. No tests were run.

## Question

Can a test-only helper (`test/helpers/staff-plan-permissions.ts`) grant a
selected set of just-published document permissions using existing signed-in
admin controls and approved services, replacing the direct SQL `planGrant`?
And can it show that a permission it did not select stays denied?

**No.** No signed-in control or approved service grants a *selected*
permission set. The smallest grantable unit is a whole staff role version,
and the only role versions a release carries are the two first-party roles.
The helper was not written: it would need the missing operation below or a
direct grant write, and both are out of scope.

## What `planGrant` does today

`test/helpers/staff-planning-session.ts` (`planGrant`) inserts each
`(permission_id, resource_id)` straight into
`platform.current_policy_permission_grants` for the active `staff-owner` role.
That skips every control the decision path applies:

- no decision proof, passkey ceremony or verifier;
- no grant ceiling or company scope (the grant is tenant-wide);
- no versioned role (the owner's own role is widened in place).

It is used by 9 helpers and 8 postgres tests (22 call sites).

## What the signed-in path can grant

1. **Decision kinds** (`platform.staff_decision_kinds`): `release`,
   `customize`, `retry`, `cardMerchant`, `cardCollection`,
   `connectionActivate`, and from migration 0118 `grant` / `revoke`
   ("Assign company staff role"). The `grant` kind takes exactly
   `[subject, roleVersion]` with a required company. No kind names a
   permission.
2. **Role versions** (`north_star_internal.staff_role_catalog`, 0118:24-50):
   one per entry in the released definition's `staffRoles`. A version's
   grants are the three runtime boundary pairs, plus each active application
   permission the role lists in `applicationPermissions` (or every one, for
   `"all"`). After its first assignment a version is sealed
   (`staff_seal_role_grants`).
3. **Which roles exist:** only the first-party roles in
   `packages/domain/src/app/builder.ts:450-465`:
   - `admin`, with `applicationPermissions: 'all'` and `manageStaff: true`;
   - `mechanic-driver`, with only `permission.legal_entity_read`.
4. **Authoring:** no Customize or Builder patch adds or edits a staff role.
   `packages/customization/src/apply/` has no staff-role patch, and Customize
   tells the owner as much (`packages/customization/src/render.ts:2250-2258`):
   "Who can use them: roles with all permissions. Other roles cannot be given
   them yet."

So after publication, a new document permission reaches a person only through
the next `admin` version, which also carries every other active permission.
That is what `BUILDER-STAFF-PUBLISHED-GRANT-1` proved, and only after
test-only first-grantor setup.

## Missing operation

**An owner-authored staff role whose `applicationPermissions` lists exactly
the selected published permissions**, as an ordinary customization:

- proposed through Customize, or by AI through the same patch;
- previewed, reviewed by a different person and released like any other
  change.

Its released version then appears in `staff_role_catalog` and in the
decisions page's "Find company staff roles". From there the existing `grant`
and `revoke` decisions, passkey confirmation, verifier and ceiling apply
unchanged.

The schema and the catalog reader already accept a listed role
(`packages/canonical-model/src/schemas.ts:3867`, `normalize.ts:382`,
0118:43). Only the authoring patch and its review text are missing. A narrow
shape could be an `addStaffRole` / `setStaffRolePermissions` patch:

- it names a role key, a label, and permission IDs that must be active in the
  candidate release;
- `manageStaff` is always false;
- review text lists each pair.

This needs product work in `packages/customization` and a contract decision.
It is not proposed as code here.

## Unselected permissions stay denied once the operation exists

Nothing new is needed for this. A version's grants are exactly its listed
pairs plus the three boundary pairs, and the ceiling
(`staff_membership_within_ceiling`) only compares those. Existing evidence:

- `test/postgres/staff-published-assignment.test.ts` shows `ineligible`
  before the grant and after the revocation, and policy-denied writes with
  nothing stored.
- `test/postgres/staff-company-memberships.test.ts` covers the ceiling and
  version sealing.

A helper with a selected-permission role would add one check:
`previewTaskEligibility` for a published permission the role does not list
stays `ineligible` after the verified grant.

## Two more gaps a selected set will meet

Both are from earlier rounds on this lane:

1. **Records no company owns.** A company assignment does not decide a create
   or read of such a record. A Dispatch orders draft needs a customer, so the
   member could not create the party, even under `admin`
   (BUILDER-STAFF-ASSIGNED-WRITE-1). On the released form the location
   search, `query.location_list`, is refused (BUILDER-STAFF-ORDER-FORM-1).
   Any document set that links parties or locations needs a decision path
   for records no company owns.
2. **First grantor.** A staff owner may grant only with release approver
   eligibility (`staff_membership_authority`, 0118:83-85). Tests still supply
   it with the operator-only `platform.set_release_approver_eligibility`.
   That bootstrap is separate from this packet and still unsolved from
   blank.

## Nearest existing tests

- `test/postgres/staff-published-assignment.test.ts`: the signed-in owner
  assigns and revokes the whole `admin` version through `/decisions` and the
  passkey; the verifier applies each proof; the member's eligibility and
  writes are checked through their own session. It is the template for the
  helper once a listed role can be released.
- `test/postgres/staff-company-memberships.test.ts`: the decision kinds,
  ceiling, sealing and test-only first-grantor setup.
- `test/helpers/staff-planning-session.ts` (`planGrant`): the direct SQL
  this would replace.

## Limits

- **Not verified by running:** this is a reading of the code at the
  baseline. No test, type check or lint was run, and no database was
  queried.
- **Migrations:** only the migrations named above were checked for decision
  kinds and the role catalog. A later migration redefining
  `staff_role_catalog` was searched for and not found.
