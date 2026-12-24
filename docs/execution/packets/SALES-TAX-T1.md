# SALES-TAX-T1 — the tax catalog made fit for a page, and its rights

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SALES-TAX-T1` from `main` `28e63b0b0`. Critical: money and permissions; one full review is owed. Only piece T1: no page, no invoice, nothing in the real sign-in. Every rate, name and number in the tests is invented (tax A 10 %, tax B 4 %).

## Question for the owner (nothing waits for it)
**Who may change a RATE when a person's right is bound to one company?** Rates, taxes and places are shared by all companies of one customer. Whoever holds "Put account" for the whole group enters them. Whoever holds it in one company only enters that company's numbers and accounts, and is refused rates in words. Staff roles other than the owner's seat are always given for one company (0118), so today only the owner enters rates, also where there is just one company. Advice: accept a person who holds "Put account" in every active company. That is a wider reading than 0072's, so it is not built.

## What is there now
1. **Places** are the customer's own rows (`tax_places`), entered by name. Two places never have one name. The four places and starter rates that 0072 brought stay where they were; no read shows them, and a place of them is copied to a customer only when a proposal names its fixed ID or the installer applies the starter, as before.
2. **The newest version wins.** On a day, the version entered last counts among those that start on or before it. So a rate or a day typed wrong is entered again; nothing is withdrawn. The review names every version that goes out of use, a planned later one too (`replaces`). A version from a day a live bill already used is refused, with the bill's day.
3. **Corrections.** A tax's printed name, a place's name and a tax number can be corrected while no live bill carries them; a voided bill does not hold them. The table itself refuses, not only the function. The history keeps the old value.
4. **A second name for a tax** is refused and tells the first one. It was ignored in silence before.
5. **One read** (`PostgresTaxCatalog.readSettings`): places, taxes, codes with every version (from, until, counts or not, who, when), this company's numbers, the newest 200 changes, and the account of each tax for who may set up accounts. One snapshot.
6. **Two people at once:** a review keeps what it was made against; the second yes is refused with "Somebody else changed this after you looked at it".
7. **The account of a tax** is chosen with "Put account": three more arguments, `taxId`, `taxUse` (collected or paid) and `expectedTaxAccount`. Only the two tax roles that exist, only an active account of that kind.
8. **Every refusal has a sentence** (`tax-words.ts`, and four in `ledger-refusals.ts`).

## Rights, exactly the owner's yes
`ledger_account_put` now brings four named rights: read and write the tax catalog, read and write tax numbers (0294 and its mirror). No new role, permission, ledger role or account kind. The fifth right, to read a bill's stored tax, still comes with nothing: who reads the ledger reports gets the report when it exists (T8). A test walks every other permission of the shipped application: none brings a tax right.

## Migration 0294
One table, ten new functions, nine restated whole from their last text (0072: `tax_put_code`, `tax_may_write`, `tax_review`, `tax_confirm`, `tax_read_codes`, `tax_read_code`; 0081: `tax_compute_document`, `tax_version_after_assessed`; 0074: `ledger_apply_account_put`). Dropped: one version per day; the places' link to the fixed list, now a link to the customer's own places. No existing row is changed.

## Decisions, one line each
- "Newest" means entered last, not starting last. Otherwise a wrong day far ahead could never be put right.
- The account rides on Put account's own capability and not on `ledger_map_put`: that one can choose the account of any role, which is more than the yes; and a new operation would have moved the shipped application's bytes for everybody.
- A code's own name can be changed at any time, as before: no bill prints it.
- A new catalog change waits for another of the same customer (one lock for each customer), so a correction cannot slip past a new code.

## Changed tests and controls
- `tax-catalog.test.ts`: two tests held the old rule (no second version for a day, none for an earlier one). The ruling replaces it; one test holds the new one. Their two controls, `tax-version-strictly-increasing` and `tax-version-one-per-day`, are gone with it.
- 30 older controls (7 of ACCOUNTING-1, 17 of TAX-EVIDENCE-1, 6 of TAX-2) name 0294 now; one names one more test.
- `company-rule-pins.json` and the shipped release did not move.

## Controls (`test/evidence/SALES-TAX-T1.expected-red.json`)
28, each run red and restored here: `t1-newest-wins-on-a-bill`, `t1-newest-wins-in-the-list`, `t1-newest-wins-for-one-code`, `t1-review-says-what-it-replaces`, `t1-second-name`, `t1-tax-twice`, `t1-place-unknown`, `t1-place-one-name`, `t1-name-on-bill`, `t1-number-on-bill`, `t1-place-on-bill`, `t1-void-frees`, `t1-correction-waits`, `t1-correction-keeps-prior`, `t1-changed-since-review`, `t1-rights-no-wider`, `t1-settings-one-company`, `t1-numbers-one-company`, `t1-history-one-company`, `t1-settings-one-customer`, `t1-accounts-need-the-books-right`, `t1-accounts-one-company`, `t1-tax-account-changed`, `t1-tax-account-kind`, `t1-tax-account-active`, `t1-tax-account-known-tax`, `t1-page-reads-closed`, `t1-registration-overlap`.
The 30 re-pointed ones were run red and restored too, with `tax-function-execute` and `tax-company-scope`. Most ran on the commits before the last ones, which changed a column's name in the new table and test code only. Reviewer: the runner turns `$$` in a replacement into `$`; none holds it.

## Gates (sandbox PostgreSQL 16, bytes order, Node 22.22.2)
- PostgreSQL, final tree: `tax-settings` 19, `tax-catalog` 43, `document-tax` 14, `ledger-books-by-hand` 50, `staff-owner-seat-boundaries` 2, `engine-grants-explicit` 6, `docgen-bill` 21. Before the last wording and column name: `document-tax-issue` 14, `billing-supply-tax` 6, `open-item-payable-posting` 8, `open-item-issue-confirmation` 4, `staff-owner-seat-journey` 1, `staff-books-start` 2, `ledger-intercompany-gateway` 10. None red.
- Typecheck, eslint and prettier on touched files, `check:schema` (294), `regen-shared --check`, `check:boundaries`, `check:app-release`, `expected-red validate` 6836.
- Unit and architecture: 14 files named by the change, 131 green; the other 40 architecture files, 386 green. Red: the six tests BATCH-265 names as impossible in this sandbox (four need Docker, two a user that is not root).
- With `en_US.utf8` one older test of `tax-catalog` is red here on sort order, as BATCH-265 says; green in bytes order, which gave the committed schema picture.

## Not verified
- No page and no click: T2. No signed-in person has used it. The daily and full suites on GitHub.
- `check:reachability` and `check:language-coverage` need a full suite run; they ran nowhere here.

## For T2
- Use `review` and `confirm`; show `replaces` before the yes; send `expectedTaxAccount` with the code that is on the screen. A new tax's `componentId` is the page's to make, a place's ID comes back.
- A number with a wrong first day or place cannot be corrected: end it, and enter the right one.

## Test it yourself
There is nothing to click before T2. In a checkout with PostgreSQL: `node --import tsx --test test/postgres/tax-settings.test.ts` (2 minutes). It prints a line for each case in plain words, from "100.00 on 31 January at 10 % is 10.00" to "another customer reads and writes none of it".
