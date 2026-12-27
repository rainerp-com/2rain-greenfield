# Hand-made screens: the whole inventory

Read from git on 27 December 2026 (UTC): `origin/main` 9eba30306 and `origin/packet/BATCH-281` 19290ae5a (277 to 280 and the pieces of 281 joined so far). Nothing was run; this is a reading of the code.
Batch 281 did not yet hold the last 9 commits of 277 to 279. By their titles they are fixes, tests and records; none adds a screen.

**What counts.** One row is one page, list part or panel whose title, wording, columns or place are written in our code. A company can at most switch it on or off.
**Not counted.** Signing in, Customize, the general "read it and say yes" step, refusals and error messages.
**Line numbers** are of `origin/main` for what is there, of `origin/packet/BATCH-281` for what is new. File names without a folder are in `apps/web/src/`.

## Totals

| | Count |
|---|---|
| Hand-made in all | **93** |
| On main today | **81** |
| Added by batches 277 to 281 | **12** |
| Pages and parts of lists (not panels), main and new | 45 |
| Panels on a record page or in the top bar, main and new | 48 |

On main by kind:

| Kind | Count |
|---|---|
| record panel | 41 |
| form or worklist with ticks | 20 |
| report | 11 |
| list | 7 |
| settings page | 1 |
| dashboard | 1 |

Added by batch:

| Batch | Count | Which |
|---|---|---|
| 277 | 3 | Pick list from chosen kinds of record (a second layout of Pick list); What the pick list is made of; More is asked for than there is (list and record) |
| 278 | 2 | Change a link of a saved record ("Change customer"); Links that may be changed |
| 279 | 4 | Use these dates (work plan); Where it is (panel and list column); ... lines have no item yet; Clock in on work you name (box on a record) |
| 280 | 1 | My result |
| 281 | 2 | Brought in from a file; Taken off (files of a record) |

Who gets them: 31 are switched on by the company; the other 62 come by themselves, to everybody with the right or as soon as an engine is in use.

What the five blocks would replace:

| Block | Named in its brief | Could follow, but nobody is asked to |
|---|---|---|
| SMART-LIST-1 | 6 | 2 |
| TICK-ACT-1 | 5 | 3 |
| BOOKS-REPORT-1 | 4 | 11 |
| IMPORT-BOOKS-1 | 2 | 0 |
| BUTTON-ACTS-1 | 3 | 10 |
| Together | **20** | **26** |

