# SHOP-RESULT-1A — The marks: which shop, department or place an income or a cost belongs to

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51891070960
Branch `packet/SHOP-RESULT-1A` from `packet/BATCH-273` c0bfd889f. Critical: money, one migration (0326; 0325 in the lane). Review: ACCEPT at 4305e5548; joined in BATCH-274. Design: SHOP-RESULT-1, slice 1a, whole: nothing was cut off. "Shop" is only an example; the company names its own kind. No question is open here, and no role, permission, account kind, grant, table or tax rule is new.

## What a person gets
1. **Customize, "Result by..."** (`declareResultMark`): what one is called ("Shop"), the company's own list that holds it, and ticks for what says which one: a link of a paper, a link of its lines, a journal. A journal gets a choice on each line and one for all its lines. More papers can be added later. At most three kinds in a release, so for all companies of the app together; the fourth is refused in words. The approver reads the kind and everything that gives it.
2. **Journals, invoices, supplier bills and credit notes** keep it on their income and cost lines only. A line decides before its paper; without either the amount is not marked, and nobody's work stops.
3. **The review names it** in a column of its own: "North", "Not marked", or "a shop you may not see". It also says for whom months are booked.

## How
| Door that books income or cost | Stated again from its last text | Mark |
|---|---|---|
| Journal by hand | `ledger_manual_plan` 0317 | chosen: line, else journal |
| Its reversal; void of a bill, invoice, credit | none | copied by the writer |
| Invoice, bill, plain credit note | `open_item_post_saved_facts`, `open_item_post_counter_plan` 0188 | derived: line, else paper |
| Credit that names invoice lines | the same | copied: the set the invoice's entry holds for that line |
| Months, early end, undo of a month | 0319: `ledger_recognition_lines`, `_hold_records`, `_credit_record`, `_plan`, `open_item_post_scheduled_plan`, `platform.open_item_post`, `ledger_apply_recognition_run` | copied from the schedule |
| Later cost of goods, finished goods | none | copied from the bill's line (corrected by SHOP-RESULT-2: here `ledger_mark_copied` did not know these two writers and asked again; 0330 repairs it) |
| Bill that clears goods, credit for goods sent back, other stock, assets, bank, posting rules, two companies, opening | none | none: later slices |
| A journal that repeats | none | left out, and the person is told (`leftOut`) |
| The writer | `ledger_write_entry`, `ledger_mark_copied` 0319 | asks only what is chosen |

- **Derived** is worked out by the database (`ledger_mark_derived`): the saved paper being issued names it by a link its type declares. The company and the record are checked, not the poster's right, not an archive, and nothing is locked. A chosen mark takes `FOR KEY SHARE NOWAIT`; a job keeps its lock. The kernel note has the sentence of R6.
- **One column, one proof.** JOB-MARK-1's `ledger_recognition_schedule.cost_object` became `marks`: the whole set, the job in it. Stored rows are converted.
- **Without a kind the bytes are the same.** `result-marks-same` asks each plan (bill with jobs and months, invoice, credit of a line, month, journal) and the writer twice in one database, with today's text and with the earlier one, and compares everything, digests included.
- Closed in the real sign-in: the kind is on the list that is never opened (TypeScript and SQL). Operation reader 239 (235 in the lane).
- **Company B** reads three offers more in Customize and the new kind in the assistant's schemas; both texts compared, only additions. Its release, prompt and approver's text are the same (`company-rule-pins.json`).

## Where the code differs from the design
- A credit takes the set its invoice was BOOKED with, not what the invoice's link says today: an invoice from before the kind is credited without a mark. If the invoice was booked for several shops and a line names another one now, the credit is refused in words.
- A credit note on an invoice with months must name the same shop as the months, as JOB-MARK-1 does for a job; else refused in words. Taking it by itself is slice 3.
- A journal that named a job moves to binding v3 with both; one that names a shop first can still get a job (`declareJournalCostObject` widened).
- The posting rule form does not offer the new kinds (slice 3, H12). ME-3a's own kinds, which have no name, are offered as before.

## Limits, listed
- **Open point of the review, repaired in SHOP-RESULT-2, not here:** a later cost added to goods, and a job finished into stock, copy the marks of the line they take from, but the proof of a copy does not know these two writers. They are asked like a chosen mark, so somebody who may not see shops is refused (`ledger.dimensionUnavailable`), and so is everybody once the shop is archived. No figure is wrong.
- An invoice drafted for several units leaves its shop link empty, so that income is "Not marked" until a person fills it: no guess.
- A shop merged into another keeps what was booked; a credit of an invoice with several shops, one of them merged since, is refused in words.
- **An ordinary page cannot archive a shop that a bill names**: the link itself holds it, and "Kept links" refuses a link that a posting reads. So the archive in the tests is a storage step. The books are ready for it; letting a company close a shop is a follow-up.
- What gives an issued paper its mark is frozen with it (POSTED-FREEZE-1).
- A kind cannot be taken off or renamed, and a link once chosen cannot be taken away again.
- The review of an issue still shows a job by its record number (JOB-MARK-1).
- "Not marked" is said in the review of a paper; a journal's review says "Unassigned", as before.

