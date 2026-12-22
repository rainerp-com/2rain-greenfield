# APPROVAL-ADMIT-1 — may an approval on a move go through staff review?

Status: DESIGN. Read, not run: no test, database or browser was started for this file.
Lines are on `packet/BATCH-251L` (`cacd284d7`) unless a branch is named. Short names: CS = `packages/postgres-provider/src/customization-service.ts`; 0207, 0209, 0217, 0222 = `db/migrations/<number>_*.sql`; FORM = `packet/APPROVAL-FORM-1`; REPAIR = `packet/OWNER-REPAIR-1`.

## 1. What exists today

The gap is real and still open on every branch in the brief. An approval change is stopped at three places:
1. CS:528-532 `STAFF_REVIEWABLE` lists `addField`, `changeSet`, `saveStaffRole`. It is asked when the author presses "Send for review" (CS:4041) and again by the worker (CS:4535).
2. CS:4606-4608: a change with no storage is refused unless it is a `saveStaffRole`.
3. 0217:147, in `staff_release_terms`: without a prepared storage generation only `saveStaffRole` is shown to a reviewer. 0195 narrowed this on purpose, and the control `staff-review-without-storage-any-kind` holds it.

No other step refuses by kind: the request (0207:141), the insert (0207:447), the pre-check (0207:551), the no-storage preparation and the approval trigger are general (0207:416 names `saveStaffRole` only for its own author rule). `KIND_NOT_ADMITTED` is already an allowed refusal code (0207:52). So I found no fourth gate by reading; only a run proves it.

Protections already there, which stay as they are:
- **Author.** Must be an active account, hold Customize author for all companies, and not be an AI employee (0207:114, 369-380); asked when the change is sent and again in the transaction that shows it to reviewers. The only staff-path grant of that right I found is the owner seat (`0192_staff_owner_seat.sql:136`), and a composed role cannot contain it. **So today every author on the staff path is an owner.** That is a fact about the grants, not a rule of this gate.
- **Two people.** The maker or author is refused as approver (0209:153-176), except a sole owner on their own design, and the row trigger asks again (0209:189).
- **One change, one candidate, live base.** One patch per review (0217:135), same live release, no second patch on that candidate, worker-made evidence (0207:369-440).
- **Replay.** The worker rebuilds the change from the stored bytes and compares them (CS:4546-4587).
- **Reviewer's words.** `approvalSentences` (`render.ts:2716`) says put on, taken off, other approver, asker may decide. It is computed from the two releases, not from the patch.
- **Who decides a record.** 0222 is not touched. A named role only narrows who may approve.

Three things found while reading that the packet record does not say:
- **A. Entered values are invisible to the reviewer.** `requireApproval` also accepts `argumentFields` (values the asker enters and the move writes). No sentence in `render.ts` mentions them, and taking the approval off LEAVES them on the move (`apply/approval.ts:149`), so the move could then write those fields with no approval.
- **B. On, off, on again is refused.** Putting the same approval back gives exactly the content of the earlier release. `ensurePersistedRelease` (`composed-application-runtime.ts:1979-2023`) finds that release under another parent and refuses: "already recorded under a different parent". The same happens for approver A, then B, then A. The form shows only its general refusal. It ends as soon as any other difference is live. Roles can meet it too.
- **C. Nobody gains the Approve right by a publication, except the owner seat.** A person's role is sealed when it is given (0118/0192). When an approval is taken off, its right is retired and removed from role holders (0217:18-81); putting it back does not return it. The owner gives the role again.

### What somebody with only the author's rights could try
| Attempt | What stops it |
|---|---|
| Take off an approval that is in their way | Second person, or the recorded sole-owner path with a fresh passkey. The sentence "no longer needs an approval" is shown. Rule 5 below adds: the author must be an owner |
| Name a role they hold as approver | Same. The role must already hold the Approve right (compiler, `move-approvals.ts`); the asker still cannot decide their own request |
| Set "the asker may also decide" on a live approval | The engine refuses: take it off first (`approval.ts:158-172`). That is two reviews, each with its own sentence |
| Hide field writing in `argumentFields` | NOT stopped today. Rule 2 below |
| Put an approval on edits of a record nobody reviews | Not on the form. Rule 2 refuses it |
| Hide the change among others in a set | A set must equal a form's own rebuild (CS:4568-4579), and a set without storage stays refused |
| Send another storage-free change this way (automation, permission limit, layout) | Not in the list. Rule 1 |
| Two moves whose labels read the same, so the engine picks the other one | Only the form hides them. Rule 3 makes the worker refuse them |
| Lose the owner seat after sending | Rule 5, asked again when the design is reviewed, signed and applied |
| Send an AI-drafted change nobody looked at | An AI draft needs the screen's fresh confirmation (CS:4042) |
| Block work by putting approvals everywhere | Not a gain of access. The second person reads it, and an owner can take it off |

