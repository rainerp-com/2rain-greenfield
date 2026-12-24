Verdict: ACCEPT
170bca64abc3fd2bcf1a441468a54b19efa61b84

JOIN review, base origin/main b2e761bc9. Reading only: git diffs, each merge done again by git and compared with what was committed, and text scripts over the joined tree. No test, control or database was run. The accepted pieces were not reviewed again. Parts 1 to 7 were read at ba06c2b80 and their numbers are of that tree; what came after it is in "SALES-TAX-T1 joined".

## Blocking defects
None.

## 1. Migrations: agree
- 295 files, 0001 to 0295, no gap and no double number. Main ends at 0293 and changed nothing in `db` since the pieces' base. 0294 is PREPAID-SPREAD-1's file byte for byte. 0295 is LINK-DAYS-1's 0294 with two changes: one comment and one clause.
- `staff_part_waits`, last text 0295. Every clause:
  - by name, main: finishedGoods (`gathers`, `ownLine`), goodsBack, approvalStock, pricedBy, fillGaps;
  - never by name, main: declareDocumentGeneration with `perLinked`, `share` or unusedTime; addBookingSlotTasks with `downTime`, `chargeStop`, `corrections` or `dates`; addRatePlanVersion with `prepared`;
  - PREPAID: declareOpenItemPosting with `spreadCosts`; LINK-DAYS: declareCustomerLink above 24 hours.
- `contact_task` (last 0116 on main, now 0295): session lookup, the expected grant, live grant, the three time checks and the projection read all stand; only the "link" part beside it is new.
- Recognition and void: only 0294 restates them, no second piece does. Against main's text: `ledger_recognition_account` now admits an expense role with a debit balance, still never a control role; `_lines` and `_due` keep main's body under a new name (`_income_lines`, `_due_by_day`, same bytes) and call it; `_issue_complete`, `_run_complete`, `open_item_post_scheduled_plan`, `ledger_apply_recognition_run` and `platform.open_item_post` only add clauses. No refusal of main is gone.
- Database picture: main's plus exactly both pieces, line by line; the only line that is neither piece's is `staff_part_waits`. Every new or changed body in it is in 0294 or 0295, or is one of the two renamed ones.

## 2. Closed for a signed-in owner: yes, both, everywhere
- Worker: `onNoForm` has the same clauses as the SQL above, the two new ones included. It is asked at the request (`customization-service.ts:4522`) and again at go-live (4854).
- SQL: `staff_change_admitted` asks `staff_part_waits`. As single changes both kinds are in `STAFF_KINDS_NEVER_OPENED` and in `staff_kind_never_opened`.
- One control for the worker and one for SQL for each part; all four point at the live text.

## 3. Reader numbers: agree
219 is costs over months (operations), 220 is links of days (pages). No number has two meanings. The compiler, the list of numbers and the test of the highest numbers use the constant or both values. No other place names 219 for links.

## 4. Controls, tests, shards: agree
- 6,853 controls: all of main's and the pieces' are there, no name twice, every original text occurs exactly once in its file. Only the file changed for the moved ones: twelve of LINK-DAYS, `prepaid-open-in-sql`, `batch-268-price-kind-open-in-sql`, `x14-one-redemption`, `x14-task-address`. The six `revrec-*` point at 0294. No control is left on a text that 0294 or 0295 replaced.
- No test name that a control declares was lost by the join. CLASSIFIED 2018 = 1997 + 8 + 13.
- Shards 1 to 455, none missing, none twice; the same in `package.json`, `run-matrix.sh` and `ci.yml`. Each PostgreSQL file has one tag. Jobs 228 and 227 (limit 250). An evidence download gets about 25 files at most (limit 32). The unit lists agree with the producers in order; no unit file is missing or twice.

## 5. Merged without a conflict: read by hand
- Two pieces met in `customize-screen.ts`, `surface-runtime.ts`, `render.ts`, `ai-draft-kinds.ts`, `reader-rungs.ts`; the hunks do not touch each other's logic. `customization-service.ts`, `open-item-capability-executor.ts`, `component-registry.ts` and `surface-client.ts` were each changed by one side only.
- For every file: what the join adds to main is what the pieces added, but for the lines named here. 22 test files that main (faster tests) and SMALL-FIXES both changed keep both changes.
- Page goldens: SMALL-FIXES' pages with PREPAID's stylesheet address, nothing else.

## 6. The six corrections for WHOLE-SHOPS-1: done
1. The record, the list, the helper and the test header say it. "16 ledger functions" is right: I counted them in the joined database picture.
2. "Bill lines" is pressed again: "Nothing new to bill", one invoice, no draft.
3. `waitToDecide(t, f, 2)` stands before `linkOwnContact`.
4. The stock control's claim says what it proves and what it does not.
5. `customize` is gone, and the unused `valueOf` too.
6. `ws1-billed-amount-not-taken-off` is genuine by reading: time is one running total (`quote.ts`). With the break day 20 still shows nothing due (1,000.00 = 1,000.00), and day 33 drafts 1,400.00 where the test expects 400.00, with the declared words. The gap between signed price and charged price is point 5 of the Answer.

## 7. company-rule-pins.json
Only `schema` and `words` of customer B moved, as in both pieces. Release, targets, prompt and diff are main's. In the source the two new sentences and the two new optional fields are the only cause. The two hashes themselves were not worked out again.

