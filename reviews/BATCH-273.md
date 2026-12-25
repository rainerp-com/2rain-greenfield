Verdict: ACCEPT
6d108786d5d80b36a2bb098f67652d47adb70706

Read: the difference to 395ef25c43cc09752f13818871c55343390d3f32 (the tip of batch 272). The newer tip 86d55c1cc288e7423bc119a4910c670aa238c266 is a commit without any file change, so the same tree. SCAN-CLEAN-1, to be merged after this, is not covered. By reading only; no test was run.

## Blocking points

None.

## What was checked

1. Sum of both sides. In the merges read, every conflict keeps both sides; no guard, row, refusal or text was found lost. SQL restated in 0323 and 0324 was compared with its last earlier text: only additions (`staff_member_closed_part` is 0316 plus two rows, `open_item_mark_supplied` 0262 plus the "not billed" branch, `open_item_supply_lines` 0280 plus one condition). `document_module_generated_allowed` was not compared here; the review of its piece did. Migrations 0317 to 0324 in order, each number once; readers 234 and 235 unique in their own tables; shards 1 to 553, every test file has one. All 1,517 control texts that point at files changed here are found exactly once.
2. Repairs. (a) While a declined approval waits, nothing that arrives is held and what the record would have got is not passed to a waiting line; the approved move then holds as far as is free. (b) "Bill it again" takes the customer's lock and then reads the later shares, in the write's own transaction, before the bill's row is changed: 40 % of 1,000.00 waived with 600.00 issued after it is refused and names the later bill. (c) A total that counts what a button made or billed is refused for a paper at the draft, also through a worked-out total, and is not offered.
3. Crossings. 5 lowered to 3 frees 2 and passes them on once, after the job's own lines. A direct line holds 0. A waived share counts once: 182.00 let go; 3,900.00 billed. A deposit beside tax is "not compared". Tax is taken back once (1,000.00 + 100.00 + 40.00 = 1,140.00). A total of what was billed counts issued bills only, so a voided one is never in it. The signed paper compares stored values when a section is billed, moved, archived or cancelled.
4. Locks. No path found that takes a header before its existing line against ADR-0094 point 9.
5. The new kinds and parts are closed in the real sign-in in both lists; the new tables have row security and no grants; void and "Bill it again" need a person's yes and the Void right.
6. The joined tests assert the figures the record states.

## Filed

1. Direct delivery and a waived bill: 250.00 billed for 5 delivered straight, voided as "not to be billed again"; taking the delivery back is refused with "An issued invoice bills these goods ... Void that invoice first" (`direct-delivery.ts` 868-871, SQL 0311 line 46), though it is void. The refusal agrees with the other guards; the words should be theirs: choose "Bill it again" there first. That way out works.
2. Goods that arrived while a decline waited lie free when it ends by Cancel or release; the line that waits elsewhere gets them only at the next arrival. One line under the limits.
3. Those free goods are not kept for the declined job afterwards: another job's saved line can take 2 of them, and the approved move then holds what is left. One line under the limits.
4. `line-stock-hold.ts`, `applyPutBackHold`: `again` counts holds that were written, not what went on `kept`; two arrival rows of one line that are not merged could keep more free than it needs until the next arrival. No wrong stock figure.
5. `held-worth.ts`: a cancelled section still counts in what a deposit is compared with (2,400.00 + 1,500.00 + a cancelled 700.00 reads 4,600.00); archived ones do not. Of MONEY-ASKS-1 itself, not of the join; a warning only.
6. Void and "Bill it again" on one waived bill at the same moment take the supplied lines and the bill in opposite order; at worst the database ends one of the two, and one is refused anyway.
7. An order's page says "What arrives is held for it" (`ordered-for.ts` 329); whether it also shows while a declined approval waits was not followed to the end.
8. Record: status still BUILDING; quick-check counts and the full run are to be filled in.
