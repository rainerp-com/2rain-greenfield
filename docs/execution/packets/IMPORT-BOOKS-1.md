# IMPORT-BOOKS-1 — rows from a file or from the clipboard, and what is done with them

Status: BUILDING
CI tier: pending full
Branch `packet/IMPORT-BOOKS-1` from `packet/BATCH-281` 8ff7509bbb. Critical by content: money, one migration, records written, posted and taken back.

**RULE ZERO.** Which blocks make this, and can a company build the same thing in Customize without us? "Records from a file" (`declareFileImport`) with one step of the catalogue; yes: a company names the type, the columns, the total, the step and the key there, on a type of its own.

## What exists and is reused
- The block: `canonical-model/src/file-import.ts`, `postgres-provider/src/record-file-import.ts` (check, HMAC yes, row IDs from content), `file-import-return.ts`, `apps/web/src/file-import-page.ts`, reader worker `record-file-read.ts`.
- The catalogue `canonical-model/src/step-catalog.ts`; the one transaction of several confirmed steps, `record-writer-transaction.ts` (`commitConfirmedSteps`, `rehearseConfirmedSteps`); one yes over figures, as `payment-run.ts` does it.
- Hand-made and to go: `apps/web/src/opening-bills.ts`, `budget-paste.ts`, their pages in `surface-runtime.ts` and `component-registry.ts`, `postgres-provider/src/opening-bills.ts`.

## The contract
A `fileImports` entry may also say, each optional (an entry that says none of it keeps its bytes):
- `title`, `button`: the words of the link, the page and the yes.
- `columns`: which fields, in which order, under which name; `month` where a date stands for its month. Rows pasted without headings are read in this order.
- `across`: one column for each month (or choice) instead of a row for each.
- `totals`: columns whose sum a person types; it has to be equal for the rows to be saved, or nothing is.
- `same`: the fields that make two rows the same, and `refuse` or `replace` where such a record is there.
- `then`: one operation of the catalogue, run on each record in the transaction that makes it.

The catalogue answers `rowStepsOf(definition, type)`: for each entry the operation, what it asks of a row (`takes`), what it fills, what must be there, whether it posts, and the operation that undoes it. The open-item engine offers `carryIn` ("bring in as an opening bill") and Issue; the stages offer a move. The block names no engine. The provider has one runner of a step on a made record (`row-step-runner.ts`); **TICK-ACT-1 owns the shared runner**: its branch does not exist yet, so this one is written to be taken over by it.

## Doors that change
`/?importFile` (POST: `paste`, more words); `rowSteps` in the surface projection; `record_file_import` stated again (an import of many transactions; rows that replaced). Gone: `?openingBills=1`, `?budgetRows=paste`. No new address.

## Decisions
- **All or none**: a record and its entry, always. One opening entry in a transaction is the ledger's rule (0272), so a list is not one transaction; every row is rehearsed before the yes, and the typed total is checked before the first.
- **The yes** is the HMAC over every row, amount, total and figure read; the step's own grant is made from it inside the transaction, as in `payment-run.ts`.
- **Taking back** runs the step's own undo (Void); a step without one is refused in words. A row that replaced a value stays, and is named.
- A move that posts is not offered: only entries whose engine shows its figures.

## Slices
1. Contract and catalogue. 2. Paste, months, number style, totals, currency said once. 3. Same row: refuse, replace. 4. Then do, and its undo. 5. Customize, assistant, approver. 6. Open bills and budget made again, old code deleted, tests moved. 7. Clicked: another trade from nothing.

## Questions
None.
