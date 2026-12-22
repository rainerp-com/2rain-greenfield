# OLD-PRS-1 — what the old open pull requests still hold

Read 2026-12-22: `origin/main` `817c849c7`, `packet/BATCH-251L` `cacd284d7` (open as #350). 27 PRs (all open ones but 266 and 350).
Compared by meaning, by reading. No test was run. Nothing was closed or commented on.

## 1. What exists today (short)
- Most old work reached `main` through trains and redos, so the old PR never closed. BATCH-251L changes no verdict below.
- Old branches are 3,000 to 9,700 commits behind `main`. None should be merged as it stands.
- Still missing on `main`, checked in code:
  - decimal, money, quantity, currency, long-text fields on built-in records (`packages/customization/src/apply/field.ts:120-127`, `packages/compiler/src/logical-fields.ts:36-39`);
  - an Address field on a line (`apply/field.ts`, "Lines cannot have Address fields.");
  - goods sent back to a supplier (no `supplierReturn` / `vendor_return` anywhere in `packages` or `db`);
  - a running-charge list column (no `runningCharge` in `packages`);
  - discounts on billed lines: priced lines are refused by Bill and billing plans (`canonical-model/src/document-generation.ts:1063`, `compiler/src/billing.ts:314`);
  - billing clocked hours (`timeEntries` is only a total source, `line-totals-schema.ts:716`).

## 2. Options
- A. Rebase and merge the old branches. Costs re-doing months of renumbering; breaks migrations, reader rungs, shard lists; goes wrong where a redo already landed (billing rules, linked move) and two designs would then both exist.
- B. Close all; write short packets for what is missing, using the old branch as a quarry. Costs a fresh build; goes wrong if a branch is deleted before its tests and notes are copied.
- C. Leave them open. Costs nothing now; goes wrong when a lane reads an old design as current, or rebuilds landed work.

## 3. Decision: B
Close or ask, never merge. **Keep the branches** when closing. Carry the design notes `main` already cites (packet NOTES-CARRY) first or soon after.

| PR | Verdict | Why (proof on `main`, or what is missing) |
|---|---|---|
| 23 STOCK-COUNTS | close; revive SUPPLIER-RETURN | Counts redone: `docs/execution/packets/STOCK-COUNTS-2.md`, `-fixes.md`. Its bundled RETURNS (returns against sales and purchase orders) is absent. Customer side: whole-slip put-back (`BUILDER-STOCK-RETURN-1.md`), part returns belong to BILL-SHIPPED-1. Supplier side: missing, still in design `X26-PURCHASING-COMPLETE.md`. |
| 34 REPORTS-HOME | close | Today page: `packages/domain/src/app/today.ts`. Aging and balances: `X38-STATEMENTS-S1.md`; printable statement: `-S2.md`. |
| 128, 129, 130, 131 CI-3 controls | close | Marked "evidence only, leave unmerged"; CI-3 is on main (`packets/CI-3.md`). |
| 142 CI-10 docs fast path | close | Partly replaced: docs-only pushes to main run quick (`.github/scripts/ci-selection.mjs` `docsOnly`). A PR still runs the whole quick tier; small gain, and queue entries need full CI anyway. |
| 155 X23 line residuals | close; revive EXT-FIELDS-1, LINE-ADDRESS-1 | Links from purchase and sales orders replaced by `BUILTIN-LINKS-1.md`. Extra field kinds, line addresses, and links from items and locations are still refused. |
| 231 LIST-SEARCH-2 (STOP record) | close | Replaced by the typo-vocabulary design, being built in #266. |
| 235 LINKED-STEP-MOVE design | close | Built as `LINKED-MOVE-REDO-1.md`. Carry the note (code cites it). |
| 237 LINKED-STEP-S2 | close | Landed: `db/migrations/0139_linked_step_return.sql`, `packets/LINKED-STEP-S2.md`. |
| 238 PORTAL-KIOSK design | ask owner | Nothing built. Question 1. |
| 240 BILLING-RULES design | close; revive PRICED-SUPPLY | Line discounts and no-charge redone (`BILLING-RULES-REDO-1.md`). Discounts on billed lines, added charges, progress schedule, retainage, margin on a line are not. Carry the note. |
| 241 LIST-SEARCH-TYPO design | close after #266 lands with its note | #266's migration cites the note, which exists only on this branch. |
| 242 LINKED-STEP-MOVE-S1 | close | Replaced by `LINKED-MOVE-REDO-1.md`, which names what it did not take (migration 0141 join table and its page block). |
| 243 AI-EMPLOYEE design | ask owner | S1 is built (`0156_ai_employee_accounts.sql`) from a note and ADR that are not on main. Carry both; question 2 on later slices. |
| 244 AI-MEMORY design | ask owner | Nothing built. Question 2. |
| 250 FAB-PROJECT-AUDIT-1 | close | `docs/execution/audits/FAB-PROJECT-GAPS.md` (newer) and `test/unit/fab-project-discovery.test.ts`. |
| 256 FAB-GAPS-2 | close | `packages/canonical-model/src/derived-division.ts`, `packets/FAB-GAPS-2.md`. |
| 258 CI-FLAKES-1 | close | Merged by train (`18e09fbdc`). |
| 259 BILLING-RULES-S1 | close | Replaced by `BILLING-RULES-REDO-1.md` ("#259 is not merged"). Rest is in PRICED-SUPPLY. |
| 260 CROSS-RECORD-RULES-S1 | close | `packages/customization/src/guard-move.ts`. |
| 261 RUNNING-CHARGE-1 | close; revive RUNNING-CHARGE-2 | Absent. Stopped on a 3 s page budget; its fix never had a green full run. |
| 264 COMPILE-PERF-1 | close | Merged by train (`b52d7e132`). |
| 265 AI-EMPLOYEE-S1 | close | `db/migrations/0156_ai_employee_accounts.sql`, `postgres-provider/src/ai-employees.ts`. |
| 271 FAB-GAPS-3 design | close; revive PROJECT-BILL | Slices 1-4 and costed stock are on main (`FAB-GAPS-3-S1.md`, `TIME-TOTALS-1.md`, `line-stock.ts` `withCost`). Billing clocked time and the issued-cost total are not. Carry the note. |
| 280 DISCOVERY-FLOW | revive (small, keep or redo) | `test/helpers/discovery-step.ts` absent; `fab-project-discovery.test.ts:420-430` still fails when a new kind is merely registered. |

### Packets on main whose status says STOP or STOPPED
| Record | Finished later? |
|---|---|
| BATCH-249D, BATCH-249E | yes: 249G and 249F |
| BATCH-249F (BUILT, one stop) | yes: 249G |
| BILLING-BINDINGS-1B | yes: `BILLING-BINDINGS-1B2.md` INTEGRATED |
| COST-OBJECT-SOURCES-2 (labour cost) | yes, once #350 merges: LABOUR-COST-1 (main), LABOUR-COST-2 (251L) |
| FIXED-ASSETS-1 | mostly: `FIXED-ASSETS-WIRING-1.md`. A Customize source for an asset (FIXED-ASSETS-3) is not built |
| INTERCOMPANY-2 | mostly: company-page Tasks, ruled enough in `ACCOUNTING-WIRING-2.md` (ruling A). An owner-built record posting the step is not built |
| RATED-SOURCES-1 | no: merging `bindRatePlan` into calculated quantities still needs its own design (`RATED-SOURCES-2.md`) |
| X3-GUARDED-MOVES | code landed; **A10 still owed**: verification skips guarded moves (`release-verification-service.ts:1828`) |
| pur-2c | yes in substance: receipts post today (`postgres-provider/src/goods-receipt.ts`) |

### OWNER questions
1. Customer portal and shop-floor kiosk (#238): still wanted? Recommendation: not before the purchase, sale, rental and repair journeys; close the PR, keep the branch.
2. AI employee beyond its account, and AI memory (#243, #244): continue? Recommendation: park both until those journeys pass.

Also marked OWNER inside the packets: the variance ledger role (SUPPLIER-RETURN later slice), tax on a discount (PRICED-SUPPLY), who gets any new permission.

## 4. Build briefs
Base: `main` after #350. Every packet: record in `docs/execution/packets/`, industry-neutral names, no check or limit weakened, AI drafter and screen form take the same change, migration numbered at merge.

**NOTES-CARRY** (docs only; do first)
Copy from the old branches into `docs/design-notes/`: LINKED-STEP-MOVE, BILLING-RULES, FAB-GAPS-3, AI-EMPLOYEE (+ its ADR, numbered), LIST-SEARCH-TYPO (+ measurement, unless #266 does).
Head each "historical; see <record that replaced it>". Migration/permission: none. Red control: none. Proof: `scripts/check-records.sh`.

**SUPPLIER-RETURN-1** (stock, money; Critical)
Slice 1: send back received, not-yet-billed quantity from a receipt line, at that line's frozen cost. Later: credit for billed goods (variance role OWNER).
Files: `postgres-provider/src/inventory-posting-service.ts` (new role), `goods-receipt.ts`, received-quantity rebuild, `domain/src/app/` purchasing. Quarry: `packet/STOCK-COUNTS` `RETURNS.md` V1-V5.
Migration: one, for the posting role. Permission: a new "return to supplier", given to nobody by default.
Rules: never below zero received or on hand; billable = received - returned - billed; replay-safe.
Red: drop the received floor → over-return passes; drop the rebuild's return leg → rebuild differs from live.
Journey: receive 10, return 3, bill 7; a second bill and an 8th returned unit are refused.

**EXT-FIELDS-1** (money storage; no migration)
Slice 1: decimal, quantity, long text on item, location, party, purchase and sales order. Slice 2: currency and money. Slice 3: links from items and locations to shared records (`linkableBuiltInHeader`).
Files: `customization/src/apply/field.ts`, `compiler/src/logical-fields.ts`, `customization/src/targets.ts`. Quarry: `packet/X23-LINE-RESIDUALS` G4-S1 tests.
Migration, permission: none. Rules: line tables and posting records stay refused; engines ignore the fields.
Red: remove the built-in eligibility check → a posting record takes a field. Journey: add "thickness" to item, save, receive and sell it; value unchanged.

**LINE-ADDRESS-1** (permission, grant SQL; Critical; after EXT-FIELDS-1, same `field.ts`)
Files: `apply/field.ts`, `compiler/src/address.ts`, `postgres-provider/src/address-geocodes.ts`; quarry X23a and its `0089_address_line_pin_reuse.sql`.
Migration: digest index plus one SECURITY DEFINER pin-reuse function, EXECUTE to `north_star_runtime` only. Reader rung: one.
Rules: header's company scopes the provider call; coordinates never leave enrichment.
Red: remove the company match in the function → another company's pin is reused. Journey: a line address, saved and pinned.

**RUNNING-CHARGE-2** (permission read; Critical confirm read)
Re-port #261 onto today's billing binding; keep its per-viewer quote grant: no grant means no column, never zero.
Files: old branch `billing-running-charge.ts`, `runtime/src/page-batch.ts`, its `0138_billing_quote_terms_page.sql` (renumber), list view change kind.
Migration: one definer function, EXECUTE to `north_star_runtime`. Rules: keep the 3 s budget and the 50-row cap; measure before porting the rest.
Red: drop the company predicate in the terms function → another company's rate shows. Journey: two records, two rates, two amounts; a viewer without the grant sees no column.

**PRICED-SUPPLY-1** (money; Critical; not with PROJECT-BILL: both edit `document-generation.ts`)
Slice 1: Bill accepts priced source and target lines; no charge, percent off, amount off apply once and are kept on the line. Later: billing plans, added charges, progress schedule, retainage.
Files: `canonical-model/src/document-generation.ts` (`billProblem`), `line-pricing.ts`, `compiler/src/billing.ts`, the draft supplier in `postgres-provider`.
Migration: none expected. Permission: none. Rules: round half to even once; stored = posted; discount never applied twice. Tax base: OWNER.
Red: skip pricing in the supplier → billed amount is gross. Journey: 10% off a line, Bill, issue; journal equals the page.

**PROJECT-BILL-1** (money; Critical; after PRICED-SUPPLY-1)
Slice 1: bill ended clocked hours × a chosen rate onto an invoice, each entry once. Slice 2: total of cost issued from stock on the record.
Files: `document-generation.ts`, `line-totals-schema.ts`, `apply/document-generation.ts`; note FAB-GAPS-3 §6-§7.
Migration: one if the claim table needs it. Permission: billing right only; pay rates stay by-name. Coordinate with BILL-SHIPPED-1's "once per source" block.
Red: remove the once-only claim → the same hour bills twice. Journey: clock 2 h, bill 2 × rate, bill again gives nothing.

**DISCOVERY-FLOW-2** (test only; any time)
Port `test/helpers/discovery-step.ts`; use it in the fab, logistics and rental discovery tests. No migration or permission.
Red: a registered kind that used to draft stops drafting → still fails. Proof: `node --import tsx --test --test-concurrency=1 test/unit/*-discovery.test.ts`.

Parallel: NOTES-CARRY, DISCOVERY-FLOW-2, SUPPLIER-RETURN-1, EXT-FIELDS-1, RUNNING-CHARGE-2, PRICED-SUPPLY-1 can run together (they share only the derived list files). LINE-ADDRESS-1 and PROJECT-BILL-1 follow.

## 5. Not settled by reading
- Whether any old test still passes on `main`; nothing was run.
- Whether "Customer accounts" open-order value per customer (#34) exists in another form; not judged worth a packet.
- Whether part returns (BILL-SHIPPED-1) should also cover the supplier side; if so, merge SUPPLIER-RETURN-1 into it.
- Several landed records still read "CI RUNNING" (LINKED-STEP-S2, CI-FLAKES-1): stale status lines, not open work.
- A10 (guard witnesses) and the `linked-move-atomic` control that does not remove atomicity: owed, and not from any open PR.
