# TOTALS-RULE-1 — a rule that reads a total, and a limit on what other records may take

Status: BUILT
CI tier: pull request
Branch `packet/TOTALS-RULE-1` on `packet/BATCH-286` 5402467863, with `packet/PROVE-1` merged. Critical: every write of a record. Design read: ACCEPT at 9f78ca8ab (`claude/review-TOTALS-RULE-1-design`); its points 1 to 14 are built, 15 is ruled in the brief.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The total of linked records (exists), the rules block (widened by one form) and the action rule (widened). Yes, on any record type. No type, page or field is named in code; every test uses made-up types.

**GRANTS: none. MIGRATION: none** (0476 is not used). The new kind of change is closed for staff until it has a review of its own (`STAFF_KINDS_AFTER_OWN_REVIEW`).

## What a company gets
1. **Rules read totals** wherever a rule is asked: create, change, move, a line added, a record a step or button makes, an import, the assistant. Always of the state the act leaves: a rule on an action is asked again after the action's own steps. An action rule may be about a total alone ("Wrong pairs at most 0"). The total of an empty list is 0 for a sum or count, and nothing for the least or the most.
2. **A limit**: "[total of linked records] may not be more than [a field or another total of this record]" (`declareTakenLimit`; set, changed and taken off in Customize, with the company's own sentence). Asked when each of the records that take is made, changed, moved, archived, brought back or linked elsewhere, and when the record they take from is lowered or its dates move.
3. **The refusal** says the company's sentence and what is left: "The pool has no more. Pegs: 20 is left: “Quantity” is 500 and “Drawn” is 480 already." Whoever is not shown that total on the record's own page reads the sentence alone.

## How it holds (`packages/postgres-provider/src/taken-limits.ts`)
- **Where**: around the one statement of each of the five writers. `test/architecture/record-table-writes.test.ts` counts every other statement that writes a record's table and says why no limit can be about it; a new one fails there.
- **What**: refused when the room after the act is below zero AND smaller than before. So a record that is over already may always come down. An empty amount takes nothing until it is filled in; an empty limit is no limit.
- **When**: once, at the end of the act. A list of steps is one act; each row of a file is one, so the wrong row is named and the others are kept.
- **Locks, one order**: the record's own row, then its parents and the records it takes from together: deepest type first, then type, then number, as the lists of steps do. Taken before any value is worked out. What is found out of order is taken at once or not at all. Waiting ends after 4 seconds with "Somebody else is changing the same record". READ COMMITTED is required.
- **Refused in Customize, in words**: a number or a record type an engine writes; a stage that an engine or a customer's answer moves; totals that lead back to their own type; two numbers that cannot be compared; hiding a counted amount from a role. The compiler asks the same, so an engine that is added later is refused, too.

## The two rulings
- **How many records**: a total that a limit reads counts up to 100,000 unless the company stated less; the card says the number. One press took 35 ms at 1,000 counted records, 47 ms at 10,000 and 65 ms at 100,000 (an earlier run: 29, 28 and 62). The number stays when the limit is taken off.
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

PROVE-1's gap tests (`prove-1-frame-order`, `prove-1-made-to-size`) are turned round; none is deleted.

## Controls: the six of the design read, each run red and restored
`TOTALS-RULE-1.expected-red.json`: the lock taken away; an empty line counted as "no total"; the record a link leaves not asked; the end of a press not asked; the figures told by the list right alone; the company left out of the total. The first one stayed green until two moves at the same moment were tested: elsewhere an older lock of totals already helps. The three older controls below were run red and restored as well.

## Older tests and controls that changed
- `fab-gaps-3-s1.test.ts`: a total over records a button makes compiles now (ruling 2b); the refusal is kept for a credit. `H29c` in the handyman list compiles, too. Ten pairs of `part-pairs.json` go together now; the new part `rule.taken` goes with every other.
- Controls that quoted changed lines are pointed at the new ones: `hs2-total-asks-elsewhere`, `fab3-f1-docgen-create-inserts`, `g13-direct-writer-refused`.
- `company-rule-pins.json` is taken again: Customize and the assistant have one more kind.

## What it does not do
- The page shown before a list of steps names the stages and asks no rule, as before; the press refuses.
- Other row locks of a list of steps keep their own order; there PostgreSQL ends one of two after a second and nothing is saved, as today.
- No warning instead of a refusal, no margin, no column "what is left" on papers.
- Operation reader 284 and the test shard numbers are to be settled at landing.

## Checks on the last tree
- Database: the eight files of this packet and `prove-1-frame-order`, all green; 58 older files that these writers touch, all green. The main case of `prove-1-made-to-size` is among them.
- Unit, whole (635 files): 8,518 passed, 17 failed. It ran while the last parts were written, so it is not one run of one tree. Every failed file was cured or run again alone and is green, except one: `unit-parts` ("a time of its own") lists 12 older files of batch 286; that branch has their times since 5078d8312, and with them it is green.
- Compiler 246 and 2 more alone on a quiet machine; integration 503; both type checks, eslint, prettier, shared values, the control check: green.
- Architecture: 513 passed, 6 could not run in this sandbox. They need a real Docker: "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "matrix pre-lock guard does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition", "matrix lock and legacy-process waits fail busy at their bounded deadline"; or a user who is not root: "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease".
- Not run: the other database files, the browser suites. `packet/BATCH-286` went on after 5402467863; those commits are not merged here.

## Test it yourself
1. Customize: make "Pool" with a number "Quantity", and "Draw" with a number "Quantity" and a link to Pool.
2. On Pool add the total "Drawn": the sum of Quantity of its draws. Then "A limit on what is taken": Drawn, at most Quantity, with your own sentence. Save.
3. Make a pool of 500 and a draw of 480. A draw of 21 is refused and says that 20 is left; one of 20 is saved.
4. Lower the pool to 490: refused.
