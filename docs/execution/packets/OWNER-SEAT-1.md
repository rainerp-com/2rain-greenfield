# OWNER-SEAT-1 — The install step seats the owner; stock setup is the owner's (with STOCK-ACCOUNT-SETUP-1)

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Ruling APPROVED by the owner 2026-12-18: the ADR-0081 amendment is written as accepted. This branch also carries STOCK-ACCOUNT-SETUP-1 (merged at `66bd4f966`, its record keeps its own claims) and FROM-BLANK-JOURNEYS-1 (merged at `da6663b`).
Branch `packet/OWNER-SEAT-1` from `claude/batch-239` at `357561176`. Migrations 0184 (this) and 0185 (stock setup, renumbered from its colliding 0184) are provisional. Tier: Critical (identity, grants, money). Stops taken: none.

## Claims

1. `bootstrapStaff` seats the owner inside the install transaction: release approver eligibility once, then every active permission of the verified design NAMED one by one (so explicit-only ones too), the three runtime boundaries, their engine grants, the Customize author grant and books configuration. Re-synced add-only on each `SWAPPED_VERIFIED` receipt, in its own tenant and environment only.
2. Explicit-only (owner ruling 1): `platform.capability_engine_grants.explicit_only`, mirrored in `CAPABILITY_ENGINE_GRANTS` and `staffRoleGrants`. A role's "all" (published Admin, both local-demo roles) skips the app permission of any operation whose effect is an explicit-only capability, and so its engine grant. Today: `ledger_stock_setup` (row added in 0185 with the exclusion).
3. The owner names a design reviewer by passkey (kind `reviewer`); the eligibility event's id is the proof's, which marks it design review only (ruling 4): such a reviewer passes `customize` decisions and is refused `release` and `retry` decisions, any release approval of a preparation without customization patches (trigger on `release_approvals`) and `workflow_apply_remedy`. The decision terms say what the flag unlocks.
4. Unchanged and still refused: self-assign (0118:70), naming oneself reviewer, approving one's own design, a second (raced) bootstrap, an invited member holding or granting anything, any cross-tenant row.

## Review items -> what changed (OWNER-SEAT-1 review, f756cda)

- BLOCKING 1: the negative is restored in `staff-published-assignment` ("a signed-in owner seated at install…"): an owner whose latest eligibility is `false` (disclosed fixture event) is refused `/company-roles` and `/review` grant with the original messages; both BUILDER-STAFF-ASSIGN-1 entries re-pointed to the renamed test; both run red.
- Also do: control `owner-seat-trigger-resync` (drops the trigger's PERFORM; journey dies on "the re-synced seat"). ADR amendment, 0184:1 and line 5 say accepted.
- Missing controls added: `owner-self-reviewer-refusal` (naming control: target reader and consume refuse again), `owner-reviewer-consume-subject` (consume called directly with a self-targeted proof; without the check it records the decider's own eligibility).
- Rulings: (1) split as ruled: reviewer = design review only (claim 3); workflow approval steps still read eligibility but also need the operation's permission, which a bare reviewer lacks; `staff_can_manage` uses it only as a ceiling. (2) Open, filed: I found no migration that records an AI-drafted design's maker as the issuance's person (0156 `ai_requester_is_the_person` maps only record-move requests). If an AI principal is recorded as the patch author, the owner who asked could approve it under "maker is not approver". Not tested here; needs a ruling or a follow-up packet. (3) Add-only, as the ADR says. (4) Pre-tenant: owners installed before 0184 do not exist; no backfill. (5) `customize_author` is now on the seat (ruling 3); the journey title is true. (6) Price-list override permissions stay on the seat (ruling 5: the owner holds every installed permission). (7) Published roles carry engine grants, except explicit-only ones (claim 2).
- LOW: the owner can remove the reviewer flag from a deactivated person (tested); eligibility is per tenant, so the owner of a second environment of one tenant is a tenant-wide approver (recorded); engine grants via any non-retired operation (parity with `capabilityEngineGrants`, noted); seat writes bump the policy epoch, so an activation under an AI principal would fail loudly (no activation path runs as an AI: activation is the publishing service or the verifier); `staff_seat_owner` comment says it must stay ungranted.
- Announce-themselves: 0184/0184 collision resolved (stock is 0185); `CLASSIFIED` regenerated (1241 -> see test); the installer role behind `STAFF_INSTALLER_DATABASE_URL` must own `platform.staff_seat_owner` (schema owner) or be superuser — not verifiable here; parity test passes with `ledger_stock_setup`; X42-S2 field-approval control re-pointed to the new selection line; `staff_role_catalog` callers are all definer functions; also found and fixed: `platform.capability_engine_grants` was missing from the governed tenant-independent list (tenant-completeness red on the original tip).

## Orchestrator rulings -> what changed

1 explicit-only in `staff_selected_grants` + control `stock-setup-explicit-only` ("an all-permissions role set up stock accounting without naming it"); 2 the seat names every permission, so the owner sets up stock with no operator step (journey asserts both stock permissions on the seat, none on Admin); 3 seat adds `customize_author` and `books_configure`; `beginPlanning` asserts the seat instead of `grantPreview`; 4 claim 3 + control `reviewer-design-review-only`; 5 overrides stay. Deleted negative restored (above). Three message-only stock controls replaced (see the STOCK record).

## From-blank debts

Retired from both journeys and from `FROM_BLANK_DEBTS` (kept as `RETIRED_FROM_BLANK_DEBTS`): operatorGrantsOwnerInstalledPermissions, operatorGrantsCustomizeAuthor, operatorGrantsTemporaryBookkeeper, operatorDesignatesStockAccounts, operatorDesignatesCostOfSales, operatorEnablesStockBooksRoute; also operatorGrantsPublishedPermission is no longer used (the re-synced seat holds each published permission; `planGrant` records it only if a row is missing). The stock operator steps live on as plain fixtures (`stock-operator-fixture.ts`) for older journeys. Remaining: operatorInstallsTenantWithCompany, fixtureSeedsFirstLocation, operatorInvitesFirstOwner (install and first location are the attended step and gap a), operatorMakesReviewerEligible and serviceAppliesReviewerDecision (the journeys' reviewer helper still uses the operator path; the `reviewer` decision exists and the owner-seat journey uses it), serviceActivatesApprovedRelease and serviceMaterializesApprovedStorage (gap c), serviceSendsOwnerCommand (gap d). FROM-BLANK-JOURNEYS-1's two hidden-debt controls re-pointed to remaining debts (reviewer eligibility, first location).

## Controls

`OWNER-SEAT-1.expected-red.json` 7: self-assign, tenant predicate, sync at install ("it works"), trigger re-sync ("it works"), self-reviewer (naming), consume subject, design-review-only. STOCK 11 and the re-pointed BUILDER-STAFF-ASSIGN-1 (2), X42-S2 (2 on 0184), from-blank-journeys-1 (2): see Gates.

## Gates

GATES_PLACEHOLDER

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-owner-seat-journey.test.ts` (about 2 min): the install step creates the owner already holding the design's permissions, stock setup included and absent from the Admin role; the owner starts the books, names a reviewer by passkey (naming themself is refused); the reviewer may review a design but not a release or a workflow retry; after approval the seat follows the new design; the owner assigns Admin to the reviewer.
2. `… test/postgres/stock-account-setup.test.ts`: Admin ("all") and a bookkeeping role are refused stock setup; a role naming it is admitted.
3. `… test/postgres/from-blank-purchase.test.ts` and `from-blank-sale.test.ts`: the scoreboard lists only the remaining debts above.

```record-claim
CLAIM_PLACEHOLDER
```
