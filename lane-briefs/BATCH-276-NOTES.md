# BATCH-276: notes for the join (kept by the orchestrator; BINDING)
Base: packet/BATCH-275 at `3042aa2e4` (main 0f43a8347 in it; its last read is ACCEPT and only tests and records can still follow: merge them when they come). Once main holds 275, merge main.
**Numbers for every piece:** each claims 0327 and reader 240 on its own branch; here migrations start at 0335, surface readers at 246 (operation and page readers: the next free one after 275's). ONE last text each for `staff_member_closed_part` (275's last: 0334) and `staff_part_waits` (0332) with the rows of all pieces; a piece's own text would silently lose rows.

## Order. A = take now, B = only when this table says so
| | Piece | Take |
|---|---|---|
| A1 | JOB-GAPS-276 | `6042bc342`; run job-gaps-276-rights and line-host |
| A2 | CHARGE-FAST-1 | `4bbeda804`; restates booking_usage_owner from 0325; longest wait limit 250 ms |
| A3 | APP-SIZE-1 | `f2119b52e`; renumber also in the two renewal controls; app-size-once; PROOF-3's "holds 55" turns over |
| A4 | MADE-UNIT-1 | `e62088438`; every made-unit file and the neighbours its record lists |
| A5 | OPENED-FILLS-1 | `0d3b25841`; run work-plan and opened-fills first |
| A6 | CREDIT-LINE-ACCOUNT-1 | `7bc4a1222` |
| A7 | LOT-EXPIRY-1 | `8f246eb71` |
| A8 | ORDERED-PARTS-1 | `abe081753` |
| B | SCAN-CLEAN-2, EXCHANGE-ASKS-1, START-UNDO-1, MOVE-IN-BOOKS-1, SELL-HOME-1, PRICES-HOME-1 | code accepted; take the head when the piece's own record says BUILT |
| B | ASSET-VOID-GUARD-1, COST-HOME-1 | small points left; only when a line below says so |
| last | LOST-UNIT-2 | code accepted; only when a line below says so (hidden examples run again first) |

