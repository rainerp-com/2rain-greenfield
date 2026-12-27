# IMPORT-BOOKS-1 — rows from a file or from the clipboard, and what is done with them

Status: BUILT (gates run in lane, reds of the base named below; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/IMPORT-BOOKS-1` from `packet/BATCH-281` 8ff7509bbb, with `contract(ENGINE-ACTIONS) 2` (6c459ef95) merged. Critical: money, one migration, records written, posted and taken back. No PR, no full run.

**RULE ZERO.** One block, "Records from a file" (`declareFileImport`), widened. A company names in Customize, on its own record type, the page, its button, the columns, their names and order, the total, what makes two rows the same, and what each record then does. The two hand-made pages are saved designs of it, and their code is deleted.

## Blocks near this one
| Block | What happened to it |
|---|---|
| Records from a file (`declareFileImport`) | widened: several pages for a type, paste and type beside the file, months, totals, same, step |
| `STEP_CATALOG` | widened: `onRow` on Move and Issue; `carryIn`, an ordinary entry, for every block that acts on rows |
| `declareOpenItemCarryIn`, `declareBudget` | turn the engine on; the change holds an ordinary page of the block, whole, which the company then changes, copies or takes off |
| Buttons (BUTTON-ACTS-1), ticked rows (TICK-ACT-1) | left: they act on records that exist; a row here makes one. The same engine half (`StepEngine`) serves all three |
| Conditions (SMART-LIST-1) | none here and no language of its own; "which rows of a list are taken" is a later slice in theirs |
| Spreadsheet form of a record type | left: it is for typing many new records on one screen |

## The contract
1. **Entry** (`file-import.ts`), each part optional; one that says none keeps its bytes: `id`, `title`, `button`, `columns` (name, `month`), `across`, `totals` (`must`), `same` (`refuse` or `replace`), `step`.
2. **Door** (`refusalIn`): a type that books, bills or is signed opens only with a step of the engine that books it; a type whose rows are read as figures (a budget) only with `same`. It asks what the design declares, never a name. One walk of the design for all types, counted by a test (10 and 200 types).
3. **Read**: what reads two ways (1,200 or Jan-27) is asked or refused by its row. A typed total counts every row, also those there already or refused; one for each currency.
4. **The yes** is an HMAC over every row, amount, old value, total and figure of the engine. At the press all rows are tried again and compared, then written. Without a step: all or none. With one: each record and its step in one transaction (the ledger takes one opening entry in each, 0272); a refusal after that stops the rest, and the page says what is in and what is not, with both sums; a row whose answer was lost is "not known yet", never "not in".
5. **Once**: with `same` the record's ID comes from company, type and key, and the key is asked again under the lock of the type. The same list as a file, pasted, or under other headings brings nothing twice. A row is remembered by the record it became: one that stands under another name is refused and named; only an archived or voided one may come again. The currency said for all rows is compared like a column.
6. **Replace** is the type's own Edit by that person's right, on the revision that was read; both values are shown. Never with a step, never where two records fit; what the person may not see is "cannot be brought in".
7. **Taking back** runs the undo of the step that ran, stored with the import; without the right to it there is no way back. A replaced row stays and is named with what stood there, kept field by field: what the role of the reader does not see is “something you may not see”.

8. **Written when drafted** (point 32). The page a budget or old bills bring (`writes`, `rows-pages.ts`) and the names of columns (`labels`) are written into the change by its drafter; applying copies them. A compiled page names the operation of its step and nothing of the catalogue; what the step asks and says is read when somebody opens it (`file-import-part.ts`). An ask of ours that is changed, new or gone stops no release, change or upgrade: that page is idle, is not there, and Customize says why. A new page is judged as it is drafted (`fileImportDraftProblem`). `rows-pages-replay` proves it, with bytes taken at the base. A company that has the engine on already is offered the page filled in; the engine says which (`RowStep.starts`, `rows-taken.ts`), and the block names none.

Doors: `/?importFile` (more words, `importPage`), `record_file_import` stated again and `file_import_changes` (0379), operation reader 273. Both numbers are provisional. No new address, role, permission, account or tax rule. Closed in the real sign-in as before (`STAFF_KINDS_AFTER_OWN_REVIEW`).

## Deleted
`apps/web/src/opening-bills.ts`, `budget-paste.ts`, `postgres-provider/src/opening-bills.ts`, `?openingBills=`, `?budgetRows=`. Their tests ask the same amounts, rights and refusals of the block (`opening-bills`, `pasted-rows`, `company-budget-clicks`, `move-in-clicks`).

## Figures (on PostgreSQL)
- Open bills 1,200.00 and 300.00 with 1,500.00 typed: receivable +1,500.00; supplier 450.00: payable 450.00; the balance sheet ties (`move-in-clicks`). 1,600.00 typed: nothing entered, "100.00 CAD is missing". The same list again: every row is there.
- 12 × 2,000.00 = 24,000.00; June again 2,100.00: 24,100.00 (`import-rows`).
- **From nothing, by clicking** (`import-rows-clicks`), a harbour, named nowhere in the code: a type "Berth fee" and its page (24,000.00 to 24,100.00); "Dues of the old harbour master" (1,500.00, once; 1,600.00 refused); "From the bank": two receipts of 800.00 issued, receivable 1,500.00 to 700.00, once.
- 50 rows with a step: 8.9 s for trying again and writing.

## Limits
100 rows; 300 with `same` or a column for each month; 50 with a step. A step that posts and has no figures of its own is not offered. A bill number that looks like a secret (40 digits without a space) has to be matched by hand. Pasted rows without headings are counted from 2, as in the corrected file. The imports of a page that is idle are not listed; each record keeps its own undo. The undo of an opening bill is Void, refused once something was paid on it.

## Where it meets others
- **TICK-ACT-1** (point 12, one runner): its runner takes records that exist, with their revision. Here a row makes its record in the transaction of its step, so the loop over rows (`writeRows`, 40 lines) stands in the import and calls the one engine half. If TICK-ACT-1 opens its loop for a record that is made on the way, it can take this over. If both register `issueBill` or `move`, `stepEngines` throws at start: keep one.
- **SCREENS-UPGRADE-1** (PR 379): `ledger-styles.ts` (one rule for the width of a file input), the link above a list in `component-registry.ts`, and the Customize form (`customize-screen.ts`: starting values).
- **BUTTON-ACTS-1**: its contract commit leaves red here what its later pushes repair: the controls on 0372, five controls on its deleted pages, `step-button.ts` in the seam test, its language-coverage decision, the button inventory of `learn-tour`, reader 272 in `line-host`, `give-numbers.ts` in `g16-linked-reads-s2`. 0379 states `staff_member_closed_part` again (0378 and three rows: `step` of `declareFileImport`, `declareBudget` and `declareOpenItemCarryIn`): the join keeps every row, and controls on that function name the last migration.
- The page pictures of `section-blocks-s1` changed by the name of the stylesheet and by two script lines of BUTTON-ACTS-1 (the commit that says "nothing else" is wrong in that).

## Red on the base too
`file-import-changed` (link changed later), `customization-two-stage-draft` (16,596 B against 16,384), `line-host` (order of rungs), `learn-tour` (draft buttons 5, not 4), `link-start` (`declareClockStart` not ruled on).

## Controls, gates
Controls, run red and restored at 5b6a4ff0d or a commit with the same code: 34. `IMPORT-BOOKS-1` all 14, `MOVE-IN-1` 10, `BUDGET-CHARTS-1` 8, `IMPORT-FILE-1` the 2 that name 0379. Four were repaired: `ib-key-is-there` and `mi1-bill-twice` meet the new guard first; `paste-corrected-amount-not-called-saved` named words its test does not show; the mutant of `paste-two-readings-asked` survived at f8bb06e1f0 too and stands on the deciding line now. Not run again: the other `IMPORT-FILE-1` controls and those of older packets on `app-server.ts` (each still finds its text once). `mi1-bill-heading-guess` and `paste-count-near-the-limit` went with their code earlier.
Green: types, eslint, prettier, `regen-shared --check`, migrations and database picture, compiler 241, integration 484, compile time 5. PostgreSQL: `import-rows` 1, `import-rows-edges` 11, `import-rows-clicks` 5, `opening-bills` 21, `staff-file-import`, `file-import` 10, `file-import-rights` 9, `file-import-clicks`, `move-in-clicks`, `company-budget-clicks`, `company-budget-limits` 8, `batch-271-opening`, `batch-272-opening` 3, `customer-terms-supplier`, `staff-open-kinds`, `open-item-carry-in` 11, `open-item-carry-in-customize`, `record-import`.
Unit, seven parts: 7,368 green, 5 red, all named here: the four of the base above and `g16-linked-reads-s2`. Walkthroughs 509 green; `language-coverage-recursion` red (decision of BUTTON-ACTS-1). Architecture, all files: red are the seam and grammar scans (`step-button.ts`), the controls on 0372, `preflight` (the same language decision, red at f8bb06e1f0) and the container guards and leases, which need a real docker (red at f8bb06e1f0 too).
NOT run: the full PostgreSQL suite, browser, performance (ruling: no full run).

## Test it yourself
Customize, "Records from a file", a type of yours, "its list takes a file of records": give the page a name, choose the columns, tick a total and what makes two rows the same. Open the list, press the link, paste rows from a spreadsheet, type a wrong total: nothing can be saved. Type the right one and save. Paste the same rows again: nothing to add.

## Questions
None that stops work.

## Code review 1 (REVISE at f8bb06e1f0, `reviews/IMPORT-BOOKS-1-code.md`): each point
1. Same list after the name was edited: cured (contract 5). `import-rows-edges` by the ordinary Edit; `import-rows-clicks` for money. An ISSUED receipt's own Edit is for drafts only, so that story needs a type whose Edit stays open; the test puts the name there past the pages, and the books stay.
2. File upload: the reader takes `currency:` and `total:` once each, on these pages only. Pressed as the real form with a real file: in the browser (budget-like page, old dues), over HTTP, and signed in with its token (`staff-file-import`).
3. 300.00 USD beside 300.00 CAD: refused, “its currency is CAD, not USD” (`opening-bills`).
4. Hidden field at “Take this import back”: cured in 0379 (`before_values`, a field for each value).
5. A move without `same`: works, a row goes by its own content; tested with and without `same`.
6. A typed total whose column is left out: nothing goes on, and the page says which.
7. Engines by name: done here, not left for the join. What an engine says of its rows stands with the engine.
Also “(-100.00)”, “--100.00”: two signs, refused in plain words. Controls added: `ib-row-became`, `ib-said-currency`, `ib-hidden-before`, `ib-total-without-column`.
Filed, not touched (the note orders nothing of them): the other seven remarks under “Filed” of the review.

## Where this stands
- Done. Independent read of the cure: ACCEPT at 5b6a4ff0d (`reviews/IMPORT-BOOKS-1-delta.md`), range f8bb06e1f0..5b6a4ff0d; after it only this record. Its F1, F2, F4 and F5 stay filed; F3 and F6 (0379 gets another number) are the join's.
- Nothing runs, nothing is half done.
