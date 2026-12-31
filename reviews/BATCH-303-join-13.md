Verdict: ACCEPT
c020bf2887cef904b7202a6e768710b1c4295aa1

The thirteenth read of the join BATCH-303, with git only; no suite was run by me. Read: 11df449c3e..c020bf2887 (one commit, two files), as critical, for it crosses companies.

## Musts

None. The difference makes nothing worse anywhere I followed it, and it cures the way that turned shard 888 red. Two ways to the same fault stay, both on main before this commit: shoulds 1 and 2.

## The three questions

1. **Does a caller want the last choice and not the page's own?** No caller is harmed.
   - `loadSidePanel` and `ownPagesInMenu` want the page's own, and get it now.
   - `companyOfPage` in `surface-runtime.ts` (the first page, a page of the company's own) and `drawingDraftAddress` want the last choice where the address names no company. Nothing has been set on the view at that point unless this same request proved a company, so they still get the last choice.
   - `resolveWorkspaceEntry` still takes its default from the last choice directly, not from the view. An address without a company behaves as before.
   - `menuStandsIn`: the page looks up its numbers under its own company, while the request for the numbers, which has a view of its own, keeps them under the last choice. If another page came between, the kept numbers are not found at once and are asked again. No number of another company is shown by this.
2. **Is a page drawn through another view than the one that was resolved?** No. The page, its menu and its panel share the view of the request. A view is made anew for each request (the shared part is the release's projections, not the view), so nothing stays from an earlier request. Two places copy a view: `viewWithEngines` (reads of a draft that is tried) and `issueRecordWriterChildView` (writes of rows). Neither copy draws a page. A copy does not carry the company along and falls back to the last choice, as before.
3. **Can a refused company stay with a view?** No. `rememberCompany` has two callers: one behind `!choice.invalid`, the other after the company was found among those open to this person. On a page that says "Not yours to open", the start page is resolved afterwards with the same address and may remember that company; that is a company the person works in, only the list is closed to them, and it was so before.

What is kept grants nothing. Roles are read anew for the company, and every part of the panel is asked with the person's own rights.

## Shoulds

1. **A page whose address names no company still has the fault.** `companyOfPage` (`surface-runtime.ts`, 23822) takes the last choice for `/` or `/?own=...` and draws the page in it, but does not put it on the view. `loadSidePanel` asks again after the parts were read. If another page of the same person came between, the page is of one company and the panel, with its words not sent, of the other. Cure: put the company it settled on on the view, without changing the last choice, and test it by changing the last choice between the two.
2. **A report whose address names its company has it without any race.** With `explicitReport` (`surface-runtime.ts`, 3440 to 3466) no entry is resolved, so nothing is remembered. A report of company B, opened while A was chosen last, gets the panel of A and the words begun in A. Cure: put the company on the view once the report has proved it, before `loadShellMenu`.

One small function that sets only the view's company serves both. They need not hold this batch, for main has them today; they should be the next small piece.

## The test

It asks the right thing on the package made up in the test: two views of one person, two companies, the first asked again after the second. Without the cure its first check gives the other company, so it is red for the reason it names. Its third check holds that the last choice is still remembered. It tests the memory, not the panel; `side-page-clicks` tests the panel, though it met the fault only by chance.

## Rule zero

Kept. No page, record type or trade is named by the program in this difference.

## For the owner

Nothing opens. There is no new function, login, right, table or migration.

## What I could not check

Evidence run 52982187051 is at this very commit. `surface-data-binding` has ended green there; `side-page-clicks`, `menu-count-own-page`, `entry-speed` and `price-lists` were still going when this was written. The full run in progress when I read is at 11df449c3e, without this commit. A full run that holds this commit must be green before the merge.
