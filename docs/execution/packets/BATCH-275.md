# BATCH-275 — accepted pieces joined, and their crossings with batches 271 to 274

Status: BUILDING (all pieces joined at `f17525114`; the last checks run)
CI tier: pending full
Branch `packet/BATCH-275` from `packet/BATCH-274` `fa483090e`, with 274 merged up to `3fbac7a9d`. Integrator lane: no new feature.

## Pieces
| Piece | Accepted, joined | Migration, reader | For the owner |
|---|---|---|---|
| SHOP-RESULT-1B | `4cd59cf47`, `f6d46ba55` | 0327, none | The income statement can show a column for each shop, department or place. A click on an amount opens the entries behind it. |
| PROOF-3 | `fed57069a`, `3603691cd` | none | Nothing new on a page: one company was run from blank through hiring, repairing and building. It names four things that are wrong today; batch 276 cures them. |
| RECORD-FOLLOWS-2 | `eade228d1`, `34ebdb025` | 0328, operation 240 | Delivery and collection stand in one list of jobs, and each follows its own day. "Change dates" of a booking moves the right one with one yes. |
| RHYTHM-CUSTOMER-1 | `073dd8026`, `cc592f236` | 0329, surface 240 | How often a hire is billed can follow the hire, its order, or its customer. A change never bills a day twice or leaves one out. |
| SHOP-RESULT-2 | `e91edda58`, `fc9599777` | 0330, operation 241 | Goods sold, used, returned, counted or finished stand in the result of their shop. They keep the shop they had when they went. |
| PRICE-DAYS-1 | `560e15878`, `788f9d62f` | none, surface 241 | A part of a longer price is charged by started days. A price per month goes by the calendar: a whole month costs exactly its price. |
| MARKUP-1 | `dd2dc4ff5`, `7a0ab88fa` | none, operation 242 | A price can start from a cost on the same line plus a percentage or your own table. When the cost changes later, the price stays and a note says the difference. |
| STOCK-SPEED-1 | `c7ae8942d`, `8c44c0dd9` | 0331, none | Receiving and sending back goods answer in about two seconds instead of four to seven, and no longer slow down with each delivery. |
| SMALL-GAPS-275 | `21006a67c`, `4b5a80702` | 0332, pages 242, operations 243 and 244 | An action can give a record its own number, such as a contract number at Agree. A list shows what is done and not billed yet, and an action can ask that the customer is still active and owns the machine. |
| CREDIT-FREES-1 | `45a17629f`, `3411f6821` | 0333, none | When you credit a whole bill line, you are asked whether the work is billed again. If yes, the next press bills it once more, and only once. |
| PARTS-BY-SECTION-1 | `420382a07`, `f17525114` | 0334, operation 245 | One work order can serve several sections of a job, and each part's cost counts for the section its line names. A button moves a saved line to another section of the same job. |

