# BATCH-276 — accepted pieces joined, and their crossings with batch 275

Status: BUILT (all 17 pieces joined; gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225
Branch `packet/BATCH-276` from `packet/BATCH-275` `b2635504e`, with 275 merged up to `6d10fcafd` (final, its full run green), and main at `2d971abc5`, which is the same tree. Integrator lane: no new feature.

## Pieces
| Piece | Joined | Migration, reader | For the owner |
|---|---|---|---|
| JOB-GAPS-276 | `6042bc342` | 0335, operations 246 and 247 | A ready-made list brings its prices along where both sides have the same currency. An action can ask for a line in a list, a number such as a price, or a photo first. |
| CHARGE-FAST-1 | `4bbeda804` | 0336, none | A list of 25 records shows its “charge so far” in about half the time. No amount changes. |
| APP-SIZE-1 | `f2119b52e` | 0337, none | One company can hold about 150 kinds of records of its own instead of 55. Customize opens in seconds after the first time, and a company with many saved changes can save again. |
| MADE-UNIT-1 | `e62088438` | none, operation 248 | A finished piece with a serial number becomes a record of its own, once, ready to be booked. Undoing the finish takes that record off again, or says why it cannot. |
| OPENED-FILLS-1 | `0d3b25841` | none, operations 249 and 250 | A check that Confirm opens names the machine that was booked. Time on a job goes on one of its open tasks, and the plan says when a “not before” day has passed and nothing has begun. |
| CREDIT-LINE-ACCOUNT-1 | `7bc4a1222` | 0338, none | A credit lowers the very account each of its lines was billed to, also for a supplier's bill. A line that bought a machine in the asset register is refused in words. |
| LOT-EXPIRY-1 | `8f246eb71` | 0339, none | The last day of a lot is asked when it arrives, or read from a file. The company says whether expired goods may go out with a reason, or not at all. |
| ORDERED-PARTS-1 | `abe081753` | none, page 246 | “Ordered cost” beside a job shows what is still to come when an order is billed in parts. A credit for the price alone makes nothing “ordered” again. |
| START-UNDO-1 | `cbbb5b2cd` | 0340, page 247 | One button takes back everything one press made, while nothing has happened with it. If somebody already worked on one of the records, nothing is undone and the page says on which. |
| SELL-HOME-1 | `2891660af` | 0341, operation 251 | An action such as Sell or Write off can wait until nobody has the thing. Before the yes the page says which stock slip is still needed. |
| COST-HOME-1 | `eaba82a15` | 0342, none | What goods cost comes from the record that brought them in, also one the company built itself. Who may not read those records sees no cost. |
| EXCHANGE-ASKS-1 | `8c9dd61dd` | 0343, operation 252 | An exchange can ask for a reason and allow only a unit of the same kind. It can be written down as a record of its own, with its own delivery and collection. |
| SCAN-CLEAN-2 | `6b38cb614` | none | Nothing new to see. Very long typed numbers can no longer slow the server down. |
| ASSET-VOID-GUARD-1 | `e78757cb8` | 0344, none | The bill of a machine that was sold or scrapped can no longer be voided, so its cost cannot leave the books twice. The page says how to put it right. |
| PRICES-HOME-1 | `4fa16250d` | none | The price finder, the customer's page and what a customer owes work without the ready-made orders. |
| MOVE-IN-BOOKS-1 | `cdf2db538` | 0346, operation 253 | A transfer by hand works in a company with stock in its books, and moves no value. “Kept at” can be put right on a saved record, after its stock has moved. |
| LOST-UNIT-2 | `b7f5b1c13` | 0347, operations 254 and 255 | “Report lost” ends the rental, takes the unit out of stock at cost and bills it in one yes, also for one unit of several. One more yes takes all of it back. |

## Where they meet
1. **The parts closed in the sign-in.** `staff_member_closed_part` was stated by JOB-GAPS-276, START-UNDO-1, SELL-HOME-1 and EXCHANGE-ASKS-1, `staff_part_waits` by START-UNDO-1 and EXCHANGE-ASKS-1: each starts from the last text before it (0334, 0332), so every row of 275 and of the pieces stands. Last text of both: 0347 (LOST-UNIT-2's parts; `placeChanges` came with 0346, the ruling's `eachAccount` with 0345). The worker's own list missed EXCHANGE-ASKS-1's `asks`; added here, with its test.
2. **“Bill it again?” (CREDIT-FREES-1) is asked of our own bills alone.** CREDIT-LINE-ACCOUNT-1 gives suppliers a credit line by line; its Issue does not ask and sets nothing free (`open-item-capability-executor.ts`, `billedByUs`). Test: a supplier's bill credited whole in `credit-line-accounts`.
3. **`ledger_mark_copied`:** 0338 renames and wraps 0331's text, so the proofs of SHOP-RESULT-2 and STOCK-SPEED-1 stay whole. A later piece must not state it again in full.
4. **PROOF-3 turned over:** more than 55 record types (APP-SIZE-1); shares onto a bill of two accounts, and 30.00 and 15.00 credited off 4000 and 4500 (CREDIT-LINE-ACCOUNT-1). JOB-GAPS-276 leaves its refusals as they are.
5. **MARKUP-1's cheaper shop:** billed 110.00 of 120.00 without a quantity is now 110.00, 10.00 and 120.00 (ORDERED-PARTS-1).
6. **A step that opens a record** keeps both new kinds: finished goods (MADE-UNIT-1) and the Confirm of a booking (OPENED-FILLS-1).
7. **A record named in words** needs the company its reads were decided in (SELL-HOME-1); the undo of a finish (MADE-UNIT-1) now gives it too.
8. **START-UNDO-1 and 275:** `line_cost_places` and `open_item_freed_lines` have their answer in `press-undo-tables`. Buttons with a choice of their own (RECORD-FOLLOWS-2) store their own ID, which `press_made` reads: read, not run.
9. **CHARGE-FAST-1 and 275:** nothing in 275 states its functions or calls the five old signatures. A plan with a customer's own rhythm is a new object, so it is worked out each time and never taken from the kept one.
10. **The live answer of a booking** is one text for a record and for a page since CHARGE-FAST-1 (`booking_live_answer`, 0336). EXCHANGE-ASKS-1 had restated the older function: its reasons of an exchange stand in the one text now, so page and record cannot differ.
11. **COST-HOME-1 after STOCK-SPEED-1:** 0342 renames 0331's fast text to `inventory_valued_route_reads` and wraps it, so the protection stays; `cost-home-rights` is red in the other order.
12. **A press opens records of two kinds:** the finished piece (MADE-UNIT-1) and the exchange that is written down (EXCHANGE-ASKS-1) go through one door, each with a key of its own.
13. **The ruling on “New credit note”** (join review, 0345): in the real sign-in a supplier's bill, and an invoice whose lines choose their account, are not credited line by line until a ruling names them. The change says it by a word of its own (`creditsLines.eachAccount`), refused in one sentence at the page, at the press and in SQL. Against one account, and line by line where all went to one account, the form does what it did on main. Test `credit-accounts-closed`, control `b276-credit-accounts-wait`.
14. **Two faults of 275 found here too:** PROOF-3's company lost its own cost list when MARKUP-1 renamed two steps, and `line_cost_places.principal_id` had no answer in `standing-authority`. 275 cured both itself (`f45dafed8`); its words are taken.
15. **LOST-UNIT-2, pair by pair.** `booking_fulfil` and `booking_linked_state` start from EXCHANGE-ASKS-1's 0343; the live answer is that one text for a record and for a page (CHARGE-FAST-1), with the lost mark; `booking_owner_corrections` keeps 0336's argument. Both closed-part functions start from 0346, and `losses` waits in both walls. MOVE-IN-BOOKS-1's `unit_place_counts` leaves a lost unit out, or honest hand-overs at its yard are refused (control `b276-lost-stands-nowhere`, red and restored). START-UNDO-1: an action that adds a line to its own record has no undo, and the compiler refuses to give one that has an undo such a step (unit `batch-276-undo-line`); its plan is `PressUndoPlan` now, because both pieces had a `TakeBackPlan` in one file and TypeScript joined them silently. SELL-HOME-1's `booking_move_open` is not touched: a lost unit is not free, and neither is one that is out again. PRICE-DAYS-1: `floorOf` stood twice in `quote.ts` and is one again.

## The crossings the join owed (PostgreSQL, figures by hand)
| Test | Result |
|---|---|
| `batch-276-rhythm`: exchanged for a reason and back, billed every 28 days, or by the month | 840.00 + 840.00 + 330.00, and 1,020.00 + 990.00: 2,010.00 each, as with one pump all along |
| the same file: time on 4000 and a fee on 4500, the time credited whole and billed again by the month | 4000: 840.00, 0.00, 1,020.00, 2,010.00; 4500: 120.55 throughout; receivables agree |
| `batch-276-undo-order`: one press orders the parts, and the undo | ordered 120.00, 216.50, 120.00; once the order is sent the undo is refused and 216.50 stays |
| `batch-276-undo-choice`: two buttons of one type, told apart by a choice | the delivery is undone and the collection stays, and the other way round |
| `batch-276-finish-rollback`: a unit made of parts of two arrival types, one rolled back | the undo of the finish takes the unit and its 60.00 together; the books agree to the cent |
| `batch-276-exchange-scrap`: written off after an exchange, then the exchange back | refused, 1/1 stays, the Swap and its two trips stay open; a third pump takes the place |
| `batch-276-lost-beside`: a unit that came by an exchange is lost, no exchange back until the loss is taken back; and its yard | 8,800.00 + 300.00 + 25.00 = 9,125.00, then void; stock 9/1, 9/0, 9/1; the others go out while loose pieces lie at the second yard |
| `batch-276-lost-money`: a loss between two bills of a 7-day rhythm, by shop, then the unit sold | 400.00 twice, 11,525.00, void; at the end the same as a twin that was never lost; 9,400.00 cost with its shop, and 0.00 after the undo; sold only once it is home |
| `lost-of-several` (the piece's own, on the joined tree): one of three lost on its line | one bill of 180.00 + 270.00 + 9,400.00; the third goes on, 360.00 |
| `batch-276-lost-free`: a loss the company does not charge, the same press sent twice, and its undo | 400.00 + 100.00 + 25.00 = 525.00, once, then void; no line of the unit |

## The general rule: does a compile check become stricter for something that could be live?
No, for all seventeen. Each new refusal needs the piece's own new choice; APP-SIZE-1 widens limits, CREDIT-LINE-ACCOUNT-1 allows what was refused, CHARGE-FAST-1, LOT-EXPIRY-1, SCAN-CLEAN-2 and ASSET-VOID-GUARD-1 change no check. COST-HOME-1 refuses a take at cost only where no record brings goods in at one and the built-in ones are gone, which no shipped design is.

## Migrations, readers, shards
0335 to 0347; operation readers 246 to 255, page readers 246 and 247. The schema picture is made on a `C.utf8` cluster. New files have shards 618 to 674 of their own.

## Older controls
95 controls in money, stock, bookings and rights only name a later file now, because their function is stated again: `BATCH-276-older-controls.md`, run by the orchestrator on GitHub, with 18 more that got a new text and the 144 new ones.

**The six the orchestrator found not red, repaired at `6d210dea33`; tests and evidence only.** `sh-open-in-database` read a stale migration: that test and every other that reads a closed part, a refusal or a state by a fixed file name now find the last text themselves (`last-function-text`); only `sell-home` had gone stale. `lu1b-undo-forgets-the-rent-alone` and `lu1b-repeated-press-called-changed` stand on `batch-276-lost-free`, the design that still reaches them. `b276-lost-stands-nowhere` and `hire-right-late-hand-over` name the second test they turn red (S29 hands over late too). `cla-marks-as-issued` has the room it needs. “TODAY WRONG S29” is still true and another road: a write-off by hand, in a company without a “Report lost” list. All six red here on the text they name, and restored; their files are green.

## Filed by the second join read (ACCEPT at `eaf393fb8`), for LOST-SAYS-1
The lock order of a list of steps with followers; the place of a lost unit is refused with a reason that is not the real one.

## Gates on the joined tree
- With main at `2d971abc5` merged: types; the real production build; eslint and prettier on touched files; `regen-shared --check`; boundaries (1,830 files); app and demo release; expected-red validate (7,962 entries); `git diff --check origin/main...HEAD`: green.
- Node 22.22.2, 0 failed: integration 483 (2 skipped), agent 110, compiler 241 (1 skipped), walkthroughs 511, `test:contracts` 93, compile-perf 5. Unit, all 522 files: 311 on the rehearsed join (`27b771d09`, the same program code: 1,146, 1,327 and 1,219 pass, one red that LOST-UNIT-2's last commit cures), the other 216 on `5db7fbba5` (1,107, 1,336 and 1,277). Seven parts of 1,756 to 1,958 s, no file twice, none lost.
- **Found by the page budget and cured:** the review of a task asked 49 statements where 46 are allowed (batch 275: 45). LOT-EXPIRY-1 asked which items have dates by a read of its own; it now takes the answer the page's snapshot carries for its menu. 45 again; `lot-expiry-arrival` 13, `-finish` 4, `-paper` 3.
- Alone on an idle machine: performance-budget 7; the densest design 7,655,771 of 7,667,712 bytes, its output 16,392,750 of 16,777,216; `charge-so-far-periods` 3 (934, 887 and 885 ms for 25 records, longest wait of another request 19 ms, limit 250); `result-report-speed` 3.
- Browser, on the installed Chromium: `message-catalog` 19; the composed journeys 28 (`assistant-panel` twice red by a time limit beside other work, each of its two tests green once).
- PostgreSQL: 215 files, 1,533 tests, 0 failed, 0 skipped, counting the last run of each: every piece’s own files, the crossings, and those that meet a function stated again. They ran while the pieces were being joined, the last ones on `0b441ccf4`; not every file was run again on that head. `migrations` and the snapshot are right on a `C.utf8` cluster; in this sandbox's own en_US six `attest_booking_approval` rows change places.
- By the orchestrator on GitHub: the 46 architecture files, all controls named above, the schema picture. Its full run of `0b441ccf4` was red in three files. `prepaid-costs` was not among the files run here: since LOST-UNIT-2’s `reviewRefused` a person without the ledger’s own right reads 422 instead of 403; nothing is shown or booked. The orchestrator cured it in `surface-runtime.ts` (`9fab82dd0`), with tests moved to the new words and the 409 of an overtaken page (`aa3b97565`). Checked here: types; `prepaid-costs` 16 and `lost-of-several` 9 on `a5b03c150`; `owner-clicks-contract` 1 and `lost-of-several-locks` 3 on `aa3b97565`. The other two were tests: `owner-clicks-contract` (the old words) and `lost-of-several` (on a slow machine a page says “try again”; it is asked again). The next full run found a third: `hire-corrections-edges` moved a hand-over back to before its unit's stock was entered, on a fast machine; it waits a second (`8f2afafe9`). **The full run is green: https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225 (`8f2afafe9`, 717 jobs).**
