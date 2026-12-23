# FORM-GAPS-1 — billing by calendar month on the price form, and a reason that belongs to its own action

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Lane 2026-12-23, `packet/FORM-GAPS-1` from `packet/BATCH-263` 088454c48. No migration, permission, grant, account, tax choice or dependency. One reader rung, 202 (provisional).

## What was missing, and why
1. **Calendar month.** The billing engine, the compiler and the assistant's change took `{kind: "calendarMonth"}`; the price form offered only "Every month from the start". One choice was missing from its list.
2. **A reason.** Making an action need a text was only possible as a guard rule (`addValidation` bound to the action, no form). A guard is a statement about the STAGE: X3 A3 (`bindLiteralValidation`) refuses it unless every action into that stage is bound ("Bind the guard to every action that moves the record into the guarded state."). That is right for "the unit was checked" and wrong for a reason, which says why this one action was made. So Cancel with a reason was refused as soon as Expire also ended in Closed, and binding both would have asked Expire too.

Searched first: no form, record or unmerged branch had either.

## Built
1. The price form offers "Every calendar month, on its first day". One text (`CALENDAR_MONTH_WORDS`) stands on the form, in the preview, in the approver's text and in the assistant's instructions. It says that bills are cut at midnight on the first, and that a price per month still runs from the day it begins and is charged whole once started.
2. A new condition of a move, `textGiven`, kept in the move's own `conditions` list, on that one move only. The single state writer checks it under the row lock, so every route asks. Blanks are no text. The guard rules and A3 are unchanged.
3. Customize, "Rule on an action: an action on ... needs “...”", one form for each optional text field the owner built. The assistant chooses the same (`guardMove`, `textGiven`). `TEXT_GIVEN_WORDS` is the one wording for form, assistant and approver.
4. Refused in words, when it is drafted and again by the compiler: an action that leaves a stage where the record cannot be edited (nobody could write the reason), a warning instead of a refusal, a field that is no optional text of the record, the same text twice.

Trades that use them: hire (rent by calendar month; cancel or expire a quote) and repair or service (a standing service charge by calendar month; call off or let lapse a visit). No word of a trade is in code.

## Amounts (written out in `calendar-month-bills.test.ts`, unit and PostgreSQL)
| Time | Price | Bills |
|---|---|---|
| 31 January 09:00, one month (28 or, in a leap year, 29 February 09:00) | 1,000.00 a month | 1,000.00 |
| the same and one hour | 1,000.00 a month | 1,000.00 + 1,000.00 |
| 31 January to 29 February, leap year | day 90, week 330, 28 days 840 | 90.00 + 840.00 |
| all of February, 28 and 29 days | day 90, week 330, 28 days 840 | 840.00; 930.00 |
| 1 January to 16 March | 1,000.00 a month | 1,000.00 three times |
| 20 June to 12 July | day 90, week 330, 28 days 840 | 660.00 + 180.00 |

A started month is charged whole, as for every other way of billing: no share of a month is worked out. A one-day hire from 31 January costs 1,000.00 at a month price alone; the form says so. In 560 generated hires the bills came to what one bill at the end charges.

## An app that has not added it stays the same
Compiled release and design, SHA-256, on `packet/BATCH-263` and here, equal: the shipped app (51bc1138…), the three-in-one company (d70e2dad…), the FACTS-1 company (e7035342…), and the ticket types of this packet without the rule (78dc2af0…). A plan that already states a calendar month keeps its release; its approver's text gains the new sentence.

## Controls (`test/evidence/FORM-GAPS-1.expected-red.json`), all 7 red as declared and restored in the sandbox
`fg-calendar-month-cut`, `fg-calendar-month-words`, `fg-reason-of-its-own-action`, `fg-reason-older-reader`, `fg-reason-nobody-could-write`, `fg-reason-required` (PostgreSQL), `fg-reason-blank` (PostgreSQL).

## Gates
@@GATES@@

## Left, listed
- The reason is written on the record before the action; the action's own page does not ask for it in a box. Values typed on the press exist only for an action with an approval, and no page draws them yet (APPROVAL-FORM-1 lists it).
- A text written earlier counts. After a reopen the old reason still stands until somebody changes it. The form says that a text written before counts.
- The rule is on the Customize page of the composed application, like every other "Rule on an action"; the signed-in owner's Customize has none of these forms.
- A generated list makes no action itself: it leads to the record. The test holds that.
- A raw guard on one of two actions into a stage is still refused, on purpose.

## Decisions
- A condition of the move, not a loosened A3: loosening it would have let a forgotten second way into a stage pass in silence.
- Only optional text fields the owner built are offered; a choice list of reasons is not (nobody asked).
- `publishedEarlier` in `hire-invoices.ts` takes an optional day; its default is what it was.
- Shards 302 and 303 are new and provisional.

## Test it yourself
1. Customize, "Price rule for ...": "per month", "When it is billed": "Every calendar month, on its first day". Read the preview, save, approve, publish a price. Hire something from 20 June to 12 July and press Generate charges twice: one bill to 1 July, one for the rest.
2. On a record type with a text "Reason", whose actions Cancel and Expire both lead to Closed: "Rule on an action: an action on ... needs “Reason”", choose Cancel. Cancel without it says "“Reason” on T-1 is empty. Write it there first."; Expire goes.
3. Or: `export PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu; node --import tsx --test test/postgres/given-text.test.ts test/postgres/calendar-month-bills.test.ts`.
