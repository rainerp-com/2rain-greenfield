# OWNER-APPROVER-1 — the owner names who approves a record's approval step (gap G11)

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Lane 2026-12-21, `packet/OWNER-APPROVER-1` from `origin/packet/BATCH-249L` at `8a690eff1`. Tier: Critical (approval authority, migration, RLS/grant SQL).
Migration `0219_named_approver` (provisional; batch 250 also takes 0215-0217, integration renumbers). No reader rung. No permission or grant added or widened.

## Start (what exists, what is missing, the slice)
- Exists: X30's approval block (`requireApproval`, `apply/approval.ts`) mints an "Approve <action>" decider permission; any holder in the record's company decides (0119 `move_approval_holds`); the asker never decides their own unless `requesterMayDecide` (0119 X8). Staff roles the owner composes (`saveStaffRole`) are policy roles `staff-business:<key>:<id>` (0118). The record page lists approval requests read-only (`surface-composition.ts`); deciding is on `/?recordApprovals`.
- Missing: a way to say WHO approves; the rental shard asked and decided through the approval service as two demo actors.
- Slice: `requireApproval` widened with `approver: {kind:'role', roleKey}` (a staff role of the application), also accepted on an approval already on to change only who approves. Compiled into the catalog approval (`CompiledApprover`), compared both ways at admission (X5) through `compiledApprovalBindings`; the catalog reader checks it closed. SQL narrows the decider permission to holders through the named role, in decide, review, apply, consume and the worklist; the record page shows Approve/Decline to the named approver only.
- Follow-ups (listed, not built): naming a person directly (a release carries no principal identity: the compiler's `containsForbiddenShareableIdentity`; one person is named by a role assigned to them alone); a passkey-signed-in run of this journey (the staff Builder offers no `requireApproval` form; the demo deployment has no role-assignment page, so the role's membership is a fixture row, gap G03); asking from the record page's own button (the shard asks through the record-approvals gateway the page's task calls).

## Claims
1. Only the named approver decides: holding the decider permission through the named staff role, in the record's company (`move_approval_named`). A holder outside the role gets `notDecidable`, on the page and the engine.
2. Rule 1 (changed approver): authority is read from the caller's pinned release, never the stored request. A request opened before the owner changed the approver is decided only by the approver named now (approving it is stale anyway: its release moved). The row keeps the approver named when asked, as a record.
3. Rule 2 (own request): the asker never decides their own while another principal passes the narrowed authority; the sole owner may (owner seat `staff-owner`, a person, nobody else qualifies; conservative count: any live grant). Recorded `decided_as = 'sole-owner'`; the storage self-approval CHECK admits only that.
4. Rule 3 (audit): every decision (approve, decline, replacement, applied change) writes one append-only row in `platform.record_move_approval_decisions` by trigger in the deciding transaction: who, how they qualified, under which approver, why.
5. No approver named: behaviour and bytes as before (`holder`).

## Decisions
- Role only, no person kind: the compiler refuses principal identities in shareable projections; renaming the key to slip past it would defeat that invariant.
- No reader rung: the catalog parser's exact-key checks refuse an approval carrying `approver` in an older reader (loud, not silent).
- New signatures for request/decide/review/apply/consume (one more argument): old ones dropped; EXECUTE re-granted to the same two runtime roles as 0119.
- `saveStaffRole` is not a change-set member, so naming a new role is two reviewed changes (role, then approver).
- Minimal edits in files other topics own: `test/helpers/combined-business-world.ts` (exposes the Customize service), `surface-composition.ts` (the decide form).
- G11 retired: the shard's quote approval is now named by the owner in Customize and decided by that approver on the record page; the remaining demo identity and fixture membership are G03's, stated above.

## Controls
`test/evidence/OWNER-APPROVER-1.expected-red.json` (4): `named-approver-only` (a person not named decides), `changed-approver-current-release` (an older request decided by the earlier approver), `own-request-while-another-could` (the asker decides their own when another approver exists), `decision-audit-row` (an approval without an audit row).

## Gates
Sandbox PostgreSQL 16 via fake-docker, Node 22.23.5 (the image's; the 22.22.2 pin was not available, so byte-for-byte digest tests were not run on it). No workflow dispatched.
- Typecheck (tsc, 5120 MB) exit 0; eslint and prettier clean on every touched file; `regen-shared --check` current; `check:schema` PASS (215 applied, 215 verified) against a local regeneration; `expected-red validate` OK.
- Unit: named-approver, combined-business-compose, x30-approval-block, approval-composes, change-kind-descriptors, ai-builder-parity, ai-coverage-reachability, customization 176/176.
- PostgreSQL: named-approver 3/3 (286 s); combined-business-rental 3/3 (333 s, two extra publishes); x30-approval-block 28/30, the same two failures on the untouched base (`staged changes bind the instant and zone reviewed before a calendar change` and its parent: a calendar/date case, pre-existing); approval-composes 11/11; staff-company-memberships 18/18; purchase-approvals 1/1.
- Expected-red: `expected-red run` OK, 4/4 reproduced red and restored at `c1d267273` (named-approver-only 3 killed, changed-approver-current-release 1, own-request-while-another-could 1, decision-audit-row 3).
- Not verified here: full CI, other PostgreSQL shards that request or decide approvals (hold-edit, hold-writers, write-fence, logic-block-move, x30-approval-validation, customer-link-decisions), browser suites, Node 22.22.2.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/named-approver.test.ts` (about 6 min): an owner publishes a Quote whose Approve needs an approval, then a "Quote desk" role, then names it the approver, each through draft, approval and go-live. The buyer (holds the Approve right, not in the role) presses Approve on the decision form and nothing happens; the manager (in the role) sees the form on the quote's page and approves; one audit row says "named-approver, quote-desk". The owner names "Quote lead" instead: the desk member can no longer decide the older request, the lead can. An owner who asked cannot approve their own while a second lead exists; once alone, they can, recorded "sole-owner".
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/combined-business-rental.test.ts` (about 8 min): the combined business names a "Rental desk" approver in Customize; the buyer's page offers no decision, the manager's page does, and the press approves the quote; the unit is then rented out and back.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OWNER-APPROVER-1","base":"8a690eff148c7e27dee5ed241e3f23f01d728a65","head":"c1d267273c433be3c74c69dac6c4397a69719c92","changedPaths":[".github/workflows/ci.yml","apps/web/src/surface-composition.ts","db/migrations/0219_named_approver.sql","db/schema.snapshot.json","docs/execution/packets/OWNER-APPROVER-1.md","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/move-approval.ts","packages/canonical-model/src/schemas.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply/approval.ts","packages/customization/src/patch.ts","packages/postgres-provider/src/move-approval-service.ts","packages/postgres-provider/src/move-approval.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/OWNER-APPROVER-1.expected-red.json","test/helpers/combined-business-gaps.ts","test/helpers/combined-business-world.ts","test/helpers/reachability-producers.ts","test/postgres/combined-business-rental.test.ts","test/postgres/linked-step.test.ts","test/postgres/named-approver.test.ts","test/unit/combined-business-compose.test.ts","test/unit/named-approver.test.ts"],"symbols":[]}
```
