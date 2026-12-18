# FOREIGN-CURRENCY-1 — the settlement maths for foreign-currency invoices and bills; the ledger half stops on held branches

Status: STOP (the ledger half needs the already-built but held FX-1 and ME-1a branches; a second copy in the shared ledger writer would duplicate them)
CI tier: pending full
Merge: only after owner approves the rulings below
Critical paths: none · Branch `packet/FOREIGN-CURRENCY-1` from `3071170a5` (batch-240) · Stops: this one (AGENTS §3 (b))

## What exists today, what is missing, what this slice builds
- Exists on main: documents and open items carry a currency (`ledger_entries.currency_code`, `ledger_currencies` with ISO minor units, 0071:23-29); every entry is in ONE currency, with no base amount and no rate.
- Exists on main: the dated rate table and lookup (`platform.dated_factors`, `dated_factor_on`, 0142, FX-RATES): owner-dated rows, missing refuses `ledger.rateMissing` (never 1), older than 5 days refuses `ledger.rateStale`.
- Built but held, not on main: company home currency (`packet/ME-1a`, 0141) and home amounts on every ledger line in the one writer (`packet/FX-1`, 0143). Orchestrator ruling 2026-12-11 on FX-1-confirm: "re-cut 0143 on main's writer bodies at landing ... Landing is HELD". Writer order: ME-3a, ACCT-DOC-CORE, REVERSE-1, ME-3b, FX-1.
- Missing: an owner action to type in rates (FX-2), posting a foreign invoice or bill at the document-date rate (FX-3b, needs FX-1), the realized gain/loss entry on settlement (FX-3b), a gain/loss designation, period-end revaluation (FX-4).
- Why STOP: items 1-3 of the brief are ME-1a + FX-1 + FX-2 + FX-3b of the signed GL-CLOSE-FX design. Building them here means adding a second home-currency column and a second conversion in `ledger_write_entry`. Design-read amendment 9 says "one column, one owner". The FX-1 landing is held by the orchestrator (AGENTS §3 STOP (b)). ADR-0093 still says "no conversion": the D1 amendment is owed by a docs lane.
- Built (smallest slice that collides with nothing): `packages/canonical-model/src/fx-settlement.ts`. This is the pure money core FX-3b will call, the same pattern as BC-0's `clearing-relief.ts`. It freezes the base amount at the document-date rate, settles at the settlement-date rate, works out the realized difference and its sides, and refuses by name. It posts nothing and reads nothing.

## Claims
1. Issue: base H = roundHalfEven(T × rate × 10^(base exp − currency exp)), with the rate row pinned by ID. The open item keeps its foreign total T.
2. Settling a: S = the same conversion at the settlement-date rate. Release c = roundHalfEven(carried still open × a / foreign still open), so the last settlement takes the rest. A closed item has foreign open 0 and base carried 0, never off by a cent.
3. Difference d = S − c. Receivable: d > 0 is a gain (credit the gain/loss account, debit the control account). Payable: d > 0 is a loss (debit the gain/loss account, credit the control account). d = 0 gives no legs.
4. A rate must be for exactly (foreign → base), dated on or before the day, at most 5 days old (same limit as 0142). A missing rate refuses `fx.rateMissing`, never 1. An inverted pair is never inverted. A base-currency item takes no rate.
5. An unapplied settlement gives back its stored figures. What is still open is summed from the live stored applications and never re-rated.
6. Refused by name: over-settlement, settling in another currency, a zero or negative amount, a positive amount that converts to 0, an unknown currency, a malformed rate or date, and stored applications that leave a closed item carrying base.

## Rulings for the owner (recommended first; rejected second)
1. Base currency and conversion: land the existing home-currency (ME-1a) and home-amount (FX-1) work rather than build a second copy. Rejected: a new base-currency setting in this packet, which would give two sources for one fact.
2. Rounding: every conversion rounds a half cent to the even cent (2.5 → 2, 3.5 → 4), as this brief and FX-1 say. Rejected: always rounding halves up, which pushes totals slightly upward over many lines.
3. Partial payments: each payment releases its share of what is STILL carried, so the last payment takes the rest and the account ends at exactly zero, even after a payment is undone. Rejected: the design read's share of the ORIGINAL amount rounded down (amendment 18), which breaks when a middle payment is undone.
4. Gain/loss account: the owner picks the account explicitly; nothing posts until one is picked. Rejected: a built-in default account. The two roles in design D3 ("realized" and "unrealized" kept apart) still need the accountant to say where they show on the profit and loss statement.
5. Tax on foreign invoices: not decided here. Until the accountant answers which rate CRA wants for GST/HST, foreign items that carry tax should be refused. Rejected: converting tax at the document rate with no ruling.
6. A payment whose converted value rounds to zero (for example USD 0.01 at 0.40) is refused, matching FX-1's ruling 3. Rejected: posting it as all gain or all loss.
7. A rate more than 5 days old is refused (the FX-RATES default). Rejected: accepting the latest rate whatever its age.

