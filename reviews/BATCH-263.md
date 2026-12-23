Verdict: ACCEPT
537029b7a93d50e5d1aded6817d3478a0de3c711

Join review of batch 263: QUANTITY-1, HAS-NOW-1, HOLDS-HOME-1, LINE-HOST-1 and STEPS-2 on packet/BATCH-262 0d17e0e20. Judged: the merges, everything the lane wrote itself, and each binding note against the code. The pieces were not reviewed again.

While I worked the branch moved to 088454c48549dfc1430d2dbb2cf1700dbc8aaee7. I read those two commits as well (4f2b56c1c moves the constant MOST_PERIODS to `canonical-model/src/billing.ts`, 088454c48 names a return type; six files, no behaviour). The verdict holds for that commit too. Anything after it is unread.

No silent defect of medium or higher severity found. Nothing ran against PostgreSQL or a browser; the full CI run is still the gate.

## The things weighed most
1. **Stock or money twice, or missed, in one press.** Story: Finish takes 2 filters, bills them, issues the invoice, gives the loader back, moves the job and stops the presser's clock. Each piece of stock is locked in one plan that also covers the slip the list takes (`#lockListStock`, `takeIdentities`). The count afterwards is 2 used, 2 taken, 0 left, billed whole; the join has a test for it (`step-posting.test.ts`). The invoice's draft finds what is on other drafts with all six arguments in every caller (`suppliedClaims`). I found no way to count twice.
2. **Clocked hours inside a press.** A read inside an action's own write leaves clocked totals out by name, and with them every total built on them. It never shows a smaller number. Such a total cannot be the source of a document, so no amount can come out wrong.
3. **Lock order.** 0271 is `time_apply` of 0256 plus one block and two variables, nothing else. Clocking in locks the line, then its record; clocking out takes no new lock. The list locks the deepest records first, and slips, bills and holds lock lines before or after the header as they did. The number series is locked right before the number is given. No new deadlock found by reading.
4. **What an approval covers.** d2f77a139 skips only steps on a record the list has yet to make. Those are bound otherwise: the step as designed and the digest of its figures both go into the approval's digest and the decision, and are compared again after the rehearsal. Missing figures refuse the request. A step whose read cannot be judged closes the approver's right.
5. **Rights showing through.** Of clocks on lines only the line's number is told, no name and no number of people, unless the person may read that time.
6. **Silent skips.** Two are left, both listed in the record: a finish beside a step that may itself refuse promises no way back, and the clock rule is not offered on records whose people clock only on lines (owner's decision).

## The notes, one by one
- **QUANTITY-1.** Sixth argument, `slip` and `revision`: done. Shards packed again: done, 301 numbers in two CI parts of 151 and 150, none twice, none missing.
- **HAS-NOW-1.** (1) 0269 differs from its lane's file in numbers and the marked lines only; 262's 0263 and 0264 stand once: done. (2) Return that also moves the job, judged by where the job stands now: done, `has-now-lists`. (3) "only when it can" is not unsure: done (`record-finish.ts:275`). (4) own clock that the list stops: done (`record-finish.ts:178` and 207); somebody else's still counts. (5) what an opened record hands on: done (`finishedLinks`, 170). (6) `clocksStopped` reads `hasNow`: done (`record-facts.ts:325`), with the forgotten clock and the race tested. (7) random test with lists: in the tree.
- **HOLDS-HOME-1.** (1) 0270 is its lane's file byte for byte: done. (2) one new step on the exit list, the three rental steps not on it, the right named by ID (`three-in-one-setup.ts:114`): done. I ran the exit test: 4 of 4 pass. (3) `binding.holds` in the new code: done.
- **LINE-HOST-1.** (1) untrue sentence gone, test turned round: done. (2) dead button cured at the common read (`module-runtime-interpreter.ts:1407`): done; stock and booking buttons as steps do not exist yet. (3) and (4) Close, the rule and the race: done. (5) not offered, by the owner's direction. (6) newer tips merged: done. 9f5796695: a counted type is no longer drafted and says why; saving stays refused (`time-clock.ts:337`, `work-log.ts:302`).
- **STEPS-2.** (1) reader 193, LINE-HOST-1's 192, each held by one name. (2) 262's line kept (`linked-step.ts:890`). (3) limits 6 and 4. (4) number lock. (5) words for goods that came back and for credits. (6) `actionsWithout` compares end stages; every compiled action has one, so nothing to leave out. (7) and (8) as above. (9) tested. (10) and (11) `steps-beside-others`: I ran it, 3 of 3. (12) one copy of 0268. (13) no choice added. All done. f587ee432 and 644cc6b58 touch evidence only.
- **From 262.** Both small cures survived; the new code `MODULE_RECORD_STILL_HAS` is in `WORDED`, in `refusalForMoveCode` and in the page's list: done.

## Lost, weakened or doubled
6,268 controls, no name twice. None of any parent is missing, no control lost a kill, and every `original` occurs exactly once. No test of a parent was lost; one title changed with its reader number (186 to 191). Migrations 0258 to 0271 have one copy each.

## The owner's decisions of 23 December
No new kind of change, switch, menu or screen for one customer came in with the join. What the pieces add shows only in an app that added it. No rule acts with nobody watching, and posting still needs a person's yes with the figures in front of them.

## Small points (not blocking)
1. `step-catalog.ts:157` still says "Issue is never a step"; `issueBill` at 165 is one now.
2. Several unit files hand Customize the design as written instead of as compiled. They then print "Customize could not read the opened record catalog; its form is hidden". Real pages pass the compiled design: there the form is offered (26 places in the three-in-one company, also after a draft adds a type). Hand those tests the compiled design, or a real failure of that form will go unnoticed among these lines.
3. In `move-approval.ts` the comment of `approvalArgumentsDigest` stands above `approvedFigures`.
4. Known limit, unchanged: a company that books both stock cost and invoices cannot take parts and issue in one press (`ledger.oneEntryPerTransaction`). It is refused whole and in words. LEDGER-ENTRIES-1 lifts it.
5. `step-posting-approval` has a control that stops the parent test at the install, so its subtests do not appear in that run. By reading it is right; look at its result once on GitHub.

## Not verified
No PostgreSQL, browser or CI run, and no control was run: the mutants are judged by their text. Ran with node on 537029b7a, all green: the exit test and these unit files: steps-beside-others, lists-meet-holds, record-finish, record-finish-lists, line-account, step-field, step-list, step-actions, step-catalog, step-posting, step-posting-words, line-host, line-hours-words, stock-hold-binding, stock-lists-without-orders. Types were not checked. The function order in the schema snapshot and older stored releases were not compared.
