by HAND-SCREENS-1, 2026-12-31T10:10Z

WHAT IS STILL DRAWN BY HAND, read at c110f6b0bc (BATCH-296), nothing run. It takes the place of the list of 27 December (HAND-MADE-SCREENS.md on claude/lane-briefs, 93 rows): since then SMART-LIST, TICK-ACT, BOOKS-REPORT, BUTTON-ACTS and RECORD-PARTS took most of them. File names are in apps/web/src.

| Screen | File | Block that could draw it | Missing |
|---|---|---|---|
| 1. **DONE.** Where did this number go; the note "how this item is followed" on an item | stock-number-page.ts, surface-composition.ts renderStockNumberTrace, component-registry.ts renderHandMade | part of a record page, which can hold a box to look for something | a source for the movements of one number |
| 2. **DONE.** Expiry dates of lots: the rule of a company, days from a file, on and off for an item | daily-stock.ts | buttons with questions, list of lots | acts of the catalogue for the rule and for on/off; `lotDate` and `takeExpired` are there |
| 3. **DONE.** What is to be taken from stock | daily-stock.ts | Customize | a kind of change for it; today it is stored beside the design |
| 4. **DONE.** Pay rates on a person | surface-composition.ts | part of a record page, button | a source of rates, an act "add a rate" |
| 5. **DONE.** Notices: reversal of a journal, credit for what came back and for time not used, compare saved prices, choose the account first | component-registry.ts renderHandMade | part of a record page, button | sources; acts "post the reversal" and "draft the credit" where the catalogue has none |
| 6. Pictures and files, taken off | component-registry.ts | part of a record page | a cell that shows a picture; upload in a part. FILE-ROOM-1 decides the store first |
| 7. Void and what is billed again; email panel | component-registry.ts | button, part | look first: `emailPaper` is there |
| 8. Open balances, held money, publish a price | surface-runtime.ts | part, button | sources; acts beside `settle` |
| 9. Ready to bill, of a price rule | ready-to-bill.ts, surface-runtime.ts | list over a source, ticked rows | the list is there for buttons; charges of a price rule and their press |
| 10. Journals that repeat, set up, change, stop | monthly-books.ts, surface-runtime.ts | list over `northstar.repeats` (there), buttons | acts: make the drafts, set up, change, stop |
| 11. Who owes us, What we owe, statement of one party | open-accounts.ts, component-registry.ts | report over open documents | open papers at a past day; bands of days late as columns; a balance that runs |
| 12. My result | my-result.ts, component-registry.ts | report over the books | a source that says only what is mine |
| 13. Tax report | tax-report.ts, component-registry.ts | report | the tax engine lists its rows and its tie |
| 14. Sales tax: places, rates, numbers, accounts, rules, proofs | tax-settings.ts, component-registry.ts | list, form, buttons | a form over the tables of an engine |
| 15. Income statement, balance sheet, trial balance, ledger detail | ledger-report-read-model.ts | report over balances and posted lines (both there) | two more ready reports; the running balance |
| 16. **A LIST ALREADY.** Record approvals, approvals of automations | surface-runtime.ts | list over `northstar.approvals` (there) | nothing seen yet; look what the old pages still say more |
| 17. Your clock in the top bar | surface-composition.ts | the side page or a part | a place in the top bar |
| 18. Work plan ("Work", "Day by day", "Not planned", "Use these dates") | work-plan.ts, work-plan-form.ts | list, timeline, ticked rows | its rows as sources |
| 19. Templates of a form; signatures; customer access | surface-runtime.ts, component-registry.ts, apps/api/src/staff-identity-http.ts | list, part, button | sources; the page of customer access asks for typed IDs |

STATE, 31 December, 10:00Z. Rows 1, 4 and 5: HAND-SCREENS-1, accepted, in BATCH-303. Row 2: HAND-SCREENS-2, accepted (done-HAND-SCREENS-2). Row 3: HAND-SCREENS-3, accepted (done-HAND-SCREENS-3; it holds the two before). Row 16: nothing to build; `?recordApprovals` leads to the company's own list since SOURCES-MORE-1 and names only what that list may not tell.
WHAT IS LEFT, and when it can start: note open hand-screens-rest.
