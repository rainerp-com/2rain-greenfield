# LEDGER-STARTER-3 — every new account role tonight's designs need, added once, plus Canadian starter chart v3
Critical (`db/migrations/**`). INV-VALUATION P2. Base `origin/packet/TRAIN-3` `5ea65f0fd`. Migration 0141. Stops taken: none (STOP (a) is the merge gate below).
Status: BUILT (owner ratification of role names owed before merge; review owed)
CI tier: full (pending)

## For the owner: the ten permanent role IDs (ADR-0093 door 2; one-way, never renamed or reclassed)
| Role ID (`northstar.ledger:role.`…) | Kind (class, normal balance) | Plain name (starter v3 account) | Design that needs it |
|---|---|---|---|
| `work_in_progress` | Asset, debit | Work in progress (1250) | INV-VALUATION (work orders, P9/P11) |
| `accumulated_depreciation` | Asset, credit (contra-asset) | Accumulated depreciation (1590) | REVREC-ASSETS Q2 / amendment 2 |
| `asset_disposal` | Income, either sign | Gain or loss on asset disposal (4600) | REVREC-ASSETS Q2 / amendment 2 |
| `purchase_price_variance` | Expense, either sign | Purchase price variance (5100) | INV-VALUATION D5 (shared with PROCURE-TO-PAY D14) |
| `labour_applied` | Expense, credit (contra-expense) | Labour applied (5200) | INV-VALUATION D8 |
| `production_variance` | Expense, either sign | Production variance (5300) | INV-VALUATION (work-order close) |
| `inventory_adjustment` | Expense, either sign | Inventory adjustments (5400) | INV-VALUATION (count/adjust loss and gain, D4) |
| `depreciation_expense` | Expense, debit | Depreciation (6200) | REVREC-ASSETS Q2 / amendment 2 |
| `exchange_realised` | Expense, either sign | Realised exchange gain or loss (6800) | GL-CLOSE-FX D3 (FX D1 signed 2026-12-11) |
| `exchange_unrealised` | Expense, either sign | Unrealised exchange gain or loss (6810) | GL-CLOSE-FX D3 |

On the statements (class-driven today; ACCT-STATEMENTS-1 subtotals by role): the two assets on the balance sheet
(accumulated depreciation nets against equipment); asset disposal under other income; PPV, labour applied, production
variance and inventory adjustments within cost of sales; depreciation and both exchange lines under operating/other
expenses. Accountant to confirm placement (INV read amendment 10). GL-CLOSE-FX's note puts the two exchange roles in
FX-1's own migration (M-FX-CORE); per the charter they are added here instead, so the owner ratifies one list.

## Claims
1. Migration 0141 adds exactly these ten core roles, none a control role; ADR-0093 §3 (amendment 2026-12-11) lists the same rows in the same order and the architecture pin reads both (40 roles: 13/8/3/4/12).
2. Starter v3 = v2 plus one account per new role; v1 and v2 rows are byte-identical across the migration.
3. A company set up on v2 before 0141 has the same chart after it, still posts, and maps a new role by adding an account (Put account with the role name as kind; kind fixed thereafter). Nothing creates accounts automatically (REVREC read amendment 16); a later posting packet holds as "unmapped role" until the account exists. Re-running "Set up chart" with v3 on an existing chart refuses `ledger.chartCodeTaken`, by design.
4. Protected WIP designation: `platform.stock_wip_accounts` names a work-in-progress-kind account of an enrolled company that is already an origin designation, so the existing writer gate (0103) refuses any unclaimed journal on it. Insert-only, RLS forced, no grants, no issuer yet (the production packet owns it).
5. A non-enrolled company's manual journals to cost of sales and to work in progress still post (INV read amendment 11 control).
6. No writer, planner, operation or TypeScript role list changes.