## 2. Options

**Option 1. Admit any change that has no storage.** Cost: smallest edit. Breaks: the reason for 0195. Goes wrong when an automation, a permission limit or a calculation, whose review words nobody checked for this path, reaches an approver as a normal design.

**Option 2. Add the kind name `requireApproval` beside `saveStaffRole`.** Cost: one migration and two lines of code. Goes wrong with finding A: a saved draft with `argumentFields` is approved by someone who was never told, and later taking the approval off leaves a move that writes fields freely.

**Option 3. A named list, where each kind brings its own exact shape and its own author rule (chosen).** Cost: one migration that restates `staff_release_terms`, one small SQL helper, one replay function, and nine older controls pointed at the new file. Goes wrong if the SQL shape and the form drift apart: then a good change is refused with "this kind of change cannot be reviewed this way yet". That is a visible failure, never a silent one.

Rejected without a full option: hiding the approval in a set together with a dummy field so that it has storage. It leaves a field nobody wanted and avoids the gate instead of answering it.

## 3. Decision

**Yes: admit `requireApproval`, for a move only, as the second entry of a named list. No general rule for changes without storage.**

Rules, in the order they are asked:
1. **Kind.** `requireApproval` joins `STAFF_REVIEWABLE` for the visual form and the assistant. A set stays as it is.
2. **Shape.** Only `kind`, `entity`, `action`, `required`, `approver`, `requesterMayDecide`; `action` must be there. `argumentFields`, `changes` and `whileIn` are refused. Checked in TypeScript and again in SQL, whether or not the change has storage.
3. **Replay.** The worker rebuilds the change with the form's own function from the live design and requires the same bytes. This also refuses a move the form would not offer (same-reading labels, line tables), and taking off an approval that carries entered values (finding A).
4. **No storage.** Allowed only for the two listed kinds, with no storage plan and no generation, inside the same 23 hours as a role.
5. **Author.** The checks of section 1, plus: a change that takes an approval off or carries an approver must have an author who holds the owner seat NOW. It is asked in `staff_release_terms`, so at review, at signing and when applied. Today it refuses nobody; it keeps the rule true if Customize author is ever given to others.
6. **Approver.** Unchanged: another person, or the sole owner under 0209 exactly.

**On and off are not equal.** Putting an approval on only limits what people can do, so any permitted author may propose it. Taking it off, or changing who approves, can give existing people more to do, so the business owner must have chosen it: rule 5. A first approval that names its approver also falls under rule 5; that is stricter than needed and keeps the test free of a second design lookup.

**On without off must not ship.** An owner who puts an approval on with nobody else in the company cannot open their own record (0222: with no approver named there is no sole-owner exception). They need "off" to get out.

No permission, no grant and no table. The change does widen which designs reach an approver, so the migration is Critical and wants a read.

### OWNER questions
- **OWNER 1. Who may take an approval off or change who approves?** (a) An owner writes the change and it is approved as any design: recommended, and what the brief builds because it gives nobody anything an owner did not choose. (b) Anybody who may write designs, with a second person: looser. (c) An owner must be the one who APPROVES it: strictest, but a company with one owner and a second approver could then never take an approval off, because the owner wrote the change and may not approve it.
- **OWNER 2. May "the asker may also decide" be offered on this form?** The engine and the form have it. It makes an approval a note rather than a check. Recommended: keep it, because the design's reviewer reads the sentence and it is still more than no approval.
Neither question stops the build: 1(a) is built and changes nobody's access without an owner; 2 changes nothing that exists.

## 4. Build brief

**Base.** New branch `packet/APPROVAL-FORM-2` from `packet/BATCH-251L`; merge `packet/OWNER-REPAIR-1`, then `packet/APPROVAL-FORM-1`. A trial merge of each pair shows conflicts only in `package.json`, `scripts/run-matrix.sh`, `.github/workflows/ci.yml`, `test/helpers/reachability-producers.ts`, `test/architecture/expected-red-live-target.test.ts` and `packages/customization/src/targets.ts`. In `targets.ts` keep both sides: REPAIR's `journalTargets` and FORM's `approvedMoves`. The rest: AGENTS.md section 5, `regen-shared`. The named approver must exist once, as 0222.

