Verdict: ACCEPT
442f82ba54ee2f553324f1a96e4973517852f577
Code review, round 2. By reading only, the packet's own changes 6927901e6..442f82ba5 against the three blockers of round 1 and the ruling in the brief. Nothing was run: not the tests, not the controls, not the timing. The three blockers are cured. One thing is owed before the join: the packet record.

## The blockers, replayed by hand
1. **Far bookings: cured.** A machine with work is read for all 366 days before anything is placed, and the work is placed once. A (booked 17 Dec), B, C: A stands on 17 Dec, B on 2 Nov, C on 18 Dec, on the page of today and on the page from 10 Dec. Only machines without work are read for the shown days alone, and they carry no plan. Unit and PostgreSQL tests; control `shop-plan-far-booking`.
2. **Double booking: cured.** A 08:00 to 14:00 with a hidden booking at the same time: `taken` is now 12, own 6, so the day says "A 6 h, other work 6 h, 12 h of 6 h", "Booked twice at the same time: A, something not shown here", and A carries the mark. The machine out past its end gives the same. Two visible ones are both named. A record outside the plan is named only if the List lets this person read it. The same booking seen in two diaries is not taken for two. Control `shop-plan-double-booking`.
3. **Busy shop: cured.** 20 technicians with 1,320 bookings: one cut answer, then two of 10 technicians with 660 each, a whole plan in 3 readings. A cut answer is never used; at most 60 readings, then a sentence. Control `shop-plan-cut-is-never-whole`.

## Migration 0273
- **Does it widen what a person may read? No.** Two numbers change in the live text (32 to 368 days, 100 to 1,024 stretches). Rights, company checks, grants and "Busy" without a name are untouched, and the text is checked before it is replaced. The query gateway still refuses more than 31 days or 100 stretches to everybody but the plan's own reading, which nobody can ask for from outside; tested, with a control.
- **Is it fast?** The lane's test holds the median of 1,000 jobs, 40 stations and 1,400 bookings under 2 s. I did not measure. By its own figure of 70 to 100 ms a call, the outer limit of 60 readings could take about 6 s before it refuses; an ordinary shop needs 3 to 10.
- **Does it name what it leaves out?** Yes: above 1,024 the answer says `partial`, and the plan asks for less.

## Small points of round 1
Built: the number of records in other stages (only those this person may read), the number of machines not listed, a changed diary is read again and then said truly, the savepoint, and a plan for the person who may not read another type's bookings, with a sentence that dates may be later.

## Owed before the join
- **The packet record is not updated.** It still says 14 controls, 0.9 s without bookings and no migration 0273. The ruling asks for the figure WITH bookings, which limits were raised and why, and the limit on working hours past midnight. Gates and the red runs of the five new and three re-pointed controls belong there too.

## Small, may wait
- "It is booked at the same time as something else" does not say the day; the clash may lie weeks after the days shown.
- Work under "Not planned" shows its reason only, not that it is double booked.
- Fewer days on the page make the question smaller only for machines without work. That is right, since the others need the whole year for blocker 1; say it in the record.

## Join
- **Both migration numbers are taken.** BATCH-264, 265 and 266 hold 0272 and 0273 (`ledger_entry_plans`, `ledger_mirror_plans`), and 265 goes up to 0279. Renumber both, 0272 before 0273, and move the controls of TIME-TOTALS-1 and LINE-HOST-1 with them, the names in the comments, `db/schema.snapshot.json` and the reader number if 207 is taken.
- 0273 stops with an error if another piece has changed `booking_resource_window` in those two places. None of BATCH-264 to 266 touches that function or `time_seconds_for_records`.
- New in shared files: `link-set-dependents.ts`, `surface-runtime-seam.ts` and a language decision file; keep both sides. Pack the shards and regenerate the shared lists again.
