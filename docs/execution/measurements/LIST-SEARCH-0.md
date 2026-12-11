# LIST-SEARCH slice 0 — measurements (M1-M5 and the confirm's variants)

Packet `LIST-SEARCH-0`. Design: [`../../design-notes/LIST-SEARCH.md`](../../design-notes/LIST-SEARCH.md) §3.7. Harness: `scripts/perf/list-search-0.mjs` (not in CI; run `node --experimental-strip-types scripts/perf/list-search-0.mjs all|up|load|m1|m1b|m3|m4|m5|m5b|m5c|report`). Plans (`EXPLAIN (ANALYZE, BUFFERS)` for every case group): [`LIST-SEARCH-0.plans.txt`](LIST-SEARCH-0.plans.txt).

Every number is the pinned image (PostgreSQL 16.14), role `north_star_module_runtime` (login, `NOBYPASSRLS`, not the owner), `FORCE ROW LEVEL SECURITY` with the repository's policy shape (tenant and environment predicates on `trusted_*_id()`), nonzero visible rows asserted, 100 tenants (one with 100,000 rows, 99 with 1,000), real `nsm_unicode_case_fold_v1` (the repository's own table). The row side of every key filter is a plain stored column (no function in the plan). 25 timed runs per series after one discarded (15 for M3, 10 for M4); p95 is nearest rank. Budget: p95 ≤ 150 ms (M3 ≤ 300 ms, recorded).

## Reading (what the numbers say)

| # | Result against the budget | What the note must change |
|---|---|---|
| M1 K, page+count in one scan | **Pass.** Median 43-119 ms, worst p95 126 ms with the default 2 parallel workers. With parallelism off (one backend, the like-for-like worst case) median 86-121, **worst p95 149 ms: at the line, not under it with room**. | Say the 150 ms holds only with parallel scans or at the tested core count and warm cache; add "p95 149 serial" to §3.7. |
| M2 S (R = half the segments) | **Pass.** Median 43-78 ms, worst p95 87 (parallel); serial 86-120, worst p95 148. | None. The regex adds no measurable cost over K (N8 below). |
| Count | Page+count in one scan costs the same as the page alone (median within 2-3 ms), a separate count statement costs the same again. | Keep the one-scan form. |
| N2 foreign segments, 200 of them | Empty segments suppressed: median 56-121, **p95 163 and 191 ms in two of the K cases** (the other cases 64-130). Markers always emitted (the pre-N2 shape): key median **761 B**, median **156-211 ms**, p95 up to 243: **misses**. | N2 is right and needed. Add that a table with 200 foreign fields leaves M1 at the budget's edge (one case at p95 191). Cap the number of foreign segments or re-measure at 50. |
| M3 own key + 2 relations + 1 child | **Miss.** Median 330-413 ms, p95 365-498 (relations alone: median 210-238, p95 248-290; each relation subquery is a full scan of its 100k partition, the child a full scan of 300k). | The note's own rule applies: **relation cap 4 -> 1**. One relation is unmeasured here (estimate about 150-200 ms, not a result); the child type costs about +140 ms and should be dropped from the default or measured as the next variant. |
| M4 fuzzy | **Miss, by 2.6-3.2x.** Prefilter on: median 378-443 ms, p95 392-485 (pooled worst 457 at theta 0.4, 485 at 0.5); off: median 1,076-1,233, p95 up to 1,381. Shape S (readable-segment confirm) 395-460 ms. | See "Typos" below: rule (2) of §3.5 is incoherent as written. |
| M5 rebuild, 12-field key | **Miss by 24x at 10k rows.** 47 s (10k), 123-137 s (25k), 471 s (100k). Readers **and** writers are blocked for the whole statement. | See "Rebuild" below: the key expression is the cost; a pinned cheaper body brings it to 0.95 s at 10k. |

### Is search fast enough at 100k rows?
Exact search, one table: **yes**, 43-121 ms median and p95 at or under 150 ms (149 with no parallelism). With two relations and a child type: **no** (about 330-410 ms). With many other tenants' empty fields in the key: only if empty segments are suppressed (N2).

