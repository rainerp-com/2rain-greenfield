# LIST-SEARCH-0 — slice 0: confirm amendments N1-N15 folded, search measured at 100k rows

Status: MEASURED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48449497904
Docs and a measurement harness only, no product code, no migration · tier: none · Critical paths touched: none · stops: none.

**Plain words.** Exact search is fast enough at 100,000 rows: one search over one table takes 43-121 ms (95th percentile at most 126 ms, 149 ms if the server uses no parallel workers), inside the 150 ms budget, as long as empty fields of other tenants are not stored in the key. It is not fast enough once linked names and order lines are searched too (330-410 ms against 300). Typo matching is **not** fast enough: about 400 ms per search at 100k rows (95th percentile 392-485 ms), and 61-75% recall, so the note's "ship with a 150 ms timeout" path would almost never show a result and fuzzy should not ship as designed. The biggest finding is not search speed: rebuilding the key when a field is added takes 47 s at 10,000 rows with the note's normaliser (readers and writers blocked), because that function is slow. A pinned ASCII fast path with identical output makes it 0.95 s at 10k, 2.3 s at 25k.

- Design note: [`LIST-SEARCH.md`](../../design-notes/LIST-SEARCH.md) (N1-N15 folded, first commit). Results: [`measurements/LIST-SEARCH-0.md`](../measurements/LIST-SEARCH-0.md), plans [`LIST-SEARCH-0.plans.txt`](../measurements/LIST-SEARCH-0.plans.txt). Harness: `scripts/perf/list-search-0.mjs` (not in CI).
- Pinned image `postgres@sha256:57c72fd2...` (16.14), role `north_star_module_runtime`, forced RLS, nonzero rows asserted, three recorded reds (superuser, owner, no tenant setting).

## Answer table (confirm N1-N15)
| N | Where it landed |
|---|---|
| N1 | §3.2: segment tag from the physical column name, union ordered by name, merge rule stated; control C13 |
| N2 | §3.2: empty segments not emitted; **measured**: markers always emitted = 761 B key, 156-243 ms (miss); suppressed 56-121 ms (p95 up to 191 in one case) |
| N3 | §3.6.3: slice 1 builds the window executor (or is stated pre-tenant only); pending-field choices and prices in D9; catalog rule for a pending rebuild |
| N4 | §3.3: K or S decided from a table-level layout record read per request; control C14 |
| N5 | §3.6.2, measured: unchanged normaliser allows about 400 rows under 2,000 ms; fast path about 10,000 (0.95 s; 25k = 2.3 s). Note must pin the fast-path body |
| N6 | §3.6: batching, counter and alarm, SET EXPRESSION filed. **Confirmed**: single DROP+ADD accepted; table fails at rebuild 1,598 (`at most 1600 columns`) |
| N7 | §2.3.1: the compiled party-facing attribute is named in slice 1, absent = selected fields only |
| N8 | §3.3: stated; **measured** no signal at 1,000 hidden matches (44.3 vs 42.1 ms) |
| N9 | §3.5: `datctype` pinned and recorded; **measured**: C-ctype gives 0% Greek and Cyrillic recall; prefilter on/off differ in 5/100 queries (recall claim false); `pg_trgm` 1.6 trusted |
| N10 | §4.4: settle in `finally`, 8 finds a day in plain words, one-reservation floor, reserve key; control C16 |
| N11 | §3.9: agent fallback reports `exact` only for rank 0 on identifier or display; candidates obey readable set; in C12 |
| N12 | §6.3: C10 has two reverts; C7 gains the enum and linked-name reverts; C14 added |
| N13 | §3.3: linked names and children are always shape S over the target's selected fields; revert in C7 |
| N14 | §3.3: R governs every tier including the enum label match |
| N15 | §6.3: C15 (matched-in) and C17 (picker never preselected) |

Also folded: the ceiling guard has no precedent (§3.6.2), the outage is reads and writes plus the platform-wide lock, regex range starts at U+0001, read-model lists do not use the key in v1.

## What the note must still change (not folded: these follow the numbers)
1. §3.7: state that M1 holds 150 ms with parallel scans, and 149 ms p95 without. 2. M3 missed: relation cap 4 -> 1 (the note's own rule), re-measure one relation and the child type. 3. §3.5 rule (2): test the median, not p95; D1 -> no on this evidence unless a tighter prefilter brings the median under 150 ms (untested). 4. Pin the fast-path normaliser as `nsm_search_key_v1` and set the rebuild ceiling from M5c on the target host.

## Test it yourself
Read the "Reading" table at the top of the measurements file; re-run with `node --experimental-strip-types scripts/perf/list-search-0.mjs all` (needs Docker; the data load takes about 40 minutes).

## Decisions
- Harness measures a copy of the policy shape and the real fold table, not the compiled release schema; limits are listed under "Caveats" in the results.
- `scripts/check-records.sh` could not run here (no `node_modules`); not run.
