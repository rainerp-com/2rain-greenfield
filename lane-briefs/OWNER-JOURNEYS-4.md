You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/OWNER-JOURNEYS-4 from origin/packet/OWNER-JOURNEYS-3 (562a73cd3), then merge origin/claude/batch-246b. Never rebase, never force-push, never push main, no PR, no full CI dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: OWNER-JOURNEYS-4. TOPIC: a person really clicks through both cycles. Test, helper and evidence files; a product defect you find is fixed only if it is small and not in a Critical file, else it is listed exactly. Both reviews are at the end.
PART 1, finish OWNER-JOURNEYS-3 (its records and helpers, on your branch): B1 assertDebts refuses an expected name that is not on the debt list, with a unit case; B2 Issue is pressed on the page just opened, with its submitter; every older step that posts a test-built form with a test-computed token (product, location, payment entry, open balances, company-page setup) is reached and pressed on its served page. press refuses a disabled or hidden control, finds controls by visible label, and column headings are asserted so that debit and credit cannot be swapped. The Task review pages (Bill lines, Take entries from stock) are read and checked before they are confirmed. Also close the open follow-ups M1, M3 and M4 of OWNER-JOURNEYS-2's review (unreached service calls recorded or refused; the worker wait ends before the limit with the worker's output; clean-up order). Correct every sentence in the record that says more than the test does.
PART 2, the click-through: one new test per cycle (two new files, own shards). After the designs are live, one real browser page with scripts and styles ON, over HTTP to the running staff ERP, with the cookie the sign-in set, clicking by visible name only: no hidden ids, no hand-set headers, no request sent beside the browser. Follow the two screen lists in the review. The person reads each amount, account and quantity from the page before confirming, and the test asserts them from what is visible. At the end compare stock, ledger and documents with the exact amounts. Two ERP servers behind the test listener as in a real deployment: if the app needs sticky routing, say so in docs/operations and keep it in the test's proxy.
Fail the test on any browser console error or blocked resource.
PART 3, time: report seconds per phase. Reach the designs-live state the same way as the existing journeys (no seeding). If one test cannot finish within 20 minutes on a GitHub runner, say what takes the time; do not cut a check.
CLAIM: only when Part 2 is green may the record say "an owner completed the cycle in a browser". The remaining debts stay listed: the operator installs the company and invites the first owner; the fixture hosts staff drafting until STAFF-APPROVAL-MERGE-1 lands.
Controls: a wrong amount shown on a page, a missing posting, a hidden or disabled button, a swapped debit/credit heading, a step sent beside the browser.
Parallel lane UI-GAPS-1 changes the stock preview to show names instead of ids: read names where they exist and ids where they do not, through one helper.

===== REVIEW OF OWNER-JOURNEYS-3 =====
VERDICT: REVISE 562a73cd3

Independent read-only review of `origin/packet/OWNER-JOURNEYS-3` at `562a73cd3`, `git diff a68148b52..562a73cd3` (14 files, tests, helpers, evidence, record). Nothing was run. Paths are at `562a73cd3` unless a branch is named.

Short version: the work is real. The gateway is gone from both journeys, the previews are read from the served pages, no older test is weakened and the five controls are genuine. Two statements in the record are not true as written (B1, B2); both are fixed by a few lines of wording or one small assertion. Nothing else blocks.

## Blocking (false claims; smallest fix each)

**B1. "Test it yourself" step 4 is false.** The record (`docs/execution/packets/OWNER-JOURNEYS-3.md:48`) says: put `'serviceSendsOwnerCommand'` back into either `assertDebts([...])` list and the run fails. It passes. `assertDebts` compares `ledger.used()` with `FROM_BLANK_DEBTS.filter((debt) => expected.includes(debt))` (`test/helpers/from-blank-debts.ts:94-102`); the name was removed from `FROM_BLANK_DEBTS` (`:13-17`), so an extra expected name is dropped silently. Only `tsc` objects (the type), and the step runs `node --import tsx --test`, which does not type-check. The owner would wait 9 minutes and see green.
Fix (either): (a) in `assertDebts`, add `assert.deepEqual(expected.filter((d) => !(FROM_BLANK_DEBTS as readonly string[]).includes(d)), [], 'expected a debt that is not on the list')`; or (b) reword step 4 to the real control: change `'page'` to `'form'` at `test/postgres/from-blank-sale.test.ts:280` and the run fails with "a retired from-blank shortcut was used: serviceSendsOwnerCommand". (a) is better: it also makes the scoreboard strict.