### Typos (N9)
`word_similarity` over the whole partition takes about 400 ms at 100k rows (1.1-1.4 s without the prefilter), 2.6x the budget. The note's miss path (2), "p95 below 600: ship with `statement_timeout 150 ms`", would make the statement expire on essentially every call (median 380-440 ms), so the close-match block would almost never appear. **Fuzzy should not ship on this evidence (D1 -> no)** unless the first miss step (a two-trigram prefilter for 6+ letter tokens, untested here) brings the median under 150 ms; rule (2) must be rewritten to test the median, not the p95. Quality is also modest: recall 61% (theta 0.5) to 75% (theta 0.4) against a Levenshtein-2 ground truth, precision 89-98%, and **the prefilter is not recall-neutral: 5 of 100 typo queries at theta 0.4 (2 at 0.5) returned different rows with it on and off**, so the note's "recall unchanged" claim is false. **Locale:** the test database is `en_US.utf8`; in a `LC_CTYPE=C` database Greek and Cyrillic typos find **nothing (recall 0%)** while Latin is unchanged. `pg_trgm` 1.6 is `trusted = true`. The note must pin `datctype` (the same A12 hazard as the exact tier).

### Rebuild (N5, N6)
Per-row key cost on this host (single process): about **4.7 ms for 12 fields**, almost all in `nsm_search_key_v1`'s `regexp_replace` over the explicit ranges (M5b: the full normaliser on one column takes 17.0 s per 100k rows, the case fold alone 3.4 s, `lower` 0.03 s; these are parallel-scan wall times, so a single backend is about 3x slower). That cost is paid by the rebuild **and by every insert and update** of the type. At the 2,000 ms trigger the unchanged expression allows about **400 pooled rows**, not the 10,000 the note borrows. **Output-identical fast path:** `CASE WHEN value ~ '^[\u0001-\u007f]*$' THEN regexp_replace(lower(value), '[^a-z0-9]', '', 'g') ELSE <v1> END` gave **0 differences** over 12 columns x 100,000 rows here, and the real rebuild takes **0.95 s (10k), 2.3 s (25k), 8.9 s (100k)** (M5c). So the `rebuildSearchKey` ceiling, set by M5 as N5 requires, is about **10,000 pooled rows with the fast path** (just under 2,000 ms on this host; 25,000 is over), and 400 without it. The note must pin the fast-path body as `nsm_search_key_v1` (an ASCII value is common, non-ASCII rows take the slow path: 2% of this data) and re-measure on the target host. The single statement `DROP COLUMN k, ADD COLUMN k ... STORED` is accepted. **N6 is real:** a 3-column table rebuilt in a loop fails at rebuild 1,598 with `tables can have at most 1600 columns`; PostgreSQL 16.14 has no `SET EXPRESSION` (17+). The platform-wide materializer advisory lock (`runtime-slos.md`:222-237) is a code path, not measurable here; with rebuilds this long it would fail other tenants' `prepare` for the whole 47 s-471 s.

### N8 regex-only S
`S` with a token that passes `LIKE` in 981 rows but whose regex rejects all of them: median 44.3 ms, p95 47.5; with an absent token (no regex runs): 42.1, p95 51.5. **No measurable timing signal at 1,000 hidden-field matches** (the regex alone on every row costs 185 ms, so the signal would exist only for tens of thousands of matching hidden rows). Accept and state it.

### Caveats (limits of these numbers)
One host (4 cores, 16 GB), warm cache (every plan is `shared hit`), one connection at a time (no concurrency), literal SQL (custom plans), page ordered by name and id (the rank expression of §3.8 is not included, it costs only on matched rows), `company_id` has no index here. Parallel scans (default 2 workers) halve the 1-token-vs-multi-token timings: the single-token plan is serial and shows 86-119 ms where multi-token plans show 43-60 ms, which is why the like-for-like serial table is the number to plan on. The 100 tenants share one environment. The fast path was checked only against this generated data; real data with more non-ASCII text will take the slow path more often.

### Environment and fixture

| item | value |
| --- | --- |
| image | `postgres@sha256:57c72fd2a128e416c7fcc499958864df5301e940bca0a56f58fddf30ffc07777` |
| server | 16.14 |
| datcollate / datctype / provider | en_US.utf8 / en_US.utf8 / c |
| host | 4 cores, 16087 MiB; shared_buffers 512MB; fsync off; warm cache (every plan is `shared hit`) |
| rows | 100000 customers, 100000 items, 100000 orders, 300000 order lines in the big tenant; 99 tenants x 1000 rows (1 environment) |
| key length (base) | median 153 B, p95 221 B, 0 rows over 2 kB |
| key length, 200 foreign segments, empty suppressed (N2) | median 155 B |
| key length, 200 foreign segments, markers always emitted | median 761 B, p95 898 B |
| table size incl. toast (MB) | base 110 (199k rows); with foreign suppressed 66 (104k rows); markers always 188 (104k rows) |
| sample key | `|:henryyoung|:c000077|:henry|:young|:15558312333|:henryyoung77examplecom|:3839woodstreet|:dayton|:accessdepositdeliverylate|` |

