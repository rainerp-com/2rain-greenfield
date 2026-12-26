Verdict: ACCEPT
a1630cc48ca2c0beb64a9014233867c78362c6f5
PARTS-BY-SECTION-1 is not in this read; it comes as a second one. Ten of eleven pieces are.

Join review, read only: git texts, nothing was run. Base: `3fbac7a9d` (the merge base; 2b9e9fda4 is one commit of tests further). `origin/main` is wholly contained.

## Blocking

None. No wrong money, stock, booking, right or data was found where the pieces meet, and no weakened check.

## Checked

1. **Migrations 0327 to 0333.**
   - Each restated function starts from its last earlier text (database pictures of base and join compared, and the texts pairwise, also with 0323 to 0326). 25 routines changed and 31 are new; only `stock_cost_journal` with 8 arguments is gone, replaced by the one with 9. Owner, search_path, security and volatility are the same.
   - 0327, 0328, 0330 and 0333 are the accepted texts to the letter. 0329, 0331 and 0332 differ only by the lines of the pieces before them.
   - `ledger_mark_copied` (0331) holds the three proofs of 0330 and the search by key.
   - `staff_member_closed_part` and `staff_part_waits` (0332) hold the rows of every piece: `mark`, `moments`, `rhythm`, `closingDay`, the ready list, a number by an action, `linkedActive`, `linksAgree`. `staff-review-kinds.ts` says the same. The mark-up, numbering and result kinds cannot be opened there at all.
   - `open_item_freed_lines`: forced row security by tenant and environment, no grant, rows that cannot change. No grant to PUBLIC anywhere.
2. **Conflicts.** Every merge was compared with both sides (generated lists by script). No product line is lost or doubled. Readers, each used by its own part: pages 240 rhythm, 241 started days, 242 ready; operations 240 records apart, 241 goods marks, 242 mark-up, 243 linked record, 244 number by an action. Pages and operations are two families, so the same number in both is right.
3. **Where rules meet, by hand.**
   - 930.00 a month, 11 June to 1 August: 620.00 + 930.00; every 28 days 860.00 + 690.00; through the 15th 155.00 + 915.00 + 480.00; always 1,550.00.
   - Credited and freed: 840.00 back, then 1,020.00 + 990.00 = 2,010.00. The first of two credited, then monthly: at the end of June 1,020.00 - 840.00 = 180.00, then 990.00; again 2,010.00. Billed ahead (June 620.00, July 930.00 credited and freed), back after 9 days of July: 270.00. Time is one running total less what stands, so no rhythm bills a day twice. The void of the credit is refused while its days stand on a new bill.
   - Units and shops: 930.00 + 300.00 + 30.00 = 1,260.00 and 930.00.
   - Mark-up: a line credited and freed no longer counts as on an issued bill (`standsOnIssued` reads live lines only), so its price may be made again and is billed once.
   - "Ready to bill" reads live lines: a freed line is back on the list, one credited without that answer is not.
   - Marks: a credit copies the invoice's; goods keep the one they went with; what comes back copies its movement's.
   - Locks: a credit takes coverage, customer, documents by ID, then origin keys, the order of Generate. "Change dates" and a removed line take one sorted list of keys, number series among them, before any row. 0330 and 0331 lock no record row in a new order, so ADR-0094 point 9 stands.
4. **Older designs.** The new question of MARKUP-1 is asked only of the change being saved (`apply.ts:434`), not of a recorded design (`compiler.ts:1314`). The second pass in `apply.ts` runs once at most, and no other refusal of `roleReadsProblem` is loosened. Every new part and reader needs its own new choice; plans approved before keep their amounts. Of the pins only the four about words, offers and schema moved; the difference of a release did not. No release file changed.
5. **`ci.yml`, commit `d8c7feecf` alone.** Only the download steps of "Executed-file reachability" and their comment. All 645 evidence names of the run, and every number 0 to 1,279, are matched by exactly one of the 41 patterns; no pattern is empty; the largest group has 25. The pinned action, SHA and attempt parts, permissions, secrets, triggers, needs and conditions are the same. A missing file still fails: every upload has `if-no-files-found: error`, and the comparison with discovery and its test are unchanged. In the whole batch only the three lists of shards differ besides: 1 to 614, each once, 205 at most in one matrix.
6. **Tests.** No test file is deleted, no skip added; all 1,134 PostgreSQL files have one shard. Changed amounts follow the owner's decision of 25 December (425.00 to 450.00, 940.00 to 930.00, months by the calendar), and the old amounts are kept for rules approved before. The "TODAY WRONG" cases that went were replaced by the cured behaviour. Deleted controls, all outside the five areas and named in the record: `executed-file-prior-attempt`, `evidence-download-gap`, `evidence-download-twice`, `evidence-download-unbounded`. `rc1-week-after-month-price` now declares one kill instead of 15; the one that is its claim stays. Every changed or new control finds its text exactly once.
7. **The joined tests prove meetings,** not only that pieces run: four jobs and never five, 1,550.00 under each rhythm and after a change, 2,010.00 after a credit with the refused void, the shops adding up to the income statement.

## Filed (no round)

1. Read, not proved by a joined test; the first two are worth one case each, since they are money: (a) billed ahead by the month, July credited and freed, then another rhythm or an early return (270.00 above); (b) the price per calendar month freed and billed in another rhythm (only a daily price is tested); (c) several units with one freed line; (d) a marked-up line credited, freed and billed at a new price; (e) a followed action that gives a number (the record says "read, not run").
2. PRICE-DAYS-1's own filed points 1 and 2 are read by customers and are still open: a voided February billed again is told as "March 1 to 31", and 20 days at the whole 980.00 are told as "20 of 28 days". The amounts are right.
3. The record still says "BUILDING" and "Shards @@SH@@".
4. The comment in `ci.yml` says at most 32 files for up to 1,280 shards. By count the limit is passed at shard 1,202 (33 names ending in an even digit, an even digit, 2); `test-reachability` turns red then.

## To run before the pull request

- After PARTS-BY-SECTION-1 is in: both database pictures again, and its restated functions against 0332 and 0330 (second read).
- PostgreSQL: `batch-275-joined`, `batch-275-rhythm`, `proof3-long-run`, `proof3-cured`; the eight files the MARKUP-1 review names; the billing neighbours owed by SMALL-GAPS-275 with `ready-lines`; the `credit-frees*`, `billing-rhythm*`, `price-days*`, `goods-marks*` and `stock-speed*` files; `migrations`, `application-grants`, `engine-grants-explicit`, `staff-finished-goods-closed`.
- Unit part 3 whole (owed by PRICE-DAYS-1), the four unit files of MARKUP-1, `batch-275-older-price`, `line-host`, `test-reachability`, `expected-red-live-target`, and the full unit, compiler, integration, agent and architecture lists.
- Controls: the 29 older ones SHOP-RESULT-2 did not run, those moved to 0330, 0331 and 0332, the "Ready to bill" one, and `newer-rule-bills-the-days-twice`.
