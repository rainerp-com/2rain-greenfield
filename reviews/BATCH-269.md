Verdict: ACCEPT
ba06c2b804e8c1fd693b31f6701d1f4f5bbb534f

JOIN review, base origin/main b2e761bc9. Reading only: git diffs, each merge done again by git and compared with what was committed, and text scripts over the joined tree. No test, control or database was run. The accepted pieces were not reviewed again.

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

## Notes, not blocking
- a. WHOLE-SHOPS-1's record says the run of the new control "is in BATCH-269's record". That record is not on the branch yet. Before the merge: write it, with the red and the restored run, and with the four closed-part controls run on this tree.
- b. The appliance journey now presses three times more and opens two pages more. It took 1,008 s on the lane's machine and its tag says 1,000 s; the packer refuses a file above 1,068 s. Read its measured time before feeding times in.
- c. `staff-review-kinds.ts:212` still names 0293 for the SQL list; the last text is in 0295. WHOLE-SHOPS-1's record has a sentence that starts with a small letter ("the Staff page").

## If the sales tax pieces T1 and T2 are joined next
Read at T1 fecad92b8, T2 b9bb0eaa7, T3A 37c7c22a2.
- **Files.** T1's `0294_tax_settings.sql` becomes 0296. T2 and T3A still carry an OLDER copy of it (without `tax_granted`, `tax_id` and the one-name rule): take T1's round 2 and never theirs. T3A's `0295_document_tax_credits.sql` becomes 0297. Git will not report these clashes. All controls of T1, T2 and T3A that name the files move with them (ACCOUNTING-1-s1a-ii, TAX-2, TAX-EVIDENCE-1-s1, G12-*, MONEY-TO-BANK-1, CREDIT-PART-1 and their own).
- **Functions.** T1 restates `tax_granted`, `tax_version_after_assessed`, `tax_put_code`, `tax_may_write`, `tax_review`, `tax_confirm`, `tax_read_codes`, `tax_read_code`, `tax_compute_document`, `ledger_apply_account_put`. T3A restates `open_item_invoice_credits`, `open_item_post_base_plan`, `open_item_post_preview`, `open_item_assess_tax`, `open_item_issue_posting_review` and `north_star_internal.open_item_post`. None is restated by 0294 or 0295 of this batch. Take care: 0294 restates `platform.open_item_post` (another function with the same name) and `open_item_post_scheduled_plan`, which T3A's plan calls. None of the three touches `staff_part_waits` or `onNoForm`: keep them as they are.
- **Locks (T3A).** A taxed credit locks the invoice's tax row, then 0294 locks its months; a void locks the months first and may then need the tax row. Ask it with the race test of PREPAID (credit note and void at one moment) on a TAXED invoice over time. Not proven either way.
- **Numbers.** T3A's reader 219 becomes 221, also in `line-host.test.ts`. T2's shard 356 and T3A's 356 to 358 become 456 and later. CLASSIFIED: add up the differences.
- **T1 meets this batch in** `ledger-capability-executor.ts` (other actions), `merge-points-at.test.ts` (`tax_places`), the database picture, CLASSIFIED, `ci.yml`.
- **T2 also in** `surface-runtime.ts`, `component-registry.ts`, `ledger-styles.ts` (new stylesheet address, so the goldens are made again), hygiene and producer lists, `package.json`, `run-matrix.sh`.
- **T3A also in** `render.ts`, the pins, `part-pairs.json` and the guarantees (conflicts); `open-item.ts`, `document-posting-engines.ts`, `reader-rungs.ts`, `targets.ts`, `ai-draft*.ts`, `customize-screen.ts`, `plain-refusals.ts`, `document-attachments.ts`, `open-item-capability-executor.ts` (merge silently: read them by hand).

## Not verified
Any run: CI (queued or running when I read), controls, journeys, a database built from the migrations, the two pin hashes, CLASSIFIED as the gate counts it, and that `ci.yml` is what its generator writes.
