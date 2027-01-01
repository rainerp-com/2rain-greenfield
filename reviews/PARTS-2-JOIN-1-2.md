Verdict: REVISE
ba10789351ffce7a75e0a1b8032bc8a857e5cf5f

Independent Git read of the repairs to 1398202ad5b1aaae2a5bcba9763cb105cd49a422. No tests or controls executed here.

## Must

1. A batch can still become a serial through a return drafted earlier. In item-followed-back.test.ts draft a one-piece return as “Batch not known” during the batch period as at line 212. Leave it in draft. On the same day clear the goods on hand, end batches and start numbering pieces, as at 239–257. Now review and post the draft. line-stock-draft.ts line 1233 checks only when preparing it. The table in 0515 stores given_at but stock_back_numbers returns only the text and movement. document-stock.ts lines 427–437 and item-followed.ts lines 208–210 take any number supplied. inventory-posting-service.ts lines 6187–6196 allow it across a change. Bind a new number to the tracking period in which it was given. Require a fresh answer if it has changed at review or write. Keep the number of a posted return in its own history.

2. A report can say that a missing item is counted. record-source-read.ts line 64 uses a left join, so a blank optional item link or an archived target has a null ID. trackingInSource at line 106 calls trackingAnswer in item-followed.ts with that null ID. The function thing_answers in 0512 lines 239–248 still has one row for it. Once carried, the default becomes “Not tracked”. This would group an empty link with actual items that have no numbers. Keep the value null for an absent item. Exercise both cases in one report.

3. There are 3,486 migration controls. test/architecture/expected-red-live-target.test.ts line 814 accounts for 3,366 classified and 118 named, two short. Check the new p2j-return-slip-type and p2j-return-tracking-restart in the bodies of stock_lines_moved and stock_company_move_plan and record the resulting count.

4. listFromSql and linkedRecordSql in module-runtime-interpreter.ts lines 30516 and 30602 still join a company-owned parent and target by tenant, environment, record ID and membership of the target in the selected companies. In a request for both companies, an equal record ID in the other company can supply an extra or wrong label. A search or filter through the link can match the wrong company. Require equal company IDs where both rows are company-owned. Test a shared target separately.

## What held

The earlier six changes are present. A move back carries both companies from the stored move into the review and the press. Restarting tracking is checked on each side, including under the posting locks. The mixed list loses unavailable fields, links and dependent totals before selection. Shared tracking is projected from authorized companies. A program uses its issued company, a person's selection is checked against membership and a mixed answer is withheld. The assistant passes the company to gets, lists and searches. Return lookups use the slip type and record, the stored answer identifies the return and line types, and both movement joins now include the company. Ten timing gaps remain, within the limit.

I counted 10,458 original targets in 885 manifests. Each occurs once and the named files exist. The 914 database groups divide into 229, 229, 228 and 228. All 2,119 database files have groups. The 823 unit entries are distinct. Keep the control results, database replay and joined checks with the new head.

## For the owner

Use the owner list at 1398202ad5 with these changes. No new login, role or right. A change of tracking no longer overwrites the shared item. The internal function stock_followed_told and trigger followed_told are removed. The module login uses stock_back_number_set, stock_back_numbers and stock_lines_moved with the document and line types where needed. The table stock_back_numbers adds return_entity_id and line_entity_id and its index changes with them. The existing stock_company_move_plan now checks tracking again on a reversal. The snapshot contains those changes. A stale return can still put the wrong number on goods, and a report can count an empty link or match the wrong company.
