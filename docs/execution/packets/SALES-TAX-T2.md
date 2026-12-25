# SALES-TAX-T2 — the page "Sales tax": places, numbers, rates and accounts, by clicking

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51752988199
Branch `packet/SALES-TAX-T2` from `packet/SALES-TAX-T1` `d4d7ef6a0`, with its round 2 `fecad92b8` merged. Critical: money and rights; read twice and accepted (last at `43dfab6f8`); what came after that is listed below and was read by nobody else. Only piece T2: no invoice carries a tax yet (T3A). Every rate, name and number in the tests is invented (tax A 10 %, tax B 4 %). No migration, no new role, permission, ledger role or account kind. The files of T1 are not changed.

## What there is now
1. **"Sales tax"** stands in the account menu (top right) of a person who may set up the accounts. From an empty company it takes places, this company's tax numbers, tax codes with one or more taxes and their rates from a day, and the account of each tax. No typed address, no service in between.
2. **A review before every yes**, made from what the catalog stored and not from what the form sent: each figure now and after, for which companies it counts, and every version that goes out of use with its rates, a planned later one too (note 1). The clicked test is exactly 12 % planned from 1 July, then 11 % from 1 February.
3. **"Still missing"** says for each code what stops a taxed bill of this company today and at the start of each planned rate: a code in use with a tax in it, a tax number on that day, an account for tax collected, one for tax claimed back when some is, an account that is switched off. Once one code can be used, a code of a place where the company never had a tax number is not asked for; a number that has ended or starts later is named. When nothing stops it, the box is gone. The test then lets the engine tax 100.00: 10.00 and 4.00.
4. **Each code's versions:** from, last day, whether it counts, who and when. A rate typed wrong is entered again; the form starts from the rates of today.
5. **Two people at once:** the second yes says that somebody else changed it, for rates and for the account of a tax. A rate form opened before the other change says so at its review.
6. **The account goes through "Put account" itself**: its operation, right, review grant and refusals. A second press of the same yes is the same change.
7. **Rights.** The page asks for the person's own live rights and gives none; the catalog and "Put account" decide again on each read and yes. For one company only: numbers and accounts of that company, and a sentence that rates are shared. Without the right: no menu entry, and one and the same 403 for every address and every sent form; nothing is written.
8. **A right that has not come yet** (note 2) is said in words with the way there: the owner gets it with the next change that goes live, other staff when the owner gives them their role again.
9. **The built-in list "Tax codes"** is not in the menu where the new page is offered and the list has no record, archived ones counted. Its address keeps working. In the real sign-in it stays as it was, empty or not.
10. **Closed in the real sign-in:** `pilot-composition-root.ts` does not compose the page, and `composition-root.ts` does so for the local demo only. Tested on a running staff server too: no entry, no page, nothing stored by a sent form.

## T1's conditions, met
- Every version that goes out of use is shown before the yes; `expectedTaxAccount` is the code on the screen; a new tax's ID is made here; the first day of a number cannot be corrected, so it is ended and entered again.
- **Every yes comes from a person.** `requirePerson` (`tax-settings-page.ts`) stands before the catalog's confirm and before "Put account". It asks the runtime's two claims of somebody else acting (`agentDelegationOf`, `standingAuthorityOf`), as `callTrustedDefiner` does. An AI employee may still prepare a review within its asker's rights; its own yes is refused and nothing changes, and a person cannot confirm its review but looks at it anew. A scheduled robot cannot even make a review (0245, trigger on `tax_catalog_reviews`). The migration of T1 is unchanged: a program that calls `tax_confirm` past this place is not stopped by it; none does.

## Decisions, one line each
- No migration, so the page cannot list the accounts of a company: nobody but the database owner may read that table. The person types code and name and says whether the account is new or there already; a wrong name is refused, never guessed. A read of the chart for this page is a small follow-up with a migration.
- No other person's name can be read by the application (only one's own), so "who" is "you" or "another person" with the end of the ID. Same follow-up.
- The last day of a number is typed as the last day that counts; the catalog keeps the day after it.
- `golden-renders.json` was recorded again: only the name of the stylesheet changed.
- Two taxes of one name in one place are refused on the form, and by T1's round 2 in the database.
- A code without a tax must be ticked as such. An empty form is refused and never becomes "not taxed".
- The share claimed back has no preset: the person types 0 or 100.
- "Still missing" does not know whether the books have started; the account form says it, and Put account refuses with the way there.

