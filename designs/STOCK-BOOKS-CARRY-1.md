# STOCK-BOOKS-CARRY-1: an enabled stock action stays enabled when an unrelated design goes live

Design only, no product code. Read on 2026-12-21: `origin/main` `817c849c7`, `packet/BATCH-251L` `cacd284d7`, `packet/UNIT-STOCK-2` `2d908bb89` (contains 251L), `packet/OWNER-REPAIR-1` `48aeaf807`, `packet/OWNER-DISTRIBUTION-1` `6eb7d0592`. Line numbers are on UNIT-STOCK-2 unless a branch is named.
"Action" = a released stock operation (receive, take, put back). "Enabled" = one row in `platform.stock_document_routes`.

## 1. What exists today

**The gap is real on every branch above.** No unmerged packet fixes it.

- The row's key is company + **release** + action: `db/migrations/0165_document_stock_books.sql:4-9`. Lines 1-3 say it on purpose: "A release change requires fresh setup". `0193_stock_account_setup.sql:16-18` repeats it.
- Only `stock_enable_document_books` (`0169_document_receipt_books.sql:12-29`) writes rows, called by the company task "Set up stock accounting" (`ledger_apply_stock_setup`, 0193:34). Nothing writes one at go-live.
- Three database checks look the row up by the current release: the cost read `inventory_book_history` (`0221_unit_stock_custody.sql:93-98`; 0166:182 on main), the check before moving stock `stock_check_document` (`0222_unit_stock_books.sql:15`) and the journal `stock_book_document` (0222:66).
- The accounts are not lost. They are stored per company, once, and cannot be changed (`stock_accounting_companies` 0104:2, `stock_cost_of_sales_accounts` 0164:4, immutable triggers). So today the owner retypes a choice that can have only one answer.
- A test pins today's behaviour: `test/postgres/stock-account-setup.test.ts:1012-1041` publishes an unrelated record type ("Shelf note") and requires the receipt to be refused.
- Built-in goods receipts and shipments are not affected: they use the older enrolment (`stock_check_fresh`), not these rows.

**Why the page says "Access denied".** `inventory_book_history` answers NULL both when the action is not enabled and when the person lacks a read. `readStockCosts` turns NULL into `unavailable()` (`packages/postgres-provider/src/document-stock-cost-inputs.ts:124`), the code `INVENTORY_DOCUMENT_UNAVAILABLE` has no sentence (`apps/web/src/plain-refusals.ts`), and the review page falls through to `OPERATION_PERMISSION_DENIED` (`apps/web/src/surface-runtime.ts`, end of the `prepareIssueConfirmation` catch).
The person's own permission for the action is checked earlier: `prepareIssueConfirmation` runs `previewTaskEligibility` before the engine is asked (`packages/runtime/src/semantic-operation-gateway.ts:1701`).

**Precedents for work inside the go-live switch.** `progress_chain_activation` (`0149_progress_chain.sql`) stores a per-release fact when the pointer moves. `booking_stock_activation` (0222:234-242) compares the outgoing and incoming release there. The switch runs at READ COMMITTED (`release-activation-service.ts:2726`), and the setup task holds the pointer FOR SHARE, so a setup that was first has committed and is seen.

## 2. Options

**A. Carry the row at the switch.** When the pointer moves from R1 to R2, copy each enabled row of R1 to R2 if the action means the same in both.
- Cost: one migration (a column, a pure compare function, a trigger). The three checks above stay as they are.
- Could break: go-live, if the trigger raised an error. It must only ever copy or not copy.
- Goes wrong when the comparison leaves out something that matters: an action then keeps posting after a change nobody was asked about. Section 3 lists what is compared and what is not.

**B. Key the row by the action's content, not by release.** Each check computes a fingerprint of the current definition.
- Cost: rewrites the three money functions, the setup task and its read, and `published-stock-books-facts.ts:75`; the release catalog is parsed again on every posting.
- Could break: UNIT-STOCK-2 replaces two of the same functions whole, so the two would collide.
- Goes wrong when a design returns to an old definition months later: the action comes back on by itself, although it was off in between.