- A block that exists today could make: 1 (Today's two lists, by the first page of a role, once SMART-LIST-1 can say "this week").
- **No block at all yet: 46.** Of these 43 are panels and 3 are pages.

"Could follow" is my reading of the briefs, not a promise and not tested.

## What the five blocks leave open

1. **Panels on a record page: the biggest gap.** A company's page layout knows only sections of fields, the progress bar and the tables of lines (`packages/canonical-model/src/layout.ts`, `blocks`). The engine panels are glued on after it in a fixed order (`component-registry.ts`, `renderSections`; `surface-runtime.ts`, `renderSelectedSurface`). A company cannot name, move or remove them. No brief covers this.
2. **Two presses belong to nobody.** SMART-LIST-1 rebuilds the lists of Ready to bill and Journals that repeat. The press that makes the invoices or the drafts is in no brief: SMART-LIST-1 leaves the journals' press to TICK-ACT-1, and TICK-ACT-1 names neither.
3. **Setting up a journal that repeats** has no block.
4. **The yes to an expired lot, the date of a lot and the company's rule** stay hand-made: BOOKS-REPORT-1 takes the list only.
5. **Who owes us, What we owe, the income statement, the balance sheet and the tax report**: BOOKS-REPORT-1 only has to say whether they can follow. The trial balance, the ledger detail and the statement of one party are in no brief.
6. **Sales tax** is a settings page over an engine's own tables: no block (BUTTON-ACTS-1 only lists its doors).
7. **Merge duplicate, Where did this number go, Mark as sent**: BUTTON-ACTS-1 lists them for a next brief and builds none.
8. **Approvals (two pages) and My time** need approvals and time entries as sources of rows: in no brief.

## A. Pages, reports, forms and parts of lists

| # | Name | Kind | Drawn in | Since | Who gets it | Block |
|---|---|---|---|---|---|---|
| 1 | Due | list | `component-registry.ts:6302` | main | switch (declareDue) | SMART-LIST-1 (in its brief) |
| 2 | Late | list | `component-registry.ts:6356` | main | switch (declareStepDeadline) | SMART-LIST-1 (in its brief) |
| 3 | Links to send again | list | `surface-runtime.ts:7517` | main | comes by itself with customer links | SMART-LIST-1 (in its brief) |
| 4 | Ready to bill | form or worklist with ticks | `surface-runtime.ts:7291` | main | comes by itself with a price rule | SMART-LIST-1 (in its brief): the list; its press that makes the invoices is in no brief |
| 5 | Journals that repeat | form or worklist with ticks | `surface-runtime.ts:9320` | main | switch (declareMonthlyBooks) | SMART-LIST-1 (in its brief): the list; the press "waits for TICK-ACT-1", whose brief does not name it |
| 6 | Repeat this journal (set up, change, stop) | form or worklist with ticks | `surface-runtime.ts:9289` | main | switch (declareMonthlyBooks) | no block yet: a repeating plan (first month, last month, day) on any record |
| 7 | Pay several bills | form or worklist with ticks | `surface-runtime.ts:9678` | main | switch (declareMonthlyBooks) | TICK-ACT-1 (in its brief) |
| 8 | Ready to check | form or worklist with ticks | `surface-runtime.ts:10301` | main | switch (declarePreparedBills) | TICK-ACT-1 (in its brief) |
| 9 | Reminders to send | form or worklist with ticks | `component-registry.ts:12491` | main | switch (declareDocumentEmail) | TICK-ACT-1 (in its brief) |
| 10 | Order from this list | form or worklist with ticks | `surface-runtime.ts:7925` | main | switch (declareBuyingOrders) | TICK-ACT-1 (in its brief) |
| 11 | Plan for made parts | form or worklist with ticks | `surface-runtime.ts:24557` | main | switch (declareMadePlan) | TICK-ACT-1 (in its brief) |
| 12 | Cash flow statement | report | `surface-runtime.ts:9958` | main | switch (declareMonthlyBooks) | BOOKS-REPORT-1 (in its brief) |
| 13 | Expiry dates of lots | list | `surface-composition.ts:9778` | main | switch (on the page itself) | BOOKS-REPORT-1 (in its brief): the list only |
| 14 | Take an expired lot, the date of a lot, and the rule "In this company" | form or worklist with ticks | `surface-composition.ts:9862` | main | switch (on the page itself) | BUTTON-ACTS-1 could, not promised: its brief does not name it; BOOKS-REPORT-1 leaves it with the stock engine |
| 15 | Pick list | report | `surface-composition.ts:9899` | main | switch (on the page itself) | BOOKS-REPORT-1 (in its brief) |
| 16 | Open bills at the start day | form or worklist with ticks | `surface-runtime.ts:8216` | main | switch (declareOpenItemCarryIn) | IMPORT-BOOKS-1 (in its brief) |
| 17 | Paste rows (budget) | form or worklist with ticks | `component-registry.ts:6104` | main | switch (declareBudget) | IMPORT-BOOKS-1 (in its brief) |
| 18 | Give numbers | form or worklist with ticks | `component-registry.ts:6190` | main | switch (declareNumbering) | BUTTON-ACTS-1 (in its brief) |
| 19 | Correct time | form or worklist with ticks | `surface-runtime.ts:21485` | main | switch (declareTimeCorrections), only named people | BUTTON-ACTS-1 (in its brief) |
| 20 | Move a line to another record | form or worklist with ticks | `component-registry.ts:11587` | main | comes by itself with parts by section | BUTTON-ACTS-1 (in its brief) |
| 21 | Who owes us (age and open bills) | report | `component-registry.ts:11203` | main | comes by itself with invoices that count | BOOKS-REPORT-1 could, not promised: the lane only says whether it can follow |
| 22 | What we owe (age and open bills) | report | `open-accounts.ts:39` | main | comes by itself with bills that count | BOOKS-REPORT-1 could, not promised: the lane only says whether it can follow |
| 23 | Statement of one customer or supplier, to print | report | `component-registry.ts:11182` | main | comes by itself with the two above | BOOKS-REPORT-1 could, not promised: in no brief; running balance for one party |
| 24 | Income statement | report | `packages/postgres-provider/src/ledger-report-read-model.ts:341` | main | everybody with the right to the books | BOOKS-REPORT-1 could, not promised: the lane only says whether it can follow |
| 25 | Balance sheet | report | `packages/postgres-provider/src/ledger-report-read-model.ts:343` | main | everybody with the right to the books | BOOKS-REPORT-1 could, not promised: the lane only says whether it can follow |
| 26 | Trial balance | report | `packages/postgres-provider/src/ledger-report-read-model.ts:344` | main | everybody with the right to the books | BOOKS-REPORT-1 could, not promised: in no brief; the source "balances of accounts" is the same thing |
| 27 | General ledger detail | report | `packages/postgres-provider/src/ledger-report-read-model.ts:339` | main | everybody with the right to the books | BOOKS-REPORT-1 could, not promised: in no brief; the source "posted lines" is the same thing |
| 28 | Tax report | report | `component-registry.ts:11330` | main | everybody with the right to the books | BOOKS-REPORT-1 could, not promised: the lane only says whether it can follow |
| 29 | Where did this number go | report | `surface-composition.ts:9693` | main | comes by itself with lots or serial numbers | BOOKS-REPORT-1 could, not promised: the source "stock movements" could show it; BUTTON-ACTS-1 only lists it |
| 30 | Sales tax (places, rates, tax numbers, accounts, rules, proofs) | settings page | `component-registry.ts:6994` | main | everybody with the tax right | no block yet: lists and forms on the tables of an engine |
| 31 | Merge duplicate | form or worklist with ticks | `component-registry.ts:11500` | main | everybody who may archive a record | BUTTON-ACTS-1 could, not promised: its brief lists it and builds it not; two records side by side is missing |
| 32 | Record approvals | form or worklist with ticks | `surface-runtime.ts:21370` | main | comes by itself with an approval rule | TICK-ACT-1 could, not promised: in no brief; needs approvals as a source of rows |
| 33 | Approvals (automations) | form or worklist with ticks | `surface-runtime.ts:19747` | main | comes by itself with an automation | TICK-ACT-1 could, not promised: in no brief; needs approvals as a source of rows |
| 34 | My time (with Your days) | list | `surface-runtime.ts:21634` | main | comes by itself with a time clock | SMART-LIST-1 could, not promised: in no brief; needs time entries as a source of rows |
| 35 | Templates (saved starts of a form) | form or worklist with ticks | `surface-runtime.ts:22893` | main | switch (record templates in Customize) | no block yet: a kept list of filled-in starts, as records of the company |
| 36 | Customer access (give, replace, revoke, ask to sign) | form or worklist with ticks | `apps/api/src/staff-identity-http.ts:351` | main | comes by itself with customer links | BUTTON-ACTS-1 could, not promised: in no brief; the form asks for typed IDs |
| 37 | Fill lines from ... and "Review lines to add" | form or worklist with ticks | `surface-runtime.ts:11842` | main | switch (declareLineFill) | BUTTON-ACTS-1 could, not promised: in no brief |
| 38 | Today: Recent documents and Due this week | dashboard | `surface-launcher.ts:524` | main | everybody | exists today: First page of a role: needs the date filter of SMART-LIST-1 for "this week" |
| 39 | Column "Sent" and filter "Issued, not sent" | list | `document-send.ts:234` | main | comes by itself on papers that are issued | SMART-LIST-1 could, not promised: as a figure of the catalogue; in no brief |
| 40 | Column "Charge so far" | list | `component-registry.ts:9812` | main | comes by itself with a price rule | SMART-LIST-1 (in its brief): becomes an entry of the catalogue |
| 82 | Pick list from chosen kinds of record (a second layout of Pick list) | report | `surface-composition.ts:10338` | 277 | switch (on the page itself) | BOOKS-REPORT-1 (in its brief): as Pick list |
| 83 | What the pick list is made of | settings page | `surface-composition.ts:10403` | 277 | the owner, on the page itself | BOOKS-REPORT-1 could, not promised: the choice becomes the design of the report; in no brief |
| 85 | Change a link of a saved record ("Change customer") | form or worklist with ticks | `link-change.ts:287` | 278 | switch (declareLinkLater) | BUTTON-ACTS-1 could, not promised: in no brief |
| 87 | Use these dates (work plan) | form or worklist with ticks | `work-plan.ts:304` | 279 | comes by itself with a work plan | TICK-ACT-1 could, not promised: in no brief |
| 91 | My result | report | `component-registry.ts:11541` | 280 | switch (declareResultMark) | BOOKS-REPORT-1 could, not promised: in no brief; needs "only what is mine" on a source |

## B. Panels

Each has a fixed name and a fixed place. "Comes by itself" means: as soon as the engine behind it has something to say.

| # | Name | Kind | Drawn in | Since | Who gets it | Block |
|---|---|---|---|---|---|---|
| 41 | Profit and loss (also: planned and actual cost, parts by what for, invoiced, ordered not billed, labour, with linked records) | record panel | `component-registry.ts:7407` | main | comes by itself on a type that collects costs | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 42 | Reversal of this journal | record panel | `component-registry.ts:7128` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 43 | Journals still to be reversed (Today and company page) | record panel | `component-registry.ts:7143` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 44 | Due | record panel | `component-registry.ts:6011` | main | switch (declareDue) | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 45 | Due before this booking ends | record panel | `component-registry.ts:6290` | main | switch (declareDue) | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 46 | Raised from | record panel | `component-registry.ts:7037` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 47 | Returned, credit expected | record panel | `component-registry.ts:7254` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 48 | Held by bookings (item page and stock list) | record panel | `component-registry.ts:7810` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 49 | ... taken and still owed | record panel | `component-registry.ts:7825` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 50 | Taken with this slip and still out | record panel | `component-registry.ts:7878` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 51 | Credit for what came back / for time not used | record panel | `component-registry.ts:7840` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 52 | Ordered for this record | record panel | `component-registry.ts:7052` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 53 | Held for this record | record panel | `component-registry.ts:7117` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 54 | Who has it now / What this record has now | record panel | `component-registry.ts:7158` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 55 | What these lines are for | record panel | `component-registry.ts:7203` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 56 | Held from what came here / for the next in line | record panel | `component-registry.ts:7229` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 57 | Tax code of each line | record panel | `component-registry.ts:7181` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 58 | Tax this customer is not charged | record panel | `component-registry.ts:7195` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 59 | Compare saved prices | record panel | `component-registry.ts:7894` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 60 | Changes | record panel | `component-registry.ts:6022` | main | switch (declareChangeHistory) | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 61 | Signatures | record panel | `surface-runtime.ts:24278` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 62 | Images and files / Files | record panel | `component-registry.ts:10676` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 63 | Customer access (what happened) | record panel | `component-registry.ts:1205` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 64 | Time | record panel | `surface-composition.ts:10012` | main | comes by itself with a time clock | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 65 | Pay rates | record panel | `surface-composition.ts:9518` | main | comes by itself for who may see them | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 66 | Approval requests | record panel | `surface-composition.ts:3872` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 67 | Your clock (top bar) | record panel | `surface-composition.ts:9452` | main | comes by itself with a time clock | no block yet: a company's own thing in the top bar |
| 68 | Charge so far | record panel | `surface-runtime.ts:10953` | main | comes by itself with a price rule | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 69 | Billed so far | record panel | `surface-runtime.ts:24359` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 70 | Open balances (apply a payment) | record panel | `surface-runtime.ts:17198` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 71 | Held money (use, let go) | record panel | `surface-runtime.ts:16990` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 72 | Prices (publish a price) | record panel | `surface-runtime.ts:17845` | main | comes by itself with a price rule | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 73 | Sent (mark as sent) | record panel | `surface-runtime.ts:5690` | main | comes by itself | BUTTON-ACTS-1 could, not promised: its brief lists it and builds it not |
| 74 | Email (write, read, send) | record panel | `component-registry.ts:12417` | main | switch (declareDocumentEmail) | BUTTON-ACTS-1 could, not promised: in no brief |
| 75 | Kept at (change the place) | record panel | `place-change.ts:91` | main | switch (the owner lets the place change) | BUTTON-ACTS-1 could, not promised: in no brief |
| 76 | Void (why, bill again) | record panel | `component-registry.ts:12567` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 77 | Billed again | record panel | `component-registry.ts:12561` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 78 | Held above the price | record panel | `component-registry.ts:12589` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 79 | Not to be billed | record panel | `component-registry.ts:12595` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 80 | Linked steps (what a press did) | record panel | `surface-runtime.ts:23306` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 81 | How to undo it | record panel | `surface-composition.ts:10851` | main | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 84 | More is asked for than there is (list and record) | record panel | `component-registry.ts:7302` | 277 | comes by itself with bookings by kind | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 86 | Links that may be changed | record panel | `link-change.ts:180` | 278 | switch (declareLinkLater) | BUTTON-ACTS-1 could, not promised: in no brief; a button would replace it |
| 88 | Where it is (panel and list column) | record panel | `component-registry.ts:7296` | 279 | comes by itself with bookings of a unit | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 89 | ... lines have no item yet | record panel | `component-registry.ts:7235` | 279 | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 90 | Clock in on work you name (box on a record) | record panel | `surface-composition.ts:4262` | 279 | switch (declareClockStart) | BUTTON-ACTS-1 could, not promised: in no brief |
| 92 | Brought in from a file | record panel | `file-import-page.ts:71` | 281 | switch (declareFileImport) | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |
| 93 | Taken off (files of a record) | record panel | `component-registry.ts:10907` | 281 | comes by itself | no block yet: a panel an engine fills, that a company can name, place and take off on a record page |

## C. Built-in records and pages of the first-party application (counted apart)

`apps/web/release/app.authored.json`, the same on both trees: 40 record types, 123 screens.

| Kind | Count |
|---|---|
| Lists | 45 |
| Record pages | 40 |
| Forms | 34 |
| Start pages with tiles (Today, Warehouse) | 2 |
| Lookup (On-hand lookup) | 1 |
| Customize itself (not a hand-made screen) | 1 |

- So **122 built-in screens**: orders, invoices, payments, credits, purchase orders, receipts, bills, shipments, stock, counts, items, prices, companies, journals.
- They are saved designs drawn by the general components, not HTML for one feature. But we wrote them: a company did not build them.
- Customize may extend five of the types: item, location, customer/supplier, purchase order, sales order (`packages/canonical-model/src/layout.ts`). The other types are closed.
- One hand-written piece sits on them: the links "Add receipt line", "View receipt lines", "View order progress" on receiving pages (`receiving-section.ts`). It is not in the counts above.

## D. Unsure, not counted

| What | Where | Why unsure |
|---|---|---|
| Work plan page | `work-plan.ts` (main) | The company makes and names it, but its parts ("Work", "Day by day", "Not planned") and columns are fixed |
| Import ... from a file | `file-import-page.ts:112` (281) | It is the general block that IMPORT-BOOKS-1 widens, and the company adds it; its title and wording are fixed |
| Work log on a record | `surface-composition.ts` (main) | Its title comes from the design; its layout is fixed |
| Pages a customer opens from a link | `apps/api/src/contact-http.ts`, `contact-upload-http.ts` (main) | The title comes from the design; the other words are fixed |
| Page for who may see only the names of a type | `shared-names-page.ts` (main) | Title and fields come from the design; there is no way to arrange it |
| Role guide and guided tour | `surface-runtime.ts`, `renderRoleGuidePage` (main) | Help made from the design; may count as platform |
| Assistant panel | `assistant-panel.ts` (main) | May count as platform |
| Customer account with statements; older import task | `component-registry.ts`, `openItemAccountsHtml`, `renderRecordImportSlot` (main) | Only test designs seem to use them; I found no way for a company to get them |
| Unfinished task; Choose the account first (281) | `surface-composition.ts`, `component-registry.ts` | Notices rather than screens |
| Questions inside a step: put goods back, move lines, correct a stop or a collection (279) | `component-registry.ts` (`linePutBackForm`), `move-lines.ts`, `booking-moment-review.ts` | Asked inside the general task or line form, with fixed words for one engine |
| Manage staff, Review a decision, Manage sign-in | `apps/api/src/staff-identity-http.ts` (main) | Taken as signing in |

Also unsure: whether a company can rename a whole page of its own once it is made. I found renaming of fields, sections and columns in Customize, but no change named for renaming a page. I did not follow this through.