### Vacuity guards, with recorded reds

Columns: super | is_owner | relforcerowsecurity | bypassrls | visible_rows

| run | fields | verdict |
| --- | --- | --- |
| runtime | f / f / t / f / 100000 | PASS |
| redSuperuser | t / f / t / t / 199000 | REFUSE |
| redOwner | f / t / t / f / 0 | REFUSE |
| redNoTenantSetting | f / f / t / f / 0 | REFUSE |

Plan assertion (EXPLAIN text of the zero-match K statement): no `nsm_search_key_v1` or fold call on the row side = true; key column in the filter = true. No index is asserted.

### M1 / M2: K and S, page + count in one scan (median / p95 ms)

Zero-match "absent" = no token exists; "common first" = first token is common (about 1,000 rows pass it), the rest absent. "20 rows": 20 planted rows in the big tenant, about 12 in the viewer company. S uses R = 6 of 12 segments; for S the planted fields are unreadable, so its "20 rows" cases return nothing by design (the S 20-match case with the planted fields readable is in the supplements).

| table | shape | case | 1 token | 2 tokens | 3 tokens | matches (1/2/3) |
| --- | --- | --- | --- | --- | --- | --- |
| base | K | zero (all tokens absent) | 86.5 / 101.6 | 50.8 / 55.5 | 52 / 60.1 | 0 / 0 / 0 |
| base | K | zero (common first token) | 100.9 / 125.2 | 54.3 / 61.5 | 57.8 / 61.3 | 981 / 0 / 0 |
| base | K | 20 rows | 118.6 / 125.7 | 53.8 / 60.7 | 52.1 / 60.9 | 12 / 12 / 12 |
| base | K | many rows | 93.2 / 111.4 | 50.7 / 58.5 | 48.4 / 52.6 | 981 / 11 / 0 |
| base | S | zero (all tokens absent) | 42.9 / 47.6 | 46 / 51.3 | 46.9 / 48.9 | 0 / 0 / 0 |
| base | S | zero (common first token) | 47 / 55.6 | 51.1 / 54.3 | 52.8 / 63.3 | 482 / 0 / 0 |
| base | S | 20 rows | 44.8 / 50.4 | 50.8 / 56.1 | 50.6 / 56.8 | 0 / 0 / 0 |
| base | S | many rows | 48.1 / 53.9 | 53.3 / 60.6 | 51.6 / 59.4 | 482 / 4 / 0 |
| N2 | K | zero (all tokens absent) | 114.3 / 125.3 | 58.9 / 64 | 58.4 / 70.6 | 0 / 0 / 0 |
| N2 | K | zero (common first token) | 120.8 / 162.7 | 63 / 67.8 | 56.3 / 68.6 | 981 / 0 / 0 |
| N2 | K | 20 rows | 120.6 / 130.1 | 56.5 / 63.3 | 60.4 / 82.1 | 12 / 12 / 12 |
| N2 | K | many rows | 120 / 190.8 | 69.8 / 80.9 | 64.3 / 70.8 | 981 / 11 / 0 |
| N2 | S | zero (all tokens absent) | 54.9 / 65.5 | 66.1 / 77.4 | 66.4 / 81.2 | 0 / 0 / 0 |
| N2 | S | zero (common first token) | 62.4 / 67.1 | 69.5 / 85.4 | 77.7 / 87.3 | 482 / 0 / 0 |
| N2 | S | 20 rows | 65.9 / 72.9 | 65.5 / 75.1 | 66.5 / 71.3 | 0 / 0 / 0 |
| N2 | S | many rows | 59.9 / 62.5 | 68.6 / 81.2 | 68.3 / 75.4 | 482 / 4 / 0 |
| N2 counter-example | K | zero (all tokens absent) | 180.9 / 207.1 | 192 / 224.6 | 195.2 / 236 | 0 / 0 / 0 |
| N2 counter-example | K | zero (common first token) | 162.2 / 200.4 | 194.4 / 242.9 | 194.1 / 219.1 | 981 / 0 / 0 |
| N2 counter-example | K | 20 rows | 191.2 / 209.2 | 211.2 / 233 | 202.5 / 243.3 | 12 / 12 / 12 |
| N2 counter-example | K | many rows | 166.2 / 182.4 | 193 / 217.9 | 190.9 / 230.7 | 981 / 11 / 0 |
| N2 counter-example | S | zero (all tokens absent) | 166.2 / 189 | 187 / 213.1 | 184.3 / 209.3 | 0 / 0 / 0 |
| N2 counter-example | S | zero (common first token) | 156.8 / 178.5 | 177.3 / 195.8 | 193.2 / 224.8 | 482 / 0 / 0 |
| N2 counter-example | S | 20 rows | 155.1 / 181.2 | 181.9 / 202.2 | 184.9 / 204.5 | 0 / 0 / 0 |
| N2 counter-example | S | many rows | 162.7 / 187.9 | 198.6 / 222 | 201 / 223.8 | 482 / 4 / 0 |

