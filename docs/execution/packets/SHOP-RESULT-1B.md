# SHOP-RESULT-1B — The report: the result of each shop, department or place

Status: BUILDING
CI tier: pending full
Branch `packet/SHOP-RESULT-1B` from `packet/SHOP-RESULT-1A` 4305e5548. Critical: one migration (0326, provisional), reads only. Design: SHOP-RESULT-1, slice 1b. "Shop" is only an example: the company names its own kind. No new role, permission, grant to a person, account, ledger role or tax rule.

## Which functions change
None is stated again. Two new ones, both read only and behind the gate of the income statement (`ledger_report_access`) and the right to read the list:
- `platform.ledger_result_page`: income and cost of one period by account and by mark, from the same rows as the whole.
- `platform.ledger_result_entries`: the lines behind one column of one account.
The page is the income statement's own query with one more word in its address (`by`), so no release, no query and no page of a company without a kind changes.

## Every door that books income or cost, and where the report shows it
| Door | Column |
|---|---|
| Journal, invoice, bill, credit note, months, their undo | the mark they were booked with (1A), else "Not marked" |
| Goods sold, used, back, counted, later cost, price difference | "Not marked", and named above the table under "not divided yet" |
| Bank fee and interest, assets, posting rules, two companies | the same |
