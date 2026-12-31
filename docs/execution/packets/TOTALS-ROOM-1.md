# TOTALS-ROOM-1 — a total that counts never closes a record's page

Status: BUILT
CI tier: pull request
Branch `packet/TOTALS-ROOM-1` from `packet/TOTALS-LINE-1` at 93acb9a57b. No migration, no change kind, no package, no stored figure changed: by its order no read is owed.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** No block is new. The shown total, the list, the report and "What the system knows" read as before; every company's own types have it at once.

## Grants
None. No function, login or right is new.

## For the owner and the orchestrator to know first
**The bound of 1,000 does more than the order assumed.** Once a type has a total over linked records, the 1,001st linked record is **refused** when somebody saves it: "The record has more lines than it can hold. Put the rest on another record." That holds for a customer's jobs too, not only for lines (proved in the new test). So a customer reaches 9,999 jobs only where the total was given a larger bound (at most 100,000), and the 10,001 in the test are written past the save. The meaning was to stay, so it stays. It deserves a decision: for links the bound could hold for clocked time and totals of totals alone.

## What a person gets
1. A count says how many there are, however many: page, list, "Worked out from", a count of counts, the largest count.
2. A total that does not fit says "Too large to show here" in its own place: page, list, parts, the opened figure. The record opens and every other figure stands. What is worked out from it says the same.
3. A report and its file write a sum of any length whole; there "too large" is no longer possible.
4. What is stored or decided from a total (a stored formula, a rule, the amount of an approval) is still refused by name when the total is too large, as before. A paper that prints that figure is refused as before.
5. The assistant reads why a figure is not there (`noFigureBecause`), not that there is none.

## How
- **19 digits.** PostgreSQL counts in a bigint, whose largest number has 19 digits. One table holds at most 4,294,967,295 pages of at most 291 rows, about 1.25 million million, 13 digits. So no count can be longer.
- **Designs that are published already have it, without publishing again and with the same fingerprint.** The pinned digits stay in the release; the reader (`fitsRollup`) gives a count, and a total that adds or compares counts, its room when it reads.
- An overflow is a reason on the figure (`unreadTotals`, there since MADE-PLAN-1), no longer an error of the whole read. `requireRoom` turns it back into the refusal wherever something is stored or decided.
- Clocked time added over more records than its bound says "too large" too, after the same rights and the same company are asked: who may not read the time still reads "Hidden".
- Reports round the sum, where they cast it to 38 digits before.

## What else the bound of 1,000 cuts
- Saving, restoring and moving a linked record or line past it: refused, see above. Nothing is left out silently.
- The places of a SUM: the digits of the bound are added to those of the field. A sum of more records than that may be "too large".
- Clocked time added over records: over the bound it says so, never a part.
- A total of totals: its records times theirs may not pass the ceiling when it is designed.

## Found, older, not changed
- A report on a type a company made reads at most **100** records and then says "Narrow the filter" (`record-expansion.ts`, `maximumResultCount: 100`, taken over by the report). So the report at 10,001 says that, and is no closed page.
- A report writes the unit of a company's own quantity as `northstar.app:capability.unit_kg`.
- The file of a list never holds a total column (TOTALS-SHOWN-1), so there is nothing in it to be too large.
- "tooMany" or "otherCurrency" on a total of what a button made still counts as empty in the condition of a page part; "too large" does not.

## Done when
| What | Test |
|---|---|
| 10,001 linked records: page, list, report and file, opened figure, count of counts, the bound, the stored formula refused, a second company gets nothing | `test/postgres/totals-room.test.ts` 9/9, new, on the made-up types District, Quarry and Blast; red first (9df34a873) |
| clocked time over its bound, and Hidden without the right | `time-totals` 16/16, one new |
| a sum longer than 38 digits, both report readers | `report-v2-provider`, `report-reader-bounds`, widened |
| the assistant | `test/unit/made-totals.test.ts` 6/6, one new |

## Control (`test/evidence/TOTALS-ROOM-1.expected-red.json`, 1), run red and restored
`totals-room-stored-refused`: a stored figure is never worked out as if a too large total were not there.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)
- Types (both halves), eslint and prettier on touched files, `regen-shared --check`, `check-expected-red.sh`: clean. No job stands twice in `ci.yml`.
- PostgreSQL, 0 failed: `totals-room` 9, `time-totals` 16, `totals-line` 9, `totals-shown` 3, `made-totals` 3, `made-totals-many` 2, `filtered-aggregates` 6, `rollups-nested` 2, `line-totals-derive-and-total` 2, `line-totals-maximum-and-template` 3, `approve-by-amount` 8, `approved-amount` 11, `report-opens` 11, `record-parts-rows` 5, `report-v2-provider` 1, `report-reader-bounds` 1, `report-pivot-provider` 1.
- Every agent, compiler and integration file once. Unit: the 115 files that load what was touched, 1,443 tests, 0 failed. Of the other unit files a part ran (alphabetical, to about "find"), and the run was stopped there: they load none of the changed code. The reds were old commits missing here and a busy machine; run again, all are green.
- Architecture (`general-blocks`, `repository-hygiene`, `ci-tiers`, `dependency-boundaries`): 59 passed; red only the four that need a real Docker, for the orchestrator: the three `matrix pre-lock guard ...` / `refuses to start when a recent planted container remains`, `matrix lock and legacy-process waits fail busy`.

## Not checked
The real sign-in; a printed paper with such a figure (its refusal is by reading the code); an approval amount that is too large (same guard as the stored formula, no test of its own); GitHub's Docker database.

## Test it yourself
`ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/totals-room.test.ts` (4 minutes, with the fake docker on the PATH).
