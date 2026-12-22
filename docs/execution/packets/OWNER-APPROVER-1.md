# OWNER-APPROVER-1 — the owner names who approves a record's approval step (gap G11)

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50964737678
Lane 2026-12-21, `packet/OWNER-APPROVER-1`; joined `origin/packet/BATCH-250` at `eab3c87c6`, then `684cb5e83` and `fd8e749ff`. Tier: Critical (approval authority, migration, RLS/grant SQL).
Migration `0222_named_approver` (0219 in the lane; renumbered when joined to batch 251). No reader rung. No permission or grant added or widened.

## Start (what exists, what is missing, the slice)
- Exists: X30's approval block (`requireApproval`, `apply/approval.ts`) mints an "Approve <action>" right; any holder in the record's company decides (0119); the asker never decides their own unless `requesterMayDecide`. Staff roles the owner composes (`saveStaffRole`) are given per company (0118).
- Missing: a way to say WHO approves.
- Slice: `requireApproval` widened with `approver: {kind:'role', roleKey}`, also on an approval already on, to change only who approves. Compiled into the catalog approval, compared both ways at admission. SQL narrows the Approve right to holders of the named role in decide, review, apply, consume and the worklist; the record page shows the request and its form to whoever may decide it.
- Follow-ups (listed, not built): the Customize form for approvals and the owner journey by clicks (next packet; G11 stays open with that narrower line); naming a person directly (a release carries no principal identity: one person is named by a role given to them alone).

## Claims
1. Only the named approver decides, moves and proposed changes alike. A holder outside the role, a holder in another company and an AI employee are refused.
2. Rule 1: who decides is read from the caller's pinned release. An older request is decided only by the approver named now.
3. Rule 2: with no approver named the asker is refused, a sole owner too (0119). With one named, a person holding the owner seat and the Approve right, in the role or not, decides only while no other person holds that right by any route.
4. Rule 3: every decision writes one append-only audit row; a sole-owner one stores who lost the right in the last 30 days, how, when and by whom (or that a published change to the role did it), and the record's history says so.
5. Rule 4: a decision counts only while its decider would still qualify, asked when the move runs.
6. A role that could never approve does not compile, on any release.

## Fix round 1 (review REVISE 5f530a6eb; rulings R1-R3 taken, ADR-0006 amended 2026-12-21)
- D1: the exception needs a named approver. D3: the storage CHECK uses `IS NOT DISTINCT FROM`; `decided_as` is not required, because a decision made before 0222 has none and must stay consumable.
- D2: the reviewer reads a sentence for an approval put on, taken off, given another approver, right, states or requester rule; `requireApproval` counts as a permission change; Decisions titles it "Approval of <action>: who approves".
- D4: the record page and `/?recordApprovals` share one body (action, line, who asked by name, every proposed value under its screen label); no Approve when the values are hidden.
- D5: refused at compile when the role lacks the Approve right, the record's view or, for edits, the right to edit, or when the type is shared between companies; "all permissions" does not cover a right given by name only. The page says "Nobody can approve this now: no one in <company> holds <role>", or names who can; the reviewer reads that requests wait while nobody holds the role.
- D6: other people are counted as 0209 counts them, by any route; departures on the audit row.
- Low lines: the asker who may decide gets the form on the page; the page reads one list, so a failed read says it failed; the audit covers inserted decisions and refuses TRUNCATE; the history reads the audit table; the drafter is told the change right is needed and is given the staff roles; naming the approver already named is refused. An older reader refusing the new key loudly is wanted.
- Older controls: the twelve named point at 0222 (five with new text). Tests give roles through the owner's signed staff decision (`test/helpers/staff-role-assignment.ts`).