## Changed tests
`staff-review-kinds` reads the closed list from 0326; `line-host` has reader 239; `job-months-world` takes other designs, links and account kinds; `link-set-dependents`, `posted-freeze` and the part pairs know the new links and kind. No assertion was weakened.

## Controls
`test/evidence/SHOP-RESULT-1A.expected-red.json`, eight: `mark-paper-gives-it`, `mark-month-keeps-its-shop`, `mark-credit-follows-the-books`, `mark-credit-takes-its-line`, `mark-books-do-not-depend-on-who-presses`, `mark-of-this-company-only`, `mark-journal-for-all-its-lines`, `mark-closed-in-the-real-sign-in`. All eight red for their declared reason and restored.
66 older controls follow their function to 0326, three of them with new text (`x21-target-lock`, `job-month-keeps-its-job`, `jp2-document-leg-keeps-link`); and `cost-many-journal-moved` has new text in its own file; none was deleted. These four ran red and restored. The other 63 were NOT run red here, for the orchestrator: ACCOUNTING-1 s1a-i (15) and s1a-ii (3), OO-1 (7), REVERSE-1 (7), ME-3a (6), X22-S1A-GATES (4), JOB-MARK-1 (4), DEFERRED-REVENUE-1 (3), POSTING-RULES-1 (3), JOB-PROFITABILITY-1 (2), PREPAID-SPREAD-1 (2), and one each of CLOSE-1, DOCUMENT-POSTING-s1, G12-DOCUMENT-POST-s1, INV-BOOKS-RECEIVE, JOB-PROFITABILITY-2, LEDGER-ENTRIES-1, X21-S1-COST-OBJECT.

## Join
- Renumbered in BATCH-274. Whoever restates a function of the table above starts from 0326. Make `db/schema.snapshot.json` and the fresh-tenant picture again after the join.
- PostgreSQL shards 554 and 555 (five new files) and reader 235 are provisional.

## Gates
Sandbox, Node 22.22.2, PostgreSQL 16, en_US.UTF-8.
- New: `result-marks-bill` 12, `-credit` 5, `-journal` 5, `-same` 9 (with the tests that hold them), and `-goods` 1: a bill that clears received goods, its void and the credit for goods sent back are booked as before and take no mark; before the migration every one of them that books a mark was red, the shops empty.
- Around it 59 PostgreSQL files, no failure left: all of `ledger-*`, `open-item-*` that post, `job-months-*`, `prepaid-costs`, `credit-invoice-*`, `supplier-credit`, `supplier-tax-*`, `posting-rule-*`, `stock-*` that write to the books, `fixed-assets`, `bank-reconciliation`, `count-books`, `migrations`, the closed list of the sign-in, and one in a real browser. `mirror-undo-locks` stopped once at the database's four seconds while this machine ran out of memory; alone it is 30 of 30. They ran before the last two small commits (frozen links, registered links); the six files of marks and months ran again after them.
- 298 unit and compiler files, 60 architecture files. Red, and red on the base too: `link-set-later` (grant doors), `declare-held-money` 1, `part-pairs` 1 (it misses `declareHeldMoney`), `dependency-boundaries` 17 to 19 (Docker), `repository-hygiene` 9 (lock deadline), and "stage 1 is under 16,384 B" of `customization-two-stage-draft`: 16,708 B before, 16,877 B with this kind. `performance-budget` is green on the quiet machine.
- A bill of 100 lines: review and issue about 50 ms slower with two shops than with none (four bills, one machine).
- Typecheck, eslint, prettier, boundaries, app release, `regen-shared --check`, static check of all 7,735 controls: green. `db/schema.snapshot.json` regenerated.
**Not verified:** full CI; the form clicked in a browser (its page and its member are unit tested); the fresh-tenant picture; an operator's rollback of a release that turned the kind on.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/result-marks-bill.test.ts` (one minute), then `-credit`, `-journal`, `-same`: every amount of the brief.
2. In the local demo: add a list "Shop", a link to it on your bill, then Customize, "Result by...". Bill 5,000.00 for a machine and 80.00 for oil, for North: the review shows North beside 80.00 only.