### M1: page, page+count and count as separate statements (base table, median / p95 ms)

| shape | case | tokens | page+count (one scan) | page only | count only |
| --- | --- | --- | --- | --- | --- |
| K | zero (all tokens absent) | 1 | 86.5 / 101.6 | 88.8 / 108 | 90.6 / 124 |
| K | zero (all tokens absent) | 2 | 50.8 / 55.5 | 47.4 / 52.9 | 107.3 / 121.3 |
| K | zero (all tokens absent) | 3 | 52 / 60.1 | 51.6 / 55.9 | 110.7 / 145.5 |
| K | zero (common first token) | 1 | 100.9 / 125.2 | 98.7 / 151.7 | 94.1 / 120.8 |
| K | zero (common first token) | 2 | 54.3 / 61.5 | 54.1 / 59.3 | 114.3 / 142.9 |
| K | zero (common first token) | 3 | 57.8 / 61.3 | 57.2 / 64.6 | 118 / 143.2 |
| K | 20 rows | 1 | 118.6 / 125.7 | 90.4 / 125.9 | 92.1 / 107.3 |
| K | 20 rows | 2 | 53.8 / 60.7 | 46.9 / 51.6 | 107.3 / 115.7 |
| K | 20 rows | 3 | 52.1 / 60.9 | 53.8 / 57.6 | 105 / 120.1 |
| K | many rows | 1 | 93.2 / 111.4 | 94.7 / 103.8 | 101.8 / 122.1 |
| K | many rows | 2 | 50.7 / 58.5 | 49.7 / 60.5 | 107.4 / 119.7 |
| K | many rows | 3 | 48.4 / 52.6 | 50.7 / 55.2 | 112.9 / 129.6 |
| S | zero (all tokens absent) | 1 | 42.9 / 47.6 | 42.3 / 48 | 88.9 / 117 |
| S | zero (all tokens absent) | 2 | 46 / 51.3 | 47.8 / 55 | 47.4 / 51.8 |
| S | zero (all tokens absent) | 3 | 46.9 / 48.9 | 45.8 / 48.7 | 47.3 / 50.8 |
| S | zero (common first token) | 1 | 47 / 55.6 | 45.6 / 49.3 | 94.4 / 103.5 |
| S | zero (common first token) | 2 | 51.1 / 54.3 | 50.9 / 63.8 | 55.5 / 63.7 |
| S | zero (common first token) | 3 | 52.8 / 63.3 | 53.1 / 58.2 | 55.6 / 62 |
| S | 20 rows | 1 | 44.8 / 50.4 | 46.4 / 49 | 90.8 / 110 |
| S | 20 rows | 2 | 50.8 / 56.1 | 51.5 / 60.2 | 52.7 / 68.5 |
| S | 20 rows | 3 | 50.6 / 56.8 | 54.9 / 61 | 52.5 / 59.5 |
| S | many rows | 1 | 48.1 / 53.9 | 49.7 / 54.5 | 98.7 / 125.1 |
| S | many rows | 2 | 53.3 / 60.6 | 51.4 / 55.7 | 56.1 / 60.5 |
| S | many rows | 3 | 51.6 / 59.4 | 54.7 / 61.3 | 54.3 / 59.5 |

