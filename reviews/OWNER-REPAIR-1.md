Verdict: ACCEPT
160379982d41cfb8f8b1d87edd2a932e7f92293d

ROUND 2. Read: the eight commits after 48aeaf807, the code they call, and a merge of this tip into packet/BATCH-252 (322a6f4b9)
made with `git merge-tree`. By reading only; nothing was run. Round 1 had no blocking defect; this round checks the rulings.

## Blocking defects
None. No silent defect of medium or higher severity.

## The rulings
- **N1 closed at the cause.** `taskRunsWithoutSections` lets a task go on with an unread section only if every step is a clock operation
  and it uses no section. An unknown operation, a mixed task and a task with no step are refused. It is used at the one place where the
  refusal is decided. The unit test covers all built-in tasks; the page test presses the sales order's *Invoice* with its lines refused, and
  first proves that the same press works when they can be read.
- **The cost of N1 is stated and true:** the technician may not read items, so *Take work lines from stock* answers "Task unavailable"
  for them. The owner prepares the slip, the technician confirms it. The journey presses the refused button and says so.
- **N2 closed.** The waiting page offers *Ask again*. The test fails on the old code.
- **N3 closed.** The newest open request decides the page. This rests on the list being oldest first: true in 0120, and in 0222 of the batch.
  The refusal no longer says that the record changed; it lists the possible reasons.
- **N4 closed.** ALREADY_REQUESTED goes on to the ordinary confirmation. Asking runs nothing: the move needs a grant from a second press,
  and the engine still refuses it without an approval. `askApproval` is taken out of the confirmation form. A move that needs no
  confirmation gets the refusal page, so it cannot run from the "ask" button.
- **N5 closed.** The stored label is again exactly the text of 817c849c7, and nothing else in `applyTimeEntries` differs from there. The words
  are corrected on the role screen only, only for permissions that a clock operation names; IDs do not change.
- **N8 closed.** The preview says the rules are for the whole business. N6 and N9 are done too; the decline reason is escaped.
- No migration, grant, permission, limit or timeout changed. No industry word in runtime code. No owner ruling taken.

## Non-blocking (most important first)
- **R1. An old waiting request can hide a newer decline (new, small).** `surface-runtime.ts` takes the newest request that is APPROVED or PENDING
  before it looks at the newest of all. Ask at version 3; edit; ask again at version 4; the approver declines version 4 with a reason; the request for
  version 3 still waits. Pressing the move says "is waiting for approval" and not that it was declined. The record's own list shows both, and
  *Ask again* works. Fix: look at the newest request first; if it is DECLINED, show that. Test: `[PENDING, DECLINED]`.
- R2. *Ask again* for the same version, with nobody having decided, shows "Confirm <move>" and is refused only after the confirm press. Nothing
  moves and the refusal explains it, but the asker is led to a confirmation that cannot work. The person who asked could stay on "waiting".
- R3. The preview states the recommended time rules ("one job at a time; ... more than 12 hours") even when the business has other rules, then
  says existing rules stay. Better: print the rules the business has.
- R4. The claim of `task-with-section-still-refused` is now too wide. With that mutation alone, a task that is not a clock task is still
  refused by the new test on its steps. Only a clock task that uses a section would get through. Reword it.
- R5. N7, N10 and N11 are listed in the record, as ruled.
- R6. In `owner-clicks-repair.test.ts` one header comment line is far over the usual width.

## Controls
- All texts of the 9 controls occur exactly once here and in the simulated merge.
- `repair-click-wrong-amount` is now genuine: it changes `docgen-bill.ts` (a bill drafted at a tenth) and dies on the invoice's Issue page.
- `repair-click-request-beside-browser` still tests only the journey, and its claim now says so.
- `unread-lines-task-refused` and `stored-time-entries-same-words` really remove what they name.
- N2, N3 and N4 have page tests and no control. Acceptable: none of them guards an amount or an authority; the engine does.
- The record says `repair-click-request-beside-browser` and `repair-click-part-cost-not-on-job` were NOT run again on the changed
  journey. Both must run red on the joined tree.

## Merging this tip into packet/BATCH-252 (holds 48aeaf807 and 37cf91e5b)
1. **One text conflict: `apps/web/src/component-registry.ts`, the "Time entries" paragraph.** Neither side is right alone. Take this packet's
   sentence and its second paragraph (`timeClockRulesSentence(RECOMMENDED_TIME_CLOCK_RULES)`), but end the first paragraph with the
   batch's **"Time is not posted."** Never "not priced or posted": the batch has labour cost. Drop the batch's "A person clocks out of one
   record before clocking in on another": the rules sentence says it. No test pins the "not posted" words, so a wrong pick stays green.
2. **`test/postgres/owner-clicks-repair.test.ts` merges by itself, and 37cf91e5b survives.** After the merge the line must read
   `/Approval requests Open Pending Requested by Terry Tech/u`, once, and "Approval requests Action Pending" must be gone. Do not
   take the file whole from either side: this side loses 37cf91e5b, the batch side loses the changed Take steps.
3. **Read, although git merges them:** in `surface-composition.ts` the check in `submitTaskStage` must be
   `child.status === 'failed'` AND NOT `taskRunsWithoutSections(...)`; no other caller of `taskUsesSections`. In `surface-runtime.ts`
   the step `'changed'` must be gone everywhere, replaced by `'unusable'`. My simulated merge has both right.
   `surface-data-binding.test.ts` must keep `price_list_id` in the order-line fixture, or the lines count as unread and *Invoice* is refused.
4. **Run again on the joined tree:** `owner-clicks-repair` (its Take steps changed; the batch's earlier green does not count),
   `surface-data-binding`, `surface-runtime-contract`, `task-sections`, `time-clock-customize` (its digest must stay
   `83ee3507...`; if it changes, a stored design no longer replays: find the cause, never re-record it), `linked-document-options`, and
   the packet's 9 controls. 119 controls of all packets that mutate the touched files still find their text once in the simulated merge.
5. **Counts:** no new test file, so `package.json`, shards and producers do not change; two more controls (7 to 9), both on TypeScript, so
   `CLASSIFIED` should not move. The number of primary buttons in `surface-runtime.ts` does not change.
6. **The batch record** says this review round is "NOT merged" (line 12): correct it, and its table of tips, new controls and test runs.
7. **Follow-up for the joined tree, not a blocker.** The batch marks an approval that no longer counts (`lapsed`), and the page here does not
   read it. If the approver lost the right, or a sole owner is no longer alone, and the record did not change, then: confirm, refused, *Ask for
   approval*, "already requested", confirm again. The asker goes round; nothing moves. The record page itself says who can replace the
   approval. Use `approvalDeciderSentence` on the refusal page.
8. Lanes built on the older tip (BUILDER-EXISTING-1, AI-NEW-RECORD-1) also change `surface-runtime.ts`: merge them after this tip.

## Not verified
- Nothing was run: no unit, PostgreSQL or browser test, no control red, no type check, no CI. The record's gate counts are its own.
- The digest in the "Jobs" replay test: that it was recorded at 817c849c7 is the lane's word. The code it covers equals that commit by reading.
- That the changed journey passes on the joined tree (menus and the owner's job page look different there).
