Verdict: ACCEPT
f272fe8c06d9dcde112ffbde60368fdc1d1b52f8

Read: the packet's own commits 6f3d58478, 60d783483, 75b480202, 661931b70, f272fe8c0 (diff from 70b8fdeb6), what the merge 70b8fdeb6 changed by hand (numbers 0222 to 0223, shard lists, the 0221 bytes of 251L; every re-pointed control keeps its mutation), the decided design, the setup, cost and journal functions they lean on (0100, 0165, 0168, 0169, 0193, 0202, 0221, 0223), and a trial merge into packet/BATCH-253 at 6c350416c. Nothing was run.

## Blocking defects
None. I found no way for a confirmation to reach another account, company, tenant or a changed action silently.

## Is there a change of meaning the comparison does not see?
`stock_action_meaning` (0224:28-50) compares the whole block of the action, the whole block of the take a put back reverses, and the shape of every field and link either names.

| Change | Result | Why |
|---|---|---|
| Accounts | cannot change | `stock_accounting_companies` and `stock_cost_of_sales_accounts` are immutable, and `stock_books_write` (0202) takes the accounts only from them. ACCOUNT-MAP-1's choice is for other uses; the stock journal does not read it |
| Cost method, direction, states, lines link, any role | asks again | in the block |
| Part costs in a job's profit | asks again, take and put back | `costObjectLink` is in the block; the put back carries the take's block |
| Decimals, length, kind of a named field; what a link points at | asks again | `fields`, `links`. The compiler also refuses to reshape a live field |
| A fixed currency inside a money field | not compared, not reachable | the compiler refuses it as a retype of the same field (`shapeFingerprint`) |
| Base unit, conversions | no design setting | the kernel refuses a unit that is not the item's base unit |
| A booked unit linked to stock (custody) | the take stays on, correct | the transfer is its own quantity-only action, never has a row, and posts no value |
| Which columns feed the average cost (built-in receipt price, quantity, order link) | cannot change | they come from `orderStockLines` and `orderReceiptOrigins`, outside the block, but the compiler refuses any change to them on a live record type (`storage.ts`, `buildStorageTransitionEnvelope`), and Customize has no edit for them |
| The engine's own rules behind a binding version | not compared | `dependencySetRoot` is left out on purpose; a software change that alters the arithmetic must raise the binding version, as v1 to v6 did |
| Reads and permissions | stay on, correct | `inventory_valued_route` checks the live release's own list on every use |
| A new company | off | rows are copied per company; it has none |
| Software upgrade release | same comparison | proven with a real upgrade in `stock-account-setup` |
| Roll back, then forward again | right | a row belongs to its release; coming forward compares with the release that was live |
| How a unit cost is filled in or calculated; a new choice in a currency or status list | **stays on** | the design's named limit; the confirmation shows every unit cost and value |
| Time zone rule of the effective date-time | not compared | see note 5 |

RETURN-PART-1 (`documentStock/v7`) fits: its return still has `issueOperation`, and its own lines are in the block, so v3 to v7 asks again.

## Twice, lost, or for another company or tenant
- The key is tenant, environment, company, release, action. The copy takes the first three from the stored row and filters on `NEW.tenant_id, NEW.environment_id` and `OLD.release_id`. `ON CONFLICT DO NOTHING` keeps a person's own row. The parent key makes a carried row without its parent impossible. Rows stay immutable.
- Two go-lives: one pointer row, swapped by fence. The second finds a moved pointer and ends. No double carry.
- Setup against go-live: the setup holds the pointer FOR SHARE, the swap runs at READ COMMITTED (checked in code), and the trigger function takes a new snapshot. Setup first: carried. Go-live first: `ledger_apply_stock_setup` fails on its old fence and the person confirms again; the bare enable function writes the new release's row.
- A slip reviewed before a go-live cannot post after it: the grant names the old release, and `inventory_valued_route` accepts only the live one.

## Can the carry break or half-finish a go-live?
Not half: it runs inside the pointer update, in the same transaction, after `booking_stock_activation` and `progress_chain_activation`. An error would undo the whole swap. By reading, no reachable error: a plan without stock actions gives no rows, NULL never carries, a removed take gives NULL, and the CHECK and keys cannot fail on a copied row. With no enabled row no plan is read.

## The refusal
`prepareIssueConfirmation` checks the person's right to the action first. `stock_action_not_enabled` then requires every read the cost needs, in that company. The PostgreSQL test compares each missing right with accounting on and off, to the letter. The sentence names no account, amount, person or record. A company without stock accounting still gets the old answer.

## Every function, trigger and grant
| Object | Rights | Owner | search_path | Tenant check | Who may execute |
|---|---|---|---|---|---|
| `north_star_internal.stock_action_meaning(jsonb,text)` new | invoker, IMMUTABLE | migration owner (postgres in the snapshot) | pg_catalog, pg_temp | none needed: works on its argument | owner only |
| `north_star_internal.stock_routes_carry()` new, trigger | DEFINER | same | pg_catalog, pg_temp | the pointer row's own tenant and environment | owner only |
| `north_star_internal.stock_action_not_enabled(text,uuid,uuid)` new | DEFINER, STABLE | same | pg_catalog, pg_temp | trusted tenant and environment, signed-in person, company | owner, `north_star_module_runtime` (**the only new grant**, named by the design) |
Trigger `stock_routes_carry` on `platform.active_release_pointers`. Table: column `carried_from`, one CHECK, one self key. **No existing function is replaced.** No role, permission or table grant.

