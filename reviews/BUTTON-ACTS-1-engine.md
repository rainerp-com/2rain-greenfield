Verdict: ACCEPT
495f6ad6c1cc6c9ba45d5b294aed0edc893bae22

BUTTON-ACTS-1, engine, rights and money half. Base 8ff7509bb. Read from git only: no test, build or container was run, so "red" and "green" below are the packet's own words. The block, Customize, compile and web half is the other reviewer's.

## Blocking
None.

## Join instruction (0378, not a fault of this packet)
- BATCH-281 (128a6cfa4) does NOT state `staff_member_closed_part` in its 0379; its 0378 and 0379 state `staff_part_waits` and `staff_choice_grants`. The last text of the closed-part function there is still 0372, the same one this packet started from. 0378 here is 0372 whole plus one row (`addPopupActionRevision`, kind `engineAction`).
- So this packet's text must win over 0372, in a file numbered after 281's 0379. 281's `staff_part_waits` stays as it is.
- With SMART-LIST-1 and TICK-ACT-1 in the same join, the last text must hold all three sets of rows. TICK-ACT-1's head (be75894d3) has that union already in its 0380 (engine buttons, smart lists, ticked rows). Take that text last. SMART-LIST-1's own 0378 lacks the engine row and must never come last: company roles would then get engine buttons in Customize before their review.
- INTERCO-BILL-1 and INTERCO-STOCK-1 also use 0379 and 0380. Renumber all; then the file name in `ba1-closed-for-staff` and in the 19 moved controls follows, and the snapshot is made again.

## Answers
1. **Rights.** The gateway asks the button's operations in the company named, then the engine asks its own; again with the full answers before the run. A forged line of another company: Move a line asks again in the line's OWN company. A forged time entry: it is looked up in this person's own Time list, so it is "not here". Give numbers asks the edit right and refuses a role that sees only its own records, in `may`, `offer` and `give`. The cost says "not shown to you" without the cost right; hidden numbers are left out of the review and the result.
2. **Digest.** Release, button, its contract, place, answers and what was read are bound.
   - 58.80 (4 x 14.70) from section One to Two, while B moves the same line: its revision and "from" differ, so A gets "changed" under the lock. While B returns one part: the cost is 44.10, not 58.80, so "changed" too. In two lines (39.20 and 19.60) each has its own yes; B's 19.60 does not alter A's 39.20. The write says where the line stands, never an amount: the job stays 58.80.
   - 144.00 to 126.00 (4.00 h to 3.50 h at 36.00): the hours come from the typed times and `time_correct` compares the entry's revision under the person's lock; a second correction gives "entry changed". Stage or approval changed before the yes: another digest, "changed". Changed in the instant after that: only the sentence about approval is old; 3.50 h is booked as shown. Closed months are refused in the database. The review shows hours, not money, as the old page did.
   - Give numbers: count and first number may move. No money, and the page says so.
3. **Twice, lost, half way.** A lost answer is told as "done already by this very form". Give numbers picks only records without a number, and skips rows somebody else holds. A part that fails keeps what was given and says it. Gaps in the telling: Filed 1 to 3.
4. **Locks.** Move a line takes the line, then its record: point 9. Time takes the locks it took before. One `entry` with its series fits `planJournalEntries`. TICK-ACT-1's head does not read `locks` yet, so the open words (Filed 4 and 5) hurt nobody today.
5. **Old pages.** Every refusal, right check and history entry of the three old pages is still there. All three still write through the same operations.
6. **Closed at both doors:** the row in 0378 and `staff-review-kinds.ts`.
7. **Controls.** The 24 moved ones each still take away a real guard, by reading. The dropped one: Filed 6.

## Filed
Before INTERCO-STOCK-1 or INTERCO-BILL-1 registers an engine:
1. `step-engines.ts` `confirm` (1017): one form pressed twice at the same moment. The second can miss `did`, then find things changed by the first and say nothing was done. Harmless for these four acts; for goods to another company the person may send them again with a new form. Cure: after a `changed`, from the digest or from `run`, ask `did` once more before answering.
2. Same place: in an act in parts, when the right goes away between two parts, the first refusal has no `before`, and the "nothing" answer drops it too. 25 numbers given are then not told; the old page told them. Cure: work out `before` first and give it to both.
3. `time-correction-action.ts:238`: after a lost answer, "The entry counts nowhere any more" is also said when the entry merely cannot be read. Cure: say that only when it was removed.

Before TICK-ACT-1's runner reads `locks`:
4. The comment above `StepLock` (166) puts stock after records. `entry-plan.ts` and the stock postings take stock keys before any row. As written, a list and a single press could wait for each other; the database ends one with "try again", nothing wrong is written. Cure: keys, stock, records, entries.
5. `key` must be the whole text the database hashes. INTERCO-BILL-1 gives `intercompany-bill:<record>`; its 0380 hashes `intercompany-bill:<customer>:<environment>:<record>`, so the two locks never meet. It also takes this key after both company rows, while the contract takes keys first. Cure: say "the full text for hashtextextended(text, 0)" in the type, and settle one order there.

Any time:
6. Dropped control `no1-right-to-press`: rights are one of the five areas where a control is repaired, not dropped. `mayGive` still stands but nothing proves it alone. Cure: call the engine half directly, without the gateway, and take away `mayGive`.
7. `time-correction-action.ts:87`: `may` only checks that the operation exists and trusts the button's own `operationIds`; `buttonStands` does not compare those. Authoring refuses a mismatch and the operation asks its right again, so nothing can be written. Cure: ask eligibility of `correctTimeOperation` itself, as the other engines do.