**C. Ask during design approval** ("keep stock accounting for these three actions?").
- Cost: a new approval field, its replay, and a rule for who may answer. An approver need not hold `stock_setup`, which is given only by name.
- Goes wrong when the approver lacks that permission: either the go-live waits for a third person, or someone without the permission decides about accounts.

## 3. Decision

**Option A, plus a separate named refusal.** It is the only one that leaves every posting check untouched. The owner's confirmation remains the only way an action is ever switched on; the trigger can only continue it, one release at a time.

**The same action, exactly.** `stock_action_meaning(plan, action)` is built from the release's stored storage plan. It must be non-null and equal on both sides. It holds:
1. The action's whole `documentStock` block: binding version, effect, cost method, record type, lines link, from and to states, every role and option, and `costObjectLink`.
2. For a put back, also the whole block of the take it reverses.
3. For every field either block names: record type, field, column, database type, kind, bounds (decimals, length) and time rules.
4. For every link either block names: its record types on both ends and its column.

| Change in the new design | Result |
|---|---|
| Another record type, page, list, role, report or bill; a note field on the same record; a new label | stays enabled |
| Another stock action added, or a unit linked to stock | stays enabled |
| An approval put on a move; who may press the action | stays enabled: permission and approval, checked on every use |
| Which field is the quantity, unit cost, currency, item, location or date | **asks again** |
| Cost method, direction, from or to state, lines link | **asks again** |
| Decimals or kind of one of those fields; what a link points at | **asks again** |
| "Record part costs in each job's profit" switched on (`costObjectLink`) | **asks again** for that take **and its put back** |
| Action removed, and later added back | **asks again**: the chain is broken |
| Chosen accounts | cannot change. An inactive account already holds the journal (`missingMap`, 0222:135) |

**Left out of the comparison, on purpose:**
- `dependencySetRoot` and `members`: they belong to the whole release and change when *another* stock action is added. Comparing them would bring the gap back.
- `reads`: which reads a person needs. `inventory_valued_route` checks the new release's own list on every use.
- Option lists of an enum (a new currency or status), labels, defaults, and fill or calculation rules. **Known limit:** a design that changes how the unit cost is *filled in* keeps the action enabled. The design is still approved, and the confirmation page still shows each unit cost.

**Going back to an earlier release.** Rows of that release are still there, so what the owner enabled then is enabled again, as today. An action first enabled later is carried back only if it means the same.

**Trace.** A carried row stores `carried_from` (the release before). A foreign key to the same table makes a carried row impossible without its parent, so every chain ends at a row the setup task wrote with its own audit record.

**The refusal.** A new read answers "not enabled" only to someone who may press the action *and* holds every read its cost needs, in that company. Everyone else gets the same "Access denied" as now. The sentence:
> Stock accounting is not switched on for this action, so nothing was moved or posted. Ask the person who sets up stock accounts to open the company page and use Set up stock accounting.

It names no account, amount, person or record. A separate function is needed: making `inventory_book_history` return a third answer would break its other reader, `frozen-cost-book.ts` on OWNER-DISTRIBUTION-1, which treats any answer as a cost book.

**OWNER (build may start on the recommendation; both are small to change before release):**
- **O1.** May an unchanged action stay enabled after a go-live approved by somebody who does not hold the stock setup permission? *Recommended: yes.* It gives nobody a new permission and uses the accounts you confirmed. Alternative: carry only when the approver holds `stock_setup`; stock work then stops after other approvals, as today.
- **O2.** Should switching on "part costs in each job's profit" ask you again? *Recommended: yes*, because it changes what each journal line says, even though the accounts are the same. Alternative: carry it, since the design approval already states it.

Tax, currency rules and the variance role (ADR-0093:431-451) are not touched.

## 4. BUILD BRIEF

Base: `origin/main` once batch 251 and UNIT-STOCK-2 are on it. To start earlier, branch from `packet/UNIT-STOCK-2` and rebase; the SQL does not depend on its function bodies, the control in 0221 does. Migration numbers are provisional (0222 is already claimed twice). All of `db/migrations/**` is Critical: a read is owed.

