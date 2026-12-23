# APPROVAL-FORM-2 — an approval of a move goes live by clicking

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51171528792
Lane 2026-12-22, `packet/APPROVAL-FORM-2`, holding APPROVAL-FORM-1, OWNER-REPAIR-1, BATCH-253 (`3fe4ec9f6`) and older-controls-254. Design: `designs/APPROVAL-ADMIT-1.md`, section 4, slices 1 to 3. Critical: migrations 0235 and 0236 (numbers of BATCH-254).

## Review round 1 (`reviews/APPROVAL-FORM-2.md` and `-1.md`, both ACCEPT with fixes)
- **S1, confirmed and fixed.** Off, then on again, left the owner approving their own request alone beside a person still in the named role; so did a role given before it could approve. Both were red on PostgreSQL first. Migration 0236: `move_approval_qualifies` refuses the sole-owner exception while another active person is in the named role in that company, whatever version they hold (ruling; ADR-0006, one bullet). The page names the person and both ways out: give the role again, or name another role. The off sentence, the approver sentence and the form say the role must be given again.
- 0236 also restates 0222's worklist with the same condition, so an owner's unused approval says "someone else is in the role that approves now". It only tightens: no grant, permission or table.
- **S2, confirmed and fixed.** The default (`requesterMayDecide: false`, `required: true`) is dropped before a draft is recorded, on every channel. An older draft that holds `requesterMayDecide: false` opens, is found again on Save, and is sent as one change.
- Service test for a person who is not the owner: a record type they may not read is neither shown nor accepted, and without the author grant there is no form.
- Words: changing only who approves where the asker may also decide (tick the box again); "legal_entity read" in the form's steps; the journey's untrue comment. APPROVAL-FORM-1's record points here.
- Not changed: two spellings already saved before this fix still block each other until something else goes live (nothing wrong goes live); an old draft that spells `required: true` opens but cannot be sent; composing it again makes a second spelling, and both are then blocked until something else goes live (withdraw the old one first where possible). Notes N2, N3, N5 of the reviews are follow-ups.

## Start (what exists, what is missing, the slice)
- Exists: the approval engine and named approver (0222); the form up to a saved draft (APPROVAL-FORM-1); asking on the record page (OWNER-REPAIR-1).
- Missing: staff review refused every change without storage except a staff role (`customization-service.ts`, 0217 `staff_release_terms`), so an approval could not be sent.
- Slice built: a named list with an exact shape per kind, "Send for review" on the form, and the journey with three people.
- Left: slice 4 (see Found: probably not needed) and the follow-ups below.

## Built
1. **Gate.** Migration 0235: `staff_reviewable_without_storage` (a staff role; `requireApproval` of a move with only the settings the reviewer is told) and `staff_release_terms` restated from 0217 with two edits. No table, permission or grant.
2. **Replay.** The staff worker rebuilds the change with the form's own function from the live design and requires the same bytes (`matchesMoveApproval`). Entered values, edits, a line's own moves and a move the form does not offer are refused with `KIND_NOT_ADMITTED`.
3. **Owner seat (rule 5).** A change that takes an approval off, or names who approves, is shown, signed and applied only while its author holds the owner seat.
4. **Form.** Its own review token and "Send for review". A refused save shows the service's sentence. An approval that also collects values cannot be taken off here.
5. **Journey.** `owner-clicks-approval-people`: blank company, deployed processes, two hosting debts, six own design approvals. The owner asks; Lee, outside the role, is offered nothing; Sam, in the named role, decides; Sam loses the role before it is used, the page says “No longer counts”, the owner replaces it and opens the quote. Then the approval is taken off and a second quote opens with no question.

## Questions the owner may still change (neither blocks)
- **OWNER 1.** Who may take an approval off or change who approves? Built: (a) an owner writes the change and it is approved as any design. (b) Anybody who may write designs, with a second person. (c) An owner must be the one who approves it; a company with one owner and a second approver could then never take one off.
- **OWNER 2.** May "the asker may also decide" be offered on this form? Built: yes, kept. It makes an approval a note rather than a check; the design's reviewer reads the sentence.

