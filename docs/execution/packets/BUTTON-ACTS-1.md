# BUTTON-ACTS-1: any act of any engine behind a company's own button

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/BUTTON-ACTS-1` from `packet/BATCH-281` 8ff7509bbb. Critical: money read, rights, company separation. No PR, no full run. Review: ACCEPT at 9b66081c6d, both halves (3490b142b7; engine 99edcaf281), points 49 to 52 read at 95fe029f62 (1687b22a1b); before that REVISE with one point at 495f6ad6c1 (f18adbbe93): buttons are now stored when drafted.

**The test of RULE ZERO.** Blocks: the button block (`addPopupActionRevision`), the general form and the general review. A company makes, renames, orders, copies and takes off the same buttons in Customize, on its own record types, without us. The three pages failed the test; they are deleted.

## Blocks near this one
| Block | What happened to it |
|---|---|
| Button of a record page (`addPopupActionRevision`) | widened: places, acts of engines, words, order, starting values |
| `STEP_CATALOG` | widened: one catalogue; an entry has `button`, or says in words why it has none |
| `engine-sources.ts` (SMART-LIST-1 bbedd49c96, merged) | used: a time entry is a row of the source `northstar.time:source.entries`; its reading half is SMART-LIST-1's named slice, so nothing is registered here |
| Task sheet of a record | left: a Task writes its own steps; an engine reads, answers in parts and compares under its own locks |
| Row buttons and looks of SCREENS-UPGRADE-1 (PR 379) | they meet at `lineLink` and `renderTimeEntries` (`stepButton`) and at `popup-actions.ts`: the join draws these buttons with its `rowButtonsHtml` |
| Conditions ("when is a button there") | none here and no language of its own: `when` comes in SMART-LIST-1's language |

## The contract (`contract(ENGINE-ACTIONS) 2` 6c459ef95d, `3` 4a38c1a4a2, point 41 e905e90596, points 49 to 52 a5dc4abd32 and 95fe029f62)
1. **Entry** (`step-catalog.ts`): `on` (record, line, list, or a row of a source), `asks` (nine types, groups of lines, one that hangs on another), `offered` (by operation, field or the whole design; one walk for all), `reads`, `refusals` in words, `again`, `undo`, `compared`, `keys`, `company`, `inParts`; `notAStep`, `onlyByYes`.
2. **Engine half** (`step-engines.ts`): `may`, `there`, `read`, `readGroup`, `run`, `did`, `soFar`, `locks`, `companies`. It answers in general parts. `serving-gateways.ts` hands over the list.
3. **A yes**: did this very form of this person do it already (told also when the button or the right is gone since); the right; one digest of release, button and what it was, thing, answers and everything read; then the engine, which compares again under its locks where it says so. After every refusal the first question is asked once more. A wait that ran out or a lost answer is "not known yet": the page offers "Look again" first and then the same yes, and so does a fault while asking an engine whose keys are its own; a form keeps one key until it has done its work. Above every yes stand our name of the act, that it pays, posts, sends, books or moves stock, and what the company filled in; the approver reads the same.
4. **Member**: `place` on every button, `part`, `words` (title, yes), and for each ask its words, order, a fixed or a starting value. A release compiles nothing from an entry: one that went or changed makes the button idle, said in Customize with the way out, and stops no later change and no upgrade.
5. **Web** (`step-button.ts`): one form, one review, one result, drawn by the kind of part. The button posts to the page it stands on.

## Made again, and deleted
| Page | Now |
|---|---|
| `?moveLine=` | `moveLine`, beside each line and on the line's page |
| `?correctTime=` | `correctTime`, `removeTime`, beside each entry |
| `?numbers=` and the note on the list | `giveNumbers`, above the list, with how many wait |

The change that turns an engine on holds its buttons, whole, from the moment it is DRAFTED (`engine-button-draft.ts`); applying it copies them and asks no catalogue. A design stored as the base wrote it gives the same digest as on 8ff7509bbb, for all three kinds; a better word, one question more or an entry that goes changes no design and stops no change and no upgrade (`engine-buttons-stored`). **A company that has the engine on already** gets nothing by itself: Customize lists its "Actions without a button" and adds the ticked ones in one press, as many as fit in one change (a change set may hold such buttons, and only such). A full place takes none. Changed or taken off, it stays so. Until then the three acts have no button there; no company is live (ADR-0066).

## Rights and separation
No role, permission, account or tax is new. The operations an act rests on and the engine's own right are asked when a button is drawn, read and pressed. Who designs need not hold the right (Q1, ruled yes). Closed in the real sign-in: `engineAction` in `staff_member_closed_part` (0382 since batch 282). Reader 272 (surface, provisional).

## Figures (by hand, on PostgreSQL)
- A pottery, a type named nowhere in the code, all by clicking: 08:00 to 12:00 becomes 11:30: 4.00 h to 3.50 h, 144.00 to 126.00 at 36.00; the first entry stays readable. KF-0101 to KF-0103, oldest first, once. Its own words, order and a filled-in reason (`step-buttons-clicks`).
- 58.80 leaves the first section for the second; the job stays 58.80 (`parts-by-section-button`).
- 144.00 and 126.00 stand beside a quarter of an hour (9.00) until that is removed by the second button.

## What changed for a person
Give numbers asks for one press more after it stopped or something changed (the review again). A line's choice is a list instead of links. Correct time ends on a page that says what it did. A second press of the same form says it was done already.

## Company B
`company-rule-pins.json`: the assistant's schema and guidance of the button kind are longer (title, yes, label, asked; engine options). Offers, prompt, diff, releases: the same bytes.

## Every other private door (engine, address, what is missing). None is built here.
- **On a record:** Merge duplicate `?merge=` (two records side by side as a part); Change a link `?changeLink=` (nothing: ask type `record`); Mark as sent `sendAction`, Email `emailAction` (`onlyByYes: sends`; a long text to ask); Kept at `placeAction` (nothing); bill again after a void `voidAction` (a part with lines); payments: apply, take back, held money, refund `paymentAction` (rows to tick, amounts in rows); price for this record `priceAction` (a table to fill in); card links `cardInvoice` (an address outside); files `/documents` (upload); Clock in on named work and Clock out in the top bar (a place outside a page); Fill lines from (rows to tick); Customer access, `staff-identity-http.ts` (a secret shown once).
- **On a list or report:** Ready to bill `billPress`, Ready to check `checkPress`, Order from this list, plan dates `PLAN_DATES_STEP` (TICK-ACT-1); open bills `BILLS_STEP`, paste a budget `?budgetRows=`, files `importFile` (IMPORT-BOOKS-1); journals that repeat, pay several bills `BOOKS_STEP` (TICK-ACT-1); expired lots `?lotExpiry=` (rows of a source); decide an approval `?recordApprovals`, `?approvals` (rows of a source, a reason in each).
- **They only show:** where did this number go `?stockNumber=`, tax report, open accounts, my result, my time, due again, late, pick list, changes (sources and reports). **Settings:** sales tax `?salesTax=`: an engine's own tables; no block.

## Controls (`test/evidence/BUTTON-ACTS-1.expected-red.json`, 13, each red for its declared reason)
The right of its operations, of its engine, in the company answered; only what was shown; a lost answer done twice; another button under the same yes; a changed act behind an old button; closed in the sign-in; one form at the same moment twice; not known under a new key; a forged button in a stored change; an act that posts without a word; a fault taken for a no. 24 older controls follow moved text (19 to 0382, 5 to the new files), all red again. `no1-right-to-press` and `clock-fix-page-asks-the-right` now take the right away in the engine itself, called without a button.

## What a yes compares, and what it does not
Move a line compares all of it again under its locks. For time, stage and approval are compared just before the run; `time_apply` itself compares the entry's revision only. For Give numbers the count is shown, not compared: other people add records, and the yes goes on in parts.

## Gates (this machine has 4 cores and 15 GB)
- Typecheck, eslint and prettier on the files touched, regen-shared, expected-red (8,363 entries): clean at the last commit.
- Unit, all 567 files outside part-pairs, at 31ec381146 (after the review): green but `customization-two-stage-draft` 7 (stage 1 is 16,596 B, limit 16,384: the same number on the base) and `learn-tour`, put right since. After points 49 to 52 the 149 files these can touch: green. Part-pairs (10 files) at 495f6ad6c1: green. Want the 5 GB heap of CI: `language-coverage-recursion`, `preflight`.
- Found by that run and put right: the button half of Give numbers now stands apart from its reads of the history (`give-numbers-action.ts`); the inventory of buttons; the recorded pages (two lines of the page script). Taken over as they are in batches 280 and 281: two rows of two lists.
- Compiler 21 files and 7 of integration: green. Performance budget 7/0 on an idle machine.
- PostgreSQL, after the review: step-buttons-clicks 8, parts-by-section-button 9 (one form posted twice at the same moment: it moves once, both answers say so), -moved 7, own-numbering 9, -ways 10, -guards 7, -edges 6, -clicks 6, -large 4, clock-corrections 16, clock-fix-clicks 1, loose-ends-clicks 1, batch-270-joined 6, staff-open-kinds 1, move-number-letters 5, small-gaps-clicks 1, proof2-repair-hours 22, customization-boot-and-record-upgrade 2, -label-upgrade 1. Before it, at 495f6ad6c1: parts-by-section 8, billing-binding-button 5, merge-clocked-time 5, customization-validation-record-button 2, time-billing-invoice-type 1. No failures.
- Largest design (225 pages, 386 operations): one change 33 ms before, 32 ms after; all offers 3,317 and 3,358 ms.

## Not verified
Full CI. Here Docker is missing and the user is root: `dependency-boundaries` 3, `repository-hygiene` 1, `test-lock-observability` (one test wants a folder it cannot write; the file did not end in 280 s). The full-replay database snapshot was not made again (it does not name the changed function). The other PostgreSQL files.

## Filed
- Later slices of this block (note 6), each an entry and an engine half: Mark as sent, Email, Kept at, Change a link, Customer access, Fill lines from, Merge duplicate, an expired lot, Clock in on named work. The two acts between companies are added by their lanes. What each lacks stands above.
- One lock for each journal entry, with its series: done (2de7a995f6). `workflowMayPrepare` is CODE-FLOW-1's.
- A change that waits for review while our catalogue changes is refused there and has to be drafted again. The order BETWEEN buttons is changed by taking off and making again only. An answer an engine does not repeat in its review has no line under our own name for it. After a lost part of Give numbers the sum told leaves that part out; no record gets two numbers.

## Test it yourself
1. In a test company, Customize: turn on corrections of time, publish. Beside each entry of a job stand "Correct time" and "Remove time".
2. Press "Correct time", change 12:00 to 11:30, give a reason, Review: the old and the new hours stand side by side. Say yes; the page says what it did.
3. Customize, Pages, buttons and calculations: open the button, call it "Fix my hours", change the order of the questions, fill in a reason beforehand, publish. The page now speaks your words.
4. Take the button off: it stays off, the engine and the time stay.
