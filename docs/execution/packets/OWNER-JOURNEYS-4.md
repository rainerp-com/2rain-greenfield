# OWNER-JOURNEYS-4 — An owner clicks through both cycles in a real browser

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Base `562a73cd3` (origin/packet/OWNER-JOURNEYS-3) merged with `816ec676e` (origin/claude/batch-246b), then `3ec8de4c9` (origin/packet/UI-GAPS-1, accepted). Branch `packet/OWNER-JOURNEYS-4`. No migration, no permission or grant, no Critical file.

**Today.** The from-blank journeys post served forms with a scripts-off Chromium and a Node transport (`staff-record-pages.ts`); nothing clicked. **Slice:** one click driver (`test/helpers/owner-clicks.ts`: sidebar, button or link, field by label, link-field search and pick, task review, preview, list row, each by the text a person reads) and two journeys that use it. **Follow-ups:** below (OWNER-JOURNEYS-5: clicked designs, reviewer picked by name, production draft writer).

## Claims (the reviewer's sentences, updated only for the clicked warehouse)

1. **Purchase** (`owner-clicks-purchase`): "An automated test, acting as the owner in a real browser, completed a purchase by clicking only: the one warehouse, books start, chart, stock accounts, a product, a supplier, a request, an arrival, receiving 5 units, the supplier's bill, the payment and applying it. It read each amount on the page before confirming, and the books ended with CAD 20 of stock paid from cash and nothing owed. Between the warehouse and the rest of the clicking, the test itself had posted the forms that build the four record types (a second person approved each). It ran on one server process, with no sales tax."
2. **Sale** (`owner-clicks-sale`): "An automated test, acting as the owner in a real browser, completed a sale by clicking only: the one warehouse, set-up, a product, a supplier, a customer, receiving 10 units, an order for 6, taking them from stock at their CAD 15 cost, the invoice for CAD 33.06, the customer's payment and applying it. It read each amount on the page before confirming, and the books ended with CAD 33.06 revenue, CAD 15 cost of sales, CAD 10 of stock and nothing owed by the customer. Between the warehouse and the rest of the clicking, the test itself had posted the forms that build the four record types (a second person approved each). It ran on one server process, with no sales tax."
3. Neither may yet say "from a blank company", "built", "alone" or "on the product as deployed". Controls are found by visible or accessible name (line fields by their accessible name "Line 1 description"; the sidebar region by "Release navigation"; home is the origin typed as an address).
4. Nothing is sent beside the browser in the two clicked stretches (the warehouse; everything after the designs): the owner's page logs every ERP request it sends (cache off) and the ERP listener's log must match it one for one, method and path; any console error, page error, failed resource, error answer (the page itself included) or other origin fails the journey.
5. Scoreboard, counted exactly in all four journeys: `operatorInstallsTenantWithCompany` 1, `operatorInvitesFirstOwner` 1 (the hosting company's), `fixtureHostsStaffDraftWriter` DRAFTN (on the deployed product an owner cannot yet save or submit a design; the test runs that service itself, as database superuser), `designsPostedNotClicked` 4, `reviewerIdReadFromStorage` 1, `designChosenByStoredId` 4.
6. Part 1 (OWNER-JOURNEYS-3 review) as before: `assertDebts` refuses an unlisted name; Issue pressed on the reached page; `press` refuses hidden or disabled; headings asserted; Task reviews read; whole rows pinned; OJ-2 M1, M3, M4 closed.
7. Product fixes (small, not Critical): fragment fallback answers 200 not 409 (`app-server.ts`); standalone pages declare `<link rel="icon" href="data:,">` (`surface-runtime.ts`).

## Review items -> what changed

- B1 location: both click journeys click Locations > New > Code, Name, Type (Warehouse) > Save before the designs, logged one for one (`clickFirstLocation`, `ownerOnlySession(f, firstLocation)`); headers and claims corrected; the from-blank headers' "(clicks them all)" is now true.
- B2 labels: UI-GAPS-1 merged; `assertShownRows` takes strings only ('Seal kit (PART-AX19)', 'North depot (NORTH)', 'Request 1') and refuses any id-shaped cell; all callers changed. REVERSE-1 `reverse-needs-review-words` re-pointed (UI-GAPS-1 moved its line; minimal edit to that manifest).
- B3, H3, H4: three new named debts recorded where they happen (`staff-customer-credit.ts`, `staff-fresh-inflow.ts`, `staff-passkey-review.ts`); `DebtLedger` counts; `assertDebts` takes counts (unit test); B3's sentence in `from-blank-debts.ts` and here. "Alone" needs the owner's ruling (review H4); not claimed.
- B4: every control run red and restored, results below.
- H1, H2: `docs/operations/staff-signin.md` says sticky routing does not cover a restart, deploy or crash and files the defect; "one server process" in the claims, headers and that document.
- H5: shards stay 153 and 154 on this tree (estimates now the hosted 500 s and 670 s); STAFF-APPROVAL-MERGE-1 also takes 153-155: the batch integrator renumbers.
- M1: the user-agent check is gone; one-for-one log comparison (`assertBrowserOnly(listener, page)`), from the first click.
- M2: the sale reads the Receive stock title and sentence. M4: no exemption for documents with an error status.
- Ruling 6: `closeInOrder` (unit test) runs every close step, `rm` included, and collects a step that throws at once; nothing in the fixture's `finally` can throw. M3 below.
- Ruling 8b: see "The hosted red" below. L1-L5: unchanged, filed (L3: the worker wait stays 90 s).

## Controls (`test/evidence/OWNER-JOURNEYS-4.expected-red.json`), each run red then restored green in the lane

CONTROLS

## The hosted red (ruling 8b)

FLAKE

## Gates (in lane, sandbox PostgreSQL 16 and Chromium, Node 22.23.5)

GATES

## Time and limits

TIME

## Test it yourself

1. Install PostgreSQL as the lane brief says, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/owner-clicks-purchase.test.ts`. About 7 minutes; `ok 1`, the seconds per phase and the debts.
2. Same for `test/postgres/owner-clicks-sale.test.ts`.
3. To watch: change `chromium.launch({` in `test/helpers/staff-browser-sign-in.ts` to `chromium.launch({ headless: false, slowMo: 300,` on a machine with a display.
4. Put `await visit('/', undefined, { 'user-agent': 'Chrome/131' });` after `await o.home();` in the purchase test: it fails with "a request reached the ERP beside the browser".

## Remaining debts and limits

- The six counted debts above. Before the warehouse: tenant, company and first invitation (operator). Between the warehouse and the clicking: invitation of the reviewer (built addresses), naming by a stored id, four posted designs, approval of a design chosen by a stored id, go-live by the worker process.
- A long closed list (Location type) is the browser's suggestion box, which Playwright cannot click: the driver puts in the box what picking the suggestion "Warehouse" puts there (its value, an option id; filed: a person sees that id in the box).
- No sales tax; the payment comes from 1000 Cash after retiring 1010 Bank; the customer's money stays in Undeposited funds.

## Decisions

- The recorded stretches: the location (sticky on), the designs (sticky off, nothing recorded), the clicking (sticky on). The browser cache is off while watching so each request the page sends reaches the listener.
- Record ids for the end checks come from the address bar or a storage read by name; nothing is typed from storage in the clicked part.

## Filed

- A finished company-page task offers "Back to order". A drafted customer bill has no name. A long enum list (more than five options) suggests option ids in the box.

```record-claim
CLAIM
```
