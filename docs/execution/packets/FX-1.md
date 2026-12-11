# FX-1 — every entry carries its home currency and a frozen rate; every line a home amount the one writer computes

Status: IN PROGRESS
CI tier: pending full (rides a train)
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

## Controls
PENDING

## Gates
PENDING

## Test it yourself
```bash
mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-home-amounts.test.ts   # 20 pass
node --import tsx --test test/unit/ledger-fx-oracle.test.ts                                   # 5 pass
PATH=/tmp/fakebin:$PATH bash scripts/check-expected-red.sh --run fx1-mirror-copies-rate        # MUTATION_RED, restored
```
Expected: USD 100.00 on 2026-02-03 at the 02-02 rate 1.35 stores CAD 135.00 with the rate row's ID; a void on a 1.40 day restores 135.00.

## Filed
- FX-READ: home unit on TB/GL detail through the `unit` seam; show the rounding line in home.
- FX-2: the owner's rate-source setting replaces the fixed `bankOfCanada`; rate operations (no caller records a rate yet, so foreign entries refuse `ledger.rateMissing` until FX-2).
- ADR-0093 D1 amendment text (owed by the OWNER-DECISIONS docs lane, amendment 34) must state the half-even line rule and the rounding line.
