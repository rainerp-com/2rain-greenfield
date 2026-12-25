Verdict: REVISE
e50c0729d41e2f52279999ec34c1e255df66c905

Design read of `docs/execution/packets/SHOP-RESULT-1.md`, base `packet/BATCH-270` b07ff7aaa. By reading only: no test, no timing, no database was run. Migrations are named by number and line at that base. Amounts are invented.
Way 1 (a second mark beside the job, on the same set) is the right way. The design is not ready: three holes give wrong money per shop or in stock (H1, H2, H3), two more writers have the undo trap (H4), and three rules contradict the kernel (H5, H6, H8).

## Live today for the JOB mark (apart from this packet)
**No wrong ledger entry was found. There are three refusals and one report fault.**
- **L1. A dated line that names a job cannot be issued.** The packet says the job is *lost* (trap c). It is not: 0294:95 gives the line the holding role and keeps its job, then 0188:59 refuses it with `openItemPost.costObjectRole`, because that role is an asset or a liability. Neither the compiler nor Customize refuses the pair (`apply/open-item-posting.ts:259-296`). Example: a bill line of 1,200.00 insurance over 12 months for job J is refused at issue with a code, not a sentence. Smallest repair: Customize refuses the two choices together in words, or the page says "a line spread over months cannot name a job yet".
- **L2. Part of the goods cannot come back from an archived job.** `stock_books_return_part` (0231:111, writer call :143) hands the writer new lines and no original, so 0272:275-294 checks the job as if it were newly chosen. Example: 10 parts at 40.00 used on J, J archived, 4 come back: refused; all 10 come back: accepted, because a whole return copies the stored set. X21 ruled the refusal, so this is a question to look at, not a break. For a closed shop it would be a daily one (H6).
- **L3. One archived job blanks the whole job report.** `ledger_read_cost_object_pl` (0145:421) answers `withheld` when any label is missing. Found by reading; its only callers I found are tests. Do not copy it.
- **Trap (a), undo of a bank line** (0199:703 rebuilds the lines without marks): true in the code, not live. Fees and interest carry no job (0199:993).
- **Trap (b), undo of a count** (0299:969): true, not live. A difference carries no job.
- So there is nothing to correct in the books. L1 and L2 can go in one small repair. (a) and (b) must be repaired before the first mark reaches those writers.

## Is the table of writers complete?
`ledger_write_entry` (0272:122) is the only function that inserts ledger lines. I followed renames and later versions to its 23 live callers. The table is right for those it names. **Missing:**
- `supplier_credit_void` 0251:177 and `ledger_intercompany_reverse` 0189:189 (H4).
- `open_item_post_v1` 0155:320, issue under an older binding: it has no place for a mark. Require the newer binding, as the job link does.
- `ledger_apply_recognition_reverse` 0198:973: copies the sets, right as it is, but it must be named.
- Credits that shorten a schedule (`ledger_recognition_reductions`). The reduction must bear the mark the credit took. Example: credit 600.00 South, reduction 500.00 on North: South −600.00, North +500.00.

## Holes
**H1. Finishing goods can put double the cost into stock.** `stock_finish_lines` (0288:91) makes one row per set, but for a stock slip the counted amount is the cost of the *whole slip* for that job (0288:107-111). Today a job has one set, so it is right. Example: one slip takes 60.00 from North's shelf and 40.00 from South's for job J. Two sets, each row counts 100.00, so 200.00 goes into stock where 100.00 was spent. "Copied, per set" does not say this. *Answer:* count per set, and a test 60 + 40 = 100 through finish and its undo. This goes in the same slice that first marks stock.

**H2. The guard on unnamed parts falls silent.** 0288:245 looks for lines with *no set*. A line with a shop but no job has a set, so `stockFinish.partsUnnamed` no longer fires. Example: 30.00 of parts taken for North without a job, then J is finished: today refused, then accepted with 30.00 too little. *Answer:* ask "no job in the set", not "no set".

**H3. "Later costs keep their sums after a change of mark" is false per shop.** `stock_cost_sources` (0261:258) reads only the line of the original issue, and `stock_finish_lines` counts a change as 0. Example: freight 100.00 on South, changed to North, then spread over the goods: the spread credits South again. South −100.00, North +100.00. The total is right, both shops are wrong. *Answer:* read the mark now in force for the line (the original plus its changes) in both; or, smaller, refuse a change on a line whose cost can still move on or has moved on, and say why.