### Slice 1: carry (smallest useful slice)
- **New `db/migrations/02xx_stock_routes_carry.sql`:**
  - `ALTER TABLE platform.stock_document_routes ADD COLUMN carried_from uuid`, last and nullable, so the existing five-value INSERT still works; the self foreign key `(tenant, environment, company, carried_from, operation_id)`; `CHECK (carried_from <> release_id)`.
  - `north_star_internal.stock_action_meaning(plan jsonb, op text) RETURNS jsonb`, IMMUTABLE. Collect ids with `jsonb_path_query(jsonb_build_array(block, issue), 'strict $.**')`, so a role added later is compared without an edit.
  - `north_star_internal.stock_routes_carry()`, a SECURITY DEFINER trigger function. Return at once if the outgoing release has no row (no plan is parsed). Use `NEW.tenant_id` and `NEW.environment_id`, never a setting. Compare with `=`, so NULL never carries. `ON CONFLICT DO NOTHING`. No RAISE.
  - `CREATE TRIGGER stock_routes_carry AFTER UPDATE OF release_id ON platform.active_release_pointers FOR EACH ROW WHEN (OLD.release_id IS NOT NULL AND NEW.release_id IS DISTINCT FROM OLD.release_id)`.
  - `REVOKE ALL` on both functions from PUBLIC. **Permission: none. Grant: none. Role: none.**
  - No backfill: an action already off needs one last confirmation. Filling it in would switch on something nobody confirmed for that release.
- `test/postgres/stock-account-setup.test.ts:1012-1080`:
  - After "Shelf note" the waiting receipt now posts without setup, and the row names its parent.
  - Then publish a release whose receive block differs, and require the refusal.
  - Keep the "second, different pair" case on *that* release: it needs an action with no row.
- `test/helpers/stock-setup-fixture.ts` `storedStockSetup`: return `carried_from`.
- `test/evidence/STOCK-ACCOUNT-SETUP-1.expected-red.json`: `stock-setup-release-key` and `stock-setup-already-chosen` keep their mutations; their claims and expected texts move to the changed-action release.
- New `test/postgres/stock-routes-carry.test.ts`: every row of the table in section 3 that a fixture can publish; two companies with different enabled actions; going back a release; an action removed and added back; a setup and a switch at the same time.
- Comments that become untrue: 0193 and 0165 are applied migrations, so leave them and say so at the top of the new file. Update `published-stock-books-facts.ts:19-21` and add one row to `docs/architecture/posting-kernel-guarantees.md` (keep it under sixty lines).
- Regenerate `db/schema.snapshot.json` from CI.

### Slice 2: the plain refusal
- **New `db/migrations/02xx_stock_action_not_enabled.sql`:** `north_star_internal.stock_action_not_enabled(op text, c uuid, r uuid) RETURNS boolean`, STABLE SECURITY DEFINER. True only if `inventory_valued_route(op,c,r) IS NOT NULL` **and** the company is enrolled **and** there is no row; false otherwise. **One grant:** EXECUTE to `north_star_module_runtime`, the same as `inventory_book_history` (0101:99); nothing to PUBLIC.
- `document-stock-cost-inputs.ts:124`: when there is no snapshot, ask this function in the same transaction. True throws `InventoryPostingError('INVENTORY_STOCK_ACTION_NOT_ENABLED', sentence)`; anything else stays `unavailable()`.
- `inventory-posting-error.ts`: the new code. `plain-refusals.ts` `PLAIN_STOCK_REFUSAL_CODES`: the new code (OWNER-DISTRIBUTION-1 adds one line to the same set; keep both).
- Tests: `apps/web/test/surface-runtime-contract.test.ts` (sentence shown, 422). In PostgreSQL, a person missing any one read, and a person missing the action's own permission, each get exactly the answer they get when the action *is* enabled.