### Supplements: S with readable planted fields, regex-only S (N8), no parallel workers (median / p95 ms)

| group | case | median | p95 | matches |
| --- | --- | --- | --- | --- |
| S 20-match (R holds the planted fields) | 1 token(s) | 41.7 | 46 | 12 |
| S 20-match (R holds the planted fields) | 2 token(s) | 53.8 | 60.1 | 12 |
| S 20-match (R holds the planted fields) | 3 token(s) | 53.4 | 60 | 12 |
| N8 regex-only S | LIKE only, 'smith' (981 rows pass LIKE) | 93.1 | 127.1 | 981 |
| N8 regex-only S | S, 'smith' (LIKE passes 981 rows, regex rejects all: R excludes names) | 44.3 | 47.5 | 981 |
| N8 regex-only S | S, absent token (LIKE passes 0 rows: no regex runs) | 42.1 | 51.5 | 0 |
| N8 regex-only S | regex alone on every row (no LIKE), 'smith', R excludes names | 184.8 | 230.1 | 981 |
| N8 regex-only S | S, 'a' (LIKE passes almost every row; worst case for the regex), R excludes names | 82 | 94 | 16922 |
| serial (no parallel workers) K | zero (all tokens absent), 1 token(s) | 89.4 | 112.9 | 0 |
| serial (no parallel workers) K | zero (all tokens absent), 2 token(s) | 102.6 | 138.3 | 0 |
| serial (no parallel workers) K | zero (all tokens absent), 3 token(s) | 106.7 | 136.3 | 0 |
| serial (no parallel workers) K | zero (common first token), 1 token(s) | 92.2 | 104.1 | 981 |
| serial (no parallel workers) K | zero (common first token), 2 token(s) | 109.5 | 120.3 | 0 |
| serial (no parallel workers) K | zero (common first token), 3 token(s) | 108.6 | 111.8 | 0 |
| serial (no parallel workers) K | many rows, 1 token(s) | 92.1 | 117 | 981 |
| serial (no parallel workers) K | many rows, 2 token(s) | 120.6 | 139.4 | 11 |
| serial (no parallel workers) K | many rows, 3 token(s) | 111.7 | 149 | 0 |
| serial (no parallel workers) S | zero (all tokens absent), 1 token(s) | 86.1 | 119.9 | 0 |
| serial (no parallel workers) S | zero (all tokens absent), 2 token(s) | 104.9 | 133.5 | 0 |
| serial (no parallel workers) S | zero (all tokens absent), 3 token(s) | 104 | 119.1 | 0 |
| serial (no parallel workers) S | zero (common first token), 1 token(s) | 98.5 | 121.3 | 482 |
| serial (no parallel workers) S | zero (common first token), 2 token(s) | 113.3 | 129.5 | 0 |
| serial (no parallel workers) S | zero (common first token), 3 token(s) | 112.5 | 128.3 | 0 |
| serial (no parallel workers) S | many rows, 1 token(s) | 94.3 | 106.4 | 482 |
| serial (no parallel workers) S | many rows, 2 token(s) | 113.8 | 135.5 | 4 |
| serial (no parallel workers) S | many rows, 3 token(s) | 120.3 | 148.3 | 0 |

### M3: own key + 2 relations (target partitions 100k) + 1 child type (300k) (median / p95 ms; 15 runs)

| case | tokens | variant | median | p95 | matches |
| --- | --- | --- | --- | --- | --- |
| zero (all tokens absent) | 1 | own key only (= M1) | 57.5 | 66.2 | 0 |
| zero (all tokens absent) | 1 | + 2 relations | 219.1 | 247.5 | 0 |
| zero (all tokens absent) | 1 | + 2 relations + 1 child type | 360.9 | 412.8 | 0 |
| zero (all tokens absent) | 2 | own key only (= M1) | 32.8 | 37.5 | 0 |
| zero (all tokens absent) | 2 | + 2 relations | 223 | 254.4 | 0 |
| zero (all tokens absent) | 2 | + 2 relations + 1 child type | 413.1 | 455.6 | 0 |
| 20 rows (planted on item descr / order lines) | 1 | own key only (= M1) | 55.9 | 58 | 0 |
| 20 rows (planted on item descr / order lines) | 1 | + 2 relations | 209.9 | 289.6 | 2 |
| 20 rows (planted on item descr / order lines) | 1 | + 2 relations + 1 child type | 330.7 | 364.1 | 2 |
| 20 rows (planted on item descr / order lines) | 2 | own key only (= M1) | 34 | 35.4 | 0 |
| 20 rows (planted on item descr / order lines) | 2 | + 2 relations | 237.7 | 265.3 | 0 |
| 20 rows (planted on item descr / order lines) | 2 | + 2 relations + 1 child type | 380.4 | 498.2 | 0 |
| many rows | 1 | own key only (= M1) | 58.9 | 85.6 | 0 |
| many rows | 1 | + 2 relations | 228.9 | 271.4 | 439 |
| many rows | 1 | + 2 relations + 1 child type | 356.3 | 448.7 | 439 |
| many rows | 2 | own key only (= M1) | 29.4 | 33.2 | 0 |
| many rows | 2 | + 2 relations | 234.8 | 261.9 | 2 |
| many rows | 2 | + 2 relations + 1 child type | 386.8 | 458.8 | 2 |

