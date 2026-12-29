# TOTALS-FREE-1 — a total never stops somebody from saving a linked record

Status: DESIGN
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

## What changes
1. A save counts only **lines** (`parentScopedChild`). A linked record is never counted and never refused. The lock on its record stays, so a rule still reads a settled total.
2. The lines of a document keep their bound and their words.
3. The database adds up, as today. A kept sum would be a second truth to repair, for a decision that costs 0.05 s at 100,000 records: not built.
4. A sum keeps the room its design pinned: 18 digits before the point for the narrowest field a company can add up, 20 for its own numbers and money. That is no limit of use; Customize says it where the total is approved.
5. Clocked time over linked records is added over up to 100,000 records, the most its database function takes; past that the figure says "Too large to show here". That one limit is named in Customize, where the total is approved.
6. No byte of a design changes: the runtime decides by the kind of the link.
