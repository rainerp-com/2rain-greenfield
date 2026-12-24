# SIGNIN-PAGE-1 — Customize for a signed-in person, with "Send for review"; shipped switched off

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/SIGNIN-PAGE-1` from `origin/packet/BATCH-263` `088454c48`. Slices S3 and A1 of `lane-briefs/SIGNIN-BUILD-1.md`. No migration, reader, permission, grant or dependency. No §4 Critical path edited; permissions topic, so a full review is asked for.

## Nothing changes until the owner's server is opened
- `STAFF_ERP_CUSTOMIZE` absent is off: `/?customize` is not served, posts to it do nothing, the Builder has no link to it. `STAFF_ERP_ASSISTANT` absent is off and `on` means what it meant. An unknown value stops the start; so do `customize` without drafting and `changes` without `customize`.
- Nothing in migrations, packages, starters, release files or scripts names a setting or the list of open kinds (unit test).

## Claims
1. With the page on, a signed-in author opens it, saves a change under their own name and sends it for the existing review. It went live in the deployed journey only through Decisions and the staff worker.
2. Approve, Activate, Recover and Roll back are absent: the service has no such method (`never` by type), no button is drawn, and each posted action gets the answer of an unknown action and writes nothing.
3. The person is a required argument on every draft of the screen; the 16 calls that passed nobody are fixed. In the local demo those drafts now carry the demo person too.
4. A kind that is not open is not offered, its editor does not open by address, and a posted or pasted one is refused before anything is recorded. A set is refused when any member is closed.
5. Only the author sees, opens and sends their saved change, with a token for that change, person, release, fence and policy epoch. After any access change it must be opened again.
6. A person without the environment-wide Customize right gets 403. A record type they may not read is named neither on the page nor to the model, and cannot be drafted on, opened or sent when posted by hand.
7. "Describe a change" (`changes`): the model receives the person's words and the names of readable record types, moves and stages. No record value left in the test, which compares every text value of the location table. Its draft is stored as the assistant's and only the person sends it. Provider errors show one plain sentence; a request is at most 2,000 characters; access that changes while the model answers saves nothing.

## Review round 1 (REVISE at `b53e3945e`), what changed
- **B1, fixed.** A change that names a type its author may not read, at any depth, is refused by the page's own draft, by the assistant's draft and for a saved change (not listed, opened or sent). The words are those of a type that does not exist; the test compares the two answers.
- N1: a failure that is not the service's own refusal shows one plain sentence and goes to the log. N2: `shareImport` and `shareDraft` are unknown actions here. N3: a staff role stays with its own form. N4: a scoped model reads only the code of a refusal, never its words. N5: the assistant's draft is checked against the kinds it was offered.
- N6, measured on the fixture only: two refused posts took 105 to 327 ms together. A full company was not measured.
- Controls: the text of `customize-no-approve-answers` is its own sentence; five are new (author right, another person's token, and B1 at each of its three places).

## The list of open kinds (for SIGNIN-KINDS-1)
- One function, `openReviewKinds` in `apps/api/src/staff-customize.ts`, asked once per request with the person. It answers today's four from the worker's own `STAFF_REVIEWABLE`: a person may draft `addField` and `requireApproval`; the assistant the last one. `saveStaffRole` stays with its own form. The fourth, `changeSet`, passes the worker only in the ready forms' shapes, which this page does not make, so no kind may be in a set here yet.
- **`b9cfb4fca` is the accepted code (batch 265).** The tip also holds SIGNIN-KINDS-1's accepted round 1 (`867f54507`, and through it batch 263 `044fefa81`). There the page reads `staffOpenedKinds` for the person and asks `everyKindOpened`, so a closed part of an open kind (tax, customer links, workflow buttons, stock in a lifecycle) is refused here too; sets stay closed. That join has not been read by a reviewer.
- The form table is `SIGNED_IN_FORMS`: fields, list columns, saved list views, metric cards, reports. A kind opened without a row there is accepted but has no form; S4 adds the row with its two cases.

## [I] points of the design, checked
- "The 16 calls use the server's identity": true, `#context(actor)` falls back to it. Confirmed by reading and by the count; now impossible by omission.
- "The form token needs nothing new": true, a post without it is 403 on this page.
- "A draft without a person is refused rather than misattributed": not true of the service itself (demo and tools may still omit it); true of the signed-in page, which refuses any actor but the request's own.

