Verdict: ACCEPT
1b6feca14fb8ca760ac7389cb1c89f0d63bf0ea7

Join review of packet/BATCH-280 on batch 279 (`c04f8ed6e7`). Read with git only; no test, gate or container was run here. The branch moved to `ba4006b275` while I read: that adds the batch record, a merge of 279's `6e5d66fdd` (records only), one control pointed at another test and two rows in `part-pairs.json`, no product file. This verdict is for the SHA above.

## Blocking points
None.

## Join notes, one by one
1. **`staff_part_waits`: done, tested.** Last text in 0366. Compared by script with every earlier text (0289 to 0365): no row or branch lost. It holds roleChoices, rolePapers, ownResult, moveLines, rules, moments, losses, byKind, condition, readableDays. The worker's list is the same (`staff-review-kinds.ts` `partsHeld`, `onNoForm`). Test: `batch-280-role-ticks.test.ts`, each tick alone, both, and one yes open with the other closed.
2. **`staff_member_closed_part`: done.** None of the five states it; 279's text in 0362 stands and holds every earlier row.
3. **`staff_choice_grants`: done, tested.** Last in 0365, both ticks.
4. **One list of ticks: done, tested.** `staff-role-draft.ts:351-395` filters by both yeses; `component-registry.ts:4103` offers only `ticksOffered`.
5. **`contact_version_allowed`: done, tested.** Last in 0366; keeps the linked names (0349), `contact_paper_ended` (0353) and adds the frozen paper. `batch-280-read-and-change.test.ts`: a removed line still reads; after a change of customer the old link is dead at the next press, also with its page open, the answer is refused, and it stays dead when the customer is put back. "Dead after an answer" cannot be reached, because an answered quote keeps its customer; the test holds that instead.
6. **`contact_links_ended`, `contact_outstanding_grants` (dropped and made again): done.** REVOKE FROM PUBLIC and GRANT to the runtime role are stated again at the end of 0366; no caller uses the old shape.
7. **`document_publish_stage` and the paper questions: done.** 0364 starts from the true last texts; `document_module_paper_allowed` is 0349's body plus the tick.
8. **Sole giver: done, tested.** Counted by the authority function itself, under the locks. A role with "Correct time" and also makePapers, ownResult or shared names is more than the allowed grants, so nobody can give it to themself. The refusal names the way out.
9. **STAGE-BILLS-1: done.** Its tests are all there, only their shard changed; `rules` waits in SQL and in the worker.
10. **`standing-authority`: done.** `ledger_repeat_prepare`, `staff_role_givers` and `staff_self_grant_check` are asked with a robot; 279's `booking_moments_for_records` stands among the reads that need the caller's own role.

## Does anything together give more than the owner allowed?
- **One-shop role.** Figures come from the books by the one shop that names the person, asked again at each question. Whoever may change that link sees nothing. The link cannot be started from another record (`link-start.ts:54`), and 278's change of links asks what its own uses ask (`link-later.ts:249`). The assistant has no way to it. Paper names follow the reader's own rights.
- **PDF by the tick.** Whole or refused; e-mail and preview refused by the tick; signed papers not opened by it. 279's booked-time totals are withheld like the other totals.
- **90-day link.** Reading and answering have separate ends; a revoke, a changed customer and a published change end it.
- **Daily run.** One row for each journal and month; the closed month is asked under the books lock; a listing run writes nothing; any step but the draft and its lines is refused (0363, `standing_step_guard`). Posting is not among its steps.
- **Staff sign-in.** Every new part waits for its own name; nothing was newly opened.

## Database
- 0363 to 0367: no gap, no double; no file of main or of 277 to 279 edited.
- The other functions these five restate were compared with all earlier texts as well: nothing lost.
- SECURITY DEFINER with a fixed search_path; REVOKE and GRANT stated. The new table has forced row security by tenant and environment, and no direct rights.
- The schema snapshot holds, letter for letter, the last text of every function stated since 0348. Only the named doors are granted: runtime, and `staff_self_given` to the identity role.

## Merge
- Product files compared piece by piece: no line of 279 or of a piece silently lost. What differs is deliberate: new numbers, and `ticksOffered` in place of `papersOpen`.
- Readers: operation 268 and 269 above 267, page 260 above 259; unique, and in `line-host.test.ts`.
- Each of the 786 numbered shards stands once in CI, at most 250 in a matrix; both new unit test files are listed once.
- Expected-red: 8,252 entries, no double name, every `original` found exactly once, none of a piece or of 279 missing, none aimed at an older text. No existing test weakened.

## Filed (no round)
1. A child write inside a run now keeps the run's authority (`request-runtime-view.ts:1098`). `prepared-bills` and `billing-generate` do not call that path themselves. If one ever did, the bill would be refused (`standing.otherStep`), never written wrongly. Have the `prepared-bills*` files green on the joined tree before the merge.
2. The batch record still has open places for shards, controls and gates. Show there the red runs of the re-pointed controls, among them `own-result-billed-by-still-asks` and `link-later-asks-by-its-own-uses`.
3. 279 has its own blocking point (a line in words under an agreed total). Its cure must be merged up; if it touches a file of the five pieces, look at that merge.
4. FILE-OFF-1 (281) restates `document_publish_stage` and must start from 0364's text.
5. "Links to send again" still lists the row of the former customer's contact, though that paper is ended and not offered.
6. No part-pair for makePapers and ownResult as parts of their own.
7. No index on `contact_decisions(grant_id)` (filed before).
8. To tell the owner: no page lets an owner sign for the daily run yet, so no journal is prepared until there is one.