## Fix round 2 (review REVISE 8914ddf65)
- B1: the work list asks whether the viewer may decide (`viewer.basis`), not who asked. It also says why an approved move no longer counts: its decider may no longer approve, someone else can approve now, or the application changed (then: ask again). The record page shows "No longer counts", the reason and who can replace it; "Replace approval" only to a viewer who may decide. An approval that stands never shows a form. With no approver named nothing changed (tested).
- B2: three true reasons, computed in SQL (`move_approval_blocked`): “<names> hold “<role>” from before it could approve this. Give it to them again.” / “the only person in <company> who holds “<role>” is the one who asked. Give it to someone else.” / “no one in <company> holds “<role>”.” Any other cause: “Nobody can approve this now.” The owner seat sees such a waiting request, on the record page and in the work list, without a form, only if the owner may read the record.
- N1 reworded ("if they hold that role"). N2: holders of the Approve right outside the role read decided requests on the record again (one predicate), not waiting ones. N3: a departure by a published change says so; no person is named.
- Also: the language coverage decision for the new `approver` key was missing since round 1; preflight refused it.
- Listed, not built: N4 (controls for the compile refusal, the account lock and the person test; a concurrency test), N6 (test that the drafter's prompt lists roles). An approval that lapsed on a record edited since still offers "Replace approval"; the press is refused as stale and a new request works.

## Decisions
- Round 2: the "asker" sentence says who holds the role, not "the only person who may approve", so it stays true when others hold the right outside the role; people to be given the role again are named first.
- An unused sole-owner approval stops counting once another person can approve (0209's rule at its verifier).
- The owner deciding someone else's request under this rule is also recorded `sole-owner`; the history then says "Approved by the owner; nobody else could decide it".
- A demo identity with no staff account is not a person for the count (R2 counts accounts).
- The page names people by staff name to whoever may see the request.
- Minimal edits in files other topics own: `surface-composition.ts`, `surface-runtime.ts` (shared approval body), `change-title.ts`.

## Controls
`test/evidence/OWNER-APPROVER-1.expected-red.json` (12): unnamed-approver-no-exception, named-approver-only, changed-approver-current-release, change-applied-only-by-named, consume-while-decider-stands, own-request-while-another-could, other-people-by-any-route, stored-self-approval-states-its-basis, decision-audit-row, sole-owner-departures, approver-change-is-rendered, lapsed-own-approval-is-replaceable.
Older controls on 0222 (12): `APPROVAL-COMPOSES-1`: approval-composes-revoked-approver; `X30-APPROVAL-BLOCK`: x30-consume-company, x30-consume-image, x30-consume-operation, x30-consume-decider-authority, x30-apply-stale-change, x30-self-approval, x30-consume-reviewed-arguments, x30-adr-consume-transition, x30-company-history; `X42-S2`: x42-s2-decide-authority, x42-s2-decide-policy-hold.
Run red in this round: lapsed-own-approval-is-replaceable (restores the old predicate; 1 kill, then restored, 5 passing). No other anchor text changed; the orchestrator runs the rest on GitHub.

## Gates
### Fix round 2 (this code)
Sandbox, 2026-12-22, Node 22.22.2, PostgreSQL 16, on code head `0c90eed2c` (named-approver, x30 and by-name ran one commit earlier: same SQL and TypeScript, a shard tag apart).
- PostgreSQL, pass/fail: named-approver-lapse 5/0, named-approver 6/0, x30-approval-block 30/0, combined-business-rental 3/0, by-name-narrows-holders 1/0, staff-company-memberships 18/0, purchase-approvals 1/0, approval-composes 11/0, customization-validation-record-button 2/0.
- Unit and architecture: named-approver, learn-tour, x30-approval-block, approval-composes, combined-business-compose, expected-red-live-target: 63/0. `check-expected-red.sh`: 4807 entries name live text.
- Typecheck, eslint, prettier, `regen-shared --check`, `check:schema` (C.UTF-8 cluster): clean. Preflight: every step passes but lock-observability, where two cases need a directory the user cannot write and the sandbox runs as root.
- Not run: the full CI matrix, browser specs, and every control but the one above.

### Fix round 1
Fix round 1 (the earlier lane's runs, at `1ec3e52aa` to `217b58898`; they do not cover round 2):
Node 22.22.2, sandbox PostgreSQL 16 via fake-docker, vendored zone data. No workflow dispatched.
- Typecheck exit 0; eslint and prettier clean on touched files; `regen-shared --check` current; `check:schema` PASS (219 applied, 219 verified); expected-red validate OK (4806 entries); language-coverage preflight OK with this packet's decision file (the first round had none).
- Unit: the 99 files that reach the changed code, 1616 tests: 1615 passed, and the one red (the button list) is fixed, learn-tour 8/8.
- Architecture 394/401 before the coverage file: that red is fixed (preflight.test.ts); the other 6 are the sandbox-only ones other lanes list (3 container guard, 1 lock deadline, 2 unrecordable lease).
- PostgreSQL: named-approver 6/6 and combined-business-rental 3/3 on the final SQL and pages; x30-approval-block 30/30 (the first round's two "pre-existing" failures were stale zone data, gone after the join); approval-composes 11/11; staff-company-memberships 18/18; linked-step 14/14; by-name-narrows-holders 1/1; purchase-approvals 1/1; customization-validation-record-button 2/2; ai-employee 11/11.
- Expected-red, each red as declared then restored green: this packet's 11/11; the older ones 12/12 (x30 nine, x42-s2-decide-authority, x42-s2-decide-policy-hold, approval-composes-revoked-approver). `expected-red-live-target.test.ts` 13/13.
- Not verified: full CI; browser suites (`purchase-approvals.spec.ts` reads the approvals page); a passkey ceremony (the owner's staff session is a row); PostgreSQL files not named here.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/named-approver.test.ts` (about 6 min). A sole owner asks for a quote's approval and is refused while no approver is named. The owner names "Quote desk"; Mo, given that role, opens the quote, reads what is asked and by whom, and approves; Ana (Admin), Bo (same role, other branch) and an AI employee cannot. Mo leaves the role and the approval stops working. The owner names "Quote lead" instead; only Lea decides. The owner cannot approve their own request while anyone else may; once alone they can, and the quote's history says nobody else checked it and who left.
2. The same command with `test/postgres/named-approver-lapse.test.ts` (about 5 min): the owner asks, Mo approves and leaves, the owner's quote page says the approval no longer counts and offers "Replace approval", and the quote moves; a request nobody can decide says why, and the owner sees it without a form.
3. The same command with `test/postgres/combined-business-rental.test.ts` (about 6 min): the combined business names a "Rental desk" approver, who decides on the record page; the unit goes out and back.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OWNER-APPROVER-1","base":"fd8e749ffbf438aa48c72f300284c13af649a1ac","head":"0c90eed2c49192f439994ff2bb46c8ba1880a026","changedPaths":[".github/workflows/ci.yml","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","db/migrations/0219_named_approver.sql","db/schema.snapshot.json","docs/decisions/ADR-0006-human-controlled-release-activation.md","docs/execution/packets/OWNER-APPROVER-1.md","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/move-approval.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/move-approvals.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/approval.ts","packages/customization/src/change-member.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/change-title.ts","packages/postgres-provider/src/move-approval-service.ts","packages/postgres-provider/src/move-approval.ts","packages/runtime/src/record-approvals.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/APPROVAL-COMPOSES-1.expected-red.json","test/evidence/OWNER-APPROVER-1.expected-red.json","test/evidence/X30-APPROVAL-BLOCK.expected-red.json","test/evidence/X42-S2.expected-red.json","test/fixtures/g2/language-conformance/decisions/OWNER-APPROVER-1.json","test/helpers/combined-business-gaps.ts","test/helpers/combined-business-world.ts","test/helpers/reachability-producers.ts","test/helpers/staff-role-assignment.ts","test/postgres/combined-business-rental.test.ts","test/postgres/linked-step.test.ts","test/postgres/named-approver-lapse.test.ts","test/postgres/named-approver.test.ts","test/unit/learn-tour.test.ts","test/unit/named-approver.test.ts"],"symbols":[]}
```