## Found
- No fourth gate waits behind the three the design names: the service test runs request, worker, decision and go-live for on, role named and off.
- An approval of a **built-in** move compiles only where the platform already declares its Approve right ("Release order"). Elsewhere ("Mark ready") saving is refused by the compiler, though the form offers the move. APPROVAL-FORM-1's record says built-in moves work. Visible, not silent; follow-up.
- **Finding B of the design does not happen.** On, off, on again is saved and offered for review (last step of the journey): a release's root includes the release before it (`packages/compiler/src/compiler.ts:910`), so the same content after another release is another release. Approver A, then B, then A was not run; the same rule applies. Slice 4 looks unnecessary; the orchestrator decides.
- One address may send 30 sign-in and decision requests in 15 minutes. The journey needs about 49 (counted from its steps), so the owner goes on at a second computer with a spare passkey (OWNER-REPAIR-1 gap 8). No limit was changed.
- A request still waiting when the approval is taken off disappears from the record's page without a word.

## Follow-ups
Hide built-in moves that cannot compile. Name the record type in the Decisions title. Say who holds the right when nobody is named. Approval of edits and of line moves. Entered values. SHARED-LISTS-1: the approver gets the record's address from the owner. How a retired Approve right reads on the role form was not looked at.

## Decisions
- Controls for the reviewer's text and the author's seat change a prepared row in a rolled-back transaction, because the worker refuses such a change first.
- Two moves of one record that read the same cannot be compiled, so the replay control uses entered values instead of the design's example.
- Lee holds neither the right nor the role, and the database asks for the right first; `journey-outsider-offered` therefore removes both checks.
- Files of other topics, minimal: `owner-clicks-repair.ts` (`takeRole` beside `giveRole`), shards 215 to 218, `learn-tour.test.ts` (one more button).

## Controls (`test/evidence/APPROVAL-FORM-2.expected-red.json`, 15)
Round 1, red and restored in this lane, 6: sole-owner-while-role-stands, approval-default-never-stored, older-approval-draft-found-again, form-only-readable-types, form-needs-author-grant, off-says-who-loses-the-right.
Earlier, 9: admit-only-listed-kinds, admit-approval-shape-sql, admit-approval-replay (run again), admit-off-needs-owner, admit-approver-needs-owner, admit-approval-second-person, admit-off-keeps-values, journey-outsider-offered (0236 now, run again), journey-beside-browser.
Re-pointed to 0236 and run red and restored, 6: unnamed-approver-no-exception, other-people-by-any-route, lapsed-own-approval-is-replaceable, x30-self-approval, x30-company-history, x42-s2-decide-authority. `own-request-while-another-could` (0222) now declares only the case of a person outside the role: in the role, 0236 refuses too. Run red and restored.
Re-pointed to 0235 before the review, not run again after the renumbering, 10: builder-review-direct-alias, builder-review-upgrade, lcr3-unmark-terms-author-holds, second-approver-replayed-patch-authored, staff-review-without-storage-any-kind, role-reviewable-after-author-lost-permission, role-without-storage-not-reviewable, storage-change-prepared-without-storage, lapsed-review-leaves-decisions, withdrawn-review-offered.

