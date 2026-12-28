Verdict: ACCEPT
cab3499d7b30d0f1671c76396f7adeeaf05693f3

Range read: 871f01b6a..cab3499d7b, without what came from batch 283. Reading only: I ran no test and no control, and saw no run of either at this commit.

## New grant (exactly one, needs the owner's yes before the merge queue)
`GRANT EXECUTE ON FUNCTION platform.time_periods(uuid,text,uuid,date,date) TO north_star_runtime;` (db/migrations/0394_time_rules.sql, line 563)
It runs with its owner's rights (SECURITY DEFINER), only reads, and refuses who lacks the right to correct time or to read time in that company, and who sees only their own records there. No other GRANT in 0394; the other new functions and tables carry REVOKE FROM PUBLIC.

## To put right in the record before the merge queue (no code)
R1. docs/execution/packets/TIME-RULES-1.md still says "no right, role or grant is new". That is untrue, and the ruling asked for the grant by name. The record also still lists 7 controls (there are 8, with `time-rules-break-kept`), only the gates from before the cures, and nothing about the cures. So whether the gates are green on this code is not written anywhere I read.

## The three blocking points
- B1 cured. `time_picture_possible` asks beforehand what an upload is asked: the right, the field, the places left (files taken off do not count, as in 0370), the file space. Not possible: the clock ends and the time is to be filled in. Tested with real uploads for each cause, and that who can add one is still asked.
- B2 cured. Every period with a standing approval is offered, then the person; standing ones are never cut. Taken-back ones: the last 200, and the page says how many there are. Tested with 231 standing and 260 taken back.
- B3 cured. The entry keeps its rule at its first closing (`break_rule`), and every later version goes by that. An entry from before the migration has none, so no break by rule. The page reckons by the same kept rule. Tested: 7.75 after the rule is withdrawn and after it is made stricter; control `time-rules-break-kept`.

## The filed ones that were to be done now
All four are there and tested: own records checked in SQL for approve, take back and the read; the page names a pressed break that new times leave out; End the break works after the questions are taken off; the approved week in the way is named, with the take-back button offered where this person may press it.

## Merge and controls
- Hand resolutions: 0393 to 0394, paths in the evidence files, CLASSIFIED 2600 (the sum fits), and one pin. The pin `customerBWords.targets` keeps the lane's value: 283 only corrected its own stale number, and none of its code since 462244ce2 feeds that text. By reading, right; the unit test `company-rule` settles it.
- All 51 controls aimed at 0394 find their text exactly once. `time-rules-own-records` now breaks the SQL line instead of the page's check; the page's own test stays. No check is weaker.

## Filed
- File space counts as full for a picture when less than the largest allowed size (at most 10 MB) is left: near the limit a small picture is no longer asked for. It errs towards letting the person stop.
- Self-approval by whoever may correct time: stays as built until the owner answers.
