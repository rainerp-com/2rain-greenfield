# STOCK-BOOKS-CARRY-2 — an enabled stock action stays enabled when an unrelated design goes live

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Branch `packet/STOCK-BOOKS-CARRY-2` from `origin/packet/UNIT-STOCK-2` dca943ee2, joined with `origin/packet/BATCH-251L`. Design: `designs/STOCK-BOOKS-CARRY-1.md`. Critical: `db/migrations/**`, stock posting. Provisional: migrations 0229 and 0230 since batch 253, PostgreSQL shard 187.

## What exists, what was missing, what this builds
- Existed: a person enables a stock action once per company in "Set up stock accounting" (`0193`); the row is keyed by release, so every go-live switched every action off, and the page then said "Access denied".
- Built (1): inside the go-live switch, an enabled row is continued to the next release when the action means the same in both (`stock_action_meaning`, `stock_routes_carry`, 0229). The three checks that look the row up by release did not change.
- Built (2): "not switched on" is said in words, only to a person who could post (`stock_action_not_enabled`, 0230).
- Built (3): the approval says which enabled actions will stop; two texts corrected; the company task lists actions that still need confirming first.
- It works for any owner-built record that moves valued stock. No new change kind, no AI exception, no industry word in runtime code.

## Claims
1. An unrelated design leaves an enabled action enabled, and a waiting receipt posts. The new row names the release it came from; a foreign key makes a carried row without its parent impossible.
2. It asks again when a design changes a field or link the action uses, that field's decimals, length or kind, what the link points at, the cost method, the states or the lines link; when a put back's take changed; and when part costs start to count in profit. An action removed and added back asks again. An older confirmation never comes back at a later go-live.
3. Only a person enables an action. The switch copies a row or does not, and never refuses a go-live. Companies and tenants stay separate. A setup and a switch at the same moment lose and invent nothing, in either order.
4. A person who lacks the action's permission, or any one read its cost needs, gets exactly the same answer whether accounting is on or off.
5. The reviewer's text and the database agree: one list of changes (`test/helpers/stock-action-cases.ts`) runs through both.

## Permissions
One EXECUTE grant, named by the design: `stock_action_not_enabled` to `north_star_module_runtime`. No role, permission, table grant or other grant.

## Owner may change (taken as recommended)
- O1: an unchanged action stays switched on whoever approved the go-live.
- O2: switching on part costs in job profit asks for the accounts again, for the take and its put back.

## Controls (`test/evidence/STOCK-BOOKS-CARRY-2.expected-red.json`)
6 added: `carry-ignores-meaning`, `carry-ignores-original-take`, `carry-ignores-field-shape`, `carry-any-release`, `carry-missing`, `not-enabled-tells-everyone`. 6/6 red in the sandbox and restored.
Changed in `STOCK-ACCOUNT-SETUP-1` (same mutations; claims and one expected text now speak of a changed action), both red and restored: `stock-setup-release-key`, `stock-setup-already-chosen`. Also red and restored, because its test now expects the named refusal: `receipt-books-route` (X9-RECEIVE-BOOKS-1).

## Gates (lane, Node 22.22.2, PostgreSQL 16 in the sandbox)
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, manifest validation (4900 entries): green. `db/schema.snapshot.json` regenerated on a C.UTF-8 cluster: only this packet's objects differ. The fresh-tenant replay snapshot, regenerated, is unchanged.
- PostgreSQL, added or touched: `stock-routes-carry` 5/5, `stock-action-not-enabled` 1/1, `stock-account-setup` 2/2, `document-stock-issue` 13/13 (first run 12/13: it still expected the old code, see decision 5), `migrations` 10/10.
- PostgreSQL neighbours, 0 failed: `stock-issue-cost-object` 10, `builder-line-billing` 4, `stock-accounting-rails` 18, `stock-books-receive` 23, `document-stock-return` 10, `document-stock-valued` 2, `unit-stock-books` 7, `unit-stock-custody` 17, `unit-stock-publish` 1, `staff-booked-inflow` 1, `staff-fresh-inflow` 3, `staff-receipt-payable` 1, `staff-stock-planning-part-2` 1, `from-blank-purchase` 1, `from-blank-sale` 1, `bill-receipt-balance` 1, `bill-receipt-retirement` 1, `bill-clearing-reconciliation` 1, `confirmation-grant-stock` 6, `owner-clicks-purchase` 1, `owner-clicks-sale` 1, `owner-clicks-unit-stock` 1.
- Unit and compiler files that render a design or name stock, run in two parts, and web with customization and stock units (174/174). With several suites sharing the machine, `owner-clicks-unit-stock` (a click) and the compiles in `fab-project-discovery` (56) and `logistics-discovery` (90) timed out; each passed when run alone.
- Red here and on the joined base without this packet (checked there): `learn-tour` 1 (UNIT-STOCK-2's button is not counted; BATCH-252 has the count) and 9 architecture tests: 8 of the matrix lock and `docker ps`, and shard 185 over its time budget because both joined branches use it (BATCH-252 moves the file to 190).

## Not verified
Full CI. The journey by clicking (the design's slice 4): "stays on" is proven through the signed-in task's own commands and a real design, not in a browser. How the AI assistant words the new refusal; it calls the same review. The size of the test database was not measured; the new tests that install the application use `LINEAGE_INSTALL_VOLUME`.

## Test it yourself
On the staff ERP, with stock accounting set up for a receipt (company page, "Set up stock accounting"): design any unrelated record type on Customize, approve it and wait for Live. Do not open the company page. Receive stock again: it posts. Then prepare a record whose stock action was never set up and press its button: the page says stock accounting is not switched on for this action, and nothing moved.
```
export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/stock-routes-carry.test.ts        # the switch, 20 seconds
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/stock-account-setup.test.ts       # a real design, setup and posting
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/stock-action-not-enabled.test.ts  # who is told
```

## Decisions (one line each)
1. The sentence before approval also names the record ("“Take” on “Parts slip”"), because several actions share a label.
2. A removed action is not mentioned as stopping: nobody can press it.
3. The changed receipt in the tests is a real upgrade of the test application, since no Customize form changes a receipt's price field today.
4. `stock-routes-carry` stores its releases directly and changes real lowered plans; the switch itself runs with every trigger on.
5. Three older helpers and one test (`document-stock-issue`) expected `INVENTORY_DOCUMENT_UNAVAILABLE` for an action nobody enabled; they now expect the named refusal. No assertion was removed.
6. The comments of 0165 and 0193 that say a new release always needs setup are applied bytes; 0229 says so at its top.

## Follow-ups
- Slice 4, the clicked journey, once this is joined with the repair and distribution journeys.
- Those two are not on this base. After the join they can choose accounts before their last design, and drop every "Set up stock accounting" that only repeats an action already confirmed, unless a later design changes that action.
- Known limit (design, section 3): a design that changes how a unit cost is filled in keeps the action enabled; the confirmation still shows each cost.
- An action that is off today needs one last confirmation; nothing is filled in backwards.

Packet: STOCK-BOOKS-CARRY-2
