Verdict: REVISE
a1a75e8a3fd4721dbf1a205f0380c288956267ec

ROAD-SIGNED-1, part A, the difference 63154e2bc6..a1a75e8a3. By git only; nothing was run, so what the record says it ran is taken as its word. One must. The road itself is sound.

## Must
1. **A step back can give a role more than the same person could give it by a change.** Ruling 3 says there is no shorter way, and the head of 0499 and ADR-0006 say the same. For a role that gets wider, `staff_step_back_needs` asks only whether each right that comes back is held by whoever asks, anywhere (`mine`: all their memberships, of all companies, in one heap). A change to a role (0301, in `staff_review_refusal` and `staff_release_terms`) asks three things more. Three ways through, each for somebody who is not the owner:
   - **Companies apart.** Somebody holds right P in company A and right Q in company B. The live change took both from a role. As a change, giving them back is `ROLE_NOT_DELEGABLE`: all must be held within one company, or everywhere. As a step back it is let through, and that role has P and Q together again wherever it is given.
   - **Shared names.** The role sees shared names in both versions and gets P back. As a change, P must be held everywhere, or in a role that sees those names too. The step back asks neither.
   - **Ticks.** The ticks stay, but a record type comes back that the role may read. "Make papers", "send papers", "add files" and "report figures" then bring their right for that type too (`staff_choice_grants`). A change asks `staff_choices_held`; the step back compares only the ticks, which are the same.

   Nothing later catches it: `#stepBack` asks the engine only about rights given by name (`openedByName`), and the go-live asks the same SQL function again. A second person must still say yes, but they are not told that the asker does not hold it.
   **Cure:** in `staff_step_back_needs`, for each role that would name or bring more, ask what 0301 asks of a role's author, on the design that comes back: one scope for all of it, the rule of shared names, and `staff_choices_held`. The owner stays free, as now. Ask `opened` within one scope too: the engine does already, so today the page offers a step back that the worker then refuses. Tests: the two companies, and one of the other two; the guards test only has people with one role that holds everywhere. One control that turns red when the scope is dropped.

## Shoulds
1. **A change that was taken back still reads "Live".** `staffReviewRequestLines` asks whether any approval of that change ever went live. After a step back its line says "Live: approved and made live by the staff worker", beside "the version before is live again". When it is sent again and approved, it says Live before it is, and if that go-live is given up it still says Live. Before this piece nothing could be taken back there, so it is new. Look at the approval of the latest request, and at whether the change is in the live version. In the same way "Done: the version before is live again" stays for 30 days when something else has gone live since.
2. **The design reviewer's part has no test and no control.** Changes 9 and 10 of the migration decide that they may approve the way back from a change and never from a version of ours; ADR-0006 and staff-signin.md promise it. The step back tests have no design reviewer. One of each, and a control on change 9.
3. **The owner's seat has a test but no control** (`OWNER_SEAT_REQUIRED`). A right given by name only that comes back has neither, in the real sign-in.
4. **"A yes that came too late now says so" is wider than what is built.** It holds where the terms are others or another version went live. Where the request was withdrawn or ran out, or the asker lost the right, between the yes and the worker, there are no terms: it is tried again until the proof ends and nobody is told, except on an own approval. The order allows that; the record should say it.
5. **A reason may name what the person may not read.** `stepBack.state()` in staff-customize.ts takes hidden names out of `refused`, not out of `mine.sentence`, which carries the worker's reason whole. `rollbackNotHeld` names a right by its label. Put it through `plain` too.
6. **`staff activate <attempt>`** makes an approved step back live after the lineage check alone, without asking the asker's rights again. The record says "asked at every step until it is live". Ask it there, or name the exception.
7. The version test at this commit expects that a version stepped back from is not put up again; 87a4d4faa turns that round, with the record. Take that commit into the next read.

## Looked at, and right
- RULE ZERO: no record type, page or trade by name. One table, queue and engine; `rollback` and the worker press the same `#stepBack`.
- What it goes back to, who asked and the evidence come from the database. A row made up by the login of the pages, or another target or person named by the worker, does not get through. A review whose text goes backwards and that nobody asked for as a step back is refused at the approval.
- Whoever asked is the maker in the terms, at the signing and in the approval's own row; the sole owner's exception is asked again there.
- Two at once stand behind one lock. A withdrawal and a yes lock the same request row. Units out, parts that came back, credits and held arrivals are asked when prepared and at the go-live, and again by the pointer write. A switch cut in the middle is finished by the pass that finishes every other.
- The unique index with the fence lets a change be sent again after a step back; the older request reads as stale.
- Terms that changed, and another live version, now end a `customize` or `release` yes with a receipt; a fault that may pass is still tried again.

## For the owner's list
- From the migration: `staff_request_step_back` and `staff_step_back_state` for the login of the pages, `staff_review_request_kind` for the staff worker, two columns. No table right, login, role or clock. The list in the record is complete for these. Add in one sentence that the rule "one open request for each change" now counts for each live version.
- Say also: one step back lifts whatever the last change kept from somebody, such as a field hidden from a role or a check on a record. Only rights by name, wider roles and approvals are asked of whoever asks; the rest stands in the text that the second person reads.

## For the joiner
0499 goes after whatever states `staff_release_target`, `staff_own_approval` or `staff_release_terms` whole, as the record says. A text that is not found once stops the migration; a later whole statement does not.
