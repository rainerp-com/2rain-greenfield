Verdict: REVISE
d9c1789b2f7a7273a7cbbb758178e2cf0a6a1117

One blocking point, with two halves of one cause. Everything here was found by reading; no test was run.

## Read
- The record and notes; the text the merges added (`--remerge-diff`) for 14fa0ebdeb, f1c4fa2fe3, 572bff78be, 58417f307a, 24d81e0837, 46737cde9e; parts of 2c3aba1e2a, 844adc0175, d4afcb955d and 28aa337575.
- `engine-rests.ts`, `engine-source-list.ts`, `engine-figure-read.ts`, `source-report-run.ts`, `record-source-read.ts`, `record-sources.ts`, `authorizeReportBody` and `previewWithheldFields` in the query gateway, `role-choices.ts`, `page-part-answers.ts`.
- The sources and most readers of reminders, open documents, books, stock, to take, buying needs, prepared, ready, step due and due again.
- `send-reminder.ts`, `document-email.ts`, `tick-run.ts`, `tick-engine-rows.ts`, `file-import-return.ts`, parts of `record-file-import.ts`.
- Migrations 0386 to 0392, and `stock_parts_on` in 0306.

## Blocking

### 1. A report over the records of "Customers" prints what a ticked role is not shown
Where: `packages/canonical-model/src/record-sources.ts:128`, with `packages/runtime/src/engine-rests.ts` (the block marked BATCH-283).

**Example, the field.** Dana works the front desk at Brightwater Rentals. Dana's role reads Jobs, opens customers only by the tick, and has the tick for reports. The company added a field "Email address" to customers. On the page of customer Harbour Marina, Dana does not see `office@harbour.example`. The owner makes a report "Customers by email" from "The records of another list": Customers, standing beside Jobs, with Name and Email address. Dana opens it and reads `office@harbour.example`. The CSV has it too, if the report has one. The same goes for a field the company added to items ("What we really pay: 412.00") or to locations.

**Why.** The new block asks what a tick keeps back only for the lists named in the same `rests`. The direct columns of such a report say `{ queryIds: [], fieldIds: [field] }`: no list is named, so nothing is asked. The part itself passes, because the tick opens the list. `authorizeReportBody` skips its own field check for reports over a source and judges the list the report stands beside (Jobs), not Customers. The record says the leak is closed "once for lists, reports and figures"; for this report it is not.

**Example, the link.** The company added a link "Price group" from customer to a list Dana may read. The customer's page keeps it from Dana, and an ordinary report refuses it (`linkShown`: "Nor on from it through a link the company added to it"). The new report tells it: "Harbour Marina: Special 30 %". It does so from Customers directly and from Jobs by way of the customer. The linked columns (`record-sources.ts`, `linked`) ask the lists the links lead to and the last field, never the link itself. So an older protection is weaker in the new kind of report.

**Smallest cure.**
1. Direct columns name their own list: `rests: { ...wholeLists([offer.source.queryId]), fieldIds: [...] }`. The block in `engine-rests.ts` then works as it is.
2. Linked columns name the source list and also the links on the way. The asker refuses a link that starts at a type opened by a tick alone and is not in `sharedRecordRelationIds`. Do not lean on `previewWithheldFields` alone for this: `linksNotShown` returns only links that stand on some page of that type.

**Test** (in the manner of `role-choices-figures` / `role-sends-email`, seen red first). A role with Jobs, the customers tick and the reports tick; a report beside Jobs over `recordSourceId(<customers list>)` with Name, the added address and the added link. The name shows; the address and the link say "not shown to you"; neither value is in the page or the CSV. Then the link again from Jobs by way of the customer. A role with the full right to customers still sees all of it. One case on items.

## The five questions

**1. The two marked points.**
- *The tick to send and the ticked reminder*: right. Both rights are asked; by the tick only the address on the record is used; a typed one is refused; review, refusal, answer and notices do not tell the address.
- *The address in "Reminders that are due"*: closed for the list, its second page, search, sort, filter, CSV, a report over the reminders, a group, and the part of a record page. All of them get the same "not shown to you" text out of the database. It is NOT closed for a report over the customers' own list: blocking point 1.
- A company's own query is not in this branch; nothing to read.

**2. One way of asking.** Lists, figures, reports, and parts of a record page all ask through `restsAsker`. In the sources I read, the one door that asks less is blocking point 1. The other columns with an empty `queryIds` (prepared, ready, links again) ask for names or lists in another key. A person who sees only their own records is refused where a source needs the whole list. All sources I read are for one company at a time.

**3. The database.** I took the rows of every version of `staff_member_closed_part`, from all lanes and from 282, and compared them with 0392 (107 rows): nothing is missing. The staff-side list has the same new parts. Of the definer functions in 0386 onward that I read, none has a wider grant than its lane gave it; the ledger readers ask `ledger_report_access`, the import readers ask `file_import_reader`. The new table of import changes is closed to the runtime role.

**4. Pieces together.**
- Import that changes a record: a value the person may not see is not compared or told; the row stays with "you may not see all that stands on it". Taking an import back filters the earlier values by what that reader may see.
- Ticked acts ask the operation's right and whether the person may touch each record. They read this from the record, not from how it was made, so imported rows are treated like others.
- A report over hidden amounts takes the amount away with its currency, and is withheld where it is sorted or filtered by a hidden column.
- Own records only: refused for whole-list sources, checked row by row for ticked acts.

**5. RULE ZERO.** I found no page, type, engine or company by name in the shared code the merge commits added. Note 67's cure goes by the parent link, which is the general way. `<type>_lines` is only the last fallback.

## Filed, not blocking
- `mayDo` in `engine-rests.ts` is given by nobody, and no source names `operationIds`. A source that did would be hidden from everybody. That is safe, but it is dead: wire it or take it out.
- The part of a record page (`rowsOfRecord`) does not ask again after the read whether the right still stands, nor whether the company is still active, as the list does. It does compare the policy version in the snapshot.
- `runSourceReport` has no check that the company is active that I could find; the due list has one.
- `stock_dated_items(company)` has no check of its own. It gives only item IDs whose lots have a date, and `stock_parts_on`, already open to the runtime role, gives the same.
- "Minimum" and "Up to" of What must be ordered rest on the lists as a whole, not on their own fields. I did not follow whether a role with those two fields hidden still reads them there.

## Not read
- The seven pieces by themselves, as asked; money, lost changes and generated files (the other reviewer).
- To the end: the packages part of 844adc0175, and the merges of 2c3aba1e2a, d4afcb955d and 28aa337575.
- The readers of charges, costing, custody, presses and time on the record page; `buying-needs.ts` beyond its list and rights calls.
- The running of a step on imported rows inside `record-file-import.ts`, beyond its right checks.
- Whether a role may hide a link (not a field) by its own reads, and if so whether this report respects it.
- No test, database or page was run.