**B2. Claim 1 (record line 24) and this packet's own Issue wording overstate how the steps are driven.** The claim: every business step is one where "Chromium (scripts off) parses the page the ERP sent and serializes the pressed form with its submitter". True for parties, the four documents with lines, Open, Mark ready, Receive stock, the two Tasks, Take from stock and the invoice date. Not true for:
- **Every Issue (bill, payment, invoice, receipt), written by this packet.** The record's table row says "Record page Issue > preview page", and the new comment says the owner "reaches it from its list, presses Issue" (`test/helpers/from-blank-journey.ts:88-90`). The code navigates (`pages.record`, `:101`) and then throws that page away: `checkStaffPostingReview` opens its own URL built from surface id, record id and company id (`test/helpers/staff-payment-form.ts:134-141`) and sends `new FormData(form)` with no submitter (`:100-111,170`). Two unrelated page loads; the Issue button on the page the owner reached is never pressed.
- Older, unchanged, but inside "every business step": the product "Seal kit" (`createMaterial`, `test/helpers/staff-preview-client.ts:104-142`, called at `from-blank-sale.test.ts:172` and `staff-stored-receipt.ts:41`: URL built from a surface id, form cut out by regex, CSRF token computed by the test, `:116`); the first location (`:149-190`); payment entry and "Show open balances" (`staff-payment-form.ts:22-25,421-428`); books start, chart, stock accounts and retiring an account (`staff-books-form.ts:91-96,127-172`: constructed URL, regex, no browser).
All of these are still signed-in requests answered by the deployed ERP, so `serviceSendsOwnerCommand` is honestly retired and the scoreboard is right. The sentences are what is wrong.
Fix (either): reword claim 1, the table row, `from-blank-journey.ts:88-90` and the two test headers (`from-blank-purchase.test.ts:36-39`, `from-blank-sale.test.ts:34-37`) to say which steps go through the page driver and which are "signed-in form posts the test assembles"; or make it true for Issue: in `issueThroughForm`, press Issue with `pages.command(ns + 'operation.' + type + '_action_issue')` on the page `pages.record` just opened (it already returns `preview`, `confirm`, `retry`). The product could move to `pages.createRecord` the same way; I did not check its sidebar label.

## 1. Is every business step a signed-in request built from the served page?

I found no gateway, service call, SQL write or fixture seed in either journey's business steps. I grepped the helpers the two tests import, and `actual-receipt-books.ts`, for `INSERT`/`UPDATE`/`DELETE`, `north_star_internal.`, `.invoke(` and gateways: the writes that exist sit in functions or branches the from-blank path does not take (`actual-receipt-books.ts:65-79` runs only without the owner's accounts; `staff-stored-receipt.ts:100-104` takes the owner's setup), or behind `if (f.debts)` (`staff-planning-session.ts:184-188`), or behind `staffDocumentGateway`, which records the retired debt and fails (`staff-document-stock.ts:37`). The blank fixture skips the seeded location (`staff-browser-fixture.ts:261-263`). Not read in full: see the end. In `'page'` mode `staffAppliedReceipt` never builds `commands` (`staff-applied-receipt.ts:48-51`); the later correction that still uses the gateway (`:484-487`) is not called by the sale.

Remaining shortcuts. Only the last three in the debt list; the rest are unnamed (most are older than this packet):

| # | Shortcut | Where | Named? |
|---|---|---|---|
| 1 | Product and location forms: constructed URL, regex, test-computed CSRF | `staff-preview-client.ts:104-190` | no |
| 2 | The four designs: hand-assembled Builder fields (`previewLabel`, `chargeTarget`, …), test-computed CSRF, option ids taken from the live definition (`from-blank-purchase.test.ts:101-121`), nothing checks the Builder page offers those controls | `staff-customer-credit.ts:7-25`, `staff-fresh-inflow.ts:58-110`, both tests | no (only the draft writer is) |
| 3 | Reviewer approval is found by a SQL read of the release terms (`north_star_internal.staff_release_terms`) that feeds `review.approve` | `staff-customer-credit.ts:89-109`, `staff-fresh-inflow.ts:117-125` | no |
| 4 | Issue, payment entry, open balances, books tasks: URL built from ids, not reached by a link | B2 above | no |
| 5 | Line ids read from storage choose the link button (`select:<key>:<id>`); the offered label is never read | `from-blank-journey.ts:181-199`, `staff-record-pages.ts:283-301` | record Decisions only |
| 6 | Every button is found by hidden id (`operationId`, `compositionAction`, `taskStage`), every field by field id, every list row by `record=<id>`. No visible label of a button or field is asserted ("Receive stock", "Take from stock", "Bill lines" appear only in comments) | `staff-record-pages.ts:201-204,220,353-364,459-475` | no |
| 7 | `press` never checks the button is enabled or visible; a disabled submitter still "submits" (FormData just omits it). The older helper does check (`staff-payment-form.ts:157-160`) | `staff-record-pages.ts:107-157` | no |
| 8 | The stock action's name and the account codes typed on the company task are read from storage first | `staff-stock-setup.ts:11-53,101`, `builder-stock-books.ts:108-148`, `staff-stored-receipt.ts:75-87` | no (the page is asserted to offer the name) |
| 9 | Requests are steered to one of the two test listeners by burning `/` requests | `staff-record-pages.ts:50-66` | record Decisions |
| 10 | The page after "Save draft" (303) is never opened; the saved record page a person lands on is not rendered | `staff-record-pages.ts:345-350,509-514` | no |
| 11 | Operator installs tenant and company; operator invites first owner; fixture hosts the draft writer | `staff-browser-fixture.ts:236,361,458` | yes, the three debts |

