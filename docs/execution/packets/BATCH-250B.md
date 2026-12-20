# BATCH-250B — The owner-by-clicking journeys join batch 249, with the review's fixes

Status: STOP (draft; numbers not yet in)
CI tier: pending full
Base `origin/packet/BATCH-249` `12dfe062d`; `origin/packet/OWNER-JOURNEYS-5` `9b4b1e110` (with -3, -4) merged in one commit (`ebf9d4ef2`). No migration, no permission or grant, no Critical file edited, no workflow dispatched.

**Start.** Exists: the click journeys on the deployed `staff-main.ts` processes (`test/postgres/owner-clicks-*.test.ts`), the change title (`change-title.ts`), the self-changing request list (`surface-client.ts`), Decisions titles (`staff-identity.ts`), the stock pages "Stock by item" and "Inventory value", and the company page's reports ("Trial balance", `record-inquiries.ts`). Missing: review R2-R10 and the owed OJ-4 items. Slice: those fixes, each with a test; the journeys end by reading stock and books on the product's pages. Listed follow-ups: under Gaps.

## Claims (word for word)

1. **Purchase** (`owner-clicks-purchase`): "An automated test, acting as the owner in a real browser, built and ran a purchase alone by clicking only. Three hosting steps came first: the hosting company installed the company, invited the owner and switched on drafting of storage changes (STAFF_ERP_DRAFTING=on; the operations page recommends no-storage until STORAGE-RETIRE-2 lands). Against the staff ERP, identity and worker processes started from `staff-main.ts` with their own database logins, the owner clicked the first warehouse; designed on Customize the source request, the arrival, the supplier bill and the supplier payment 'Outgoing funds'; sent each for review, followed 'Ready on Decisions' from its request line, read there that they approve their own change as the only person who can approve, approved it (passkey), and watched its request line on Customize change by itself to 'Live: made live by the staff worker. Approved by you, its author: …'. Then books, chart, stock accounting, two products and a supplier; a request for 5 at CAD 7, an arrival of 5 received at CAD 4, the bill SB-000001 for CAD 20 issued and the payment OUT-000001 of CAD 20 applied. On the product's pages the owner then read 5 on hand and a balanced trial balance: Inventory CAD 20.00 debit, Cash on hand CAD 20.00 credit. Checked in the database: the same stock and books, nothing owed, both documents settled, the four approvals the owner's own. One server process; no sales tax."
2. **Sale** (`owner-clicks-sale`): "An automated test, acting as the owner in a real browser, built and ran a sale alone by clicking only, after the same three hosting steps: the hosting company installed the company, invited the owner and switched on drafting of storage changes (STAFF_ERP_DRAFTING=on; the operations page recommends no-storage until STORAGE-RETIRE-2 lands). Same processes, design flow (order with Quote and Charge, stock issue at moving average cost, Batch size limit and customer invoice; customer receipt; source request; priced arrival), own approvals and limits; 10 received at CAD 2.50, an order for 6 shipped at CAD 15 cost, the invoice CB-000001 for CAD 33.06 and the customer's payment RC-000001 applied. On the product's pages the owner read 4 on hand and a balanced trial balance: Revenue CAD 33.06, Cost of sales CAD 15.00, Undeposited funds CAD 33.06, Inventory CAD 10.00, Accrued liabilities CAD 25.00 credit. Checked in the database: the same; nothing owed by the customer; left over, CAD 25 of goods received from the supplier and not yet billed; the four approvals the owner's own."

## Review findings -> what changed

- R1: the clause in both claims and both test headers; default and operations page unchanged.
- R2: the sale says what is left over (CAD 25 received, not billed), read on the trial balance and in the database.
- R3: `approveOnDecisions` reads the own-approval note and its help line word for word; `waitUntilLive` reads the Live line word for word; `assertOwnApprovals` reads four `release_approvals` rows, the owner's name (alone on Staff), reason `sole-owner` (purchase and sale).
- R4/F4: cause found and fixed. Between the swap and its verification the physical pointer is a generation ahead of the verified one the ERP serves; the Builder read its definition only where the two agree (`ACTIVE_STAFF_DEFINITION_SQL`) and answered "Page not found" (`surface-runtime.ts:2582`). A Customize page now falls back to the release the issued view serves (`PINNED_STAFF_DEFINITION_SQL`, admitted, by id and content); saving and every write keep the authoring read (`#draft` refuses a moved base). Seen once by the sale journey on the final code before the fix; deterministic test `customize-release-switch` (pointer moved ahead of its verification: 404 before, page after) and a loop of four openings across two deployed go-lives. The list retries a failed answer up to five times (pauses 4-20 s), then says "This list stopped changing by itself after the server did not answer. Reload the page to see the latest."; a line ready on Decisions is watched every 15 s (found by the sale: right after approving, Customize still read "Ready on Decisions" until the worker applied it). The journeys wait on Customize again.
- R5: 20 s for every step again; only Save draft on Customize passes `COMPILE_WAIT` (60 s): measured 8.1-25.0 s over every run here (over 20 s in seven sale runs), every other step at most 11.2 s. The worker's preparation (an OJ-5 wait, not a step) took 52.6-85.7 s in the final runs, once over 90 s: `PREPARE_WAIT` 180 s.
- R6: P1 a thrown fragment answers 500 with the fallback header (catch only; integration test); W2 sentence corrected in `from-blank-debts.ts` and both from-blank tests; C1 control `purchase-click-page-4xx`; a fast pick (`chooseFast`: typed and clicked without waiting, two products named Seal…, aborted searches allowed in that step only) in the purchase; shards 171-175 on the files' first lines.
- R7: every created record type named (three, then "and N more"), other changes counted: "Outgoing funds and Allocate funds: new record types and 7 more changes". R8: only the `<ul>` is replaced, focus returns to the same control of the same line, one sentence per changed line in a separate status line (the section is no live region), nothing fetched while hidden. R9: Decisions titles read after the listing committed, each in its own transaction, at most 16 per listing; the database listing (`staff_review_choices`, 0208) still holds its own share lock across its up-to-64 terms reads (needs a migration: Gaps). R10: renamed `purchase-click-retired-step-recorded`, with what it proves.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.23.5; digests on 22.22.2)