## Gates (round 1, on the join with BATCH-253)
Sandbox, Node 22.22.2, PostgreSQL 16 via fake-docker, vendored zone data.
- PostgreSQL, green: staff-approval-draft 1/1, named-approver-standing 1/1, staff-review-approval-change 1/1, owner-clicks-approval-form 1/1, owner-clicks-second-approver 1/1, staff-review-requests 1/1, and restored under their controls named-approver, named-approver-lapse, x30-approval-block, staff-company-memberships. owner-clicks-repair 1/1, and owner-clicks-approval-people restored under its control.
- Red before the fix: both routes of S1 (named-approver-standing, each route alone) and S2 (staff-approval-draft).
- Unit, all files: 3553 tests passed in the four suites. One failed (`learn-tour`: the merge moved a marker; corrected, 8/8), and two files were killed for memory because too much ran at once: alone, language-conformance-ledger 24/24 and combined-business-compose 6/6.
- Architecture, all files: 398/404; the six reds are the sandbox-only ones APPROVAL-FORM-1 lists (container guard 3, lock deadline 1, lease 2).
- Typecheck, eslint, prettier, `regen-shared --check`, `check-expected-red.sh` (5097 entries): clean. `db/schema.snapshot.json` regenerated (232 migrations).
- Preflight: 17 of 18 steps; lock-observability needs a folder root cannot write (as APPROVAL-FORM-1).
- Not run: full CI, browser specs, other PostgreSQL files, the fresh-tenant replay snapshot.

## Test it yourself
As the owner, on Customize: "Approval of a move", pick a move of your own record type, Preview approval, Save draft, Send for review; approve it on Decisions. Press the move on a record: it asks for an approval. Take it off the same way. Or run (about 10 min):
`PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-approval-people.test.ts`

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"APPROVAL-FORM-2","base":"3fe4ec9f67bd691e4c1b9cc4082b1868d4e404ed","head":"fb453392301f85c40adff018bbecb98699dc5854","changedPaths":[".github/workflows/ci.yml","apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/staff-approval-screen.ts","apps/web/src/surface-runtime.ts","db/migrations/0235_staff_review_approval_change.sql","db/migrations/0236_sole_owner_while_role_stands.sql","db/schema.snapshot.json","package.json","packages/customization/src/ai-draft.ts","packages/customization/src/apply/approval.ts","packages/customization/src/index.ts","packages/customization/src/move-approval-draft.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/staff-approval-draft.ts","packages/runtime/src/record-approvals.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/surface-grammar-conformance.test.ts","test/evidence/APPROVAL-FORM-1.expected-red.json","test/evidence/APPROVAL-FORM-2.expected-red.json","test/evidence/BUILDER-REVIEW-1.expected-red.json","test/evidence/G15-PRICE-DATES.expected-red.json","test/evidence/LABOUR-COST-1.expected-red.json","test/evidence/LINKED-STEP-S2.expected-red.json","test/evidence/ONBOARDING-IMPORT-1-s1.expected-red.json","test/evidence/OWNER-APPROVER-1.expected-red.json","test/evidence/OWNER-SEAT-2.expected-red.json","test/evidence/REPORTS-1-s1.expected-red.json","test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json","test/evidence/STAFF-APPROVAL-MERGE-1.expected-red.json","test/evidence/STAFF-DRAFTS-1.expected-red.json","test/evidence/STORAGE-DEADLOCK-1.expected-red.json","test/evidence/UI-CUSTOM-1-s1.expected-red.json","test/evidence/UI-GAPS-1.expected-red.json","test/evidence/X30-APPROVAL-BLOCK.expected-red.json","test/evidence/X42-S2.expected-red.json","test/helpers/owner-clicks-designs.ts","test/helpers/owner-clicks-repair.ts","test/helpers/owner-clicks.ts","test/helpers/reachability-producers.ts","test/postgres/customer-price-form.test.ts","test/postgres/named-approver-standing.test.ts","test/postgres/owner-clicks-approval-form.test.ts","test/postgres/owner-clicks-approval-people.test.ts","test/postgres/price-lists.test.ts","test/postgres/rate-price-form.test.ts","test/postgres/record-import.test.ts","test/postgres/staff-approval-draft.test.ts","test/postgres/staff-review-approval-change.test.ts","test/postgres/tasks-refused.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/learn-tour.test.ts","test/unit/move-approval-form.test.ts","test/unit/named-approver.test.ts"],"symbols":[]}
```
