# BOOKS-GAPS-1 — Four things a bookkeeper misses

Status: IN BUILD
CI tier: pull request
Branch `packet/BOOKS-GAPS-1` from `packet/BATCH-283` 462244ce2. Critical by content: the ledger, rights.
**RULE ZERO, the test:** every piece is an entry of the step catalogue or a source of the source catalogue. A company places each one itself in Customize ("Add a button", "Add a list", "Add a part"), also on a record type we never saw.

## What there was, what was missing
1. **Turn back.** There: a journal that names "Reverse on" is posted back by its own press (0278, `journal-reversals.ts`). Any other posted journal: a second one typed by hand, tied to nothing. Smallest slice: one act on the one writer and the same table of reversals.
2. **Own money.** There: a journal by hand with two lines. Missing: a form that knows which accounts hold money and refuses a second currency. Slice: one act that writes, readies and posts that ordinary journal.
3. **Never paid.** There: a credit note type, its Issue, its use on an invoice, Release, Void (OWNER-PURCHASE-2, `open-item-capability-executor.ts`), but a customer credit could only lower income. Slice: "Written off" as a choice of that form, and one act that makes, issues and uses it in one yes.
4. **The month's list.** There: parts of a page from sources, "Journals still to be reversed", the customer and supplier accounts beside the books on the company page. Missing: drafts, unmatched bank lines and the kept-twice figures as sources. Slice: four sources; the page is the company's.

## Where this stands
- All four points are built. Batch 283 is not on main yet (main is 8cbfe2c74), so main is not merged in.

## How each works
1. **"Turn back this journal"** (act `turnBack`, any page of a journal). The person names a day; the exact opposite is read; one yes posts it once and each page names the other entry. Refused in words: a closed month, a day before the journal or after today, a second time, a journal that names its own day. A paper's entry is not turned back there: the posted lines have a column "Where it is taken back" that says the paper, the journal or a new journal.
2. **"Move money between own accounts"** (act `moveMoney`, any page). Company, from, to, amount, currency, day, words. One journal: both sides wait in their own reconciliation, the cash flow says 0.00. Another currency on either account is refused with its name.
3. **"Write off what is left"** (act `writeOff`, on an invoice whose company made a credit note type "Written off: what the customer never pays"). Reason, day, account. Nothing is owed any more, the statement says it. Paid later: release and void that credit note, use the payment, write off the rest again.
4. **Four sources:** papers not in the books yet, bank lines not matched, what is owed beside the books, what stock is worth beside the books. Each row says or opens where it is cured. A right that is missing is said as such, never as "nothing".

## Decisions
- No new right. Points 1 and 2 ask the journal's own Post and the ledger's `journal_post`. Point 3 asks `journal_post` beside the rights to the credit note: it is a cost nobody billed. By every door: the act, the credit note's Issue and its use.
- Sales tax on the invoice, or an invoice carried in from another system by a type that has tax: STOP, refused in words, by every door.
- A customer credit still never goes against an expense: the tests that say so (`credit-note-draft`, `open-item-posting-customize`, the form in `surface-runtime-contract`) stand untouched. Writing off is a named choice of its own, as "line by line" is; behind it is an account of the kind Other expense that each credit names.
- A company that places nothing keeps every page and figure. What it sees more: choices in Customize. Two digests in `company-rule-pins.json` (`targets`, `prompt`) moved for that alone; compared line by line with the base: only additions.
- Comparisons speak of now, not of a chosen day: papers keep no balance of an earlier day.
- Migration 0393 (number provisional): functions only. No table, role or right.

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
Run in the lane's sandbox (4 cores, about three times slower than the estimates; no real docker).
- Own PostgreSQL tests: journals 6/6, money 7/7, write-off 7/7, month 6/6; a small year and, for the turning back, December closed and January open.
- PostgreSQL files near the change, 41 more, green: reversal by hand, journals, repeating journals, payment run, open items, credits, bank, statements, sources and rights over every source, record parts, reports, stock figures, tenant isolation, grants, ticked rows, step actions.
- Red here and in the same way on the base 462244ce2: `migrations` 3 (this sandbox sorts one pair of functions the other way; all rows are equal), `step-buttons-clicks` and `record-parts-made-up` (click time limits; the same times on both), `logistics-discovery` 1 (90 s limit), `dependency-boundaries` 3 and `repository-hygiene` 1 (docker).
- Expected-red controls: 8 of 8 turn red and are restored (`BOOKS-GAPS-1.expected-red.json`); all 700 manifests still name live text, none was changed.
- Unit and architecture: UNIT_HERE. Web contracts 93/93.
- Both type checks, eslint and prettier on every touched file, the boundary check, the application and the demo release: clean. Schema snapshot: only lines added.
- Tests changed, none weaker: `step-buttons` has a design for the write-off and answers a text no longer than its field takes; `source-report-rights` counts the three new engines; `one-list-away` (helper) passes over a source that no list shows, and each caller still names what was asked; `company-rule-pins`, see above; the count of classified controls.

## Not verified
- `check:language-coverage` and `check:reachability` (they need the evidence of a whole CI run); `test-lock-observability` (docker; over 15 minutes here).
- No browser test of its own: the four points are proved through the served pages and forms, not by a mouse. The step by step above was not walked by a person.
- No control for "turned back twice" and for a month that closes meanwhile: two guards hold each, so no single line can break it. Both are tested.

## Filed
- A transfer that was turned back stands as two lines not matched on each of its accounts (one out, one in).
- Two write-off types in one company: the act uses the first by its ID.
- The posted lines say where an entry is taken back, but have no button there.
- No ready-made "month's list" is shipped: only the four sources.
