# LIST-SEARCH-TYPO-DESIGN — measurements (amended)

> **Historical; a point-in-time measurement; see record `LIST-SEARCH-TYPO-T1` (`packet/LIST-SEARCH-TYPO-T1`, PR 266, not in this tree when carried).****
>
> Carried by NOTES-CARRY-1 from `packet/LIST-SEARCH-TYPO-DESIGN` `40fffeed2`. The text below is as written then: its status,
> line numbers and plans are not current. Records and reviews it names may exist only on that branch.

Status: **AMENDED** (cloud lane, 2026-12-10, amendments 1-12 of the design read). Design note:
[`../../design-notes/LIST-SEARCH-TYPO.md`](../../design-notes/LIST-SEARCH-TYPO.md). Harness: `scripts/perf/list-search-typo.mjs`.
Everything below was re-run for the amendments; none of the first version's numbers is reused. Local PostgreSQL 16.15
(Ubuntu), 4 cores, 16 GiB, `shared_buffers` 1 GB, `en_US.UTF-8` plus a C-ctype database, Node 22.23.5. One host, warm
cache, one connection at a time except where a table says two. 25 timed runs per series, first round discarded.

## What changed in the method

| Amendment | What the harness now does |
|---|---|
| 2 | The statement is **PR 225's**: the harness imports `search-key.ts`, `unicode-case-fold.ts` and `search-key-predicate.ts` from `origin/packet/LIST-SEARCH-1` (`645d0fb3`) with `git show`, and builds the key column, the segment tags, the normaliser body and the predicate with those exports. It does not re-implement them. The page and count statements follow `listSharedRecords` (`module-runtime-interpreter.ts` :10255-10268 page, :10305-10320 count). Normaliser parity SQL vs TypeScript: 0 differences over 12 strings. |
| 4 | One storage shape: `nsm_search_vocab` with `del`, `tag`, `word`, `n`, primary key `(tenant, environment, entity, company, del, tag, word)` (the design note's), plus the append-only `nsm_search_vocab_pending`. The first version's second table (`..._del`) and `wlen` column are gone. |
| 5 | A second data set built from dictionaries (American English, French, Spanish, Italian, German), Zipf-distributed: 100,000 customers, 60,000 items, 99 other tenants. 630 sampled words and 630 single-edit typos, stratified by length and frequency. |
| 7 | Two real sessions, a shared uncommitted word, a deadlock. |
| 1 | Identifier padding on 300 random codes, the anchoring cases, and latency. |
| 6 | The close tier is a second statement that runs only when the page statement returns fewer than 5 rows; a token that is itself a vocabulary word is not corrected. |

## What to read first

| Finding | Where |
|---|---|
| **PR 225's own page statement** is 38-52 ms p95 at 100k rows when the list's columns are all keyed text (parallel plan). The same statement with **one selected enum column** costs **0.72-0.81 s per statement** (page and count each): the per-row legacy fold ORed in for a column the key does not read (`searchPredicate` :9931-9933). This is not typo-specific and is filed for the orchestrator (design note §6). | "PR 225's statement", the "unkeyed enum column" tables |
| On the dense customer table the planner picks a **serial primary-key index scan** for PR 225's page statement even with parallel workers available (121-150 ms median, p95 up to 210). With the bitmap plan (`enable_indexscan = off`) it is 37-42 ms. The correction does not cause this. | "Statements on dense data", `parallel` vs `parallel-bitmap` |
| Typo search total (page + lookup + close tier), slice 0's data: p95 **87-102 ms** parallel, 140-232 ms serial-bitmap. Run on two connections at once: p95 **77-85 ms** parallel, 112-134 ms serial-bitmap. | "PR 225's statement, then ..." and "two connections at once" |
| Dense data, bitmap plan: typo total p95 **98-127 ms** (customers), 33-49 ms (items); two connections 77-85 ms. | "Statements on dense data" |
| A trigger that writes the vocabulary directly **queues** concurrent writers of one new word (B waited 1.74 s of A's 2.0 s) and **deadlocks** with opposite word order (`deadlock detected` after 1.34 s). The pending-log path waits 36 ms and does not deadlock. Bulk insert of 10k rows with a new 32-letter word each: 6.2 s directly, 1.26 s via the log. | "Concurrent writers", "Write cost" |
| Dense vocabulary: 29.7k distinct words per customer company, 60.8k for items; 8.85 rows per word; **307 bytes per row, 2.7 KB per word**; the dense tenant (160k records) is 1.48M vocabulary rows, **432 MB**. Notes alone would add 48.5k words to a customer company (union 68.2k); item descriptions bring items to 78.4k. | "Dense vocabulary" |
| Recall of the intended word within the cap of 3: **97.0%** overall (96.7% with the skip rule), 91% for 4-5 letter words, 99-100% for longer ones. First place 90%. Within 8: 99.8%. | "Recall of the intended word" |
| False correction: of dictionary words **absent** from a scope, **52.5%** receive a neighbour (93% of 4-5 letter words, 33% of 9+). Of words **present** in the scope, 60.6% have a neighbour; with the skip rule none are corrected. | "False correction" |
| Identifier padding: 300/300 found, every result equals the ground truth; with a LIKE prefilter the close tier costs the same as the page statement (35 ms), regex alone +20 ms. | "Identifier padding" |

Plan modes. `parallel`: the planner's choice on this host. `parallel-bitmap`: `enable_indexscan = off` with workers.
`serial`: no workers (the planner walks the primary key over the whole tenant). `serial-bitmap`: no workers, no plain
index scan (slice 0's pinned serial plan). The slice-0 tables (`cust`) were run before `parallel-bitmap` was added, so
they carry the first three modes; the dense tables carry all of those that matter.

The text below is the generated `report.md`, unedited.

Generated by `scripts/perf/list-search-typo.mjs` (`report.md`). Medians / p95 in ms. Role `north_star_module_runtime` under forced RLS unless a row says otherwise; the vocabulary runner is the `nsm_maint` role, also under forced RLS.

## Environment

```json
{
 "version": "16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)",
 "datctype": [
  "lst: en_US.UTF-8 / en_US.UTF-8",
  "lstc: C / C"
 ],
 "shared_buffers": "1GB",
 "parallel_workers_per_gather": "2",
 "nproc": "4",
 "mem": "16087 MiB",
 "rows": 100000,
 "reps": 25,
 "ls1Ref": "origin/packet/LIST-SEARCH-1",
 "ls1Sha": "645d0fb393216dd5a2fe7d1860f41054281c6c90",
 "node": "v22.23.5"
}
```

The search statement is PR 225's, built by importing its own modules at `645d0fb393216dd5a2fe7d1860f41054281c6c90` (`parseSearchText`, `searchKeyExpressionSql`, `searchKeySegmentTag`, `buildSearchKeyPredicate`, `searchKeyFunctionSource`). SQL/TypeScript normaliser parity: {"samples":12,"differences":0}.

## Vocabulary: one table, the design's shape

Slice 0 data set (generator verbatim), v1 fields: display name, first/last name, address line, city.

| entity | vocabulary rows (all deletions) | word rows | distinct words | words in the largest scope |
| --- | --- | --- | --- | --- |
| cust | 8321 | 1183 | 238 | 238 |
| syn10k | 98331 | 12183 | 10310 | 10310 |
| syn200k | 1602399 | 179698 | 148151 | 148151 |
| syn50k | 436070 | 50921 | 44093 | 44093 |

```json
{
 "tables": {
  "vocab_total_mb": 800.1953125,
  "vocab_heap_mb": 317.2109375,
  "vocab_rows_all": 2902589,
  "cust_mb": 117.25
 },
 "perCompanyAndField": [
  "A name=237",
  "A first_name=94",
  "A address_line=101",
  "A city=41",
  "A last_name=122",
  "B name=232",
  "B first_name=94",
  "B address_line=101",
  "B city=41",
  "B last_name=120"
 ]
}
```

### The runner (sweep and prune), maintenance role

| operation | transactions | total ms | longest transaction ms |
| --- | --- | --- | --- |
| build one (tenant, entity) from nothing | 42 | 1028.9 | 5.8 |
| nightly sweep, nothing changed |  | 935 | 4.5 |
| prune 20,000 stale words | 46 | 16801.8 | 495.6 |

## Write cost

| case | median / p95 ms |
| --- | --- |
| 10k rows, words already known, no trigger | 779.4 / 829.1 |
| 10k rows, words already known, design: trigger -> pending log | 1231.6 / 1436.8 |
| 10k rows, words already known, rejected: trigger -> vocabulary directly | 1393.1 / 1483.9 |
| 10k rows, every row brings one new 32-letter word, no trigger | 885.6 / 917.9 |
| 10k rows, every row brings one new 32-letter word, design: trigger -> pending log | 1262.7 / 1495.7 |
| 10k rows, every row brings one new 32-letter word, rejected: trigger -> vocabulary directly | 6161.3 / 6333 |
| single insert-known, no trigger | 0.4 / 0.5 |
| single insert-known, design: trigger -> pending log | 0.7 / 1 |
| single insert-known, rejected: trigger -> vocabulary directly | 1.1 / 1.4 |
| single insert-new, no trigger | 0.3 / 0.5 |
| single insert-new, design: trigger -> pending log | 0.8 / 1.2 |
| single insert-new, rejected: trigger -> vocabulary directly | 1.5 / 2.1 |
| single update, no trigger | 0.6 / 1.1 |
| single update, design: trigger -> pending log | 0.9 / 1.5 |
| single update, rejected: trigger -> vocabulary directly | 0.6 / 1.1 |

```json
{
 "drain": {
  "pendingRows": 1000,
  "ms": 81.5,
  "note": "one transaction, as the maintenance role"
 },
 "pendingAfterSingles": 1000,
 "pendingAfterDrain": 0
}
```

## Concurrent writers of an uncommitted word

| case | session A | session B |
| --- | --- | --- |
| rejected direct trigger (cust_dir): B writes the same new word while A's transaction is open | 2038.3 ms  | 1736.6 ms  |
| rejected direct trigger (cust_dir): B writes an already-committed word while A's transaction is open | 2033.5 ms  | 38.7 ms  |
| rejected direct trigger (cust_dir): two transactions, two new words each, opposite order | 1444 ms  | 1339.6 ms psql:<stdin>:5: ERROR:  deadlock detected |
| design: pending log (cust): B writes the same new word while A's transaction is open | 2037 ms  | 35.8 ms  |
| design: pending log (cust): B writes an already-committed word while A's transaction is open | 2045.1 ms  | 36 ms  |
| design: pending log (cust): two transactions, two new words each, opposite order | 1047.8 ms  | 341 ms  |

```json
{"pendingNow":12,"drainMs":6.1,"pendingAfterDrain":0}
```

## The lookup, by vocabulary size in one scope (median / p95 incl. the OSA step)

| words in the scope | A: deletion index | B: levenshtein scan | C: pg_trgm, forced RLS | D: fetch + OSA | C2: pg_trgm GIN, owner path |
| --- | --- | --- | --- | --- | --- |
| 238 | 0.3 / 0.5 | 0.6 / 1 | 1.3 / 1.8 | 0.7 / 1.1 | 2.3 / 6 |
| 10310 | 0.4 / 0.7 | 6.8 / 9.7 | 17.3 / 22 | 9 / 12.4 | 2.4 / 4.7 |
| 44093 | 0.3 / 0.6 | 37.4 / 43.9 | 76.1 / 90.9 | 46.5 / 58.5 | 2.2 / 4.6 |
| 148151 | 0.4 / 0.8 | 84.1 / 93.9 | 130.3 / 148.1 | 104.9 / 140.5 | 2.5 / 4.2 |

### lookup del 'jonh' over syn50k
```
Index Scan using nsm_search_vocab_pkey on nsm_search_vocab v  (cost=1.06..182.02 rows=17 width=12) (actual time=0.138..0.263 rows=4 loops=1)
  Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()) AND (entity = 'syn50k'::text) AND (company_id = ANY ('{aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa}'::uuid[])) AND (del = ANY ('{jonh,onh,jnh,joh,jon}'::text[])) AND (tag = ANY ('{,,,,}'::text[])))
  Buffers: shared hit=104
Planning:
  Buffers: shared hit=306
Planning Time: 1.147 ms
Execution Time: 0.287 ms
```

### lookup lev 'jonh' over syn50k
```
Index Scan using nsm_search_vocab_words on nsm_search_vocab v  (cost=1.05..5543.44 rows=2 width=12) (actual time=3.084..42.997 rows=72 loops=1)
  Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()) AND (entity = 'syn50k'::text) AND (company_id = ANY ('{aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa}'::uuid[])) AND (tag = ANY ('{,,,,}'::text[])))
  Filter: ((char_length(word) >= 2) AND (char_length(word) <= 6) AND (north_star_module.levenshtein_less_equal('jonh'::text, word, 2) <= 2))
  Rows Removed by Filter: 50849
  Buffers: shared hit=27537
Planning:
  Buffers: shared hit=305
Planning Time: 0.965 ms
Execution Time: 43.303 ms
```

### lookup trgm 'jonh' over syn50k
```
Limit  (cost=5570.32..5570.34 rows=8 width=16) (actual time=88.501..88.504 rows=2 loops=1)
  Buffers: shared hit=27543
  ->  Sort  (cost=5570.32..5571.45 rows=453 width=16) (actual time=88.499..88.501 rows=2 loops=1)
        Sort Key: (max(north_star_module.similarity('jonh'::text, word))) DESC, word COLLATE "C"
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=27543
        ->  GroupAggregate  (cost=5549.90..5561.26 rows=453 width=16) (actual time=88.466..88.470 rows=2 loops=1)
              Group Key: word
              Buffers: shared hit=27537
              ->  Sort  (cost=5549.90..5551.04 rows=456 width=12) (actual time=88.435..88.436 rows=5 loops=1)
                    Sort Key: word COLLATE "C"
                    Sort Method: quicksort  Memory: 25kB
                    Buffers: shared hit=27537
                    ->  Index Scan using nsm_search_vocab_words on nsm_search_vocab v  (cost=1.05..5529.76 rows=456 width=12) (actual time=10.058..88.400 rows=5 loops=1)
                          Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()) AND (entity = 'syn50k'::text) AND (company_id = ANY ('{aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa}'::uuid[])) AND (tag = ANY ('{,,,,}'::text[])))
                          Filter: (north_star_module.similarity('jonh'::text, word) >= '0.3'::double precision)
                          Rows Removed by Filter: 50916
                          Buffers: shared hit=27537
Planning:
  Buffers: shared hit=270
Planning Time: 0.877 ms
Execution Time: 88.993 ms
```

### lookup client 'jonh' over syn50k
```
Index Scan using nsm_search_vocab_words on nsm_search_vocab v  (cost=1.05..5536.60 rows=7 width=12) (actual time=0.138..42.071 rows=4551 loops=1)
  Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()) AND (entity = 'syn50k'::text) AND (company_id = ANY ('{aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa}'::uuid[])) AND (tag = ANY ('{,,,,}'::text[])))
  Filter: ((char_length(word) >= 3) AND (char_length(word) <= 5))
  Rows Removed by Filter: 46370
  Buffers: shared hit=27537
Planning:
  Buffers: shared hit=305
Planning Time: 1.276 ms
Execution Time: 42.301 ms
```

### lookup trgmGin 'jonh' over syn50k
```
Limit  (cost=1648.58..1648.60 rows=8 width=16) (actual time=4.841..4.843 rows=2 loops=1)
  Buffers: shared hit=1343
  ->  Sort  (cost=1648.58..1648.69 rows=46 width=16) (actual time=4.839..4.840 rows=2 loops=1)
        Sort Key: (max(north_star_module.similarity('jonh'::text, word))) DESC, word COLLATE "C"
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=1343
        ->  GroupAggregate  (cost=1646.51..1647.66 rows=46 width=16) (actual time=4.820..4.823 rows=2 loops=1)
              Group Key: word
              Buffers: shared hit=1337
              ->  Sort  (cost=1646.51..1646.62 rows=46 width=12) (actual time=4.808..4.809 rows=5 loops=1)
                    Sort Key: word COLLATE "C"
                    Sort Method: quicksort  Memory: 25kB
                    Buffers: shared hit=1337
                    ->  Bitmap Heap Scan on nsm_search_vocab_open v  (cost=54.41..1645.24 rows=46 width=12) (actual time=4.783..4.796 rows=5 loops=1)
                          Recheck Cond: (word OPERATOR(north_star_module.%) 'jonh'::text)
                          Rows Removed by Index Recheck: 2215
                          Filter: ((company_id = ANY ('{aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa}'::uuid[])) AND (tenant_id = '00000000-0000-4000-8000-000000000000'::uuid) AND (entity = 'syn50k'::text) AND (tag = ANY ('{,,,,}'::text[])))
                          Rows Removed by Filter: 1005
                          Heap Blocks: exact=1321
                          Buffers: shared hit=1337
                          ->  Bitmap Index Scan on nsm_search_vocab_open_word_idx  (cost=0.00..54.40 rows=547 width=0) (actual time=0.808..0.808 rows=3225 loops=1)
                                Index Cond: (word OPERATOR(north_star_module.%) 'jonh'::text)
                                Buffers: shared hit=16
Planning:
  Buffers: shared hit=253
Planning Time: 1.077 ms
Execution Time: 4.935 ms
```

## PR 225's statement, then (only when the exact tier is thin) lookup + close tier — 100k rows in the viewer's tenant

"Total" is what the user waits: the page statement alone when it returns 5 or more rows (plus the count statement is separate and not added); otherwise page + lookup + close tier. 50-row page, LIMIT 51.

### parallel

| query | exact rows | what ran | corrections | PR 225 page | count | lookup | close tier | **total** |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| jonh | 0 | S1 + lookup + close tier | john | 40.1 / 45.5 | 39.7 / 45.4 | 0.7 / 1 | 54 / 60.5 | **96.5 / 100.9** |
| smiht | 0 | S1 + lookup + close tier | smith | 36.5 / 41.4 | 37.6 / 43.8 | 0.6 / 1 | 50.7 / 59.3 | **88.7 / 99.5** |
| springfeild | 0 | S1 + lookup + close tier | springfield | 36.7 / 41.9 | 36 / 40.4 | 0.6 / 0.9 | 50.3 / 53.8 | **87.6 / 95.7** |
| richadrson | 0 | S1 + lookup + close tier | richardson | 36.6 / 40.1 | 37.4 / 40.4 | 0.6 / 0.9 | 53 / 63.7 | **90.4 / 101.9** |
| jonathn | 0 | S1 + lookup + close tier | jonathan | 34.5 / 37.7 | 34.3 / 36.9 | 0.6 / 0.8 | 45.9 / 50 | **80.9 / 86.7** |
| jonh smiht | 0 | S1 + lookup + close tier | john / smith | 40.5 / 48.6 | 41 / 44.8 | 1 / 1.4 | 47.7 / 51.3 | **89.1 / 99.4** |
| ивнов | 0 | S1 + lookup + close tier | иванов | 35.7 / 39.4 | 35.9 / 43.1 | 0.6 / 0.8 | 46 / 53 | **82.3 / 92.1** |
| quillbrook | 3 | S1 + lookup (no candidates) | - | 35.5 / 37.9 | 34.5 / 37.8 | 0.6 / 0.9 | - | **36.1 / 38.6** |
| quillbrok | 0 | S1 + lookup + close tier | quillbrook | 36.4 / 43 | 36.2 / 41 | 0.7 / 0.9 | 46.5 / 54.5 | **83.3 / 97.7** |
| qzxjvk | 0 | S1 + lookup (no candidates) | - | 38.7 / 43.9 | 38.3 / 41 | 0.7 / 0.8 | - | **39.5 / 44.5** |
| qzxjvk wvhqtz | 0 | S1 + lookup (no candidates) |  /  | 40.4 / 46 | 40.4 / 45.3 | 1 / 1.6 | - | **41.3 / 47.6** |
| smith | 51 | S1 only | - | 42.8 / 50.3 | 42.1 / 52 | - | - | **86.1 / 102.9** |
| smith springfield | 26 | S1 only |  /  | 48.4 / 52.4 | 48.4 / 51.6 | - | - | **48.4 / 52.4** |
| zephyrquill | 12 | S1 only | - | 39.2 / 44.3 | 39.7 / 44.5 | - | - | **39.2 / 44.3** |

### parallel, with an unkeyed enum column (per-row legacy fold ORed in)

| query | exact rows | what ran | corrections | PR 225 page | count | lookup | close tier | **total** |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| jonh | 0 | S1 + lookup + close tier | john | 729.6 / 772 | 739.3 / 758.6 | 0.6 / 0.8 | 47.8 / 52.5 | **777.4 / 823.8** |
| smith | 51 | S1 only | - | 721.5 / 772.3 | 721.4 / 755.6 | - | - | **1439 / 1495.7** |
| qzxjvk | 0 | S1 + lookup (no candidates) | - | 730.8 / 813.8 | 727.4 / 822 | 0.7 / 0.8 | - | **731.5 / 814.5** |

### serial

| query | exact rows | what ran | corrections | PR 225 page | count | lookup | close tier | **total** |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| jonh | 0 | S1 + lookup + close tier | john | 111.3 / 122.2 | 112 / 125.2 | 0.7 / 1 | 158.9 / 174.8 | **270.1 / 290.5** |
| smiht | 0 | S1 + lookup + close tier | smith | 119.6 / 137.5 | 118.5 / 140.4 | 0.7 / 0.9 | 168.9 / 183.2 | **285.7 / 316.4** |
| springfeild | 0 | S1 + lookup + close tier | springfield | 118.6 / 129.8 | 121.4 / 131.2 | 0.8 / 1 | 164 / 180.9 | **286.3 / 304.7** |
| richadrson | 0 | S1 + lookup + close tier | richardson | 118.5 / 130.1 | 119.1 / 126.9 | 0.7 / 0.9 | 168.9 / 186.9 | **291.4 / 306.3** |
| jonathn | 0 | S1 + lookup + close tier | jonathan | 112.5 / 123.8 | 108.9 / 118.1 | 0.7 / 1 | 151 / 166.3 | **265.6 / 279.8** |
| jonh smiht | 0 | S1 + lookup + close tier | john / smith | 133.1 / 160.4 | 132.2 / 149.2 | 1 / 1.4 | 161.5 / 182.4 | **295.6 / 328.6** |
| ивнов | 0 | S1 + lookup + close tier | иванов | 117.2 / 163.7 | 119.3 / 135 | 0.7 / 1 | 159.1 / 182.8 | **286.3 / 326.4** |
| quillbrook | 3 | S1 + lookup (no candidates) | - | 117.4 / 136 | 116.5 / 134.1 | 0.7 / 1.1 | - | **118.1 / 136.7** |
| quillbrok | 0 | S1 + lookup + close tier | quillbrook | 117.1 / 142.5 | 115.8 / 129.4 | 0.7 / 1 | 150.3 / 169.4 | **268.5 / 313.3** |
| qzxjvk | 0 | S1 + lookup (no candidates) | - | 119.5 / 137 | 117.4 / 137.5 | 0.7 / 1.1 | - | **120.3 / 137.6** |
| qzxjvk wvhqtz | 0 | S1 + lookup (no candidates) |  /  | 143.9 / 167.9 | 136 / 162.4 | 1.2 / 1.8 | - | **145.1 / 169.1** |
| smith | 51 | S1 only | - | 136.6 / 164.6 | 134.5 / 158.3 | - | - | **269.2 / 322.1** |
| smith springfield | 26 | S1 only |  /  | 148.3 / 162.1 | 146.4 / 161.2 | - | - | **148.3 / 162.1** |
| zephyrquill | 12 | S1 only | - | 120.7 / 131.2 | 118.3 / 133.4 | - | - | **120.7 / 131.2** |

### serial-bitmap

| query | exact rows | what ran | corrections | PR 225 page | count | lookup | close tier | **total** |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| jonh | 0 | S1 + lookup + close tier | john | 64.1 / 76.1 | 65.1 / 76.6 | 0.8 / 0.9 | 104 / 125.3 | **164.8 / 198.4** |
| smiht | 0 | S1 + lookup + close tier | smith | 54.4 / 66.5 | 54.4 / 73.4 | 0.7 / 1 | 99.3 / 112.1 | **157.1 / 174.6** |
| springfeild | 0 | S1 + lookup + close tier | springfield | 66.9 / 82.4 | 65 / 85.6 | 0.9 / 1.2 | 117.9 / 143.8 | **185.3 / 224.8** |
| richadrson | 0 | S1 + lookup + close tier | richardson | 58.1 / 78.6 | 61.1 / 80.5 | 0.8 / 1 | 108.8 / 139.7 | **171.8 / 216.5** |
| jonathn | 0 | S1 + lookup + close tier | jonathan | 55.5 / 74.8 | 55.6 / 72.1 | 0.8 / 1.1 | 95.7 / 121.3 | **155.2 / 187.4** |
| jonh smiht | 0 | S1 + lookup + close tier | john / smith | 66.8 / 80.7 | 69.2 / 85.8 | 1.1 / 1.4 | 88.7 / 107.6 | **157.6 / 174.5** |
| ивнов | 0 | S1 + lookup + close tier | иванов | 62.2 / 80.4 | 59.6 / 86.9 | 0.7 / 1 | 98.1 / 138 | **164.2 / 232** |
| quillbrook | 3 | S1 + lookup (no candidates) | - | 53.2 / 61.3 | 52.9 / 68 | 0.7 / 0.9 | - | **53.8 / 61.9** |
| quillbrok | 0 | S1 + lookup + close tier | quillbrook | 50.4 / 56.6 | 50.7 / 60.4 | 0.7 / 0.9 | 79.8 / 87.9 | **131.8 / 139.6** |
| qzxjvk | 0 | S1 + lookup (no candidates) | - | 49 / 55 | 49.6 / 54.6 | 0.6 / 0.8 | - | **49.6 / 55.7** |
| qzxjvk wvhqtz | 0 | S1 + lookup (no candidates) |  /  | 63.4 / 71.8 | 63.7 / 69.2 | 1.1 / 1.7 | - | **64.6 / 72.7** |
| smith | 51 | S1 only | - | 61.9 / 71.7 | 61.2 / 67 | - | - | **122.7 / 137.4** |
| smith springfield | 26 | S1 only |  /  | 80.8 / 90.2 | 80.2 / 85.7 | - | - | **80.8 / 90.2** |
| zephyrquill | 12 | S1 only | - | 55 / 67.6 | 55.6 / 68.7 | - | - | **55 / 67.6** |

### close tier 'jonh' (parallel)
```
Limit  (cost=47455.01..47455.02 rows=1 width=638) (actual time=51.714..55.078 rows=10 loops=1)
  Buffers: shared hit=8378
  ->  Sort  (cost=47455.01..47455.02 rows=1 width=638) (actual time=51.711..55.074 rows=10 loops=1)
        Sort Key: name, id
        Sort Method: top-N heapsort  Memory: 34kB
        Buffers: shared hit=8378
        ->  Gather  (cost=7877.51..47455.00 rows=1 width=638) (actual time=14.138..54.241 rows=1633 loops=1)
              Workers Planned: 2
              Workers Launched: 2
              Buffers: shared hit=8372
              ->  Parallel Bitmap Heap Scan on cust table_source  (cost=6877.51..46454.90 rows=1 width=638) (actual time=11.456..48.169 rows=544 loops=3)
                    Recheck Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                    Filter: ((archived_at IS NULL) AND (company_id = ANY ('{aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa}'::uuid[])) AND ((nsm_search_key !~~ '%jonh%'::text) OR (nsm_search_key !~ '(?:|||||||||||)[^]*jonh'::text)) AND (((nsm_search_key ~~ '%jonh%'::text) AND (nsm_search_key ~ '(?:|||||||||||)[^]*jonh'::text)) OR ((nsm_search_key ~~ '%john%'::text) AND (nsm_search_key ~ '(?:|||||||||||)[^]*john'::text))))
                    Rows Removed by Filter: 32792
                    Heap Blocks: exact=1995
                    Buffers: shared hit=8372
                    ->  Bitmap Index Scan on cust_pkey  (cost=0.00..6877.51 rows=99259 width=0) (actual time=12.713..12.714 rows=100008 loops=1)
                          Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                          Buffers: shared hit=1839
Planning:
  Buffers: shared hit=215
Planning Time: 0.953 ms
Execution Time: 55.146 ms
```

### close tier 'jonh smiht' (parallel)
```
Limit  (cost=48282.17..48282.18 rows=1 width=638) (actual time=47.657..52.359 rows=10 loops=1)
  Buffers: shared hit=8378
  ->  Sort  (cost=48282.17..48282.18 rows=1 width=638) (actual time=47.655..52.354 rows=10 loops=1)
        Sort Key: name, id
        Sort Method: top-N heapsort  Memory: 34kB
        Buffers: shared hit=8378
        ->  Gather  (cost=7877.51..48282.16 rows=1 width=638) (actual time=17.827..52.274 rows=24 loops=1)
              Workers Planned: 2
              Workers Launched: 2
              Buffers: shared hit=8372
              ->  Parallel Bitmap Heap Scan on cust table_source  (cost=6877.51..47282.06 rows=1 width=638) (actual time=18.654..44.650 rows=8 loops=3)
                    Recheck Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                    Filter: ((archived_at IS NULL) AND (company_id = ANY ('{aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa}'::uuid[])) AND ((nsm_search_key !~~ '%jonhsmiht%'::text) OR (nsm_search_key !~ '(?:|||||||||||)[^]*jonhsmiht'::text)) AND (((nsm_search_key ~~ '%jonh%'::text) AND (nsm_search_key ~ '(?:|||||||||||)[^]*jonh'::text)) OR ((nsm_search_key ~~ '%john%'::text) AND (nsm_search_key ~ '(?:|||||||||||)[^]*john'::text))) AND (((nsm_search_key ~~ '%smiht%'::text) AND (nsm_search_key ~ '(?:|||||||||||)[^]*smiht'::text)) OR ((nsm_search_key ~~ '%smith%'::text) AND (nsm_search_key ~ '(?:|||||||||||)[^]*smith'::text))) AND ((nsm_search_key !~~ '%jonh%'::text) OR (nsm_search_key !~ '(?:|||||||||||)[^]*jonh'::text) OR (nsm_search_key !~~ '%smiht%'::text) OR (nsm_search_key !~ '(?:|||||||||||)[^]*smiht'::text)))
                    Rows Removed by Filter: 33328
                    Heap Blocks: exact=2238
                    Buffers: shared hit=8372
                    ->  Bitmap Index Scan on cust_pkey  (cost=0.00..6877.51 rows=99259 width=0) (actual time=11.238..11.238 rows=100008 loops=1)
                          Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                          Buffers: shared hit=1839
Planning:
  Buffers: shared hit=215
Planning Time: 1.003 ms
Execution Time: 52.442 ms
```

### PR 225 page statement 'smith' (parallel)
```
Limit  (cost=47041.43..47041.44 rows=1 width=638) (actual time=47.026..51.516 rows=51 loops=1)
  Buffers: shared hit=8378
  ->  Sort  (cost=47041.43..47041.44 rows=1 width=638) (actual time=47.023..51.507 rows=51 loops=1)
        Sort Key: name, id
        Sort Method: top-N heapsort  Memory: 76kB
        Buffers: shared hit=8378
        ->  Gather  (cost=7877.51..47041.42 rows=1 width=638) (actual time=15.055..50.550 rows=981 loops=1)
              Workers Planned: 2
              Workers Launched: 2
              Buffers: shared hit=8372
              ->  Parallel Bitmap Heap Scan on cust table_source  (cost=6877.51..46041.32 rows=1 width=638) (actual time=12.487..43.469 rows=327 loops=3)
                    Recheck Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                    Filter: ((archived_at IS NULL) AND (company_id = ANY ('{aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa}'::uuid[])) AND (nsm_search_key ~~ '%smith%'::text) AND (nsm_search_key ~ '(?:|||||||||||)[^]*smith'::text))
                    Rows Removed by Filter: 33009
                    Heap Blocks: exact=2063
                    Buffers: shared hit=8372
                    ->  Bitmap Index Scan on cust_pkey  (cost=0.00..6877.51 rows=99259 width=0) (actual time=13.466..13.467 rows=100008 loops=1)
                          Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                          Buffers: shared hit=1839
Planning:
  Buffers: shared hit=203
Planning Time: 1.048 ms
Execution Time: 51.629 ms
```

## Cost per alternative in the close tier (one absent token, k absent alternatives)

| mode | alternatives | median / p95 |
| --- | --- | --- |
| parallel | PR 225 statement | 34.3 / 39.7 |
| parallel | 1 | 43.7 / 51.1 |
| parallel | 2 | 48.8 / 58 |
| parallel | 4 | 58.7 / 67.8 |
| parallel | 8 | 77.3 / 90.1 |
| serial | PR 225 statement | 106 / 119 |
| serial | 1 | 141 / 158.3 |
| serial | 2 | 156.8 / 173.2 |
| serial | 4 | 191.1 / 211.4 |
| serial | 8 | 248.4 / 271.7 |
| serial-bitmap | PR 225 statement | 49.4 / 59.4 |
| serial-bitmap | 1 | 78.6 / 101.3 |
| serial-bitmap | 2 | 94.6 / 109.7 |
| serial-bitmap | 4 | 124 / 135.2 |
| serial-bitmap | 8 | 178.1 / 203.8 |

## Identifier padding (amendment 1)

Planted codes in company A: SO-000012, SO-000120, SO-12, SO-0012, SO-1200, SO-000123, SO-000013, PO-000012.

| typed | exact rows | close matches (codes) |
| --- | --- | --- |
| so12 | 2 | SO-000012, SO-0012 |
| so-0012 | 1 | SO-000012, SO-12 |
| so000012 | 1 | SO-0012, SO-12 |
| so120 | 1 | SO-000120 |
| so132 | 0 | (none) |
| so13 | 0 | SO-000013 |
| po12 | 0 | PO-000012 |
| so1 | 2 | (none) |
| c123 | 0 | (none) |
| c000123 | 0 | (none) |
| 12 | 0 | (not an identifier shape) |
| jonh | 0 | (not an identifier shape) |

```json
{"sampled":300,"withZeroExactHits":300,"found":300,"foundPct":100,"resultEqualsGroundTruth":300}
```

| mode | PR 225 statement | regex only | LIKE prefilter + regex |
| --- | --- | --- | --- |
| parallel | 35.5 / 40 | 55.5 / 60.6 | 35.1 / 38.8 |
| serial | 110.6 / 116.5 | 177.4 / 189.5 | 110.5 / 117.5 |
| serial-bitmap | 52 / 61.9 | 121.2 / 148.6 | 52.3 / 60.9 |

```
Limit  (cost=47248.22..47248.23 rows=1 width=638) (actual time=39.731..42.873 rows=0 loops=1)
  Buffers: shared hit=8378
  ->  Sort  (cost=47248.22..47248.23 rows=1 width=638) (actual time=39.729..42.870 rows=0 loops=1)
        Sort Key: name, id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=8378
        ->  Gather  (cost=7877.51..47248.21 rows=1 width=638) (actual time=39.700..42.839 rows=0 loops=1)
              Workers Planned: 2
              Workers Launched: 2
              Buffers: shared hit=8372
              ->  Parallel Bitmap Heap Scan on cust table_source  (cost=6877.51..46248.11 rows=1 width=638) (actual time=36.357..36.358 rows=0 loops=3)
                    Recheck Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                    Filter: ((archived_at IS NULL) AND (company_id = ANY ('{aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa}'::uuid[])) AND (nsm_search_key ~~ '%c%123%'::text) AND (nsm_search_key ~ '(?:)c0*123'::text) AND ((nsm_search_key !~~ '%c123%'::text) OR (nsm_search_key !~ '(?:|||||||||||)[^]*c123'::text)))
                    Rows Removed by Filter: 33336
                    Heap Blocks: exact=2154
                    Buffers: shared hit=8372
                    ->  Bitmap Index Scan on cust_pkey  (cost=0.00..6877.51 rows=99259 width=0) (actual time=12.790..12.790 rows=100008 loops=1)
                          Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                          Buffers: shared hit=1839
Planning:
  Buffers: shared hit=215
Planning Time: 1.032 ms
Execution Time: 42.928 ms
```

## Dense vocabulary (amendment 5)

Dictionary-derived (american English, French, Spanish, Italian, German word lists), Zipf-distributed use, 100,000 customers and 60,000 items in the viewer's tenant plus 99 other tenants. Words are normalised by the shipped function (accents folded).

```json
{
 "rows": {
  "cust2": 100000,
  "item": 60000,
  "cust2_company_a": 49925
 },
 "sample": {
  "words": 630,
  "typos": 630,
  "vocabSizes": {
   "cust2 (company A)": 29387,
   "item": 60258
  }
 },
 "bytes": {
  "total_mb": 2579.0078125,
  "rows": 9064814,
  "bytes_per_row": 298.3277644748144,
  "dense_rows_t0": 1475781,
  "dense_word_rows_t0": 166715
 },
 "runner": {
  "cust2": {
   "totalMs": 17925.8,
   "longestTransactionMs": 550.1,
   "transactions": 42
  },
  "item": {
   "totalMs": 10534,
   "longestTransactionMs": 268.2,
   "transactions": 42
  }
 },
 "withFreeText": {
  "cust2 company A, v1 fields": 29701,
  "cust2 company A, notes alone (distinct words)": 48461,
  "item, v1 field (name)": 60769,
  "item, description alone (distinct words)": 61378
 }
}
```

| entity | scope | distinct words | word rows | all vocabulary rows |
| --- | --- | --- | --- | --- |
| cust2 | company B | 29748 | 53126 | 457118 |
| cust2 | company A | 29701 | 52820 | 454488 |
| item | unscoped | 60769 | 60769 | 564175 |

### Recall of the intended word (single-edit typos, 4+ letters; n = rows holding the word)

**skip rule n>=off**

| group | typos | intended word first | within the cap of 3 | within 8 | typo gets any candidate | typo is itself a vocabulary word |
| --- | --- | --- | --- | --- | --- | --- |
| all | 630 | 90.2% | 97% | 99.8% | 100% | 0.6% |
| 4-5 letters | 210 | 76.7% | 91.9% | 99.5% | 100% | 1.9% |
| 6-8 letters | 210 | 94.8% | 99% | 100% | 100% | 0% |
| 9+ letters | 210 | 99% | 100% | 100% | 100% | 0% |

**skip rule n>=1**

| group | typos | intended word first | within the cap of 3 | within 8 | typo gets any candidate | typo is itself a vocabulary word |
| --- | --- | --- | --- | --- | --- | --- |
| all | 630 | 90% | 96.7% | 99.2% | 99.4% | 0.6% |
| 4-5 letters | 210 | 76.2% | 91% | 97.6% | 98.1% | 1.9% |
| 6-8 letters | 210 | 94.8% | 99% | 100% | 100% | 0% |
| 9+ letters | 210 | 99% | 100% | 100% | 100% | 0% |

**skip rule n>=3**

| group | typos | intended word first | within the cap of 3 | within 8 | typo gets any candidate | typo is itself a vocabulary word |
| --- | --- | --- | --- | --- | --- | --- |
| all | 630 | 90% | 96.7% | 99.2% | 99.4% | 0.6% |
| 4-5 letters | 210 | 76.2% | 91% | 97.6% | 98.1% | 1.9% |
| 6-8 letters | 210 | 94.8% | 99% | 100% | 100% | 0% |
| 9+ letters | 210 | 99% | 100% | 100% | 100% | 0% |

**skip rule n>=10**

| group | typos | intended word first | within the cap of 3 | within 8 | typo gets any candidate | typo is itself a vocabulary word |
| --- | --- | --- | --- | --- | --- | --- |
| all | 630 | 90.2% | 96.8% | 99.5% | 99.7% | 0.6% |
| 4-5 letters | 210 | 76.7% | 91.4% | 98.6% | 99% | 1.9% |
| 6-8 letters | 210 | 94.8% | 99% | 100% | 100% | 0% |
| 9+ letters | 210 | 99% | 100% | 100% | 100% | 0% |

### False correction (a correctly spelled vocabulary word receives candidates)

**skip rule n>=off**

| group | words | receive any candidate | mean candidates (cap 3) | neighbour rows per own row |
| --- | --- | --- | --- | --- |
| all | 630 | 60.6% | 1.2 | 0.8 |
| n=1 | 210 | 56.2% | 1.1 | 9.3 |
| n=2-9 | 210 | 57.1% | 1.2 | 3.5 |
| n>=10 | 210 | 68.6% | 1.3 | 0.4 |

**skip rule n>=1**

| group | words | receive any candidate | mean candidates (cap 3) | neighbour rows per own row |
| --- | --- | --- | --- | --- |
| all | 630 | 0% | 0 | 0 |
| n=1 | 210 | 0% | 0 | 0 |
| n=2-9 | 210 | 0% | 0 | 0 |
| n>=10 | 210 | 0% | 0 | 0 |

**skip rule n>=3**

| group | words | receive any candidate | mean candidates (cap 3) | neighbour rows per own row |
| --- | --- | --- | --- | --- |
| all | 630 | 0% | 0 | 0 |
| n=1 | 210 | 0% | 0 | 0 |
| n=2-9 | 210 | 0% | 0 | 0 |
| n>=10 | 210 | 0% | 0 | 0 |

**skip rule n>=10**

| group | words | receive any candidate | mean candidates (cap 3) | neighbour rows per own row |
| --- | --- | --- | --- | --- |
| all | 630 | 15.6% | 0.3 | 0.2 |
| n=1 | 210 | 46.7% | 1 | 9.1 |
| n=2-9 | 210 | 0% | 0 | 0 |
| n>=10 | 210 | 0% | 0 | 0 |

```json
{"correctlySpelledWords":630,"exactTierThin":384,"exactTierThinPct":61,"note":"n is the number of rows holding the word (summed over the v1 fields); a one-word query has an exact tier of about n rows"}
```

### False correction of correctly spelled words that are NOT in the scope

Dictionary words (4-12 letters) absent from the scope's vocabulary: how many receive a candidate, i.e. are offered a neighbour?

| scope / length | words | receive a candidate | mean candidates |
| --- | --- | --- | --- |
| cust2 / all | 300 | 36.3% | 0.6 |
| item / all | 300 | 68.7% | 1.3 |
| both / all | 600 | 52.5% | 0.9 |
| cust2 / 4-5 letters | 39 | 92.3% | 1.9 |
| item / 4-5 letters | 46 | 93.5% | 2.4 |
| both / 4-5 letters | 85 | 92.9% | 2.2 |
| cust2 / 6-8 letters | 134 | 41% | 0.6 |
| item / 6-8 letters | 128 | 75.8% | 1.5 |
| both / 6-8 letters | 262 | 58% | 1 |
| cust2 / 9+ letters | 127 | 14.2% | 0.1 |
| item / 9+ letters | 126 | 52.4% | 0.7 |
| both / 9+ letters | 253 | 33.2% | 0.4 |

### Statements on dense data

**parallel**

| table | case | typed | exact rows | corrections | PR 225 page | lookup | close tier | **total** |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cust2 | typo of cybele (n=882) | cyble | 0 | cybele,cable | 135.7 / 150.3 | 0.7 / 1.3 | 90.4 / 103.2 | **227.6 / 246.2** |
| cust2 | typo of senecas (n=14) | senceas | 0 | senecas | 141.3 / 163.5 | 0.8 / 1.3 | 87.4 / 94 | **230.8 / 254.5** |
| cust2 | typo of gilmore (n=17) | gillmore | 0 | fillmore,gilmore | 132.2 / 153.8 | 0.8 / 0.9 | 86.8 / 99.8 | **220 / 248.9** |
| cust2 | typo of gobbing (n=11) | gobbung | 0 | gobbing | 146.3 / 210.1 | 0.8 / 1.5 | 84.3 / 93.6 | **233.9 / 297.2** |
| cust2 | typo of pickaxe (n=1) | pickkaxe | 0 | pickaxe | 129.1 / 136.7 | 0.8 / 1.4 | 79 / 84.3 | **205.7 / 218.1** |
| cust2 | typo of pamela (n=1) | pamwla | 0 | pamela | 131.7 / 147.7 | 0.8 / 1.3 | 79 / 93.9 | **215.4 / 228** |
| cust2 | typo of tattlers (n=1) | tttlers | 0 | tattlers | 139 / 202.8 | 0.8 / 2.4 | 85.7 / 99.7 | **225.4 / 303.5** |
| cust2 | typo of agitava (n=1) | agitvaa | 0 | agitava | 136.8 / 162.8 | 0.7 / 1 | 82.5 / 87.8 | **219.8 / 250.2** |
| item | typo of pearls (n=14) | parls | 0 | pearls,pails,parts | 40.1 / 53.3 | 0.7 / 1.1 | 25.9 / 28.4 | **67.2 / 80.2** |
| item | typo of roomfuls (n=13) | roofmuls | 0 | roomfuls | 42.7 / 71.3 | 0.7 / 1 | 45.4 / 60.8 | **88.6 / 117.6** |
| item | typo of puritan (n=22) | puriitan | 0 | puritan | 40.2 / 61.4 | 0.6 / 1.5 | 39.1 / 49.3 | **82.5 / 111.6** |
| item | typo of kidded (n=10) | kkdded | 0 | kidded | 39.6 / 49.2 | 0.6 / 0.7 | 39.8 / 55.7 | **83.7 / 99.3** |
| item | typo of capping (n=1) | cappijg | 0 | capping | 47.4 / 64.1 | 0.7 / 1.1 | 47.2 / 65.9 | **92.4 / 118.5** |
| item | typo of poligono (n=1) | poligoo | 0 | poligono | 43.6 / 58.7 | 0.7 / 2.3 | 42.2 / 56.2 | **95.1 / 113.6** |
| item | typo of muzzle (n=1) | umzzle | 0 | muzzle | 39.8 / 60.2 | 0.6 / 1.7 | 39.7 / 55.7 | **82.7 / 111.1** |
| item | typo of hallowed (n=1) | halllowed | 0 | hallowed | 39 / 53.2 | 0.6 / 2.2 | 39.9 / 64.6 | **80.1 / 105.6** |
| cust2 | correct word, n=882 | cybele | 51 | - | 128.4 / 145 | - | - | **128.4 / 145** |
| cust2 | correct word, n=143 | carmelo | 51 | - | 127.5 / 164.2 | - | - | **127.5 / 164.2** |
| cust2 | correct word, n=72 | bitbusse | 37 | - | 124.1 / 146.3 | - | - | **124.1 / 146.3** |
| cust2 | correct word, n=312 | andean | 51 | - | 149.8 / 165.1 | - | - | **149.8 / 165.1** |

**parallel-bitmap**

| table | case | typed | exact rows | corrections | PR 225 page | lookup | close tier | **total** |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cust2 | typo of cybele (n=882) | cyble | 0 | cybele,cable | 38.9 / 49 | 0.7 / 1 | 60.3 / 68.4 | **100.3 / 112.6** |
| cust2 | typo of senecas (n=14) | senceas | 0 | senecas | 39.6 / 55.8 | 0.7 / 1.1 | 54.3 / 76.6 | **95.3 / 127** |
| cust2 | typo of gilmore (n=17) | gillmore | 0 | fillmore,gilmore | 38 / 43.2 | 0.7 / 0.9 | 56.7 / 64.9 | **95.3 / 104.6** |
| cust2 | typo of gobbing (n=11) | gobbung | 0 | gobbing | 40 / 46.7 | 0.8 / 3.4 | 51.1 / 58 | **92.2 / 99.7** |
| cust2 | typo of pickaxe (n=1) | pickkaxe | 0 | pickaxe | 39 / 44.2 | 0.7 / 1.1 | 51.8 / 55.7 | **90.2 / 98.3** |
| cust2 | typo of pamela (n=1) | pamwla | 0 | pamela | 41.3 / 49.3 | 0.8 / 1.1 | 53.1 / 68.8 | **93.2 / 110.9** |
| cust2 | typo of tattlers (n=1) | tttlers | 0 | tattlers | 40.4 / 49 | 0.7 / 0.9 | 55.3 / 61.3 | **98.9 / 109.7** |
| cust2 | typo of agitava (n=1) | agitvaa | 0 | agitava | 41.6 / 46.2 | 0.7 / 1.2 | 54.4 / 58.3 | **97.5 / 104.1** |
| item | typo of pearls (n=14) | parls | 0 | pearls,pails,parts | 16.1 / 18 | 0.5 / 0.7 | 15.3 / 19.4 | **32.3 / 35.5** |
| item | typo of roomfuls (n=13) | roofmuls | 0 | roomfuls | 16.3 / 25.7 | 0.5 / 0.8 | 17.2 / 26.8 | **34.3 / 49.2** |
| item | typo of puritan (n=22) | puriitan | 0 | puritan | 16.5 / 19.4 | 0.5 / 0.7 | 16.9 / 23.7 | **33.6 / 39.2** |
| item | typo of kidded (n=10) | kkdded | 0 | kidded | 17.8 / 23.8 | 0.5 / 3 | 17.6 / 20.8 | **35.4 / 42.8** |
| item | typo of capping (n=1) | cappijg | 0 | capping | 15.8 / 18.8 | 0.5 / 0.8 | 16 / 21.6 | **32.4 / 41.3** |
| item | typo of poligono (n=1) | poligoo | 0 | poligono | 16.3 / 18.9 | 0.5 / 0.8 | 16.5 / 17.8 | **32.8 / 36.2** |
| item | typo of muzzle (n=1) | umzzle | 0 | muzzle | 16.1 / 19.4 | 0.5 / 0.7 | 15.6 / 19 | **32.7 / 34.9** |
| item | typo of hallowed (n=1) | halllowed | 0 | hallowed | 15.1 / 17.4 | 0.5 / 0.6 | 15.1 / 17.9 | **30.7 / 33.4** |
| cust2 | correct word, n=882 | cybele | 51 | - | 40.7 / 45.9 | - | - | **40.7 / 45.9** |
| cust2 | correct word, n=143 | carmelo | 51 | - | 39.7 / 51.1 | - | - | **39.7 / 51.1** |
| cust2 | correct word, n=72 | bitbusse | 37 | - | 36.7 / 43.4 | - | - | **36.7 / 43.4** |
| cust2 | correct word, n=312 | andean | 51 | - | 41.6 / 46.3 | - | - | **41.6 / 46.3** |

**serial-bitmap**

| table | case | typed | exact rows | corrections | PR 225 page | lookup | close tier | **total** |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cust2 | typo of cybele (n=882) | cyble | 0 | cybele,cable | 60.8 / 69.4 | 0.8 / 2 | 126.4 / 140.8 | **189.3 / 203** |
| cust2 | typo of senecas (n=14) | senceas | 0 | senecas | 58.1 / 69.7 | 0.7 / 0.9 | 104.3 / 111 | **163.2 / 180.4** |
| cust2 | typo of gilmore (n=17) | gillmore | 0 | fillmore,gilmore | 55 / 60.9 | 0.7 / 0.9 | 108.5 / 119.8 | **162.3 / 174.1** |
| cust2 | typo of gobbing (n=11) | gobbung | 0 | gobbing | 58.1 / 69.4 | 0.7 / 0.9 | 90.9 / 97.8 | **149.1 / 167.6** |
| cust2 | typo of pickaxe (n=1) | pickkaxe | 0 | pickaxe | 54.9 / 66.6 | 0.7 / 0.9 | 90.4 / 95.6 | **145.4 / 158.5** |
| cust2 | typo of pamela (n=1) | pamwla | 0 | pamela | 55.9 / 74.6 | 0.7 / 0.9 | 94.8 / 107.8 | **153.3 / 174.4** |
| cust2 | typo of tattlers (n=1) | tttlers | 0 | tattlers | 60.5 / 76.4 | 0.7 / 0.9 | 109 / 132.1 | **176.5 / 196.8** |
| cust2 | typo of agitava (n=1) | agitvaa | 0 | agitava | 64.3 / 71.5 | 0.8 / 1.2 | 109.4 / 118.3 | **173.8 / 185.5** |
| item | typo of pearls (n=14) | parls | 0 | pearls,pails,parts | 18.5 / 23.6 | 0.5 / 0.6 | 18.5 / 22.6 | **37.7 / 42.3** |
| item | typo of roomfuls (n=13) | roofmuls | 0 | roomfuls | 17.2 / 19.7 | 0.5 / 0.6 | 17 / 19.1 | **34.3 / 38.1** |
| item | typo of puritan (n=22) | puriitan | 0 | puritan | 18.8 / 28.2 | 0.5 / 0.6 | 18.7 / 21.3 | **38 / 48.7** |
| item | typo of kidded (n=10) | kkdded | 0 | kidded | 18.9 / 22.2 | 0.5 / 0.7 | 18.8 / 22 | **38.4 / 44.7** |
| item | typo of capping (n=1) | cappijg | 0 | capping | 18.5 / 26.2 | 0.6 / 1.4 | 19.5 / 25 | **38.8 / 48.9** |
| item | typo of poligono (n=1) | poligoo | 0 | poligono | 19.2 / 24.2 | 0.6 / 0.8 | 20.2 / 29.2 | **39.6 / 50.8** |
| item | typo of muzzle (n=1) | umzzle | 0 | muzzle | 18.2 / 22.8 | 0.5 / 0.7 | 18.1 / 25.4 | **37 / 44.2** |
| item | typo of hallowed (n=1) | halllowed | 0 | hallowed | 18.8 / 21.6 | 0.6 / 0.8 | 19.4 / 27.7 | **39.2 / 46.4** |
| cust2 | correct word, n=882 | cybele | 51 | - | 65.3 / 69.3 | - | - | **65.3 / 69.3** |
| cust2 | correct word, n=143 | carmelo | 51 | - | 62.7 / 72.9 | - | - | **62.7 / 72.9** |
| cust2 | correct word, n=72 | bitbusse | 37 | - | 57 / 66.2 | - | - | **57 / 66.2** |
| cust2 | correct word, n=312 | andean | 51 | - | 63.2 / 77.6 | - | - | **63.2 / 77.6** |

### The lookup in dense scopes (median / p95)

| shape | median / p95 |
| --- | --- |
| cust2 company A (one company) | 0.3 / 0.5 |
| cust2, a set of 2 companies | 0.4 / 0.8 |
| linked: own entity + a linked entity (two branches) | 0.4 / 0.6 |

```
Append  (cost=1.06..143.25 rows=22 width=13) (actual time=0.122..0.430 rows=2 loops=1)
  Buffers: shared hit=53
  ->  Index Scan using nsm_search_vocab_pkey on nsm_search_vocab v  (cost=1.06..87.48 rows=15 width=13) (actual time=0.121..0.310 rows=2 loops=1)
        Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()) AND (entity = 'cust2'::text) AND (company_id = ANY ('{aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa}'::uuid[])) AND (del = ANY ('{cyble,yble,cble,cyle,cybe,cybl}'::text[])) AND (tag = ANY ('{}'::text[])))
        Buffers: shared hit=29
  ->  Index Scan using nsm_search_vocab_pkey on nsm_search_vocab v_1  (cost=1.06..55.67 rows=7 width=13) (actual time=0.117..0.117 rows=0 loops=1)
        Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()) AND (entity = 'item'::text) AND (company_id = ANY ('{aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa}'::uuid[])) AND (del = ANY ('{cyble,yble,cble,cyle,cybe,cybl}'::text[])) AND (tag = ANY ('{}'::text[])))
        Buffers: shared hit=24
Planning:
  Buffers: shared hit=308
Planning Time: 1.131 ms
Execution Time: 0.496 ms
```

## Page statement and close tier on two connections at once (total = the slower of the two)

Both sessions start together; "sequential" is the sum of the same two measured while the other runs. 15 pairs.

| mode | table | typed | sequential (sum) median / p95 | overlapped (max) median / p95 |
| --- | --- | --- | --- | --- |
| parallel | cust | jonh | 123.8 / 139 | **67.8 / 76.6** |
| parallel | cust | richadrson | 136.3 / 141.8 | **72.7 / 79.5** |
| parallel | cust | jonh smiht | 136.2 / 165.3 | **72.3 / 85** |
| parallel | cust2 | cyble | 236.1 / 246.6 | **142.1 / 151.2** |
| parallel | cust2 | pamwla | 217.5 / 232.3 | **133.1 / 151.5** |
| parallel | item | parls | 74.6 / 83.7 | **46.9 / 54.3** |
| parallel | item | umzzle | 96.3 / 100.8 | **48.7 / 52.8** |
| parallel-bitmap | cust | jonh | 126.4 / 146.4 | **71.6 / 76** |
| parallel-bitmap | cust | richadrson | 136.2 / 155.3 | **75.8 / 81.5** |
| parallel-bitmap | cust | jonh smiht | 133.1 / 145.3 | **70 / 76.8** |
| parallel-bitmap | cust2 | cyble | 133.4 / 154.4 | **75.4 / 85.3** |
| parallel-bitmap | cust2 | pamwla | 127.8 / 141.7 | **67.7 / 77.7** |
| parallel-bitmap | item | parls | 45.4 / 48.4 | **23.4 / 26.3** |
| parallel-bitmap | item | umzzle | 45.9 / 49 | **24.2 / 26** |
| serial-bitmap | cust | jonh | 174.7 / 184.2 | **106.1 / 112.7** |
| serial-bitmap | cust | richadrson | 197.5 / 214 | **121.8 / 133.5** |
| serial-bitmap | cust | jonh smiht | 179.6 / 194 | **105.1 / 111.7** |
| serial-bitmap | cust2 | cyble | 207.5 / 219.6 | **135.7 / 141.9** |
| serial-bitmap | cust2 | pamwla | 170.8 / 199 | **100.7 / 125.5** |
| serial-bitmap | item | parls | 50.4 / 62.5 | **26 / 32.3** |
| serial-bitmap | item | umzzle | 50.1 / 58.6 | **27.4 / 30.3** |

## Recall on slice 0's 100 typos (T2 rule on the shipped statement; v1 vocabulary fields)

| variant | script | queries | intended word found | recall (intended) | recall (slice 0 truth) | precision | empty |
| --- | --- | --- | --- | --- | --- | --- | --- |
| del | all | 100 | 94/100 | 95 | 85.2 | 81.7 | 5 |
| del | latin | 60 | 54/60 | 91.7 | 77.8 | 75.6 | 5 |
| del | greek | 20 | 20/20 | 100 | 100 | 80 | 0 |
| del | cyrillic | 20 | 20/20 | 100 | 95.6 | 100 | 0 |
| del | len4-5 | 32 | 29/32 | 93.7 | 71.4 | 85.2 | 2 |
| lev | all | 100 | 94/100 | 95 | 85.2 | 81.7 | 5 |
| lev | latin | 60 | 54/60 | 91.7 | 77.8 | 75.6 | 5 |
| lev | greek | 20 | 20/20 | 100 | 100 | 80 | 0 |
| lev | cyrillic | 20 | 20/20 | 100 | 95.6 | 100 | 0 |
| lev | len4-5 | 32 | 29/32 | 93.7 | 71.4 | 85.2 | 2 |
| trgm | all | 100 | 77/100 | 78 | 71.6 | 76.5 | 21 |
| trgm | latin | 60 | 39/60 | 66.7 | 59.4 | 64.5 | 19 |
| trgm | greek | 20 | 20/20 | 100 | 100 | 80 | 0 |
| trgm | cyrillic | 20 | 18/20 | 90 | 85.6 | 100 | 2 |
| trgm | len4-5 | 32 | 19/32 | 62.5 | 47.5 | 79.7 | 12 |

## Locale

**en_US.UTF-8**

| variant | script | queries | intended word found | recall (intended) |
| --- | --- | --- | --- | --- |
| del | latin | 20 | 16/20 | 80 |
| del | greek | 20 | 20/20 | 100 |
| del | cyrillic | 20 | 20/20 | 100 |
| trgm | latin | 20 | 10/20 | 50 |
| trgm | greek | 20 | 20/20 | 100 |
| trgm | cyrillic | 20 | 18/20 | 90 |

**C**

| variant | script | queries | intended word found | recall (intended) |
| --- | --- | --- | --- | --- |
| del | latin | 20 | 16/20 | 80 |
| del | greek | 20 | 20/20 | 100 |
| del | cyrillic | 20 | 20/20 | 100 |
| trgm | latin | 20 | 10/20 | 50 |
| trgm | greek | 20 | 0/20 | 0 |
| trgm | cyrillic | 20 | 0/20 | 0 |
