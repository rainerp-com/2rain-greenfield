Verdict: ACCEPT
597f286e5fd93e84a082fc1572b49010be349c53

# Second join: BATCH-271 under BATCH-272 (independent, by reading only)

Read: `accf85e40f513e1d07722ecaa33dc8128cdd9868` ("all pieces joined, BATCH-271 and BATCH-272") against both sides, 4524e3c7e (272) and 081c3616a (271), base f68c14308; then the difference to 597f286e5fd93e84a082fc1572b49010be349c53, the last SHA read. Only what the join did and where the batches meet. The repairs on `packet/FIX-271` are not in this tree and not judged. Nothing was run.

## Blocking
None. No product defect found.

## 1. Files and functions both batches changed
- **63 files were changed by both.** For each, every line that one side added or took away was looked up in the result. No product line of either side is lost. What differs is numbers and counts that had to move (43 submit buttons, 356 tables, 2,263 classed controls), the menu line, which now holds both "Late" and "Tax report", and the shard scripts, where 271's own text of the third job was taken.
- **Migrations 0301 to 0322,** no number twice. 0317 to 0322 are 272's six files; apart from comments with numbers only 0320 changed. No code, test or control names an old file.
- **`staff_part_waits` is the only function both restate.** 0320 is 0311's text plus the row for income over months; `directDelivery` is there, and so in the TypeScript list. No trigger, constraint or table is changed by both.
- `ledger_entry_planned` (0311) keeps both arms, two suppliers paid together and the direct delivery; 0319's writer calls it. `staff_member_closed_part` stays 271's last text (0316). The proof call, `tax_plan_with_proofs`, `printedTax` and `costObject` stand in 0317, 0319 and 0322 as I read them before.
- **Readers** are unique in each family (operations up to 233). **Shards:** 539, each in exactly one of three jobs and in package.json; every PostgreSQL test file has its shard; the last CI job waits for all three.
- **Controls:** 7,689 real entries, each original text stands exactly once, no name twice.

## 2. Where the batches meet, by hand
Tax A 10 %, tax B 4 %, as in the tests.

| Crossing | By hand | Joined test |
|---|---|---|
| One draft: 400.00 and 1,000.00 (A and B), 500.00 (A only) | A 190.00, B 56.00: 2,146.00 | `batch-272-sections`, right |
| The 1,000.00 section is called off and pressed | 900.00, A 90.00, B 16.00: 1,006.00 | the same, right |
| A proof for B is entered while the draft stands | 990.00 in the review and issued; revenue 900.00, A 90.00 | the same, right |
| The rest of the first section, proof ended | 600.00, A 60.00, B 24.00: 684.00 | the same, right |
| Void of the first bill while the second stands | refused; report, entries and stored tax unchanged | the same, right |
| Shares and rounding | 66.10 whole has 6.61; twice 33.05 has 3.31 each, 6.62. Each bill is right by itself; a cent apart in all | the same, right |
| Opening bills 1,500.00 and 450.00 on types with tax | no rule asked, no tax stored, report the same, also after the Void; 1100, 2000 and 3900 hold them | `batch-272-opening`, right |
| Income over months with a proof | 1,320.00 owed, A 120.00, 1,200.00 earned in twelve months | `batch-272-proof-months`, right |
| Direct delivery, supplier's bill with A | owed 88.00, A 8.00, job 80.00, shelf 0; all back to zero. With B, which is not claimed back: refused | `batch-272-direct`, right |
| Two taxed bills paid with one yes | 110.00 and 57.00: 167.00, two lines, tax to claim back stays 15.00 | `batch-272-monthly`, right |
| A repeated journal with a tax line | the tax is not copied, the page says so, posting is refused until a person fills it in | the same, right |

- Tax and proofs are worked out from the lines that stand, in the review and again at Issue, after the header is locked. So a press on one section needs nothing kept up to date. `billProofs` still follows `#byTaxRules`.
- In Void `laterSharesStand` comes before any line is let go and before `open_item_withdraw_tax`.
- A press replaces only the lines of its own section, so a tax code a person chose on another section's line is not touched or reported as dropped. All callers that draft lines say what was dropped, with the codes.
- The margin and "billed so far" read line amounts, before tax.
- An opening bill is an opening entry against equity. The report's rows for sales with and without tax answers read ordinary entries on income, so it is in neither, also when its Void comes after the opening is sealed.

## 3. Closed, and other companies
- Sales tax page, reasons, proofs and report are composed for the local demo only, beside 271's screens. `declareDocumentTax` and `declareJournalTax` are never opened. Every part 271 closed is still closed, in both lists.
- Company B: its release, prompt and approver's text are 271's to the byte; what moved is 272's descriptions and one offer. The stored pages differ only in the name of the stylesheet. No file that prints a paper was changed by the join.
- `stepFieldLabels` now also knows the fields of a form's lines. It only gives a name where an internal ID stood.

## After accf85e40, read
A test of T7A's (the balance is booked before it is moved), comments and a variable's name in `semantic-operation-gateway.ts`. No behaviour changes.

