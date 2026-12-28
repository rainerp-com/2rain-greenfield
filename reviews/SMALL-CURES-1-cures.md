Verdict: REVISE
5c58a2455a999efa4cf968205b387f87264d2329

# SMALL-CURES-1: the cures, read again
Range `eabfa11da..5c58a2455a`: the two own commits and the hand-made part of merge 7beb3a56ea (it holds the cures). Batch 283's own work was skipped. Git reads only; the reviewer ran no test.

## Blocking

### C1. The cure of F3 puts program IDs into the exported file
- Where: `apps/web/src/field-value-format.ts`, `valueInFile`: `if (choiceWords(view, fieldId, value) !== undefined) return value;`, used by the CSV export (`surface-runtime.ts`, `exportDeclaredList`).
- Why: `choiceWords` answers for every field that a document form shows as a choice, not only for text fields. A real choice field (an enumeration) is written into such a form with its option IDs as values: `packages/customization/src/apply/editor.ts:175-200` (`editorField`) does so for every choice field on the form and the lines of a company's own table (`apply/line-table.ts:305,311`, `apply/field.ts:429`). `schemas.ts` says the same ("a choice over an enumeration offers option ids").
- Case: a company makes "Kettle rounds" with a choice "Condition": Good, Worn. It lists the rounds and exports the list. The page says "Good". The file now says `acme.kettles:option.condition_good` or the like. Before the lane, and at eabfa11da, the file said "Good".
- Tried to disprove: `declaredCellText` gives a plain field straight to this function and does not use `displayValues` before it; the enumeration branch that writes the label comes after the early return and is not reached. The import takes an option by its ID as well as by its label, so no value is lost on the way back; but a person, a spreadsheet or another program reads a code. It is also against the function's own comment and the lane's point 5.
- The new test covers only a text field (`inventory_transaction_reason_code`), so it does not show this.
- Smallest cure: return the kept value early only when the field is no enumeration (`presentedField(view, fieldId)?.kind !== 'enumFieldType'`). Add an enumeration that a form offers as a choice to the same test: the file says its label, and the import gives the same option back.

## The rulings
- B1 cured. The first error stays as the cause and `ledgerReason` finds it. The click test now also has "the code is taken", with the form still filled in. The only other readers of the two names are the word table (`refusal-words.ts`) and `prior-words.ts`; neither is harmed.
- F1 cured. The engine says when the header stopped the line, and the page names the header's stage. Of several compared fields it names the only one that would let the press through, else none. The header and its name are read as this person.
- F2 cured. Whether the account exists is asked through `ledger_report_page`, which asks the books right itself. Without that right, or with too many accounts, the sentence claims nothing it does not know. The currency given does not matter: all accounts are listed.
- F3 cured for text fields only, see C1.
- F4 cured: the group is pushed onto, 5,000 lines are measured, long notes are cut at 80.
- F7: the tick preview (`previewTickPress`) is not in this base, so nothing to build; but the record has no line about it under a Join heading.
- Snapshot: the moved `attest_booking_approval` is gone. Against b3fdd18bc only the two restated functions differ. The migration is 0394, unchanged in content; nothing in 283 restates its functions. The eight controls name the new file and are otherwise the same.
- The last commit moves the header's details out of `requirePrecondition` to its caller, so older controls fit again. The check itself is unchanged and still refuses with the same code and message.

## Filed
- When a line is refused because its header is archived, the sentence says so also to a person who may not read the header (without its name).
- The record: the "Unit" gate still says `UNITLINE`; "Where this stands" and the gates speak of the time before the merge and the cures; the Join line of F7 is missing.
