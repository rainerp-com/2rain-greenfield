# SIGNIN-YES-1: a person's yes inside a workflow is a real signature

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/SIGNIN-YES-1` from `packet/BATCH-263` `088454c48`. Critical (permissions): full review. Migration **0293** is reserved; it is **0272** on this branch because the migration stream must be unbroken. No reader (next free stays 205).

**What a signed-in company can do after this merge: exactly what it can do today.** The table that opens the decision is empty. No migration, starter, release or installer command writes it, and the owner keeps automations closed (Q4, 2026-12-23). The scheduler and every automation stay off.

**Round 1 (review `380e138b0`, REVISE).** B1 was right: PostgreSQL gives code 42501 both for a missing right and for a row rule, so the forgery test proved nothing for the ERP login. It now sets the real company and person, and accepts only "permission denied for table". Settled in the same round: who may say yes, the list, "not applied", and the missing controls.

**What existed.** A run that asked for approval in a signed-in store waited for ever: the old door was shut and nothing replaced it.
**What this builds.** Decision kind `workflow` (approve or decline), signed with the passkey, used once, bound to the exact figures, and asked again when the step runs.

## Claims
1. **Closed.** With the table empty the kind is not on the Decisions page, not listed, not reviewable, and an earlier yes stops counting. The runtime, worker, identity and verifier logins cannot write the table.
2. **Exact.** The person sees and signs the step in words, its figures, the raw input, company, record, run, cursor, release and fence. The step runs only with that operation and that input.
3. **Once.** One proof decides one step; one yes covers one step; a decided row never changes.
4. **Who.** An active account with the approver role, the right to the operation and to read the record, in the run's company. A robot, an AI employee and a "design reviewer only" cannot.
5. **A second person.** Someone whose own entry started the run, directly or through another workflow, may say yes only while nobody else can. Counted as 0209 counts approvers (active or re-enrolling), read from the change documents, asked when the yes is used. They may always say no through the database, but the page lists the step to them only while they are alone.
6. **The list.** Waiting steps are not listed while closed; when open they have 16 places of their own, after every other pending decision.
7. **Not applied.** A yes that no longer applies is recorded once as not applied and the page says why. The step still waits and can be signed again.
8. **Asked again** in the transaction that writes, as its last question, under the policy lock. If the answer is no the run is suspended: `approval-no-longer-stands`.
9. **The old door** (`workflow_decide_approval`) stays revoked. A trigger refuses a decided row without the proof consumed in the same transaction, even from the owner of the tables.
10. **Sign-in item 1.** On the real logins, with the scope a request sets, the runtime and the worker cannot write a release approval, attempt, swap, verification, proof or receipt, cannot move the pointer or become another login, and can call no function that does so, helpers followed. The closing text is in ADR-0073, marked draft, for the orchestrator to sign.

## [I] claims of the design, now run
- "Release approval forged by the runtime: closed in a signed-in store": **true** (claim 10).
- "A run that asks for approval waits for ever": **true**; it still does while the table is empty.
- X42 S1 placed the second check in `workflow-gateway.ts`. It is in the database instead (`workflow_lock_runnable_effect`), which the write already calls: same transaction, and no new right for any login.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, en_US.UTF-8)
- `staff-workflow-decision.test.ts` (new): 23 of 23 cases, the real Decisions page in Chromium included. It uses the 2 GB volume of its seeded world.
- 53 other files on the round 1 code: 51 green: `owner-clicks-*` (28 of 29), the named `staff-*`, `workflow-consumer` 24/24, `release-approval` 19/19, `staff-signin` 10/10, `application-grants` 4/4 (no login's rights changed), `ai-builder-parity` 49/49. Two fail **one case each, the same way on the untouched base**: `owner-clicks-merge-customer` (how a document is worded in a list) and `standing-authority` case 13 (`stock_cost_additions.principal_id`).
- Typecheck, eslint, prettier, boundaries, `check-schema`, `regen-shared --check`, and every control in the repository still names live text: clean.

## Controls
18 new, each run red for its own sentence and restored to 24 passing (23 cases and their parent). `workflow-yes-`: ships-closed, closed-not-listed, pushes-nothing-off, only-the-installer-opens, own-company, needs-to-read, second-person, own-entry-through-a-chain, never-a-robot, needs-its-proof, decided-once, not-from-before-a-retry, exact-figures, covers-one-step, asked-again, lapsed-not-applied. `signin-item-1-`: **runtime-writes-no-evidence (B1: red with "north_star_runtime may write release_activation_attempts")**, approval-needs-its-proof.
5 older ones moved with their text, red and restored: x42-s2-post-lock-expiry, staff-registry-consume-kind, sole-owner-verifier-recheck, refused-decision-shown-not-applied, owner-seat-changed-terms-not-applied.
Two needed a second run: pushes-nothing-off broke a second case that is now declared; never-a-robot first stopped in its unmutated run, in the older replay step with a time limit, on the loaded machine.

## Test it yourself
Nothing new is on any page. `node --import tsx --test test/postgres/staff-workflow-decision.test.ts` (about 5 minutes, a scratch database): the test names are the rules in plain words. It opens the switch by hand in that database only, and shows the real Decisions page in Chromium.

## Decisions, one line each
- The switch is a table per company environment, checked in one place. No command opens it: automations are on the owner's closed list.
- Once a run has asked about an operation, that operation runs in that run only on a signed yes for the same input. A design that asks for one record and also creates another of the same type without asking is suspended.
- The right to read the record is asked for every type, not only owner-built ones (the local demo's rule is narrower).
- `staff_apply_decision` (0209) and `staff_review_choices` (0208) are restated with one change each; five older controls follow their text into the new migration.
- X42 S1's read-only worklist in the ERP is not built: the Decisions page takes its place.
- The new test has shard 302 to itself (350 s here); the integrator may renumber it.
- The page hides the kind from its list; a waiting step brings its two choices with it.

## Left, and not verified
- **For the reviewer:** a body that never asks for approval still runs under the old unattended rules (create only, Tier A proof). A worker login taken over could also leave the question out of its journal; it gains no more than those rules allow. This is the threat model of ADR-0073, unchanged.
- The yes is bound to the figures, not to the entry that started the run: if that entry changes or is archived after the yes, the step still makes what was signed.
- Two equal questions in a row, then two equal steps: the second step is suspended although two yeses were given.
- A suspended run can only be cancelled; Retry accepts only a changed release.
- Before anyone opens it: the listing parses the release for each waiting step (about 0.3 s each, up to 64), so it needs a page limit; choices and links show as IDs; X42 S3 to S5 and A6 are not built.
- The worker login cannot run `assertPilotDatabase` (no right to `staff_realm_configured`). X42 S5 will need that; not given here.
- Not run: full CI, a real passkey device (the test signs a real WebAuthn answer in code), a non-superuser migration owner.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SIGNIN-YES-1", "base": "fe176fb1272ca6c3735c1b32708037e89b5351ad", "head": "da49bd1a9ee374ab74b8ab417129d511b4f23d5d", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/staff-identity-http.ts", "apps/api/src/staff-identity.ts", "apps/web/src/step-actions.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0261_stock_cost_additions.sql", "db/migrations/0272_staff_workflow_decisions.sql", "db/schema.snapshot.json", "docs/decisions/ADR-0073-workflow-isolate-and-authority.md", "docs/execution/current-plan.md", "packages/canonical-model/src/step-catalog.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/move-approval.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/workflow-gateway.ts", "packages/runtime/src/approval-linked-step.ts", "packages/runtime/src/semantic-operation-gateway.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/evidence/BATCH-262.expected-red.json", "test/evidence/BATCH-263.expected-red.json", "test/evidence/FREIGHT-COST-1.expected-red.json", "test/evidence/G16-LINKED-READS-S2.expected-red.json", "test/evidence/INVOICE-WORDS-1.expected-red.json", "test/evidence/OWNER-SEAT-3.expected-red.json", "test/evidence/RETURN-CREDIT-1.expected-red.json", "test/evidence/SIGNIN-YES-1.expected-red.json", "test/evidence/SOLE-OWNER-APPROVAL-1.expected-red.json", "test/evidence/STEPS-2.expected-red.json", "test/evidence/X42-S0.expected-red.json", "test/evidence/X42-S2.expected-red.json", "test/helpers/booking-edges-exchange.ts", "test/helpers/booking-edges-world.ts", "test/helpers/linked-reads-s2-fixture.ts", "test/helpers/returned-unit-exchange.ts", "test/helpers/staff-decision-checks.ts", "test/integration/surface-data-binding.test.ts", "test/postgres/booking-edges-exchange-return.test.ts", "test/postgres/g16-linked-reads-s2.test.ts", "test/postgres/owner-clicks-merge-customer.test.ts", "test/postgres/price-difference-account.test.ts", "test/postgres/returned-unit-exchange-over.test.ts", "test/postgres/returned-unit-exchange.test.ts", "test/postgres/staff-workflow-decision.test.ts", "test/postgres/standing-authority.test.ts", "test/postgres/step-posting-words.test.ts", "test/postgres/stock-books-receive.test.ts", "test/postgres/stock-cost-back.test.ts", "test/postgres/stock-tracking-upgrade.test.ts", "test/postgres/stock-tracking.test.ts", "test/unit/g16-linked-reads-s2.test.ts", "test/unit/merge-points-at.test.ts", "test/unit/step-posting-words.test.ts", "test/unit/steps-beside-others.test.ts"], "symbols": [{"path": "apps/api/src/staff-identity.ts", "name": "StaffIdentity"}, {"path": "packages/postgres-provider/src/workflow-gateway.ts", "name": "PostgresWorkflowGateway"}]}
```
