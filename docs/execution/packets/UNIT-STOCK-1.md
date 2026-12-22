# UNIT-STOCK-1 — handing over a unit that is also stock moves its stock, in one step (gap G12, slice 1)

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50964737678
Branch `packet/UNIT-STOCK-1` from `origin/packet/BATCH-249L` 8a690eff1, joined with `origin/packet/BATCH-250` 684cb5e83, then fd8e749ff, under ruling K1 (`claude/lane-briefs`). Critical: the posting kernel and one migration, `0221_unit_stock_custody.sql`. Batch 251 numbers: migration 0221, reader rung 143, test shards 182 and 183. No table, role, permission, table grant or EXECUTE grant added.

## What exists, what was missing, what this slice builds
- Existed: a tracked booking's Hand over / Return (`booking_apply`) and the stock kernel's transfer (`#post`), each in its own transaction. A rented unit was a record, not stock.
- Built: a unit's record type may declare a stock operation (`documentStock/v6`, effect `transfer`): its item, where it sits, where it is when out, and the one tracked role whose Hand over and Return move it. The kernel applies the booking on its own connection and writes the pair of movements; both commit or neither does.
- Built: a deferred check in the database, so no other door (linked step, import, direct call) can commit a hand-over without its stock, or the stock without its hand-over.
- Not built (ruling: later slices): the Customize form and drafter, the signed-in owner journey, and retiring `G12-rental-not-stock`. **G12 stays open.** Today only an authored release can declare the link.

