Verdict: REVISE
0fad12c4266007e9548538627f2ff44c59edc7fe

Reviewed by reading only: the packet's seven commits on `cacd284d7` (BATCH-251L). Nothing was run.

## Blocking (medium)

**B1. A design saved again does not make its set stale when the person goes back to an earlier version.**
`packages/postgres-provider/src/customization-service.ts:3503` (`if (reusedRow)`) and `:3579`; `packages/postgres-provider/src/staff-design-set.ts:121` (`savedAgain`), `:302` (the list).
`withdrawStaleSets` runs only when a NEW row is written. Saving bytes that were saved before returns at `reusedRow`, before it. The old row also keeps its old `created_at`, so `savedAgain` still takes the middle version for the newest.

Scenario:
1. The author saves "Requests" with a Rate column (R1) and "Site notes" (N).
2. They save "Requests" again without the Rate (R2), tick R2 and N, and send the set. The review is PREPARED.
3. They change their mind, enter R1's choices again and press Save draft. The page says "Draft already saved".
4. The review of {R2, N} is still open. The approver approves it and R2 goes live, although the author's last save was R1.
5. The worker gives no protection either: if step 3 happens before it prepares, `savedAgain` finds nothing newer than R2 and the set is PREPARED.
6. "Your saved designs" keeps offering R2 under the name "Requests" and hides R1, so ticking "Requests" after step 3 also sends R2. The two titles can be identical.

This breaks the brief's Critical rule ("a member changed after the set was made makes the set stale") and the claim of the packet's own control `design-set-changed-design-still-approvable`. The record says only that the reused row "still counts as older; send it alone". It does not say that the open review stays approvable. The approver does approve exactly the text shown, so nothing unseen goes live; what goes live is a version its author has replaced.

Fix expected: on the reuse path, in a transaction under the same release lock, withdraw the author's undecided reviews of sets that hold other bytes of that design. Then either make the reused version count as the newest, or tell the person on the save page, in plain words, that Customize still counts the other version as the newest and will not put this one in a set. A silent "Draft already saved" is not enough.

Test that would catch it, in `staff-design-set.test.ts` after step 1: save Requests/Lines, send {Lines, Site notes}, save Requests/Entries again (reused), then expect the request WITHDRAWN and `staff_release_terms` null. Add an expected-red control that removes the new call.

## The five questions asked
- **All live or none, also after a crash or second press: yes.** A set is one patch, one candidate release, one preparation, one approval and one pointer swap; the packet changes none of the go-live code. A second Send returns the open request (0207, `existing`). A save and its withdrawal are one transaction.
- **Is the approver bound to exactly the set: yes.** The signed terms carry the whole change, its digest and the full release diff, and are compared again when the decision is applied. Decisions lists every design in order from those same terms.
- **Can a change slip in after approval: no.** Patches are append-only, and terms are refused unless the release has exactly that one patch. The worker's check and its insert happen under the release lock that every save also takes.
- **Second-person rule per member: holds.** Every member must be the sender's own row, checked when the set is saved, sent and prepared, so the set's one author is the author of every member. The 0209 sole-owner rule is untouched. A staff role cannot enter a set.
- **Other open drafts:** once anything goes live, open reviews on the old version go stale as before. Saved designs that were not sent drop off "Your saved designs" without a word, because only designs saved on the live version are listed. The record does not mention this; see N2.

## Must be settled at the join (not defects on this base)
- **J1. New matchers.** `matchesStaffDesign` is a second copy of the worker's list, not the same function. BATCH-253's worker (`:4595-4601`) also admits `matchesBookedRecord` and `matchesPriceRule`. Without them here, a booking or price design is refused with the false sentence "cannot be sent for review by itself". Make the worker's single-change branch call `matchesStaffDesign`, so there is one list.
- **J2. New names. Money risk once J1 is done.** `designKey` knows only a first member `addRecordType` or `addField`; anything else is keyed by its own bytes. A price rule on an existing invoice type starts with neither. Example: price 10 saved and sent in a set, then price 12 saved. The two keys differ, so the review with price 10 is not withdrawn. Give each admitted kind a stable name and refuse a set that holds a kind without one.
- J3. BUILDER-EXISTING-1 also changes `matchesLinkedDocument`: check that its designs still start with a named member (same risk as J2).
- J4. Shards 189, 190 and 191 are taken in BATCH-252 and BATCH-253. Textual clashes to expect: `customization-service.ts`, `staff-field-preview.ts`, `component-registry.ts`, `surface-runtime.ts`, `app-server.ts`, `customize-screen.ts`, `staff-identity.ts`, `staff-identity-http.ts`, `change-title.ts`.

## Non-blocking notes
- N1. Pressing *Review together* while another change is going live throws `CUSTOMIZE_ACTIVATION_UNVERIFIED` from `drafts.write` (`staff-design-set.ts:547`, not caught). `app-server.ts` turns every error on this page into a permission refusal, which is untrue. BATCH-250 fixed the same thing for Save draft; show "A change is still going live. Try again in a minute." here too. Worth doing in the same round.
- N2. Say on Customize, or at least in the record, that saved designs not sent must be made again after any go-live.
- N3. After A is saved again and B is rebuilt on it, the list can show B twice with the same title and the same "Built on" text, because B's own bytes did not change. Ticking the old one is refused, but the person cannot tell which is which. Hide a row whose earlier parts are out of date.
- N4. Two rows with the same content but a different `designs` list (B saved alone, and the same B saved "on" A) compile to one release. The database then refuses both for good, with a sentence that says something else. Safe, but a dead end.
- N5. The comment on `designSetReads`, "it never asks for fewer", is not true for charges and follow-up quantities: the single form also asks to read the order's, delivery's or plan's header, while the set asks only for their lines. I did not find a case where the two differ in permission.
- N6. The author's request list looks only at the newest 12 saved changes. Every set adds rows, so an open review drops off that list sooner, and its Withdraw button with it.
- N7. The brief's "refuses it whole" does not exist: Decisions has only approve. The record says so openly; it is the owner's decision.

## Controls
All seven new controls remove the protection they name. By script, the original text of every control on a touched file (242 checked) occurs exactly once. `builder-save-reviewed-field` keeps the same mutation. No existing test, control or limit was weakened. Missing: a control for B1.

## Also checked
No migration, grant or permission. No industry word in runtime code. The assistant's channel cannot write `designs`. The form's token covers the person, the live version, the whole change and the saved row. No tax, variance or currency ruling was taken.

## Not verified
No test, control or timing was run. By reading alone I could not settle whether a design that settles another design of the same set (an invoice and its receipt) keeps the invoice's recorded posting. If it does not, the code refuses the set rather than posting wrongly. Sets of more than two designs through PostgreSQL are untested by the packet too.