### M4: fuzzy statement (page + count, one scan; 10 runs per token)

pg_trgm: pg_trgm 1.6 trusted=true; pg_trgm 1.5 trusted=true. postgres: datcollate=en_US.utf8 datctype=en_US.utf8 provider=c.

| theta | prefilter | token | median | p95 | rows returned |
| --- | --- | --- | --- | --- | --- |
| 0.4 | on | jonh (john (4 chars, transposition)) | 380.7 | 432.1 | 4311 |
| 0.4 | on | smiht (smith (5)) | 378.7 | 392.1 | 482 |
| 0.4 | on | jonathn (jonathan (7)) | 386.6 | 421.6 | 1386 |
| 0.4 | on | springfeild (springfield (11)) | 428 | 456.6 | 1267 |
| 0.4 | on | forklfit (forklift (8, planted word)) | 388.4 | 437.7 | 684 |
| 0.4 | off | jonh (john (4 chars, transposition)) | 1113.6 | 1163 | 4311 |
| 0.4 | off | smiht (smith (5)) | 1104.4 | 1142.9 | 482 |
| 0.4 | off | jonathn (jonathan (7)) | 1118.4 | 1189 | 1386 |
| 0.4 | off | springfeild (springfield (11)) | 1121.7 | 1169.7 | 1267 |
| 0.4 | off | forklfit (forklift (8, planted word)) | 1075.8 | 1155.6 | 684 |
| 0.5 | on | jonh (john (4 chars, transposition)) | 378.1 | 413.5 | 1873 |
| 0.5 | on | smiht (smith (5)) | 392.2 | 428.2 | 482 |
| 0.5 | on | jonathn (jonathan (7)) | 407.6 | 425.8 | 1379 |
| 0.5 | on | springfeild (springfield (11)) | 442.9 | 484.5 | 1267 |
| 0.5 | on | forklfit (forklift (8, planted word)) | 416.9 | 483.6 | 684 |
| 0.5 | off | jonh (john (4 chars, transposition)) | 1087.7 | 1149.4 | 1873 |
| 0.5 | off | smiht (smith (5)) | 1184.5 | 1234.8 | 482 |
| 0.5 | off | jonathn (jonathan (7)) | 1169.2 | 1372.2 | 1379 |
| 0.5 | off | springfeild (springfield (11)) | 1232.8 | 1380.5 | 1267 |
| 0.5 | off | forklfit (forklift (8, planted word)) | 1157 | 1310.2 | 684 |

Pooled (median of medians / worst p95):

| theta | prefilter | median | worst p95 |
| --- | --- | --- | --- |
| 0.4 | on | 386.6 | 456.6 |
| 0.4 | off | 1113.6 | 1189 |
| 0.5 | on | 407.6 | 484.5 |
| 0.5 | off | 1169.2 | 1380.5 |

Shape S (also confirms word_similarity on the readable segments), theta 0.5, prefilter on:

| token | median | p95 |
| --- | --- | --- |
| jonh | 394.7 | 414.5 |
| smiht | 398.7 | 414.3 |
| jonathn | 412.1 | 458.8 |
| springfeild | 459.5 | 536.1 |
| forklfit | 437.1 | 453.6 |

Recall, precision and prefilter equality over the typo set (60 Latin, 20 Greek, 20 Cyrillic typos of words present in the data; ground truth = rows whose first name, last name or city is within Levenshtein distance 2 of the typed word, 1 for 3-letter words; en_US.utf8 database, 100k-row tenant):