## Non-blocking notes
1. **Untrue sentence a person reads, not in the record.** The description of the task "Set up stock accounting" still ends "Enable each action again after a new design is published." (`packages/domain/src/bookkeeping/workspace.ts:293`, compiled into `app.authored.json`; comment at 263). It is false now, and who follows it is refused with "already set up". Suggested: "An enabled action stays enabled until a design changes how it works." It needs a release rebuild, so do it with the next packet that rebuilds, and list it until then.
2. **`carry-any-release` can go red for the wrong reason.** With the mutation, the second go-live (`changed`) finds two parents for the take, `first` and `unrelated`, and keeps whichever the scan returns first. If that is `first`, the earlier assertion fails ("a changed action stayed enabled, or an unchanged one did not") and the runner refuses the control, because it wants "an older confirmation ...". The key order is by random release ID, so it can pass here and fail on GitHub (the lane saw it red for the right reason). Fix: compare only company and action in that middle assertion; the last one still checks the parent.
3. The carry compares per row, so ten companies with the same action parse both plans ten times while the pointer is locked and posting waits. Compute each action once. Not measured.
4. A roll back tells nobody which actions go off; only an approval says it. The page then refuses in words, so it is not silent.
5. `dateTimeCaptureChecks.zoneSource` is outside the comparison. Customize can only add such a field, never change its zone, and not on document headers, so no owner can reach it today. Add it if either changes.
6. There is no way to switch an action off, and an unrelated go-live no longer does it by accident. The design says so; the owner should hear it.
7. The carry writes no audit row of its own. The trace is `carried_from` plus the go-live's own record, as designed.

## Generic, drafter, owner rulings
No industry word and no new change kind; it works for any owner-built record that moves valued stock. A draft, by a person or the assistant, can write no row. O1 and O2 are recorded as the owner's to change. Tax, currency and the variance role are not touched.

## Controls
All six remove the protection they name, and each `original` text occurs once. Five are sound; the sixth is note 2. The two re-worded controls in STOCK-ACCOUNT-SETUP-1 keep their mutation; the new expected text belongs to the same protection. `document-books-setup` (BUILDER-ISSUE-BOOKS-1) also goes through a helper this packet changed and was not re-run in the lane; by reading it still dies for its own reason. Add it to the GitHub run. No test, limit or assertion was weakened: `INVENTORY_DOCUMENT_UNAVAILABLE` became the named refusal only where nobody had enabled the action.

## For the integrator (into packet/BATCH-253)
1. **Migration numbers.** 253 ends at 0228. This packet's `0223_unit_stock_books.sql` is byte for byte 253's `0224`: drop it, never keep both. `0224_stock_routes_carry` and `0225_stock_action_not_enabled` take the next free numbers, today 0229 and 0230; RETURN-PART-1 (0227) and ACCOUNT-MAP-1 (0223) want numbers too. Then change the six `file` paths in `STOCK-BOOKS-CARRY-2.expected-red.json`, "(0224)" in `posting-kernel-guarantees.md`, and the record.
2. **Functions.** No collision with OWNER-REPAIR-1 (no migration of its own), UNIT-STOCK-2 (its four replaced functions keep the lookup by release), OWNER-DISTRIBUTION-1 (0225 there adds `inventory_value_costs`, which does not read the enabled rows) or RETURN-PART-1 (it replaces `stock_book_document` and keeps the lookup by `a.release_id`, its 0227:340). Whoever replaces `inventory_book_history` later must move the control `stock-setup-release-key` with it.
3. **"confirm the stock accounts again" becomes false, and git will not say so.** `existing-record-cautions.ts:83-94` tells approver and author that ALL costed takes, returns and receipts are refused after the go-live. After this join only a changed action stops, and `stockActionStopSentences` already names it. If both stay, the approver reads two contradicting lines.
   - `render.ts`: keep both imports in the conflict, but remove the `accounts` lines near 3307 and the import of `stockAccountsCaution`.
   - `record-additions.ts:331`: the author's page. Only "Record the cost of taken stock" changes a take; time and invoice change none. Say it for that box only, about the take and its put back, never about receipts. Correct the comment above the function (it says any go-live).
   - Tests that pin the old words: `record-additions.test.ts:440` (four uses), `owner-clicks-repair.ts:78`, `owner-clicks-add-boxes.test.ts:231`. Rewrite them to the new sentence, do not drop them.
4. **Journeys.** `owner-clicks-add-boxes` confirms the take again after "Record the cost ...": that step must STAY (ruling O2), and it proves "asks again" by clicking. Do not add the receipt there: it is carried and would be refused as already set up. Repair, distribution, sale and starter confirm after their last design and need no change; the comments at `owner-clicks-repair.test.ts:129` and `owner-clicks-add-boxes.test.ts:124` become untrue.
5. **`plain-refusals.ts`:** keep both `INVENTORY_DOCUMENT_COST_ORDER` and `INVENTORY_STOCK_ACTION_NOT_ENABLED`. In `staff-fresh-inflow.ts` only the first refusal (before setup) changes; the one for a person without cost access stays `INVENTORY_DOCUMENT_UNAVAILABLE`.
6. Other conflicts: `ci.yml`, `run-matrix.sh`, `package.json`, `reachability-producers.ts`, `repository-hygiene`, `CLASSIFIED` (1564 there, plus six), the kernel map, and comments with the unit-stock number in `customization-service.ts` and `inventory-posting-service.ts`: take 253's. Shard 187 there already holds two files of about 437 s: give the two new files another shard. Regenerate `schema.snapshot.json` on a C.UTF-8 cluster; do not trust the clean text merge.

## Not verified
No test, control or migration was run. Whether `carry-any-release` fails as described depends on the plan PostgreSQL picks. The time the carry adds to a go-live with many companies. The assistant's words for the new refusal. The clicked journey (slice 4) does not exist yet: "stays on" is proven through the signed-in commands, not a browser.
