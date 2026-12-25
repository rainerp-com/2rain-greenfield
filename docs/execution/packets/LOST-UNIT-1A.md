# LOST-UNIT-1A: "Report lost", and its undo

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/LOST-UNIT-1A` from `28e63b0b0`. Critical: money, stock, bookings. Migration 0294. Review rounds 1 and 2 (REVISE) are answered below.
Trades that use it: equipment or vehicle hire, and any unit booked for a time. No trade word is in the code; hires and pumps are test names.

## What was built
One press on a record whose booked unit is out and will not come back. The person enters the day it was lost, reads every figure, and confirms. In one transaction, through the engines that exist: the booking ends by its own Return; the unit leaves stock by a slip of its record, at its cost (inventory to cost of sales); one invoice is issued, dated the day of the press, with the rent still owed until the loss and the replacement price on the rent's income account and tax code. Undo voids the invoice, puts the unit back at the same cents and opens the use again.
- The owner chooses only five things in Customize: record type, unit field, customer field, replacement price field, who may press. No new right, role, account or tax rule; the press needs every right it uses.
- The review is the whole press, rehearsed and rolled back. The confirm runs it again under the locks and refuses if a figure moved.
- A lost unit cannot be booked, confirmed, handed out or taken in exchange from any door. Later bookings stay and are marked "Needs another unit".
- Refused in words: a future date, one before this unit went out, an empty price (0.00 is a price), closed books, a missing right (it says who can confirm), an undo after a payment or credit (named).
- Rent billed past the loss is named with invoice and amount, never netted. A deposit stays and the page says so.
- Closed in the real sign-in: the change is not offered there and the pilot is not given the press.

## Review round 1
- **M1** `booking_stock_paired` was dropped and not made again. Its trigger stands as 0293 left it. Against the base snapshot only the five functions restated here differ; nothing is gone.
- **M2** (answer 20) no minimum runs past the loss; the page says what it would have added. The test for it found a crash when the loss came before the minimum had run out: fixed.
- **M3** the standing report is part of a draft's fence, so a draft from before it is drafted again, and again after the undo.
- **M4** (answer 21) a loss of today ends at the press, else with the last moment of its day; the page says the day and hour. The test found that a yes given two minutes later was refused, because the words of the rent line count minutes: fixed.
- **O1** wording fixed. **O2** the reads a stock cost needs are asked first, and the refusal names who has them. **O3** four older controls find their text again. **O4** one read for a whole page, not one for each row; it is asked also without a declared report, because a report that stands must end the time after its declaration is taken away. **O5** controls file, and a test that the pilot is not given the press.
- **Answer 22** billed in advance: only the part until the loss is owed. A minimum of a period that had ended before the loss stays owed.
Answers 20 to 22 reached this lane as commits on its own branch.

## Review round 2
- **M5** a minimum billed whole on an invoice whose period ended before the loss is named with that invoice and its amount (1,000.00 billed, 700.00 owed, 300.00 too much). "Is not charged" is said only of what nobody was billed; money and time minimums alike.
- **M6** a least time runs from where the price rule counts its time: the hand-over under one continuous window, the opening of its first window otherwise. Agreed 1, out 3, lost 6 December: 400.00. The engine's own end of a minimum is asked, not a second one. Looked for elsewhere: under one continuous window a minimum "per window" was dropped even after it had run out; it is now treated as the same minimum written the other way.
- **O6** lost before the agreed start, under a rule by agreed dates or one that charges from that start: reported, with no rent, and the page says so; rent billed already is named. Two refusals stay, and say to change the start of the record: a price with a fee or a meter in it (whether a fee is owed is not guessed), and a rule that by the owner's choice bills no early hand-over until a person changes the start.

## Shared code changed, and why
- `billing/quote.ts`, `cover.ts` (`durationEnd`, taken out of `durationFloor` unchanged), `arrears.ts`, `billing-evidence.ts`, `billing-refusals.ts`: `withoutMinimum`, set only while a report stands.
- `billing-running-charge.ts`: which rules billed more than the rent until the loss.
- `billing-quote.ts`: the time ends at the loss; what the minimum would have added.
- `billing-generate.ts`, `billing-charge-set.ts`: the report in the draft's fence; rent past it is told as after a correction; its reads run on the connection of a press inside a press.
- `record-writer-transaction.ts` (`readsDuringWrite`, `readsInsideHost`), `charge-so-far.ts` (`readInside`, minimum): a second connection waited for our own locks.
- `module-runtime-interpreter.ts` with `loss-report-line.ts`: the one line of the report passes lines that a stage closes. Every other door stays shut.
- 0294 restates `booking_effective_instant`, `booking_resource_blocked`, `booking_blocked_members`, `booking_stock_paired`, `booking_check_handover`, each with one named addition.
- `refusal-sentences.ts`, `staff-review-kinds.ts`, `app-server.ts`, `surface-runtime.ts`, `serving-gateways.ts`, `composition-root.ts`: words, closing, page, wiring. Nothing changes for an application without the declaration.
- Registers that name every table, reader, door and button got a row. `company-rule-pins.json` was pinned again: the words changed by the new kind alone.

## Not verified, and gaps
- Hosted CI, a live AI model run, phone width, load. `check:schema` is red here for the sort order named under Gates.
- **Merge gap:** a lost unit merged into another record leaves its report on the record that is gone, and the other can be booked.
- A unit whose cost is unknown in a company that keeps stock in its books: such stock cannot come into being there today, so the refusal is read in code, not tested.
- A rule that gives unused paid time back (`prorateAndRefund`) together with a loss; a due date typed on a draft that the press takes over; a later booking hidden from the person (told by dates only).
- Lists still show the unit's own stage; "Lost" stands on its page.

## Decisions
- In a company without stock in its books an unknown cost does not refuse: nothing of it is posted.
- Undo asks for the rights of Void and Put back; the review tells the presser beforehand if they lack them.
- A draft that already carries the rent is taken over; other drafts stay and are counted on the page.

## Gates
Sandbox, Node 22.22.2, PostgreSQL 16 through a stand-in for Docker, vendored zone data.
Round 3, on its last code:
- **This packet's database tests**, on real installs: 11 files, 60 green, one of them a browser journey (hand over, report, open the invoice, undo). New: `loss-report-least` (M5), `loss-report-start` (M6, O6), a case in `loss-report-dates` (O6). `loss-report-least` is red on the code of round 2, 3 of 3. M5 with a least amount of money instead of days was run once by a changed copy of that file (green, not kept).
- **Neighbour database suites**: 21 files of billing, corrections, early out, credit ahead, pauses and prices, 155 green. `charge-so-far-possession` missed its limit of three seconds beside two other databases and is green alone (6 of 6).
- **Unit** (all 224 files that touch billing, refusals or losses): 3,470 green. **Integration**: 480 green, 2 skipped. **Architecture**: 423 green, 6 red in 3 files that need Docker or a login that is not root, the same six as on the base.
- **Controls**: 25, each red for its own reason and green again. New: `lost1a-billed-minimum-named`, `lost1a-billed-minimum-not-uncharged`, `lost1a-least-time-from-hand-over`, `lost1a-lost-before-start`. Three older ones (`lost1a-rent-past-loss`, `lost1a-minimum-charged`, `lost1a-draft-past-loss`) also stop the new case and declare it. All 6,835 entries still name live text.
- Typecheck, production build, eslint and prettier on every touched file, `regen-shared --check`: clean. Two new shards, 365 and 366, by `pack-postgres-shards`.

Round 2, not run again: 43 neighbour suites (406 green, 3 skipped, 3 red in `migrations`, which the base fails here too: this machine sorts the two `attest_booking_approval` functions the other way round), the rest of the unit suite, `standing-authority` 15, `proof-make-price` 12, `proof-hire-rules` 5, ten older controls. A second session's list is in the merged branch `claude/LOST-UNIT-1A-gates-round-2`.

## Test it yourself
1. In Customize, on a type with a booked unit and a price rule: "Report lost". Choose the unit, the customer, the replacement price and who may press.
2. Hand a unit over, open the record, press Report lost, enter a day. Read the figures and confirm.
3. Open the invoice and the unit ("Lost"). Try to book the unit: refused.
4. Press Undo on the record: the invoice is void, the unit is back, the hire goes on.
