# BUTTON-ACTS-2: the other hand-made forms become ordinary buttons

Status: BUILDING
CI tier: pull request
Branch `packet/BUTTON-ACTS-2` from `packet/BUTTON-ACTS-1` 106e1f7c9. Critical: rights, company separation, what goes to a customer, money read. No PR, no full run.

**The test of RULE ZERO.** Blocks: the button block (`addPopupActionRevision`), the general form, the general review. A company makes, renames, moves and takes off each button in Customize, on its own record types, without us. The seven doors below fail the test today: their code goes.

## Where this stands
- Design read: REVISE at 2b45e9b3e, direction right; its seven points and the conditions for Merge duplicate stand as rulings and are taken over below. BATCH-282 is merged (cba37c6eb).
- Done: point 1 (`needs`), all doors: 1a, 1b, 2a, 2b, 3, 4, 5, 6 and 7. An invoice or a customer link set up in the real sign-in brings its button; the review compares the form without it and asks that it is the platform's own.
- BATCH-283 is merged at ab3646f0b6: it holds TICK-ACT-1's accepted last head (aafc649e1) already joined with batch 282, so no conflict is solved twice. My difference reads from there.
- Next: the database pictures, wide gates, the made-up types, controls, the record.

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

A place of a page took three buttons; it takes 16 now.

## Meeting points
TICK-ACT-1 ticks rows of a LIST; nothing here competes with it. Shared files: `step-engines.ts`, `step-button.ts`, `step-catalog.ts`. SMART-LIST-1 owns `engine-sources.ts`.

## Filed
- `lost-says` "a press that found nothing to bill" is red on the base 106e1f7c9 too, so it is not from here.