## Controls (test/evidence/FOREIGN-CURRENCY-1.expected-red.json; each `--run` MUTATION_RED, restored)
- fc1-closed-item-no-base-residue (claim 2): settling each payment at the issue rate leaves 1 base cent on a closed item. 2 killed.
- fc1-gain-loss-sign (claim 3): a flipped sign posts a gain as a loss. 4 killed.
- fc1-rate-not-from-later-day and fc1-settlement-uses-its-own-date (claim 4, wrong-date rate): 1 and 7 killed.
- fc1-missing-rate-never-one (claim 4): a missing rate treated as 1. 1 killed. fc1-round-half-even (claims 1-2): 1 killed.

## Gates (in lane, Node 22)
- typecheck (NODE_OPTIONS=--max-old-space-size=5120) green. eslint and prettier on touched files green. `regen-shared --check` current.
- `test/unit/fx-settlement.test.ts` 18/18, including 5000 seeded sequences with unapplies. `check-expected-red.sh` validate OK (3884 entries, 336 manifests); 6/6 controls reproduced.
- Architecture: expected-red-live-target 13/13, test-reachability 23/23. repository-hygiene 12/13: subtest 9 is red only because the sandbox has no `docker ps` (also recorded by FX-RATES).
- No PostgreSQL test was added or touched. Full CI: not run (rides the orchestrator batch).

## Test it yourself
```bash
node --import tsx --test test/unit/fx-settlement.test.ts                 # 18 pass
bash scripts/check-expected-red.sh --run fc1-closed-item-no-base-residue  # MUTATION_RED, restored
```
Expected: a USD 100.00 invoice at 1.35 carries CAD 135.00. Paid at 1.40, it shows a CAD 5.00 gain credited to the gain/loss account (a bill shows a CAD 5.00 loss). Three payments of 33.33/33.33/33.34 against 1.33335 release 44.44, 44.44 and 44.46, and the item ends at zero in both currencies.

## Decisions (one line each)
- Not exported from the canonical-model index, like `clearing-relief.ts`; callers import the file. The FX-1 oracle can import `toBase` at the re-cut.
- Refusal codes are `fx.*` because this is pure arithmetic. The SQL path keeps `ledger.rateMissing`/`ledger.rateStale`.
- STOP over a parallel build: the brief allowed it ("if the work cannot be done ... STOP"). The held FX-1 re-cut is the integrator's job.

## Follow-ups (one line each)
- FX-LAND: re-cut and land ME-1a then FX-1 in writer order, once the orchestrator lifts the hold.
- FX-2: an owner action to type in dated rates (permissioned) and confirm the home currency; the AI drafter drafts rate rows a person confirms.
- FX-3b: open-item issue in a foreign currency posts the base amount at the document-date rate. Settlement and apply post the realized difference through `settleOpenItem` to the designated account, with a replay red.
- FX-GAINLOSS-DESIGNATE: explicit gain/loss account designation per company, through Customize and the AI drafter (ruling 4).
- FX-4: period-end revaluation of open foreign items, reversed the next day (design D6).
- ADR-0093 D1 amendment text, including rulings 2 and 3 (docs lane).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FOREIGN-CURRENCY-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"769ab39218c6a38d0b48b37740f20ffc872307e4","changedPaths":["package.json","packages/canonical-model/src/fx-settlement.ts","test/architecture/repository-hygiene.test.ts","test/evidence/FOREIGN-CURRENCY-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/fx-settlement.test.ts"],"symbols":[{"path":"packages/canonical-model/src/fx-settlement.ts","name":"issueOpenItem"},{"path":"packages/canonical-model/src/fx-settlement.ts","name":"settleOpenItem"},{"path":"packages/canonical-model/src/fx-settlement.ts","name":"quoteFor"},{"path":"packages/canonical-model/src/fx-settlement.ts","name":"toBase"},{"path":"packages/canonical-model/src/fx-settlement.ts","name":"openOf"}]}
```
