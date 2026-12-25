# SHOP-RESULT-1A — The marks: which shop, department or place an income or a cost belongs to

Status: BUILDING
CI tier: pending full
Branch `packet/SHOP-RESULT-1A` from `packet/BATCH-273` c0bfd889f. Critical: money, one migration (0325, provisional). Design: SHOP-RESULT-1, slice 1a, whole: nothing was cut off. "Shop" is only an example; the company names its own kind. No question is open here, and no role, permission, account kind, grant, table or tax rule is new.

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
| Bill that clears goods, credit for goods sent back, stock, assets, bank, posting rules, two companies, opening | none | none: later slices |
| The writer | `ledger_write_entry`, `ledger_mark_copied` 0319 | asks only what is chosen |

- **Derived** is worked out by the database (`ledger_mark_derived`): the saved paper being issued names it by a link its type declares. The company and the record are checked, not the poster's right, not an archive, and nothing is locked. A chosen mark takes `FOR KEY SHARE NOWAIT`; a job keeps its lock. The kernel note has the sentence of R6.
- **One column, one proof.** JOB-MARK-1's `ledger_recognition_schedule.cost_object` became `marks`: the whole set, the job in it. Stored rows are converted.
- **Without a kind the bytes are the same.** `result-marks-same` asks each plan (bill with jobs and months, invoice, credit of a line, month, journal) and the writer twice in one database, with today's text and with the earlier one, and compares everything, digests included.
- Closed in the real sign-in: the kind is on the list that is never opened (TypeScript and SQL). Operation reader 235 (provisional).
- **Company B** reads three offers more in Customize and the new kind in the assistant's schemas; both texts compared, only additions. Its release, prompt and approver's text are the same (`company-rule-pins.json`).

## Where the code differs from the design
- A credit takes the set its invoice was BOOKED with, not what the invoice's link says today: an invoice from before the kind is credited without a mark. If the invoice was booked for several shops and a line names another one now, the credit is refused in words.
- A credit note on an invoice with months must name the same shop as the months, as JOB-MARK-1 does for a job; else refused in words. Taking it by itself is slice 3.
- A journal that named a job moves to binding v3 with both; one that names a shop first can still get a job (`declareJournalCostObject` widened).
- The posting rule form does not offer the new kinds (slice 3, H12). ME-3a's own kinds, which have no name, are offered as before.

## Limits, listed
- A shop merged into another keeps what was booked; a credit of an invoice with several shops, one of them merged since, is refused in words.
- A kind cannot be taken off or renamed, and a link once chosen cannot be taken away again.
- The review of an issue still shows a job by its record number (JOB-MARK-1).
- "Not marked" is said in the review of a paper; a journal's review says "Unassigned", as before.

## Changed tests
`staff-review-kinds` reads the closed list from 0325; `line-host` has reader 235; `job-months-world` takes other designs, links and account kinds. No assertion was weakened.

## Controls
`test/evidence/SHOP-RESULT-1A.expected-red.json`, eight: @@CONTROLS@@
66 older controls follow their function to 0325, three of them with new text (`x21-target-lock`, `job-month-keeps-its-job`, `jp2-document-leg-keeps-link`); none was deleted.

## Join
- SEVERAL-UNITS-1 takes a migration too: renumber. Whoever restates a function of the table above starts from 0325. Make `db/schema.snapshot.json` and the fresh-tenant picture again after the join.
- PostgreSQL shard 554 (four new files) and reader 235 are provisional.

## Gates
@@GATES@@

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/result-marks-bill.test.ts` (one minute), then `-credit`, `-journal`, `-same`: every amount of the brief.
2. In the local demo: add a list "Shop", a link to it on your bill, then Customize, "Result by...". Bill 5,000.00 for a machine and 80.00 for oil, for North: the review shows North beside 80.00 only.
