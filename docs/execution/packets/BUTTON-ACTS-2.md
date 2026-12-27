# BUTTON-ACTS-2: the other hand-made forms become ordinary buttons

Status: BUILDING
CI tier: pull request
Branch `packet/BUTTON-ACTS-2` from `packet/BUTTON-ACTS-1` 106e1f7c9. Critical: rights, company separation, what goes to a customer, money read. No PR, no full run.

**The test of RULE ZERO.** Blocks: the button block (`addPopupActionRevision`), the general form, the general review. A company makes, renames, moves and takes off each button in Customize, on its own record types, without us. The seven doors below fail the test today: their code goes.

## Where this stands
- Door 1 is done: `changeLink` (`link-change-action.ts`) carries a changeable link and Kept at. Next: door 2.

## The doors
| Door | Entry: stands on, asks | Reads; what the yes compares; a repeat | What the block lacks | What goes |
|---|---|---|---|---|
| 1a Change a link | `changeLink`, a record: which link (a company fixes it: "Change customer"), to whom, leave it empty, what is suggested with it too | values, lines and totals that follow, links that stop, papers, what stays; compared under its locks by the engine's own rehearsal; the form's key | asks of type record answered by a general search; the history's way of telling a change as a part; a refusal that names what stands in the way | `link-change.ts` of the web, `?changeLink=`, the panel "Links that may be changed" |
| 1b Kept at | the same entry: it is a link too | the old and the new place, links that stop | nothing more | `place-change.ts`, `placeAction`, its panel |
| 2a Mark as sent, take it back | `markSent`, `takeBackSent`, a record: day, how, to whom; why | the paper and what was recorded; the form's key | nothing more | `sendAction`, its panel |
| 2b Email a paper | `emailPaper` (`onlyByYes: sends`), a record: address, subject, words | the address and where it is from, the emails before, the PDF itself; under its locks; the form's key | a long text; a file as a part of a review; something made once for a form and kept with it (the PDF) | `emailAction`, its panel and pages |
| 3 Merge duplicate | `mergeDuplicate`, a record: the other one, which of the two stays | both records field by field, what moves, what stands in the way; under its locks; the form's key | two records side by side as a part | `record-merge.ts` of the web, `?merge=`, its link |
| 4 Fill lines from | `fillLines`, a record: from what | the rows it adds; compared by the engine's claim; the form's key | rows to tick, an amount in each | "Review lines to add", its buttons |
| 5 Expired lot | `dateLot`, `allowExpiredLot`, beside a row of lots: day, why; how many, why | the lot, its day, what is there; compared by the engine; the engine's own receipt | nothing more, if the lots are a source of rows | the two forms on `?lotExpiry=` |
| 6 Clock in on named work | `clockInNamed`, a record: what the work is | whose clock, what it makes; the form's key | nothing more | the box on a record |
| 7 Customer access | `customerAccess`, a record: give, replace, revoke, ask to sign | who and what; the yes stays the passkey's, at the sign-in's own address | an act that goes on at another address; a secret shown once | the typed IDs |

A place of a page takes three buttons today; with these doors a record needs more, so the limit goes up for every place.

## Meeting points
TICK-ACT-1 ticks rows of a LIST and has `sendReminder` (`send-reminder.ts`) with the same three asks as `emailPaper`; "rows to tick" here are rows an engine offers inside one form. SMART-LIST-1 owns `engine-sources.ts`.
