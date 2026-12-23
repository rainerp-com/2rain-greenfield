Verdict: ACCEPT
658869c283d697f3e9048043d82696628be1251f

Code review, round 1. Base: origin/packet/BATCH-263 (088454c48). Read only: nothing was run. Since "code final" (ca4a03edc) the
product changed in one comment only (packages/canonical-model/src/linked-step.ts); code, controls and record were read at the SHA above.

## Is it a safe base for the trial?
**For the press: yes.** A unit out of stock at its cost and an issued invoice, in one company, are both posted or neither.
**For Undo in one press: no, and nothing says so.** Void of an invoice and the put-back of a slip are mirrors (`original_entry` is set), and
`ledger_entry_planned` answers false for every mirror (0272, `original IS NULL`). Without a plan the second mirror is refused by the old guard.
Rule 6 of LOST-UNIT-1 ("Undo puts everything back") needs both mirrors. If Undo is one press, both lanes will hit `ledger.oneEntryPerTransaction`
and each will widen the posting kernel for itself: the same risky change twice, counted as defects of the trial.
Rule this BEFORE the lanes start. Either Undo is two presses, or one shared packet first adds the two mirrors to the plan with their locks: the
customer's key, the invoice, recognition rows, supplied rows and origin keys for the void; the original slip, items and period for the put-back.
E6 proves only that each half is undone alone.

## Blocking defects
None found.

## The seven ruled changes
1. Rows a step only names: in the code. `namedRecords` locks customers and links FOR SHARE with the list's records; named items go into the plan.
2. One company: in the code, `ledger.planOneCompany`. Only a caller of the platform can meet it; it has no sentence for a person yet.
3. Lines read again under the locks: in the code (`itemsTaken`), item and place, by a try-lock that never waits.
4. Table of callers: in the record now, with void, card page, held release, part return, commit check and origin keys.
5. An invoice that bills what was taken: refused in the kernel from the stored row, with a control.
6. Lock strengths stated; debit side checked; an uncovered entry in a planned transaction is refused also after the marker was cleared.
7. Entries counted, not steps: in the code, decided in the database. ONE PART IS MISSING, see note 1.

## What can silently go wrong: what I checked
- `ledger_write_entry` is 0210's body; the only differences are one variable and the tripwire. Grants, search_path and REVOKE are kept.
- One entry lost: every failure after the plan leaves the transaction. "Go on without it" is allowed for moves only, never for a posting step.
- Posted twice: the same key at once and again gives two entries, not four (E2). One document, one entry is untouched.
- Out of balance: each entry has its own check; the second one has a control.
- Counter before the locks: a plan after an entry, or a second wider plan, is refused. Asked again for the same or less, it does nothing.
- Plan differs from what is done: the writer compares with stored movements and the stored number, not with what the caller said.
- "Try again": 55P03 and 40P01 become `tryAgain` for the whole list, and nothing stays (E3.w, E3.s, E5).
- Month closed between the two: not possible, the books row is held alone from the plan to commit. A closed month refuses the invoice and takes
  the slip with it. A slip whose account is missing is held and the invoice stands, as by the two buttons (E7).
- Older release or older program: the new writer without a plan behaves as before; an older program never plans and is refused as before.
- The old guard stands for everybody without a plan. The intercompany pair writes no plan and keeps its exception.
- Enrolment of stock takes period, books, then its key: the same order as the plan. A tenant-wide key taken by every stock movement (0020) comes
  after the plan, but its holder already has its own period row, so I found no circle.

## Notes, not blocking
1. Ruling 7 kept Customize's warning for an action whose record has its own posting rule. An action with such a rule AND a slip AND an invoice was
   warned about at the base (two posting steps) and is not any more: `entriesClash` looks only at the steps. The press refuses it each time, in
   words. The record says "as before", which is not right for this case. Smallest fix: warn also when the action's own rule posts.
2. "Waits for nobody" is too strong in three texts (guarantees, entry-plan.ts, record). A list that bills onto an EXISTING draft locks that draft
   after the plan: B5 expects the database to end one of the two. It also waits for the tenant-wide movement key. Nothing wrong is posted.
   Say it, or lock the existing draft with the records. The probe E3.p uses a fresh job and looks only at `north_star_module` rows.
3. For LOST-UNIT-1 the header of entry-plan.ts should also say: Issue locks the source records of every line already on the draft. An operation
   that puts rent on it must lock those before it plans.
4. The check "an entry was written though the marker was cleared" compares `xmin` with the top transaction. An entry written inside a savepoint
   carries another number and is not seen. It needs a cleared marker as well, which no product path leaves behind.
5. While a two-entry list or its REVIEW runs, nobody else posts in that company. The record says so openly. Ruling 7 can be read as forbidding it
   for a review; the coordinator should say which was meant.
6. surface-runtime.ts: `openItem.unavailable` after the yes also means "you may no longer see this". That person now reads "somebody else may
   have issued it". No right is given; "may" keeps it true.
7. `ledger_entry_plans` keeps one row for each planned press for ever. Harmless; nothing cleans it.
8. The record says "gates green" while its Gates section is still `@@GATES@@`. Fill it in before the join.

## Controls
All mutated texts occur exactly once at this head, and the older controls that moved from 0210 to 0272 keep their mutation; the tripwire control
of ACCOUNTING-1 follows its new wording and still removes the same guard. Every kill is named. By reading they are genuine, with these gaps:
- `named-records-left-out` proves the customer only. In the fixture the place is on the job's header, so the "named" item is already among the
  slip's lines. Dropping `...namedItems` from the plan would leave every test green. Wanted: a follow-up naming an item that is on no slip line.
- The period row has a control for "left out" but none for its strength, as the item row has.
- No control for the four-second limit (E3.w tests it), nor for counting entries ("a plan for one entry is no plan" tests it).
- STEPS-2's `step-number-series-first` moved into the migration. The other path, `lockIssueNumbers` for a list with one entry, has no control now.

## Join notes
- 0272 is also taken by packet/PAUSE-RENT-1 (0272_booking_down_time.sql). Renumbering touches the guarantees and about
  fifteen evidence files that name the 0272 file.
- Counters: controls 1831, tables 331, schema snapshot, shards in ci.yml.
- Any later packet that restates `ledger_write_entry` must start from 0272, not 0210.

## Not verified
No test, control or gate was run by me; I did not see a finished CI run of this head. The controls count 1831 was not recounted. A transfer by
quantity against a list is not raced by any test (the record says so). I did not open the hidden examples of the trial.
