# AGEING-STATEMENTS-1 — who owes what, and since when, on any day

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Lane 2026-12-22, `packet/AGEING-STATEMENTS-1` from `origin/packet/BATCH-251L` at `cacd284d7`, which was merged again once before the final gates. No migration, reader rung, permission, grant or Customize kind. No Critical path touched.

## Start (what exists, what is missing, the slice)
- Exists: a live "All balances" list with fixed bands and an issued PDF of a customer's open items (`open-item-detail.ts`, `customer-statements.ts`; X38 S1/S2); trial balance, ledger detail, income statement and balance sheet at a date (`ledger-report-read-model.ts`).
- Missing, checked on the base: any day but today (`surface-runtime.ts` refuses `asOf` on it); suppliers (`OpenItemAccountSchema` admits `receivable` only); bands a business chooses; a comparison with the ledger; an account from opening to closing balance. No Customize change creates that list, so an owner starting from blank has none of it.
- Slice: one read-only page per side, built from every open item the release declares, with one party's statement. The owner declares nothing more: a type given its open-item role in Customize (`declareOpenItem`, which the AI drafter already drafts) counts from its release on.
- Quarry `packet/REPORTS-HOME`: only its meaning was ported (bands by days late, one currency at a time, a printable account). Its List figures grammar and fixed first-party surfaces were dropped: X38 and REPORTS replaced them, and its ageing was today only.

## Claims
1. **Every declared open item counts.** `bindOpenItemLedger` takes all types of a side and all their counterparty types. If one of them has no whole, ordinary list, the page is refused; the type is never left out in silence.
2. **A chosen day is rebuilt from dated facts, not from today's balance.** An item counts from its document date (else the company day of its issue) until the company day it was withdrawn, as the journal dates it. An application counts from the latest of its own day and both documents' days until it was taken back. Days come from the change documents and events the core wrote with each change (`readDays`).
3. **The history must prove today first.** Each item's stored applied and balance must equal its live applications, or no figure is shown ("do not add up with their own history").
4. **The page says whether it equals the ledger.** Same snapshot, same day, per currency: equal, or by how much not, also for a currency only the ledger holds. The ledger side is `platform.ledger_statement_page`, the balance sheet's own read and gate. Without access to the posted books, or before they start, it says it was not compared.
5. **Currencies are never added.** One table, one comparison and one statement per currency.
6. **No more access.** It needs the read grants of every list it adds up (documents, applications, counterparties), unfiltered, in that company; one withheld list withholds the page. The policy epoch and release are checked again after the read.
7. **The statement** runs opening balance, each document, payment and withdrawal, closing balance, then what is still open by age. The closing balance is computed a second way and must match. `print=yes` is a sheet without menu, form or script.
8. **Reads only**, in one `READ ONLY` repeatable snapshot (`withReportReadSnapshot`).

## Gates (this machine, Node 22.22.2, PostgreSQL 16 through `fake-docker.sh`)
All on the merged tree `173f864a8`; after it only one button-inventory line in a test and this record changed.
- Typecheck (`NODE_OPTIONS=--max-old-space-size=5120`), eslint and prettier on every touched file: clean. `regen-shared --check`: current.
- PostgreSQL, added: `open-accounts` 20/20 (10 per side).
- PostgreSQL, touched: `from-blank-sale` 1/1, `from-blank-purchase` 1/1. The purchase first crashed when this machine ran out of memory (the kernel killed Chrome); run alone it passed.
- PostgreSQL, neighbours of the moved list check: `open-item-accounts` 10/10, `customer-statements` 11/11, `report-read-only` 3/3.
- Unit, integration and contract files that name a touched module, with six architecture files: 1,393 tests, 1,388 passed. Two of the five were this lane's and pass now: the button inventory, and a check that refuses an uncommitted tree. Three are the sandbox's, below.
- Architecture: every file ran, in several runs, most before the merge. Six tests fail here and fail the same way on the base without this branch; CI must show them: three container guards and the matrix lock wait (`fake-docker.sh` has no `docker ps`), and two lease tests (this machine's user is root).

## Controls (`test/evidence/AGEING-STATEMENTS-1.expected-red.json`)
All six ran red and restored here: `ageing-ledger-difference-stated`, `ageing-later-payment`, `ageing-later-withdrawal`, `ageing-other-company`, `ageing-two-currencies`, `ageing-withheld-list`.

## Test it yourself
1. Sign in as the owner of a company with at least one issued invoice. Open the round account button at the top right and choose **Who owes us** (or **What we owe** once you have a supplier bill type).
2. Read "Compared with the ledger": it says the total equals the receivable account, or by how much it does not.
3. Change "At the end of" to a day before a payment was received and press Show: the invoice is open in full again.
4. Type `15, 45` in "Late by, in days" and press Show: the groups change.
5. Choose a customer: the statement shows opening balance, documents, payments and closing balance. Change "From", then choose **Print statement** and print it.
Automated: `test/postgres/open-accounts.test.ts` (both sides), and the end of `from-blank-sale` and `from-blank-purchase` (an owner's own documents from a blank company).

## Decisions
- A backdated document counts from its document date, as the ledger does, not from the day it was typed.
- Credits and unused payments are a column beside the bands, not aged. The due day itself is not late. No due date has its own column.
- A statement line is a document, payment or withdrawal; matching a payment to an invoice moves nothing and is not a line.
- `section-blocks-s1/golden-renders.json` was regenerated: only the stylesheet's hash differs (checked by comparing with the hash masked).
- The bands are chosen on the page and kept in its address; the ordinary ones are 30, 60, 90.
- The page is read whole up to 10,000 documents and applications (REPORTS' bound), not the 100-row page size of a list; above that it asks for one customer.
- `authorizeOpenItemDetail`'s list check moved into a shared private method, unchanged; the X38 tests below cover it.
- Files other topics own, edited minimally: `surface-runtime.ts` (two menu links, one page function), `app-server.ts` (one route), `component-registry.ts` (the page's markup), `serving-gateways.ts`, both composition roots, `ledger-styles.ts` (five rules).

## Not built (follow-ups)
- Saving a company's own bands; a link in the side menu or on the customer's page (MENU-VISIBILITY-1 owns the menu). The two links show to everybody; the page itself refuses.
- Issuing the dated statement as a stored PDF edition: X38 S2 stores open items only.
- Naming the documents behind a ledger difference. The page names types that never post; a document issued before the books started shows only in the amount.
- An owner without a grant to one list, for example payment allocations, sees no total; the page says which access is needed in general, not which list.
- Past instants are read in the company's present time zone and day start; if those were changed later, a withdrawal near midnight can fall one day from the journal's, and shows as a difference.
- First-party receivables outside the open-item core are not counted; if they post, they show as a difference.
- A declared type that no list can show whole refuses the page with the same sentence as missing access; it should say which type.
- The browser has not walked this page by clicks; the tests read it over HTTP.

```record-claim
RECORD_CLAIM
```
