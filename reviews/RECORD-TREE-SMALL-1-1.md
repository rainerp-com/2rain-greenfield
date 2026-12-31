Verdict: ACCEPT
e55ed56421d2fe678586d786a90f956591dc988d

RECORD-TREE-SMALL-1, first read: the difference e01c9e2b94..e55ed56421. Read by git only, nothing was run.

## Musts

None.

## What I looked for

- **RULE ZERO:** holds. No type, field or tree of a company is named. `companyOf` knows only our own company type, as `engineRows` did before.
- **The own rule for no company** (`engine-rests.ts`): this is what the list of a shared type does (`companiesAsked` gives none for it). Whoever has the plain right to such a list has a role in all companies; that role alone is one of the places now asked, so the answer is at least as strict as before. `ownRecordsAsOpened` changes shared types only; a type of one company is still asked in that company.
- **A tree and the rows of an engine** (`tree-asked.ts`) take the same stricter rule through `sharedQueryIds`.
- **The page of one of our own companies:** the figures are asked with that company, and every right is asked again in it. A right in the company at work is not carried over.
- **Whose row it is:** `whose` is said with the cells and left out where no column is left. The only place that draws these rows does both.
- **The control** changes the one line its test goes by: without it the sites pass as whole, and the test names that.

## Shoulds (none holds it up)

1. **A hidden field of a shared type still goes by the company at work** (`engine-rests.ts`, `fieldsWithheldFrom(..., [company])` and `previewWithheldFields(..., [company])`). It is the same gap as the one cured here, and older: a role in all companies that hides "Area" of a site, and a role in one company that shows it. The list of sites hides Area; the sum of Area under a site is told in that company. Ask the fields of a shared type for no company, with a test beside the new one. This is the one worth doing next.
2. **Two of the three changed places have no test of their own.** The new test and control reach only `previewOwnRecordsOnly`. Turning back `ownRecordsAsOpened` (`readQueryIds`) or `ownRecordsFor(policy, view)` (`sharedQueryIds`, the tree of a list) would turn nothing in this difference red.
3. **"It is stricter, and nobody sees more" is not true in one corner.** Somebody who opens a shared type by a tick in this company, and has the plain right to it only in another company, was kept to their own here through `readQueryIds`, for no role with the plain right counted here. Now the role in the other company counts and lifts it. They are told no more than the list of that type tells them, so it is no leak; put the sentence in the record right.
4. **"There is none here that you may open" is also said when the company list could not be read:** `openAccountsCompanies` gives an empty list after any error. Say then that it could not be read just now.
5. **The page of a company with a figure on it has no test** (the record says so). One case with two companies, opened from the other one, is enough.

## For the join

`packet/RECORD-TREE-6` changes `role-reads.ts` (`ownRecordsFor`, by the whole rule and not the link). This difference does not touch that file and only calls it, so both can stand; run `record-under-companies` and `role-reads` once on the joined tree.

## For the owner

Nothing new in the database: no migration, function, login, right or table. To see: somebody kept to their own records of a type all companies share is no longer told a sum over all of them because of a second role in one company. The page of one of our own companies shows the figures of that company.

Not verified by me: that the suites pass, the control turning red, a page in a browser.
