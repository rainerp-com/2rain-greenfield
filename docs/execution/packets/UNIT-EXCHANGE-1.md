# UNIT-EXCHANGE-1 — change the booked unit while the booking goes on: one press, stock both ways, or nothing

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51294385989
Branch `packet/UNIT-EXCHANGE-1` from `packet/BATCH-257` `15daf03ac` (its record is BUILT). Critical: booking, stock, one migration, `0254_unit_exchange.sql`. Provisional numbers: migration 0248, operation reader 157. No new shard: GitHub holds 256, so the files stand in 214, 250 and 251, and `booked-stock-orders` moved from 251 to 230. No table, role, table grant, EXECUTE grant, new change kind, dependency or AI exception. One new right for each role that allows it, given by name only.

## Start
**Existed.** The booking engine's `swap` (0059) ends one unit's use and begins the other's at one instant inside one booking; billing reads one run of time. Hand over and Return of a unit that is stock move it in the booking's transaction (0221, 0224, `postUnitTransfer`). `addBookingSlotTasks` already changes a role after it was made (its `stock`). `byNameOnly` marks a right nobody gets by default (0216).
**Missing.** No form made the step. A role that moves stock refused it. The pairing knew one way out and one way back for each booking. Nothing said what an exchange would do before the yes, or afterwards which unit was where and when.
**Slice.** Slices 1 and 2 of `docs/design-notes/UNIT-EXCHANGE.md`, whole.

## Claims
1. **One choice in Customize.** `addBookingSlotTasks` takes `allowExchange` / `stopExchange` for any tracked role, new or existing. "Bookings that move stock" and the booking record form of the Builder have a box for it. Form, assistant and approver share one catalog and one sentence. A design without it keeps its bytes.
2. **Read before the yes.** The page says what comes back, what goes out, until when, which item moves between which places, and that hours, price and record stay. One that is not free for the rest of the time is refused with its reason (taken from when, blocked, not allowed for this record). It asks from the stated time when one is stated. For a booking past its agreed end it says so and says who has the other one next (14 days are read); with more than 400 days left it says how far was read. A person who may not read bookings is told that it is checked at the confirmation.
3. **All or nothing.** The first unit's use ends and the other's begins at one instant. In stock the other goes out first, then the first goes back to where it left from: a unit that comes back never stands in for one that is not there; units followed by serial number each move under their own. Two transfers, two reviewed grants, one booking event, one transaction. The database refuses either half alone at commit, from any door.
4. **Before the hand-over** the booking takes the other unit and no stock moves; the hand-over then moves the other.
5. **Again and again.** Twice, and back to the first: each way out is one leg of the booking (`custody.leg`, the revision of the exchange; none for the hand-over) and has its own way back. The same press twice moves stock once and gives one answer, also after the booking went on. Two people at once: one gets the unit, the other keeps what they had.
6. **Money.** The price rule goes on as one stretch. In a company with stock accounting each transfer is one neutral outcome: no value, no journal line; the two units may be of different items.
7. **Late.** While the unit is out the time may be stated, as for a hand-over, with a note; booking and stock keep it.
8. **Afterwards** the record says which units it had and when, with a link to each, and a unit's page says on which exchanged bookings it was out. A name is shown only to somebody who may open it. Contract, hours and history are untouched.
9. **Stopped again.** "Stop exchange" takes the Task and its stock setting away, so the role can still leave stock afterwards.

**Review round 1: ACCEPT at `1343c838f`.** Its four small points are done: the stopped exchange, the missing controls, the review's time and overdue words, this record.

## The figures, by hand
| Step (one of an item on each shelf S, out place O) | SA | OA | SB | OB |
|---|---|---|---|---|
| in stock / hand over A | 1 / 0 | 0 / 1 | 1 / 1 | 0 / 0 |
| exchange A for B | 1 | 0 | 0 | 1 |
| return B | 1 | 0 | 1 | 0 |

Billing, 30.00 a day, 14 days, week 1 billed and issued before the first of two exchanges: 7 x 30.00 = 210.00, then 210.00, nothing more. Books: 20 of X and 20 of Y at 10.00 = 400.00 before and after; then X 20 = 200.00, Y 19 = 190.00 while one is out, Y 1 = 10.00 after its return; 0.00 left.

## Where
`booking-slot-exchange.ts` (the choice), `postUnitExchange` in the kernel (`#post` takes an open transaction), `booking-capability-executor.ts` (what moves), `0254` (eight functions whole with their addition, named in the join notes; two reads say an exchange), `booking-task.ts` and `booking-exchanges.ts` (the pages). The second posting is a request of its own under the same correlation, as each row of a record writer is: an outbox batch names what one request created (0070).

