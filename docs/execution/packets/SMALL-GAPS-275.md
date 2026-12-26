# SMALL-GAPS-275 — A second number at an action, a list to bill, two links compared, a customer still there

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51950247267
Branch `packet/SMALL-GAPS-275` from `packet/BATCH-274` 2d55460ef. PROOF-2 list: HIRE S41 and S43, MAKE 29, REPAIR S5 and S7. No question for the owner. No new right, role, ledger role, account or tax rule. All names and amounts are invented. Code review ACCEPT at `21006a67c`; joined in BATCH-275: migration 0332 (0327 in the lane), page reader 242, operation readers 243 and 244.

## What a company can do now
**1. A second number, given by an action (S41).** The form "Number by itself" also asks: at the first save, or at the actions you tick. A hire is Q-1 when it is made and C-1 when it is agreed; back to a quote it keeps C-1; agreed again it gets C-2. Twelve people at once get twelve numbers. The series also knows a number that was written over after its letters changed: letters or a release that go back never give it again. A workshop's job gets its approval number at "Approve" or "Approve by phone", also when a visit's own action approves it. Nobody types it, an archived record keeps it, each company counts for itself.
Refused in words: an action the system or a customer's answer on a link makes, two numbers with the same letters, a field that must be filled in, and "get one in order" for old records.
**2. Ready to bill (MAKE 29).** For a button that bills lines, whole or in shares, the owner ticks the stages that mean done. The list gets a page "Ready to bill": customer, the amount still to bill, done since when, the first one done on top. A draft invoice counts as billed. Billed in full or opened again: off the page, and new work is found behind any amount of billed work.
**Hours ahead of the plan** needed no new part: the forms for totals work out "percent of hours less percent of tasks", and a colour rule of the list carries the company's own share. One thing was missing and is added: a colour rule may read a total that the list shows. At 20 points: 40 % of the hours with 20 % of the tasks is not marked, 50 % is.
**3. Two links agree (S5, S7).** A rule on an action: "the Customer (Party) of its Machine (Machines) is its own Customer", and with one tick also at every save. A job for ourselves (no customer) and a job without a machine pass.
**4. The linked record is still active (S43).** A rule on an action, asked through the link: not archived and not merged away, and if the owner wants it a line with given answers (the customer still has an active Customer role). Record and line are both held until the action is over.

## Doors of part 3
Every writer of a record passes one place (`requireStays`), so page, assistant, file and another record's button are refused alike; the page's operation and the button are run on PostgreSQL. A file for own types brings fields only and no links yet, and a saved record's link cannot be changed by an edit: neither can bring a difference today. Merging two customers is refused while anything open names the duplicate; afterwards the old name counts as the one that stays. **Not refused, on purpose:** a machine that is sold (its customer changes) keeps its old jobs; they can still be corrected, and their next guarded action says who is who. Bringing an archived record back is not refused either: it would leave no way out.

## Who sees what
- Ready to bill: who may read the record, its lines and that kind of invoice. Otherwise one sentence, with no amount and no number of records. Customize already refuses to hide a price that a button bills, and to keep a role to its own records of such a type.
- A refused save names no record; a refused action names the linked records only to who may read them.
- Real sign-in: all four stay closed until their own review, in the worker and in SQL (0332 states `staff_member_closed_part` and `staff_part_waits` whole from 0329). Without the second one a set with only the ready list would have been let in as "a document".
- Undo: tick no stage, take the number off (numbers stay), or remove the rule. Stored records do not depend on them.

## What stages mean (rule J)
No stage is read by its place or mark. The number is given by the named actions, not by reaching a stage: "Reopen" leads to Agreed too and gives none. Ready is only what the owner ticked. All test designs have stages without marks.

## Locks
The linked record, and then the line that keeps it active, are read FOR SHARE after the record's own row. The series of a number is taken before any row, also for steps of other records (`step-locks.ts`), as ADR-0094 point 9 asks.

## Customer B
Release bytes unchanged. Four pins of the words moved; both texts compared line by line, and the untouched base gives the old pins. New, all offers: the actions a number can wait for, the link that can be asked about, "readyToBill", "linkedActive" and "linksAgree" for the assistant. One sentence went because it is no longer true: that a number cannot be given at a later stage.

## Gates
- PostgreSQL, each file on its own, all green: links-agree 9, move-number 7, ready-lines 6, small-gaps-clicks 1 (all four parts set up in a browser, put live and used), proof2-make-contract 25, staff-finished-goods-closed 1; neighbours own-numbering-ways 10, record-stays 12, proof2-repair-records.
- Architecture, compiler, integration, agent and unit files: every file was run once, in three runs, because the first met a time limit and the machine was started again in the second. What was red through this lane is repaired and green. The compile limits that failed under load pass alone; the combined design compiles in 46 s against 60 s on the base.
- Nine tests stay red, on the untouched base too: `new-change-kind` 1; `test-lock-observability` 4, `dependency-boundaries` 3 and `repository-hygiene` 1, of which all but one need real Docker or a user that is not root.
- Typecheck, eslint and prettier on touched files, boundaries, app-release, database snapshot (327 migrations), compile budget 7 of 7, `regen-shared --check`: green.
- Controls: 3 of this lane, red and restored: the ready list and the linked rules closed in SQL, and no amount without the right to the bills. Older ones: 14 on the two SQL functions point to 0332, 4 have new text (CLOCK-FIX-1, CREDIT-LIMIT-2, BOM-1, EVERY-LINKED-1); all 18 red and restored. `validate` over all 7,761: OK.