| theta | script | queries | prefilter on = off | recall % | precision % | avg rows returned | queries returning nothing |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0.4 | all | 100 | 95/100 | 74.9 | 97.7 | 751.7 | 9 |
| 0.4 | latin | 60 | 55/60 | 72.8 | 96.3 | 1200.1 | 4 |
| 0.4 | greek | 20 | 20/20 | 75.5 | 100 | 74.6 | 3 |
| 0.4 | cyrillic | 20 | 20/20 | 80.8 | 99.9 | 83.8 | 2 |
| 0.5 | all | 100 | 98/100 | 60.7 | 88.8 | 443.3 | 20 |
| 0.5 | latin | 60 | 58/60 | 56.7 | 80.9 | 694 | 13 |
| 0.5 | greek | 20 | 20/20 | 60.8 | 100 | 59.9 | 5 |
| 0.5 | cyrillic | 20 | 20/20 | 72.5 | 100 | 74.3 | 2 |

Queries where prefilter-on and prefilter-off returned different rows (7 of 200): jon/john theta 0.4: 4311 vs 4353; ana/anna theta 0.4: 2491 vs 2568; npah/noah theta 0.4: 1 vs 27; bran/brian theta 0.4: 3463 vs 3524; mooe/moore theta 0.4: 2015 vs 2072; jon/john theta 0.5: 4311 vs 4353; ana/anna theta 0.5: 2491 vs 2568.

Locale (N9): the same typo set on a 20k-row copy in two databases (recall % of rows, theta 0.5):

| database | Latin | Greek | Cyrillic |
| --- | --- | --- | --- |
| main (en_US.utf8) (datctype en_US.utf8) | 50.5% (5/20 found nothing) | 60.8% (5/20 found nothing) | 72.4% (2/20 found nothing) |
| LC_CTYPE=C (datctype C) | 50.3% (5/20 found nothing) | 0% (20/20 found nothing) | 0% (20/20 found nothing) |

### M5: rebuild of a 12-field key on a populated shared table, with a reader and a writer probing every few ms

Rows are pooled across all tenants of the table. The runtime role sees about half of them. "Blocked" is the longest single statement latency seen by the probe.

| pooled rows | rebuild # | ALTER ms | reader max blocked ms | writer max blocked ms | attnum of key after |
| --- | --- | --- | --- | --- | --- |
| 10000 | 1 | 47251.8 | 47243.7 | 47242.1 | 19 |
| 10000 | 2 | 52553.3 | 52546.6 | 52548.6 | 20 |
| 10000 | 3 | 60589.9 | 60585.5 | 60584 | 21 |
| 25000 | 1 | 123376.2 | 123362.9 | 123363.6 | 19 |
| 25000 | 2 | 131578.4 | 131564.4 | 131566.8 | 20 |
| 25000 | 3 | 137195.9 | 137180.6 | 137180 | 21 |
| 100000 | 1 | 471189.3 | 471149 | 471151 | 19 |

Single statement `DROP COLUMN k, ADD COLUMN k ... GENERATED ... STORED` accepted: yes (every row above). ALTER COLUMN ... SET EXPRESSION is PG17+; server_version=16.14. Column cap on a 3-column table, rebuilt in a loop: psql:<stdin>:7: NOTICE:  failed at rebuild 1598: tables can have at most 1600 columns; max attnum 3.

### M5b: where the per-row key cost goes (superuser, no RLS, 100000 rows, median of 3 full scans, ms)

| expression | ms |
| --- | --- |
| fold(name) only | 3424.4 |
| lower(name) | 27.9 |
| nsm_search_key_v1(name) | 16979.9 |
| full 12-field key expression | 163651.5 |
| nsm_search_key_v1b(name) (ASCII fast path) | 559.9 |
| full 12-field key with the fast path | 2840 |
| rows where v1 and fast path differ (12 fields) | 0 |

### M5c: the same rebuild with the ASCII fast-path normaliser (nsm_search_key_v1b), ALTER time = blocking time (median / all reps, ms)

| pooled rows | rebuild ms (each rep) |
| --- | --- |
| 10000 | 939.7 / 968.1 / 971.6 |
| 25000 | 2257.8 / 2475.5 / 2288.4 |
| 100000 | 8899.1 |