## Controls
Nineteen of its own, each run red and restored (`test/evidence/UNIT-EXCHANGE-1.expected-red.json`). First round: `ue1-right-by-default`, `ue1-taken-said-free`, `ue1-exchange-without-stock`, `ue1-first-not-brought-back`, `ue1-first-still-shown-out`, `ue1-other-unit-not-reviewed`, `ue1-unit-named-without-right`. After the review: `ue1-return-without-stock`, `ue1-out-leg-not-compared`, `ue1-back-leg-not-compared`, `ue1-back-before-out`, `ue1-other-item-unlocked`, `ue1-late-exchange-now`, `ue1-cancelled-record-exchanged`, `ue1-record-names-unseen-unit`, `ue1-stopped-keeps-stock`, `ue1-stated-time-not-asked`, `ue1-overdue-not-said`, `ue1-older-runtime-reads-it`.
Nineteen older ones whose text moved were re-pointed, none weakened, and each run red and restored here: `booking-workflow-hold-grant`, `steward`, `swap-target-company`, `booking-live-owner-check`, `booking-state-limit-enforced`, `booking-state-limit-after-receipt`, `booking-class-place-command`, `allocation-other-company-resource`, `unit-stock-pairing`, `unit-stock-company`, `unit-stock-one-connection`, `unit-stock-owner-company`, `unit-stock-transfer-alone`, `unit-stock-review-binding`, `unit-stock-review-reread`, `unit-stock-instant-compared`, `unit-stock-stale-review`, `wf1-g1-posting-stock-before-staff-session`, `booking-blocked-snapshot`. Also `bs1-exchange-billed-twice`.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- PostgreSQL: 86 files, 632 tests: 629 passed, 0 failed, 3 skipped (`booking-serving`: they need the older released programs). New: `unit-exchange` 19, `unit-exchange-books` 1, `owner-clicks-unit-exchange` 1 (a browser, one owner, start to end). Added to: `billing-exchange` 1, `stock-tracking-units` 3. The others are the booking, stock, line stock, put-back, linked step, write fence, reconciliation and billing neighbours. 65 of the files ran on the tree with the review's fixes; the booking and older unit-stock ones ran on `1343c838f`, and since then only the stop in Customize and the words of the review page changed.
- Unit, architecture, compiler, integration and agent: 407 files, 5,067 tests, run once before the review: six reds need real Docker or a user that is not root (as every lane records), one hit a 90 s limit under load and passes alone, and three were real or the base's; all three pass now. The files touched ran again on the last tree: 177 tests, 176 passed, the one red is of those six.
- Type check, production build (`tsconfig.build.json`), eslint and prettier: clean. `regen-shared --check` current. Snapshot of the schema: 248 migrations; the full replay snapshot comes out unchanged.
- One slip of 100 lines (`test/performance/booked-stock-lines.ts`): 1.47 s beside one unit that is out, 1.82 s beside 1,000 (1.40 s and 1.86 s before).

## Not verified
Full CI and hosted times. A real model call.

## Left, each a follow-up
- **EXCHANGE-STAGE-1:** the same press also moves the unit that came back to a stage of its own (check, repair, ready). It needs the state writer BOOKING-EDGES-1 is rewriting, and its stored holds: a second rule here would be wrong. Today the page links to that unit. A design whose own moves take the linked unit in and out by a linked step still follows the record's link, not the exchange, and the review does not say so yet.
- Adding the exchange alone to a type that is live, in the signed-in Builder: a change that stores nothing cannot be sent for review by itself there yet (the same limit as clocked time). Customize can.
- The list to choose from does not mark who is free; the reason comes at the review. Several units on one order (design note, decision 1).

## Owner may change (nothing was assumed)
1. Another price for another machine: today the same price goes on (recommended).
2. Time while nothing works: today it is charged; pausing it is done by hand (recommended until asked).
3. Who may exchange: nobody gets the right by itself; the owner gives it by name.
4. An exchange is not tied to the stages in which a booking may be made, since a unit breaks down after them.

## Join notes
BOOKING-EDGES-1, GREEN-TAG-1 and BOOKED-NUMBER-1: 0254 restates `booking_apply`, `booking_stock_paired`, `booking_stock_matches`, `inventory_custody_movements`, `inventory_document_receipt`, `booking_stock_booked`, `booking_stock_shown` and `booking_owner_live`; carry its additions when you restate one. Any reader of `custody` grants must ask for the leg (BOOKED-NUMBER-1's `booking_stock_numbers` too). Stored holds, by the ruling in ROUND-254: the exchange tells the hold writer the unit, in its own transaction; until that is built Customize refuses the two together. Numbers move at the join: migration, reader (162 or higher, it merges silently). The review's other join points stand in `reviews/UNIT-EXCHANGE-1.md`.

## Test it yourself
In the Builder open "Bookings that move stock", tick "The booked one can be exchanged for another while the booking goes on", publish. Receive five, make three units, hand the first over on a visit. Press Exchange, choose one that somebody else booked: the page says from when it is taken. Choose a free one, read both lines, confirm. "Stock by location" still says one is out; the visit and both units say when each was out. Return: the second one comes back.
```
export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH
node --import tsx --test test/postgres/unit-exchange.test.ts   # 3 minutes
```
