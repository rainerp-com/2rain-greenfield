# JOB-MARK-1 — A cost keeps its job: over months, and when part of the goods comes back

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
Branch `packet/JOB-MARK-1` from `packet/BATCH-270` b07ff7aaa. Critical: money, one migration (0319, the join renumbers). "Job" is any record type a company marks as one that collects costs: a repair, a hire, an installation. No trade word is in the code.

## What a person gets
1. **A bill or invoice line that names a job and runs over months can be issued.** It was refused at Issue with the bare code `openItemPost.costObjectRole`. 1,200.00 for 12 months on job J: 1,200.00 waits in Prepaid without a job, 100.00 a month is booked on J, after a year J holds 1,200.00. The review says "booked as a cost on Record … in 12 monthly shares"; the run's review reads "6000 Expenses, for Repair 17: 100.00".
2. **The undo takes the job with it** (two months 200.00, one undone: 100.00 on J and 1,100.00 waiting). **An early end** books each job's rest once: 1,200.00 on J, 600.00 on K, 60.00 on none, one entry of 1,860.00.
3. **Part of the goods comes back from an archived job.** 10 parts at 40.00 on a job, the job archived, 4 come back: 400.00 becomes 240.00; then the other 6: 0.00. It was refused, while a whole return went through.
4. **Income too:** 900.00 over January to March by days, 310.00, 280.00, 310.00, all on the job. An invoice voided later leaves nothing on it.
5. Three refusals are sentences now: an archived, unreadable or foreign job; a job on a line that is neither income nor cost; a credit note for another job (below).

