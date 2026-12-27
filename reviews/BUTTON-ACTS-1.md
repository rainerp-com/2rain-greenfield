Verdict: REVISE
CONTRACT: CHANGE FIRST at cd72d29bb67446b4b34c6773982d66c79f5e6787

Only `step-catalog.ts`, `step-engines.ts`, `popup-actions.ts`, read against the engines of INTERCO-STOCK-1 and INTERCO-BILL-1. Reading only; nothing was run. The page code was not reviewed.
**In it:** one catalogue and one engine half (1); rows by source ID (2); ask types, repeating lines, dependent asks, parts, results with links (3); going on in parts (5); idle buttons and the entry's version in the digest (6); three buttons for each place (7); one walk of the design for all entries, handed to each page (8); `onlyByYes` and `notAStep` (14d); the six places (18). Point 4 is in only partly: see B.
**Named after one engine:** nothing in the general half. **Walk per button at a change:** no.
Six small changes before anybody merges it; all but B are optional additions, so stored buttons keep their bytes.

**A. Place (18).** `place` exists only on the target `engineAction`. "Close" or "Issue" over ticked rows is an ordinary operation (`move` and `issueBill` have no engine button), so TICK-ACT-1 cannot say it. Change: optional `place` on the member itself, for every kind of target; absent = record. TICK-ACT-1's part goes beside it.
**B. Done already? (11).** `didBefore` looks for a receipt whose key IS the form's key. The company move writes under keys derived from it (`uuidV5(recordId,'company-move|make')`), the bill likewise (`openedRecordKey`). Example: 5 pumps are sent, the answer is lost, the same form is sent again: no receipt is found, the stock differs, and the page says "Something changed. Nothing was done." The person sends 5 more. Change: `did(view, thing, requestKey): Promise<StepDone | null>`, asked first; the receipt is the fallback. An act that has only derived keys must have it (unit test over the entries).
**C. What it locks (14b).** `StepLock` can name a record only. A company move holds stock (company, item, place); a bill or payment holds a party's key and the entry's accounts. With `null` they run one at a time only, so ten ticked invoices could not go in one yes. Change: a union: `record`, `stock` (company, item, place), `key` (text), `entry` (company, for the journal plan).
**D. Several in one act (14c).** `read` takes one thing. "One payment for three bills" cannot be said. Change: optional `readGroup(view, things: {thing, answers}[], given)` with the same answer as `read`; optional `version` on `StepThing`; the group is known by its records and company.
**E. Where it is offered.** `byOperation` and `byField` give one record type each and see one operation or field. "Send goods" stands on an item and on a place and rests on three operations; "Make the bill" is offered by the company's own `ownCompanyBills` part and rests on the create operations of another type; a list over a source has no record type at all. Change: optional `byDesign(index): StepOffer[]`, where `index` is built in the one walk (operations by type and effect, fields by type, the design's other parts by name); a `StepOffer` names a record type or a source.
**F. Rows and companies.** `open` refuses a row that stands for no record or whose ID is no UUID, and `buttonsOf` drops a page without a record type. `mayPress` asks the operations in the thing's own company only: on a shared item (no company) somebody with the right in company A alone is refused, since a question without a company needs the right everywhere. Change: a row's `recordId` may be null and its ID a bounded text; an entry may say `company: {ask: 'from'}`, and the rights are asked in the company answered (before that, the button shows if they hold in any of the person's companies). `may` still asks the second company.

**With A to F:** TICK-ACT-1's runner, a row of an imported file (a made record, its columns as answers) and both intercompany acts fit without another change.
**Conditions (16):** none in the member, and rightly no language of its own. An optional `when` in SMART-LIST-1's language can come later; say so in the record.
**Say in a comment:** `run` joins an open `commitConfirmedSteps` (all or none; an import's record with its step); an `inParts` entry never does.
**Filed:** `there` and `may` for many rows at once (30 rows are 30 questions now); a unit test that `onlyByYes` goes with `notAStep` and never with `proposable`.
**For the orchestrator to rule:** 14(d) says no import and no step starts an act that posts. IMPORT-BOOKS-1's `then` ("bring in as an opening bill", Issue) posts under the person's yes to the import, and `takeStock` and `issueBill` post today as steps of a reviewed list. I advise: allowed where that same yes showed the figures and the entry says `posts`; never from a company rule or unattended.

---
# The earlier design read, of fffff7b6bcfef55aaa4c7deff4af128bfc6452e9 (verdict REVISE; its cures are rulings)

Design read of `docs/execution/packets/BUTTON-ACTS-1.md` (39 lines, the only file added) against the code at that commit, and the records of TICK-ACT-1 f3e4643c3c, SMART-LIST-1 bbedd49c96, IMPORT-BOOKS-1 eb19fe0cdd, INTERCO-STOCK-1 528ce57784, INTERCO-BILL-1. Reading only; nothing was run or timed.
The direction is right: the button is saved design, no new address, three pages deleted, no new right. Eight points before `contract(ENGINE-ACTIONS)` is pushed, because other lanes will build on it. Go on meanwhile with: the hand figures as red tests, the list of private doors, moving the old tests.

## Blocking

**1. A second catalogue beside the first.** `ENGINE_ACTIONS` is a new table with its own entry shape and its own gateway list. TICK-ACT-1 extends the entries of `STEP_CATALOG` (`ticked`, `settle`) and registers engines through `runtime/src/tick-engine.ts`; IMPORT-BOOKS-1 adds `rowStepsOf`; SMART-LIST-1's table says `step-catalog.ts` is the ONE answer to "what can be done".
Example: "Make the bill at the other company" behind a button and on ten ticked invoices would need two entries and two adapters. That is the private wire of RULE ZERO 4c.
Cure: the new parts (`on`, `asks`, `offered`, `reads`, `again`, `undo`) are optional parts of `StepCatalogEntry`; Move a line, Correct time, Remove time, Give numbers are kinds in `STEP_CATALOG`; one registered engine half (`read`, `run`) that TICK-ACT-1's runner calls for each row. An older entry without `asks` says in words why it stands behind no button, and the whole-catalogue test covers it too. Push this contract first and small.

**2. `on: 'timeEntry'` names one engine in the shared words.** The next engine with rows of its own (a booking, a posted line, a repeating journal) has to widen the list again.
Cure: `on` is `record`, `line`, `list` or `{ row: <sourceId> }`, the source ID of `engine-sources.ts` (bbedd49c96); a time entry is a row of a source the time engine declares. Take that commit by merging it.

**3. It cannot carry the two acts between companies.** Measured against `company-moves.ts` and `own-company-bills.ts`:
   a. *What is asked.* `choice`, `minute`, `text` are not enough. Sending goods asks two companies, two places, and up to 100 lines of item, quantity and lot or serial number. Missing: a searched record, a company, quantity, amount, day, yes/no; a group of asks that repeats (lines, with a limit in words); a choice that depends on an earlier answer (only places of the chosen company).
   b. *The right.* "The operation whose right it takes, in the thing's own company" is one right in one company. Both acts need rights in BOTH, and `intercompany_post` is no operation of the catalog.
   c. *Offered.* `offered(definition)` answers for a type. "Make the bill" stands only on an issued invoice whose customer is an own company, and who holds one company may see no button at all.
   d. *What is read and what was done.* The review needs tables (lines, both entries, totals for each currency, amounts withheld), refusals with the engine's own sentence (names, days: `companyMoveSentence`; Move a line has them today too: `SAID`), and a result with links to what was made. The contract has no result.
   Cure: the engine half has `may(view, thing, answers)`, asked at offer, read and run, which names no reason to who may not; `read` answers with general parts (words, was/becomes, table, totals, withheld) or a refusal with its sentence and way out; `run` answers with words and links; `undo` is another entry or words. The member's `operationId` becomes "the operations it rests on", one or more. Prove it with an INVENTED entry in the test that has every kind of ask, lines and two companies. Do not build the two acts: their lanes add the entries.

**4. The press compares before it asks "did I do this already?".** Contract 3 compares the digest before the engine runs.
Example: goods are sent, the answer is lost on the way, the browser sends the same form again. Stock is lower now, so the person reads "changed, read it again", says yes on a new form, and the goods go twice. The engine itself would have found its own request key (`company-moves.ts` makes every ID from it).
Cure: the order is right, then the stored receipt of this form's key (say what it did), then the digest, then the engine. Every entry that posts, moves stock or changes time compares the same digest again under its own locks; "where it holds some" is not enough, an entry that cannot says so and is no money or stock entry. Move a line does it today (`agreed`); for time, stage and approval stand on the review but `time_apply` compares only the entry's revision: say which differences are caught before the run only.

**5. Give numbers breaks on its own second part (Q2).** One yes runs in parts of at most 1,000 records or 3.5 s, and the page goes on by itself (`NUMBERS_PER_PRESS`, `data-numbers-go-on`). With the count in the digest, 1,500 records become 500 after part one, and part two is refused as "changed". Today only the release is compared.
Cure: the count is shown, not compared; and the contract gets a general "goes on" (`run` may answer with a place to go on from and the sum so far, under the same yes). Test: more than one part, one yes, every record numbered once.

**6. A changed design or a changed engine must make a button idle, not break the company.** The record says "idle", the code throws: `resolvePopup` ("unavailable", "contract changed") fails every later change through `surface-workspace.ts:111`; `popupDeclarationProblem` does the same when a release is staged; `upgrade-replay.ts:354` stops on a changed contract. Example: a later version of Move a line asks one thing more, or a company takes the planned cost off; its next change, about something else, is refused because of the button.
Cure: the compiled button holds only what the design stores (entry, its contract digest, words, asks), never the entry's text; a missing or changed entry is idle, with a sentence in Customize and the way out, at all three places. The digest of the yes covers the button's `revisionId` and the entry's contract. Tests: engine turned off; an ask added to an entry after the release; the button retitled or its asks changed between showing and pressing is refused and read again.

**7. Buttons that write themselves meet the limit of three.** `compiledPopups` refuses more than 3 active buttons on a page. Correct time and Remove time take two.
Example: a job page with two buttons of the company's own: turning on Correct time is refused with "conflicting action IDs, positions or button count". At an upgrade the old changes are replayed, so a company that has had it on for months would fail its whole upgrade.
Cure: the limit counts for each place, and buttons of a line or a row do not count against the page's. The written button has IDs derived from type and entry, never random, so that a replay gives the same bytes and a later rename still finds its predecessor. Say in the record what a company gets that has the engine on already, before its page is deleted, and test that upgrade with three own buttons.

**8. Cost at every change is not mentioned.** `offered(definition)` for each entry and each button is the shape of today's fault (26a51e276e: once per link, 133 s against 90 s). `popupOptions` already walks every operation for each record page, and runs in normalize, projections, admission, offers and replay; until now only pages with a button paid, now every timed, numbered or stocked type does.
Cure: one walk per definition for all entries, looked up by type; asked afresh for each call, as `linkReferencePaths` (22a3e4c8a3) does, because a change goes on changing the design. A test that counts the walks (no clock) with 100 types and 100 buttons, and the largest change timed once before and after, in the record.

## The member and the proof (small, part of the same contract commit)
- The record says heading and buttons are the company's own words, but the member stores one label. Name the fields: title, button, yes, words and order of the asks, the place, and a starting value (`constant` or `recordField`, which `PopupRevisionSchema.inputs` already has: a button "Send to South" with the company filled in). Review lines may be reworded by nobody and taken off by nobody.
- The place on a list, a line and a row: `popupOptions` knows only the command bar of a record page. Use the bar of TICK-ACT-1 and the row buttons of SCREENS-UPGRADE-1 (`rowButtonsHtml`), no third place; say where they meet.
- RULE ZERO 11: slice 6 says "a company's own types". Write it down: a made-up record type, its lines and its list, named nowhere in the code, in the whole-catalogue test and in the clicked proof, two trades.

## Answers
Q1 yes: who may change the design may name, move and take off a button without holding its right (`customization-service.ts:3323` and `:4293`, for `engineAction` only); the approver reads which right it asks. Q2: point 5. Q3 yes, said in words by the entry.

## Filed
- The hand figures of the brief (126.00, 58.80, J-0101 to J-0103) are not in the record yet.
- Other readers of `popupActions` need a line each: `withheld-fields.ts:85`, `booking-states.ts:426`, `billing-binding.ts:941`, `own-numbering.ts:193`, `render.ts:2912`.
- The assistant is told buttons through `availablePopups` (`session.ts:773`), which drops one without a task: keep it so; it may draft the button, never press it.
- A form sent with a wrong value keeps what was typed, as Correct time does today (422).