## SALES-TAX-T1 joined (170bca64a, read against ba06c2b80 and T1 fecad92b8): agree
- **Migration.** `0296_tax_settings.sql` is T1's 0294 byte for byte; it names no migration number inside. 296 files, no gap, no double number.
- **Functions.** 0296 restates ten: `tax_granted`, `tax_version_after_assessed`, `tax_put_code`, `tax_may_write`, `tax_review`, `tax_confirm`, `tax_read_codes`, `tax_read_code`, `tax_compute_document`, `ledger_apply_account_put`. No function is changed by both T1 and 0294 or 0295, so the join could lose no clause; each last text is T1's accepted one. `staff_part_waits`, `staff_kind_never_opened`, `staff_change_admitted` have the same text as before.
- **Database picture.** It is ba06c2b80's plus exactly T1's lines, none more, none less (so main plus the three migrations). The table manifest says 344: one more, `tax_places`.
- **`ledger-capability-executor.ts`.** Both stand: Put account has `taxId`, `taxUse`, `expectedTaxAccount` and the four tax rights; the recognition run has `ends`, the shares before the yes and the review call with its fourth value. T1's hunks are the same as in the piece but for one number in a comment.
- **`merge-points-at.test.ts`.** `tax_places` is in NO_RECORD; `ledger_recognition_runs` stays in HISTORY and out of NO_RECORD.
- **Controls.** 6,889 = 6,853 + 38 of T1 - 2 that T1 took away with the old rule. Compared three ways, every control is what main, the batch and T1 make together. 70 moved from 0294 to 0296 (38 SALES-TAX-T1, 19 TAX-EVIDENCE-1-s1, 7 ACCOUNTING-1-s1a-ii, 6 TAX-2) and only their file changed. The 13 that mean `0294_prepaid_costs` did not move (7 PREPAID-SPREAD-1, 6 DEFERRED-REVENUE-1). No file names `0294_tax_settings` any more. No name twice, every original text once in its file, none on a function that 0296 replaced.
- **LINK-DAYS-1's two controls** (249c73681) lost the doubled dollar sign: they still break the same `RETURN NULL` in the same two functions of 0295, and expect the same.
- **CLASSIFIED.** 2,092 controls name a migration, 39 are pinned by hand, so 2,053: the number in the file. It is also 2018 + 35. The one new pin (`t1-rights-no-wider`) is a seed row of 0296 that nothing later touches.
- **Shards.** `tax-settings` is alone in 456 (123 s); `tax-catalog` keeps main's 136. 1 to 456 once each in `package.json`, `run-matrix.sh` and `ci.yml`; 228 and 228 jobs (limit 250). The longest file is estimated at 1,040 s (limit 1,068 s).
- **Closed in the real sign-in: still.** `declareDocumentTax` and `addPostingRule` stay never opened, in the worker and in SQL; `taxCode` stays closed for good on its three kinds, in both lists. T1 brings no page: only its test makes the class that reads and writes tax settings.
- Two small notes of round 1 are done (the comment in `staff-review-kinds.ts`, the capital letter).
- Not blocking: T1's 38 controls and the 32 older ones that moved ran on T1's own tree, not on this one. The batch record should show them, or the CI gate, on the joined tree.

## Notes, not blocking
- a. WHOLE-SHOPS-1's record says the run of the new control "is in BATCH-269's record". That record is not on the branch yet. Before the merge: write it, with the red and the restored run, and with the four closed-part controls run on this tree.
- b. The appliance journey now presses three times more and opens two pages more. It took 1,008 s on the lane's machine and its tag says 1,000 s; the packer refuses a file above 1,068 s. Read its measured time before feeding times in.

## If the sales tax pieces T2 and T3A are joined next
T1 is in. Read at T2 b9bb0eaa7, T3A 37c7c22a2; look again if they moved.
- **Files.** Both still carry an OLDER copy of T1's migration as 0294 (without `tax_granted`, `tax_id` and the one-name rule): keep 0296, never take theirs. T3A's `0295_document_tax_credits.sql` becomes 0297. Git will not report these clashes. Their controls move too, but never by a bare "0294" or "0295": those are PREPAID-SPREAD-1's and LINK-DAYS-1's.
- **Functions.** T3A restates `open_item_invoice_credits`, `open_item_post_base_plan`, `open_item_post_preview`, `open_item_assess_tax`, `open_item_issue_posting_review` and `north_star_internal.open_item_post`; none is restated by 0294, 0295 or 0296. Take care: 0294 restates `platform.open_item_post` (another function with the same name) and `open_item_post_scheduled_plan`, which T3A's plan calls. Neither piece touches `staff_part_waits` or `onNoForm`: keep them as they are.
- **Locks (T3A).** A taxed credit locks the invoice's tax row, then 0294 locks its months; a void locks the months first and may then need the tax row. Ask it with the race test of PREPAID (credit note and void at one moment) on a TAXED invoice over time. Not proven either way.
- **Numbers.** T3A's reader 219 becomes 221, also in `line-host.test.ts`. T2's shard 356 and T3A's 356 to 358 become 457 and later. CLASSIFIED: add up the differences.
- **T2 meets this batch in** `surface-runtime.ts`, `component-registry.ts`, `ledger-styles.ts` (new stylesheet address, so the goldens are made again), hygiene and producer lists, `package.json`, `run-matrix.sh`.
- **T3A meets it in** `render.ts`, the pins, `part-pairs.json` and the guarantees (conflicts); `open-item.ts`, `document-posting-engines.ts`, `reader-rungs.ts`, `targets.ts`, `ai-draft*.ts`, `customize-screen.ts`, `plain-refusals.ts`, `document-attachments.ts`, `open-item-capability-executor.ts` (merge silently: read them by hand).

## Not verified
Any run: CI (queued or running when I read), controls, journeys, a database built from the migrations, the two pin hashes, CLASSIFIED as the gate itself counts it (I counted the same way with a script), and that `ci.yml` is what its generator writes.
