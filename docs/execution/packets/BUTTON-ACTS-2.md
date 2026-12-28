# BUTTON-ACTS-2: the other hand-made forms become ordinary buttons

Status: BUILT
CI tier: pull request
Branch `packet/BUTTON-ACTS-2` from `packet/BUTTON-ACTS-1` 106e1f7c9. Critical: rights, company separation, what goes to a customer, money read. No PR, no full run.

**The test of RULE ZERO.** Blocks: the button block (`addPopupActionRevision`), the general form, the general review. A company makes, renames, moves and takes off each button in Customize, on its own record types, without us. The seven doors below fail the test today: their code goes.

## Where this stands
All seven doors are behind the one button block; their pages, addresses and glued-on buttons are deleted. Design read: REVISE at 2b45e9b3e, direction right, all points built. Code read: ACCEPT at 1cc47ff92; its cures (F1, F3, F4, F6, F7) at b136a8a67 and 29ba1c83f read and accepted. Joined with BATCH-283 at b3fdd18bc (code closed), which holds TICK-ACT-1's accepted head and batch 282.
By hand at the joins: `apps/web/src/withheld-names.ts` (each sentence keeps its one home), `company-rule-pins.json` (derived again: the three new acts offered to customer B and the batch's `ledgerFile`, nothing else), `expected-red-live-target.test.ts` (CLASSIFIED, derived), the migration of this lane 0393 is 0399, with its controls.

## The doors
| Door | Entry: stands on, asks | Reads; what the yes compares; a repeat | What the block lacks | What goes |
|---|---|---|---|---|
| 1a Change a link | `changeLink`, a record: which link (a company fixes it: "Change customer"), to whom, leave it empty, what is suggested with it too | what follows, links that stop, papers, what stays; under its locks by the engine's own rehearsal; the form's key | `needs: any`; a record found by its name; a change told as the history tells it; a refusal that lists what stands in the way | `?changeLink=`, its page and panel |
| 1b Kept at | the same entry | both places, links that stop; its write rehearsed; the form's key | nothing more | `placeAction`, its panel |
| 2a Mark as sent, take it back | `markSent`, `takeBackSent`, a record: day, how, to whom; why | the paper and what was recorded; the form's key | an ask an engine closes for a person, with a sentence | `sendAction`, its panel |
| 2b Email a paper | `emailPaper` (sends), a record: address, subject, words | one engine half with TICK-ACT-1's `sendReminder`; an address that is hidden stands in no digest, hint, part or answer | TICK-ACT-1 brings it: a file as a value, a longer text | the record half of `emailAction`; the customer statement keeps its own (debt) |
| 3 Merge duplicate | `mergeDuplicate`, a record: the other one, which stays | both field by field, every effect, all that stands in the way; stock under its locks, credits owed before the run; the form's key | two records side by side as a part | `?merge=`, its page and link |
| 4 Fill lines from | `fillLines`, a record: from what | the rows it adds and what follows them, no ticks; the engine's claim; the form's key | nothing more | "Review lines to add", its buttons |
| 5 Expired lot | `dateLot`, `allowExpiredLot`, the record of the item: which lot, day, why; how many | the lot, its day; the form's key goes into both inserts | nothing more | the two forms on `?lotExpiry=`; the list, the switch and the company's rule stay |
| 6 Clock in on named work | `clockInNamed`, a record: what the work is | whose clock, what it makes; the form's key | nothing more | the box on a record |
| 7 Customer access | `customerAccess` (gives access), a record: which of the seven acts | what is offered; no yes, no key and no secret here | an act that goes on at another address | nothing at the sign-in |

## Blocks near this one
| Block | What happened to it |
|---|---|
| The button block (`addPopupActionRevision`, `STEP_CATALOG`) | widened, each once and for any act: `needs: any` (its engine asks the whole right of what was answered), a record found by its name, an ask that is closed to a person with a sentence in its place, two records side by side, an act that goes on at the sign-in's own address (`onward`), 16 buttons in a place instead of 3 |
| One engine half for paper by email (TICK-ACT-1's `sendReminder`) | used: `emailPaper` is the same half (`send-paper.ts`) |
| `brings` at the descriptor of a change | used: links that may change, invoices (Mark as sent, taken back), papers by email, customer links, clocks and line fills bring their buttons from the draft on; a change recorded earlier writes none, to the byte |
| Ticked rows (TICK-ACT-1), rows of a source (SMART-LIST-1) | left: `fillLines` shows rows and ticks none; lots are no source of rows |
| `OWN_RIGHT_ACTION_SURFACE_READER` of SOURCES-MORE-1 (276) | they meet: here it is 280, because layout parts have 276 already; the join (BATCH-286) keeps ONE, 282 |

## What changes for a person
- A button stands where the company put it (More, Custom actions at first), in its own words. Where nobody placed one there is none: "Actions without a button" in Customize lists them. The date of a lot, the yes to an expired lot and Merge duplicate come with no change, so they are placed by hand.
- Clock in on named work takes three presses instead of one: the button, the form, the yes. The hour counts from the yes.
- The PDF of an email is read at the review, not on the form.
- An old address (`?changeLink=`, `?merge=`, `?timeClock=named`) opens the record and nothing more.

## Rights and separation
No right, role, account or tax is new. The whole right is asked when a button is drawn, read and pressed, and again by the engine under its locks. An answer of type record that could not have been offered is refused: one test over all entries (`step-buttons`: a new ask for a record without such a test fails) and its presses in `change-link-button` and `company-moves-step`: an ID that is not there, of another type, archived, or not for this person. Found by it and cured: a form named a record of another company if its ID was sent by hand. Migration 0399: a yes to an expired lot and the day of a lot keep the key of their form, so one form does its work once.

## Controls (`test/evidence/BUTTON-ACTS-2.expected-red.json`, 5)
A right not asked of the answer; another company's record offered; a yes to an email sent again; an address that is not shown; one yes twice for an expired lot. Six older ones follow the text that moved, one the new name of its test. Another company's record changed: `merge-other-company` and `another-companys-document-marked` hold as they are. Each older control whose test now goes through a button (109, and 9 of batch 270) was run again with its fault put in. Seven no longer went red as they said, because the form refuses before the writer does: their tests now ask the writer itself, or read the state instead of taking it from the step before. No claim is dropped.

## Gates
This machine has 4 cores and 15 GB. On the tree joined at b3fdd18bc (9ae2a928e to 4d5354f62):
- Typecheck, eslint and prettier on the files touched, regen-shared, shards packed, expected-red (8,544 entries): clean. Both database pictures hold what a fresh one holds; `check:schema` itself is red here on the base too (two functions of one name sort another way in this locale).
- Unit, all 599 files: green but `record-import-task` 5 (wants a tree that is committed). `language-coverage-recursion` wants 5 GB alone: 5 green.
- Architecture, compiler, integration: green but what needs docker (`dependency-boundaries`, `repository-hygiene` 9), another user than root (`test-lock-observability` 2) or an idle machine (`performance-budget`).
- PostgreSQL after the join: change-link-button 10, lot-buttons 6, own-buttons-clicks 3, step-buttons-clicks 8, link-later-clicks 4, kept-at-change 13, shop-stock-ship 9, owner-clicks-shop-stock 6, lot-expiry-arrival 13, merge-records 15, merge-credits-owed 1, document-sends 17, document-emails 13, document-email-kinds 8, role-sends-email 11, role-papers-email 1, company-moves-step 11, own-company-bills-published 1, customer-link-days 10, contract-sign-browser 1, tasks-rental 16. With the runs after the first join of the day it is 61 files, proof3-long-run 21 among them. No failure left.
- Not run: the whole PostgreSQL suite. BATCH-283 went on after b3fdd18bc (its 0393 and the CI files); that is not in here.

## Filed
- For the owner (F2), nothing is opened without them: in the real sign-in `engineAction` stays closed in `addPopupActionRevision`, so nobody there can place Merge duplicate, Date of a lot or Take an expired lot, which no change brings; and a company whose customer links, invoices, papers by email, line fills or bookings were set up before today has no button for Customer access (an open invitation cannot be taken back from its record), Mark as sent, Email a paper, Fill lines, Clock in on named work. Three ways: the change or switch brings the button, an upgrade adds it, or these entries are opened. No company is live.
- F5: the choice of an invitation is refused where the ID of its link definition has more than about 126 characters. F8: a company that fills in the address on its email button closes that button to people who send by the tick of a role; Customize does not say so yet. F9: the hint "Mark as sent" on an issued paper and two sentences of the lots use our name for a button the company may have renamed.
- Debt, two hand-made ways left: a customer statement by email, and "Links to send again". The company's own rule about expired lots is still set on the page of the lots; it belongs in Customize.
- `le1-rule-of-another-company` had gone blind before this lane (BOOKS-REPORT-1 took the days out of the rule): asked now while the two companies differ.

## Test it yourself
1. In a test company, Customize: let the customer of an order change later, publish. On an order: More, "Change a link", choose another customer, Review: what follows from it stands there. Say yes.
2. Customize, Pages, buttons and calculations: call that button "Other customer", move it up, publish. The order speaks your words.
3. Customize, "Actions without a button": tick Merge duplicate for customers. On a customer that was entered twice: press it, choose the other one, read both side by side, say yes. The old one leads to the one that stays.
4. On an issued invoice: "Email a paper" shows the address, the words and the PDF; press the yes twice: one email. "Mark as sent" says how it went another way.
