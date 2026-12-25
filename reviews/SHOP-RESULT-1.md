Verdict: REVISE
462cd0959c1f235ec63834f11eceae0cda8c275b

# Round 2 (design at 462cd0959, by reading only)
All thirteen holes have an answer with an amount or a named refusal. **H1, H2, H4, H5, H9, H10, H11 and the report are closed.** I worked the sums again: the January table (688.00), the rent with tax, two to one over 12 months, and 6:6:2 over 14 months all come out as written. **Four answers are not right yet (R1 to R4), three are not finished (R5 to R7).** Each needs a sentence or two, no new design. After that no third full read is needed: check these seven lines.

**Money**
- **R1 (H3, H8). A change can be undone after its cost has moved on.** Freight 100.00 on South, changed to North, spread over the goods: North 0.00, South 0.00. Now the change is undone: North −100.00, South +100.00. The design stops a new change there, but not the undo of the old one. *Answer:* the undo of a change is refused while a later cost, a finish or a part return stands on it; that one is undone first. Test both orders.
- **R2 (H8). Part returns are told in two ways.** "Changed later" says goods that come back in part keep the first shop; H8 says "a part return asks for itself", as one of the undos that stop. With the first, 400.00 changed from South to North and 4 of 10 back gives North 400.00, South −160.00. *Answer:* the part return reads the mark now in force, as H3 does: North 240.00, South 0.00. No refusal at the counter, no second change to offer. R1 then covers the undo.
- **R3 (H8). "One check in the writer where an entry names its original" misses three undos.** The bank line (0199:703), between two companies (0185:156, called by 0189:189) and the deposit write kind `manual` with *no* original, and the writer refuses an original for that kind (0272:146). Example: a bank fee of 12.00, North changed to South, then undone: North −12.00, South +12.00. *Answer:* the bank undo and the undo between companies ask by themselves, like the part return; the deposit has no such line. Name them in H8, one test each.

**The lock**
- **R4 (H7). "Editing or archiving refuses nobody" is not true for every edit.** `FOR KEY SHARE` goes together with an archive and a plain edit (`FOR NO KEY UPDATE`), but `loadRawRecord` locks with `FOR UPDATE` (`module-runtime-interpreter.ts:20669`), and an edit uses it when it changes an address (:3318) or when a rule or starting value runs on the record (:5919, :6571, :7025). A shop has an address. Example: somebody saves North's new address and a posting of 50.00 is refused in that moment. My first answer had the same gap. *Answer:* a derived or copied mark takes no lock at all. Records are never removed (the application holds no right to delete, `module-storage-materializer.ts:2443`) and a stored set cannot change. Only a chosen mark keeps `FOR KEY SHARE NOWAIT`. Test with an open edit of the *address*, not the name.

**To finish**
- **R5 (join). `JOB-MARK-1` is missing from the start line.** It restates `ledger_write_entry`, `open_item_post_scheduled_plan`, `ledger_recognition_plan`, the run and `platform.open_item_post`, adds the job to the schedule, and lets the database prove a *copied* mark. That is the ground of H5 and H6. *Answer:* wait for it as for T4A, T5 and T7A, and widen its column and its proof to all marks, no second one beside them.
- **R6 (H6). How does the writer know a mark is derived?** The writer refuses unknown keys, and a flag from the application would be a way round the reading right. *Answer:* the database works it out, as JOB-MARK-1 does for a copy: derived means that the saved record or line names it. Also say that a shop saved in a field of the bill is *derived*; *chosen* is only what is typed at the press itself (a bank fee, a part of a shared line) or in a journal.
- **R7 (H12). The old version of the rule is not at hand.** The step reads the rule from the active release (`posting_rule_step`, 0210:339) and the entry keeps only a version number. *Answer:* where the versions differ, compare without the kinds that no line of the posted entry bears. The record posted at 90.00 can be edited; a changed amount is still refused.

**Small**
- H13: the compiler cannot see ledger lines, so "it counts while a line bears it" is asked where the change is approved, or a kind taken off simply always counts. The second is smaller.
- Until slice 3 a credit on a spread invoice stands on South with −600.00 while its months give +500.00 back under "Not marked". The line "months … not divided yet" must hold that +500.00 too.
- H10 matters only with a shared line: build it with slice 4, or build 4 before 3.

**Does it need the owner?** Only question 1, and it is shut: slice 6 waits, and nothing of it is in slices 1 to 5. Say once that no tick and no text of it appears before the answer. The rest needs no new right or account: the change uses the right to post journals and to read both shops. Questions 2 to 5 are honestly marked as the orchestrator's. The new sentence in the kernel note is a matter for the full review.
**RULE J:** kept. No refusal rests on a guess; a record that names no shop goes to "Not marked" and stops nobody.

**Is slice 1 small enough?** As 1a and 1b, yes, two lanes one after the other. 1a restates about six functions, once each, after JOB-MARK-1 has done the copy proof. Keep it so: the link "a place gives the mark" goes to slice 2, where it is first used; H4 is only the walking test for void and credit there, since its two writers come in slices 2 and 3. If 1a still grows, cut off the journals first: they touch `ledger_manual_plan` alone.
Not verified: locks under load, times, the 20,000 schedules of H10 (I ran only the two in the text).

# Round 1 (REVISE at e50c0729d)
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
