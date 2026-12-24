Verdict: ACCEPT
e7852ad3b9655ffd2be4f1bfb35a5f402d984b2a

Round 1 accepted 59dc56943 against d4d7ef6a0. This round reads only what came after it, without what SALES-TAX-T1 fecad92b8 brought in. By reading, hand calculation and text scripts: no test or control was run.
The branch tip is 337212ae6 now: it adds only the note of the join review, no code. This verdict is for e7852ad3b.
ACCEPT means: no silent wrong amount found. It is not ready to join yet: C1 to C3 and L below come first.

## Blocking defects
None in the product.

## To do before it joins

Three of the nine new controls (test/evidence/SALES-TAX-T3A.expected-red.json) cannot pass their own check. The runner wants exactly the named tests to fail, and to have run. This is visible as soon as they are run.

C1. `t3a-old-bill-not-voided` breaks the void of every bill without tax. The test's own preparation already voids such a bill (sales-tax-live.test.ts:67), so it stops there and the named part never runs. Fix: let the mutation bite only once some document has tax, or void the first bill in another way.

C2. `t3a-blank-code-issued` also breaks the next part, which is not declared. With the stop taken away the database refuses in other words ("A line has no tax code, or one that is not written as …"), so sales-tax-live.test.ts:131 ("has no tax code. Type a tax code on that line") fails too. That draft is then never issued, and the paper with "Tax A" after it is missing as well. Fix: a control on a test of its own, or a mutation that only lets the hand-typed draft through.

C3. `t3a-room-without-tax` also breaks a fourth part, which is not declared (sales-tax-returned.test.ts:135). The mutation puts back the old room: 114.00 - 50.00 - 57.00 = 7.00, so 7.00 is drafted where the test expects nothing. Fix: declare that part too, with its own words.

L. The race test on a taxed invoice, asked for by the join review of BATCH-269, is not there, and PREPAID-SPREAD-1 (efab57ea4) is not merged in. The note came after this commit. See "Locks": by reading there is no deadlock.

Also: the packet has no record yet, while a test points to one ("see the record", sales-tax-ahead.test.ts:59).

## Closing round
- **R1, lines named in order: done.** `byLineNumber` sorts only the lines that are named; the digest keeps its order. The test gives line 2 the lower id every time, so it no longer depends on chance. The control `t3a-lines-in-order-of-ids` is genuine.
- **R2, returned goods: done, amounts right.** `tax_credit_fit` (0295:120) takes the tax that line credits gave back off what is left, then looks for the largest amount that fits, with the same reckoning Issue uses. More taken back never bears less tax, so halving finds the largest. Worked out by hand:
  - goods 100.00, goodwill 40.00 used: 74.00 left; 64.91 + 6.49 + 2.60 = 74.00; 64.92 would be 74.01;
  - two lines of 50.00: 50.00 and 14.91, together 64.91;
  - line credit 50.00 (57.00) and goodwill 57.00: 114.00 - 50.00 - 57.00 - 7.00 = 0.00, nothing drafted;
  - 0.14 left: 0.12 + 0.01 + 0.00 = 0.13; 0.13 would be 0.15; the page says one cent more would not fit.
  An invoice without tax goes the old way, cent for cent.
- **Every credit button on a taxed invoice:** returned goods, five cases, each issued. Rent billed ahead: 336.00 + 33.60 + 13.44 = 383.04, issued. Corrected time drafts nothing; it gives words, and they no longer take 57.00 with tax off 60.00 without it (it would have said 3.00). Whether an invoice bears tax is read from its stored total and lines.
- **The tax table after a rollback: done.** The paper asks the document, not the release (document-tax-print.ts). The right to read it is still checked in SQL. An invoice without tax prints as before. Control genuine.
- **A bill from before tax, voided after it: tested.** 1100 and 4000 mirrored, 500.00, balance 0.00. Its control is C1.
- **Another currency: tested.** USD 113.99; credit 33.33 + 4.66 = 37.99; a CAD credit on it is refused. Control genuine.
- **Changed digest of a price rule that bills already:** no code change; it was to be written under Limits, and there is no record yet.
- **SALES-TAX-T1 merged:** its migration is there byte for byte. The hand-made part of the merge is the database picture and the shard lists only.
- **Older tests and controls:** none weaker. `return-credit-over-the-invoice` follows the renamed variable and breaks the same thing. `sales-tax-hires` was split in two with nothing lost. Every original text in the controls of 0295 and of the changed files occurs exactly once.
- No real rate, province or treatment. One new right in SQL: the program's own role may call `tax_credit_fit`; no person gets anything.

## Locks (tax and prepaid months)
The join review feared that a void takes the months first and the tax after. It is the other way round: `#void` marks the tax withdrawn (open-item-capability-executor.ts:4027) before `#post` takes the months (1276). Both sides take:
1. the customer; 2. the invoice (a credit: `#lockCreditedInvoice`, 3127, before anything of tax); 3. the invoice's tax row (a credit 0295:166, a void by its reference to it); 4. the months (0294 of PREPAID-SPREAD-1); 5. the books.
So one waits for the other at step 1 or 2 already. A run of the months takes no tax row. A line credit of an invoice over months is refused in any case (0241: exactly two accounts besides tax).
This is by reading. The race test in both orders is still wanted, because nothing else would notice if that order changes later.

## New faults looked for and not found
A cent too much or too little; tax credited twice or left standing; a taxed bill without tax account or number going through (still refused, in words); a deadlock.

## Notes, not blocking
- Corrected time on a taxed invoice with no other credit still says "give a credit for CAD 60.00", without "before sales tax" (charge-balance.ts, `creditWords`). Add the two words.
- The lane writes that the one press "issue and use" on the page fails for a credit of time billed ahead, without tax too. I did not check it; CREDIT-AHEAD-1's record lists that press as never tried. If true it is a fault on main and needs a task of its own.
- From round 1, still open: a voided bill's paper can change when a tax name or number is corrected later; a line whose code holds no tax prints nothing about it; `tax.assessmentInvalid` has no sentence; discount lines on a taxed bill stay refused.

## For the join
- BATCH-270, after 269. 269 ends at migration 0296, so this one becomes 0297 or later; its controls move with it. Keep T1's 0296, never the 0294 this branch carries. Do not replace a bare "0294" or "0295": in 269 those are PREPAID-SPREAD-1's and LINK-DAYS-1's.
- The reader number 219 becomes one after 222, also in `line-host.test.ts`.
- Shards 356 to 361 become 457 and later; SALES-TAX-T2 has a 356 too.
- `open_item_post_scheduled_plan` and `platform.open_item_post` keep 269's text. This packet restates neither, but its plan calls the first.
- Make again after merging: the database picture, CLASSIFIED (2044 here), the company-rule pins, part-pairs, ci.yml, package.json, run-matrix.
- Run all tax controls and PREPAID's race test, with tax, on the joined tree.

## Not verified
Nothing was run: tests, controls, pages, paper, speed. That C1 to C3 fail is worked out from the runner's rules, not seen. CLASSIFIED was not counted again.
