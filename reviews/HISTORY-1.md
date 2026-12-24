Verdict: ACCEPT
5e35235915553e1a4e9232c039142c825e74e27f

Round 2. Read: the whole diff since 42a09ea5a, reading only; nothing was run. Two later commits (ca2225487, 5122ade25) change only the packet's record: a note on CREDIT-LIMIT-2. The code is the same.

**In short.** All four blocking points of round 1 are done, each with a test and a control. No new way was found by which a person sees a value, name or note they may not read. What is left is small: one test to add (N1), a few sentences, and the points for the join.
"R" is `packages/postgres-provider/src/record-changes-read.ts` at 5e3523591.

## Round 2: the blocking points
- **B1 "left out" always on: done.** The link of a line to its own record is known (`parents`, `change-history.ts` `typeOf`) and passed over (R:203-207, 308-313). The notes are compared for a person with all rights (`change-history.test.ts`, the line test). Control `history-nothing-left-out-not-said`.
- **B2 stock postings: done.** One row, "Handed over", "Returned" or "Posted", with person and time (R:619-652, 396-406); `state` is a stage only where the posting names the field. Postings of built-in documents were filed under another type name and are now found (R:595-609); I compared that list with the names the posting service writes (`inventory-posting-service.ts`:12444-12450): receipt, supplier return, count, shipment, adjustment and transfer are all covered. PostgreSQL tests for a unit with stages, a receipt, a shipment, an adjustment and a count. Three controls.
- **B3 text as text: done** (R:129-147; `compare` from the field's type). Control `history-text-is-text`.
- **B4 typed before it was calculated: done** (R:263, 376, 558-591). Each change is judged by the release that made it. Control `history-typed-before-it-was-worked-out`.

## Round 2: the smaller points of round 1
1. Speed: **done.** Lines come from the person's own list, a hundred to a read, 2,000 at most (R:702-770). I compared the fields and the right of all 15 built-in line types: each has a list that qualifies, so none falls back to one read for each line. The false sentence is gone.
2. Second index: **done**, gone. 3. Order: **done**, `stored_order`; see N2.
4. Each line judged by itself: **done** (R:816), control `history-each-line-judged`.
5. Action without a label: **done** (R:466-474). 6. "No change is recorded" beside "left out": **done**.
7. and 8. **Not taken; neither makes a sentence on the page false.** "Name not known" is true. "Archived" is true of a merged record, it only says too little. "Automatic" is true of who did the step, but keeps back that a person approved it (`approving_human_id`). An owner may rely on that, so 7 is the first follow-up.
9. Long link names: **done**, only the links the list shows are asked for (R:1025-1045).
10. The names function and the company of the documents: **done** by a truer sentence in the record.
11. A field taken off the page is still listed: **half done.** It stands in the record under "For the owner", but not in the sentence the approver reads (`declare-change-history.ts`:56).

## New points, none blocking
**N1. Before the join: one test for a rule that was taken off.** Take a price calculated from a cost, 64.00 to 72.00; then the owner takes the rule off. The price is now an ordinary field that a person without the cost right may read. Only `workedOutFields` (R:558-591) keeps the old row out, by finding the rule in the *old* release. By reading it is right: I looked at a shipped compiled release, and the operation catalogue has the shape the query asks for. But no test shows it finds anything. In the one PostgreSQL test the old release has no rule, so an empty answer passes too, and the control changes only the caller. If it ever returned nothing, 64.00 and 72.00 would be shown as typed by a person. Test: rule on, cost changed, rule off, read as somebody without the cost right: neither number, and the note "Values worked out from others". Control: another path in the query.

**N2. Old rows and `stored_order`.** The migration says documents stored before it "get the order they stand in". That is the order on disk, not always the order of storing: PostgreSQL can put a small later row in free space on an earlier page. Two old changes of one record could then change places and give an invented "Not recorded" row. No customer has a database yet, and on a new one the table is empty, so this harms nobody now. Say it truly in 0294 and in the record, or number old rows by `recorded_at`. New rows are right in the writers I read: the general one, the posting service and the SQL decisions of customers all store the document while the record is locked. The bookings' own writers (0053, 0059, 0133, 0134, 0220) I did not follow to the end.
- `BY DEFAULT` lets the serving login give a number of its own; `ALWAYS` would not. No writer names the column. `ALWAYS` is the safer word.

**N3. The plan with 300 lines.** The test's title says "through the index there was", but only the plan of ONE record is checked; the plan for 301 is printed. The record says so honestly; let the title say it too.

**N4.** The approver's sentence should add: "also a field that was taken off the page but may still be read".

## Asked for and found right
- **Withheld costs and prices.** Every value, also those carried along for the currency, passes the person's own read: `withheldFieldIds` works on list rows as on a single record (`item-costs.ts`:249-280). The carried values never leave the server; only words do. A posting's figures are never told (R:311, 313).
- **A price after its rule was taken off.** The rows from the time of the rule are left out (N1). The first typed change after it shows the last calculated price as "from"; the page showed that price to the same person the moment the rule went, so nothing new is told.
- **Another company.** 0294: only the serving login may call it; tenant and environment come from the trusted setting; it asks the type's own read right. Somebody the reader shares no company with gives no name, only the company. A colleague who left, or moved, keeps the name, because ended roles count for them but not for the reader. The owner is known to all. A person of no company at all reads "Name not known".
- What it does tell: the **name of a company** the reader may have no right to open ("Somebody at Second company"). That is the ruling, and the approver reads it.
- **The unit's step** cannot break the read: `invocation_id` is unique in `inventory_document_grants` (0099:16).
- **Two changes at once:** the lock on the record orders them; neither clock decides. Test and control.
- **300 lines:** 3 reads for the lines and 1 for the record, counted in the test.
- **Older tests and controls: none weaker.** `change-history.test.ts` asks more than before. `history-lines-need-their-right` was moved to the refusal in the new list read and reds the same test. `history-unrecorded-change-said` follows the new text. The changes in `ci.yml` only place one more shard.
- The names of the ten new controls each stand for a line that exists once and removes what they claim. The Customize form is clicked.

## For the join
- **LOOKUP-KEEP-1** (reader 211). (1) Its two evidence fields must be in `withheldFieldIds` for whoever may not read their source, **also after the rule is taken off**: the history shows every old value, not only the last. Test here: evidence "20.00 plus 60 %", rule off, a reader without the cost: neither a row nor a number. (2) Its filled-in values are `resolvedValues`, not `derivedFields`, so `workedOutFields` does not know them: they read as if the person typed them. Say "filled in from ...", or list it as a limit. (3) A selling price from a cost, 32.00 to 48.00: "left out", no evidence.
- **CREDIT-LIMIT-2's `limitsEmptiedOf`.** The place named in the record is right: `recordChangesRead`, where `documents` is made from `shownRows` (R:907-923), never the finished list. There the reader's right to the limit is asked and no second "Not recorded" row stands beside it.
  - As it is, the function gives only a time and a sentence. The line needs the field and the release as well: the SQL function `credit_limit_emptied_for` returns `limit_field_id` and `release_id`; pass them on.
  - **Do not print its sentence by itself:** the function asks no right, and the sentence says that the limit was 0. For somebody who may not read the limit it must be only "left out".
  - Put the line in by its time; leave it out when it is older than the last one shown and there are older ones. Test: 0.00 to empty once, by which change, and nothing for a reader without the field.
- **READ-SCOPE-1.** (1) `changeHistories` on its closed list, proved: hide a price from a role, change 85.00 to 90.00, neither number may come. (2) "Only own records": the lines are now judged one by one, so this is ready; add a test with two lines, one of them not one's own. (3) `readableOf` always counts links as readable (R:771-778): a link hidden from a role must go there. (4) A price worked out from the hidden field under an earlier rule: see N1.
- **Migration number.** 0294 is taken many times; BATCH-269 has 0294 to 0296. 0297 is reserved: rename the file, and also its name in the control `history-another-company-not-named`, in `history-names-ask-the-right` and in the record. `credit_limit_starts` needs its own number after that.
- **Reader.** 219 is not free: BATCH-269 uses 219 and 220, CREDIT-LIMIT-2 has 221, ROLE-CHOICES-1 and READ-SCOPE-1 also wrote 219. Give `CHANGE_HISTORY_OPERATION_READER` a new number and change `line-host.test.ts`.
- **Shards.** RUN-FASTER-1 changed the shard plan on main (b2e761bc9); 356 and 357 also meet LOOKUP-KEEP-1. Make `ci.yml`, `package.json` and `run-matrix.sh` anew with the script, not by hand. The count 1999 in `expected-red-live-target`, `part-pairs.json`, the three pins and the schema picture move too.

## For the owner
Whoever may open a record reads which colleague changed it; of somebody in another company only the company's name. Recommended: yes.

## Not verified
Nothing was run by me: the lane's own results are its claim. Full CI, the plan on a large table, a corrected hand-over or an exchange on PostgreSQL, and the design under the production database owner are open, as the record says.

## Round 1 (42a09ea5a, REVISE), for the file
B1 "left out" on every record with a line. B2 a stock posting told as a stage or as "Not recorded". B3 text "1.10" to "1.1" passed over. B4 typed changes gone once a field was calculated. The full text is in this branch's first commit, 6cacfc1f6.