## Claims
1. A confirmed Hand over moves one base unit from the unit's location to its out location; the confirmed Return moves it back to where it left from, whatever the unit's fields say by then.
2. The same request twice, at once or later, is one pair of movements and one answer.
3. A unit already out is not handed over again, a unit not out is not returned, and a stock refusal leaves the booking confirmed and both grants unspent.
4. The person needs the stock operation's own permission as well as the hand-over permission.
5. Neither half commits alone, and a transfer of another company, unit or person never satisfies a booking.
6. Races tested, none with a deadlock (PostgreSQL's own counter, so a hidden retry would show): Hand over against a Hold on the same unit, a stock count of the same item and location, and a Hold on the unit's own item by the same record, 20 rounds each; and against confirming a "Take from stock" slip, or its put-back, of the same record and item at another place, each side first, in a forced order. Nothing is claimed for other pairs.
7. The compiler refuses, in words: a pool, a kit, set or class member, a second Hand over or Return, an unlinked role that can hand the same unit over, exchange, quantity change, use correction, import, and a linked step onto such a role. The booking engine refuses the four commands again.
8. A company enrolled in stock accounting is refused the hand-over whole, in words (tested), until slice 2 gives it a neutral transfer. The operator reconciliation reads the unit's transfers as consistent (tested).
9. In a company not in stock accounting, a hand-over changes no cost: takes and put-backs of the unit's own item and of another item cost the same with a unit out, after it came back, and for a take made before it left.

## Ruling items checked (Reasoning 9)
`#post` runs READ COMMITTED (`booking_apply` raises otherwise, and it ran). The kernel sets `north_star.request_id`, and the call is outside the module role. A lock timeout is "try again" with both halves rolled back (tested by holding the unit's diary for 15 s). The booking takes the policy epoch after its rows, and the kernel takes it (a share lock) after the booking.

## Controls (`test/evidence/UNIT-STOCK-1.expected-red.json`)
15/15 red on the final code of fix round 2, each restored green. Ruling items a to g: `unit-stock-pairing`, `-refused-booking`, `-return-destination`, `-replay`, `-company`, `-permission`, `-one-connection`. Fix round 1: `-owner-company`, `-transfer-alone`, `-book-history`, `-history-proof`, `-declared-line`, `-other-role`. For (b), (c) and (g) the database's own checks still stop the harm, so those prove the first refusal and its words, not the harm.
Fix round 2: `-stated-time`, `-slip-lock-order`. Also red: `document-post-posted-unreachable` (moved in DOCUMENT-POSTING-s1).
Older controls whose definition moved to 0221 (unchanged since), run red in fix round 1: 16/16 (`booking-endpoint-lock-order`, `booking-workflow-hold-grant`, `steward`, `swap-target-company`, `booking-state-limit-enforced`, `booking-state-limit-after-receipt`, `booking-class-place-command`, `booking-blocked-snapshot`, `allocation-other-company-resource`, `document-books-setup`, `stock-setup-release-key`, `receipt-books-route`, `document-receive-review`, `-plan`, `-sign`, `x9-terminal-source`).

## Gates (lane, Node 22.22.2)
Typecheck, eslint and prettier on touched files, `regen-shared --check`, `db/schema.snapshot.json` regenerated (the replay snapshot in round 1; the migration is unchanged), manifest validation (4810 entries): green. Unit and architecture: compile, hold and record-writer files and the live target 54/54; hygiene and reachability 37/38, the one red being hygiene's matrix-lock test, which needs a real `docker ps` and cannot pass in the sandbox.
PostgreSQL (sandbox, fake docker), at the final code of fix round 2: `unit-stock-custody` 17/17, `unit-stock-costs` 10/10, and the slip and put-back suites `line-stock-hold` 8, `line-stock-hold-window` 11, `approval-composes` 11, `line-stock` 14, `document-stock-issue` 13, `document-stock-return` 10; 0 failed.
In fix round 1, not rerun except the two above: 20 neighbour files, 207 passed, 0 failed, 1 skipped: `document-stock-issue` 13, `-return` 10, `-valued` 2, `booking-commitments` 41, `booking-class-reservation` 35, `booking-slot-tracked` 2, `booking-start-guard` 4, `linked-step` 14, `linked-step-return` 7, `inventory-stock-count` 15, `inventory-stock-counts` 12, `stock-accounting-rails` 18, `stock-account-setup` 2, `dispatch-exact-set` 14, `dispatch-exact-set-serving` 2, `booking-slot-ui-states-set` 1, `unit-down-members` 3, `booking-availability` 7, `business-calendar-reader` 1 (1 skipped), `builder-line-billing` 4.

## Not verified
Full CI. Any screen: nothing in this slice is reachable by clicking. A live release that adds the link (a release that links the role was installed fresh; a release that removes the link was installed over it, tested). The unit rule for an owner whose negative-stock setting allows negatives: the hand-over then follows that setting.

## Test it yourself
```
export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/unit-stock-custody.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/unit-stock-costs.test.ts
node --import tsx --test test/unit/unit-stock-compile.test.ts
```
In plain terms: the first test puts one unit in stock in a yard, books it, hands it over and reads the stock: yard 0, out 1. It moves the unit's record to another yard while it is out, takes it back, and reads yard 1, out 0. The second takes costed stock and puts it back with and without a unit out, and compares the money. There is nothing to click yet; the form is slice 2.

## Decisions (one line each)
1. The link is found in SQL from the release that wrote the booking event, not from a stamp on the event: a stamp could be forgotten, this cannot. (The ruling said stamp.)
2. The booking step has no entry in the kernel's coverage ledger: that ledger only accepts module tables this posting wrote, and a booking writes none. The deferred check is its witness instead. (The ruling said register it.)
3. Four more objects changed than the ruling listed: `inventory_reviewed_movements` (where the comparison lives), `inventory_document_receipt` (it required a state change of the source record), `inventory_document_terminal_source` (now exempts transfers) and its new twin, one per booking and phase.
4. A stated time is cut to the millisecond, as text, and otherwise used exactly or refused by the booking engine. With none stated, stock takes the application's clock under the locks and the booking the database's: near midnight the two can fall on different business days. Slice 2 should use one instant.
5. A return carries the revision the unit had when it left, so it depends only on the stored hand-over; it works when the item or location was archived since.
6. A unit that went out before its role was linked returns normally and moves no stock.
7. `documentPostingDeclarationProblem` had its state checks lifted into a helper, unchanged, because a transfer has no state; older controls follow the code they mutate.
8. `booking.tryAgain` had no sentence for people; it has one now, with four new ones for stock.

## Fix round 1 (review of 678ffe035, REVISE)
- Item 1, fixed: `inventory_book_history` (0166, whole) checks a unit's transfer against its own document grant. The legacy branch is unchanged. Three older controls follow it to 0221, mutations unchanged.
- Item 2, fixed: another role may not hand over, import as in use, exchange or correct the use of a stock unit; one compile test per verb.
- Section 3, fixed: a moved lock set (40001) is "try again"; a stated time finer than a millisecond is cut to the millisecond for both halves; `currentUnit` checks both locations as it checks the item; the database compares an out line with the unit's own item and locations.
- That comparison is `inventory_custody_declared`, asked once in `inventory_finish_document`, not in `inventory_custody_movements`: that one is asked again on a retry, after the unit may have been edited.
- Lock cycle with a bookable item: Customize offers only custom records as owners, and those already lock before the item; an authored owner sorting after it could deadlock. The item now takes its place in the endpoints' order (`booking_lock_endpoint_plans`, 0059, whole; one new index). Its older control `booking-endpoint-lock-order` follows to 0221.
- Removed stock link while a unit is out: a true sentence, not a refusal at publish, which would enter release activation (another lane's topic) and pass 60 lines. The unit stays out until a release links the role again.
- `inventory_document_matches` with IS NOT DISTINCT FROM: accepted; the table CHECK and `inventory_reviewed_movements` cover the case.
- Editing a unit's location without moving its stock makes the next hand-over draw from the new location (refused if none is there); a return goes to the old one. Inherent to quantity-only custody.
- Section 4, fixed: the missing-booking-event test keeps the genuine receipt, audit and movements; each company equality has its own proof and control. Leftover markers replaced.

## Fix round 2 (review of 6aece1ce3, REVISE)
- B1, fixed: no JavaScript date reading. Digits after the third decimal are cut as text; the booking gets that text and stock the instant PostgreSQL reads from it. Text that is no time goes to the booking engine alone and is refused exactly as on an unlinked role (no zone, date only, 30 February, empty, a word, a number, a boolean), booking and stock unchanged. Offset, microseconds, both, and no fraction each give one instant in both halves.
- N1, settled: before the fix, a slip or put-back confirmed first gave 40P01 every time and the hand-over was undone. Both paths now lock the record before the item (`lockLineStockHost`, one lock-only query before `assertPostingMasters`; no check moved, the later lock stays). One other path can still lock an item before such a record: creating a record that links to both locks its linked rows in relation order (`module-runtime-interpreter.ts`, final review R1). A deadlock there undoes one side whole, so no stock is wrong, and writes that use the request's one retry are tried again. The race is the test.
- N2, N3, N4: said in the guarantees page and above. N5: `document-post-posted-unreachable` run red.
- Schema snapshot regenerated on a C.UTF-8 cluster: compared entry by entry with BATCH-250, only this packet's objects differ, and the shared entries keep their order.
- Test fixture only: the costs suite's visit also takes stock on its lines, and its item role is tracked, to give an unlinked role to compare with.

## Follow-ups
Slice 2: Customize field, drafter parity, owner journey, valuation control, G12 retired. Slice 2 REQUIREMENTS: (i) in a company with stock accounting, write a `neutralTransfer` outcome for every unit transfer, or `stock_ship_relief` refuses every later issue of the item; (ii) the confirmation shows and binds item, from and to (today the executor re-reads once if they changed after review); (iii) refuse, at publish, removing the link while a linked unit is out. Slice 3: pools and partial returns. Slice 4: a linked step that carries a stock hand-over (design read first).
