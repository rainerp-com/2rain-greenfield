Verdict: REVISE
e15724004954b8b91a4f29ad6cd2cb27ae41939a

Fourth round, a short read of 8ad9461be, 78364b169 and e15724004. Run with node: a new port by hand of the count and of the write check, and histories with a truth of their own. No database, no test run, no browser.

**Round 3's defect is cured as ruled.** Two blocking points are left. Both come from what the page and the refusal tell a person to do, and both show too LITTLE use, so the service comes late. B1 is older than this round. Round 2 noted its cause and wrote "too early, never too late". That was wrong.

## Blocking

**B1. A first figure on the record itself ("last done" on the plan line) that is lower than a reading of an earlier day is not seen as a drop. Marking the next reading as new, as advised, then loses the use since the service.**
- By hand, one reading a day: 500 on day 1. The meter is changed at the service of day 10, and the plan line says "last done day 10, at 3". The next reading is 200 on day 40.
- Written after the block: the 200 is refused, "Say why in ..., or say with New meter that the meter is new". It is new, so the person ticks it. The page says **"0 since it was last done", Not due yet; really 197**. At 440 on day 70, with a rule of 250: "240, 10 left"; really 437, 187 over.
- Stored before the block (500, 120 on day 20, 240 on day 40): the page says "A reading of day 20 is lower ... Say there that the meter is new". Done as told, it shows 120; really 237.
- Nothing is said, and it stays until the next service. Giving a reason instead of the tick counts right (437), so two answers the refusal offers as equal give two figures.
- Cause: `useSteps`, `since`: `WHEN c.old_day IS NOT NULL THEN b.base END - c.new_value` takes the first figure for the OLD meter's, though 500 stands before it. That is an unexplained drop on the day it was last done, only not between two readings, so `fell` cannot see it.
- How often: 22,214 of 227,221 figures shown, in histories with a first figure, one reading a day, part of them stored before the block; 32,933 of 370,220 with everything but the first row written through the check. All of these are too late.
- Fix: when the base is the record's own first figure and the last reading of an EARLIER day is higher, the use is "not known". The page names the field, its figure and that reading, and gives the way out: add a reading with that figure, marked new, on a day between the two (or correct the wrong one). That is accepted today and counts right (3 new on day 9: 237), once the later mark is off (B2). Tried in my port: every such wrong figure is gone.
- Tests: both rows above, each way out followed to its end; one control.

**B2 (question 2). It blocks: the wrong figure is silent, and the product's own words lead there.**
- 500 on day 1, 505 and the job at 3 on day 10, stored before the block. The 10 of day 12 is refused with "say with New meter that the meter is new": ticked. The page then names the job: 505 is moved to day 9 and the job is marked new. Now the page reads "0 since it was last done", without a note. Really 7, and it would be 237 if that first reading were 240.
- Neither the refusal, the page nor the refusal while marking the job says that the later mark must come off. Only the record says it. "The meter is new" is a true answer for the 10; that only the FIRST reading of a new meter is meant stands in the Customize form alone.
- On its own this needs a rare pair of old rows. B1's way out ends in the same two marks, so the sentence is needed there too.
- Fix, words only: (a) the refusal asks for what is meant: "or say with New meter that this is the first reading of a new meter"; (b) when a mark counted since it was last done does not begin lower than the figure before it, the page adds a note naming both days: "New meter is said on day 10 and again on day 12. If it was changed only once, take the mark off the later one." The figure may stay, since a used meter can start higher. Test the row above to 7.

## The four questions
1. **Cured?** Yes, for drops between readings. 1,201,385 figures shown as known, in 600,000 histories, partly stored before the block, with and without following the advice: not one is wrong where the stored readings show an unexplained drop on or since that day. My port agrees with round 3's port in every one of them. What is left wrong is B1, B2, and what no reading shows by day: a change within one day with nothing lower than the day before, or a new meter that starts above the old one's last.
2. **Two marks:** B2.
3. **Anything broken?** No. For histories written through the check nothing changed (0 of 273,319 figures). For rows stored before the block some right figures became "not known": the price that was ruled, with a way out. The new columns run through both statements (read line by line). "The meter is new" is offered only where that type has the field. **Controls:** all 35 originals stand exactly once and every named test exists. `due-unexplained-drop-that-day` removes the new line's equal sign and goes red at "520 - 510, really more". The two others keep their mutation, and the wider test does ask for the refusal each one removes.
4. **Join:** below.

## Join notes still missing (record and BATCH-260-NOTES)
- **Block pairs.** BATCH-260 (6328a0943) has `test/helpers/block-pairs.ts`. `addMeterReading` and `declareDue` belong to no block there, so `block-pairs.test.ts` goes red until they have one, with an answer for every pair and for each choice inside the two kinds. Answer truthfully: merge = refused, once its ruling is built; "something happened" = silent, unless built. `BLOCK-GAPS.md` lines 63 and 64 ("A meter is not a block of its own") must change.
- **Reader.** On BATCH-260 the highest operation rung is ONE-DOOR-1's 173 and the highest surface rung 172, so 179 stands above them. But every operation rung joined AFTER it must then stand above 179: RETURN-CREDIT-1 and INVOICE-WORDS-1 (168), FREIGHT-COST-1 (170), PART-FOR-JOB-1 (164). Otherwise a runtime with 179 accepts them without knowing them. If any of them joins first, this one moves above it, and `due-older-runtime-refused` with it.
- **Shards.** 265 to 267 are taken on BATCH-260; 266 to 268 here clash. Pack them.
- **Conflicts with BATCH-260 today** (tried in memory): `ci.yml`, both composition roots, `app-server.ts`, `plain-refusals.ts`, `surface-runtime.ts`, `package.json`, `composed-application-runtime.ts`, `serving-gateways.ts`, `run-matrix.sh`, `repository-hygiene.test.ts`, `reachability-producers.ts`. `module-runtime-interpreter.ts` merges by itself and keeps `requireMeterReading` before `requirePostingRuleUnlocked` (looked at).
- **ONE-DOOR-1.** A linked step that writes or changes a reading meets the check inside the move. Add one test: a move with an approval whose step writes a lower reading refuses both records, in the meter's own words, not as a general failure.
- **TOTALS-KEPT-1.** Nothing to add: no new capability, and a calculated number cannot be a reading (`dueCatalog`).
- **BILL-LINES-STAGE-1, BOOKED-NUMBER-1.** Only shared lists.
- The notes on MERGE-RECORDS-1, HAPPENED-1 and GREEN-TAG-1 are there and still right. The merge test should also have a duplicate with a first figure on its plan line.

## Not blocking
- The record's point "0 instead of 7" under Decisions, and claim 4 ("what cannot be told is said"), follow B1 and B2.
- The record says the generated histories hold no row stored before the block. Let some be, and let some plan lines have a first figure after a change of meter: that finds B1.

## Not verified
Nothing was run on PostgreSQL or in a browser: the changed tests, the red controls, the timings. Both ports of the SQL are by hand. The join was only tried as a text merge. No full CI, no `check:reachability`.