### Slice 1 — the gate (smallest useful; Critical)
Files:
- `db/migrations/<next free>_staff_review_approval_change.sql` (0223 on this base; UNIT-STOCK-2 and STORAGE-ON-1 also take numbers, integration renumbers):
  - `north_star_internal.staff_reviewable_without_storage(change jsonb) RETURNS boolean`, IMMUTABLE, revoked from PUBLIC, granted to nobody. True for `saveStaffRole`; true for `requireApproval` when `jsonb_typeof(change->'action')='string'` and `change - ARRAY['kind','entity','action','required','approver','requesterMayDecide'] = '{}'`. Anything else, NULL included, is false.
  - `staff_release_terms` restated from 0217:85 with two edits only. The no-storage branch asks the helper instead of naming the kind. A new clause inside the staff-review block: when the kind is `requireApproval`, the shape must hold, and when `required` is false or `approver` is present, `platform.staff_has_role(t,e,author,'staff-owner')` must be true.
  - `staff_review_refusal` (0207:369) is not edited. If Customize author is ever given to somebody who is not an owner, that packet adds the refusal there, so that the author is told instead of waiting.
- `customization-service.ts`: `STAFF_REVIEWABLE`; in `#prepareRequest` a replay branch for the kind before `#admitChange` (which still runs), then the no-storage test through a small named list. Refusal: the existing `KIND_NOT_ADMITTED`. No owner-seat check here: this login may not call `staff_has_role`, and losing the seat already answers `GRANT_LOST` (0207:380).
- `packages/customization/src/move-approval-draft.ts` (from FORM): add `matchesMoveApproval(definition, authored, stored)`: `savedMoveApproval`, the move is in `moveApprovalTargets`, `composeMoveApproval` proposes the same bytes. Make `composeMoveApproval` refuse "off" on an approval with entered values: "This approval also collects values, so it cannot be taken off here." Export it in `index.ts`.
- One short amendment in `docs/decisions/ADR-0081-staff-sign-in-and-decision-authority.md`: the list, the shape, rule 5.
- Point these nine controls at the new migration, same mutation, and run each red: BUILDER-REVIEW-1 `builder-review-direct-alias`, `builder-review-upgrade`; LABOUR-COST-1 `lcr3-unmark-terms-author-holds`; OWNER-SEAT-2 `second-approver-replayed-patch-authored`; ROLE-PUBLISH-SIGNED-1 `staff-review-without-storage-any-kind`, `role-reviewable-after-author-lost-permission`, `role-without-storage-not-reviewable`; STAFF-APPROVAL-MERGE-1 `lapsed-review-leaves-decisions`; STAFF-DRAFTS-1 `withdrawn-review-offered`. A tenth, ROLE-PUBLISH-SIGNED-1 `storage-change-prepared-without-storage`, is anchored on CS:4606-4608: update its text and run it red too.
- Regenerate `db/schema.snapshot.json`.

Test: new `test/postgres/staff-review-approval-change.test.ts`, with the real request, worker and decision functions: on, role named, off, each live after a second person's decision; and each refusal in the table of section 1.

### Slice 2 — "Send for review" on the form
Files: `staff-approval-draft.ts` (remove `APPROVAL_REVIEW_WITHHELD`; add `submit` and a review token as `staff-role-draft.ts` does, with `staffReviewOffer` and `submitConfirmedStaffChange`, own token label `northstar.staff-approval-review/v1`), `apps/web/src/staff-approval-screen.ts`, `app-server.ts` (one review field), `surface-runtime.ts`, `component-registry.ts` (the button; the three-step sentence stays), `pilot-composition-root.ts` (pass `submit` and `withheld`). Show the service's own sentence when a save is refused (finding B). `owner-clicks-approval-form.test.ts` asserts today's stop: replace those lines with the sent review; its other checks stay.

