# Read of slice 1 of UPGRADE-REPAIR-1 at 863400ec41, by a reader who wrote none of it, 31 December 2026

ACCEPT WITH MUSTS

Read at 863400ec41, by reading only; I ran nothing. Short names: CS = packages/postgres-provider/src/customization-service.ts, ANS = apps/web/src/customize-upgrade-answers.ts, STANDS = packages/customization/src/upgrade-stands.ts.
The core is sound: drafting on the retained base, rights and history all hold. The musts concern the older-server guard, storage changes in the real sign-in, and untrue notices.

MUSTS

1. The guard against an older server does nothing with the versions we ship.
   What is wrong: `#assertMayDraft` (CS 8828), `#wantsPreparing` (CS 1769) and the staging check (CS 6445, 6649) all rest on `#olderThan` (CS 6660). It compares only `package.version`, and equal means "not older". In apps/web/release/app.authored.json that number is "1.0.0" in all 207 commits that touch the file, and still on origin/main. The new test passes because its helper makes up 1.0.0, 1.1.0 and 1.2.0. Before this commit `#assertCurrentBase` compared the release roots and did refuse.
   Scenario A: the upgrade is live and an older staff worker still runs (rolling deploy, or a deploy taken back). Its next pass sees "another base, not older", prepares the way back to its own older version and stages it. The page says "A new version of the application is ready". One approval takes the company back. Before, only a fresh start of an older server prepared that; now a running worker does it by itself.
   Scenario B: an older server drafts on a newer live design. Without the real sign-in it can also approve it and put it live, compiled by older code. The byte check when a stored design is taken up (`startOf`, candidate.ts) and, in the sign-in, the worker making it again hold part of this.
   The record's sentence "A server that is OLDER than the live application still drafts nothing" is therefore not true for what we ship.
   Smallest cure, no migration: in `#olderThan`, when the numbers are equal, count this program as older if its own base was recorded in this store (`tenant_releases.created_at`) before the live base. That cures all three places. Add one test with two shipped versions that carry the same number.

2. In the real sign-in, a waiting upgrade can still stop every change that adds storage (a new field or record type).
   What is wrong: the worker stages the upgrade before it prepares requested reviews (apps/api/src/staff-decisions.ts, `runStaffWorkerPass`). If the new version brings storage, its plan stays PREPARED for 23 hours (`#prepareStorage`, CS 5238). `staff_review_refusal` (migration 0301, lines 648-653) then answers ANOTHER_REVIEW_PENDING to every storage change on the same live release. `staff_storage_plan_waits` (0223) frees a PREPARED plan only when it lapses; a go-live also frees it, because the live release is then another one.
   Scenario: the upgrade waits, a person adds a field and sends it, and it is refused with "another change's storage is waiting for a decision". They publish something without storage; the upgrade is prepared and staged again, and the 23 hours start again.
   This is better than before, when everything was refused. But the record ("can go on changing its design") and the page ("you can go on changing it", ANS 9) promise more. No test for this commit takes the signed-in path.
   Smallest cure: say it truly in the record, on the page and in the refusal sentence (CS 773), and add one test on the signed-in path. The full cure needs a ruling: when a person's storage change asks, retire the undecided upgrade's plan and stage the upgrade again afterwards.

3. The notice is untrue in states that will occur.
   a. History cannot be read (`historyUnavailable`, CS about 2673): it always says a new version "could not be prepared", though none may exist, and "you can go on changing it", though every draft is refused there. Cure: leave `upgradeStands` out of that answer.
   b. The company itself must act: buttons to keep ("Keep these buttons", WHOLE_PACKAGE_FAILURE), or units that are still out (CUSTOMIZE_STOCK_UNITS_OUT). `refusedStands` (STANDS 14-18, 37-43) turns both, and every refusal without a report, into "This is a fault of ours, and you need not do anything" (ANS 20). BOOKS-PARTS-1's record says every company set up before it stands in the buttons state in the real sign-in, so this would be the usual text. Cure: "fault of ours" only for KIND_NOT_ADMITTED and CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE, and a neutral sentence for the rest.
   c. An upgrade whose staging was refused still reads "Whoever may approve it finds it under Decisions" (CS about 2787, ANS 18), where it is not. Cure: another sentence when a staging refusal stands.
   d. The `ours` text contradicts itself: "you need not do anything", then "Tell whoever runs your application."

SHOULDS
- `#prepareUpgrade` (CS 1819) takes the release lock without a time limit, and `withReleaseScopeLock` has no default, so a held lock hangs the worker's pass. Give it the worker's 30 seconds.
- `recover()` (CS 2229) is not followed by `#prepareAgain`; without the worker, nothing is prepared until the next go-live or start.
- A failure in `#prepareAgain` goes only to the log; the page then says nothing about a waiting version.
- `waits` is also said for an upgrade prepared for another shipped version than this server runs (`baseReleaseId` is not compared).
- `onlyKeepsActs` is now used only by its own test: remove both.
- BOOKS-PARTS-1's record still says every other change in Customize is refused.
- Untested: the worker's pass, an upgrade approved but not live, a retained base with other permissions (`#acknowledgementOn`), a failure inside `#prepareAgain`, two starts at once.

CHECKED AND FOUND RIGHT
- Point 1: a draft compiles on the stored live design; nothing of the new version enters and nothing live is lost. The base recorded with it is the retained one, which the later replay needs.
- Rights: the acknowledgement comes from the last change on that base, else from the upgrade's own row, else ours narrowed to that base. It cannot give a right; one that does not fit makes the compile refuse. Approval, review and delegation paths are unchanged.
- Point 2: the chain, `patchIds`, `approved_changes` (0390) and the proof of the stored release are untouched. They hold after a second change and after a step back.
- An upgrade prepared before a change cannot go live after it, nor the other way round: approvals are bound to pointer, release and fence, and the database refuses a stale one.
- Point 3: two starts share one lock and one row; a restart midway reuses the stored release; a failure in `#prepareAgain` never hides that the change is live, and the worker tries again after 30 seconds, growing to 30 minutes.
- Point 4: "Keep these buttons" still works, now by the general way. I searched every use of CUSTOMIZE_BASE_MOVED in code, screens, command line, scripts and tests; none is broken by reading, and there was no other gate.
- Point 5: the notice is a fixed state and a number, with no names and nothing to escape. It is shown to those who may open Customize; the full refusal stays hidden in the sign-in.
- Point 6: no second compile per save or page. A retained base this program does not know is loaded once more per saved draft. While a version waits, each go-live or step back costs one replay compile inside that request and under the release lock; other saves wait at most 10 seconds and then say so.
- Point 7: no migration, right or setting; nothing of slices 2 to 5 is live; RULE ZERO holds (no named type, page or trade in the engine). The new tests are wired into package.json and CI.

NOT CHECKED
- No test, type check or database was run, so "red without the change" is judged by reading only.
- Translations of the new sentences, real times on a large design, test/unit/customize-screen.test.ts, and whether the moved CI shard numbers are complete.
- Suspected only, and older than this commit: once an upgrade's 23-hour storage plan lapses, `#approveOrStage` (CS about 6765) hands back the same old preparation without looking at the lapse. The upgrade may then stay undecidable until something else goes live. Worth a look, because the page would still say "ready".
- To disclose: I ran one `git fetch -q origin`, which updated remote-tracking refs only. No file, commit or branch was changed.
