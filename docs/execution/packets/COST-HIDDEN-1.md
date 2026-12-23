# COST-HIDDEN-1 — Who may not see costs does not see an item's standard cost

Status: BUILT (joined by batch 259; full CI green there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51330596446
Branch `packet/COST-HIDDEN-1` from `packet/BATCH-258`, merged again at `fa2fb21e9`. Decided by the owner, 2026-12-23. Critical: permissions. No migration, no new right, role or grant. Shard 213 is provisional.

## Existed, missing, slice
- **Existed:** eight item queries select the standard costs (CAD, USD, EUR) and ask for "item read" alone, so whoever read items read the cost.
- **Missing:** a plain field withheld for want of a right. Totals had it (`withheldFieldIds`).
- **Slice:** the three fields leave the query at the query gateway. **Not built:** "hide this field" for any field in Customize.

## The right: please confirm
**There is no single permission for costs, and the brief's three places do not ask for the same one.** "Inventory value" and a costed take ask for a set of reads: item, stock movements, receipts and lines, supplier bills and lines, purchase orders and lines. A job's costs ask for "journal read". The set is taken, from the release: it is the one that shows what an item costs. So an accountant with "journal read" but without those reads does not see the standard cost.
- All of the set must be held in one same company, or in every company. The figure is one for all companies, so holding it in any one is enough on every page.
- A release without that query shows the cost to nobody.

## Built
1. **Queries** (`packages/runtime/src/item-costs.ts`, `semantic-query-gateway.ts`): without the right the costs leave the definition before anything is read, so they cannot be read, searched, sorted, filtered, matched, summed, or used as a link's label by another list. The record names them as withheld. A list its author narrowed by a cost, a total of one and a report that reads one are refused whole.
2. **A calculated field on the item** that uses a cost ("price less cost") is withheld with it.
3. **What an operation returns** of an item it wrote, retries included. It showed every field under the write permission alone; the assistant read it there too.
4. **Policy** (`current-policy.ts`): for this one question a refusal also says in which companies the read is held. No decision changes.
5. **Pages:** columns, filters, sort orders, saved lists and actions that need the cost are left out, and one line names them: "Standard cost (CAD), …: not shown to you." The CSV has no such column. The edit form does not offer them, so saving keeps the stored figure. A **new** item's form still takes them.
6. **Purchase line:** its price still starts from the cost for a person who may add that line.
7. The text beside the shared-names box (SHARED-NAMES-1) said those lists show "costs"; it now says who sees the standard cost.

## For the owner
- **Who loses it:** no role the installer gives. Admin holds every read; Mechanic/Driver does not read items. A role an owner built that reads items without the whole set loses it. Recommendation: give nothing; a buyer keeps the purchase price.
- **A calculated field on your own record type can copy the cost through its link to an item** (Customize accepts "part's standard cost × 1.2"). Everyone who reads that record sees it. It is not hidden here: it may be the selling price the design exists to show. Recommendation: the approver's text should say it shows a cost.

## Found, not changed
- A rule or move condition that compares with a linked item's cost refuses without naming it; repeated tries could narrow it down.
- Purchase order lines show their stored prices to whoever reads them.
- A document template that names the cost is "unavailable" to such a person, by reading the code; not tested.
- A saved address that sorts or filters by the cost is refused by the gateway, not explained in words.
- No page shows an item's change history today; one that did would need this check.
- `owner-clicks-shared-names` fails, **also on BATCH-258 without this packet** (`938225d38`): "expected one box "Lines read" on Customize". Its later steps, which look for the cost, did not run.

## Speed (60 runs each, median, same machine)
Item list page 83.9 ms (82.8 before), contacts list 77.1 (74.2). One item read outside a page 56.1 (37.8): eight more permission decisions, each its own read.

## Controls (`test/evidence/COST-HIDDEN-1.expected-red.json`, 10, all red and restored here)
cost-hidden-every-read, -same-company, -not-asked, -named-by-a-link, -after-a-write, -form-keeps-it, -price-by-its-writer, -in-reports, -narrowed-list, -saved-list.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16 through fake-docker, vendored zone data)
- **On the last merge `b96282762`:** `item-cost-hidden` 16, clicked `item-cost-hidden-clicks` 1, `shared-names-owner-built` 4, `releases` 30; web, gateway and unit files that name what changed 264; typecheck, eslint and prettier on touched files, `regen-shared --check`, `check-expected-red` (5563 entries).
- **Architecture** 409: six reds are the sandbox-only ones earlier lanes name; one was mine (shard budget), fixed and green.
- **Before that merge, green:** `shared-names` 9, `shared-names-role` 1, `shared-list-names` 6, `replenishment` 1, `customization-display` 1, `item-stock` 1, `price-picker-browser` 1, `link-grouped-views` 2; production build (`tsconfig.build.json`), `check:boundaries`, `check:release-lineage`, `check:app-release`.
- **Whole unit, integration and agent suites** on `aa378856f` (before that merge): 4464 tests, 4461 green, 2 skipped, 1 red: `inventory-definition`, "X9 compiles a quantity-only issue …", a pinned digest. **BATCH-258 `fa2fb21e9` alone gives the same wrong digest** (`6d0bc231…`): the integrator re-pins it.
- **Not verified:** full CI, the browser spec suites, other PostgreSQL files, phone width, AI employees and scheduled work (code only). The staff login in the tests is the demo buyer with smaller roles, not an invited person with a passkey. Tests create no dated documents, except the fixture's opening stock.

## Test it yourself
1. As the owner, give an item a standard cost and add that column to Items in Customize.
2. Make a role that reads items but not supplier bills, and assign it.
3. As that person, open Items and the item: no cost, one line saying so. Add a purchase line, if the role may: the price is filled in.
4. Or run (1 min) `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/item-cost-hidden-clicks.test.ts`.
