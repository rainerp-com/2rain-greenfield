# EVERY-LINKED-1 — A finished record stays finished, and a line is billed in shares

Status: IN PROGRESS (design, ready to read; written again after the brief's correction of 21:00Z)
CI tier: pending full
Branch `packet/EVERY-LINKED-1` from `packet/BATCH-263` (088454c48). Critical: money (what is billed), who may finish a record, locks. Released from the hold by the owner on 2026-12-23 for this gap only. No permission, role, grant to a person, ledger account, tax rule or dependency. Migration 0281, readers 198 (actions) and one of the pages' family.
Trades: a workshop billing a made-to-order job section by section, a repair shop with a long job, a rental company with a fitting-out before the hire. No industry word is in the code.

## Found first
- `everyIn` stands (FACTS-1 `linkedHereIn`; GREEN-TAG-1 `linesIn` with "Stage" for lines). `noneIn` can be said by ticking the other stages: not built.
- Missing after the action: a task saved one moment after Close leaves a closed job with an open task, also when the two race.
- Money: `BILLING-RULES.md` §3.2 (progress billing with a cap) was designed and read, never built. The Bill button bills a line whole, once. What it bills is already claimed, frozen, fenced, freed by a void, and serialised per record. Shares go into that button, not beside it.

## Part 1: `stays: true` on `linkedHereIn` and `linesIn` (stage of a line), only where the action refuses
- *Closed* is every stage the record can only come to through this action: not reachable from its first stage once the action's end stage is taken out. The compiler works it out: `stays: { stateFieldId, stateIds }`.
- Refused: every write that leaves a live linked record or line outside the wanted stages while its record stands in a closed stage: made, reopened, brought back, linked, a line's answer changed. One check, after the write and in its transaction, in the interpreter's writers, so every route meets it.
- Race: the check reads the record `FOR SHARE`. Closing holds it from its own write to its commit and takes the children `NOWAIT`. Child first: Close sees it or says "Try again". Close first: the child waits, reads Closed, is refused. Closing never waits for a child, so no deadlock.
- A move whose own required step takes the record out again ("Reopen the task also reopens the job") is left alone.
- Offered and compiled only where it can be kept: people's own moves only (`guardableMachineIds`), no server writer makes such records (`directlyWrittenEntityIds`), no customer decides them by a link; also when such a writer is added later.
- The refusal names neither the job nor its stage: the person may not be allowed to read it.

## Part 2: `share` on the Bill button's lines
`lines: { kind: 'relation', …, share: { percentFieldId, depositFieldId? } }`. The line holds the agreed amount (the amount the button bills), **a percent the person types: "bill up to"**, and, if the owner wants, an agreed deposit in the same currency.
- **Up to, not "this much more".** The same press twice then bills nothing the second time, and the last bill takes the exact rest.
- One bill's amount = agreed × percent, to the cent, half a cent up, **less what live bills of this line already charge**. 10,000.00 at 40 % is 4,000.00; at 100 % the next is 6,000.00. 100.00 at 33.33, 66.67 and 100 % is 33.33, 33.34, 33.33.
- The deposit's share by the same sum: 2,000.00 gives 800.00, then 1,200.00.
- **Frozen.** The claim of each bill line stores percent, agreed amount, amount and deposit share as they were at the press (0281, columns on the supplied line, never changed after). "Billed so far" is the sum of live claims, never worked out again from the line.
- **Refused in words:** more than 100 %; a percent below what is billed; an agreed amount changed so that the bills are already more. Raised from 10,000.00 to 12,000.00 at 100 %: the next bill is 8,000.00.
- A draft takes part: a press again before issue re-drafts that one share. A void frees its percent, amount and deposit share, and the next press bills them again.
- **The database refuses, for every caller,** under the line's own lock (0262): live shares of a line above 100 %, or above its agreed amount; a line billed in shares and whole or by what was taken.
- **What the person sees:** on the record, per line: "Billed so far 40 %, CAD 4,000.00. At most 60 % more, CAD 6,000.00. Deposit used 800.00 of 2,000.00." Read under their own rights; else "Not shown to you", never 0. The bill line's text says "40 % (0 to 40 %) of 10,000.00".

**The deposit is taken off by the action that exists.** The money a customer paid ahead is a receipt; "Apply" uses 800.00 of it on the first bill. The press works out and freezes the 800.00; a person applies it. A negative line on the bill is refused by the ledger in three places, and whether a deposit lowers the taxed amount is the owner's (tax). So no new account and no posting without a yes.

**A total over records a button made:** see the end of the record once part 2 stands: `create` buttons may be narrow enough to allow it; if not, what it needs is written down.

**An app without them:** both keys are absent, no byte changes; digests before and after.

## Silent harm, one control each
A closed job gets an open task by each route and in both races; a share billed twice by two people; more than 100 %; the last bill a cent off; a void that frees nothing or too much; the figure on a bill changed later; the deposit's share used twice; a crossed company; a stranger told an amount; an older runtime that bills the line whole.
