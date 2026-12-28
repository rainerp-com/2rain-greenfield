Verdict: REVISE
871f01b6abb01cbad44e359bbccc370bade783e3

One independent read of 462244ce2..871f01b6ab. Read only; no test was run. "0393" is db/migrations/0393_time_rules.sql.

## Blocking

### 1. A required picture can be impossible to add; then that person can never end their clock
Where: 0393:877-884 (Clock out refuses while something is missing), 0393:264-275 (`time_can_answer`), 0393:277-294 (`time_answered`), packages/canonical-model/src/clock-asks.ts:103-117 (every files field is offered).
`time_can_answer` asks three things: the record is there, the person may clock on it, the person may read it. It never asks whether they can add a picture now. Three ways it goes wrong, each checked in the code:
- **The field is full.** A files field holds 1 to 20 files for each record, and the form in Customize starts at 1 (apps/web/src/customize-screen.ts:4290, packages/customization/src/field-member-draft.ts:112). `document_publish_stage` refuses the next one (0370:274-280, FILES_FIELD_FULL). A file that was taken off frees its place, but only who added it, or who holds all rights on the files of the record, may take it off (0370:127-130), and only where that is opened. A picture counts only from the same person and from after their clock began (0393:289). Case: "Glaze firings" asks "Kiln picture", at most 1. Mia clocks 08:00 to 10:00 on Firing 12 and adds the picture. Tom clocks in at 10:00. At 12:00 his upload is refused as full, Clock out says "add a picture", and the top bar says the same. Tom may not take Mia's picture off. With at most 20 it is the 21st clock on that record.
- **The person may not add files.** That is a tick of its own, `addFiles` (packages/canonical-model/src/role-choices.ts:490-497), apart from clocking and reading. Tom may clock and read, not add: he can never end his first clock.
- **The company's file space is full** (100 MB, 0370:272), or the field's category takes PDF only.
What happens: the clock runs on until somebody who may correct time ends it. Tom cannot clock in on any other job (`alreadyClockedIn`), and his hours grow meanwhile.
What is right: brief point 1 lets a clock run on when something was left empty, not when it cannot be given. The lane already has the way out, "To be filled in".
Tried to disprove: no other exit was found. The top bar uses the same writer; the day's clock refuses too (`jobToFillIn`). The tests put pictures in by SQL (test/helpers/time-rules-world.ts:198-223), so the real upload with its right and its limit was never met.
Smallest cure: in SQL a picture stops the clock only when this person may add one to that field now (`document_fields(...,'upload')` is not null, room in the field and its category, a category that takes a picture, room in the company's file space); else the clock ends and the time says "To be filled in". Or simpler, and it covers a broken camera too: a second press "End without the picture" ends it as "To be filled in". Tests through the real upload: field full, no `addFiles`.

### 2. Older approvals drop off the list and can never be taken back; those hours are locked for good
Where: 0393:503 (`ORDER BY o.approved_at DESC ... LIMIT 200`), packages/postgres-provider/src/time-rule-actions.ts:681-697 (Take an approval back reads that list with no period).
There is one row for each person and period, and those already taken back count in the 200. Case: 45 people, approved every week. After the fifth week there are 225 rows, so 25 of the 45 approvals of week 1 are no longer offered. In week 6 it turns out that Ben's Tuesday of week 1 is 8.00 h too much. Correct time refuses and says "take the approval back"; the form does not list it. There is no other page for it.
What is right: every standing approval can be taken back, with a reason (brief point 4).
Tried to disprove: Approve hours shows the history of one period but offers no way to take it back; the button's form asks no period.
Smallest cure: without a period `time_periods` returns only standing approvals, and Take back asks the period first (the choice Approve hours has), or the limit goes for standing ones. In the same line: more than 200 rows in one period make an approved person look open, and "Everybody" is then refused as `alreadyApproved`. Test with 201 approvals.

### 3. After a break rule is taken off or changed, any correction silently redoes the old break
Where: 0393:135-137 (the trigger reads the rule of `NEW.release_id`, the release of the correction), packages/runtime/src/time-words.ts:509-522 (the page does the same).
Case: rule "after 5.00 take 0.50". Ben, 3 September, 08:00 to 16:00: 7.50 h, at 64.00 = 480.00, invoiced. On 1 October the company takes the rule off and reads "What was taken off before stays off" (packages/customization/src/clock-ask-words.ts:66). On 5 October Ana corrects the end to 16:15. Written: 8.25 h = 528.00, so 48.00 more is due. Right: 7.75 h = 496.00, 16.00 more. The labour cost takes the same half hour too much. If the rule becomes 1.00, the same correction gives 7.25 h: he worked longer and gets less.
Tried to disprove: Ana does see the new total before her yes, but nothing says that the break came back, and the company was told the opposite. For a rule that is new, "unless somebody corrects it" is said; for one taken off it is not. Putting a break back is meant to be an act of its own with its own reason.
Smallest cure: a later version of a time that had ended takes the rule of the release that first ended it, in the trigger and in `correctionWords`. Test: rule off, then a correction of 15 minutes.

## Worked out by hand, and right
- Pressed 0.75 and rule 0.50 on 22:00 to 04:00: 0.75 off, 5.25 h, 336.00. The longer, never the sum. A break running at clock out ends with it.
- Midnight and the change of the clocks: whole seconds since 1970, so no hour is lost or doubled; the day is the day of the start. Exactly 5.00 h takes nothing off.
- A time that is all break: 0 seconds, no negative (check constraint).
- Cost, bill, totals, wage hours, what is still due and My time all take `seconds` of the head version. The one reader left on start and end is the merge check (0352:1471): it refuses, loses nothing; the record says so.
- Splitting or merging entries does not exist; a merge of records writes no time.

## The approved period
- Every writer of `time_entry_revisions` passes the trigger: clock in, clock out, end with the day, move of the day, correct, add, remove, count the break. No writer of the heads goes without a version. No import, worker or workflow writes time; the assistant is refused in SQL, and only a person may write.
- Two at once: approval and correction take the same lock of the person, and the trigger reads after it. Right.
- Who may: the right "Correct ... time" in that company, asked in SQL. Company and tenant are bound in every read.

## Grants and SECURITY DEFINER
- **One new grant: `GRANT EXECUTE ON FUNCTION platform.time_periods(uuid,text,uuid,date,date) TO north_star_runtime` (0393:505).** The migration's head says so; the record says "no right, role or grant is new". No new permission, role or table grant. `time_periods` checks tenant, environment, company, the correct right and the time read; search_path set, revoked from PUBLIC.
- New `time_entry_rules` and `time_entry_asked` (triggers): search_path set, revoked. The restated ones keep their checks and grants.

## Restated functions
Compared line by line with the newest older text (0133, 0303, 0307, 0359): `time_evidence`, `time_correct`, `time_apply`, `time_still_due`, `time_running_for_records`, `time_entries_for_record`, `time_my_open_entries`, `time_corrections_for_record`. No line was lost. `time_evidence` moved whole into `time_evidence_of`, with the record type as an argument.

## Rule Zero
Kept. Tasks, catalogue buttons and columns of the time list; no type name in runtime code; proven on "Glaze firings". The new change kind is justified: no existing one is about any type with a clock.

## Controls
All seven can go red on the sentence they name. All 43 re-aimed ones (not a sample) were looked up: each text stands exactly once in 0393, in the function it was meant for; 41 are unchanged, the two changed ones keep their meaning. No older test, pin or limit was weakened.

## Filed
- Own records only: `approve` and `takeBack` ask this in TypeScript alone (time-rule-actions.ts:455-470), not in SQL. No route reaches the writer past it today. `mayTouch` looks only at the record named.
- A correction that moves a time to another day drops its pressed break (12:00 to 12:30 on Monday, moved to Tuesday: 7.50 becomes 8.00 h). The page shows the total, not that the break is gone.
- "Count the break" cannot be undone except by removing the time and adding it again, which loses the answers.
- If the company takes off everything the clock asks while somebody is on a break, End break is refused; clocking out still works, and all time since the break began is unpaid until corrected.
- After a change from weeks to months, a month with one approved week in it cannot be approved until that week is taken back.
- The record should name the grant above.

## Not read
db/schema.snapshot.json beyond the constraints of `time_entry_revisions`; .github/workflows/ci.yml; package.json; the generated AI-COVERAGE; test/helpers/time-rules-fixture.ts; the drafter's size limits. The gates of the record were not run again.