- Journeys, two at a time, seconds. Final head (`de180593c`; later commits touch tests, docs and a golden only): purchase 545, 572, 563; sale 579, 617, 616; second approver 198; from-blank purchase 580 and sale 609 (`5b4428122`). Three in a row before the last product change (one sentence, then the F4 read): second approver 187, 195, 194 (`b9c52ad1e`); from-blank purchase 559, 506, 590 and sale 551, 615, 751 (`6c9f89b2a`). Debts: clicks exactly the two hosting steps; from-blank as counted (writer 8, posted 4, stored id 1, chosen 4).
- Other PostgreSQL files on the final code: customize-release-switch 2/2 (446 s; 8 openings straddled the two switches, 48 in all, no 404), decisions-title-reads 1/1, staff-sole-owner-approval 2/2, staff-approver-raise 1/1, staff-review-recovery 1/1 (red before its fix).
- TBD_UNIT
- Architecture 387/399: the 12 reds need a real docker (10) or a non-root user (2: an "unwritable" lease is writable as root). Integration 462/468 on 22.23.5: the 4 reds are byte-for-byte tests, all green on Node 22.22.2 after the SECTION-BLOCKS golden was regenerated (diff: the OJ-4 icon line on 3 confirm pages, the list script on 7 pages). Contract (apps/web) 86/86; change-title 4/4, decisions-title-reads 1/1, list browser 1/1.
- TBD_STATIC
- Union proof (`merge-test-union.mjs`) for both merges: 0 missing, 0 extra, 0 doubled; 175 shards, each tagged file in one; ci.yml, package scripts, aggregates and run-matrix.sh the same set. `git diff --check origin/main HEAD` clean. No migration, so no schema snapshot.

## Controls (`BATCH-250B.expected-red.json`; re-pointed: OJ-5 `change-title-record-type-first`, OJ-4 R10)

Each run by `expected-red.mjs run` (mutant red, restored green): `customize-shown-during-switch` (F4 cause: 404 without the pinned read), `fragment-error-not-hidden` (P1), `request-list-retries` (R4), `decisions-title-lock-ends` (R9), `change-title-record-type-first` (R7, re-pointed), TBD_JOURNEY_CONTROLS. `purchase-click-retired-step-recorded` (R10) is renamed only, anchor unchanged, not re-run.

## Gaps (missing generic blocks, listed)

- "Inventory value" shows the quantity but no cost for stock received on an owner-built record type (Known value 0.00, the units "unvalued"); the stock value is checked in the database only.
- `staff_review_choices` keeps a share lock on the release pointer across its own terms reads (pre-existing, 0208); a migration would read each in a rolled-back block.
- The list's pause while the tab is hidden has no test.

## Test it yourself

1. Install PostgreSQL as the lane brief says, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/owner-clicks-purchase.test.ts` (about 9 minutes): `ok 1`, `books on screen` with On hand 5 and the trial balance, `slowest steps`, and `debts` with the two hosting steps.
2. Same for `owner-clicks-sale.test.ts` (10 minutes): the trial balance shows 2400 Accrued liabilities 25.00 credit.
3. `node --import tsx --test test/integration/review-request-list-browser.test.ts` (5 seconds): the list retries, keeps focus and then says it stopped.

## Decisions

- F4: the fallback is for showing Customize only; every write keeps the authoring read, so a save on a moving base is refused as before.
- R9 without a migration: the title reads leave the listing transaction; the listing's own lock is a listed gap.
- A line ready on Decisions is watched every 15 s; the driver allows only that list's own background fetch (GET, text/html) to be cut by a navigation (recorded, compared with the ERP log).
- The own-approval Live line keeps SOLE-OWNER-APPROVAL-1's sentence ("Approved by you, its author: ... nobody else checked it."); found by running staff-sole-owner-approval, which OWNER-JOURNEYS-5 had not run.
- R5: only Save draft gets 60 s; the worker's preparation wait is named `PREPARE_WAIT` 180 s (OJ-5 had 90 s; one sale run exceeded it).
- R10 renamed, not retired. Inventory value's cost is not asserted (gap). Merged BATCH-249 twice; its posting-rule type fix equals mine.
- Edits outside the topic, minimal: `app-server.ts` (the catch), `staff-identity.ts` (Decisions titles), `customization-service.ts` (one sentence), `staff-field-preview.ts` (page definition read).