### Slice 3: say it before go-live, and correct the wording
- `packages/customization/src/render.ts` (`lineStockSentences`, 2936): when a block that values stock changes, add: "Where a company has stock accounting switched on for "<action>", it stops when this goes live, until the accounts are confirmed again." Compare the same parts as `stock_action_meaning`, and run one shared list of cases through both so they cannot drift.
- `render.ts:2962` and `apps/web/src/component-registry.ts:2558` say an administrator must enable the action "for the published version". Replace with "must enable this action once; it stays on until a design changes how the action works".
- `stock-setup-review.ts` `stockSetupTaskInputReview.suggestions`: list actions that still need confirming first. The read already returns `routes`.
- No migration, permission or grant.

### Slice 4: the clicked journey
New `test/postgres/owner-clicks-stock-carry.test.ts`, reusing `test/helpers/owner-clicks-*.ts` without editing them:
1. From a blank company: warehouse, supply designs, a sale record whose lines take stock, books, chart. Enable **receive only**.
2. Receive 10 at CAD 2.50. Press Take: the page shows the sentence, and stock is still 10.
3. Enable take. Take 3.
4. Design an unrelated record ("Shelf note"), approve it, wait until it is live. **Do not open the company page.**
5. Receive 5 at CAD 3.00, take 2, put those 2 back.
6. Read Stock by item, Inventory value and account 1200 on the trial balance: all three agree, and nothing is "unvalued".
7. In storage: rows for the new release name the old one, and the only setup records are the two clicked.

Afterwards OWNER-REPAIR-1 and OWNER-DISTRIBUTION-1 may choose accounts *before* their last design; mark gap 3, and gaps 6 and 7, as closed there.

### Rules to keep
- Never weaken the three lookups by release. The carry adds a row; it never loosens a check.
- Only a person switches an action on (`stockSetup.personOnly` stays). The AI drafter can draft any design, but no draft can write a row.
- Rows stay immutable: nothing is updated or deleted, and there is no "off" switch in this packet.
- No industry word in runtime code.

### Expected-red controls
| Name | Remove | Must go red |
|---|---|---|
| `carry-ignores-meaning` | the meaning comparison in the INSERT | a receipt whose unit cost now comes from another field posts without a new confirmation |
| `carry-ignores-original-take` | `issue` from the meaning | a put back stays enabled after its take changed |
| `carry-ignores-field-shape` | `fields` from the meaning | a price field with other decimals stays enabled |
| `carry-any-release` | `release_id` from the source rows (use any older release) | an action removed and added back is enabled by itself |
| `carry-missing` | the trigger | the receipt after "Shelf note" is refused |
| `not-enabled-tells-everyone` | the `inventory_valued_route` test in the new read | a person missing one read learns that accounting is off |
| `stock-setup-release-key` (existing) | release from the cost read's lookup | a changed action posts on the old row |

### What can run at the same time
Slices 1 and 2 share no hand-written file, only the generated snapshot and a migration number, so two lanes can start together. Slice 3 shares no file with them, but `render.ts` and `component-registry.ts` are also edited by 251L, UNIT-STOCK-2, RENTAL-FORMS-1 and APPROVAL-FORM-1: start it after those land. Slice 4 needs 1 and 2. BILL-SHIPPED-1 may change the take's block; that is safe, and such a change will correctly ask again.

## 5. What I could not settle by reading
- **Only a model was run.** I ran the column, compare function and trigger in a throwaway PostgreSQL 16 on hand-made plans, not on the repository's schema or a real release. It behaved as the table says for an unrelated change, another price field, other decimals, a new link target, the job profit link, a removed action and going back a release. A setup racing a switch was not run.
- **Do action IDs always survive a package upgrade?** Customize changes keep them. If an upgrade renames one, the owner is asked again: safe, but annoying.
- **A changed action by clicking.** The "part costs in each job's profit" edit exists on the Customize screen (`customize-screen.ts:5237`); I did not confirm the signed-in Builder reaches it. The journey therefore proves "stays on", and the PostgreSQL test proves "asks again".
- **After a refused take** the prepared slip should stay and can be confirmed once the action is enabled. The journey must check it.
- **How the AI assistant words the new refusal.** It calls the same `prepareIssueConfirmation` (`packages/operations-agent/src/session.ts:1900`); I did not trace its text.