## Filed (one line each, no round)
- The customer's side of a direct delivery with tax has no joined test; by reading it is the ordinary bill of taken goods: sold at 120.00, A 12.00 and B 4.80, 136.80, cost 80.00.
- `batch-272-opening` compares the report's rows by tax only, not its rows "All sales" and "without tax settings"; by reading both stay.
- The gates are still running; what they show red counts. The repairs of FIX-271 (first stage, 0308, opening bills) still have to be merged here; the shared drafts and their tests are the place to look at then.

---

# First join (written at 4524e3c7e, base BATCH-270; numbers below are the old ones)

# BATCH-272, review of the join (independent, by reading only)

Base: `origin/packet/BATCH-270` at f68c1430818f55f4d3ddae1c8aae20549351db47. Read whole at 722f40adb3439db39e51afad6efd02d7a91708ea ("all pieces joined"); then the difference to 4524e3c7e04a36dd9e2f3690d9c00be1aebad3d9, the last SHA read, which came while this was being written. The five BUILT tips (3fefb0c42, b81ee97d4, 41a396c46, ff49482ba, 8a9fb5f67) are all in it. Nothing was run: no test, no control, no page. The gates and most controls are still GitHub's (see "Not verified"), so this says the join is right as text, not that it is green.

## Blocking
None.

## The commit after "all pieces joined" (4524e3c7e), read and right
It cures a real fault of T4A with T5 that my first reading had not found. The page of the issued invoice showed under its rule "BOTH: Tax A 10 %, Tax B 4 %" for the 1,000.00, although B was not charged (110.00 of tax, not 150.00). The amounts were right, the words were not. Now it says "Tax B 4 % (not charged: Paper 4471)".
- One reading function changes (`platform.document_tax_reasons`, `db/migrations/0308_tax_rules.sql:420-422`), and only for an issued invoice; the reason comes from the stored evidence, so a proof ended later changes nothing. `document_tax_exemption_reason` (0081) makes sure there is a reason wherever there is a scope. A reason typed on the line is shown the same way.
- A bill without an exemption gives the same bytes as before. No money, no right and no writing function is touched. The snapshot holds the same text.
- The joined test asks for the whole line, and for the 100.00 line "Tax A 10 %" only. The new control `b272-untaxed-line-shown-as-taxed` matches once and its message is in the test; the 14 other controls on 0308 still match once.

## Smaller (none holds the batch)
1. **The rule's reason is not on the paper.** `docs/execution/packets/BATCH-272.md:39`. The notes ask that the paper shows the rule's reason and the proof together. The invoice of 1,000.00 (BOTH, by the rule) and 100.00 (ONLY-A) prints "Tax B: not charged on 1,000.00" with the proof; "Rent, Place 1, rule from 2020-01-01" stands on its page only. T4A was accepted that way and the record says so openly. No amount is wrong. Smallest repair: none here; the orchestrator either drops the wish or gives it to T4b.
2. **T7A's copy of the code lock has no control.** `db/migrations/0304_supplier_tax.sql:170` (`tax_assess_printed`, from 0085). `tax2-code-share-lock` covers only the older function, so dropping this `FOR SHARE` turns nothing red. Example: tax A is 10 %, a bill of 50.00 with "Tax A 5.01" is being issued while somebody changes the code; without the lock the two would no longer wait for each other. The lock is there today. Smallest repair: one control that removes those words, with a race test on a printed bill. The record names it as open.
3. **The record is not finished.** `docs/execution/packets/BATCH-272.md:3` and `:60` say BUILDING and "Running". Of T8's 33 controls only `t8-hand-not-collected` ran on the joined tree, although the notes asked for all. Smallest repair: write the results in; let GitHub's run include T8's controls, `sales-tax-rules`, `tax-rule-answers` and the five `tax-report*` files.
4. **One crossing has no test:** a proof on a customer's invoice with income over months. By reading it is right: `tax_plan_with_proofs` only changes the tax part, and the months are planned from the net line. Example: 1,200.00 over twelve months, taxes A 10 % and B 4 %, proof for B: receivable 1,320.00, A 120.00, held income 1,200.00. The notes do not ask for it. Smallest repair: one case in `job-months-invoice` when somebody is there next.

## What was looked at, point by point
**1. Functions that several pieces restate: the last text is the sum.** Each was compared version by version (0296/0297, 0304, 0308, 0309).
- `open_item_post` (inner): `PERFORM north_star_internal.tax_require_proofs(...)` stands there, for everything but a credit that follows its invoice; `exemption_scope='line'` in the line check; the plan goes through `tax_plan_with_proofs`.
- `open_item_post_preview`: `tax_plan_with_proofs` around the plan, T7A's `printedTax` added outside it and only here, so review and post compare the same plan.
- `open_item_assess_tax`: `tax_issue_exemptions` comes before the ordinary and the printed way, after the return for a credit that follows its invoice.
- T7A's credit takes each account from the entry of the bill itself; no account, two accounts or a retired one is refused.
- All restated texts call T4A's `open_item_post_facts`, none the renamed `open_item_post_typed_facts`.
- JOB-MARK-1's `platform.open_item_post` is another function than the inner one; both are there, `costObject` is intact in the plans of the months.
- `open_item_post_claimed` and `_scheduled` compare a digest without proofs, for suppliers only, where no proof exists: right.
- The two lists of allowed actions hold `putRule`, `putProof`, `endProof` (and `starter` for receipts).