## Where they meet (older "in repair" remarks are settled by the table)
## Where they meet
- CREDIT-LINE-ACCOUNT-1 (in repair) with CREDIT-FREES-1 of batch 275: "Bill it again?" would also be asked on supplier credits in a customer's words: ask it for customers only, with a test. Its migration comes after 0330 and 0331 (ledger_mark_copied).
- ORDERED-PARTS-1 (in repair) with MARKUP-1 of batch 275: `cheaperShop` in test/helpers/proof2-repair-stock-days.ts becomes 110.00 / 10.00 / 120.00 with the new sentence; its surface reader follows 275's 242.
- EXCHANGE-ASKS-1: ACCEPT at `30190d820`, take the head when its record says BUILT; also run `exchange-asks-shared` (its suite 598 is taken, renumber). At the join: BATCH-275 holds migrations up to 0333 and surface readers up to 244, renumber both; restate `staff_member_closed_part` and `staff_part_waits` from 275's 0332 text. LOST-UNIT-2 restates `booking_fulfil`, `booking_owner_live`, `booking_linked_state` and `staff_member_closed_part` too: the later migration starts from the other's text and keeps both sets of lines. Add one test: an exchange, and its undo, on a booking with a reported loss. The full list is in origin/claude/review-EXCHANGE-ASKS-1.
- LOT-EXPIRY-1: ACCEPT at `0c9877aba`, take the head when its record says BUILT. At the join: 275 uses migrations 0327 to 0333, so renumber and move the paths of its 5 + 6 controls; six files conflict; in `surface-runtime.ts` keep both sides of `showIssue`. List in origin/claude/review-LOT-EXPIRY-1.
- START-UNDO-1: ACCEPT at `4ea77774b`, take the head when its record says BUILT; carry the new `press_touched` text when its migration is renumbered. At the join: its migration follows 275's 0333; restate both closed-part functions from 0332, not 0325; move the reader rung up; `open_item_freed_lines` needs an answer in its list. With LOST-UNIT-2 and EXCHANGE-ASKS-1 keep the closed-part rows of all. LOST-UNIT-2's `addLine` on the pressed record must refuse the undo, or a new start doubles the line: one test. List in origin/claude/review-START-UNDO-1.
- MOVE-IN-BOOKS-1 (part (a) accepted, (b) in repair) at the join: migration and rung after 275's (0333, 244); restate the two closed-part functions from 0332 or its rows are lost silently. With LOST-UNIT-2: `unit_place_counts` leaves out lost units, one line and one test. With EXCHANGE-ASKS-1 keep both sides in `STAFF_PARTS_CLOSED` and the proof3 helpers. List in origin/claude/review-MOVE-IN-BOOKS-1.
- OPENED-FILLS-1: ACCEPT at `6b744c6f0`, take the head when its record says BUILT. At the join run `work-plan` and unit `opened-fills` first and `check:language-coverage`; readers 240 and 241 move after 275's 244; shards packed anew. List in origin/claude/review-OPENED-FILLS-1.
- CREDIT-LINE-ACCOUNT-1: ACCEPT at `3942c58a1`, take the head when its record says BUILT (two sentences may follow). New control `cla-asset-line-refused` and its count. List in origin/claude/review-CREDIT-LINE-ACCOUNT-1.
- ASSET-VOID-GUARD-1 (new, small, from 05:59Z): the void of a bill whose asset was disposed of. Joins only if accepted before the join is otherwise complete.
- PRICES-HOME-1 (in repair) at the join: suites 594 and 595 are taken in 275; COST-HOME-1 conflicts with it in the exit test and the `without-built-in-orders` helper, keep both sides. `check:app-release` must confirm the shipped bytes. List in origin/claude/review-PRICES-HOME-1.
- CHARGE-FAST-1: ACCEPT also at `87c0b6a6d`, take the head when its record says BUILT (third session: times and gates). At the join unit `charge-page` besides the first review's list; `charge-so-far-periods`: longest wait before and after, limit 250 ms.
- SELL-HOME-1 (in repair) at the join: `staff_member_closed_part` from the joined branch's last text (its own would reopen nine rows of 275); two code conflicts with 275, keep both sides; LOST-UNIT-2 only with its B1(b) cured. List in origin/claude/review-SELL-HOME-1.
- LOST-UNIT-2 (in repair) at the join: with 275 `billing/quote.ts` merges WITHOUT a conflict but broken (`floorOf` declared twice, one copy with a name out of scope): mend by hand, types show it. EXCHANGE-ASKS-1 restates three booking functions: the later text holds both. One combined last text of `staff_member_closed_part`. Lists per branch in origin/claude/review-LOST-UNIT-2.
- ORDERED-PARTS-1: ACCEPT at `543bf84ba`, final at `abe081753` (record only). MARKUP-1's `cheaperShop` figures, pins and shards are made again.
- PRICES-HOME-1: ACCEPT at `8f5327edc`; a small addition (blanks instead of a false open 0.00) is coming, take the head once its record says BUILT. `record-fact.ts` and `record-facts.ts` also change in 275 and SELL-HOME-1: keep the `creditLimit` reads entry, otherwise nobody sees the rule's figures.
- SELL-HOME-1: ACCEPT at `67ae239b8`, take the head when its record says BUILT. With 275 it also conflicts in `requireStays`: keep both questions, pass `null` as the last argument of `recordNames` there; any other call needs the company its reads were decided in. Shard 595 is taken by five packets: deal the shards again. Run `sell-home-shared` and the control `sh-other-company-named`.
- LOST-UNIT-2: ACCEPT at `d760933ce` with step 3; a lock-order repair follows (short read). Its reader rungs 240, 241 are taken in 275: two new ones.
- MOVE-IN-BOOKS-1: ACCEPT at `c4f09d7fa`, take the head when its record says BUILT. **With LOST-UNIT-2:** `unit_place_counts` must also leave out units that are lost, with a test, otherwise honest hand-overs at that place are refused. Restate the closed-part functions from 275's last text plus `placeChanges`. EXCHANGE-ASKS-1: keep `asks` and both sides of the proof3 helpers. LOT-EXPIRY-1: numbers and generated lists only.
- CREDIT-LINE-ACCOUNT-1: BUILT, take `7bc4a1222` (what came after the acceptance was read: only the refusal's words, the number told to who may see the register).
- ASSET-VOID-GUARD-1: ACCEPT at `a8643fb93`, small additions coming (short read), take the head when BUILT. Its migration's file name also stands in one unit test and nine controls: renumber there too. Keep all refusal branches in `#post` of open-item-capability-executor.ts beside CREDIT-LINE-ACCOUNT-1.
- COST-HOME-1 (in repair, one point): **its migration must come AFTER 275's 0331_stock_speed.sql and be restated on 0331's texts**, otherwise 0331 overwrites the protection and costs show again; a test for that must be green on the joined tree. With PRICES-HOME-1: keep both packets' removals in built-in-orders-exit.test.ts. BILL-PRICE-1 (277) stands on it.
- LOT-EXPIRY-1: BUILT, take `8f246eb71`.
- MADE-UNIT-1: BUILT, take `e62088438` (notes after it are mine).
- START-UNDO-1: BUILT, take `cbbb5b2cd`.
- PRICES-HOME-1: ACCEPT also at `2f4465d0d` (own invoices not counted); one more line follows, take the head when BUILT. Keep `openAccounts` above the query gateway in serving-gateways.ts; run bill-taken-credits and customer-credit on the joined tree.
- SELL-HOME-1: BUILT, take `2891660af`.
- COST-HOME-1: ACCEPT at `05d2c1759`; code may be joined now, its record follows with BUILT. Its migration is restated from the last texts and runs after 0331 (yours from 0335).
- ASSET-VOID-GUARD-1: ACCEPT also at `b19cdbc26`; its code may be joined now. When you renumber its migration, also change FIXED-ASSETS-WIRING-1.expected-red.json and test/postgres/fixed-assets.test.ts; run fixed-assets-product on the joined tree.
- LOST-UNIT-2: code ACCEPT at `59b1c0318`; a regenerated schema snapshot follows. Join it LAST, and only after I write here that the hidden examples are read.
- EXCHANGE-ASKS-1: BUILT, take `8c9dd61dd`.
- SCAN-CLEAN-2: ACCEPT, take `6b38cb614` (four later one-line trims read by the orchestrator, 08:25Z).
- COST-HOME-1: BUILT, its record is final: take `eaba82a15`.
- ASSET-VOID-GUARD-1: BUILT, take `cfced2b8a`.

## Join review of the first 14 pieces: ACCEPT at `cbb12a54e` (origin/claude/review-BATCH-276, 08:55Z)
- **Ruling, real sign-in:** "New credit note" is open there and would now also credit a supplier's bill line by line, and invoices whose lines choose their account. Both are new money parts, so they stay CLOSED in the real sign-in until a ruling names them: what the form could do on main it goes on doing, the two new cases are refused there in one sentence, at the page, at the press and in SQL if the others are guarded there too. One test for each, one control (permissions). Add them to the list "after its own review".
- **Tests the join owes** (side by side, on PostgreSQL): exchange with a customer's own rhythm; credit by account under a changed rhythm; undo with an order of parts; undo with two buttons told apart by a choice; undo of a finished unit after an arrival type was rolled back; write-off after an exchange, then exchange back. Give each its figures.
- **Older controls that were only pointed at 0335 to 0344** in money, bookings and rights: list their names in `docs/execution/packets/BATCH-276.md` or a file beside it; the orchestrator runs them on GitHub.
- **The three pieces to come:** start `staff_member_closed_part`, `staff_part_waits` and `booking_fulfil` from 0343, `booking_move_open` from 0341; do not state `ledger_mark_copied` again. LOST-UNIT-2's added line on the pressed record must stop START-UNDO-1's undo: a test. Measure the design limit again with all 17 in.
- PRICES-HOME-1: BUILT, take `4fa16250d` (the last three lines read by the orchestrator).
- MOVE-IN-BOOKS-1: BUILT, take `cdf2db538`. With it 16 of 17; only LOST-UNIT-2 is left.
- ORDERED-PARTS-1's record is final at `153491063` (only its record moved): merge it.
- Merge `packet/BATCH-275` at `907cee3cb` or later (step-field crossed 12:00 UTC): two tests repaired after its first full run (price-difference-account lists `ledger_result_page`; result-report-speed has 2 GB). If a piece of 276 makes a function that names `purchase_price_variance`, it stands on that list too: say there whether it reads or posts.
- **LOST-UNIT-2 joins this batch, now.** Merge `packet/LOST-UNIT-2` at `19cac1b8e` (code accepted at `59b1c0318`, only tests, record and picture since; its record commit follows, merge it when it says BUILT). It has been proven on examples of its own kept elsewhere: all right. Its migration takes the next free number on your tree; each function it states again starts from its LAST text there (booking_fulfil 0343, the reads of the undo beside SELL-HOME-1, START-UNDO-1, EXCHANGE-ASKS-1 and MOVE-IN-BOOKS-1: read every pair and name it). Crossings with figures: a lost unit whose hire was exchanged; one of several units lost on a line, the others go on and are billed; lost, then undone, with a rhythm bill between; lost in a shop whose result is reported by shop; a kept unit sold after the undo. Then the record, regen, all quick checks, 'all 17 pieces joined', and code final.
