Verdict: ACCEPT
932ebd369defc1d3bc6ce83259a4c38b78458f2e

## Difference to 932ebd369d
Only f9dc48f27f..932ebd369d was read, with git; nothing was run. Five commits, one of them program (bab97ef6de), none of the database. The rest is the record, the list of ONE-COPY and one test. The first read (`BATCH-300-join.md`) stands for everything before, its traps with it.

## Musts
None.

## Shoulds
1. **The new rule has a test and no control, and half of the promise has no test.** `test/unit/role-shared.test.ts` holds: the closing under the name `shut_up_shop` belongs to the box, the opening of the books to none; an older case holds that in our own design the box opens `bookkeeping_books_close` and nothing else. Missing:
   - another press that is NAMED `bookkeeping_books_close` and does something else gets no box. By reading it is right (the list of names of this box is empty). If somebody puts the name back into `presses`, every test stays green, and a company's own press of that name would go by the box as far as the program asks;
   - a control, which rights have to have: `capabilities: ['northstar.ledger:capability.ledger_books_close']` in `role-choices.ts` exchanged for `..._reopen`, red in that test, and the name back in `presses`, red in the missing case.
   Both are unit tests; the next batch can bring them. No case closes a month on PostgreSQL in a design with another name.
2. **The database still goes by the name when it asks whether a role was restricted.** `ledger_boundary_access` (0448, line 265) asks `role_press_held('closeMonth', company, 'bookkeeping_books_close', NULL)`. The right and the box are asked rightly, whatever the press is called. Only the last part, "Restrict an action for a role", is looked up under that one name. Case: a company calls its closing `shut_up_shop`, gives Ann's role the box and restricts that press for her role. The program refuses her (`current-policy.ts`, the marks of a restricted role are left out); the database, the second net, would not. The other way round, a restriction on another press with our name would make the database refuse a closing that is allowed. No harm today: the program stands in front, the box is closed, and the shipped design has our name. Cure, with the next migration that states this function: take from the live release the presses whose capability is `ledger_books_close`.
3. **The box "prepares the month" still knows its three presses by name** (`presses` in `role-choices.ts`, and 0401 in the database). It is the same fault, older than this batch. Cure both boxes together.

## Answers
**Does every way in ask the same press the same box? Yes.** All seven places that ask read the press through one function (`pressOfOperation`) from the design in use: the page of the company and its Tasks (`tickCompanyOf`, `mayPress`), the form that is sent (`surface-runtime.ts`), the button placed on any page (`company-act-step.ts`, by `previewTickEligibility`), the press itself in the operation gateway, the live decision (`current-policy.ts`), the role form (which boxes are offered) and the sentence about rights that do nothing. No call with the bare name is left.
- The live decision gets the press from the catalog of the release, by the ID in the question. The bindings of pages, Customize, the check of a release and workflows all hand that catalog over. If a press is not in it, no box answers: closed, not open.
- **Assistant, workflow, bulk, import:** none goes by a box, as before. A box counts only for a press a page made its own for one company (channel `UI`). Under the ceiling of a workflow the marks are not asked at all.

**Can a press that opens the books, or closes for another company, pass? No.**
- Opening is another capability (`ledger_books_reopen`); it is in no box, and the database lets the box pass only for the right `books_close`.
- Another company: the invocation names one company, the ledger's own answer has to name the same, the role has to be held there, and the database asks it again for that company. None of these lines changed.
- "Close a year" is the same capability with the last day of a year; the box includes it, and its words say so.

**A company's own design.** With the closing under another name the box is offered, the button works and the press goes through, in the program and in the database. A press named `bookkeeping_books_close` that does something else gets none from the program; the database never looks at such a press there.

**One thing wider, harmless.** `tickCompanyOf` now sees also what a press makes. A page of the company itself that carries "add a customer" would let a role with the box "Adds customers and suppliers" press it there. That is the same box, in the same company, with the same limited fields; the shipped pages have no such press.

**The words match.** The box says: closes on the page of its own company, through a day, a month or a year, never opens again. That is what the capability does. `ai-draft-kinds.ts` did not need to change.

**The rest.**
- `booking-slot-reads.ts`: a type written out, nothing at run time.
- The list of ONE-COPY is exact for this tree, counted by script with its own four patterns; it only lists. It grew by what 295 and 299 brought, as asked.
- The control `b300-return-beside-the-money-of-the-books` names a fuller sentence, and that sentence stands once in its test.
- All 9,358 controls are there, each text exactly once; no test name is gone; no limit raised.
- The record says BUILT, names what is live from the first day, and the condition of sales abroad before filing: shoulds 1 to 3 of the first read are done. It names five kinds of test that were red on its base already; the full run has to say that 299 cured them.

## For the next merge
All five later branches still have `tickCompanyOf(record, operationId)` and the box by name. Where git joins by itself the text of here wins, and a new call with the bare name does not compile, so it is loud. With 298, `role-choices.ts` and `role-choice-words.ts` conflict: keep `capabilities` and `pressOfOperation`.
