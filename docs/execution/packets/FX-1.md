# FX-1 — every entry carries its home currency and a frozen rate; every line a home amount the one writer computes

Status: AMENDED (fix round done; full CI rides a train)
CI tier: pending full
Critical paths: `db/migrations/0143_ledger_home_amounts.sql` (new; replaces `ledger_write_entry` and `ledger_entry_balanced`). Branch `packet/FX-1` from origin/main `f7375bdf2`, merged (never rebased) origin/packet/FX-RATES `14c84d528` and origin/packet/ME-1a `fc64e264e`, then ME-1a `ebb7d898` (its fix round 2, AMENDED: no preselect; an untouched form keeps the stored currency and its source). FX-1 does not ride a train on ME-1a `fc64e264e`; if ME-1a moves again, re-merge it at integration. Stops: none.
Authority: GL-CLOSE-FX design §4-§7 and its read (amendments 9-11, 14, 28; owner D1 signed 2026-12-11: ADR-0093 as amended, followed as written); MULTI-ENTITY addendum read (23, 28, 33; none names FX-1's scope); ME-1a; FX-RATES; FX-1-review.md and its ruling (fix round: items 1, 2, 3, 5, 7; 6, 8-11 recorded).

## Writer order and hand-merge map (train integrator; ruling 1)
FX-1 lands after ME-3a, REVERSE-1 and ME-3b; the integrator re-cuts 0143 on the writer bodies on main at landing, keeping `reversal` and `dimensions`.
- `ledger_write_entry(uuid,uuid,text,jsonb,text,jsonb,jsonb,uuid)`: 0103's body plus 18 marked hunks (`-- FX-1 {` .. `}`, each after the 0103 lines it replaces as `-- FX-1 was:`); `test/architecture/ledger-writer-patch.test.ts` rebuilds 0103 byte for byte. Re-apply each hunk onto the predecessor body. Keep ME-3a's edits (`dimension_catalog`; mirror via `ledger_dimension_split`; key list gains `dimensions`, re-anchor fx1-caller-home-refused; its two refusals; accepted lines gain `dimensions`; member lock and intern loops; the line INSERT's `ledger_dimension_join` must yield NULL for the rounding line) and REVERSE-1's (`reverses`; mirror admits `reversal` with a manual original; kind list, civil-date kinds and manual-style role check gain `reversal`; `ledger.reversalUnscheduled`; entry INSERT gains `reverses_entry_id`). ACCT-DOC-CORE touches none of this.
- `ledger_entry_balanced()` (0071, definer by 0074): no sibling touches it. `ledger_lines_amount_positive`: no sibling.
- `ledger_entries_entry_kind_check` and `ledger_entries_kind_shape`: REVERSE-1 also replaces both. Union: keep `reversal` and its third kind_shape branch; add `exchange` to the first branch and `revaluation` to the second.
- Owed at the re-cut: amendment 14's reversal mirror test and control (a foreign manual journal at 1.35 reversed on a 1.40 day restores the same CAD, rate, rate row and rounding line); the live-target gate names every stale control.

## Claims
1. `ledger_entries` gains `home_currency` (FK to the company's), `rate`, `rate_source`, `rate_date`, `rate_factor_id` (NOT NULL on a foreign entry; FK to `platform.dated_factors`); `ledger_lines` `home_amount`, `line_kind` (`ordinary|rounding|homeOnly`); `ledger_balances` home totals.
2. A home-currency entry: rate 1, no rate row, home = amount, no rounding line, `inputs_digest` byte-identical to before (amendment 10).
3. A foreign entry converts only into a home currency the owner chose (`ledger.homeCurrencyProvisional` for 'backfill'/'default'; an untouched form never makes it 'owner'); owed refuses `ledger.homeCurrencyOwed`.
4. Its rate is FX-RATES' Bank of Canada row of the accounting date; value, source, date and row ID are frozen on the entry. Missing/stale refuse; never 1.
5. Each line: `round_half_even(amount × rate × 10^(home exp − ccy exp))`, equal to the BigInt oracle at exponents 0, 2, -1, -2, -3; never 0 (`ledger.homeAmountZero`; storage CHECK); residue on one `rounding` line (amount 0) to the mapped `rounding_difference` account, under lock 4, joining lock 5.
6. The deferred trigger refuses at commit: home unbalanced (I2), a home amount that is not the conversion (I4; I3 at rate 1), home-only lines outside `exchange`/`revaluation`, a rounding line on a home entry or over ⌈n/2⌉ (I5, D5). A caller cannot pass a home amount.
7. A mirror (open-item void) copies the original's rate, home amounts and rounding line, flipped (amendment 14); a rate correction after posting changes nothing posted.
8. Kinds `exchange` and `revaluation` (ADR-0093's names) reserved with shapes and unique keys; the writer accepts neither until FX-3b/FX-4.
9. The balance projection check covers home totals. 10. Backfill: home-currency entries at rate 1; any other, or an owed company with entries, stops the migration (amendment 9).
Stock: nothing here moves stock.

## Decisions (one line each)
- Rounding lines are `line_kind 'rounding'`; source fixed at `bankOfCanada` until FX-2; 'default' is provisional like 'backfill'.
- Ruling 5: a line that converts to 0 is refused, not posted (the ADR's formula and "nonzero home amount" admit nothing else); no ADR change.
- Review 8: the rounding account is resolved only when an entry has a residue, so a company without one posts some foreign entries and is refused `ledger.unmappedRole` on others, by amount. Deliberate, tested.
- Readers unchanged (FX-READ). Pre-tenant (ADR-0066): NOT NULL columns on append-only tables are a re-baseline. Migrations renumber at the train.

## Controls (test/evidence/FX-1.expected-red.json, 28; each run red for its stated reason and restored at the fix-round head)
- I2-I5/D5: fx1-home-unbalanced, fx1-home-amount-recomputed, fx1-rounding-bound, fx1-home-only-on-fx-kinds, fx1-rounding-only-foreign, fx1-home-rate-one, fx1-half-even, fx1-rounding-line-no-amount, fx1-caller-home-refused. Amendment 10/14: fx1-home-digest-unchanged, fx1-mirror-copies-rate.
- Rates: fx1-provisional-converts-nothing, fx1-owed-posts-nothing, fx1-rate-refusal-propagates. Storage: fx1-entry-names-company-home, fx1-projection-home, fx1-exchange-key, fx1-revaluation-key, fx1-rounding-account-locked. Backfill: fx1-backfill-stops, fx1-backfill-balances.
- Fix round: fx1-writer-patch-marked (1), fx1-untouched-not-owner (2; restores the CAD preselect in 0141), fx1-home-amount-exponent (3), fx1-home-zero-refused and fx1-home-zero-storage (5), fx1-rate-row-required and fx1-rate-row-key (7).
- Re-pointed to 0143: 31 controls of ACCOUNTING-1-s1a-i/ii, G12, X21, X22; x21-mirror re-anchored past its `was` line; ledger-amount-positive lifts both positivity clauses (home > 0 also refuses a zero home-currency line).
- Review 10: fx1-rounding-bound and fx1-rounding-only-foreign (and ledger-balance-sum, ledger-books-not-started) prove a name, not a commit: implied by I4 + I2. Review 4: fx1-mirror-copies-rate reds as I4's refusal; a consistent re-conversion is caught only by the void test's equality assertions.

## Gates (local, sandbox PostgreSQL 16, Node 22, fix-round head)
- typecheck green; `pnpm lint` (eslint .) green; `prettier --check .` green; `regen-shared --check` current; check-expected-red (validate) OK, 1971 entries; live-target gate and ledger-writer-patch 14/14 (CLASSIFIED 747).
- test:unit 1553/1553 (9 min 22 s); rental-customize-discovery 52/52, file 101 s, its 90 s limit unchanged and passing.
- Controls `--run`: all 60 aimed at 0143 or in FX-1's manifest (28 FX-1, 31 re-pointed, ME-1a's file via fx1-untouched-not-owner: 7 kills) plus the 9 ledger-report-reads controls: each MUTATION_RED for its stated reason and restored.
- PostgreSQL (fake-docker recipe), all green: ledger-home-amounts 21, ledger-journal-core 41, ledger-home-currency 10, ledger-books-by-hand 58, ledger-report-reads 9, ledger-cost-objects 5, stock-ledger-gates 7, stock-accounting-rails 18, dated-factors 12, migrations 10, application-grants 4, open-item-issue-confirmation 3, open-item-payable-posting 8, open-item-taxed-posting 10, open-item-posting 9, ledger-document-post 13, billing-supply-posting 3, rental-invoice-journey 5, hosted-card-collection 1 (after unshallowing), dispatch-exact-set-serving 2, workflow-engine-transition 7, open-items 17, customer-credit 3, open-item-accounts 10, document-tax 14.
- Snapshots: db/schema.snapshot.json regenerated (fix-round objects only); fresh-tenant full-replay regenerated, identical. Sandbox only: repository-hygiene's run-matrix subtest needs `docker ps`, which fake-docker lacks (not in this diff).
- Full CI: not run (rides a train). Record-claim covers the fix round (from the ME-1a round-2 merge); the build round's claim was beed4b372..27ac8b5f1.

## Test it yourself
```bash
mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-home-amounts.test.ts   # 21 pass
node --import tsx --test test/architecture/ledger-writer-patch.test.ts                        # 1 pass
PATH=/tmp/fakebin:$PATH bash scripts/check-expected-red.sh --run fx1-home-zero-refused         # MUTATION_RED, restored
```
Expected: USD 100.00 on 2026-02-03 at 1.35 stores CAD 135.00 with the rate row's ID; USD 0.01 at 0.4 refuses `ledger.homeAmountZero`.

## Notes and filed
- For the owner (review 9): after FX-1 and before FX-2, foreign-currency posting stays off (no product path records a rate: `ledger.rateMissing`, and the open-item post does not hold it), and each company confirms its home currency once through Set books start; until then foreign entries refuse `ledger.homeCurrencyProvisional`. A dev database with a company holding entries in two currencies cannot apply 0143: re-baseline (ADR-0066). A home-currency entry in a provisional company freezes that currency; ME-1a's owed-company-with-entries path is dead after 0143. **Corrected at the re-cut (FX-LANDING-1, orchestrator ruling 1 of 2026-12-11):** landed as 0185 on 0155's writer; the writer reads owner-entered rates (source `owner`), and no product path records one until FX-2, so foreign entries refuse loudly (`ledger.rateMissing` or `ledger.homeCurrencyProvisional`) with no wrong amount. Set books start is not a confirmation every company can reach (backfilled and API-made companies): FX-2 owes a real "confirm home currency" action.
- Binding on FX-2 (review 6): a converting entry dated after the newest recorded rate day is refused; FX-2 also replaces the fixed `bankOfCanada` with the owner's setting.
- Review 11: FX-1 adds no secret-shaped literal; the four 64-hex digest pins in the range are ME-1a's (digest keys / pin constants, the shape on main).
- FX-READ: home unit on TB/GL detail; show the rounding line in home.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FX-1","base":"d6ec05f114ff25da5ad4a2d018b8cff2ab2dcb49","head":"ac3ee80bc1c6ecbca2392894fc1153a10c193bf1","changedPaths":["db/migrations/0143_ledger_home_amounts.sql","db/schema.snapshot.json","test/architecture/expected-red-live-target.test.ts","test/architecture/ledger-writer-patch.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ACCOUNTING-1-s1a-i.expected-red.json","test/evidence/FX-1.expected-red.json","test/evidence/X21-S1-COST-OBJECT.expected-red.json","test/postgres/ledger-books-by-hand.test.ts","test/postgres/ledger-home-amounts.test.ts","test/postgres/ledger-report-reads.test.ts"],"symbols":[{"path":"test/architecture/ledger-writer-patch.test.ts","name":"writerBody"},{"path":"test/architecture/ledger-writer-patch.test.ts","name":"unpatched"}]}
```
