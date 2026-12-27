Verdict: REVISE
eb19fe0cddf68141a5d9ea3f18987248c2f65531

Design read, from git only; nothing was run. Base 8ff7509bb. No code of this lane exists yet.
The direction is right: the one block is widened, title, button, columns, order and key are the company's own, and no page is added. Each opening bill is one entry against the opening account, which the ledger itself enforces (0272), so the books balance after every single row. That one opening entry stands alone in a transaction is true (`ledger.oneEntryPerTransaction`).

## Blocking
1. **"Or nothing is saved" and "a list is not one transaction" contradict each other.** Example: customers 1,200.00 and 300.00, typed total 1,500.00. Between the check and the press somebody uses the second number. The first is posted, the second refused: 1,200.00 stands and the total said 1,500.00.
   Cure, four sentences in the design and a test for each: the press rehearses ALL rows again, compares with the yes, and only then writes the first; a row refused after that stops the rest; the page names what is in and what is not, with both sums, and never says "done"; the same list again brings only the rest, and the typed total counts every row of the list, those there already and those refused included. One typed total for each currency, never one across two.
2. **A step that posts can run twice when no key is chosen.** The record of a row comes from its cells AND the headings (`recordIds`). The same three bills with "No." renamed to "Number", or first as a file and then pasted, are three new records. An opening bill is saved by its unique old number (0155); an ordinary Issue is not: three invoices of 500.00 become six.
   Cure: `then` with an entry that posts requires `same`. With `same`, the record's ID is made from company, type and the values of those fields, so the primary key refuses the second. The key is asked again inside the writing transaction, under the import lock.
3. **`replace` is not limited.** Two people paste June at once; or June stands twice; or the record found is issued already; or the person may add but not edit; or may not see the record found.
   Cure: replace is the type's own Edit, with that person's right to edit, on the revision the check read. It is refused for a record that is posted, issued or signed, and where more than one record fits. It never stands together with `then`. The check shows the old and the new amount (2,000.00 to 2,100.00). A match the person may not see is refused as "cannot be brought in", without saying that something is there.
   "Take back" leaves the replaced row: name it with its old amount, so that a person can put it back.
4. **One deed is described three times, and there are two runners.** This design adds `rowStepsOf`, TICK-ACT-1 adds `ticked`, BUTTON-ACTS-1 adds `ENGINE_ACTIONS`, all in `step-catalog.ts`. "Bring in as an opening bill" would be known to the import alone: a private wire. TICK-ACT-1's design is pushed (f3e4643c3c), so "its branch does not exist yet" no longer holds.
   Cure: `carryIn` is an ordinary entry of `STEP_CATALOG`; what it asks, shows, posts and what undoes it stand on the entry, for every block. The engine joins through TICK-ACT-1's `tick-engine.ts` (a group of rows in; figures, sentences and what was made out). No `row-step-runner.ts`: slices 1 to 3 first, slice 4 after TICK-ACT-1's contract commit is merged.
5. **Which types open is not said, and today's answer is no for both pages.** `fileImportRefusal` refuses the budget's type (`file-import.ts:101`) and every type that bills. If any `then` lifts the refusal, "move to Ready" would open invoices or slips too.
   Cure: name the function as a door that changes. A type that books is opened only by an entry of the very engine that books it, and only for that page. A type whose figures are only read (a budget) opens without a step, but asks for `same`: two rows for one month make the budget disappear from the statement (`ledger-budget.ts:135`). The refusal goes by what the design declares, never by a type's name.
6. **One page for each record type.** `fileImportSchemas` refuses a second entry for a type, so a company cannot copy its page or have two. Example: on its invoices "Open invoices of the old system" (brought in) and "Invoices from the web shop" (issued).
   Cure: an entry has its own ID and is unique by it; an older entry without one keeps its bytes. Each import stores which entry and which step ran. Taking back runs the undo of THAT step, also when the page was changed since.
7. **Cost at every change.** `fileImportOffers` asks `fileImportRefusal` for every record type, and each time that turns every document template into text and walks all actions, links, queries and lists. A `rowStepsOf(definition, type)` for each type and entry multiplies it. All offers are also built inside the sandbox by `requireBaseQuantity` (`customizationTargets`), where 63 s of the 90 s are used.
   Cure: one index of the design, made once and used by the refusal, the steps and the offers. A test that counts walks: the same number for 10 types and for 200.

## Answers to the six questions
1. General: yes in what a company sees; points 4 to 6 make it true underneath. 2. Preview and the yes: good (every row, amount and figure in it). Exactly once and taking back: points 1, 2, 3, 6. Opening balances: always balance. 3. Rights: point 3, and the first line under Filed. 4. Point 7. 5. Planned in slice 7; see Filed. 6. SMART-LIST-1: no clash; the import reads no source. The clash is with TICK-ACT-1 and BUTTON-ACTS-1, point 4.

## Filed
- The step's own right, and the right to undo it, are asked before a row is read; without the first the page is not offered, without the second "take back" is not.
- Taking back an opening bill is Void: refused after the cut-over is sealed or when a payment stands on it. Say per row what stays and why, and that the rest is taken back.
- Slice 7: the type clicked together must be made up and run a step that posts, a typed total and `replace`; a page without a step proves too little.
- Say the most rows of a page whose step posts. The block takes 100 and one write has 15 s; the hand-made page takes 50.
- Pasted rows without headings: too many or too few cells are refused by their line, as `pastedBills` does today, never shifted.
- `across` and the month reading take over `budget-paste.ts` whole: "Apr 27", a heading that stands twice, an amount under no heading, a total row left out and named, "-" named as no amount. Move its tests as they are.
- Name shown for "Records from a file" pages that exist today: an entry without `title` keeps today's words.
- `record_file_import` takes at most 400 records and checks each by the press that made it: with many transactions each row registers itself in its own.
