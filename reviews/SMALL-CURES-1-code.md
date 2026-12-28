Verdict: REVISE
eabfa11daa77c9c55597ff1ba5c404102b11b0be

# SMALL-CURES-1: independent code review
Range `462244ce2..eabfa11da`. Read with git only; no test was run by the reviewer.

## Blocking

### B1. The Sales tax page breaks where it used to explain a wrong account name
- Where: `packages/postgres-provider/src/ledger-capability-executor.ts:1222-1257` (`#priorRefused`), against `apps/web/src/tax-settings.ts:1148-1187` (`ledgerReason`, `taxRefusal`) and `:1646-1651`.
- Case: Birch Rentals has account 2320 "Tax B collected". On the Sales tax page Ana chooses the account of Tax B, types 2320 and "Tax B Collected", says "is already in the books", looks, and presses Yes. The same happens for "is new" with a code that is already in the books.
- Written now: the page uses the ledger's own Put account operation. The executor replaces the error `ledger.priorChanged` by a new error with only a sentence, without the old one as its cause. `taxRefusal` finds the refusal by the name `ledger.priorChanged` in the message or its causes, finds nothing, returns null, and the page rethrows. `app-server.ts` (last catch, about 2367) then answers 500 with the general "unavailable" page; Ana's form and the reason are gone.
- Right: 422, the form still filled in, and "The books of this company have no active account 2320 with the name ..." or "There is already an account 2320 ... Choose “It is already in the books” ...", as before the lane.
- Tried to disprove: `ledgerRefusalSentence` does not list this name and would not find it in the sentence either; `accountConfirm` (`surface-runtime.ts:18612`) passes the error on as it is; `tax-settings.ts` is not changed by the lane; the page finds its operation by `LEDGER_ACCOUNT_PUT_CAPABILITY`, which this executor serves. An older test asks for exactly this: `test/postgres/sales-tax-clicks.test.ts:807` (`/no active account 2320 with the name/`), not changed by the lane. By reading, it must now be red. No money is written wrongly.
- Smallest cure: throw the sentence with the first error as its `cause` (`new Error(sentence, { cause: error })`, same code); `ledgerReason` already walks causes. Check that the ordinary Put account page still shows the new sentence and not the words listed for the cause. Then run `sales-tax-clicks.test.ts`, and add the "is new, but the code is taken" case.

## Filed
- F1. `surface-runtime.ts:18032` `stageStop`: the same code is also raised when the HEADER of a line is not in a state in which its lines move. On a line's own page the sentence then names the line's own stage, or says "this". With two compared choice fields the first with a label is named, which need not be the one that failed. A condition that is no stage is worded as one. Cure: name the stage only when the record itself was refused and one field is compared; else the general half.
- F2. `prior-words.ts` `priorSentence`: when a current name was written for an account that does not exist, it says "is not what account 2310 has now ... write both as they stand there". There is nothing to write. It should say that this company has no such account.
- F3. `field-value-format.ts` `choiceWords` reaches the CSV export (`surface-runtime.ts:8826`): a text field offered as a choice now leaves the file as its words ("30 days") and no longer as its kept value ("net30"). The comment there still says that only an enumeration's label does so. Whether a file import takes the words back was not followed to the end. Also, where two forms word the same value differently, the last form wins.
- F4. `choice-names.ts:335-400`: `alike.set(name, [...old, record])` copies the list each time, and the search for the best telling field writes every record out for every field. Thousands of lines with one name ("Goods") cost quadratic time per page. Cure: push onto the list and cap the group.
- F5. `choice-names.ts`: a long note may be put whole into an option. Cut it at about 80 characters.
- F6. Figures in the menu (`previewListFigures`): the preview asks withheld fields of the listed query only, not of the fields a figure sums, and not the own-records limit. Some lists are therefore still offered and then refused. Nobody loses a list that opens.
- F7. For the join with ROLE-SHARED-2: `offeredSurfaceOperations` (`surface-runtime.ts:4986`) asks `previewTaskEligibility` only. If editing a shared contact becomes possible by a role's tick, "Edit" would vanish for its holder. Ask the tick preview too when the two meet. Not a fault in this range.
- F8. The Merge link also leaves the overflow menu where there is no lifecycle form and nothing else in it. Merging needs the archive right as well, so nobody who may merge loses it.

## Checked and found right
- Money. 0393 against 0375, the newest older text of both functions: only the new block in `open_item_line_accounts` and one statement in `open_item_credited_roles` differ; no line is lost and no grant changes. A blank kind is taken from the account of the own company, active and of an allowed kind; all older checks run after it. A credit cannot say its own account beside a source line (the compiler forbids it) and goes back to the account that was booked. New tests cover two accounts, a part credit, the rest, a void, another company's account, a switched-off account, a kind that is not allowed, and no account at all.
- The eight controls of the restated functions name 0393 instead of 0375. One has a longer original and replacement, because its text now stands twice; its meaning is the same. One names the new test too. BOM-5's two controls changed only their indentation. None is weaker.
- Older tests. Journeys choose a line through `lineOf`, which still needs exactly one offered line with those words. `surface-data-binding` turned "shows the capability code" into "shows no code", and its company check still allows only the one company. `ledger-close` and `ledger-books-by-hand` call SQL directly, so their `ledger.*Changed` names stay.
- Offers. The preview asks what the press asks, with the same company; the press does not use the shortened list. Company steps by tick stay.
- Told too much. The first day of the books and the closed day are read through the review function that asks the books right; without it nothing is told. Stages, names in a fill and choice names are read as this person.
- Rule Zero. No page, list, form or button of ours, and no type name in runtime code. The proof runs on made-up types. No new grant, right, role or table.

## Not read
Golden renders beyond which entries changed; the CI time table; the snapshot beyond the two restated functions and a reordering of two overloads of `attest_booking_approval`; whether the review of journal lines escapes every value; file import of a choice's words (F3).