## How
- `ledger_recognition_schedule.cost_object`, written once at the issue. The plan names it, so the person's yes covers it. The job is asked and held once, at the issue, as the writer does for any line (`ledger_recognition_hold_records`).
- Five functions from their last text, one or two lines each: `open_item_post_scheduled_plan`, `platform.open_item_post`, `ledger_recognition_plan`, `ledger_apply_recognition_run` (0294), `ledger_write_entry` (0272). `ledger_recognition_lines` is wrapped, not changed.
- **A copied mark is not asked again** (orchestrator's ruling H6 for SHOP-RESULT-1). The writer proves the copy from its own rows (`ledger_mark_copied`): a month from its frozen schedule, a part return from the lines of the entry its goods went out with. A chosen job is asked as before. The kernel note says so in the row on marks.
- **A credit note** shortens the months of such an invoice only when all its lines and all the months name the same one job; otherwise 300.00 credited on K would leave J with income it did not earn, under a right total. Refused in words, before and at the press.
- Without a job on a dated line the plan has no new key, so digests and entries are the bytes they were.
- No role, permission, account kind, grant, form or reader rung. Company B: `company-rule-pins.json` did not move.

## Only written down
- **`ledger_read_cost_object_pl` (0145:421)** answers "withheld" for the whole company when one job is archived. It has no caller but tests (`ledger-dimensions`, `ledger-cost-objects`, `ledger-record-profitability`; `ledger-journal-core` lists its name). Nothing was changed. The page of one job uses `ledger_record_pl` (0231), which reads that job only.

## Limits, listed
- The review of "Reverse last recognition" shows one line for each job, but without its name.
- The review of an issue names the job by its record number ("Record …"), as it does for every other line.
- An inactive account still holds a part return, as before; only the job is no longer asked.
- The check at commit (`ledger_recognition_run_complete`) compares a run by account, not by job.
- A credit note that names a job, against an invoice whose months name none, is admitted as before: the job keeps the credit, the months stay without one.
- A job merged into another keeps its months, as it keeps the lines already posted.
- Spreading costs is closed in the real sign-in, as before. **Income over months is not on that closed list** (`staff_part_waits` names `spreadCosts` only) and was not before; the orchestrator has ruled that batch 272 adds it.
- An invoice with 900.00 over months on J and 50.00 at once on K: a credit of the 50.00 on K that names the invoice is refused, though it is right. Naming J instead passes and takes 50.00 off the wrong job: do not do that.
- Freight spread later over goods on an archived job, and finished goods, still ask for the job (0261, 0288), and the sentence cannot help there but by restoring the job. For SHOP-RESULT-1, which lists both as derived or copied.
- The page of a job counts months as invoice and bill lines, but its table calls them "Journal", and it looks for them in the first 200 postings only.
- The review of a run reads the name of each job one after another; 300 jobs in one run were not measured.

## Review
ACCEPT at 3ecc7dd54, no blocking defect, nine smaller points. Done after it: both sentences name the way out for an archived job, and for a credit note without a field for the job (1, 2); the undo's review reads no names (5); the changed test names its refusal: new goods on an archived job stop before the ledger, when the slip is read; that the ledger itself still asks for a chosen job is proved on an invoice (`job-chosen-is-still-asked`). Listed above: 3, 4, 6, 7, and the check by account (8, for slice 1a). The old comment in 0231 stays: a migration that has landed is not edited (9).

## Changed tests
`document-stock-part-return-books`, "the record of an archived job takes no new cost line": it asserted the refusal that this packet is told to lift. It is now "part comes back from an archived job, at the same cents and on that job", and still asserts that new goods are refused on an archived job.

## Controls
`test/evidence/JOB-MARK-1.expected-red.json`, five: `job-month-keeps-its-job`, `job-asked-at-the-issue`, `job-chosen-is-still-asked`, `job-part-comes-back`, `job-credit-names-the-same`. All five red for their declared reason and restored.
55 older controls follow their function to 0319 (`ledger_write_entry` 0272: ACCOUNTING-1 s1a-i (15) and s1a-ii (3), OO-1 (7), ME-3a (5), REVERSE-1 (5), X22-S1A-GATES (4), POSTING-RULES-1 (3), X21-S1-COST-OBJECT (2), JOB-PROFITABILITY-1 (2), `close-route-writer`, `g12-mirror`, `train7-writer-digest-call`, `entry-outside-the-plan`, `revrec-closed-period`; from 0294: `revrec-permission`, `revrec-preview-changed`, `prepaid-credit-takes-rows-first`, `prepaid-account-at-issue`). Not run red here, for the orchestrator.

## Join
- T5 and T7A restate `open_item_post_preview` and the inner `north_star_internal.open_item_post`; T7A also `open_item_post_claim_plan`, `_claimed`, `_credit_plan`, `_scheduled`; T4A `open_item_post_facts`. **None restates a function of this packet.** `platform.open_item_post` here is the outer one of 0294.
- `db/schema.snapshot.json`: the base's picture was behind its own migrations (0303 and others), so the regenerated one holds those too. Make it again after the join.
- PostgreSQL shard 488 (both new files) is provisional; `document-stock-part-return-books` moved from 318 to 451.

## Gates
Sandbox, Node 22.22.2, PostgreSQL 16, en_US.UTF-8.
- New: `job-months-bill` 7, `job-months-invoice` 5. Red before the cure: five of six steps of the bill (`openItemPost.costObjectRole`) and the step of the part return (`INVENTORY_STOCK_ACCOUNTING_REFUSED`). The invoice file was written with the cure and is proved by its control only.
- Around it, no failure: `ledger-journal-core` 41, `mirror-undo-locks` 30, `bank-reconciliation` 30, `ledger-recognition` 26, `ledger-document-post` 24, `fixed-assets` 24, `ledger-close` 23, `stock-books-receive` 23, `stock-accounting-rails` 18, `stock-cost-back` 17, `prepaid-costs` 16, `count-books` 16, `ledger-dimensions` 13, `ledger-intercompany` 11, `open-item-carry-in` 11, `stock-issue-cost-object` 11, `document-stock-part-return` 10, `-books` 10, `-rule` 7, `ledger-entry-plans` 10, `stock-cost-additions` 10, `migrations` 10, `ledger-cost-objects` 8, `ledger-record-profitability` 7, `engine-grants-explicit` 6, `line-stock-part-return` 4, `put-back-part` 6, `open-item-line-cost-object` 4, `posting-rule-step` 4, `application-grants` 4, `owner-clicks-prepaid-costs` 1 (a real browser).
- Run after 'code final', no failure: `stock-cost-races` 14, `merge-returns-books` 8, `put-back-owed` 6, `put-back-rollback` 2, `-again` 1, `-later` 3, `-used` 4, `put-back-upgrade` 4, `put-back-numbered` 1, `stock-cost-for-record` 3, `part-for-record-cost` 1, `stock-cost-random` 1, `staff-return-credit` 1, `posted-freeze` 1.
- 106 unit and architecture files that touch what changed: 1,393 green, 8 red. Three need Docker; four are red on the base too, run there (the matrix lock deadline, mirror reason codes, LEARN-1 buttons, the merge answers of a design); one refused because this record was being edited while it ran.
- Typecheck, eslint, prettier, boundaries, `regen-shared --check`, shard check, static check of all controls: green.
**Not verified:** full CI; the rest of the unit suite; the fresh-tenant replay picture (its generator was stopped after 400 seconds here; make it again at the join); the choice clicked in Customize; the older 55 controls red on 0304; a poster without the right to read the job (the same branch as an archive, not run); the time of a run with thousands of months for many jobs.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/job-months-bill.test.ts` (100 seconds): every amount of points 1 and 2.
2. The same with `job-months-invoice.test.ts` (point 4 and the credit note) and `document-stock-part-return-books.test.ts` (point 3).
3. In the local demo, on a bill type that has both "Record each line against" and "Costs paid for several months": a line of 1,200.00, a job, first month last month, 12 months. Issue it, open the company, "Review Book the months that are due": 100.00, for that job. Confirm, then open the job: 100.00.
