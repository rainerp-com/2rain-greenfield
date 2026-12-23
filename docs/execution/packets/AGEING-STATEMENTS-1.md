# AGEING-STATEMENTS-1 — who owes what, and since when, on any day

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Lane 2026-12-22, `packet/AGEING-STATEMENTS-1` from `origin/packet/BATCH-251L` at `cacd284d7`. No migration, reader rung, permission, grant or Customize kind. No Critical path touched.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730

## Start (what exists, what is missing, the slice)
- Exists: a live "All balances" list with fixed bands and an issued PDF of a customer's open items (`open-item-detail.ts`, `customer-statements.ts`; X38 S1/S2); trial balance, ledger detail, income statement and balance sheet at a date (`ledger-report-read-model.ts`).
- Missing, checked on the base: any day but today (`surface-runtime.ts` refuses `asOf` on it); suppliers (`OpenItemAccountSchema` admits `receivable` only); bands a business chooses; a comparison with the ledger; an account from opening to closing balance. No Customize change creates that list, so an owner starting from blank has none of it.
- Slice: one read-only page per side, built from every open item the release declares, with one party's statement. The owner declares nothing more: a type given its open-item role in Customize (`declareOpenItem`, which the AI drafter already drafts) counts from its release on.
- Quarry `packet/REPORTS-HOME`: only its meaning was ported (bands by days late, one currency at a time, a printable account). Its List figures grammar and fixed first-party surfaces were dropped: X38 and REPORTS replaced them, and its ageing was today only.

## Claims
1. **Every declared open item counts.** `bindOpenItemLedger` takes all types of a side and all their counterparty types. If one of them has no whole, ordinary list, the page is refused and says it is the application's setup, not the person's access; the type is never left out in silence. An application list must also return its amount.
2. **A chosen day is rebuilt from dated facts, not from today's balance.** An item counts from its document date (else the company day of its issue) until the company day it was withdrawn, as the journal dates it. An application counts from the latest of its own day and both documents' days until it was taken back. Days come from the change documents and events the core wrote with each change (`readDays`).
3. **The history must prove today first.** Each item's stored applied and balance must equal its live applications, or no figure is shown ("do not add up with their own history").
4. **The page says whether it equals the ledger.** Same snapshot, same day, per currency: equal, or by how much not, also for a currency only the ledger holds. The ledger side is `platform.ledger_statement_page`, the balance sheet's own read and gate. Without access to the posted books, or before they start, it says it was not compared.
5. **Currencies are never added.** One table, one comparison and one statement per currency.
6. **No more access.** It needs the read grants of every list it adds up (documents, applications, counterparties), unfiltered, in that company; one withheld list withholds the page. Where the release has the X38 account list of the same counterparties, that list's own check (one report permission per amount) must pass too. The policy epoch and release are checked again after the read.
7. **The statement** runs opening balance, each document, payment and withdrawal, closing balance, then what is still open by age. The closing balance is computed a second way and must match. `print=yes` is a sheet without menu, form or script.
8. **Reads only**, in one `READ ONLY` repeatable snapshot (`withReportReadSnapshot`).

## Review round 1 (ACCEPT with notes, `reviews/AGEING-STATEMENTS-1.md`) and the GitHub failure
- **500 for 422 (run 50991575814).** Not the sandbox: that run was on `a0b905b0d`, one commit after the `wrongDays` answer was added and one before (`7ecad4e59`) its words were, so the page threw. Reproduced here: the same test gives 500 on `a0b905b0d` and passes on `413b70d60`. A unit test now asks every refusal for its words.
- **Per-amount permissions.** Fixed as in claim 6, with a test and a control. Not required where a release has no X38 list: no staff role, the owner's included, is ever given report-field permissions (`staff_selected_grants` in 0216 gives application permissions only), so the page would refuse every real owner, and curing that needs a new grant. In such a release there is no X38 total to be refused.
- **Untrue sentences, each corrected:** documents that never post "would cause" a difference; a release without a whole list, a badly written date, and a failure each have their own words; a customer the person may not see is an access matter; too many documents or too slow no longer points at a customer the page does not show.
- **Controls:** `ageing-later-payment` kills a second test rightly (the bands use the same rule); declared. New: `ageing-history-proves-today`, `ageing-account-list-refusal`.
- The event's own-company filter (`readDays`) is a second guard only: no test shows a wrong day without it.