## Decisions
- Normal balances: PPV, production variance, inventory adjustment, asset disposal, both exchange roles "either sign" (like rounding_difference; the designs move them both ways); labour applied credit (contra-expense, offsets wages); accumulated depreciation credit (contra-asset).
- `accumulated_depreciation` seeded non-control: the control column admits only the customer/supplier subledgers. Its manual-journal refusal (opening allowed) is ASSET-REGISTER-1's writer change (REVREC read amendment 11); nothing posts it before then.
- New roles are not added to `counterRoles` (open-item.ts) or the posting-role pickers: each is engine-owned or admitted by its consuming packet (ACCT-DOC S2 for asset_disposal proceeds).
- WIP designation as its own insert-only table, not a column on the immutable `stock_accounting_companies` (no enrolment-function change).
- Migration named `ledger_starter_roles` (no digit) so the ledger pin's `_ledger_[a-z_]+` file filter reads it.
- Schema snapshot: local regeneration plus additions only; the two `attest_booking_approval` overloads kept in CI catalog order (as TRAIN-3). Fresh-tenant replay snapshot regenerated: identical.
- Clone was shallow; `git fetch --unshallow` fixed 23 history-reading unit reds (no code change), as TRAIN-3 recorded.

## Controls (test/evidence/LEDGER-STARTER-3.expected-red.json; `check-expected-red.sh --run`: 5/5 killed)
- `starter-v3-leaves-v2` -> claim 2 · `role-sign-pinned` -> claim 1 (architecture pin and PostgreSQL) · `wip-designation-kind`, `wip-designation-is-origin`, `wip-designation-enrolled` -> claims 4, 5.

## Gates (local, tree `183f5b4ea`)
- typecheck, eslint, prettier green; `regen-shared --check` green (CLASSIFIED and table count regenerated).
- `test:unit` 1542/1542 after regen (first run 23 red, all shallow-clone `git show`); `rental-customize-discovery` 52/52, slowest step 41.7 s (limit 90 s unchanged).
- Architecture: ledger-journal-core, tenant-completeness, module-press-law, expected-red-live-target (4 controls pinned by hand), test-reachability, repository-hygiene green except 3 Docker-only tests (no Docker in the sandbox; full suite hung in its Docker leak harness).
- PostgreSQL 16 (apt, fake-docker): `ledger-starter-roles` 8/8 (new, postgres-64, 2 s), `ledger-books-by-hand` 50/50 (v3 through the real Set up chart operation), `stock-ledger-gates` 7/7, `ledger-journal-core` 41/41, `stock-accounting-rails` 18/18.
- `check-expected-red` validate OK (1917 entries, 151 manifests). Full CI not run (charter: no full CI, no PR).

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-starter-roles.test.ts` -> 8 pass.
2. In a fresh company with books started: Bookkeeping -> Set up chart, starter `canada`, version `3`, `CA` -> the v2 accounts plus 1250, 1590, 4600, 5100, 5200, 5300, 5400, 6200, 6800, 6810.
3. In a company already on v1/v2: Bookkeeping -> Put account, code 1250, kind `work_in_progress`, label "Work in progress" -> it appears; existing accounts and entries are unchanged.

## Filed
- Merge gate: owner ratifies the ten names (this table) before merge; then ASSET-REGISTER-1 and FX-1 drop their own role/starter work and depend on this packet.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "LEDGER-STARTER-3",
  "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964",
  "head": "183f5b4ea2961ac1a34227ccfb39f4c44b19a132",
  "changedPaths": [
    "db/migrations/0141_ledger_starter_roles.sql",
    "db/schema.snapshot.json",
    "docs/decisions/ADR-0093-ledger-and-posting-rules.md",
    "test/architecture/expected-red-live-target.test.ts",
    "test/architecture/ledger-journal-core.test.ts",
    "test/architecture/tenant-completeness.manifest.json",
    "test/evidence/LEDGER-STARTER-3.expected-red.json",
    "test/postgres/ledger-books-by-hand.test.ts",
    "test/postgres/ledger-starter-roles.test.ts"
  ],
  "symbols": []
}
```