## Controls (`test/evidence/SIGNIN-PAGE-1.expected-red.json`)
All 11 of the accepted code, and one added after it (`customize-closed-shape-refused`), run red for their own sentence and restored here, also on the tip `0f7740a80`:
- Unit: `customize-draft-names-person`, `customize-off-when-absent`, `customize-closed-shape-refused` (a button that starts a workflow).
- Signed-in server: `customize-closed-kind-refused`, `customize-no-approve-answers`, `customize-author-right`, `customize-token-is-the-persons`, `customize-unreadable-type-refused`, `customize-assistant-unreadable-type-refused`, `customize-saved-unreadable-type-closed`, `describe-names-only`, `describe-unreadable-type`.

## Gates (sandbox PostgreSQL 16 en_US.utf8, Node 22.22.2, scripted model, no real call)
Accepted code (`b9cfb4fca`; its product code is `b52c4c58c` with one comment moved):
- PostgreSQL, 46 files, 45 green: `staff-customize-page` 3/3, `owner-clicks-customize` 1/1 (deployed processes), all of section 7 (`staff-field-preview` 5, `staff-review-requests`, `staff-review-approval-change`, `staff-sole-owner-approval` 2, `staff-second-approver`, `staff-worker-wake`, 29 older `owner-clicks-*` files less the one below) and nine more that draft on Customize.
- The one red, `owner-clicks-merge-customer`, is not this packet's: it fails the same way on the untouched base `088454c48` and passes on `044fefa81`, where batch 263 corrected the test's expected words (`invoice.called`).
- Unit core, all three parts: 1302/1302, 1288/1288 and part 3 1404 green plus `language-conformance-ledger` 24/24 on its own; that file was killed for memory while the three parts ran at once here.
- `tsc` 0 errors, eslint on touched files, `regen-shared --check`, shard packing, expected-red validate.
Tip with SIGNIN-KINDS-1 round 1: unit tests of both lanes, `tsc`, expected-red validate (6306) green; on PostgreSQL `staff-customize-page` 3/3 (also a kind opened by the installer's command: sent, prepared, refused once closed), `owner-clicks-customize`, `staff-open-kinds`, `staff-review-requests`, `owner-clicks-booked-stages` and `owner-clicks-merge-customer` 1/1 each. All 12 controls and `owner-clicks-customize` were run again on `0f7740a80`; the other older files were not. That journey now waits 180 s for the worker's preparation, as `owner-clicks-approval-form` does: with 90 s it failed twice on a machine running several files at once, still "Being prepared".

## Seen, not chased
- An approval of Sales order "Confirm order" is refused by the compiler (`COMPILER_PERMISSION_EVALUATOR_UNBOUND`); "Release order" of a purchase order works. The refusal comes from the shared draft step, so the approval form should meet it too (not run there).

## Not verified
- Full CI and the browser spec suites; what a real model answers; `STAFF_ERP_ASSISTANT=changes` in the deployed process (the setting is unit tested, the page ran in process).
- No second company in the fixture; an open kind here is environment-wide, as on the Builder.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-customize.test.ts` (about 3 minutes).
2. On a staff server with `STAFF_ERP_CUSTOMIZE=on`: open a location, Customize, *All your changes*. Add a field to Location, *Draft fields*, *Send for review*, then approve it on Decisions. There is no Approve on the page.
3. Take the setting away and restart: the link and the page are gone.

## Decisions
- The page has its own overview instead of hiding parts of the demo's: a form is drawn only from the table, so a new demo form never appears here by accident.
- What the assistant wrote is confirmed for review by the token of the page that showed it; "Send for review" itself is unchanged.
- The assistant is offered only kinds that names can describe (`DESCRIBABLE`). It cannot name an approver: role names do not leave. The owner's Q5 ("all open changes") needs each further kind's context decided first.
- Edits in shared files: one block each in `staff-main.ts`, `pilot-composition-root.ts`, `app-server.ts`; a link in `component-registry.ts`; an optional scope on `draftFromRequest`; an optional kind list in `ai-draft.ts`.

## Follow-ups
0. Review round 2: requests on changes older than the newest 50 are not shown on this page (N1). At the join with SIGNIN-KEY-1: `describe` passes the person, and its spending stop must get through `plainlyFailing` and `speakingPlainly`.
1. No monthly spending limit yet (A0): leave `changes` off until it is there.
2. The existing Builder shows Withdraw for a request; the new page only shows where it stands.
3. The sentence about roles and approvals points to the Builder in words, not by a link.
