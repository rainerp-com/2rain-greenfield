# OWNER-JOURNEYS-4 — An owner clicks through both cycles in a real browser

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Base `562a73cd3` (OWNER-JOURNEYS-3) merged with `816ec676e` (batch-246b), then `3ec8de4c9` (UI-GAPS-1, accepted). Branch `packet/OWNER-JOURNEYS-4`. No migration, permission, grant or Critical file. Review round: the review read `6d25b1964`; this round starts from `4d93f2533`.

**Today.** The from-blank journeys post served forms with a scripts-off Chromium and a Node transport (`staff-record-pages.ts`); nothing clicked. **Slice:** a click driver (`test/helpers/owner-clicks.ts`: sidebar, button or link, field by label, link-field search and pick, task review, preview, list row, each by the text a person reads) and two journeys that use it. **Follow-ups:** OWNER-JOURNEYS-5 (clicked designs, reviewer picked by name, the production draft writer), the restart-safe confirmations (filed).

## Claims (the reviewer's sentences, updated only for the clicked warehouse)

1. **Purchase** (`owner-clicks-purchase`): "An automated test, acting as the owner in a real browser, completed a purchase by clicking only: the one warehouse, books start, chart, stock accounts, a product, a supplier, a request, an arrival, receiving 5 units, the supplier's bill, the payment and applying it. It read each amount on the page before confirming, and the books ended with CAD 20 of stock paid from cash and nothing owed. Between the warehouse and the rest of the clicking, the test itself had posted the forms that build the four record types (a second person approved each). It ran on one server process, with no sales tax."
2. **Sale** (`owner-clicks-sale`): "An automated test, acting as the owner in a real browser, completed a sale by clicking only: the one warehouse, set-up, a product, a supplier, a customer, receiving 10 units, an order for 6, taking them from stock at their CAD 15 cost, the invoice for CAD 33.06, the customer's payment and applying it. It read each amount on the page before confirming, and the books ended with CAD 33.06 revenue, CAD 15 cost of sales, CAD 10 of stock and nothing owed by the customer. Between the warehouse and the rest of the clicking, the test itself had posted the forms that build the four record types (a second person approved each). It ran on one server process, with no sales tax."
3. Neither may yet say "from a blank company", "built", "alone" or "on the product as deployed". Controls are found by visible or accessible name (line fields by "Line 1 description"; the sidebar region by "Release navigation"; home is the origin typed as an address).
4. In both clicked stretches (the warehouse; all after the designs) the ERP listener's log equals the owner's page's own request log one for one (method and path, browser cache off); any console error, page error, failed or aborted load, error answer (the page itself included) or other origin fails the journey.
5. Scoreboard, counted exactly in all four journeys: `operatorInstallsTenantWithCompany` 1, `operatorInvitesFirstOwner` 1 (the hosting company's), `fixtureHostsStaffDraftWriter` 8 (one save and one submit per design: on the deployed product an owner cannot yet save or submit a design; the test runs that service itself, as database superuser), `designsPostedNotClicked` 4, `reviewerIdReadFromStorage` 1, `designChosenByStoredId` 4.
6. Unchanged from the first round: Part 1 (OJ-3 review) and the two product fixes (fragment fallback 200, not 409; standalone pages declare an icon).

## Review items -> what changed

- B1: both click journeys click Locations > New > Code, Name, Type (Warehouse) > Save before the designs, in the logged stretch (`clickFirstLocation`, `ownerOnlySession(f, firstLocation)`); headers and claims corrected; the from-blank headers' "(clicks them all)" is true now and says since when.
- B2: UI-GAPS-1 merged; `assertShownRows` takes the full labels ('Seal kit (PART-AX19)', 'North depot (NORTH)', 'Request 1') and refuses any id-shaped cell. REVERSE-1 `reverse-needs-review-words` re-pointed (UI-GAPS-1 moved its line; minimal edit).
- B3, H3, H4: three named debts recorded where they happen (`staff-customer-credit.ts`, `staff-fresh-inflow.ts`, `staff-passkey-review.ts`); `DebtLedger` counts; `assertDebts` takes counts (unit test); B3's sentence in `from-blank-debts.ts`, the four journeys and here. "Alone" awaits the owner's ruling.
- B4: every control below run red, then restored green. H1, H2: `docs/operations/staff-signin.md` says sticky routing does not cover a restart, deploy or crash (filed); "one server process" in claims, headers and that page. H5: shards stay 153 and 154 here (estimates now the hosted 500 s and 670 s); STAFF-APPROVAL-MERGE-1 also takes 153-155: the batch integrator renumbers.
- M1: user-agent check replaced by the one-for-one log (`assertBrowserOnly(listener, page)`). M2: the sale reads Receive stock's title and sentence. M4: the document exemption is removed. L1-L5 unchanged and filed.
- Ruling 6: `closeInOrder` (unit test) runs every close step, `rm` included, and collects one that throws at once; nothing in the fixture's `finally` can throw. Ruling 7: "visible or accessible name"; no 4xx exemption. M3 and 8b below.

## Controls (`test/evidence/OWNER-JOURNEYS-4.expected-red.json`), red then restored green

CONTROLS

## The hosted red (ruling 8b)

The hosted job kept only the gate's summary, so its failing step is unknown. The gate now prints each red reference result's message, and a failed click journey carries its phases and last 40 steps (seconds, page loads, address, heading) in its error. In the lane a restored purchase run inside the gate went red once more (at `c1c6e116f`, unreadable), and a plain repeat loop reproduced a red on its third run: every step and amount passed, then the browser check failed on `blocked or failed: …custom_arrivals_form… net::ERR_ABORTED`, a page load aborted during the arrival. Cause at that tip: to close the editor's re-opened result list after a choice the driver pressed Escape, which also stops a page that is loading, and the editor had just started one (it repeats some choices as a whole-page submit). The hosted red predates Escape; by reading, the driver then had two races of the same kind: a click waited for "the next load event", which a page a script had started earlier could supply, and a choice counted as kept on a passing state. Fixed, no retry and no limit lengthened: page loads are counted (navigation requests started against load events), every step waits for a settled page (each started load loaded, no script request in flight), and a choice is taken once it holds steady (twice, 200 ms apart, with no page load or script request started; no key pressed). That this was the hosted cause is not proven; its output is lost. RESTOREDRUNS

## Gates (lane, sandbox PostgreSQL 16, Chromium, Node 22.23.5)

- `tsc --noEmit` (5120 MB) 0 errors; ESLint and Prettier on every touched code file clean; `regen-shared --check` current; `expected-red validate` OK (4353 entries, 384 manifests); `check-expected-red.sh --self-test` OK (38).
- Unit `from-blank-debts` 2/2, `close-in-order` 1/1; integration `surface-data-binding` 167/167; architecture `test-reachability` + `repository-hygiene` 35/36, `test-lock-observability` 18/20 (sandbox reds: no `docker ps`; leases writable for root).
- PostgreSQL: JOURNEYS
- Not run: full CI, any hosted runner; other PostgreSQL users of the edited helpers (`staff-receipt-payable`, `staff-stock-cycle`, ...: their paths change only by the labels, the fixture's close and debt records that need a ledger); Node 22.22.2.

## Time and limits (seconds)

Lane at `c1c6e116f`, side by side: purchase 440 (sign-in, warehouse and reviewer 82; designs 331; clicks 25), sale 458 (82; 344; 28). Hosted run 50587998117 at `9de5c4470`: purchase 495 (108; 363; 24), sale 670 (124; 510; 36). M3: no per-test limit applies to these files: neither passes `timeout`, `test/helpers/run-postgres-suite.ts` passes no `--test-timeout`, and 470 s is a `{ timeout: 470_000 }` written only in the `combined-business-*` files. What applies: the shard job's `timeout-minutes: 30` (`ci.yml`, about 40 s of it setup), the evidence "Run the file" step's 18 minutes, and the expected-red job's 45 minutes with a 40-minute step for both runs (the hosted wrong-amount control took 22.5). Nothing raised.

## Test it yourself

1. Install PostgreSQL as the lane brief says, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/owner-clicks-purchase.test.ts`. About 7 minutes; `ok 1`, the seconds per phase and the six debts.
2. Same for `test/postgres/owner-clicks-sale.test.ts`. To watch, use `chromium.launch({ headless: false, slowMo: 300,` in `test/helpers/staff-browser-sign-in.ts` on a machine with a display.
3. Put `await visit('/', undefined, { 'user-agent': 'Chrome/131' });` after `await o.home();` in the purchase test: it fails with "a request reached the ERP beside the browser".

## Remaining debts, limits, decisions, filed

- The six counted debts. Also not clicked: the reviewer's invitation (built addresses) and go-live (the worker process). The Location type is a long list with the browser's own suggestion box, which Playwright cannot click: the driver puts in the box what picking "Warehouse" puts there (the suggestion's value, an option id: filed, a person sees it).
- No sales tax; payment from 1000 Cash after retiring 1010 Bank; the customer's money stays in Undeposited funds.
- Stretches: warehouse (sticky on, logged), designs (sticky off, not logged), clicking (sticky on, logged). Record ids for end checks come from the address bar or a storage read by name.
- Filed: "Back to order" on the company page; a drafted customer bill has no name; long lists suggest option ids; confirmations and Tasks do not survive a restart.

```record-claim
CLAIM
```
