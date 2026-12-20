# OWNER-JOURNEYS-4 — An owner clicks through both cycles in a real browser

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Base `562a73cd3` (origin/packet/OWNER-JOURNEYS-3) merged with `816ec676e` (origin/claude/batch-246b). Branch `packet/OWNER-JOURNEYS-4`. No migration, no permission or grant, no Critical file.

**Today (file evidence).** Both from-blank journeys post the ERP's own served forms with a Chromium that has scripts and styles off and a Node transport that sets the session cookie, `Origin` and `Sec-Fetch-Site` by hand (`test/helpers/staff-record-pages.ts`, `staff-preview-client.ts:40-86`); nothing clicks. **Missing:** a person's browser: scripts, styles, real navigation, the browser's own cookie and headers, controls found by their visible names, two ERP replicas as deployed. **Slice:** one generic click driver, `test/helpers/owner-clicks.ts` (sidebar entry, button or link, field by label, link-field search and pick, task review, confirmation preview, list row, every control by the text a person reads), and two journeys that use it after the designs are live. **Follow-ups:** below.

## Claims

1. **An owner completed the cycle in a browser, both cycles** (`owner-clicks-purchase`, `owner-clicks-sale`). After the designs are live (reached exactly as the from-blank journeys reach them: four designs each, an invited second person approves each, the staff worker process makes each live), the owner's own Chromium page (scripts and styles on, the cookie its passkey sign-in set) navigates over HTTPS to the running staff ERP and clicks by visible name only. Purchase: company page (Set books start, Set up chart, Put account retiring 1010, Set up stock accounting), Items > New, Customers and suppliers > New, Source requests > New with a line, Open, Arrivals > New with a line, Mark ready, Receive stock, Supplier bill > New with a line, Issue, Outgoing funds > New, Issue, Show open balances, Review payment, Confirm. Sale: company page (books start, chart, stock accounting for receiving and for Take from stock with cost of sales 5000), product, supplier, customer, request and arrival of 10 at CAD 2.50, Receive stock, Dispatch orders > New with a line, Open, Take entries from stock (review read), Open entries slip, Take from stock, Bill lines (review read), Customer bill list row, Edit date, Issue, Customer receipt > New, Issue, Show open balances, Review payment, Confirm.
2. Each amount, account and quantity is read from the page before it is confirmed: every task review (account code, name and kind), every stock preview (headings and the whole row: 5 EA at CAD 4 = CAD 20.00; 10 at CAD 2.5 = CAD 25.00; 6 at CAD -15.00), every issue preview (headings Account, Role, Component, Debit CAD, Credit CAD and whole rows with account code and name), every payment application (CAD 20 / CAD 33.06). At the end stock movements, ledger net by role and document state, number and balance are compared with the exact amounts.
3. Nothing is sent beside the browser: the ERP listener records every request after the designs are live and each one carries the browser's user agent. Any console error, page error, failed or blocked resource, error status on a resource or request to another origin fails the journey.
4. Two ERP replicas behind the test listener; the app needs sticky routing (a Task's steps and a confirmation are held by the replica that issued them): written in `docs/operations/staff-signin.md` and kept in the test's balancer (`sticky`, pinned by session cookie).
5. Part 1 (OWNER-JOURNEYS-3 review): `assertDebts` refuses a name not on the debt list (unit test). In the from-blank journeys every Issue (bill, payment, invoice, receipt) is pressed on the record page the owner reached from its list, with its submitter, and its preview headings are asserted; the product is created on the Items list's New form; `press` refuses a hidden or disabled button; steps, commands and Tasks are found by their visible label and then checked against the operation they name; both Task review pages are read before they are confirmed; invoice and receipt previews pin whole rows (account included); the invoice Issue is retried once (L2). Stock previews read a record by name where the page shows one, by id where not, through one helper (`assertShownRows`), ready for UI-GAPS-1. OWNER-JOURNEYS-2 M1 was already closed on the batch (the in-process worker pass and both draft paths record their debts); M3: the worker wait ends at 90 s with the worker's output, a worker child exit fails at once, `stop` kills after 10 s; M4: the fixture closes in reverse order (browsers and worker first) and one failing close does not leave the rest open.
6. Two product defects the click-through found, fixed (small, not Critical): the editor's "repeat as the page" fragment answers (and the Task refresh answer) carried HTTP 409, a console error on every ordinary fallback (`apps/web/src/app-server.ts`, now 200 with the same header; the script reads only the header); the standalone ERP pages (confirmation preview and seven others) declared no icon, so the browser fetched `/favicon.ico` and got 404 (`apps/web/src/surface-runtime.ts`, `<link rel="icon" href="data:,">` as the shell has).

## Controls (`test/evidence/OWNER-JOURNEYS-4.expected-red.json`)

`purchase-click-wrong-amount` (CAD 25.00 shown on Receive stock), `sale-click-missing-posting` (Take from stock never confirmed), `purchase-click-disabled-button` (record-page buttons rendered disabled), `purchase-click-swapped-headings` (Debit and Credit headings swapped on the issue preview), `purchase-click-request-beside-browser` (one signed-in request sent by the test).

## Gates (in lane, sandbox PostgreSQL 16 and Chromium, Node 22.23.5)

- `tsc --noEmit` (5120 MB): 0 errors. ESLint and Prettier on the 22 touched code files: clean. `regen-shared --check`: current. `expected-red validate`: OK (4344 entries, 383 manifests).
- Unit: `from-blank-debts` 1/1. Integration: `surface-data-binding` 163/163 (goldens regenerated for the three confirmation renders). Architecture: `test-lock-observability` 18/20; the two red cases are its unwritable-lease checks, which cannot be unwritable for root in this sandbox (the edited shard string passes).
- PostgreSQL, every journey file added or touched: `owner-clicks-purchase` 1/1 (413 s, beside the sale) and green as the reference of three controls at `6e7616481`; `owner-clicks-sale` 1/1 (424 s), then 1/1 twice more at `6d25b1964` (415 s and beside a control run); `from-blank-purchase` 1/1 (393 s) and `from-blank-sale` 1/1 (410 s), side by side at `6e7616481`.
- Expected-red: OWNER-JOURNEYS-4 5/5 red on their stated message and restored green, two worktrees at `6e7616481` (wrong amount, disabled button, request beside the browser; missing posting, swapped headings); OWNER-JOURNEYS-2 `purchase-hidden-owner-command`, re-pointed at the labelled Open, 1/1. One sale reference run inside the runner failed before its mutation with no transcript kept; the sale click-through passed in its other five runs (three plain, two runner references), so the cause is not known: watch it on the first hosted run.
- Not run: full CI and any hosted runner (none dispatched); the other PostgreSQL files that use the edited shared helpers (`staff-browser-fixture`, `staff-applied-receipt`, `staff-stored-receipt`, `staff-supply-for-sale`, `staff-issued-invoice`, `staff-worker-process`), e.g. `staff-receipt-payable`, `staff-stock-cycle`; their paths are unchanged unless they pass `pages` or `'page'`, except the fixture's close order and the worker's 90 s wait; Node 22.22.2 (sandbox 22.23.5; no digest test touched).

## Time (seconds per phase, this sandbox, the two run side by side)

| Phase | purchase | sale |
|---|---|---|
| sign-in, reviewer invited and named | 81 | 80 |
| four designs approved and live | 305 | 313 |
| clicks: company page | 5 | 7 |
| clicks: receive | 10 | 11 |
| clicks: bill / order and ship | 5 | 5 |
| clicks: payment, invoice, application | 3 | 5 |
| whole file (wall) | 413 | 424 |

The browser part is 23 s and 28 s. The designs are three quarters of each file, as in the from-blank journeys. At the twice-slower runner speed the shard notes allow, about 14 minutes per file: inside 20 minutes, nothing cut.

## Test it yourself

1. Install PostgreSQL as the lane brief says, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/owner-clicks-purchase.test.ts`. About 8 minutes; `ok 1` and the seconds per phase.
2. Same for `test/postgres/owner-clicks-sale.test.ts`.
3. To watch it, change `chromium.launch({` in `test/helpers/staff-browser-sign-in.ts` to `chromium.launch({ headless: false, slowMo: 300,` on a machine with a display: after the designs, the owner's window clicks through each screen.
4. Put `await visit('/');` after `await o.home();` in the purchase test: it fails with "a request reached the ERP beside the browser".

## Remaining debts and limits

- Scoreboard, exact in all four journeys: `operatorInstallsTenantWithCompany`, `operatorInvitesFirstOwner` (the hosting company's, by design), `fixtureHostsStaffDraftWriter` (the fixture hosts staff drafting until STAFF-APPROVAL-MERGE-1 lands).
- The designs are not clicked: they are the Builder posts the from-blank journeys use (OWNER-JOURNEYS-3 review table rows 2 and 3). The click-through starts after they are live.
- In the from-blank journeys (not the click-through) these stay signed-in form posts the test assembles: the first location, payment entry, Show open balances and the company-page tasks; the click-through does each by clicks.
- The stock preview still shows record ids for Item, Location and Cost object (UI-GAPS-1 changes it; the helper accepts either).

## Decisions

- New shards 153 and 154 (provisional numbers), one file each, estimates 560 s and 580 s; `.github/workflows/ci.yml`, `scripts/run-matrix.sh`, `package.json` and `test-lock-observability` gain the two shard lines as in `6b81ebfd6`. The `.github/` change needs the orchestrator's read before queueing.
- The click-through reuses the owner's sign-in page from `ownerOnlySession` (now returned as `owner`); the sticky balancer is switched on only after the designs, which rely on the alternation.
- Record ids for the end-of-journey storage checks come from the address bar of the page the owner is on (`?record=`), or from a storage read by name; nothing is typed from storage.

## Filed

- A finished company-page task offers "Back to order" (the label belongs to orders).
- A drafted customer bill has no name: its list row and page show its short id and "—".
- Every issued document still offers Issue beside Void (OWNER-JOURNEYS-3 finding, seen on all four).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "OWNER-JOURNEYS-4", "base": "f718c1e0dec4defff78e481597dd5e762c37f138", "head": "6d25b19644e6d6a603b6653f1ad78fca128e1234", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/app-server.ts", "apps/web/src/surface-runtime.ts", "docs/operations/staff-signin.md", "package.json", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/architecture/test-lock-observability.test.ts", "test/evidence/OWNER-JOURNEYS-2.expected-red.json", "test/evidence/OWNER-JOURNEYS-4.expected-red.json", "test/fixtures/section-blocks-s1/golden-renders.json", "test/helpers/from-blank-debts.ts", "test/helpers/from-blank-journey.ts", "test/helpers/owner-clicks-journey.ts", "test/helpers/owner-clicks.ts", "test/helpers/reachability-producers.ts", "test/helpers/staff-applied-receipt.ts", "test/helpers/staff-browser-fixture.ts", "test/helpers/staff-issued-invoice.ts", "test/helpers/staff-planning-session.ts", "test/helpers/staff-record-pages.ts", "test/helpers/staff-stored-receipt.ts", "test/helpers/staff-supply-for-sale.ts", "test/helpers/staff-worker-process.ts", "test/integration/surface-data-binding.test.ts", "test/postgres/from-blank-purchase.test.ts", "test/postgres/from-blank-sale.test.ts", "test/postgres/owner-clicks-purchase.test.ts", "test/postgres/owner-clicks-sale.test.ts", "test/unit/from-blank-debts.test.ts"], "symbols": [{"path": "test/helpers/owner-clicks.ts", "name": "ownerClicks"}, {"path": "test/helpers/owner-clicks-journey.ts", "name": "assertBrowserOnly"}, {"path": "test/helpers/owner-clicks-journey.ts", "name": "companyTask"}, {"path": "test/helpers/owner-clicks-journey.ts", "name": "clickSupply"}, {"path": "test/helpers/owner-clicks-journey.ts", "name": "stockMovements"}, {"path": "test/helpers/from-blank-debts.ts", "name": "assertDebts"}, {"path": "test/helpers/from-blank-journey.ts", "name": "issueThroughForm"}, {"path": "test/helpers/from-blank-journey.ts", "name": "ISSUE_PREVIEW_COLUMNS"}, {"path": "test/helpers/staff-record-pages.ts", "name": "assertShownRows"}, {"path": "test/helpers/staff-record-pages.ts", "name": "staffPages"}, {"path": "test/helpers/staff-worker-process.ts", "name": "startStaffWorkerProcess"}, {"path": "test/helpers/staff-browser-fixture.ts", "name": "withStaffBrowser"}, {"path": "apps/web/src/app-server.ts", "name": "createSurfaceRuntimeServer"}]}
```
