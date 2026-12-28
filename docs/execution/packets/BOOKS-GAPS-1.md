# BOOKS-GAPS-1 — Four things a bookkeeper misses

Status: CODE FINAL
CI tier: pull request
Branch `packet/BOOKS-GAPS-1` from `packet/BATCH-283` 462244ce2. Critical by content: the ledger, rights.
**RULE ZERO, the test:** every piece is an entry of the step catalogue or a source of the source catalogue. A company places each one itself in Customize ("Add a button", "Add a list", "Add a part"), also on a record type we never saw.

## What there was, what was missing
1. **Turn back.** There: a journal that names "Reverse on" is posted back by its own press (0278, `journal-reversals.ts`). Any other posted journal: a second one typed by hand, tied to nothing. Smallest slice: one act on the one writer and the same table of reversals.
2. **Own money.** There: a journal by hand with two lines. Missing: a form that knows which accounts hold money and refuses a second currency. Slice: one act that writes, readies and posts that ordinary journal.
3. **Never paid.** There: a credit note type, its Issue, its use on an invoice, Release, Void (OWNER-PURCHASE-2, `open-item-capability-executor.ts`), but a customer credit could only lower income. Slice: "Written off" as a choice of that form, and one act that makes, issues and uses it in one yes.
4. **The month's list.** There: parts of a page from sources, "Journals still to be reversed", the customer and supplier accounts beside the books on the company page. Missing: drafts, unmatched bank lines and the kept-twice figures as sources. Slice: four sources; the page is the company's.

## Where this stands
- All four points are built. The code was read twice: REVISE at 9f39346f5, cured at 547216f55 and ACCEPTED there (`claude/review-BOOKS-GAPS-1-r2`); its four small points are done after that.
- Batch 283 is merged in at 60c93ea75. It is not on main yet (main is 8cbfe2c74).

## How each works
1. **"Turn back this journal"** (act `turnBack`, any page of a journal). The person names a day; the exact opposite is read; one yes posts it once and each page names the other entry. Refused in words: a closed month, a day before the journal or after today, a second time, a journal that names its own day. A paper's entry is not turned back there: the posted lines have a column "Where it is taken back" that says the paper, the journal or a new journal.
2. **"Move money between own accounts"** (act `moveMoney`, any page). Company, from, to, amount, currency, day, words. One journal: both sides wait in their own reconciliation, the cash flow says 0.00. Another currency on either account is refused with its name.
3. **"Write off what is left"** (act `writeOff`, on an invoice whose company made a credit note type "Written off: what the customer never pays"). Reason, day, account. Nothing is owed any more, the statement says it. Paid later: release and void that credit note, use the payment, write off the rest again.
4. **Four sources:** papers not in the books yet, bank lines not matched, what is owed beside the books, what stock is worth beside the books. Each row says or opens where it is cured. A right that is missing is said as such, never as "nothing".

## Decisions
- No new right. Points 1 and 2 ask the journal's own Post and the ledger's `journal_post`. Point 3 asks `journal_post` beside the rights to the credit note: it is a cost nobody billed. By every door: the act, the credit note's Issue and its use.
- Sales tax: STOP. An invoice with tax on it, or one carried in from another system whose type has or had tax, is written off by no door. A write-off itself never carries tax: refused when either is set up, in both orders, and at its Issue and use. Other expense stands alone on such a credit, never beside income. The form says that tax this application does not know of is not seen.
- A customer credit still never goes against an expense: the tests that say so (`credit-note-draft`, `open-item-posting-customize`, the form in `surface-runtime-contract`) stand untouched. Writing off is a named choice of its own, as "line by line" is; behind it is an account of the kind Other expense that each credit names.
- A company that places nothing keeps every page and figure. What it sees more: choices in Customize. Two digests in `company-rule-pins.json` (`targets`, `prompt`) moved for that alone; compared line by line with the base: only additions.
- Comparisons speak of now, not of a chosen day: papers keep no balance of an earlier day.
- The list of bank lines answers, as the review of a match does since 0378, to the bank's own right and to the tick "prepares the month", in the company of that tick.
- Migration 0394 (provisional): functions only; no table, role or right. EXECUTE, for the owner's yes: `north_star_runtime` on `platform.ledger_turn_back_review`, `ledger_turned_back`, `ledger_apply_turn_back` (point 1), `ledger_own_money` (2), `open_item_write_off_refusal` (3); `north_star_module_runtime` on `north_star_internal.bank_source_not_matched`, `stock_source_beside_books` (4).

