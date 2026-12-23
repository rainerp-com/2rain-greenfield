# REPAIR-EDGES-1 — A record shows what was invoiced from it, a bill links back, and refusals say what to do

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51171528792
Branch `packet/REPAIR-EDGES-1` from `packet/BATCH-253`, then `claude/older-controls-254` merged. No migration , no permission, role, grant or limit changed, no dependency, no workflow dispatched.

## Start: what exists, what was missing, the slice
- **Gap 5** mostly closed on this base by TAKE-OFFER-1: the pages offer Take and Put back only at their steps. Missing: a press from an old page said only "Task unavailable", and a slip's own page offered a bare Take that could only be refused.
- **Gap 6** open. Every billed line already stores the record it came from (`open_item_supplied_lines.sources`, 0082 and 0159), and the reads by source and by invoice already exist for the ERP login. No page used them.
- **Gap 8** already closed on this base by STAFF-PICKERS-1 (sign-in: `spendByAddress`, `waitSentence`; the ERP button: `WAIT`). Nothing built here; checked again below.
- **Gap 12** open (one sentence). **Gap 2** is a permission ruling: written up below, nothing changed.
- **Slice:** read the stored link both ways through the person's own queries, for any record type with a margin panel and any owner-built bill or invoice. Customize and the AI drafter need nothing new.

## What was built
1. **Stock steps in words.** An old page's Take or Put back answers "Parts can be taken only while the Repair order is Parts used. Nothing was changed." The words go only to somebody who may do the action; everyone else keeps the general message. The bare Take on a slip's page is gone. The server's refusal is unchanged (`line-stock-step-words.ts` moved to `packages/runtime`, same text).
2. **Invoiced from this record**, inside *Profit and loss*: per currency Invoiced, In draft, Cost, and a link to each invoice. Before tax; only the lines raised from this record; voided invoices are left out. A billed line removed since, or a retired button, takes nothing off. If the person may not read the invoices, their lines or the record's lines, the panel says the amount is not shown, holds no number and says the same before anything is billed. The margin itself is unchanged, and the panel says these invoices are not in it.
3. **Raised from** on an owner-built bill or invoice: a link to each record it came from, or "A record you cannot open"; past 50 it says "And 30 more."
4. **Role preview:** "It must be approved on Decisions before it goes live: by another person who may approve changes, or by you if you are the owner and nobody else can." The send step no longer says "Ask another person".

## Review round 1 (REVISE), all four rulings done
- **B1 true, seen red on the old code:** lines of 45 and 120, invoice 165; without the 120 line the job said CAD 45.00, without both "Nothing is invoiced". The invoice lines are now found by the record in the stored billing key, not through its live lines, so a retired button counts too (note 5). It is reachable on the standard drafted type: a job may be billed as a draft, when its lines can still be removed. No lock was added.
- **No false denied rows** (note 2): rights are asked with `previewEligibility` before any read. **Raised from** (note 3): counts what it leaves out, four reads at a time. **Same words** (note 4): asked before anything is looked for.
- **Listed:** note 6 (an unreadable supplier bill from the record also withholds the invoice figure); a person who may read some invoice types, but not one that only a retired button or a child record's price rule billed to, reads "not shown" once it is billed.

## Gap 2: the seven reads of a costed take (owner's choice)
A take at average cost replays the item's whole cost history as the person confirming (`document-stock-cost-inputs.ts`, `stock-cost-inputs.json`), and shows them the cost ("CAD -7.50").
| Read asked | What it gives |
|---|---|
| inventory_movement | every quantity in and out, so the average itself |
| goods_receipt | whether a receipt is posted, and its order |
| goods_receipt_line | the unit cost and currency of what was received |
| purchase_order, purchase_order_line | which order line a receipt fills, to share extra charges |
| vendor_bill, vendor_bill_line | freight and other charges on supplier bills, spread over received goods |
- **A. Leave it.** Whoever takes parts can open purchase orders, supplier bills and receipts of the company and sees the cost.
- **B. One permission given by name, "Take stock at cost".** The server works out the cost; the person sees the slip and its cost, but no orders, bills or receipts.
- **C. As B, but without the cost.** The person confirms quantities and reads "cost recorded, not shown to you"; owners and bookkeepers see it on the job. Least is shown; somebody then confirms a posting whose amount they did not see.
- **D. No change to rights:** a storekeeper or the owner confirms the slip, the worker only asks for parts.

## The technician's part, run again on this base (clicked journey)
- **Finds the job in the list: yes** (Home, Jobs, Job 1). Customer and Location read "not shown to you".
- **Sees its lines: yes**, with quantity and charge; Product reads "not shown to you", so they cannot tell which part to fetch.
- **Takes a part: no.** *Take work lines from stock* is shown in the page but answers "Task unavailable". The owner prepares the slip; the technician then confirms it.
- **Missing block:** a role held in one company cannot read items, contacts and locations, because they are shared by every company. It is SHARED-LISTS-2 slices 3 and 4, the tick "Sees records shared by every company" on a role. That is more access, so it waits for the owner.