**H4. Two more undo paths build lines without marks.** `supplier_credit_void` 0251:177 makes the claim's digest from bare lines (:208), so every undo of a marked supplier credit would be refused (`ledger.originClaimRequired`, 0272:274). `ledger_intercompany_reverse` 0189:189 (:208) would undo 500.00 of North under "Not marked": North keeps 500.00, Not marked −500.00. *Answer:* name them traps (d) and (e). Any function that rebuilds the lines of an earlier entry reads their sets, as 0182:68 does. One test walks every undo path with a marked line.

**H5. A shop at the head of a bill would block dated and balance lines.** After slice 1 a bill for North with one line spread over 12 months, or a line on an equipment account, is refused by 0188:59. Example: a bill of 5,000.00 for a machine and 80.00 for oil cannot be issued at all. *Answer:* a mark that comes from the document goes only on income and expense lines (the journal does so at 0145:294). The other lines post without it and the schedule keeps it. This must be in slice 1. A mark typed on such a line itself stays refused, in words.

**H6. "Taken by itself and unusable: Not marked".** This breaks the guarantee at `posting-kernel-guarantees.md:29` (a new mark must be readable and live), and the books would depend on who presses. Example: Ann may read shops and posts 300.00 to North; Ben may not and posts the same bill to Not marked. If South is archived in June, its later months and part returns go to Not marked while the first half stays on South: 400.00 and −160.00. *Answer, three cases:*
- *Chosen* by the person: today's refusal stays.
- *Derived* from the record or the shelf: the company and the existence are checked, the poster's right and an archive are not. It posts to the shop. The review shows the name, or "a shop you may not see". Not marked only when the record truly names none.
- *Copied* from an earlier entry (part return, later cost, finish, months): never checked as new.

That row then needs its new sentence, written by the packet and not left to the builder. The poster learns only that a shop is there, which that row already allows for a stored mark.

**H7. The lock on the shop.** The writer takes `FOR SHARE NOWAIT` on each mark's record (0272:294). Many posters share it, so posters never refuse each other, and with NOWAIT there is no deadlock. But anybody saving the shop's phone number makes each posting for that shop fail in that moment. The person reads "Other work was in the way" (`message-catalog.ts:398`), a batch or a whole recognition run is refused with it, and steady posting can hold up the editor. A job has a few posters, a shop has all of them. *Answer:* `FOR KEY SHARE NOWAIT` for this kind: a plain edit or an archive no longer collides; removing the row, or changing a field that must be unique, still does. It fits H6, where an archive no longer decides. Test: an open edit of the shop and two posters at once.

**H8. The change by a `reclass` entry does not fit the writer as it is.**
- The writer refuses a calendar date for this kind (0272:188-193), and the undo as its mirror (the writer takes an original only for a posting, reversal or opening). *Answer:* say that the writer changes. Dated today; undone by a second `reclass` that names the first.
- Its checks on control accounts and roles hold only for `posting`. *Answer:* for `reclass`: the same account on both sides, equal amounts, income or expense only, a mark differs. In the writer, not only in the caller.
- The price-difference account is an origin account (0251:40), so a change there is refused (0272:274). *Answer:* leave those lines out in words.
- **Chain.** South to North, North to West, then the first is undone: North −100.00. *Answer:* each change names the one before, only the last can be undone, and the changes of a line never exceed the line.
- **Void of the first entry.** "Refused until taken back" must hold for every undo: void, bank reopen, asset undo, stock return, count undo, recognition undo, posting-rule undo, and the *automatic* reversal (0154:559). Example: accrual 100.00 South, changed to North, on the 1st the reversal credits South: South −100.00, North +100.00. *Answer:* one check in the writer where an entry names its original; and no change on an entry whose reversal is waiting. Part returns name no original, so they ask for themselves.
- **Closed month.** Right as designed: the entry is dated today and the closed month stays. If today is closed it is refused. The page must also say that an *open* earlier month keeps its old figure.
- **Rights.** The right to post journals for that company, and to read both shops. No new permission is needed; if the builder finds one is, it goes to the owner.

**H9. The shelf's shop must be kept when the goods are taken.** The design keeps no mark on the movement. Example: a slip is held in May, the shelf moves from North to South, the slip is released in June: South pays 100.00 for North's goods. Later cost on goods that are gone (0261:302) groups by job alone. *Answer:* fix the shop at the taking, and let release, part return and later cost read it. With Q2 as ruled: the record's shop first, the shelf only if the record names none, both fixed at that moment.

