Verdict: ACCEPT
7b740bb30b6145df5522f7d2c3c592b0e9dcb942

# Closing round, at 7b740bb30 (the diff from 721f17ab3)
By reading only; nothing was run. **No blocking point.** One small fault (C1) and the record (C2) are left.

## 1. The restated body
`require_record_archivable` in 0294 is the body of 0290, the last one on main e0a729090 (main's 0294, 0295 and 0296 do not touch it), plus one comment and one `OR` line. Compared line by line.

## 2. `time_still_due` against `settleTime` and `billableCents`, by hand
Same lines (issued, not released), same credits of the button, same revision, half a cent to the even one.
| Case, 64.00 an hour | Cost now | Stands | Merge |
|---|---|---|---|
| 2:00 to 1:30, credit issued | 96.00 | 128 - 32 = 96.00 | goes |
| the same, credit only drafted, or not made | 96.00 | 128.00 | goes: nothing to bill |
| 2:00 to 2:30, not billed or only drafted | 160.00 | 128.00 | stops; goes once 32.00 is issued |
| credit 32.00 issued, then 1:45 | 112.00 | 96.00 | stops for 16.00 |
| removed | 0.00 | 128.00 | goes |
| 2:30, first invoice voided | 160.00 | 32.00 | stops for 128.00 |
| both voided | no line | - | stops by the older rule |
| 45 s at 64.40 = 80.5 cents | 0.80 | 0.80 | goes; 81.5 cents gives 0.82 in both |
| 2:01, rounded up to 15 minutes | 2:15 = 144.00 | 128.00 | stops for 16.00 |
| two rates | each first line apart | | either one stops it |
| other customer or currency now | not asked | | goes: the button cannot bill it either |
| ended after the approval | not asked | | goes |

## C1. Not blocking: time that ended before the approval but was corrected after it
The button also asks when it was corrected (`statedAt` before the approval, docgen-time.ts); the SQL (`late`) asks only when the time ENDED. A job closes on 1 Feb, Closed being its last and approved stage; on 3 Feb 2:00 becomes 2:30. The button refuses 32.00 ("Approve it again"), a last stage has no way back, and the merge stays stopped. The older line does the same for time ADDED after the approval. It is loud and loses nothing, and putting the time back frees the merge, but it is the "for ever" that was to be avoided. Expected: `late` also when the entry's `correct` or `add` was recorded at or after `since`, in both lines. The new test cannot see it: its corrections are stamped on the test clock of 2025, before the approval's real time.
For the orchestrator: with such a last stage the button can never bill a correction made after closing. It says so, but nobody can approve again. Put it under Limits, or decide.

## 3. The other points
- Waiting difference: done. `waitsElsewhere` keeps it from being drafted twice, so the duplicate-key error is gone; the press names the old draft and its amount. Test: 45.00 (2:30 - 2:00 at 90.00) stays, then moves once the old line was removed. No control of its own.
- Added time after a zone change: tested through the page's own submit; nothing is written, and opened again 09:00 is 14:00Z. No control.
- `staff_part_waits`: 0293's text plus only `correctedTime`; the worker asks the same; a control for each.

## 4. Older tests and controls
- None weaker. The ten re-pointed in this diff change only the file name, and each text stands once in 0294. The two older tests that were changed only gained cases.
- C2. The record does not have this round yet: a difference billed by hand is not under Limits, the three new controls and the new numbers are missing, and it does not say whether the 28 older controls and `htb-hours-billed-twice` were run or are left to GitHub by name.

## For the join
- Main is e0a729090 with 0294 to 0296: this migration takes 0297 or later.
- `staff_part_waits`: main's 0295 text plus only `|| @.kind == "correctedTime"`. The text on this branch would drop two rows of main (`spreadCosts`, customer links above 24 hours).
- Re-point to the new file main's three controls of it: `batch-268-price-kind-open-in-sql`, `link-days-closed-in-sql`, `prepaid-open-in-sql`; and this packet's own and re-pointed ones. Count CLASSIFIED again (2015 here).
- If another row of BATCH-270 restates `require_record_archivable`, `time_apply`, `time_entries_for_record` or `time_my_open_entries`, join the texts.
- Reader 209: no reader of main uses it. Shared files as listed under round 2.

# Round 2, at "code final, round 2" (adbd9d84d)
By reading only; nothing was run. The diff from 01a20259f was read. One later commit, 721f17ab3, changes the record only and was not reviewed.
**No blocking point is left.** B1, B2 and B3 are done, each with a test and a control that removes it.

## The three blocking points
- **B1 done.** `timeChains` groups live issued lines by the line that billed the time first; `settleTime` (time-corrected.ts) gives due = cost now - live lines + the button's live credits. My sums, 2:30 = 160.00: A voided, B 32.00 stands: 128.00. B voided: 32.00. Both: no chain, 160.00 as new time. A voided beside a draft: `linesOfMovedTime` compares `stands` (128.00 then, none now), so the draft is refused, and the next press bills 160.00. If a void and an Issue cross, the next press still finds the rest due.
- **B2 done.** `takes` goes newest line first, up to cents - back - by hand. 2:00, back 32.00, then 16.00, removed: stands 128 + 16 - 32 = 112.00; B 16.00, A 96.00, which is what is left on A. The test issues both, then nothing is due. By hand 10.00 on B (128.00 + 64.00): 54.00 + 128.00 = 182.00 = 192.00 - 10.00. Issue in either order asks the same amounts.
- **B3 done, in words.** docgen-time.ts: `chain.partyId === party && chain.currency === currency`, else no line, and a sentence with days, customer and "CAD 32.00". The customer's name is shown only to who may read customers. An older draft for the first customer is taken off and cannot be issued.

## The smaller points
1. Self-naming: done, nothing built. Record, approver's text and test steps say it. The owner is still to answer.
2. Number of the next difference: done, highest live + 1. 0 and 1 issued, 0 voided: 2.
3. Zone: done for a correction (0294 reads the entry's own calendar version; 09:00 to 10:30 Denver is stored as 15:00Z to 16:30Z). For added time the confirm asks again; built, not tested, and the record says so.
4. to 6. The tenant sentence, the hand credit under Limits, the running clock in a closed month: done.
- Missing controls: done for all four claims (`right-taken-away`, `corrected-waits-for-approval`, `hour-that-is-none` and `hour-that-comes-twice`, `stale-credit`), and seven for B1 to B3.

## New, not blocking
- N1. A yes/no mark "billed" is left outside this packet: `require_record_archivable` (0290, "stays open until an issued line holds it") lets a duplicate customer be merged when any live line names the entry. With 32.00 due after a correction, or 128.00 after A was voided, the merge is not stopped. The button still says or bills the amount. Before this packet corrections did not exist. Put it under Limits, or on the list for later.
- N2. If the button is moved to another type of invoice while a difference waits on a draft of the old type, `more` does not leave it out, the key is the same, and the press ends in `openItem.supplyDuplicate`. Loud, nothing is billed twice; issue or remove the old draft first. Ordinary hours are skipped with a sentence there; do the same.
- N3. What was billed by hand after the B3 sentence is not known to the button: the sentence comes back at each press, and if the record gets its first customer back, 32.00 is drafted once more. Name it under Limits.

## Shared files and controls, as of round 2
- Shared: ci.yml, package.json, run-matrix.sh, CLASSIFIED (2013 here; count again), new-change-kind.mjs anchors, learn-tour, part-pairs, company-rule-pins.
- GitHub must run all 37 controls and the 28 re-pointed ones: only 9 went through the repository's own runner. Six ran only before round 2; `htb-hours-billed-twice` was not run.

## Not verified in round 2
No test, control or compile was run; the results are the record's. ci.yml was not read line by line.

# Round 1, at 01a20259f: REVISE
Three blocking points (B1 to B3), all settled in round 2. The full text is in the first commit of this branch, 8dedc2160.