## Blocks near this one
"Post the reversal" (0278): the journal's own day. "Repeat a journal": writes new ones. "Settle ticked rows": pays, on lists. "Use a credit": an existing credit on an invoice. "Open accounts": the reading of what is owed. All share the catalogue, `ledger_write_entry` and `commitConfirmedSteps`.

## Figures by hand
Rent 350.00 taken back: bank 0.00, rent 0.00. Bank 1,000.00, moved 400.00: 600.00 and 400.00, cash flow 0.00. Invoice 100.00, paid 40.00: 60.00 written off; 25.00 paid after all: 35.00 stays written off, bank 65.00. Papers of suppliers 150.00, books 175.00: difference −25.00. Stock 0.00, books 300.00: −300.00.

## Test it yourself
1. Customize, "Add a button", page "Journal draft", "Turn back this journal". Post a journal, press it, name today: two entries that name each other.
2. "Add a button" on the company page, "Move money between own accounts": move 400.00 from the bank to the till; look at both on "Reconcile".
3. Customize, "New credit note" for your invoice type, account "Written off: what the customer never pays". Open an account of the kind Other expense first. "Add a button" on the invoice, "Write off what is left".
4. Customize, the company page, "Add a part", and pick the four sources. Leave a draft open: it is there, and gone once it is posted.

## Gates
In the lane's sandbox (4 cores, about three times slower than the estimates; no real docker).
- Own tests: journals 6/6, money 7/7, write-off 8/8, month 6/6 on PostgreSQL, `write-off` 6/6 without. A small year; for turning back also December closed and January open.
- PostgreSQL near the change: 24 more files green on the merged code (reversal by hand, journals, payment run, open items, carry-in, credits, sales tax, bank, statements, sources and rights over every source, record parts, the month's role, tenant isolation, grants, ticked rows, step actions); 20 others were green before the merge and were not run again.
- Red here and the same on the base: `migrations` 3 (this sandbox sorts one pair of functions the other way; all rows are equal), `step-buttons-clicks` and `record-parts-made-up` (click time limits; same times on both), `dependency-boundaries` 3 and `repository-hygiene` 1 (docker).
- Expected-red controls: 11 of 11 red and restored (`BOOKS-GAPS-1.expected-red.json`). All 700 manifests still name live text; none of another packet was changed.
- Unit and architecture: all 600 unit files green; 289 unit and architecture files that touch this ran on the merged code (3,820 tests green in 287; the two docker ones above are red), the other unit files partly before the merge. Web contracts 93/93.
- Both type checks, eslint, prettier, boundaries, application and demo release: clean. Snapshot: only lines added.
- 5,000 bank lines in the books: the list opens in 0.6 s, the page with all four parts in 2.0 s.
- Tests changed, none weaker: `step-buttons`, `source-report-rights`, `link-set-later` and the count of controls know the new pieces; `one-list-away` passes over a source no list shows; `company-rule-pins`, see above.

## Not verified
- `check:language-coverage` and `check:reachability` (they need a whole CI run); `test-lock-observability` (docker).
- The steps above were not walked by a person, nor by a mouse in a browser: the served pages and forms were read and sent.
- No control for "turned back twice" and for a month that closes meanwhile: two guards hold each, so no single line breaks it. Both are tested.

## For the accountant
- May the sales tax of an invoice that is never paid be claimed back, when, and on which day? Until then it is refused.
- Is Other expense the right kind of account for such a loss here?

## Filed
- A transfer that was turned back stands as two lines not matched on each of its accounts (one out, one in).
- Two write-off types in one company: the act uses the first by its ID.
- The posted lines say where an entry is taken back, but have no button there.
- No ready-made "month's list" is shipped: only the four sources.
- That a write-off never carries tax is held by the engine, the only writer, and not by the database as well.
- A write-off made by hand and never used lowers what the customer owes in all, also beside an invoice with tax.