Smallest fixes worth doing now: 6 and 7 (in `press`, assert `submitter` `isEnabled()`; let `command`/`task` take the visible label and assert it), 5 (pick the one offered button whose text contains the search words; then `linesOf` is only a read).

## 2. Do the preview checks read what a person sees?

Yes, all seven previews come from the served HTML (`staff-record-pages.ts:379-410`, `staff-payment-form.ts:185-203`) and the confirm is the same page's unchanged form.

| Preview | What is pinned | Would catch |
|---|---|---|
| Purchase receipt | whole row: 5, EA, CAD 4, CAD 20.00 (`staff-stored-receipt.ts:294-311`) | amount, quantity, cost: yes. Account: no (page shows none) |
| Sale receipt | whole row: 10, CAD 2.5, CAD 25.00 (`staff-supply-for-sale.ts:129-146`); summary not read | amount, quantity: yes |
| Shipment | whole row: 6, CAD -15.00 (`from-blank-sale.test.ts:237-252`) | yes |
| Supplier bill, supplier payment | whole summary and rows with account code and name (`from-blank-purchase.test.ts:189-206,242-253`) | amount and account: yes |
| Customer invoice, customer receipt | summary prefix; rows with the account column dropped and sorted (`staff-issued-invoice.ts:389-395`, `staff-applied-receipt.ts:127-136`) | amount: yes. Wrong account: not on the preview; the stored legs are compared with the setup accounts afterwards (`staff-applied-receipt.ts:341-362`) |

A missing posting fails every time: stock movements, journal by role and document balances are read after each confirm (`from-blank-purchase.test.ts:93-97,209-213,255-265`; `from-blank-sale.test.ts:255-263,282-293`).

Gaps (none blocks):
- M1. Column headings are never asserted (`columns` is read at `staff-record-pages.ts:400` and unused; the Issue reader does not read `thead` at all). Debit and credit are told apart only by position. Fix: assert `columns` once per preview.
- M2. Sale invoice and receipt: the page's account column is dropped before comparing, so a wrong account name shown to the person passes; the posted account is still checked from storage (`staff-applied-receipt.ts:341-362`). Pin the full rows as the purchase does.
- M3. The Task review pages ("Bill lines", "Take entries from stock") are pressed blind: `task` clicks the last prepare/apply/confirm button up to four times and reads nothing (`staff-record-pages.ts:457-483`). What they show is unchecked; the result is checked from storage.
- L1. The refusal of a second "Bill lines" accepts any `OPERATION_UNAVAILABLE` (`staff-issued-invoice.ts:354-360`); the old check required "Nothing new to bill". The record says so and files the product finding.
- L2. The invoice Issue is no longer sent twice in the sale journey (old `staffIssuedInvoice:257`); `issueThroughForm` drops the `retry` it is handed (`from-blank-journey.ts:122`). One line: `await (await confirm()).retry()`.
- L3. The second "Bill lines" used to be the same command sent twice returning the same result (old `staffIssuedInvoice:177-179`); on pages it is a new Task that is refused. The replay of one Task confirm is not exercised.
- L4. `step` confirms Open and Mark ready without reading the confirmation page (`staff-record-pages.ts:448-451`). No amounts there, so low.
- L5. `otherPartyDocument: payment` (`staff-applied-receipt.ts:256`) repeats the probe already made at `staff-payment-form.ts:524`; it is not another party's document.

Product finding the tests now pin as correct: the stock preview shows raw record ids for Item, Location and Cost object (`packages/postgres-provider/src/document-stock-executor.ts:287-292`; expected at `from-blank-sale.test.ts:241-245`). An owner confirming "Receive stock" sees three UUIDs and "0/1". Not filed in the record. File it.

## 3. Debts

Honest. `serviceSendsOwnerCommand` is really gone from both journeys and a journey that reaches `staffDocumentGateway` fails (`from-blank-debts.ts:76-81`). The three remaining debts are named and asserted exactly. No new debt was added without a name. Limits to state: the ledger fences one helper (`staff-document-stock.ts:37`), not "anything behind the page", so rows 1-10 above are held by review, not by the scoreboard; and B1 means an expected-but-unused name is not noticed.

## 4. Shared helpers and controls

No older test is weakened. Every new path is opt-in (`pages?` argument, `'page'` mode, a function argument to `checkStaffPostingReview`); the object and `'void'` branches are byte-for-byte the old checks (`staff-payment-form.ts:204-222`); `'service'` and `'form'` in `staffAppliedReceipt` keep the gateway preview and the 33.07 gateway probe (`:137-147,268-272`); `storePostedReceipt` and `publishSupplyForSale` only had blocks moved into named functions; `transport` only adds `location`. `staffIssuedInvoice` is unchanged.