## Gates (this machine, Node 22.22.2, PostgreSQL 16 through `fake-docker.sh`)
- After the review round, on `84db2eed6`: typecheck, eslint and prettier clean. PostgreSQL: `from-blank-sale` 1/1, `from-blank-purchase` 1/1, `open-item-accounts` 10/10, `customer-statements` 11/11, `report-read-only` 3/3; `open-accounts` 22/22 on `96e3a477e` (only that test file changed).
- 82 unit and integration files that touch these modules: 1,225 of 1,226; the one was the button inventory, listed since (`learn-tour` 8/8).
- Architecture on `84db2eed6`: 395 of 401; the six are the sandbox-only ones named below.
- Controls, all eight red and restored: `ageing-ledger-difference-stated`, `ageing-later-payment`, `ageing-later-withdrawal`, `ageing-other-company`, `ageing-two-currencies`, `ageing-withheld-list`, `ageing-history-proves-today`, `ageing-account-list-refusal`.
- The build session on the merged tip `646a6e89c` found the same: `open-accounts` 22/22, `open-item-accounts` 10/10, both owner journeys 1/1, all eight controls red and restored, 332/332 unit, page and architecture tests that name the page.
- NOT verified: GitHub CI on this tip; the page walked by clicks or printed from a browser; speed near 10,000 facts.
- Before the review round, on `173f864a8` (the build session): `open-accounts` 20/20, `from-blank-sale` 1/1, `from-blank-purchase` 1/1 (a first run lost its browser when the machine ran out of memory; alone it passed), `open-item-accounts` 10/10, `customer-statements` 11/11, `report-read-only` 3/3, the first six controls red and restored, eslint and prettier clean.
- There, 1,393 touched unit, integration, contract and architecture tests: 1,388 passed. The button inventory lacked the page's Show button (now listed) and one check refuses an uncommitted tree; both pass now. Six architecture tests fail here and on the base alike, so CI must show them: four need `docker ps`, which `fake-docker.sh` lacks, and two need a user who is not root.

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
- The page is read whole up to 10,000 documents and applications (REPORTS' bound), not the 100-row page size of a list; above that it refuses.
- `authorizeOpenItemDetail`'s list check moved into a shared private method, unchanged; the X38 tests above cover it.
- Files other topics own, edited minimally: `surface-runtime.ts` (two menu links, one page function), `app-server.ts` (one route), `component-registry.ts` (the page's markup), `serving-gateways.ts`, both composition roots, `ledger-styles.ts` (five rules).

## Not built (follow-ups)
- Saving a company's own bands; a link in the side menu or on the customer's page (MENU-VISIBILITY-1 owns the menu). The two links show to everybody; the page itself refuses.
- **The 10,000 limit counts settled documents too**: at one invoice, one payment and one match per sale it is reached near 3,300 sales, and then the whole page stops for that company, loudly. It needs a read that starts from a proved earlier balance, or a customer picker on the refusal.
- One customer's statement is not compared with the ledger: one party has no control account.
- An invoice due today is "not yet due" here and in the 0-30 group on the X38 list.
- Staff roles cannot be given report-field permissions, so in a release with an X38 list they are refused both pages.
- Issuing the dated statement as a stored PDF edition: X38 S2 stores open items only.
- Naming the documents behind a ledger difference. The page names types that never post; a document issued before the books started shows only in the amount.
- An owner without a grant to one list, for example payment allocations, sees no total; the page says which access is needed in general, not which list.
- Past instants are read in the company's present time zone and day start; if those were changed later, a withdrawal near midnight can fall one day from the journal's, and shows as a difference.
- First-party receivables outside the open-item core are not counted; if they post, they show as a difference.
- The browser has not walked this page by clicks; the tests read it over HTTP.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "AGEING-STATEMENTS-1", "base": "b242149d0047c6d04523366251aa32a676163f60", "head": "646a6e89c5dcbe9ef590b2f5f93723e90a7fe78d", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/ledger-styles.ts", "apps/web/src/open-accounts.ts", "apps/web/src/surface-runtime.ts", "package.json", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/open-item-history.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/open-accounts.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/runtime/src/semantic-query-gateway.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/AGEING-STATEMENTS-1.expected-red.json", "test/fixtures/section-blocks-s1/golden-renders.json", "test/helpers/reachability-producers.ts", "test/helpers/staff-open-accounts.ts", "test/postgres/from-blank-purchase.test.ts", "test/postgres/from-blank-sale.test.ts", "test/postgres/open-accounts.test.ts", "test/postgres/open-item-accounts.test.ts", "test/unit/learn-tour.test.ts", "test/unit/open-item-history.test.ts"], "symbols": [{"path": "packages/canonical-model/src/open-item-history.ts", "name": "bindOpenItemLedger"}, {"path": "packages/canonical-model/src/open-item-history.ts", "name": "stateOpenItems"}, {"path": "packages/canonical-model/src/open-item-history.ts", "name": "compareWithLedger"}, {"path": "packages/postgres-provider/src/open-accounts.ts", "name": "createOpenAccountsGateway"}, {"path": "apps/web/src/component-registry.ts", "name": "openAccountsBody"}, {"path": "apps/web/src/surface-runtime.ts", "name": "renderOpenAccounts"}]}
```