## Review of e0a5cf328: REVISE, one blocking point and three filed ones, all done
Each was red first on PostgreSQL. No new control: none is in the five areas.
1. **New work behind billed work** (blocking): the page looks on until it has 25 open records or has worked out 200, and the next page starts after the last record looked at. Test: 26 billed before one unbilled, then a second page. One statement was compiled anew by the database for each record; that is off now (51 records: 16 s before, 0.8 s after).
2. **A number given twice**: C-2 was given again after the letters, or the release, went back. Now C-3, and a change that starts at C-2 is refused with the number to start at. New file `move-number-letters` (shard 599, provisional).
3. **Still active, with a line**: that line is held too; a role that ends at the same moment refuses the action.
4. **An empty later page** says that there may be some on earlier pages.
- Gates of this round: `ready-lines` 7, `move-number-letters` 5, `links-agree` 10, `move-number` 7, `own-numbering` 9, `-ways` 10, `-edges` 6, `-guards` 7, `-large` 4, `-typed` 5: green (counts with the file's own test). Typecheck, boundaries, app-release, prettier, eslint on touched files, `regen-shared --check`, `validate` over 7,761 controls: green.
- Billing neighbours on PostgreSQL, green: `bill-stages` 23, `taken-stages` 2, `billed-shares` 14, `billed-charge` 11, `merge-owed` 6, `proof2-make-contract` 25, `small-gaps-clicks` 1, `staff-finished-goods-closed` 1.
- Wide lists, passed of run: unit 6,613 of 6,616, walkthroughs 511 of 511, compile budget 5 of 5, compiler 239 of 240 (1 skipped), integration 480 of 482 (2 skipped), agent 110 of 110, architecture 446 of 455. Of the 12 red: 9 are the known ones under Gates; 3 are green now, each file run again: the list of who reads the change history (the new reader has its own check), a test that wants a clean tree (this record was not committed yet), and an older control, next line.
- Repaired control, red and restored: `clock-fix-credit-waits-in-sql` (permissions) still pointed to 0325, replaced by this lane's 0327 (0332 in batch 275); it was red at e0a5cf328 already and that record missed it. `sg275-ready-list-without-the-right` was run red and restored again.
- **Verdict: ACCEPT at 21006a67c.** After it only that control and this record changed.

## Not verified, and limits
- The full CI; anything that needs real Docker or a user that is not root.
- The assistant's live conversation and a file import are not run for these rules; both write through the same place.
- The check of a new release fills every link of its made-up records with a record of its own, so the save rule is not asked of those, as a company's calculations are not. Found by clicking: without it no design with this rule could go live.
- Part 3 at every save comes with a rule on an action, so a type without stages cannot have it. A rule that only warns cannot ask at a save.
- An opened record's own first action takes its series after the row; two such at once could in rare cases be tried again by the database.
- "Ready to bill" shows 25 records a page and works out at most 200 to find them (about 15 ms each here, so 3 s); "Look at the next ones" goes on where that ended. With 1,000 billed jobs before three new ones that is five presses, and the page says each time that it found none. Each view still reads the change history of every record in the ticked stages. Clocked time has no amount there and is not offered.
- A number is known again from the record that lost it, while that record carries a number with other letters. When the number was taken off and a person typed something else over it, it can be given again, as the approver reads; asked for each new number, the look back takes 0.1 s with 10,000 such records.
- A colour rule does not read a total in a currency that each record stores.
- The assistant drafts each part by its listed choices; that is proved on its draft functions, not by a model.

## Filed
- Review: leaving out fully billed records in SQL would spare the empty pages of "Ready to bill"; the lasting cure.
- Review: a number typed at a record's first save and replaced later counts as given, so a series can skip up; the comment at `writtenOver` says otherwise.
- Review: the action holds the linked record, then its line; an edit of a line with totals on its record goes the other way round. The database stops one of the two and an ordinary press is tried again.
- `new-change-kind.test.ts` is red on the base: its script no longer finds two places it adds to.
- `declare-result-mark-customize.test.ts` (base) reaches a database helper while its unit suite takes the shared lock: `test-lock-observability` names it, red on the base too.

## Test it yourself
1. Customize, "Number by itself" on a type with stages: letters C, first number 0001, a new field "Contract number", tick the action Agree. Agree a record: C-0001. Take it back and agree again: C-0002.
2. Customize, "Ready to bill": tick Done. Finish a job with a priced line, open the list, press "Ready to bill": the job, its customer and the amount. Bill it: it is gone.
3. Customize, rules on an action, "the Customer of its Machine is its own Customer", tick "Also refuse to save". Make a job for another customer with that machine: refused, nothing saved.
4. The rule "its Customer is still active" with Customer and Active. Set the role to Inactive and press Agree: refused, with the reason.

## For the joiner
- Migration 0332, readers 242 (pages), 243 and 244 (operations); shards are packed by the batch. Fourteen older controls on the two SQL functions point to 0332 now.
- `surface-presentation.ts`, `step-locks.ts` and `module-runtime-interpreter.ts` are shared with other lanes.