Controls, all genuine by reading:
- `sale-preview-read-from-page`: drops the first cell in the renderer (`apps/web/src/surface-runtime.ts:7137`, one match); the test fails on the first stock preview. Limit: nothing mutates the Issue reader (`staff-payment-form.ts:185-203`); the purchase's exact rows cover it in practice.
- `sale-preview-behind-page`, and the re-pointed `purchase-hidden-owner-command`: both fail at the debt ledger before any request is sent (the re-pointed one passes handle `''`, which is never used). They prove that helper is fenced. The re-point is fair: the old target line is no longer reached.
- `purchase-receipt-wrong-cost`: `unit_cost: '4',` with ten spaces matches only `staff-stored-receipt.ts:272` (the other, `:167`, has six). Genuine.
- `sale-shipment-missing-posting`: genuine.

## 5. What separates this from a person clicking through

The test does not click. Chromium is given the HTML as a string (`setContent`), all network is aborted, scripts and CSS are off; Playwright fills inputs and computes the form data; a Node HTTPS client sends it with a session cookie, `Origin` and `Sec-Fetch-Site` header the test sets by hand (`staff-preview-client.ts:60-66`). So it cannot see:
- anything script does (the editor's script, a submit handler, a script error that blocks Save);
- anything CSS does (a hidden, covered or off-screen button), or a disabled button (row 7);
- the browser's own cookie, CSP, redirect and header behaviour (the `__Host-` cookie, real `Sec-Fetch-*`, a 303 the browser follows);
- a wrong or missing label, since nothing is found by label (row 6);
- whether a person can find the Issue, payment, product or setup pages at all (rows 1, 4);
- two servers without sticky routing: a Task or confirmation started on one fails on the other (row 9);
- the record page after Save (row 10), and names instead of UUIDs on previews.

Smallest real click-through for "2 of 2 cycles done by an owner": one Playwright run per cycle, scripts and CSS on, real navigation, real clicks by visible name, starting after the designs are live. The designs stay as they are and stay a stated gap.
- Purchase: books start and chart, and "Set up stock accounting" on the company page; New product; New supplier; New request with one line, Open; New arrival with one line, Mark ready; Receive stock, read the preview, Confirm; New supplier bill with its line, Issue, Confirm; retire the second cash account; New outgoing payment, Issue, Confirm; Show open balances, Review, Confirm.
- Sale: the same setup, product, supplier, request, arrival and Receive stock (10 units); then New customer; New order with one line, Open; Take entries from stock, Open entries slip; enable the sale stock action on the company page; Take from stock, read the preview, Confirm; Bill lines; open the invoice, Edit date, Issue, Confirm; New receipt, Issue, Confirm; Show open balances, Review, Confirm.
About 12 screens for the purchase and 16 for the sale. If the company-page setup steps are left as assembled posts, say so in the claim. Each amount is read from the visible page; the storage checks stay. Until that exists the honest sentence is: "both cycles are completed through the ERP's own served pages by signed-in form posts; not yet clicked in a browser."

## 6. The 470 s limit

Measured alone 456 s (sale) and 431 s (purchase); 553 s and 521 s side by side, which is already over. Sign-in and the four designs are 413 s and 400 s; the page steps are 36 s and 28 s. So only the designs matter. I could not find where 470 s is enforced (not in `run-postgres-suite.ts`, `postgres-suites.ts` or `package.json` by grep); `combined-business-world.ts:16` refers to it.

Best honest cut: publish the four designs as one reviewed set, one approval, one go-live. Release verification is about 80% of each publish (PUBLISH-SPEED-1 record), so four publishes become roughly one. My estimate, not measured: 200-250 s saved per journey. Conditions, or it becomes a new shortcut:
- PUBLISH-SET-1 is in neither this branch nor `claude/batch-246b`; it must land first.
- The owner must be able to submit the set from the Builder page the journey already uses. On `origin/packet/PUBLISH-SET-1` sets are built in `customize-screen.ts`; I did not verify the staff Builder's `preview*` form can hold four members. A set sent by CLI or import is not an owner step.
- Later members reference earlier ones (the receipt names the customer bill; the supplier bill names the delivery lines, today read from the live definition at `from-blank-purchase.test.ts:101-105`). Needs a set whose members can name each other.
- `assertReviewerApprovals(…, 4)` becomes 1 and the header comment ("each approved by an invited second person") becomes "approved once". That is a change of claim, stated, not a weakened check.
Fallback: if the limit really is per test (I did not find where it is applied), make each file two tests on one shared fixture (designs, then the cycle). Nothing is seeded and no check changes, but the file's wall time is the same, so the shard estimate must rise. Check how the limit is applied before relying on this. Reusing one Chromium and a cheaper `aim()` saves a few seconds only. Do not raise the limit and do not seed designs.

## 7. Merge hazards with `origin/claude/batch-246b` (816ec676e)

Merge base is `a68148b52`; no file is changed on both sides, so the merge is textually clean. Semantic hazards:
1. `CI tier: pending full` (record line 4) is allowed only on a `packet/*` branch (`scripts/check-record-ci-tier.mjs` on the batch, line 95); on the batch branch it needs the run URL.
2. The batch changes the Take-from-stock summary when the design records cost on the record (`document-stock-executor.ts:246-268` on the batch). The sale asserts `/Debit cost of sales and credit inventory/` (`from-blank-sale.test.ts:232-235`). On the batch `costObjectLink` is set only from an explicit choice on the Customize screen (`apps/web/src/customize-screen.ts:2625,4849`) and I found no default in the Builder's `demandAndTakeWithCost` path, so the sale should still match; confirm on the merged tree.
3. Timing: every figure in the record is void on the merged tree (new migrations 0200-0202, the release read as a directory, PUBLISH-SPEED-1). Shards 113 and 114 still carry estimates 440 s and 460 s; the sale measured 456 s. Re-measure both on the batch before trusting the 470 s margin.
4. The batch fences `review.activations` as two retired debts (`staff-browser-fixture.ts` M1). No helper the journeys reach calls it; they wait for the worker process. No conflict expected.
5. Expected-red names: the four new names do not exist on the batch; `purchase-hidden-owner-command` exists once and this branch edits that entry in place. No collision. The control anchor in `surface-runtime.ts` is unchanged on the batch (one match).
6. The purchase pins `Total CAD 20.00. Account map 0.` and the account names exactly (`from-blank-purchase.test.ts:193-202,246-249`). The "Account map" sentence is unchanged on the batch (`open-item-capability-executor.ts:1506`); I did not diff the `canada-v2` chart names.
7. The driver finds a command by "one form in `main` with this operationId". The batch adds panels to record pages (`component-registry.ts`, margin tables); any second form with the same operation id would fail `commandForm` loudly, not silently.

## What I did not check

- Nothing was run: no test, no control, no CI. Gate results are the record's.
- `inviteNamedReviewer`, `ownerRetiresAccount`, `stockList`, `grantStock`, `staffStartBooks` in `'form'` mode: not read line by line (grep for writes only).
- `actual-receipt-books.ts` `check` (purchase, after the receipt): it calls the internal reconcile and holds tamper `UPDATE`s (`:97-99,212-362`); I did not confirm each is rolled back or which run in the from-blank path. Unchanged by this packet.
- `staff-browser-fixture.ts` beyond the `blank` lines: not read for other seeds.
- `document-editor.ts` and the record-page renderer in production: not read; I did not confirm the buttons carry the labels the record names.
- Whether the staff Builder can submit a multi-member set (question 6).
- Where the 470 s limit is enforced.
- The batch's full effect on these pages; only the files named above.

## Owner rulings

1. May the program say "2 of 2 cycles done by an owner" before a real click-through exists? Recommendation: no; use the sentence at the end of section 5, and charter the click-through in section 5.
2. Publish the four designs as one reviewed set (one approval instead of four) to get under the time limit? Recommendation: yes, after PUBLISH-SET-1 lands and only if the set is submitted from the Builder page.
3. Stock previews show record ids instead of names: fix now or before first customer? Recommendation: file now, fix with the next stock packet.
4. Two servers need sticky routing for Tasks and confirmations: accept as a deployment requirement or fix? Recommendation: write it into the deployment notes now; decide at hardening week.


===== REVIEW OF OWNER-JOURNEYS-2 =====
VERDICT: ACCEPT a68148b523b9aa105aa0021af244a763a788a52e

# OWNER-JOURNEYS-2 — independent review

Reviewed `git diff b8c587ad3..origin/packet/OWNER-JOURNEYS-2` (tip a68148b52, as expected), AGENTS.md (sections 2 and 4 to 6), the record and the lane brief. Read-only: nothing was run. All paths below are at the tip.

Method: built the set of helpers both journeys reach (29 helper files from the two tests' imports, transitively) and searched it for SQL writes, in-process gateway and service calls, identity service calls, fixture review methods, verifier/apply/provision calls, seat revokes and grants, then read every hit that lies on the path the journeys actually take.

## Answer in one paragraph

The seven retirements are real. In both journeys no test code activates a release, applies a decision, runs the storage worker, makes the reviewer eligible, seeds a location, fabricates a reviewer or writes a grant; I found no committed SQL write on the path either journey takes: the many `INSERT`/`UPDATE` and writing-function hits in the reach set are in branches the journeys do not enter (`probes`, `!selected`, `!ownerSetup`, older sessions), with one exception that is always rolled back (the tamper probe in the purchase receipt check, list item 10). The scoreboard of four is exact for *service and operator steps*. It is not a list of "everything a person could not do in the browser": several test conveniences sit outside it (list below). None of them performs or enables an owner step behind the owner's back, so I accept; the findings are about fragility, naming and unguarded doors. The in-process identity calls (`f.identity.choices`, `f.identity.review`) do not change that: the first is a read, the second is a probe that must be refused, both use the person's own session, and the record discloses them under Decisions.

## Findings

### Medium

M1. Two retired shortcuts and the new debt can still be reached without being recorded — `test/helpers/staff-browser-fixture.ts:507` (`review.activations`), `:561` (`review.draft`), `:562-563` (`review.draftByAi`).
`review.activations()` is an in-process `runStaffWorkerPass`: it applies passkey decisions and makes approved designs live, which is exactly the retired `serviceAppliesReviewerDecision` + `serviceActivatesApprovedRelease`, yet it records nothing. `review.draft` and `review.draftByAi` call the hosted writer directly, bypassing the `hosted` wrapper at `:457`. Neither journey reaches them today (grep: no caller in the reach set). Record claim 4 ("a retired shortcut reached in a from-blank journey fails") is false as written for `review.activations`, and the control `sale-hidden-draft-writer` only guards line 458. Not a reason to hold this tip, because nothing uses the door; fix it in the integration batch so the claim becomes true.
Smallest fix: wrap `activations` in `serviceAppliesReviewerDecision(debts, () => serviceActivatesApprovedRelease(debts, …))`, and `draft`/`draftByAi` in `hosted(…)`. Three lines; older tests pass no ledger so nothing changes for them.

M2. The journey spends about 29 of the 30 identity requests allowed per source in 15 minutes — `apps/api/src/staff-identity-http.ts:437-449`, used by `test/helpers/staff-passkey-review.ts:204-342` and `staff-browser-sign-in.ts:42-63`.
Counted routes are `/begin /finish /review /choices /company-roles /receipt`. Two enrolments (4) + two sign-ins (4) + the owner's passkey-confirmed invitation (`/begin`, `/finish` = 2, read from the page script at `:171-175`; not run) + the owner naming the reviewer (`/review`, `/begin`, `/finish` = 3) + four designs × (`/choices`, `/review`, `/begin`, `/finish` = 16) = 29; at least 27 if the invitation is not counted. One to three spare. One more design, one retried click, or one extra page check turns into a 403 (the lane hit exactly this and moved its checks off HTTP, record "Decisions"). This is also a product observation worth a follow-up: an owner and reviewer behind one office address publishing five designs in a quarter hour are refused.
Smallest fix: none needed to land; add a comment with the count at `staff-passkey-review.ts:270` so the next edit sees the ceiling, and raise the product question separately (do not relax the limit in this packet).

M3. Timeouts that hide a hang — `test/helpers/staff-worker-process.ts:61` (300 s deadline), `:49-52` (`stop()` waits for exit with no limit), `test/helpers/staff-preview-client.ts:49` (HTTPS request with no timeout), and neither test passes its own `timeout`.
The `until` deadline is 300 s. A wait that starts later than 170 s into the test is cut by the 470 s test limit first, so the helpful message with the worker's output never prints. At about 80 s a design, that covers the third and fourth designs in both journeys and probably the second. The helper also asserts the *supervisor* is alive, and the supervisor restarts a crashing worker forever (`apps/api/src/staff-services.ts:89-106`), so a worker that crashes on start looks like a silent wait.
Smallest fix: deadline 90 s (a design goes live in a few seconds at a 1 s interval); in `stop()`, `SIGKILL` after 10 s; add `STAFF_SERVICE_EXITED` in the tail as an immediate failure inside `until`.

M4. Cleanup order can leave the worker running — `test/helpers/staff-browser-fixture.ts:701` with `staff-worker-process.ts:53`.
`onClose` appends the worker stop and the browser close *after* the pools, writer and publisher closes, and the loop has no per-step guard. If any earlier close throws, or the test is cut at its limit, the `staff services` supervisor and its child stay alive with piped output and can keep the test file's process open until the job limit. Smallest fix: `try/finally` around each close in the loop (or stop the worker first).

### Low

L1. `serviceSendsOwnerCommand` is one name over many steps, some of them money postings; the record's wording undersells it — `docs/execution/packets/OWNER-JOURNEYS-2.md:18,23`. The table says "line records, stock take and issue, invoice generation and the receipt's stock posting". Not named: issuing the customer invoice (the CAD 33.06 revenue posting, `staff-issued-invoice.ts:187-213`), the invoice date update (`:180-186`), mark-ready and open actions, the human confirmation that the test mints for itself (`issueConfirmationGrant`, `prepareIssueConfirmation`), replays, and the over-allocation probe (`staff-applied-receipt.ts:256`). The follow-up line names the helpers, so nothing is hidden from a reader who opens them. Smallest fix: replace the table cell with the full list in the section below.

L2. The reviewer's Staff ID is read by SQL and typed into the owner's "Target IDs" box — `test/helpers/staff-passkey-review.ts:219-226,285`. The product shows it ("Staff ID …", `staff-identity-http.ts:279-281`) on the person's own identity page, so the path exists, but the test does not prove an owner can learn it. Smallest fix: read it from the reviewer's page text and assert it equals the SQL value.

L3. The self-review refusal is exercised by calling the identity service object in-process with the owner's cookie (`staff-passkey-review.ts:308-316`), not in the owner's browser, and only on the first design. The control is genuine (0092 anchor exists once; mutation removes both the maker and author bars). Fine as a check; say "at the identity service" in claim 5.

L4. No control shows that the worker process, and nothing else, makes a design live. The reasoning holds by reading (no in-process call; eligibility is `null` before and `true` only after the worker), but the record's "Test it yourself" step 3 proves the scoreboard, not the worker. Follow-up, not a blocker.

L5. The two re-pointed FROM-BLANK-JOURNEYS-1 controls are genuine but their names now describe something else: `purchase-hidden-reviewer-eligibility` hides the first-owner invitation; `sale-hidden-first-location` hides the tenant install (`test/evidence/from-blank-journeys-1.expected-red.json:6,24`). The claims text says so. Rename at integration if names may change.

L6. Stale wording: `staff-planning-session.ts:44` ("with no operator or service step") and `from-blank-journey.ts:15-17` ("Nothing here writes") overstate; the hosted writer and the gateway (which mints confirmation grants) are both in play. Suite headers still say 440 s and 460 s; the lane measured 373 s and 386 s.

L7. `staffRoleHolderLosses` (`staff-browser-fixture.ts:502,668`) is a third installer-service method handed to the ERP listener that production's `staff erp` does not have. It serves staff-role drafts only and neither journey uses it. Mention it in the `fixtureHostsStaffDraftWriter` comment.

## Point by point

1. **Seven retirements.** All gone from both journeys and every helper on their path.
   - `fixtureSeedsFirstLocation`: `blank: true` skips the seed (`staff-browser-fixture.ts:263`); `ownerOnlySession` asserts no location (`staff-planning-session.ts:53`); the owner posts the rendered Location form (`staff-preview-client.ts:143-185`, record id, operation and key taken from the page).
   - `operatorMakesReviewerEligible`: the owner picks "Name design reviewer · appoint" on `/decisions` in Chromium and confirms by passkey (`staff-passkey-review.ts:284-298`).
   - `serviceAppliesReviewerDecision`, `serviceActivatesApprovedRelease`, `serviceMaterializesApprovedStorage`: a spawned `staff services` with `STAFF_SERVICES=worker` (`staff-worker-process.ts:18-38`), the production entry (`apps/api/src/staff-main.ts:30,138-268`). The test only polls stored facts. `review.activate` is skipped via `decision.live` (`staff-customer-credit.ts:116`, `staff-fresh-inflow.ts:127`) and would fail the ledger if reached.
   - `fixtureFabricatesReviewer`: not reached; would fail.
   - `operatorGrantsPublishedPermission`: `planGrant` is read-only when a ledger is present and fails if the seat lacks the permission (`staff-planning-session.ts:181-188`); the two `unseatOwner` calls are now behind `probes` (`staff-fresh-inflow.ts:180-187`).
   - Worker settings: the publishing login is the `postgres` login the installer also used, which is what `docs/operations/staff-signin.md:52` prescribes ("as privileged as the installer"); derived logins fall back to no-password trust authentication (documented); interval 1 s is the documented minimum (default 30 s). No test-only flag. The whole test environment is passed through, minus other database URLs (stripped by the supervisor).
2. **Scoreboard.** Complete for operator and service steps; see the list.
3. **Separate people.** Real: two browser contexts, each with its own virtual authenticator (`staff-browser-sign-in.ts:27-40`, `staff-passkey-review.ts:213-217`), principals asserted different (`:262`), each approval tied to the reviewer's proof (`:320-331`), read back independently for all four designs (`:347-380`), author refused (L3).
4. **Waits and assertions.** Strong: exact ledger net by role after receipt, bill, payment and application; documents settled at 0; exact journals and stock reconciliation; stock list 0/6/10 then 0/0/4; served release equals the reviewed candidate after each approval. Nothing skipped beyond what FROM-BLANK-JOURNEYS-1 already disclosed (refusal probes) and the competing second proof (disclosed). Older tests: `live` is only ever set by the new reviewer helper, `planGrant` is unchanged without a ledger, the unseat still runs when `probes` is true (every older caller), `DebtLedger` has no other user. Nothing weakened.
5. **Controls.** All six are real mutations of a line that exists exactly once and each reds on the scoreboard or refusal message. See L4, L5.
6. **Time.** 373 s and 386 s in the lane's sandbox (down from 435 s and 453 s at FROM-BLANK-JOURNEYS-1). 470 s is reached by a runner 1.22 to 1.26 times slower; the repository's own notes say runners vary up to 1.7 times and fix-245 records a 372 s shard timing out at 470 s. So a slow hosted runner can still red these, as before this packet; the packet made it better, not worse. Each file is alone in its shard (113, 114). New variance: a worker pass every second for the whole journey competes with the owner's requests; two extra process starts.

## The complete list: what the tests do that a person could not do in the browser

**Covered by the four entries**

- `operatorInstallsTenantWithCompany`: creates the database, runs migrations, installs the tenant, its company and the owner seat with every installed permission (`staff-browser-fixture.ts:236-248`).
- `operatorInvitesFirstOwner`: `bootstrapStaff` on the installer login issues the first invitation (`:361-366`).
- `fixtureHostsStaffDraftWriter`: the test opens the installer-owned customization service and hands Save and Send for review to the ERP listener (`:431-466, 564-567`). Used by all four designs in each journey.
- `serviceSendsOwnerCommand` (one gateway built in the test on the ERP's own database logins under the owner's session, `staff-document-stock.ts:32-84`). Everything it hides:
  - Purchase: create supplier; create source request and its line; open it; create the receipt and its line; mark it ready; read the receive preview and post the receipt with a confirmation the test obtained (stock in, CAD 20); create the supplier bill and its line; read the expected issue preview for the bill and for the payment (the issue itself goes through the form).
  - Sale: create supplier, source request and line, open, receipt and line, mark ready, receive preview and posting (replayed once to prove one posting); create customer, order and line; open the order; stock take; issue preview and the stock issue with a test-obtained confirmation (cost of sales CAD 15); generate the invoice (replayed, and refused a second time); set its date; issue preview and **issue of the customer invoice** (revenue CAD 33.06, replayed); expected preview for the receipt; an over-allocation attempt of 33.07 that must be refused.
  - In all of these the "human confirmation" is minted by the test, and the request claims the UI channel.

**Not covered by any entry (none performs an owner step out of sight)**

1. After the Chromium sign-in, every owner ERP step is a scripted HTTPS request carrying the owner's session cookie lifted from the browser, with `Origin` and `Sec-Fetch-Site` set by hand and the anti-forgery value computed by the server's own function (`staff-preview-client.ts:40-86`, `csrf(handle)`). Forms are rebuilt from the served page, not clicked. This meets the brief's bar ("signed-in HTTP") but does not prove each control is visible and clickable. Only sign-in, the invitation, naming the reviewer and the reviewer's four confirmations are real clicks.
2. The ERP and identity servers run inside the test process (two ERP instances alternated per request, test-made TLS certificate and rate key); only the worker is the deployed process.
3. The worker is started by the test with the installer's database login and a 1 s interval. Starting it is the hosting company's job and is not in `HOSTING_COMPANY_STEPS`.
4. Identity service called in-process with lifted cookies: the reviewer's pending list five times and the owner's refused self-review once (`staff-passkey-review.ts:279,309,336`). These skip HTTP and the request allowance (M2).
5. The reviewer's Staff ID comes from SQL (L2).
6. The enrolment link is carried from the owner's page to the reviewer's browser by the test (stands for the attended hand-over).
7. Passkeys are virtual authenticators that approve automatically.
8. Read-only SQL on the superuser connection for every assertion, including internal functions (`staff_release_terms`, `stock_books_reconcile`, the stock choice previews in a rolled-back transaction), and the stock action's display name and account codes that are then typed into forms.
9. `staffRoleHolderLosses` handed to the ERP listener (L7; unused here).
10. Purchase only: after the receipt, the check opens a superuser transaction, disables the immutability trigger on `platform.stock_clearing_entitlements`, alters the entitlement twice to prove reconciliation notices, and always rolls back (`actual-receipt-books.ts:204-235`, `scoped(…, true)`). Nothing is committed; while it runs it holds a table lock the worker's passes may wait on.
11. `session.active()` enters the ERP runtime login in-process under the owner's session to read which release is served (`staff-planning-session.ts:118-126`). Read only.

## Follow-ups

1. M1, M3, M4 as a small test-only fix packet (about 20 lines).
2. Product question from M2: the 30-per-15-minutes allowance is shared by everyone behind one address.
3. Retire `serviceSendsOwnerCommand` step by step using the list above; the money postings (receipt, stock issue, customer invoice issue) first.
4. A control that the worker alone makes designs live (L4), and a browser-clicked variant of at least one owner form (list item 1).
5. Update the suite header estimates after the first hosted run.

## Not checked

- Nothing was executed: no test, control, typecheck or lint. Every timing and every "red on its stated message" is the lane's.
- Hosted runner timings for either file (none exist for this tip).
- Where the 470 s per-test limit is enforced. I found it only described (`test/helpers/combined-business-world.ts:16`); neither test passes a `timeout` and `run-postgres-suite.ts` sets none. Taken as given; M3's reasoning depends on it.
- The exact identity request count (M2) and whether the limit refuses the 30th or the 31st request; counted by reading the page scripts.
- Whether every field the scripted Builder and payment requests send is rendered as a control on the page.
- The other PostgreSQL files that share the edited helpers beyond the two the lane ran (`staff-receipt-payable`, `staff-deposit-settlement`); checked by reading only.
- Production code behind the worker (`staff-decisions.ts`, `staff-publisher.ts`) beyond its entry points; out of this packet's diff.