**H10. Cents over months can go below zero with three shops.** The three worked examples are right. But "due so far, less what it has" by largest remainder can fall: shares 6:6:2 give 4, 4, 2 for 10 cents and 5, 5, 1 for 11 cents, so the third shop gets −1 cent, and a ledger line must be above 0 (0071:178). *Answer:* give each month's cents only to shops still behind, never below 0, leave out zero lines, and the last month takes the rest. Test 6:6:2 and every month's sum.
Also, a shared bill line becomes two charges where today later cost expects one per line (`stockCost.chargeNeeded`, 0261:302). Say that each part is spread by itself.

**H11. A credit note cannot take "the line of the invoice it names".** `open-item.ts:1686-1712` refuses such credits when the invoice lines name a job. *Answer:* lift it in slice 1 for this kind only, copying the invoice line's mark; the job stays as it is.

**H12. Posting rules.** An edit of a posted record compares its shape with what was posted (0210). Once a rule gains a shop, each older record looks changed, and every edit is refused with `postingRule.recordPosted`. *Answer:* compare with the version of the rule that posted it.

**H13. The limit of three kinds** counts per release, thus for all companies in one environment (`schemas.ts:3660-3680`), not "a company". Three is enough. Say it as it is, and say what happens to a kind taken off: old marks stay readable, it still counts while lines bear it.

## The report
- "The columns are already true" (slice 1) must go. Example: North sells goods for 1,000.00 that cost 650.00. After slice 1 North shows 1,000.00 and no cost, and 650.00 lies under Not marked.
- **Above the table, always:** since which day marks exist; "Not yet divided: goods sold 650.00, months 120.00, bank 15.00", each kind with its amount; the total not marked. Until slices 2 and 3 are in, the bottom line of a column reads "Marked so far", never "Result". Only the company column says "Result".
- Not in a real sign-in before slices 2 and 3 and all five traps are in. The builder's trial may show it.
- An archived shop keeps its column and its name ("closed"). The label must not come from 0145:61, which hides archived records.
- **Rights on the columns.** `ledger_may` (0157:8) knows only the right to the record type. A person who sees only their own shops (READ-SCOPE-1, claim 5) must count as "may not see the list", so there are no columns. Otherwise the page names the others, or gives a part as the whole. A single hidden shop goes to one column "Shops you may not see", with its amount, so the row still adds up.
- A click on 1,000.00 in North's column opens North's postings only. "Others" beyond 12 is fine if it can be opened.

## Asked, and found in order
- **Digest.** Stays the same byte for byte without a mark: `ledger_entry_digest` (0146:121) adds the keys only if they exist. Conditions: leave the key out, never null; keep the order of lines; no helper key such as "where the mark came from" in the lines. Pin one digest per writer, before and after.
- **Job reports** find a job inside a larger set (0231:660, 0187:24), so job plus shop still counts for the job. Bill void, whole return, asset undo, scheduled reversal and posting-rule undo copy the sets.
- **Q4** (Not marked stops nobody) fits RULE J: only a record that names no shop goes there.
- **Speed.** The figures come from plain tables without row rules, so they are an estimate. The limit of a report read is 2,000 ms (`runtime/src/declared-report.ts:80`). Make "200,000 lines, two years, real tables and rules, under 1,000 ms" a gate of the report slice. Posting time was not measured; measure a 100-line bill with two shops.

## Slices
Slice 1 is too large: form, compiler, assistant, writer, four posting functions and a report. Proposed:
1. **1a** marks on journals, bills, invoices and credits, with H5, H6, H7, H11 and the traps (a) to (e).
2. **1b** the report, with the text above.
3. **2** stock: H1, H2, H9, later cost and finish. H1 and H2 may never come after the first stock mark.
4. **3** months, assets, bank, rules, between companies: H10, H12.
5. **5** the change of a mark: H3, H8. It needs a writer change, so a full review. Slice 6 waits for the owner.

## For the join
- T7A and T4A restate the posting functions, and so does **T5** (`open_item_post`, `open_item_post_preview`). Wait for T5 too. All three use number 0304.
- `BOOKS-MONTH-1` restates `ledger_entry_planned`, and `MOVE-IN-1` restates `stock_book_difference` (trap b). Build on the joined text.

## Not verified
Every refusal above comes from reading, not from a run. Not tried: locks under load, timings, whether totals kept on a shop record are written at each posting (that would bring H7 back).