## Controls (`test/evidence/REPAIR-EDGES-1.expected-red.json`, each run red and restored here)
`invoiced-voided-counted`, `invoiced-withheld-as-nothing`, `invoiced-other-lines-counted`, `invoiced-draft-as-sent`, `invoiced-words-withheld-as-zero`, `invoiced-words-unanswered-cost-as-zero`. Round 1: `invoiced-removed-line-forgotten`, `invoiced-retired-button-forgotten`, `invoiced-denied-lines-read`, `invoiced-unreadable-lines-shown`, `invoiced-words-tell-billed`, `raised-from-cut-unsaid`.

## Gates
- PostgreSQL (sandbox 16, Chromium, Node 22.22.2): `record-invoiced` 1/1 (new), `line-stock-offer` 4/4, `owner-clicks-repair` 1/1 (748 s with other suites beside it; two new steps: the invoice links to the job, the job shows CAD 165.00 invoiced beside 7.50 cost). Neighbours: `take-quantity` 9/9, `approval-composes` 11/11, `stock-issue-cost-object` 10/10, `docgen-bill` 20/20, `staff-signin` 10/10.
- Red first: the new `line-stock-offer` checks failed on the base code (3 of 3 subtests). For item 2 the controls are the red; item 3 was already built, so there was no red to show.
- Older controls red and restored again over the code I touched: `take-offer-page-ignores-steps`, `take-offer-put-back-ignores-steps`, `wait-never-names-an-account`.
- Unit core 1033, 930 and 1128, all green; `surface-data-binding` 172/172; `surface-runtime-contract` with three unit files 133/133; architecture files that name the touched code 137 of 138 (`matrix lock and legacy-process waits` needs real docker, red in earlier lanes too).
- `tsc` 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; expected-red validate OK (5086 entries).
- **Review round 1:** `record-invoiced` 1/1 (the new checks red on the old code first), `line-stock-offer` 4/4, `owner-clicks-repair` 1/1, words and role terms 8/8. All 12 controls red and restored. Data-binding, dependency, seam and hygiene architecture files green but for the real-docker test named above. `tsc` 0, eslint and prettier clean, `regen-shared --check` current, expected-red validate OK (5092). Unit core and the other neighbours were not run again.
- **Not verified:** full CI, browser spec suites, the rest of the architecture and compiler suites, unit walkthroughs and compile-perf, PostgreSQL files not named here, OWNER-REPAIR-1's journey controls on the longer journey, the panel at a narrow width.

## Listed, not built
- A voided invoice no longer shows "Raised from" (its stored link is released). Credit notes are not taken off the invoiced figure; the page says so.
- Billing through a second record (approved time, a progress record) counts on that record, not on the one behind it. Supplier bills raised from a record are not in the figure.
- A state change between Review and Confirm of a Take still gives the general message. More than 50 invoices or 1000 lines reads as "not shown".
- One account's or passkey's own limit keeps the plain sign-in refusal on purpose: "wait" there would tell a stranger the account exists.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/record-invoiced.test.ts` (about a minute).
2. In the ERP: build a record type with *Record the cost of taken stock on each record* and a customer invoice. Bill a record: its page shows the amount *In draft*. Issue the invoice: it moves to *Invoiced*, beside *Cost*, and the invoice shows *Raised from* with a link back. Void it: the record says "Nothing is invoiced from this record."
3. Open a job in two tabs, close it in one, press Take in the other: it says which status Take needs.

## Decisions
- The figure stands beside the margin and is not added to it: posting revenue to the record is a change to the books, not a display.
- Edits in shared files, all small: `surface-composition.ts`, `surface-contract.ts`, `surface-runtime.ts`, `component-registry.ts`, both composition roots. `BILL-TAKEN-1` also edits four of them.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "REPAIR-EDGES-1", "base": "a970f63e3ff8cfeed98984dc830af63d17d9bdf6", "head": "3e4c1a27d61b271bdf3d9a0cd1af594fc23b8015", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/component-registry.ts", "apps/web/src/record-invoiced.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-contract.ts", "apps/web/src/surface-runtime.ts", "package.json", "packages/canonical-model/src/record-invoiced.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/line-stock-draft.ts", "packages/postgres-provider/src/line-stock-position-read.ts", "packages/postgres-provider/src/line-stock-step-words.ts", "packages/postgres-provider/src/record-invoiced-read.ts", "packages/runtime/src/line-stock-step-words.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/REPAIR-EDGES-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/postgres/line-stock-offer.test.ts", "test/postgres/owner-clicks-repair.test.ts", "test/postgres/record-invoiced.test.ts", "test/unit/record-invoiced-words.test.ts", "test/unit/staff-role-terms.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/record-invoiced-read.ts", "name": "recordInvoicedRead"}, {"path": "packages/postgres-provider/src/record-invoiced-read.ts", "name": "raisedFromRead"}, {"path": "apps/web/src/surface-composition.ts", "name": "stockStepRefusal"}, {"path": "apps/web/src/record-invoiced.ts", "name": "invoicedWords"}]}
```