## Where they meet
1. **Two units, four jobs (owed).** Two units of one order, each with its delivery and its collection in one list: four jobs, never five. Another last day moves that unit's collection alone; a unit taken off calls off its own two. `batch-275-joined`.
2. **The report and the goods.** The income statement by shop (1B) shows the goods of SHOP-RESULT-2 in their shops, adds up to the whole, and each amount opens entries of the same sum. In `goods-marks-taken`.
3. **One lock order.** RECORD-FOLLOWS-2 makes "Change dates" a press with locks of its own; batch 274 had split what a removed line takes. Both stand: keys, bookings (the changed one among them), coverage, company, number series, draft, rows. A followed action that gives a number (SMALL-GAPS-275) takes its series there too, by the same list of keys (read, not run).
4. **Two functions, stated by three pieces.** `staff_member_closed_part` and `staff_part_waits`: each starts from the last (0328, 0329, 0332; the first of them also 0334), so nothing opens again in the real sign-in: `mark`, `moments`, `rhythm`, `closingDay`, the ready list, a number by an action, the two new questions, the condition through a line.
5. **`ledger_mark_copied`, stated by SHOP-RESULT-2 and STOCK-SPEED-1.** 0331 keeps both: every proof 0330 added, and each row finding the next by its key. It is the only function both name; the other seven of 0331 are its lane's text to the letter. `stock-speed-before.ts` compares with 0330's text.
6. **SHOP-RESULT-2 stood on an older base.** Nothing on this branch had restated any of its functions (both database pictures compared), so its text stands whole.
7. **A price per month under every rhythm (owed).** 930.00 a month, 11 June to 1 August: 620.00 + 930.00 by the month, 860.00 + 690.00 every 28 days, 1,550.00 once, 155.00 + 915.00 + 480.00 through the 15th; changed from 28 days to monthly on the running hire still 1,550.00. Every bill tells its days. `batch-275-rhythm`.
8. **Units, a price per month and the shops (owed).** One order: a whole July 930.00, ten days 300.00, one day 30.00 (930.00 / 31); another order 930.00. By shop: 1,260.00 and 930.00, and the whole is the income statement. `batch-275-joined`.
9. **Credited whole, billed again (owed; the last cases asked by the join review).** By the day, 1 June to 1 August is 2,010.00. The only bill of 840.00 credited and freed, then by the month: 1,020.00 + 990.00; the credit cannot be voided while its days stand on the new bill. The first of two bills credited, then once at the end: 2,010.00 in all. Billed ahead twice and the second freed: by the month 840.00 + 180.00 + 990.00, or back after 37 days 840.00 + 510.00. At 930.00 a calendar month, 11 June to 1 August: June freed, then every 28 days 860.00 + 690.00; July freed and back after nine days of it 620.00 + 270.00; July or June freed after both were billed, in another rhythm 1,550.00 in all. `batch-275-rhythm`.
10. **A later cost over two sections and two shops.** Three bolts at 10.00, two for the frame (North, South), one for the gate (North); 1.00 of freight on nine: the frame 20.22, the gate 10.11, North 20.22, South 10.11, the job 30.33; taken out again, all as before. `batch-275-sections`.

## Found on the way
- **An invoice that Generate drafts cannot get a shop by hand.** The edit of a saved record takes no link (PROOF-3, row 10), so 1A's "Not marked until a person fills it" has no button yet. No amount is wrong; for the orchestrator.
- **Two crossings of CREDIT-FREES-1 with batch 273's last commits, cured:** a type exported twice in `void-asks.ts`, and two names of a test design that had moved.
- **PRICE-DAYS-1's two sentences to customers** (a voided month billed again, a price charged whole) are right since `560e15878`; nothing was changed.

## Test machines
Shards 1 to 617 (274 had 593; `--repack` would save one and move 1,090 files, so not done). The evidence downloads failed from 602 shards; the orchestrator allowed one more digit (his answer of 26 December), alone in `d8c7feecf`: 21 download patterns of the job "Executed-file reachability" become 41, nothing else in `ci.yml` by hand. `test-reachability` is unchanged and proves "exactly once" and "at most 32" for every evidence name: red with a missing pattern, red with a doubled one, green as it stands. Every number to 1,279 is matched; "at most 32 files" is reached at shard 1,202. Each matrix stays under 250.

## The general rule: does a compile check become stricter for something that could be live?
- **MARKUP-1: yes, cured here.** It refuses a price shown to a role without its cost when the role sees all that the cost is worked out from. The compiler asked that of recorded designs too, so a company with such a price live could never save in Customize again (red: the design before MARKUP-1 compiles, with it not). Now it is asked only of the change being saved, and not where it was so before (`role-reads.ts`, `compiler.ts`, `apply.ts`; `batch-275-older-price`).
- **PARTS-BY-SECTION-1: no.** Lines with stages of their own keep their meaning and bytes; `throughLines` and the button come only with its own choice.
- **SMALL-GAPS-275 and CREDIT-FREES-1: no.** The first refuses only its own new parts; the second adds a question at Issue and no compile check.
- **The others: no.** Each new refusal needs the piece's own new choice. RECORD-FOLLOWS-2 refuses a date with a time outside its new list; such a copy was refused before too. PRICE-DAYS-1 asks its new question only of a plan the change being saved brings in.

## Controls
- **Deleted, outside the five areas, their test stays:** `executed-file-prior-attempt` (CI-EVIDENCE-ATTEMPT-1), `evidence-download-gap`, `evidence-download-twice`, `evidence-download-unbounded` (CI-EVIDENCE-DOWNLOADS-1): they named download patterns that were split.