### Slice 3 — the journey with a second person
New `test/postgres/owner-clicks-approval-people.test.ts`, honesty rules of `owner-clicks-second-approver.test.ts`, blank company, deployed processes, no operator step beyond the two hosting debts. Use `clickRecordDesign`, `clickRoleDesign`, `inviteStaff`, `giveRole`, `secondComputer`.
1. The owner clicks a quote-like record live, without the "Opening a record needs an approval" box.
2. Approval of a move: "Quotes: Open", needed, anyone who may. Send, approve as the only approver, live.
3. A role "Quote desk" with "Approve Open", and the right to read quotes. Live. A second role without "Approve Open". Live.
4. Name "Quote desk" as the approver. The reviewer's page shows the sentence. Live.
5. Invite Sam (Quote desk) and Lee (the second role); each enrols at their own computer.
6. The owner opens a quote, presses Open, Ask for approval. The owner is offered no Approve button.
7. Lee opens the quote's address: no decision form. Sam opens it: reads what is asked and by whom, and approves.
8. The owner takes Sam out of the role before using it. The quote says "No longer counts"; the owner, now the only person with the right, presses Replace approval, and Open runs.
9. The owner takes the approval off, sends it, approves it, live. A second quote opens with no question.
Read on pages first, then in storage: one audit row per decision, the second marked sole-owner and naming Sam; six own design approvals (record, approval on, two roles, approver named, approval off).
Known limits to state in the record: Sam and Lee get the address from the owner (SHARED-LISTS-1); every publication voids a waiting request, so ask only after the last design; the sign-in limit is 30 in 15 minutes per address (REPAIR gap 8), so count sign-ins first. Use `LINEAGE_INSTALL_VOLUME`: at least six releases after the install.

The two-person design rule belongs in slice 1's service test: with a second design approver present, the owner's own approval change is refused to the owner and accepted from that person.

### Slice 4 — on, off, on again (finding B)
First a red test: same approval on, off, on. Then decide in `ensurePersistedRelease` whether a tenant release with the same content may be recorded again under the new parent. Rollback reads the parent (ADR-0013), so this is release-lineage work with its own read; do not fix it inside slices 1 to 3. Until then slice 2 shows the plain sentence.

### Later, listed only
Approval of edits and of line moves (needs its form first); entered values (needs a reviewer's sentence and a rule for "off").

### Rules the build must keep
No kind admitted by the absence of storage alone. No change to 0209, 0222, any grant, limit or timeout. No new exception for the assistant: it drafts the same member and the person confirms it on the form. No industry word in runtime code. No existing control removed.

### Expected-red controls (`test/evidence/APPROVAL-FORM-2.expected-red.json`)
| Name | What it removes | What must go red |
|---|---|---|
| admit-only-listed-kinds | the helper answers true for any kind | another storage-free change becomes reviewable |
| admit-approval-shape-sql | the key check in the helper | a stored draft with `argumentFields` is shown to a reviewer |
| admit-approval-replay | the `matchesMoveApproval` call | a move whose label two moves share is prepared |
| admit-off-needs-owner | the owner-seat clause | a change taking an approval off stays reviewable after its author lost the seat |
| admit-approval-second-person | the maker check in 0209, for this kind | the author approves their own change beside a second approver |
| admit-off-keeps-values | the refusal of "off" with entered values | the move writes a field with no approval |
| journey-outsider-offered | the named-role test in 0222's `move_approval_named` | Lee is offered the decision |
| journey-beside-browser | a request made outside the pages | the request logs differ |
To reach the SQL checks alone, the shape and owner-seat controls ask `staff_release_terms` on a prepared row with the TypeScript check bypassed in the fixture, as ROLE-PUBLISH-SIGNED-1's test does for its S1 control.

### At the same time
- Slice 1 (migration, CS, `move-approval-draft.ts`, `index.ts`) and slice 2 (provider, screen, pages, composition root) share no file after the joined base is pushed. Slice 2 is finished only on top of slice 1.
- Slice 3 adds one test file and helpers; it can be written beside both and goes green last.
- Slice 4 edits `composed-application-runtime.ts` and may start now.
- CS is also edited by GO-LIVE-WAIT-1, STORAGE-ON-1, UNIT-STOCK-2 and RENTAL-FORMS-1. RENTAL-FORMS-1 touches the `changeSet` test a few lines above slice 1's branch: join, keep both. `staff_release_terms` is restated by none of them; whoever restates it next must start from this version.

## 5. Not settled by reading
- Whether a fourth check waits behind the three. Slice 1's first test answers it in one run.
- Finding B was read, not run: the permission's `lifecycle` key is deleted on re-use and the default restored, so the bytes should be equal.
- What a record page shows for a request that was waiting when the approval was taken off. The database keeps the row; no page was read for this case. Slice 1's test should look.
- Whether a role that still lists a retired Approve right reads well on the role form after "off".
- Whether the journey fits under the sign-in limit with three people. Count before writing.
