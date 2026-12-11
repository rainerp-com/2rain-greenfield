# FX-1 — every entry carries its home currency and a frozen rate; every line a home amount the one writer computes

Status: BUILT (full CI rides a train)
CI tier: pending full
Critical paths: `db/migrations/0143_ledger_home_amounts.sql` (new; replaces `ledger_write_entry` and `ledger_entry_balanced`). Branch `packet/FX-1` from origin/main `f7375bdf2`, merged (never rebased) origin/packet/ME-1a `fc64e264e` and origin/packet/FX-RATES `14c84d528`. Stops: none.
Authority: GL-CLOSE-FX design §4-§7 and its read (amendments 9-11, 14, 28; owner D1 signed 2026-12-11: convert into the home currency per ADR-0093 as amended); MULTI-ENTITY addendum read (23, 28, 33 adopted; none names FX-1's scope); ME-1a (home currency, provisional unless the owner chose it); FX-RATES (lookup).

## Writer order (for the train integrator: ME-3a and REVERSE-1 also replace the writer)
0143 replaces `north_star_internal.ledger_write_entry(uuid,uuid,text,jsonb,text,jsonb,jsonb,uuid)` (body = main's 0103 body plus parts marked `FX-1`), `north_star_internal.ledger_entry_balanced()` (0071; SECURITY DEFINER kept), and the constraints `ledger_lines_amount_positive`, `ledger_entries_kind_shape`, `ledger_entries_entry_kind_check`. Hand-merge: keep each later packet's edits and re-apply the `FX-1` blocks.

## Claims
1. `ledger_entries` gains `home_currency` (FK to the company's, so it cannot change under posted entries), `rate`, `rate_source`, `rate_date`, `rate_factor_id`; `ledger_lines` `home_amount`, `line_kind` (`ordinary|rounding|homeOnly`); `ledger_balances` home totals.
2. A home-currency entry: rate 1, no rate row, home = amount, no rounding line, `inputs_digest` byte-identical to before (amendment 10).
3. A foreign entry converts only into a home currency the owner chose (`ledger.homeCurrencyProvisional` for 'backfill'/'default'); owed refuses `ledger.homeCurrencyOwed`.
4. Its rate is FX-RATES' Bank of Canada row of the accounting date; value, source, date and row ID are frozen on the entry. Missing/stale refuse; never 1.
5. Each line: `round_half_even(amount × rate × 10^(home exp − ccy exp))`, equal to the BigInt oracle; residue on one `rounding` line (amount 0) to the mapped `rounding_difference` account, resolved under lock 4 and joining lock 5 (amendment 11).
6. The deferred trigger refuses at commit: home unbalanced (I2), a home amount that is not the conversion (I4; I3 at rate 1), home-only lines outside `exchange`/`fxRevaluation`, a rounding line on a home entry or over ⌈n/2⌉ (I5, D5). A caller cannot pass a home amount.
7. A mirror (open-item void) copies the original's rate, home amounts and rounding line, flipped (amendment 14); a rate correction after posting changes nothing posted.
8. Kinds `exchange` and `fxRevaluation` reserved with shapes and unique keys; the writer accepts neither until FX-3b/FX-4.
9. The balance projection check covers home totals.
10. Backfill: every entry in its home currency backfills at rate 1, home = amount, balances too; any other entry, or an owed company with entries, stops the migration and is listed (amendment 9).
Stock: nothing here moves stock; no unit invariant is owed.

## Decisions (one line each)
- Rounding lines are `line_kind 'rounding'` (not `homeOnly`), so I5 can keep home-only lines to the FX kinds alone.
- Source fixed at `bankOfCanada` (D2 Recommended) until FX-2's owner setting (amendment 3; no second settings table).
- 'default' (books start that named no currency) is provisional like 'backfill': nobody chose it (ME-1a confirm finding 1b).
- `reversal` kind left to REVERSE-1 (lands first in the writer queue); FX-1 reserves only its two FX kinds.
- Readers (`ledger_read_*`, report pages) unchanged: home unit on TB/GL is FX-READ (amendment 12). A rounding line reads as a 0.00 transaction-currency line until then.
- Pre-tenant (ADR-0066): NOT NULL columns on append-only tables are a re-baseline; the backfill lifts the append-only trigger for one UPDATE each.
- FX-RATES' migration renumbered 0141 -> 0142 at the merge (regen-shared --after-merge origin/packet/ME-1a); FX-1 is 0143. All renumber at train integration.
- Tests that posted USD/EUR in a defaulted company now name the owner's CAD and record rates (ledger-report-reads); ME-1a seeds name the new columns; the ME-1a migration test stops before 0143.

## Controls (test/evidence/FX-1.expected-red.json; `check-expected-red.sh --run` all 21: 21/21 reproduced and restored at 27ac8b5f1)
- I2-I5/D5: fx1-home-unbalanced, fx1-home-amount-recomputed (off by 0.01 commits), fx1-rounding-bound, fx1-home-only-on-fx-kinds (28), fx1-rounding-only-foreign, fx1-home-rate-one, fx1-half-even, fx1-rounding-line-no-amount, fx1-caller-home-refused.
- Amendment 10/28: fx1-home-digest-unchanged. Amendment 14/28: fx1-mirror-copies-rate (void and rate-correction tests; re-lookup refused by I4 since homes are copied).
- ME-1a/rates: fx1-provisional-converts-nothing, fx1-owed-posts-nothing, fx1-rate-refusal-propagates (missing never 1).
- Storage: fx1-entry-names-company-home, fx1-projection-home, fx1-exchange-key, fx1-revaluation-key, fx1-rounding-account-locked.
- Backfill: fx1-backfill-stops, fx1-backfill-balances (both pinned unclassified in the live-target gate; CLASSIFIED 737).
- Re-pointed to 0143 (live writer/trigger/constraints): 31 controls of ACCOUNTING-1-s1a-i/ii, G12, X21, X22, each run red and restored. ledger-balance-sum and ledger-books-not-started now name the assertion: FX-1's I2 and owed refusal also refuse them, under another name. ledger-balanced-definer moved from 0074's ALTER onto 0143 (anchored off `$$`: the runner's replace turns `$$` into `$`).
- Note: fx1-rounding-bound and fx1-rounding-only-foreign are implied by I4+I2; their reds show the named refusal changes, not a commit.

## Gates (local, sandbox PostgreSQL 16, Node 22, head 27ac8b5f1)
- typecheck green; `pnpm lint` (eslint .) green; `prettier --check .` green; `regen-shared --check` current; live-target gate 13/13.
- test:unit 1552/1552 (11 min 6 s); rental-customize-discovery 52/52, file 95 s, its 90 s limit unchanged and passing.
- PostgreSQL (fake-docker recipe), all green: ledger-home-amounts 18 (new, postgres-64, ~5 s), ledger-journal-core 41, ledger-home-currency 10, ledger-books-by-hand 55, ledger-report-reads 9, ledger-cost-objects 5, stock-ledger-gates 7, stock-accounting-rails 18, dated-factors 12, migrations 10, application-grants 4, open-item-issue-confirmation 3, open-item-payable-posting 8, open-item-taxed-posting 10, open-item-posting 9, ledger-document-post 13, billing-supply-posting 3, rental-invoice-journey 5, hosted-card-collection 1 (after unshallowing the clone), dispatch-exact-set-serving 2, workflow-engine-transition 7, open-items 17, customer-credit 3, open-item-accounts 10, document-tax 14.
- Snapshots: db/schema.snapshot.json regenerated (FX-1 objects only); fresh-tenant full-replay regenerated, identical.
- Full CI: not run (rides a train).

## Test it yourself
```bash
mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-home-amounts.test.ts   # 18 pass
node --import tsx --test test/unit/ledger-fx-oracle.test.ts                                   # 5 pass
PATH=/tmp/fakebin:$PATH bash scripts/check-expected-red.sh --run fx1-mirror-copies-rate        # MUTATION_RED, restored
```
Expected: USD 100.00 on 2026-02-03 at the 02-02 rate 1.35 stores CAD 135.00 with the rate row's ID; a void on a 1.40 day restores 135.00.

## Filed
- FX-READ: home unit on TB/GL detail through the `unit` seam; show the rounding line in home.
- FX-2: the owner's rate-source setting replaces the fixed `bankOfCanada`; rate operations (no caller records a rate yet, so foreign entries refuse `ledger.rateMissing` until FX-2).
- ADR-0093 D1 amendment text (owed by the OWNER-DECISIONS docs lane, amendment 34) must state the half-even line rule and the rounding line.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FX-1","base":"beed4b372c73b80172fd0b9505d3d0f4909e32e0","head":"27ac8b5f133fbcdd37b31144a0182b901a6a453a","changedPaths":["db/migrations/0143_ledger_home_amounts.sql","db/schema.snapshot.json","package.json","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ACCOUNTING-1-s1a-i.expected-red.json","test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json","test/evidence/FX-1.expected-red.json","test/evidence/G12-DOCUMENT-POST-s1.expected-red.json","test/evidence/X21-S1-COST-OBJECT.expected-red.json","test/evidence/X22-S1A-GATES.expected-red.json","test/helpers/ledger-fx-oracle.ts","test/helpers/reachability-producers.ts","test/postgres/ledger-books-by-hand.test.ts","test/postgres/ledger-home-amounts.test.ts","test/postgres/ledger-home-currency.test.ts","test/postgres/ledger-journal-core.test.ts","test/postgres/ledger-report-reads.test.ts","test/unit/ledger-fx-oracle.test.ts"],"symbols":[{"path":"test/helpers/ledger-fx-oracle.ts","name":"homeAmount"},{"path":"test/helpers/ledger-fx-oracle.ts","name":"convertEntry"},{"path":"test/helpers/ledger-fx-oracle.ts","name":"residueBound"}]}
```
