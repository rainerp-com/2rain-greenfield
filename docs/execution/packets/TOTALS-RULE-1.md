# TOTALS-RULE-1 — a rule that reads a total, and a limit on what other records may take

Status: BUILT
CI tier: pull request
Branch `packet/TOTALS-RULE-1` on `packet/BATCH-286` 95b47e2644, with `packet/PROVE-1` merged. Critical: every write of a record. Design read: ACCEPT at 9f78ca8ab; its points 1 to 14 are built, 15 is ruled in the brief. Code read: REVISE at 31d7ab2883 (`claude/review-TOTALS-RULE-1-code`); cured below.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The total of linked records (exists), the rules block (widened by one form) and the action rule (widened). Yes, on any record type. No type, page or field is named in code; every test uses made-up types.

**GRANTS: none. MIGRATION: none** (0476 is not used). The new kind of change is closed for staff until it has a review of its own (`STAFF_KINDS_AFTER_OWN_REVIEW`).

## What a company gets
1. **Rules read totals** wherever a rule is asked: create, change, move, a line added, a record a step or button makes, an import, the assistant. Always of the state the act leaves: a rule on an action is asked again after the action's own steps, and reads the total and the record's own fields as they then stand. An action rule may be about a total alone ("Wrong pairs at most 0"). The total of an empty list is 0 for a sum or count, and nothing for the least or the most.
2. **A limit**: "[total of linked records] may not be more than [a field or another total of this record]" (`declareTakenLimit`; set, changed and taken off in Customize, with the company's own sentence). Asked when each of the records that take is made, changed, moved, archived, brought back or linked elsewhere, and when the record they take from is lowered or its dates move.
3. **The refusal** says the company's sentence and what is left: "The pool has no more. Pegs: 20 is left: “Quantity” is 500 and “Drawn” is 480 already." Whoever is not shown that total on the record's own page reads the sentence alone.

## How it holds (`packages/postgres-provider/src/taken-limits.ts`)
- **Where**: around the one statement of each of the five writers. `test/architecture/record-table-writes.test.ts` counts every other statement that writes a record's table and says why no limit can be about it; a new one fails there.
- **What**: refused when the room after the act is below zero AND smaller than before. So a record that is over already may always come down. An empty amount takes nothing until it is filled in; an empty limit is no limit.
- **When**: once, at the end of the act. A list of steps is one act; each row of a file is one, so the wrong row is named and the others are kept.
- **Locks, one order**: the record's own row, then its parents, the records it takes from and the ones that total it without a limit, together: deepest type first, then type, then number, as the lists of steps do. Taken before any value is worked out. What is found out of order is taken at once or not at all. Waiting ends after 4 seconds, or before the statement's own time where that is shorter, with "Somebody else is changing the same record"; a row of a file is then tried again, three times at most. READ COMMITTED is required.
- **A try that is taken back**: what an act noted (locks held, first figures, rules to ask at the end) goes back with its savepoint (`takenSavepoint`), so the next try locks and reads again. `test/architecture/act-savepoints.test.ts` names every place that goes back by hand with its reason; a new one is red.
- **A step that may stay undone** asks the limit before it is kept, by what was there when it began, and is passed over like for any other rule (`takenPart`).
- **Refused in Customize, in words**: a number or a record type an engine writes; a stage that an engine or a customer's answer moves; totals that lead back to their own type; two numbers that cannot be compared; hiding a counted amount from a role. The compiler asks the same, so an engine that is added later is refused, too.

## The two rulings
- **How many records**: a total that a limit reads counts up to 100,000 unless the company stated less; the card says the number. One press took 35 ms at 1,000 counted records, 47 ms at 10,000 and 65 ms at 100,000 (an earlier run: 29, 28 and 62). The number stays when the limit is taken off, and the card says so. One press of a button that makes fifty lines on a record with 100,000 counted ones took 1,135 ms; each line counted all of them again. Counted once a list, it takes 324 ms.
- **Records a button makes** may be totalled and limited: the button uses the ordinary create, in one transaction (`totals-rule-made.test.ts`). For every other question they are still records a server makes. **Not possible**: the platform's own bills and credits, which other writers make; Customize says so. No question for the orchestrator was needed.

## Done when
| Asked for | Proof |
|---|---|
| 500 with 480 taken lets 20 and not 21, also two at once, ten times | `totals-rule.test.ts` |
| a wrong combination stops Accept in words | `totals-rule-ways.test.ts` |
| an empty list is nothing, not an error | same |
| a second company has none of it, also with the very same record number | `totals-rule.test.ts` |
| dates, empty amounts, A to B against B to A | `totals-rule-ways.test.ts` |
| lists of steps, moves at once, links that fill themselves in or are set later | `totals-rule-press.test.ts` |
| rows of a file; who is told; a button; size; clicked in Customize | `totals-rule-import`, `-told`, `-made`, `-size`, `-clicks` |
| what Customize refuses; the form and the assistant agree | `test/unit/declare-taken-limit-customize.test.ts` |

PROVE-1's gap tests are turned round; none is deleted.

## The code read, point by point
| Point | Cure | Red before it |
|---|---|---|
| A: two at once pass the limit after a refused starting value | the notes go back | 520 of 500 saved: "a link that is tried again waits its turn, too" |
| B: a rule of a passed-over step stops the press | the same | "a step that was passed over leaves no rule behind" |
| (a) a step that may stay undone | `takenPart` | "a step that may stay undone is passed over by a limit" |
| (b) own fields at the end | the row is read again | "at the end a rule reads what the action itself wrote" |
| (c) functions of the database | ten are counted, each with its reason | `record-table-writes.test.ts` |
| (d) one lock for all totalled links | `totalledLinks` | "two types with limits at different records never wait in a circle": 3 deadlocks in 3 rounds |
| (e) a busy row of a file | `rowPastOthers`, also a file with steps and its way back | "The check took too long", nothing added |
| (f) three sentences | the card, the form, taking off | unit test |
| (g) times | offers 2,269 to 473 ms on 140 types with 30 totals (none of the large designs of the repository has a total, so they were added); fifty lines above | measured |

Found on the way: a starting value whose record is busy was taken for a refused one, and the save went on without it. Now the save says "somebody else" (no test of its own). A row of a request inside a list (`record_writer_request`) uses the helper as well.

## Controls: the six of the design read and one of the code read
`TOTALS-RULE-1.expected-red.json`: the lock taken away; an empty line counted as "no total"; the record a link leaves not asked; the end of a press not asked; the figures told by the list right alone; the company left out of the total. `totals-rule-notes-go-back` is the one of the code read (run red and restored). The first one stayed green until two moves at the same moment were tested: elsewhere an older lock of totals already helps. The three older controls below were run red and restored as well.

## Older tests and controls that changed
- `fab-gaps-3-s1.test.ts`: a total over records a button makes compiles now (ruling 2b); the refusal is kept for a credit. `H29c` in the handyman list compiles, too. Ten pairs of `part-pairs.json` go together now; the new part `rule.taken` goes with every other.
- Controls that quoted changed lines are pointed at the new ones: `hs2-total-asks-elsewhere`, `fab3-f1-docgen-create-inserts`, `g13-direct-writer-refused`; since the code read one each of STEPS-1, BATCH-262 and LINE-TOTALS-s1 (not run again).
- `company-rule-pins.json` is taken again: Customize and the assistant have one more kind.

## What it does not do
- The page shown before a list of steps names the stages and asks no rule, as before; the press refuses.
- Other row locks of a list of steps keep their own order; there PostgreSQL ends one of two after a second and nothing is saved, as today.
- No warning instead of a refusal, no margin, no column "what is left" on papers. Operation reader 284 and the test shard numbers are to be settled at landing.

## Checks after the code read
- Database, on the cured code: the eight files of this packet, the two of PROVE-1, nineteen with starting values, four of lists of steps, three of file imports and `line-totals-maximum-and-template`: all green.
- Unit: `declare-taken-limit-customize`, `step-list`, `step-edges`, `linked-step-witness`: 28 green. Architecture: the new file, `record-table-writes`, `ci-tiers`, `repository-hygiene`: green but "matrix lock and legacy-process waits fail busy at their bounded deadline", which needs a real Docker.
- Both type checks, eslint and prettier on the changed files, `regen-shared --check`, `check-expected-red`: green. Of the controls only the new one was run. Not run: the whole unit, compiler and integration suites on this tree (they were green before the read), the other database files, the browser suites.

## Test it yourself
1. Customize: make "Pool" with a number "Quantity", and "Draw" with a number "Quantity" and a link to Pool.
2. On Pool add the total "Drawn": the sum of Quantity of its draws. Then "A limit on what is taken": Drawn, at most Quantity, with your own sentence. Save.
3. Make a pool of 500 and a draw of 480. A draw of 21 is refused and says that 20 is left; one of 20 is saved.
4. Lower the pool to 490: refused.
