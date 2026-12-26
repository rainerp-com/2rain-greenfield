# LOST-UNIT-1B — "Report lost" for a hire that is out, composed in Customize

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225

## What was built

The owner composes two actions of the record that books. **Report lost** asks the day, and as one press: ends the booking on that day, writes the unit off, adds a line charged at the unit's replacement price, takes the unit out of stock at its cost, drafts the time, bills the line on the same invoice, dates it and issues it. **Undo report lost** takes all of it back. Nobody writes code; no code knows a hire or a machine. The tested example is `test/helpers/lost-unit-design.ts`.

By hand: out ten days ago at 09:00, lost three days ago: one week 400.00 and a started day 100.00, delivery 25.00, replacement 11,300.00, together 11,825.00; cost 9,400.00 from Inventory to Cost of sales. Two entries, both dated the press. The undo writes the two opposite entries dated its own day.

New steps, for every design (Customize, assistant, page): end the booking of what is lost; a move of the booked one; a line filled from the booked one; Generate charges; take back what another action did. A step may "go on when there is nothing". An action may ask fields of its record and share the right to edit it. A list has up to ten steps, before six.

## Decisions, one line each

- The time ends with the last moment of the loss day in the booking's calendar; reported on the day itself, it ends now (settled 21). The page says until which hour before the yes.
- A loss is the booking engine's own Return with `records: losses`, under the role's right to return; the undo asks the same right, not the right to correct. No new right, account or tax rule.
- The undo presses the ordinary Void, Put back and moves, each with its own right and checks; a missing right refuses all of it.
- What relies on the invoice is named with its number: money used on it, credits of its lines, and rent credited since on an earlier invoice.
- Rent billed past the loss: invoice and amount are read before the yes; nothing is netted.
- A list's own line may be written in a stage a person cannot edit in: the guard yields to that one line, in that one press.
- "Lost on" keeps its date after an undo. Later bookings keep unit, hours and stage and are marked on their page.
- Where Generate charges is limited to stages, the stage of an action that generates them joins; taking the step off removes it.
- No minimum of the period a loss falls in is charged, nor a later one (settled 20, 22); the page says so before the yes. One of a month that ended before stays owed.
- Rent billed in advance is owed up to the loss, split as its rule splits a started period; what is invoiced past it is named with number and amount, also for an exchanged unit.
- One of several booked units lost: a price by its hand-over stops; one by the dates of the record goes on while another is out or to come, and then ends with the last of them. The page says which.
- That moment is the one the person read, also when they confirm a little later.
- An undo compares today's steps with those of the release of the press, and refuses where one that ran is gone.
- A price of 0.00 bills nothing; the rent is invoiced alone. No price refuses and says where to fill it in.

## What two review rounds found

Round 1: an undo at price 0.00 left the rent invoice; a minute between reading and yes refused; a standing booking stopped the undo; an edited draft stopped the report. Round 2: rent billed in advance ran past the loss; a unit that came back early kept the order's rent going; the minimum of an ended month was dropped. Each was corrected with a test and a control.
Found while testing them: an order billed by its own dates could not report losses at all, because a loss was taken for a pause (`billing-pauses.ts`); a rent line in advance ended with its period and could not be posted before it.

## Shared code that changed, and why

- `db/migrations/0294_lost_unit.sql`: seven functions restated whole with the two lines of a loss (stock pairing, stock of booked units, fulfil, apply, corrections, live answer, linked state) and the closed parts of the real sign-in.
- `linked-step.ts`, `step-catalog.ts`, readers 219 and 220, `apply/linked-step.ts`, `linked-step.ts` (Customize), `step-list-words.ts`: the new kinds and their refusals.
- `semantic-operation-gateway.ts`: a step's input worked out at its turn, the undo, "nothing to do"; the signed review may be 8,192 characters (ten steps did not fit 4,096).
- `record-writer-transaction.ts`, `request-context.ts`: a step that says "nothing" leaves the connection as it found it; a read inside Generate uses the connection it was lent.
- `billing-generate.ts`, `billing-quote.ts`, `billing-corrected.ts`: Generate runs in a list's transaction, drafts all that is due, and charges stop with a loss whatever the price rule says of an early return.
- `docgen-open-drafts.ts`: a line billed in the same press goes on the invoice of the time. Only inside a list.
- `step-draft.ts`: a line the list added is not a change of what was read.
- `surface-runtime.ts`, `surface-composition.ts`, `step-actions.ts`: the page asks an action's fields first and again under a refusal; an invoice several steps fill is shown once, complete.
- `charge-stages.ts`, `lifecycle.ts`: as decided above. `block-pairs.ts`: a step and a price now work together.
- Older controls whose text moved to 0294 point there; their claims are unchanged.

## Not verified

- A later booking the person may not read is told by its dates only: read in the SQL, not tested, because here only one record type books.
- The money held for a hire: the page says it stays held; no test holds money and then reports a loss.
- Generate takes its coverage lock after the list locked its rows. Two people at once can read "try again"; nothing is half done (one race tested).
- That a unit cannot be booked rests on the owner's stage Lost being one that blocks booking; the engine has no guard of its own beside the mark.
- Taxed invoices: the form offers "bill lines" on no taxed invoice today, so this action cannot be composed on one. Nothing is billed without its tax; the replacement line has no tax case to test.
- A rule that gives unused time back: its amount past a loss is named like any other; read in the code, not tested. So is a change of that amount between reading and yes.
- Another company is tested by its scope only: no second company holds records here.
- Where the time and the losses would stand on two draft invoices the press refuses and says what to do; no ordinary case was found that reaches it.
- The page names the step and the record a person may not do, and that somebody who may do every step must; it names no role.
- Full CI, and the suites not listed under Gates.

## Gates

Run in the lane, on the code of round 3. No Docker here: PostgreSQL 16 ran beside it.

- Typecheck, eslint and prettier on touched files, `regen-shared.mjs --check`, schema snapshot, expected-red validate (6,846 entries): green.
- New PostgreSQL files: `lost-unit` 11, `-bare` 10, `-dates` 6, `-ahead` 2, `-clicks` 1 (Chromium): all pass.
- 100 existing PostgreSQL files on steps, booking, hire corrections, billing, pauses, undo, exchange, stock and invoices: all pass. They ran before the check for a dropped minimum moved into the domain; after that move the five new files, four billing files and `billing-rules` (71) ran again: pass.
- Unit: all 428 files pass, `language-conformance-ledger` (24) alone, because it ran out of memory beside others.
- Architecture: 8 tests fail because they start Docker containers; every other one passes.
- Controls: 36 new and the 2 re-pointed ones run red and restored, one by one.

## Test it yourself

1. Customize → "Fleet units": add the field "Replacement price", the stage "Lost", the moves "Write off" and "Found"; let "Lost" block booking.
2. "Rental orders": a date "Lost on"; a table "Losses" with What, Quantity, Unit, Charge, Product and Location; let its lines leave stock at cost and be billed.
3. "What a role books can be reported lost", then "One more action": Report lost, Agreed → Lost, asks Lost on; Undo report lost, Lost → Agreed. Tick that whoever may edit may do it.
4. "A move also does a step": add the nine steps in the order of the first paragraph, then "Take back Report lost" on the undo.
5. Hire a unit out, press Report lost, enter a day, read it, confirm. Open the invoice. Press Undo report lost.
