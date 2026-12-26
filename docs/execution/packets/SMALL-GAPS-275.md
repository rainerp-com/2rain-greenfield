# SMALL-GAPS-275 — A second number at an action, a list to bill, two links compared, a customer still there

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SMALL-GAPS-275` from `packet/BATCH-274` 2d55460ef. PROOF-2 list: HIRE S41 and S43, MAKE 29, REPAIR S5 and S7. No question for the owner. No new right, role, ledger role, account or tax rule. All names and amounts are invented.

## What a company can do now
**1. A second number, given by an action (S41).** The form "Number by itself" also asks: at the first save, or at the actions you tick. A hire is Q-1 when it is made and C-1 when it is agreed; back to a quote it keeps C-1; agreed again it gets C-2. Twelve people at once get twelve numbers. A workshop's job gets its approval number at "Approve" or "Approve by phone", also when a visit's own action approves it. Nobody types it, an archived record keeps it, each company counts for itself.
Refused in words: an action the system or a customer's answer on a link makes, two numbers with the same letters, a field that must be filled in, and "get one in order" for old records.
**2. Ready to bill (MAKE 29).** For a button that bills lines, whole or in shares, the owner ticks the stages that mean done. The list gets a page "Ready to bill": customer, the amount still to bill, done since when, the first one done on top. A draft invoice counts as billed. Billed in full or opened again: off the page.
**Hours ahead of the plan** needed no new part: the forms for totals work out "percent of hours less percent of tasks", and a colour rule of the list carries the company's own share. One thing was missing and is added: a colour rule may read a total that the list shows. At 20 points: 40 % of the hours with 20 % of the tasks is not marked, 50 % is.
**3. Two links agree (S5, S7).** A rule on an action: "the Customer (Party) of its Machine (Machines) is its own Customer", and with one tick also at every save. A job for ourselves (no customer) and a job without a machine pass.
**4. The linked record is still active (S43).** A rule on an action, asked through the link: not archived and not merged away, and if the owner wants it a line with given answers (the customer still has an active Customer role).

## Doors of part 3
Every writer of a record passes one place (`requireStays`), so page, assistant, file and another record's button are refused alike; the page's operation and the button are run on PostgreSQL. A file for own types brings fields only and no links yet, and a saved record's link cannot be changed by an edit: neither can bring a difference today. Merging two customers is refused while anything open names the duplicate; afterwards the old name counts as the one that stays. **Not refused, on purpose:** a machine that is sold (its customer changes) keeps its old jobs; they can still be corrected, and their next guarded action says who is who. Bringing an archived record back is not refused either: it would leave no way out.

## Who sees what
- Ready to bill: who may read the record, its lines and that kind of invoice. Otherwise one sentence, with no amount and no number of records. Customize already refuses to hide a price that a button bills, and to keep a role to its own records of such a type.
- A refused save names no record; a refused action names the linked records only to who may read them.
- Real sign-in: all four stay closed until their own review, in the worker and in SQL (0327 states `staff_member_closed_part` and `staff_part_waits` whole from 0325). Without the second one a set with only the ready list would have been let in as "a document".
- Undo: tick no stage, take the number off (numbers stay), or remove the rule. Stored records do not depend on them.

## What stages mean (rule J)
No stage is read by its place or mark. The number is given by the named actions, not by reaching a stage: "Reopen" leads to Agreed too and gives none. Ready is only what the owner ticked. All test designs have stages without marks.

## Locks
The linked record is read FOR SHARE after the record's own row. The series of a number is taken before any row, also for steps of other records (`step-locks.ts`), as ADR-0094 point 9 asks.

## Customer B
Release bytes unchanged. Four pins of the words moved; both texts compared line by line, and the untouched base gives the old pins. New, all offers: the actions a number can wait for, the link that can be asked about, "readyToBill", "linkedActive" and "linksAgree" for the assistant. One sentence went because it is no longer true: that a number cannot be given at a later stage.

## Gates
- PostgreSQL, each file on its own, all green: links-agree 9, move-number 7, ready-lines 6, small-gaps-clicks 1 (all four parts set up in a browser, put live and used), proof2-make-contract 25, staff-finished-goods-closed 1; neighbours own-numbering-ways 10, record-stays 12, proof2-repair-records.
- Architecture, compiler, integration, agent and unit files: every file was run once, in three runs, because the first met a time limit and the machine was started again in the second. What was red through this lane is repaired and green. The compile limits that failed under load pass alone; the combined design compiles in 46 s against 60 s on the base.
- Nine tests stay red, on the untouched base too: `new-change-kind` 1; `test-lock-observability` 4, `dependency-boundaries` 3 and `repository-hygiene` 1, of which all but one need real Docker or a user that is not root.
- Typecheck, eslint and prettier on touched files, boundaries, app-release, database snapshot (327 migrations), compile budget 7 of 7, `regen-shared --check`: green.
- Controls: 3 of this lane, red and restored: the ready list and the linked rules closed in SQL, and no amount without the right to the bills. Older ones: 14 on the two SQL functions point to 0327, 4 have new text (CLOCK-FIX-1, CREDIT-LIMIT-2, BOM-1, EVERY-LINKED-1); all 18 red and restored. `validate` over all 7,761: OK.

## Not verified, and limits
- The full CI; anything that needs real Docker or a user that is not root.
- The assistant's live conversation and a file import are not run for these rules; both write through the same place.
- The check of a new release fills every link of its made-up records with a record of its own, so the save rule is not asked of those, as a company's calculations are not. Found by clicking: without it no design with this rule could go live.
- Part 3 at every save comes with a rule on an action, so a type without stages cannot have it. A rule that only warns cannot ask at a save.
- An opened record's own first action takes its series after the row; two such at once could in rare cases be tried again by the database.
- "Ready to bill" looks at 25 records a page and works each out; speed is not measured. Clocked time has no amount there and is not offered.
- A colour rule does not read a total in a currency that each record stores.
- The assistant drafts each part by its listed choices; that is proved on its draft functions, not by a model.

## Filed
- `new-change-kind.test.ts` is red on the base: its script no longer finds two places it adds to.
- `declare-result-mark-customize.test.ts` (base) reaches a database helper while its unit suite takes the shared lock: `test-lock-observability` names it, red on the base too.

## Test it yourself
1. Customize, "Number by itself" on a type with stages: letters C, first number 0001, a new field "Contract number", tick the action Agree. Agree a record: C-0001. Take it back and agree again: C-0002.
2. Customize, "Ready to bill": tick Done. Finish a job with a priced line, open the list, press "Ready to bill": the job, its customer and the amount. Bill it: it is gone.
3. Customize, rules on an action, "the Customer of its Machine is its own Customer", tick "Also refuse to save". Make a job for another customer with that machine: refused, nothing saved.
4. The rule "its Customer is still active" with Customer and Active. Set the role to Inactive and press Agree: refused, with the reason.

## For the joiner
- Migration 0327, readers 240, 241, 242, shards: provisional. Fourteen older controls on the two SQL functions point to 0327 now.
- `surface-presentation.ts`, `step-locks.ts` and `module-runtime-interpreter.ts` are shared with other lanes.
