Verdict: REVISE
c7e68eac5f4b4d582e0c27a4d0190af6b00ac6dd

Git-only read of 1d35e56b4a and c7e68eac5f from a597f437893fa15642c79edf2e902c29aa15b6fc. The new price warning for a standing yes is for a separate read when joined.

## Must

1. A delivery can still borrow the quantity received on another type of delivery. In billed-arrivals.ts lines 401–416 the bill and credit queries use the arrival line's type. Lines 420–429 then ask stock_line_out with the company and IDs alone. Migration 0262 lines 44–51 sums every movement of that ID. The unique keys in 0104 lines 53 and 60–61 include the transaction, so two line types can each use X on separate deliveries. If A/X received 6 and B/X received 4, the check can pass a bill for 10 on A/X alone. Even a line before receipt could count B's 4. Read the balance by company, source_line_entity_id and source_line_id together. Keep the old two-argument reader for other callers. Test before receipt, partial return and a second type with the same line ID. The posting keeps the line type in inventory-posting-service.ts line 9815, and document-stock.ts line 482 matches the original by type on return.

The prior two musts on this branch are cured. The bill type now stays with the ID through review, confirmation, counting under lock, and history. Migration 0517 checks company in both disposition queries and the trial update. The trial declines a live duplicate before calling the poster. Its refusal does not qualify as a void before books. The button counts the pair of type and ID when deciding whether it made just one record.

## Should

History in record-changes-read.ts lines 1401–1431 now checks the company's whole line read, the quantity field and the bill number in the viewer's own read of the header. An untitled placeholder by itself can show neither. Add a regression case for a person who loses the number or line read after Issue. The new test covers a manager's successful read. The list of places in a refusal is bounded. A final short fallback would also cover very long values or many units.

## For the owner

A bill outside the books cannot excuse another type of bill that happens to have the same number in the database. A trial to see if a bill can be made void declines an ID shared with another company. One button that made two different types stays on the result. No additional database function, table, login or permission in these repairs. The remaining risk is issuing a bill for goods received on a different delivery.

I counted all 10,463 control entries in 888 manifests at this exact commit. Each original has one match across its target file and all referenced test files exist. All 13 billing controls name tests present in those files. The two added controls remove the type and the duplicate-company check respectively. No test or mutation was run here. The test roster, shards and timing declarations are unchanged since a597f43789.
