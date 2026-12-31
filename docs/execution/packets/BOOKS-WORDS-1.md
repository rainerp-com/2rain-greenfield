# BOOKS-WORDS-1: a company without books reads nothing about books

**For the owner.** A harp teacher sends an invoice and now reads "Total CAD 60.00." and nothing else.
Issue, payment, credit and void say no word of books, accounts or journals, on the page or by the assistant.
What cannot be done without books is still refused: "This step cannot be done in this company yet. Ask who set it up."
Whoever may set up the books reads the sentence of today there, which says how to begin.
With books, "Account map 7." is gone, and only who may read the journal sees the table of accounts at Issue.

Status: CODE FINAL
CI tier: pull request
Branch `packet/BOOKS-WORDS-1` from b058cad449. **Which blocks make this?** None is new: words of the platform only, no page, and no kind of record is named.

**One rule, one place.** `platform.books_first_day` (migration 0498) answers three yes or no: has the company a first day, may this person set up the books, may they read the journal. `first-day.ts` asks it, `first-day-words.ts` holds the sentences, each with a code of its own (`firstDay.step`, `firstDay.taxReport`, `firstDay.taxAccount`).

**FOR THE READER: a migration, which the design did not foresee.** Nothing told a person without a right to the books whether there are any, so "What is owed" could not know when to be silent. Two functions, both only read; the runtime may call them. New to be known: anybody with a role in a company can learn whether its books have a first day. No day, account or amount.

| Where | Now, without a first day |
|---|---|
| Issue of any document, page and assistant | the total. The assistant also got an empty table headed "Account, Debit, Credit": gone |
| A step that books by a rule | refused in the sentence above; also where an account, a rate or a date is missing first |
| A refund, or money held, that must be booked at once | the same sentence; it said "has to be posted in the books" |
| What is owed | no part "Compared with the ledger", for nobody |
| Tax report; the account of a tax | today's sentence for who sets up the books; for others "cannot be made / chosen for this company yet", and the Sales tax page has no accounts |
| Goods, in the preview of Customize | "No journal entry is created." is gone; every word on a booking that is held or blocked stays |

**Ran, on PostgreSQL 16 in the sandbox, Node 22.22.2**
- New: `words-without-books` (9 parts): issue, payment, use, credit, void and a refused void on the pages; issue, payment and credit through the assistant, which sends a void to the page; with the documents of a fixture and with a second set of types drafted by the forms of Customize. Then what is owed, held money, tax report, tax page, and with books: the table, the total alone, no active account for sales.
- Changed: `posting-rule-step`, `tax-report`, `tax-in-cost-rights`, `credit-invoice-typed` and the click journeys that named the old sentence.
- 54 PostgreSQL files green, `migrations` with the snapshot among them. Five of them (`from-blank-purchase`, `credit-invoice-typed`, `staff-stored-charge`, `owner-clicks-sale`, `-purchase`) ran before the last line of 0498 (an ID that is no company is told nothing) and not again.
- 262 unit and page tests; both type checks; eslint and prettier on what changed; `regen-shared --check`; `check-expected-red.sh`; `test/architecture`, all 64 files.

**Red, and red on b058cad449 too:** `bill-first-clicks` and `small-cures-clicks` (no "Set the first day of the books" on the company page, so the changed sentence in the first was NOT seen by a run); `test-reachability` (shard postgres-976 is estimated at 510 s of 480); `ci-checkout`, `dependency-boundaries`, `repository-hygiene`, `test-lock-observability` (this clone is shallow and has no real Docker), the same cases.

**Decided here.** An expected-red control that quoted the removed sentence quotes the words after it (`BUILDER-RECEIVE-1`, `builder-inflow-terms`): run, red and restored. A first day still to come counts as one.

**Left as they are**
- The row on old open bills, as ordered (it waits for ADOPT-1).
- Refusals of a supplier's credit for goods sent back (`supplier-credit-words.ts`: `stockNotInBooks`, `notInBooks`) still say books in such a company. They are in neither list.
- Buttons and pages of the books themselves still speak of them.

**Test it yourself.** Take the first day of the books away (or use a new company), issue an invoice, use a payment on it, credit a line, void another. Ask the assistant for the same. Open "What customers owe". No page says books.
