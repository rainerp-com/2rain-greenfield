# LIST-SEARCH-2 — fuzzy as a measured filter: STOP, it cannot meet the 150 ms budget

Status: STOP
Docs only, no product code, no migration (0140 and shard 76 left unused) · LIGHT mode · Critical paths touched: none · stop: STOP list (c)/(d), the slice's own gate.

**Plain words.** Typo-tolerant search ("forklfit" finds Forklift) was meant to ship only if it
answers within 150 ms at 100,000 rows. It does not. Slice 0 measured 378-443 ms. The design's
first fix, a stricter pre-check for longer words, was measured here and changes nothing: 296-359 ms
median, 318-397 ms p95. The design's second step ("ship it with a 150 ms cut-off") would cut off
practically every typo search, so the "Close matches" block would almost never appear. The fallback
it names, "Ask AI", is slice 3 and does not exist yet. Shipping it would install a database
extension (door D1, which survives a reset) for a feature nobody would see. So nothing was built.
Today's exact search is unchanged.

Sources: design note §3.5 and §6 row 2 (`docs/design-notes/LIST-SEARCH.md` on `packet/LIST-SEARCH-1`);
slice 0's M4 (`docs/execution/packets/LIST-SEARCH-0.md` and `docs/execution/measurements/LIST-SEARCH-0.md`
on `packet/LIST-SEARCH-0`, status MEASURED).

## The gate, applied in the order §3.5 gives ("If it misses")

| Step | Result |
|---|---|
| M4 (slice 0) | **Miss.** One-trigram prefilter: median 378-443 ms, p95 392-485 ms. Prefilter off: 1,076-1,381 ms. Recall 61-75%. 0% for Greek and Cyrillic under a C-ctype database. |
| (1) Two shared trigrams for tokens of 6+ characters | **Measured here. No gain.** Results are in the table below. It cannot help 4-5 character tokens ("jonh", "smiht") at all, by definition. |
| (2) p95 between 150 and 600 ms: ship with `SET LOCAL statement_timeout = '150ms'` | **Does not meet the budget.** The median of every token is about twice the cut-off, so nearly every fuzzy pass would expire. The note says an expired pass shows "Ask AI" instead (slice 3, not built). With nothing behind it, this is D1 *yes* for no user-visible result. Slice 0 already found rule (2) incoherent: it tests the p95 where the median decides. |
| (3) p95 ≥ 600 ms: fuzzy does not ship | Not literally reached. In substance it is the outcome: D1 stays *no* until the owner or a redesign says otherwise. |

### Step (1) measurement (θ = 0.4, page + `count(*) OVER ()` in one statement, 15 timed runs each, median / p95 ms)

| token (length) | one trigram (slice 0 shape) | two trigrams, sum form | two trigrams, short-circuit chain | rows returned |
|---|---|---|---|---|
| jonh (4) | 325.5 / 357.2 | 298.7 / 342.7 | 358.7 / 386.4 | 4,311 |
| smiht (5) | 320.9 / 331.2 | 325.2 / 383.2 | 337.0 / 364.0 | 482 |
| jonathn (7) | 311.7 / 333.9 | 331.8 / 345.5 | 337.1 / 366.9 | 1,386 |
| springfeild (11) | 322.6 / 376.3 | 326.3 / 356.4 | 357.3 / 390.0 | 1,267 |
| forklfit (8) | 295.5 / 318.3 | 314.7 / 329.5 | 324.8 / 352.5 | 684 |
| mitchel (7) | 346.1 / 376.7 | 327.8 / 357.0 | 315.6 / 364.0 | 971 |
| warehuose (9) | 311.1 / 327.0 | 314.6 / 324.8 | 348.3 / 354.3 | 665 |
| gonzales (8) | 308.7 / 330.9 | 312.2 / 323.6 | 322.9 / 332.4 | 998 |
| andersno (8) | 311.5 / 321.1 | 324.2 / 396.9 | 324.7 / 336.2 | 1,998 |
| richadrson (10) | 352.6 / 391.1 | 343.5 / 371.5 | 318.6 / 332.4 | 1,102 |

**Where the time goes** ("forklfit", count only, warm cache). The scope alone (50,160 visible rows
in company A) takes 53-58 ms. With the six interior-trigram `LIKE`s it is 61-68 ms and passes 8,932
rows (18%). An exact `LIKE '%forklfit%'` takes 94-100 ms. `word_similarity` over the scope takes
about 855 ms. The prefilter is cheap but not selective: common trigrams ("for", "fit") pass about
a fifth of the partition. `word_similarity` on those rows costs roughly 30 µs each over 150-byte
keys, about 250 ms. A stricter prefilter of the kind §3.5 allows cannot remove that cost, and no
index can serve it under forced RLS (verdict, design note opening section).

**Setup.** Slice 0's harness (`scripts/perf/list-search-0.mjs` on `packet/LIST-SEARCH-1`), with
customer tables only, run on a local PostgreSQL 16.15 (Ubuntu) instead of the pinned 16.14 image
(no Docker here). 4 cores, 15 GiB, `shared_buffers` 512 MB, `en_US.UTF-8` datctype. Same data
generator and seed: 100,000 rows in the viewer's tenant and 99 × 1,000 in other tenants. Role
`north_star_module_runtime` under forced RLS. The fast-path normaliser body was used for the load,
because its output is identical to the pinned one (slice 0 M5c). The one-trigram column reproduces
slice 0's shape about 15% faster on this host. The verdict does not depend on that difference. The
prefilter-equality and recall pass was stopped once the timing settled the gate. Slice 0's
5/100 inequality stands.

## Decisions (one line each)
- Branch cut from `origin/main` (506750fd). PR 225 (LIST-SEARCH-1) was still open. A docs-only STOP does not need slice 1's code.
- Not built: `CREATE EXTENSION pg_trgm`, `nsm_search_key_slots_v1`, the prefilter, the close-match block, θ, the evidence budget gate, controls C2 (close-match) and C6 (fuzzy). Migration 0140 and shard 76 are free for re-assignment.
- D7 (search fields the viewer may read but the list does not show): not taken. It is an open owner door, and it needs the party-facing query attribute and rung 97 from slice 1's unbuilt list. That is not trivially in reach. Still owed.
- The no-regression rule holds trivially: nothing in the search path changed.

## What the owner can choose (the STOP is a design fork with product-visible consequences)
1. **Typos through AI find only** (§3.5 rule 3 in substance): D1 = no. Slice 3's read step corrects "forklfit" before the exact shortlist. Typo tolerance then exists only where AI find is available.
2. **Fuzzy on a narrower field set.** Run `word_similarity` over the display and identifier segments only (a short string, not the 150-byte key), with the same prefilter. This is a redesign of §3.5, unmeasured. It must be measured before any build.
3. **Accept a slower close-match block.** Raise the budget to about 400 ms for this one statement, which runs only when exact search finds fewer than 5 rows. That is a product ruling on the latency budget.
4. **A search projection** (verdict F): only past its reopen trigger (10^6 rows). Not met.

## Test it yourself
Nothing to try in the app: no behaviour changed. To check the numbers, install PostgreSQL 16 with
`pg_trgm`. Load slice 0's customer table with `scripts/perf/list-search-0.mjs` (`up`, then `load`, on
`packet/LIST-SEARCH-1`). Then time, as `north_star_module_runtime` with the tenant set, `SELECT count(*)
FROM north_star_module.cust t WHERE <company A scope> AND north_star_module.word_similarity('forklfit',
t.nsm_search_key) >= 0.4`, with and without the trigram `LIKE` prefilter. Both are well over 150 ms.
