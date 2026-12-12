VERDICT: MERGE
Read: origin/packet/SCHED-1 9f99ba21 (fix 29fc8f67 + two record-only commits) against 01570dbb; the first review and ruling; 0073;
SCHED-2a a11db7f8 for wiring only. Run in an archived tree with node directly (barrel import stubbed: local zod is older than the pin):
the test file 22/22; all 15 controls applied by hand, each new one reds exactly its declared test(s), nothing else in the file.
Paths: src = packages/canonical-model/src/calendar-recurrence.ts, test = test/unit/calendar-recurrence.test.ts.
FIXED, CHECKED
1. F1 (blocking) fixed properly. src:131-142 a version carries calendarId; src:216-222 a repeated (calendarId, version) refuses
   calendar.invalid, same number in two calendars is accepted; src:321-326, :343-347, :357-358, :596 the governing version is
   carried as the object and never looked up again by number; src:434-439 each occurrence names calendarId + version.
   Run: default v1 (Toronto, Monday weeks) + override v1 (Vancouver from March, Sunday weeks): every-2-weeks Sunday keys are
   identical with and without the override from January to April; paging in twos gives the same keys; the preview shows 08:00
   before and after the change. Four controls (test:239-261, :407-435, :438-463, :836-846), two re-find by number.
2. F2 fixed. test:980-1002 matches import statements, not text. Run: SCHED-2a's real schedule-work.ts -> not an offender.
3. F3 fixed. src:179, :190-199 fractional boundary accepted; src:218-237 malformed rows are calendar.invalid; empty list stays
   calendar.undeclared (src:214); preview says "Check your company's calendar settings" (src:575-576).
4. F4 fixed. src:580-585 the preview refuses whenever the first rule date is before every version. Run: also agrees for a count
   rule and for a start earlier the same day; a cursor already past the gap still fires (safe side, latent).
5. F5 fixed. src:268-275 uses the wall-clock helper for both the day and month length. Run: year 50, last-day rule over the
   December-January turn stays in years 50-51.
6. F6 fixed. src:177-188 an impossible date or 24:00 in an instant is refused; src:570-572 count clamps to 1-10 (NaN -> 3).
7. F7 fixed as ruled. src:113-119 the caller-cut rule is in the contract; test:521-564 shows cut and uncut. SCHED-2a's SQL cut
   (0141:148, strictly before the override's first version) matches it.
NO NEW SILENT HARM FOUND
8. No job at a wrong time or week in any case run. Wrong input now refuses loudly instead of guessing. The file is still a pure
   function: no tenant, grant, robot-account, SQL or money code, so the owner's robot-account ruling is not touched here (SCHED-3a).
   The same-effective-instant refusal (src:253-255) was already there; default v1 and override v1 both unbounded passed uncut
   refuse calendar.invalid (loud), and the stated cut drops the default in that case.

NOTES, NOT BLOCKING
9. Date contract for SCHED-2a (src:121-129): clear enough on the main point. It says ISO text only, anything else is
   calendar.invalid, convert a Date with toISOString(), null for the unbounded first version; test:497 pins the Date refusal.
   Two things the adapter must know that the comment does not say: (a) 0073 stores the unbounded first version as '-infinity'
   (0073:111-113), not NULL; toISOString() on that throws, and the text '-infinity' refuses calendar.invalid, so map it to null
   first. (b) `through`, `after` and the preview's `now` have only the one-line type note (src:144-147); a Date there refuses
   recurrence.invalid (`after` by reading), and the preview answers "This repeat rule is not valid." (src:568-569), blaming the rule for a bad clock value.
10. test:980-1002 the import guard is narrower than the old text scan: it misses `import * as x from the package`, a default plus
    named import, and require(). It also reds on a type-only import of CalendarVersion from the package, which SCHED-2a's adapter
    will likely need; that announces itself and SCHED-2a, the first caller, must amend this test anyway.
11. Control sched-1-f7-caller-cut-contract (test:558-563) only proves a comment sentence exists; acceptable for a contract rule.
12. Owed by SCHED-2a, as the record says (record:39-40): effectiveFrom Date -> ISO adapter, calendarId on occurrences,
    calendar.invalid added to its refusal type (schedule-work.ts:21-25 still has Date | null).
13. Record: 78 lines (cap 80), AMENDED, CI tier "pending full" with no run named, so not queue-eligible until the train run is named;
    record-claim head is 29fc8f67 and the two later commits change the record only.

COULD NOT VERIFY
typecheck, eslint, prettier, regen-shared --check, the full unit suite (1563/1564 with the stated frozen-tree red is plausible:
1557 + 7 new tests), expected-red.mjs run by the tool itself, the barrel export under the pinned zod, full CI, and whether
design note 2.1 (other branch) now carries calendarId and calendar.invalid.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read: F1-F7 fixed, 22/22 tests, all 15 controls applied. Notes 9 and 10 bind SCHED-2a's fix round and its confirm read: map 0073's '-infinity' first version to null before toISOString(); allow a type-only CalendarVersion import, and widen the guard to namespace, default-plus-named and require() forms. Landing is HELD until the owner agrees that a Fable confirm read is enough for Critical packets (Mythos unavailable until Dec 15); after that, it rides a train together with SCHED-2a.
