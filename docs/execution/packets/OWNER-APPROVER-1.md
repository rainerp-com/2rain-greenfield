# OWNER-APPROVER-1 — the owner names who approves a record's approval step (gap G11)

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Lane 2026-12-21, `packet/OWNER-APPROVER-1`; joined `origin/packet/BATCH-250` at `eab3c87c6`, then `684cb5e83`. Tier: Critical (approval authority, migration, RLS/grant SQL).
Migration `0219_named_approver` (provisional; BATCH-250C also takes 0219 and up). No reader rung. No permission or grant added or widened.

## Start (what exists, what is missing, the slice)
- Exists: X30's approval block (`requireApproval`, `apply/approval.ts`) mints an "Approve <action>" right; any holder in the record's company decides (0119); the asker never decides their own unless `requesterMayDecide`. Staff roles the owner composes (`saveStaffRole`) are given per company (0118).
- Missing: a way to say WHO approves.
- Slice: `requireApproval` widened with `approver: {kind:'role', roleKey}`, also on an approval already on, to change only who approves. Compiled into the catalog approval, compared both ways at admission. SQL narrows the Approve right to holders of the named role in decide, review, apply, consume and the worklist; the record page shows the request and its form to whoever may decide it.
- Follow-ups (listed, not built): the Customize form for approvals and the owner journey by clicks (next packet; G11 stays open with that narrower line); naming a person directly (a release carries no principal identity: one person is named by a role given to them alone).

## Claims
1. Only the named approver decides, moves and proposed changes alike. A holder outside the role, a holder in another company and an AI employee are refused.
2. Rule 1: who decides is read from the caller's pinned release. An older request is decided only by the approver named now.
3. Rule 2: with no approver named the asker is refused, a sole owner too (0119). With one named, a person holding the owner seat and the Approve right, in the role or not, decides only while no other person holds that right by any route.
4. Rule 3: every decision writes one append-only audit row; a sole-owner one stores who lost the right in the last 30 days, how, when and by whom, and the record's history says so.
5. Rule 4: a decision counts only while its decider would still qualify, asked when the move runs.
6. A role that could never approve does not compile, on any release.

## Fix round 1 (review REVISE 5f530a6eb; rulings R1-R3 taken, ADR-0006 amended 2026-12-21)
- D1: the exception needs a named approver. D3: the storage CHECK uses `IS NOT DISTINCT FROM`; `decided_as` is not required, because a decision made before 0219 has none and must stay consumable.
- D2: the reviewer reads a sentence for an approval put on, taken off, given another approver, right, states or requester rule; `requireApproval` counts as a permission change; Decisions titles it "Approval of <action>: who approves".
- D4: the record page and `/?recordApprovals` share one body (action, line, who asked by name, every proposed value under its screen label); no Approve when the values are hidden.
- D5: refused at compile when the role lacks the Approve right, the record's view or, for edits, the right to edit, or when the type is shared between companies; "all permissions" does not cover a right given by name only. The page says "Nobody can approve this now: no one in <company> holds <role>", or names who can; the reviewer reads that requests wait while nobody holds the role.
- D6: other people are counted as 0209 counts them, by any route; departures on the audit row.
- Low lines: the asker who may decide gets the form on the page; the page reads one list, so a failed read says it failed; the audit covers inserted decisions and refuses TRUNCATE; the history reads the audit table; the drafter is told the change right is needed and is given the staff roles; naming the approver already named is refused. An older reader refusing the new key loudly is wanted.
- Older controls: the twelve named point at 0219 (five with new text). Tests give roles through the owner's signed staff decision (`test/helpers/staff-role-assignment.ts`).

## Decisions
- An unused sole-owner approval stops counting once another person can approve (0209's rule at its verifier).
- The owner deciding someone else's request under this rule is also recorded `sole-owner`; the history then says "Approved by the owner; nobody else could decide it".
- A demo identity with no staff account is not a person for the count (R2 counts accounts).
- The page names people by staff name to whoever may see the request.
- Minimal edits in files other topics own: `surface-composition.ts`, `surface-runtime.ts` (shared approval body), `change-title.ts`.

## Controls
`test/evidence/OWNER-APPROVER-1.expected-red.json` (11): unnamed-approver-no-exception, named-approver-only, changed-approver-current-release, change-applied-only-by-named, consume-while-decider-stands, own-request-while-another-could, other-people-by-any-route, stored-self-approval-states-its-basis, decision-audit-row, sole-owner-departures, approver-change-is-rendered.

## Gates
GATES

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/named-approver.test.ts` (about 6 min). A sole owner asks for a quote's approval and is refused while no approver is named. The owner names "Quote desk"; Mo, given that role, opens the quote, reads what is asked and by whom, and approves; Ana (Admin), Bo (same role, other branch) and an AI employee cannot. Mo leaves the role and the approval stops working. The owner names "Quote lead" instead; only Lea decides. The owner cannot approve their own request while anyone else may; once alone they can, and the quote's history says nobody else checked it and who left.
2. The same command with `test/postgres/combined-business-rental.test.ts` (about 6 min): the combined business names a "Rental desk" approver, who decides on the record page; the unit goes out and back.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OWNER-APPROVER-1","base":"8a690eff148c7e27dee5ed241e3f23f01d728a65","head":"c1d267273c433be3c74c69dac6c4397a69719c92","changedPaths":[".github/workflows/ci.yml","apps/web/src/surface-composition.ts","db/migrations/0219_named_approver.sql","db/schema.snapshot.json","docs/execution/packets/OWNER-APPROVER-1.md","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/move-approval.ts","packages/canonical-model/src/schemas.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply/approval.ts","packages/customization/src/patch.ts","packages/postgres-provider/src/move-approval-service.ts","packages/postgres-provider/src/move-approval.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/OWNER-APPROVER-1.expected-red.json","test/helpers/combined-business-gaps.ts","test/helpers/combined-business-world.ts","test/helpers/reachability-producers.ts","test/postgres/combined-business-rental.test.ts","test/postgres/linked-step.test.ts","test/postgres/named-approver.test.ts","test/unit/combined-business-compose.test.ts","test/unit/named-approver.test.ts"],"symbols":[]}
```