**2. T4A with T5, by hand.** `billProofs` stands after `#byTaxRules` and gets the answered codes; the way for a type without posting gets the exemptions too.
- 1,000.00 with A 10 % and B 4 %, 100.00 with A only, proof for B: A 110.00, B 0.00, 1,210.00. Without the proof B 40.00, 1,250.00. The credit after rule and proof changed: 1,210.00.
- Type without posting, 100.00 at 5 % and 7 %, proof for the 7 %: 105.00 in the review and issued; 112.00 is refused. The same code gives the asked 110.00, not 114.00, at 10 % and 4 %.

**3. T8 against what is stored: it ties.**
- January: sales with A 2,200.00 and tax 220.00; B 1,000.00 with 40.00, and 1,200.00 "without this tax". January to February after the credit: A 1,100.00 and 110.00; B 1,000.00 and 40.00, with 100.00 "without this tax" (1,200.00 less the credited 1,100.00). The same sums come out of the entries.
- Printed 5.01 is 5.01 in the report. Tax claimed back by hand has its own column beside the difference; a payment is not in it, a reversal takes it back.
- Billed on 1300, account now 1320, credited: 1300 loses the tax again, 1320 is not touched.

**4. Migrations.** 0304 T7A, 0305 T8, 0306 JOB-MARK-1, 0307 this lane, 0308 T4A, 0309 T5. No reference to a wrong number was found in controls, tests, comments, `record-state-writers` or the kernel note; readers 227 and 228. `staff_part_waits` (0307) is 0303's text and one row. `staff_member_closed_part` is not restated here, so nothing can be lost. `declareDocumentTax` and `declareJournalTax` are never opened, also not inside a set; the tax page, its reasons, the proofs and the report are composed for the local demo only.

**5. Income over months is closed.** The row in SQL, the same word in `staff-review-kinds.ts:301`, a test that walks every field of the kind, two PostgreSQL cases (`periods`, `endDate`) that stay closed although every part is opened, and two controls, one for each side. It holds by reading, also inside a set.

**6. Joined tests and controls.** Each crossing the notes name has a test with amounts, apart from the paper in small point 1. The amounts of the printed bill are right: 1,200.00 and 100.00 with A printed 130.01 is 1,430.01; with B 4.01 on the line at once 1,434.01, on the job 104.01; the same tax on the line over months is refused. Controls: 7,335 entries (7,217 before), none gone, every original text found exactly once; 118 new and 113 changed or re-pointed, as the record says. `t5-the-post-asks` removes exactly the call. Shards: 942 files, 504 shards, each in exactly one of the three jobs.

**7. Another company.** What moved in its pins is the description of `declareDocumentTax`, the new `declareJournalTax`, and one offer in Customize. Prompt, approver's text and release are the same. The report says how the program counts and sends the reader to the accountant; no page says what to file.

## Not verified
- Everything that needs running: the PostgreSQL files, typecheck, the browser, `check:schema`, reachability, 226 of the 231 new or changed controls, unless the lane has run the newest one. A red one there reopens this verdict for its point.
- Eight older controls whose text sits in a function that was replaced before this batch (ACCT-DOC-CORE, CREDIT-PART-1, three of DEFERRED-REVENUE-1, two of OO-1, SUPPLIER-CREDIT-1): not caused here, not looked into.

## The second join, on top of BATCH-271 (read at e0e1d6c06; not part of this verdict)
- **Numbers.** 271 holds migrations 0304 to 0316 and operation readers up to 231 (other families up to 234). 0304 to 0309 and readers 227 and 228 move again, with the controls that name the files, the comments that say "(0304)", `record-state-writers`, the kernel note, snapshot, pins and shards.
- **`staff_part_waits` is the only SQL function both batches restate** (271: 0311). The later file must start from 271's text and keep the row for income over months. A text taken whole from either side loses a protection without any conflict. `staff_member_closed_part` must stay 271's last text (0316).
- **Merge by hand:** `open-item-capability-executor.ts`, `docgen-bill.ts`, `supplied-line-words.ts`, `posted-amounts.ts`, `staff-review-kinds.ts`, `surface-runtime.ts`, `component-registry.ts`, `composition-root.ts` (tax report last in the demo block), the lists of tables, parts and buttons, and `ci.yml` with the third shard job.
- **Crossings to test with amounts:** a code chosen with a reason, or a rule, on a draft with sections or shares (SECTIONS-ONE-BILL-1, BILLED-STANDS-1); a supplier's taxed bill for goods delivered directly (DROP-SHIP-1); a repeated journal with a hand tax line, and one payment for several taxed bills (BOOKS-MONTH-1); open bills brought in that carry tax, which the report must count as brought over (MOVE-IN-1).