## After the reviews (ACCEPT at `73320aad8`, and at `43dfab6f8`), what changed
- Round 2 of T1 (`fecad92b8`) is merged. After the second review: a number that has ended or starts later is named also when another code can be used, the comma in a sentence, and the UTC day is said when nothing is missing too.
- "Still missing" for each code (point 3); the old list stays where the new page is not offered (point 9).
- New tests: a post from another site, a second press of an account's yes, the page absent on a running staff server, the company's own day just before and after its midnight, 10.0, 0.1, seven decimals and 10,5.
- Two controls say what they prove; two are new. When the company's day cannot be read the page says it uses the UTC day; an account of one currency that is switched off is named; the sentences for percentages name the point and the 6 decimals; "already in the books" reads as what the person said.
- Left, listed: an empty old list is asked for on each page of the demo (one small read, within the page ceilings); the entry can lead to 403 when a person's only company is not active; a code without a tax today that gets one later reads as nothing missing once its number and accounts are there; "who" (above).

## Controls (`test/evidence/SALES-TAX-T2.expected-red.json`)
18, each run red and restored here. On the page's words: `t2-out-of-use-shown`, `t2-missing-number-ended`, `t2-missing-account-off`, `t2-missing-planned`, `t2-missing-own-places`, `t2-missing-ended-elsewhere`, `t2-one-tax-once`, `t2-rate-within-100`, `t2-last-day-counts`, `t2-account-kind`, `t2-account-yes-of-a-person`, `t2-closed-in-the-real-sign-in`. In the browser, on PostgreSQL: `t2-menu-only-with-the-right`, `t2-one-company-no-rates`, `t2-account-seen`, `t2-archived-code-shown`, `t2-old-list-only-door`, `t2-yes-of-a-person`. `t2-archived-code-shown` and `t2-one-company-no-rates` needed a better test first, as did `t2-old-list-only-door`: two had survived a test that proved less than it said, one also broke the next case.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
All on the tree with T1's round 2 merged:
- `sales-tax-clicks` (PostgreSQL and Chrome) 13 cases, `staff-customize-page` 3, `tax-settings` 21, `tax-catalog` 43 (in bytes order, as T1; with `en_US.utf8` its starter test is red on sort order), `document-tax` 14, `document-tax-issue` 14, `billing-supply-tax` 6, `open-item-taxed-posting` 10.
- `sales-tax-page` 13, `surface-runtime-contract` 92, the integration files of the rendered pages, five architecture files. T1's own controls were not run again: no SQL, test or control of T1 differs from `fecad92b8`.
- On earlier commits of this branch: `page-budget` 1 (no ceiling moved), `speed-fixes` 1, `due-again-clicks` 6, `time-clock` 30, architecture 44 files with 423 green. Red: the six tests BATCH-265 names as impossible in this sandbox (four need Docker, two a user that is not root).
- Typecheck, eslint and prettier on touched files, `check:boundaries`, `check:app-release`, `regen-shared --check`, `pack-postgres-shards --check` (356), `expected-red validate`.

## Not verified
- No bill of a real type was taxed: T3A. The engine's own assessment stands in for it.
- The sentence for a right that has not come was tested by taking the four tax rights away, not on an installation from before 0294.
- `check:reachability` and `check:language-coverage` need a full suite run. The Playwright specs of `apps/web/test/browser` ran nowhere here.

## Test it yourself
Start the local demo, choose Manager, open the circle at the top right, "Sales tax". Add a place, a tax number and a tax code X with two invented taxes; open the company and press "Set books start"; back on the page choose the accounts. "Still missing" gets shorter with each step and then disappears. Enter the rates of X again from an earlier day and read what goes out of use. Or run `node --import tsx --test test/postgres/sales-tax-clicks.test.ts` (3 minutes).
