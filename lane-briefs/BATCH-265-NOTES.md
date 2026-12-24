# BATCH 265, notes for its joining lane (the newest version is on origin/claude/lane-briefs)
Order: SIGNIN-KINDS-1 first if it is JOIN NOW when you start, otherwise as soon as it is; then the others as listed. Migrations: next free number above 264's, in the order of joining; each new migration restates functions from the LAST definition on your tip.

## SIGNIN-KINDS-1: JOIN NOW at 867f54507 or later (ACCEPTED in round 2), first if nothing is joined yet, else next
Its record gets real results for `owner-clicks-*`, controls and gates, and no longer says the command opens money and stock kinds. The unrepaired 3f15f4dc0 is replaced by it.
## SIGNIN-YES-1: JOIN NOW at 87ad469e0 or later
Its record has empty places for gates, controls and leftovers: fill them with real results. Run `signin-item-1-runtime-writes-no-evidence` and see it red with "north_star_runtime may write release_activation_attempts". Any packet that replaces `staff_apply_decision` or `staff_review_choices` starts from this migration's text; five older controls are re-pointed to its file name: they follow the new number. DO HERE, before anybody could open the kind: the waiting list takes the newest 64 runs of ALL companies before it asks who may decide, so another company's runs can hide yours: the limit counts what the person may decide in their own company; and a starter whose step goes to a second person is told so.
## SIGNIN-CARE-1: JOIN NOW at d179300d8 or later
Run the older staff, owner-clicks, unit, compiler and architecture suites the record says were still running; take the schema snapshot again. In the demo the sentence "by hand" is not true (its scheduler posts reversals): let the demo's host report the job, or fix the words.
## SIGNIN-PAGE-1: JOIN NOW at exactly b9cfb4fca (accepted). Its branch went on and merged the unrepaired SIGNIN-KINDS-1 (b3ad5b891): its later commits only add KINDS and records: take KINDS from its own branch, and PAGE's own later test or record commits if they touch no product file
Its record must show the real results, the five new controls red for their own sentences.
## SIGNIN-KEY-1: JOIN NOW at 0c0ea7593 or later, after PAGE. By hand, git does not flag the first two:
1. "Describe a change" uses `draftingModel('change')` with the signed-in person at each request, or its calls are not counted.
2. PAGE turns every model error into "not available right now": `AssistantSpendingStop` must pass with its own words. Test: limit 0, "Describe a change" makes no call and says why.
3. PAGE's reader for `STAFF_ERP_ASSISTANT` (it knows `changes`). Eight files conflict, listed in both reviews.
## KINDS, to do here or in its lane, whichever is first
The test that walks every field skips a nested object whose outline it has seen: walk it. Both walls also ask about approvals on edits (`changeApproval`) before `extendLifecycle` could be opened: until that is built the command refuses `extendLifecycle`.
## KINDS with PAGE
`openReviewKinds` reads KINDS' table, `changeIsOpen` uses its `everyKindOpened`; sets stay closed. This join decides which kinds may open: it is read again by a reviewer; write in your record how every kind is answered when nothing was opened.
## EXT-FIELDS-1: JOIN NOW, last, at 2a549f7fb or later
Add quantity and its unit to `measureOf` in `label-key.ts` (a quantity rolled back and added again as Money must be refused by name), with a test; a control for the check made when a review is prepared.

## Batch 263's last commit (01:15Z)
`0e71c4137` on packet/BATCH-263: one test widened (has-now-finish, a rental without a job) and one record line; no product file. Take it with your next merge of BATCH-264 or main.

## JOIN REVIEW: ACCEPT at 1e981ca94 (01:45Z). Left before BUILT (no product code)
Full text: claude/review-BATCH-265. M1 is done by your f1de0e0fb.
1. Merge origin/packet/BATCH-264 again (it brings 263's 0e71c4137); ci.yml, package.json and run-matrix.sh: settle the source, then the generators; look at M1's shard name again after packing.
2. docs/execution/packets/BATCH-265.md (at most 80 lines), with the review's table of how every kind is answered when nothing is open, and in one line: a person who may post journals can confirm a due reversal by hand, also with nothing switched on (accepted with SIGNIN-CARE-1).
3. SIGNIN-KINDS-1.md: no longer BUILDING, no empty place, and it does not say that money and stock kinds can be opened. SIGNIN-YES-1.md: three empty places. SIGNIN-PAGE-1.md lines 68 and 69.
4. Follow-ups to name in the record: S1 the Decisions list shows 16 steps in all (a limit per company before anybody opens the kind), S2 the cost of the starter's question.
Push `docs(BATCH-265): record BUILT`. The orchestrator runs the 145 controls on GitHub and opens the PR.

## SIGNIN-KINDS-1 796acce5e: do NOT merge it (02:20Z)
It builds the same wall your 154ab3a3a already has (reviewed, and with `perLinked` besides). Only its extra case in test/postgres/staff-open-sets.test.ts may be taken by hand, if it runs green on your tip in a few minutes; otherwise leave it.

## The database picture is in the wrong sort order (03:02Z), GitHub turns red on it
In db/schema.snapshot.json the two `attest_booking_approval` stand the other way round than on GitHub's image (the overload with `released uuid` comes first). Cause: a cluster with another locale. Use `initdb --locale=en_US.utf8` (FIX-252.md, "database picture"), regenerate the picture as the last step and run check:schema. A merge of BATCH-264 brings its picture right; do not keep your own side. Four CI jobs fail otherwise.

## 04:00Z: hand in now
Stop the long local gates: the pull request's full run does them again. Merge origin/packet/BATCH-264 `e25d9fb3e` (its final head: the picture in the right order, the ci9 control, its record). Regenerate the picture on a cluster with --locale=en_US.utf8, `check:schema`, `expected-red.mjs validate`, `regen-shared.mjs --check`, typecheck and the architecture tests. Then the record: `@@GATES@@`, `@@CONTROLS@@`, `@@MORE@@`, `@@NOTVERIFIED@@` with what you REALLY have, and in SIGNIN-KINDS-1 and SIGNIN-YES-1 too; what did not finish is named as not finished. Do not change product code any more unless a test is red. Push `docs(BATCH-265): record BUILT`. I put in the run and open the pull request.
