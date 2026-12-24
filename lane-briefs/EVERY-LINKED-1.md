# EVERY-LINKED-1: a step that waits until every linked record is done
YOUR ID: EVERY-LINKED-1
Important (guards of actions). THE GAP: slice S2 of docs/design-notes/CROSS-RECORD-RULES.md (`everyIn`, `noneIn`) was designed and read but never built; a rule over the count is refused too. Read that note, packet CROSS-RECORD-RULES-S1, FACTS-1 and the "still open" count of packet BATCH-263; build S2 as designed, on the facts that exist now.
WANTED: a job cannot be closed while a task on it is open; the refusal names the first open task and says how many more there are (only what the person may read, by the note's own sentence otherwise). Tasks as linked records and as lines. No task at all does not block, and the form says so. "No open defect" the same way round. The question is asked under the record's lock in the same commit: a task added or reopened at the same moment is either seen, or refused to be added to a closed job; never a closed job with an open task by a race.
Also from the same gap list, if they are the same code and small: a total or a stored value over linked records that the record's own button made (now refused), so that a phase can show "percent billed so far". If it is not small, write down what it needs and leave it.

FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/EVERY-LINKED-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(EVERY-LINKED-1): design, ready to read`; go on building, a reader answers on claude/review-EVERY-LINKED-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(EVERY-LINKED-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration 0281 only if needed; reader 198 only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(EVERY-LINKED-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

CORRECTION (21:00Z): most of `everyIn` is already in batch 263: the condition `linkedHereIn` of FACTS-1 ("every record that links here is in one of the chosen stages"), `linesIn`, and the counts. Do not build it twice. YOUR JOB IS NOW, in this order:
1. Prove on PostgreSQL that a job cannot close while a linked task is open (names, race, unreadable tasks, no tasks at all), by clicking and by the assistant's draft. Build only what is really missing: "no record in this stage" (no open defect), if `linkedHereIn` with the other stages cannot say it.
2. THE MAIN PART: a count or a total over records that the record's OWN button made is refused today, and a worked-out figure cannot be kept at the moment of a press. Wanted, own numbers: a phase agreed at 10,000.00; the first press bills 40 % (4,000.00); the phase shows "billed so far 40 %, 4,000.00"; the next press offers at most 60 %; a deposit of 2,000.00 is taken off in step (800.00 on the first bill, 1,200.00 on the second); voiding the first bill gives its share back. The figure used is frozen on the bill it made. Critical: money; two people at once, the same press twice, exact cents on the last bill.

## Rulings on the design read (21:15Z)
Migration numbers: take the next free number after the ones on your base, without a gap; the join renumbers. The design read is on claude/review-EVERY-LINKED-1 (line 1 says REVISE only because the script knows no other word: it is GO). Every numbered change there is to be built, plus:
- ORDER: MANY-MAKERS-1 and BILLED-CHARGE-1 join before you (docgen-bill.ts, the guard on billed lines). Merge packet/BILLED-CHARGE-1 now and packet/MANY-MAKERS-1 as soon as its code is final. If you wait for one of them, build the parts that do not touch those files first.
- Changes 1 to 4 are the packet: a second and third bill of the same line must be possible, what is not yet billed must stay visible as not billed (own example: 4,000.00 of 10,000.00 billed leaves 6,000.00 to bill, never "nothing left"), never more than 100 % over all buttons and invoice types, a lowered amount or a credit note never gives a negative or lost step.
- The percent of each bill is a figure of the BILL's own line, frozen there; do not edit the source line that an issued invoice stands on.
- The deposit: only money really applied may read "Deposit used". Taking it off stays a person's second yes, said on the page.

## From the code review of BILLED-CHARGE-1 (21:25Z), yours to build
- `requireNotInvoiced` stops your second bill: judge by field with the new `changedOf`, leaving the percent out; `changedOf` must not answer "nothing changed" for a line table without its own company column; name EVERY issued invoice of a line, not one.
- "Bill lines" WITHOUT a lock: after Issue a line can be archived, typed again and billed twice. Close it for every design, old and new: a line that stands on an issued invoice can not be archived or changed in what was billed, whether the owner asked for a lock or not; in words that name the invoice. A voided invoice frees it, as today.

## RULING after code review round 1 (REVISE at a5b790f53), 24 December
Read the whole review: origin/claude/review-EVERY-LINKED-1.
B1. "Applied so far" as deposit counts only money really applied (payments, deposits), never a credit note; a credit is named as a credit. The 4,000.00 bill with an 800.00 deposit part, a 1,000.00 credit and no payment says 0.00 of the deposit is taken off. The money test checks the sentence.
B2. The rest of a line goes to the same customer in the same currency as what is already billed. Both the press and the database rule refuse otherwise, in words that name the earlier invoice; a voided earlier bill frees it. Tests for currency and for customer, and a control on each side.
S1 to S5 as the review says, in the same round. A control or test reaches the database caps (`openItem.supplyOverAgreed`). Answer in the record whether merging two jobs can put an open task on a closed job; if it can, refuse it in words. Fill in the CONTROLS results.
`priced-supply` is red since MANY-MAKERS-1 by your record: say in the record exactly which test and which sentence, and what cures it. Push that finding first, as docs(EVERY-LINKED-1): priced-supply; batch 264 is joining MANY-MAKERS-1 now.
Push fix(EVERY-LINKED-1): round 1, code final.

## Round 1 is ACCEPTED (e2ea0d9b9; 3a7695b46 read too), 24 December. To finish, tests, words and record only:
1. The control `el-above-the-caps`: its replacement ends in `END $$;`; the harness turns `$$` into `$` and breaks the SQL. Leave that text out of the replacement or double the signs, and see it red for its own sentence.
2. The record: real results where it says CONTROLS, the answer about merging two jobs, the test counts of now.
3. After a customer merge and a void the press says "set the customer back": say to set the customer the record has now.
Then docs(EVERY-LINKED-1): record BUILT, and you are done.
