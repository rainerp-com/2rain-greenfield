Verdict: REVISE
08ef5b22f4a2dd3e7d78e879f82604370d8c205c

Design read with git only, against the code at that commit. Nothing was run. The direction is right: one register, ordinary buttons, no "on" mark, no new right. Seven places do not hold against the code. None changes the plan as a whole.

## Musts
**1. The wall covers the 24 buttons, not the rest of a part.**
- Journal drafts is only taken out of the menu. Its form, record page and actions (make, ready, post, reopen: `order-entry.ts` 401, `capability-children.ts` 67-69) rest on none of the 24. In a company without Books, a person with the right opens the address and posts a journal. So an unplaced part can be pressed by a crafted request.
- The four statements are read through `?inquiry=` on the company's page (`record-inquiries.ts`); no question is named for them either.
- The other way round: "a part is there when one of its buttons is there" gives a company that placed only "Put account" the statements and the journals too. It did not add them.
- Cure: the register names every thing of a part, not only buttons: button, page, menu entry, statement, list. Each is placed and asked for by itself; the part is only the bundle for one press. The operation gateway asks for the operations of a placed page as well, the query gateway for a statement, the page reader for the page. "Is the part there" is then asked nowhere.
- Test: without Books, the journal form by address, its post, and a statement by address get the answer of something that is not there. With "Put account" alone, neither journals nor statements appear.

**2. Adding a part places buttons only.** The kind writes through `brings`, and that carries acts, no lists (`BroughtActs`, `descriptor.ts` 59). "Bank lines not matched" stands in the part table, but nobody gets it by adding Bank. The brief says buttons, lists and tasks. Bank lines, the closing list and combined companies are mostly lists and reports, so they would need this file changed again.
- Cure: the kind also writes the part's lists, by the change `saveListView` makes. Test: a made-up part with one list and no button is added and taken off.

**3. "Added again, all of it is there" is not what `brings` does.** It writes no button that the page ever had, also when it was taken off (`withEngineButtons`, `before`), and the copy skips a known `actionId` (`apply/engine-buttons.ts`). Bank off and on again gives no button. When a place is full it leaves buttons out without a word, so half a part could be placed.
- Cure: the kind has its own writing: it makes a taken-off button or list active again as a next revision, with the company's words and order; a full place is a refusal that names what does not fit. Test: rename one, take the part off, add it again: the same name and place.
- Say also what "take off" means when the part stands on two pages, and what happens to a list the company made itself over a source of the part. Name such lists before the yes and leave them.

**4. People with the tick "book the months and prepare the bank" lose these three presses.** ROLE-SHARED-1 lets such a role run the months, start a statement and match, by a press made for the company of the page: `previewTickEligibility`, `issueTickPress`, `tickCompanyOf`. The button block asks only `previewTaskEligibility` (`step-engines.ts`, `mayPress`) and refuses them before the engine half is reached. The design does not name this road.
- Cure: the engine half and `mayPress` take the tick road for these operations, for the company that was answered, and the wall stands in `#previewEligibility`, so that it covers both roads. Keep `role-shared-month` with the same people and figures, now through the buttons.

**5. The change for designs that exist cannot be drafted.** Once the new version runs, every draft on a design of the old one is refused: "approve and activate the pending platform upgrade before drafting another change" (`#assertCurrentBase`, `customization-service.ts` 8433, called at 3910). The upgrade waits for the change, and the change waits for the upgrade.
- Cure: let exactly this one through: a change made only of parts whose Tasks stand on that company's page. Prove it before anything else is built on it. If it does not hold, use two versions: the first brings entries and kind and keeps the Tasks, the second takes the Tasks away and refuses a design that has none of their buttons.
- Test: one company with changes and one without any; both keep all 24 the whole time.

**6. "No part here works by the clock" is not so.** A journal with a day to be reversed on is reversed by the clock, straight in the database; the signed-in program has a job for it too (`staff-housekeeping.ts` 168, `ledger_post_next_reversal`). Such journals belong to Books.
- Cure: say in the register and before the yes that what was agreed is still reversed on its day, with the number that is due. Test it with Books taken off.

**7. A company with Bank alone cannot begin.** Every bank step needs a cash account and started books (`bank_account`, 0199). Accounts and books start are only made by buttons of Books, and the wall refuses them. The test "Bank only" could not even be set up. The same holds for Assets, months and own companies.
- Cure: a part may name entries of another part that it needs. Adding Bank then also places "Set books start" and "Put account", says so before the yes, and leaves them where they stand already. With the first must cured, no statement and no journal comes along. Taking off Bank leaves what another part still needs.

## Shoulds
1. Stock is missing in the table of taking off. After a design change that touches a stock action, a person has to press "Set up stock accounting" again (STOCK-BOOKS-CARRY-2). Without the part nobody can, and that action refuses. Say it.
2. The way in for checking a release: a fact given where that gateway is built (`release-verification-service.ts` 849), never something in the request. The gateways of workflows and of Customize keep the wall.
3. More than 16 in a place, and the new kind, need a reader number. Name it; an older program must refuse such a design.
4. A company's own button that starts a Task of the company page (`target.kind: operation`) names a Task that goes, so its upgrade is refused. Say how it gets the new button.
5. "Book the months that are due" is written today onto the Task by `open-item-posting.ts`. The entry takes the operation's own name, or the button says "Recognize revenue" to who books prepaid costs.
6. Sentences that send people to "the company page, Put account" (stock difference, supplier credit, tax) would lead nowhere. Name the act, and say it has to be added.
7. The names of the parts stand in the assistant's second step, not in the first call. That call had about 130 bytes left in batch 286; later parts must cost nothing there.

## Can be left out
- The automatic draft for old designs, if must 5 is hard: refuse the upgrade in words and offer the filled-in form. No company is live.
- The second ready-made set in the first slice: one proves the way.
- Several places at once for one part. One page for each press is enough.

## Answers to the three questions
1. **Yes, one wall is enough.** A part is no right; rights and separation are still asked by the database. It has to cover what must 1 names.
2. **Yes, it waits on its release**, with the way of must 5.
3. **Yes, stock is a part of its own.**

## Looked at, and fine
- A part gives nobody a right: rights are asked at the button, the review and the press, as today. Named by the release, never by the request.
- A press that was done and whose answer got lost is still told after the button is gone (`already`).
- No second way to place a button: the kind writes the ordinary ones, with must 3.
- The Sales tax page as one named exception, on the debt list.
- An open reconciliation and a running spread: nothing is lost, and the sentences are right. Reports go on adding up.
- Rule zero: no block knows a part by name, and `anywhere` lets it stand on a type made this morning. The made-up part in the test is the right proof; give it a list too.
- One test base with every part placed, and helpers instead of hundreds of edits: right. That base has to go through the ordinary change, as written, and not through a back door.
- Cards, sign-offs and later parts: with musts 1, 2 and 7 they need an entry in the register and no other change.

## Not read
The 320 test files one by one, the SQL of all six parts, and what the pages cost in time.
