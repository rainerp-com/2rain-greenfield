# TOTALS-FREE-1 — a total never stops somebody from saving a linked record

Status: BUILT
CI tier: pull request
Branch `packet/TOTALS-FREE-1` from `packet/TOTALS-ROOM-1` at 58f299aeaa. No migration, no change kind, no package.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The shown total and the rule, both there already. Nothing is added; a limit goes.

## Grants
None.

## What the bound of 1,000 protects (measured and read in the code)
| Who reads all linked records | When | Under which lock |
|---|---|---|
| `lockTotalledParents` counts them | each create and restore of one | the record's row, `FOR NO KEY UPDATE`, until the save ends |
| the shown total | each read of the record or its list | none |
| a rule that goes by a total | the save or the step of the record itself | the record's own row |
| clocked time added over linked records | the read; the records pass through the program | none |
A stored formula and the amount of an approval read a record's own **lines** only; the compiler refuses a total of linked records there. The lines re-derived by a change of their record are lines too. So for links the bound stops a save and protects nothing: the count is the only work a save does over all of them.

Before, on 4 cores, the bound set to 100,000 (`test/performance/linked-records-many.ts`):
| Linked records | one save | 20 at once, all done | read of the record | save of the record, two rules |
|---|---|---|---|---|
| 10 | 21 ms | 320 to 373 ms | 21 to 23 ms | 49 to 54 ms |
| 1,000 | 27 ms | 355 ms | 22 ms | 53 ms |
| 10,000 | 22 ms | 348 ms | 25 ms | 56 ms |
| 99,800 | 30 ms | 526 ms | 70 ms | 105 ms |

After, the same machine (15 rounds of 20; "all done" is the median round):
| Linked records | one save | 20 at once, all done | read of the record | save of the record, two rules |
|---|---|---|---|---|
| 10 | 18 to 22 ms | 301 to 315 ms | 21 ms | 50 to 53 ms |
| 1,000 | 20 ms | 299 to 317 ms | 19 to 20 ms | 48 to 49 ms |
| 10,000 | 20 ms | 302 ms | 23 ms | 54 ms |
| 99,600 | 18 ms | 314 ms | 68 ms | 108 ms |

## What changed
1. A save counts only **lines** (`parentScopedChild`). A linked record is never counted and never refused, also when it is brought back. The lock on its record stays, so a rule still reads a settled total.
2. The lines of a document keep their bound and their words.
3. The database adds up, as before. A kept sum would be a second truth to repair, for a decision that costs about 0.1 s at 100,000 records: not built.
4. A sum keeps the room its design pinned: 20 digits before the point for a company's own numbers and money. That is far past use, and Customize says it where the total is approved, with what happens then: the figure says "Too large to show here" and a rule that goes by it refuses. The job itself is still saved.
5. Clocked time over linked records is added over up to 100,000 records, the most its database function takes, whatever smaller bound the design wrote down (before: 1,000). Past that the figure says so. Customize names that limit too. It is only shown; no rule can go by a total of totals.
6. No byte of a design changes: the runtime decides by the kind of the link. Rights are read as before.

## Done when
| What | Test |
|---|---|
| the 1,001st, one brought back, 20 at once past 10,000, a rule exact by one record and by a cent, the rule waiting for one being saved, moved to a record with 1,500, a second company | `test/postgres/totals-free.test.ts` 7 steps, new, on the made-up types Harbour and Berthing; red first |
| clocked time of 100,000 linked records, one more, Hidden without the right | `time-totals` 16/16, the older test widened |
| the next one past 1,000 on page and list | `totals-room` 9/9: its subtest that held the refusal is turned, by this order |
| the words in Customize | `test/unit/filtered-aggregates-member.test.ts`, `time-totals.test.ts` |

**Two at once under an approval's amount.** An approval never goes by a total of linked records: the compiler refuses it, for such a total can change after somebody said yes. It goes by the record's own lines, whose lock and bound are not touched: `approve-by-amount` 8/8, `approved-amount` 11/11. What can go by linked records is a rule, and that is what the new test races.

## Controls
None new. The lock a rule needs is held by `g13-link-child-locks-parent`, the bound of lines by those of `LINE-TOTALS-s1`; the lines they quote are unchanged (`check-expected-red.sh`: OK).

## For the reader
- The whole change of the save is one line in `lockTotalledParents`; that of clocked time is one in `resolveAggregatePlan`.
- `totals-room` and `time-totals` changed what they expect. ADR-0094, obligation 1, has a sentence more.

## Limits, older and not changed
- A total over records the server writes itself (postings, receipts) is still refused in the design: those writers do not take the lock.
- A total of totals is refused in the design when its two written bounds multiply past a million, though links no longer keep to them.
- Moving a linked record locks the record it goes to, not the one it leaves. A rule there may count the leaving one, as if asked a moment earlier.
- A figure opened as a list names at most 10,000 records and says so.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)
- Types (both halves), eslint and prettier on touched files, `regen-shared --check`, the shard packing, `check-expected-red.sh`: clean. No job stands twice in `ci.yml`.
- PostgreSQL, 0 failed: `totals-free` 8, `totals-room` 9, `time-totals` 16, `filtered-aggregates` 6, `fab-gaps-3-s1` 2, `g16-linked-reads-s2` 13, `line-totals-maximum-and-template` 3, `line-totals-derive-and-total` 2, `rollups-nested` 2, `totals-line` 9, `totals-shown` 3, `totals-kept` 1, `made-totals` 3, `approve-by-amount` 8, `approved-amount` 11, `lines-move` 8, `link-set-later` 17.
- Every unit, compiler, integration and agent file, and four of architecture, once: 9,185 passed, 30 red. All but five were commits missing in this clone, a busy machine or a tree not committed; run again they are green. One was the packing of the new test's shard, cured. Red stay four that need a real Docker, for the orchestrator: `matrix pre-lock guard sweeps a planted stale PostgreSQL container`, `matrix pre-lock guard does not touch a concurrent lane container`, `matrix refuses to start when a recent planted container remains after lock acquisition`, `matrix lock and legacy-process waits fail busy at their bounded deadline`.

## Not checked
The real sign-in; a record with 100,000 clocked records was read but not timed, nor opened in a browser; GitHub's Docker database. The time test needs about 650 MB of the 2,048 MB its database has.

## Test it yourself
`ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/totals-free.test.ts` (1 minute, with the fake docker on the PATH). The figures: `node --import tsx test/performance/linked-records-many.ts` (4 minutes).
