# LIST-SEARCH-TYPO-DESIGN — measurements

Harness: `scripts/perf/list-search-typo.mjs`. Medians / p95 in ms. Role `north_star_module_runtime` under forced RLS unless a row says otherwise.

## Environment

```
{
 "version": "16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)",
 "datctype": [
  "lst: en_US.UTF-8 / en_US.UTF-8",
  "lstc: C / C"
 ],
 "shared_buffers": "512MB",
 "parallel_workers_per_gather": "2",
 "nproc": "4",
 "mem": "16087 MiB",
 "rows": 100000,
 "reps": 25,
 "trusted": "fuzzystrmatch 1.2 trusted=true; pg_trgm 1.6 trusted=true"
}
```

## Vocabulary size and sweep

| scope (big tenant) | vocab rows | distinct words | rows in company A | deletion rows | avg length |
| --- | --- | --- | --- | --- | --- |
| cust | 1282 | 286 | 641 | 9062 | 6.3 |
| syn10k | 10641 | 10285 | 10641 | 90253 | 7.6 |
| syn200k | 148432 | 148076 | 148432 | 1388907 | 8.5 |
| syn50k | 44452 | 44096 | 44452 | 397641 | 8.1 |

Company A words by field: name=232, first_name=94, last_name=120, address_line=101, city=41, notes=53.

```
{"vocab_rows":120727,"del_rows":842760,"vocab_mb_all_entities":82.0703125,"del_mb_all_entities":651.265625,"cust_mb":110.015625}
```

Sweep (delete + rebuild the big tenant's vocabulary): 3318 / 3323.2 (n=3).

## Write cost

| case | median / p95 |
| --- | --- |
| 10k rows, words already known, no trigger | 595.8 / 598.7 |
| 10k rows, words already known, with trigger | 983.7 / 985.3 |
| 10k rows, every row brings one new 32-letter word, no trigger | 630 / 647.1 |
| 10k rows, every row brings one new 32-letter word, with trigger | 5234.1 / 5315.1 |
| single insert-known, no trigger | 0.4 / 0.7 |
| single insert-known, with trigger | 0.8 / 1.4 |
| single insert-new, no trigger | 0.3 / 0.5 |
| single insert-new, with trigger | 1.2 / 1.6 |
| single update, no trigger | 0.4 / 0.7 |
| single update, with trigger | 0.9 / 2 |

## Lookup (query correction) per variant and scope; includes the server-side OSA step

| scope | variant | median / p95 | max | rows returned (avg) | candidates (avg) |
| --- | --- | --- | --- | --- | --- |
| cust | del | 0.3 / 0.5 | 1.4 | 0.9 | 0.9 |
| cust | lev | 4.9 / 6.4 | 8.8 | 1.4 | 0.9 |
| cust | trgm | 1.4 / 2.6 | 4 | 1.3 | 1.3 |
| cust | client | 4.1 / 5.2 | 6.2 | 106.8 | 0.9 |
| cust | trgmGin | 1.6 / 3.7 | 6.1 | 1.3 | 1.3 |
| syn10k | del | 0.3 / 0.5 | 0.6 | 0.9 | 0.9 |
| syn10k | lev | 1.7 / 4.5 | 5.2 | 2.6 | 0.9 |
| syn10k | trgm | 10 / 13.1 | 17.4 | 1.4 | 1.4 |
| syn10k | client | 4 / 7.9 | 9.3 | 3709.5 | 0.9 |
| syn10k | trgmGin | 1.7 / 4 | 4.6 | 1.4 | 1.4 |
| syn50k | del | 0.3 / 0.5 | 0.7 | 0.9 | 0.9 |
| syn50k | lev | 7.3 / 9.1 | 10.8 | 2.6 | 0.9 |
| syn50k | trgm | 41.7 / 55.2 | 61 | 1.5 | 1.5 |
| syn50k | client | 20.6 / 42.5 | 45.7 | 15978.8 | 0.9 |
| syn50k | trgmGin | 1.7 / 4.3 | 6.4 | 1.5 | 1.5 |
| syn200k | del | 0.3 / 0.5 | 0.6 | 0.9 | 0.9 |
| syn200k | lev | 20.7 / 62.5 | 81.8 | 2.6 | 0.9 |
| syn200k | trgm | 136.9 / 192.8 | 265.6 | 1.7 | 1.7 |
| syn200k | client | 83.7 / 230.1 | 254.7 | 52891.6 | 0.9 |
| syn200k | trgmGin | 2.1 / 4.9 | 6.9 | 1.7 | 1.7 |

## Corrected search at 100k rows (lookup A + one statement)

| parallel | query | candidates | exact today | corrected statement | lookup | total | exact / all hits |
| --- | --- | --- | --- | --- | --- | --- | --- |
| parallel | jonh | john | 37.3 / 44 | 41.3 / 45.3 | 0.7 / 1.2 | 42 / 46.6 | 0 / 1633 |
| parallel | smiht | smith | 35.5 / 38.5 | 40.6 / 44.3 | 0.6 / 0.7 | 41.2 / 45 | 0 / 981 |
| parallel | forklfit | forklift | 37.7 / 40.9 | 42.1 / 47.5 | 0.7 / 1 | 42.9 / 48.1 | 0 / 4082 |
| parallel | springfeild | springfield | 43.3 / 48.2 | 47.9 / 53.6 | 1.1 / 1.9 | 49.8 / 55.2 | 0 / 1267 |
| parallel | richadrson | richardson | 40.5 / 44.4 | 48.1 / 51.6 | 0.8 / 0.9 | 48.8 / 52.4 | 0 / 965 |
| parallel | warehuose | warehouse | 32.5 / 35.4 | 38.1 / 43.1 | 0.7 / 0.8 | 38.8 / 43.8 | 0 / 4206 |
| parallel | jonh smiht | john / smith | 47.7 / 50.4 | 50.7 / 55.5 | 1.5 / 2.6 | 53.4 / 57 | 0 / 24 |
| parallel | ивнов | иванов | 37.6 / 42.8 | 41.3 / 48 | 0.8 / 1.2 | 42.2 / 49 | 0 / 108 |
| parallel | smith | - | 37.9 / 44.1 | 38.4 / 41.7 | 0.6 / 0.8 | 39 / 42.4 | 981 / 981 |
| parallel | qzxjvk | - | 31.1 / 36 | 30.9 / 37.5 | 0.6 / 0.7 | 31.4 / 38.2 | 0 / 0 |
| parallel | qzxjvk wvhqtz |  /  | 38.6 / 42.4 | 38.4 / 41.8 | 1 / 1.5 | 39.5 / 42.8 | 0 / 0 |
| parallel | zephyrquill | - | 32.8 / 36.8 | 33 / 36.8 | 0.7 / 0.7 | 33.7 / 37.5 | 12 / 12 |
| serial | jonh | john | 154.1 / 164 | 162.5 / 184.2 | 0.7 / 0.8 | 163.1 / 184.9 | 0 / 1633 |
| serial | smiht | smith | 154.2 / 169.8 | 171 / 188.5 | 0.7 / 0.8 | 171.8 / 189.2 | 0 / 981 |
| serial | forklfit | forklift | 104.6 / 123.3 | 125 / 145.8 | 0.7 / 0.8 | 125.9 / 146.5 | 0 / 4082 |
| serial | springfeild | springfield | 106.8 / 148.1 | 125.7 / 168.7 | 0.7 / 0.8 | 126.4 / 169.3 | 0 / 1267 |
| serial | richadrson | richardson | 143 / 175.2 | 166.5 / 189.8 | 0.8 / 1 | 167.4 / 190.9 | 0 / 965 |
| serial | warehuose | warehouse | 124.2 / 162.3 | 151.5 / 185.1 | 0.8 / 1 | 152.4 / 185.8 | 0 / 4206 |
| serial | jonh smiht | john / smith | 133 / 187.7 | 140.2 / 185.8 | 0.9 / 1.2 | 141.2 / 187 | 0 / 24 |
| serial | ивнов | иванов | 98.8 / 148.7 | 112.9 / 166.9 | 0.6 / 0.7 | 113.5 / 167.6 | 0 / 108 |
| serial | smith | - | 144.7 / 166 | 148.8 / 166.6 | 0.7 / 0.8 | 149.4 / 167.3 | 981 / 981 |
| serial | qzxjvk | - | 137.5 / 154.7 | 138.9 / 161.3 | 0.7 / 0.8 | 139.6 / 162.1 | 0 / 0 |
| serial | qzxjvk wvhqtz |  /  | 130.3 / 182.5 | 128.9 / 175.5 | 1 / 1.3 | 129.9 / 176.5 | 0 / 0 |
| serial | zephyrquill | - | 107.7 / 175.2 | 103.7 / 167.9 | 0.7 / 0.9 | 104.4 / 169 | 12 / 12 |
| serial-bitmap | jonh | john | 49.9 / 54.8 | 60.8 / 68.5 | 0.7 / 0.8 | 61.5 / 69.2 | 0 / 1633 |
| serial-bitmap | smiht | smith | 55.9 / 61.4 | 70.6 / 75.5 | 0.7 / 0.8 | 71.3 / 76.3 | 0 / 981 |
| serial-bitmap | forklfit | forklift | 50.4 / 56.9 | 62 / 77.1 | 0.7 / 1 | 62.9 / 78 | 0 / 4082 |
| serial-bitmap | springfeild | springfield | 57 / 65.9 | 72 / 80.2 | 0.8 / 1.1 | 72.9 / 81 | 0 / 1267 |
| serial-bitmap | richadrson | richardson | 66.6 / 78.7 | 87.5 / 99.6 | 0.9 / 1.3 | 88.5 / 100.8 | 0 / 965 |
| serial-bitmap | warehuose | warehouse | 49.3 / 53.5 | 60.2 / 64.4 | 0.7 / 0.8 | 60.9 / 65 | 0 / 4206 |
| serial-bitmap | jonh smiht | john / smith | 65.1 / 76.8 | 74.9 / 89.2 | 1 / 1.3 | 75.9 / 90.5 | 0 / 24 |
| serial-bitmap | ивнов | иванов | 59.6 / 60.8 | 71.8 / 79 | 0.8 / 1.4 | 72.6 / 80.6 | 0 / 108 |
| serial-bitmap | smith | - | 50.1 / 68 | 50.4 / 66 | 0.6 / 0.9 | 51 / 67 | 981 / 981 |
| serial-bitmap | qzxjvk | - | 61.4 / 62.7 | 60.5 / 62.7 | 0.8 / 0.9 | 61.2 / 63.5 | 0 / 0 |
| serial-bitmap | qzxjvk wvhqtz |  /  | 73.8 / 75.9 | 73.8 / 76.8 | 1.2 / 1.2 | 75 / 78 | 0 / 0 |
| serial-bitmap | zephyrquill | - | 45.2 / 53.8 | 44.8 / 53.6 | 0.6 / 0.7 | 45.4 / 54.3 | 12 / 12 |

Timing channel (absent token, 0 vs 8 absent candidates):

```
{
 "parallel": {
  "zeroCandidates": {
   "median": 32.9,
   "p95": 35,
   "max": 40.6,
   "n": 25
  },
  "eightCandidates": {
   "median": 65.8,
   "p95": 71.2,
   "max": 71.3,
   "n": 25
  }
 },
 "serial": {
  "zeroCandidates": {
   "median": 140.9,
   "p95": 156.9,
   "max": 159.5,
   "n": 25
  },
  "eightCandidates": {
   "median": 233.6,
   "p95": 302.1,
   "max": 308.5,
   "n": 25
  }
 },
 "serial-bitmap": {
  "zeroCandidates": {
   "median": 52.8,
   "p95": 62.9,
   "max": 72.9,
   "n": 25
  },
  "eightCandidates": {
   "median": 142.8,
   "p95": 210.8,
   "max": 212.1,
   "n": 25
  }
 }
}
```

## Cost per candidate (absent token, absent candidates)

| mode | candidates | median / p95 |
| --- | --- | --- |
| parallel | 0 | 33.2 / 37.9 |
| parallel | 1 | 38.1 / 41.9 |
| parallel | 2 | 42.5 / 47.3 |
| parallel | 4 | 49.1 / 55.3 |
| parallel | 8 | 62.9 / 74 |
| serial | 0 | 105.1 / 152.3 |
| serial | 1 | 118.2 / 169.9 |
| serial | 2 | 132 / 172.1 |
| serial | 4 | 154.6 / 177.8 |
| serial | 8 | 215.4 / 240.3 |
| serial-bitmap | 0 | 44.7 / 69 |
| serial-bitmap | 1 | 56 / 89.5 |
| serial-bitmap | 2 | 78.3 / 92.6 |
| serial-bitmap | 4 | 98.1 / 120 |
| serial-bitmap | 8 | 140.8 / 173.5 |

## Recall on slice 0's typo set (100 queries)

| variant | script | queries | recall (slice-0 truth) | recall (intended word) | intended word fully found | precision | empty |
| --- | --- | --- | --- | --- | --- | --- | --- |
| del | all | 100 | 87.3 | 97 | 97/100 | 79.5 | 1 |
| del | latin | 60 | 81.2 | 95 | 57/60 | 72.4 | 1 |
| del | greek | 20 | 100 | 100 | 20/20 | 80 | 0 |
| del | cyrillic | 20 | 95.6 | 100 | 20/20 | 100 | 0 |
| del | len4-5 | 32 | 77.7 | 100 | 32/32 | 83.3 | 0 |
| lev | all | 100 | 87.3 | 97 | 97/100 | 79.5 | 1 |
| lev | latin | 60 | 81.2 | 95 | 57/60 | 72.4 | 1 |
| lev | greek | 20 | 100 | 100 | 20/20 | 80 | 0 |
| lev | cyrillic | 20 | 95.6 | 100 | 20/20 | 100 | 0 |
| lev | len4-5 | 32 | 77.7 | 100 | 32/32 | 83.3 | 0 |
| trgm | all | 100 | 73.1 | 79 | 79/100 | 73.9 | 17 |
| trgm | latin | 60 | 61.8 | 68.4 | 41/60 | 60.8 | 15 |
| trgm | greek | 20 | 100 | 100 | 20/20 | 80 | 0 |
| trgm | cyrillic | 20 | 85.6 | 90 | 18/20 | 100 | 2 |
| trgm | len4-5 | 32 | 52 | 65.7 | 21/32 | 76.7 | 10 |

Variant del, queries whose intended word is not fully found: jon→john []; ana→anna []; lim→liam [].

## Locale (20 Latin, 20 Greek, 20 Cyrillic typos; 20k rows)

| datctype | variant | script | recall (intended) | fully found | recall (slice-0 truth) |
| --- | --- | --- | --- | --- | --- |
| en_US.UTF-8 | del | latin | 85.1 | 17/20 | 70.8 |
| en_US.UTF-8 | del | greek | 100 | 20/20 | 100 |
| en_US.UTF-8 | del | cyrillic | 100 | 20/20 | 95.6 |
| en_US.UTF-8 | trgm | latin | 55.1 | 11/20 | 47.6 |
| en_US.UTF-8 | trgm | greek | 100 | 20/20 | 100 |
| en_US.UTF-8 | trgm | cyrillic | 90 | 18/20 | 85.6 |
| C | del | latin | 85 | 17/20 | 70.6 |
| C | del | greek | 100 | 20/20 | 100 |
| C | del | cyrillic | 100 | 20/20 | 95.3 |
| C | trgm | latin | 55 | 11/20 | 47.4 |
| C | trgm | greek | 0 | 0/20 | 0 |
| C | trgm | cyrillic | 0 | 0/20 | 0 |

## Plans: lookupPlans

### lookup del 'forklfit' over syn50k

```
Unique  (cost=248.62..248.76 rows=29 width=9) (actual time=0.233..0.234 rows=1 loops=1)
  Buffers: shared hit=223
  ->  Sort  (cost=248.62..248.69 rows=29 width=9) (actual time=0.232..0.232 rows=2 loops=1)
        Sort Key: word COLLATE "C"
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=223
        ->  Index Only Scan using nsm_search_vocab_del_pkey on nsm_search_vocab_del v  (cost=1.06..247.91 rows=29 width=9) (actual time=0.150..0.212 rows=2 loops=1)
              Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()) AND (entity = 'syn50k'::text) AND (company_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid) AND (del = ANY ('{forklfit,orklfit,frklfit,foklfit,forlfit,forkfit,forklit,forklft,forklfi}'::text[])) AND (tag = ANY ('{,,,,,}'::text[])))
              Filter: (word <> 'forklfit'::text)
              Heap Fetches: 0
              Buffers: shared hit=220
Planning:
  Buffers: shared hit=180
Planning Time: 0.747 ms
Execution Time: 0.255 ms
```

### lookup lev 'forklfit' over syn50k

```
HashAggregate  (cost=12563.86..12628.90 rows=6504 width=8) (actual time=6.713..8.739 rows=1 loops=1)
  Group Key: word
  Batches: 1  Memory Usage: 217kB
  Buffers: shared hit=590
  ->  Gather  (cost=11864.68..12547.60 rows=6504 width=8) (actual time=6.585..8.710 rows=1 loops=1)
        Workers Planned: 2
        Workers Launched: 2
        Buffers: shared hit=590
        ->  HashAggregate  (cost=10864.68..10897.20 rows=3252 width=8) (actual time=4.299..4.304 rows=0 loops=3)
              Group Key: word
              Batches: 1  Memory Usage: 121kB
              Buffers: shared hit=590
              Worker 0:  Batches: 1  Memory Usage: 121kB
              Worker 1:  Batches: 1  Memory Usage: 121kB
              ->  Parallel Bitmap Heap Scan on nsm_search_vocab v  (cost=575.17..10856.55 rows=3252 width=8) (actual time=2.504..4.279 rows=0 loops=3)
                    Recheck Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()) AND (entity = 'syn50k'::text) AND (company_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid) AND (wlen >= 6) AND (wlen <= 10))
                    Filter: ((word <> 'forklfit'::text) AND (tag = ANY ('{,,,,,}'::text[])) AND (north_star_module.levenshtein_less_equal('forklfit'::text, word, 2) <= 2))
                    Rows Removed by Filter: 14439
                    Heap Blocks: exact=228
                    Buffers: shared hit=590
                    ->  Bitmap Index Scan on nsm_search_vocab_len  (cost=0.00..573.22 rows=23415 width=0) (actual time=0.812..0.813 rows=43317 loops=1)
                          Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()) AND (entity = 'syn50k'::text) AND (company_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid) AND (wlen >= 6) AND (wlen <= 10))
                          Buffers: shared hit=43
Planning:
  Buffers: shared hit=219
Planning Time: 0.665 ms
Execution Time: 9.148 ms
```

### lookup trgm 'forklfit' over syn50k

```
Limit  (cost=6702.75..6702.77 rows=8 width=12) (actual time=42.228..42.230 rows=1 loops=1)
  Buffers: shared hit=945
  ->  Sort  (cost=6702.75..6723.92 rows=8470 width=12) (actual time=42.224..42.226 rows=1 loops=1)
        Sort Key: (max(north_star_module.similarity('forklfit'::text, word))) DESC, word COLLATE "C"
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=945
        ->  HashAggregate  (cost=6448.65..6533.35 rows=8470 width=12) (actual time=42.184..42.197 rows=1 loops=1)
              Group Key: word
              Batches: 1  Memory Usage: 409kB
              Buffers: shared hit=939
              ->  Index Only Scan using nsm_search_vocab_pkey on nsm_search_vocab v  (cost=1.05..6379.66 rows=9198 width=8) (actual time=37.538..42.119 rows=1 loops=1)
                    Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()) AND (entity = 'syn50k'::text) AND (company_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid) AND (tag = ANY ('{,,,,,}'::text[])))
                    Filter: ((word <> 'forklfit'::text) AND (north_star_module.similarity('forklfit'::text, word) >= '0.3'::double precision))
                    Rows Removed by Filter: 44451
                    Heap Fetches: 0
                    Buffers: shared hit=939
Planning:
  Buffers: shared hit=221
Planning Time: 0.979 ms
Execution Time: 42.964 ms
```

### lookup client 'forklfit' over syn50k

```
HashAggregate  (cost=9423.78..9508.08 rows=8430 width=8) (actual time=12.450..13.880 rows=15567 loops=1)
  Group Key: word
  Batches: 1  Memory Usage: 1553kB
  Buffers: shared hit=565
  ->  Gather  (cost=8517.55..9402.70 rows=8430 width=8) (actual time=6.448..9.056 rows=15567 loops=1)
        Workers Planned: 2
        Workers Launched: 2
        Buffers: shared hit=565
        ->  HashAggregate  (cost=7517.55..7559.70 rows=4215 width=8) (actual time=3.082..3.635 rows=5189 loops=3)
              Group Key: word
              Batches: 1  Memory Usage: 913kB
              Buffers: shared hit=565
              Worker 0:  Batches: 1  Memory Usage: 721kB
              Worker 1:  Batches: 1  Memory Usage: 217kB
              ->  Parallel Bitmap Heap Scan on nsm_search_vocab v  (cost=249.75..7507.02 rows=4215 width=8) (actual time=0.263..1.909 rows=5228 loops=3)
                    Recheck Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()) AND (entity = 'syn50k'::text) AND (company_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid) AND (wlen >= 7) AND (wlen <= 9))
                    Filter: (tag = ANY ('{,,,,,}'::text[]))
                    Heap Blocks: exact=314
                    Buffers: shared hit=565
                    ->  Bitmap Index Scan on nsm_search_vocab_len  (cost=0.00..247.22 rows=10115 width=0) (actual time=0.638..0.639 rows=15683 loops=1)
                          Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()) AND (entity = 'syn50k'::text) AND (company_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid) AND (wlen >= 7) AND (wlen <= 9))
                          Buffers: shared hit=20
Planning:
  Buffers: shared hit=218
Planning Time: 0.777 ms
Execution Time: 14.911 ms
```

### lookup trgmGin 'forklfit' over syn50k

```
Limit  (cost=189.28..189.28 rows=2 width=12) (actual time=1.096..1.098 rows=1 loops=1)
  Buffers: shared hit=216
  ->  Sort  (cost=189.28..189.28 rows=2 width=12) (actual time=1.094..1.095 rows=1 loops=1)
        Sort Key: (max(north_star_module.similarity('forklfit'::text, word))) DESC, word COLLATE "C"
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=216
        ->  GroupAggregate  (cost=189.23..189.27 rows=2 width=12) (actual time=1.071..1.072 rows=1 loops=1)
              Group Key: word
              Buffers: shared hit=210
              ->  Sort  (cost=189.23..189.23 rows=2 width=8) (actual time=1.064..1.065 rows=1 loops=1)
                    Sort Key: word COLLATE "C"
                    Sort Method: quicksort  Memory: 25kB
                    Buffers: shared hit=210
                    ->  Bitmap Heap Scan on nsm_search_vocab_open v  (cost=90.65..189.22 rows=2 width=8) (actual time=1.051..1.055 rows=1 loops=1)
                          Recheck Cond: (word OPERATOR(north_star_module.%) 'forklfit'::text)
                          Filter: ((word <> 'forklfit'::text) AND (entity = 'syn50k'::text) AND (company_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid) AND (tenant_id = '00000000-0000-4000-8000-000000000000'::uuid) AND (tag = ANY ('{,,,,,}'::text[])))
                          Rows Removed by Filter: 202
                          Heap Blocks: exact=189
                          Buffers: shared hit=210
                          ->  Bitmap Index Scan on nsm_search_vocab_open_word_idx  (cost=0.00..90.65 rows=26 width=0) (actual time=0.218..0.218 rows=203 loops=1)
                                Index Cond: (word OPERATOR(north_star_module.%) 'forklfit'::text)
                                Buffers: shared hit=21
Planning:
  Buffers: shared hit=192
Planning Time: 0.938 ms
Execution Time: 1.162 ms
```

## Plans: scanPlans

### corrected statement 'forklfit' (parallel)

```
Limit  (cost=49926.20..49926.21 rows=7 width=65) (actual time=46.098..48.535 rows=50 loops=1)
  Buffers: shared hit=8262
  CTE m
    ->  Gather  (cost=8571.65..49925.51 rows=10 width=34) (actual time=14.069..44.992 rows=4082 loops=1)
          Workers Planned: 2
          Workers Launched: 2
          Buffers: shared hit=8251
          ->  Parallel Bitmap Heap Scan on cust t  (cost=7571.65..48924.51 rows=4 width=34) (actual time=11.827..40.727 rows=1361 loops=3)
                Recheck Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                Filter: ((archived_at IS NULL) AND (company_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid) AND ((nsm_search_key ~~ '%forklfit%'::text) OR (nsm_search_key ~~ '%forklift%'::text)))
                Rows Removed by Filter: 31973
                Heap Blocks: exact=1812
                Buffers: shared hit=8251
                ->  Bitmap Index Scan on cust_pkey  (cost=0.00..7571.65 rows=98273 width=0) (actual time=13.121..13.122 rows=100000 loops=1)
                      Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                      Buffers: shared hit=2224
  ->  Sort  (cost=0.68..0.70 rows=7 width=65) (actual time=46.096..46.100 rows=50 loops=1)
        Sort Key: m.exact DESC, m.name, m.id
        Sort Method: top-N heapsort  Memory: 32kB
        Buffers: shared hit=8262
        ->  Nested Loop  (cost=0.25..0.58 rows=7 width=65) (actual time=44.200..44.998 rows=4082 loops=1)
              Join Filter: (m.exact OR ((count(*) FILTER (WHERE m_1.exact)) < 5))
              Buffers: shared hit=8251
              ->  Aggregate  (cost=0.25..0.26 rows=1 width=16) (actual time=44.193..44.195 rows=1 loops=1)
                    Buffers: shared hit=8251
                    ->  CTE Scan on m m_1  (cost=0.00..0.20 rows=10 width=1) (actual time=14.074..43.874 rows=4082 loops=1)
                          Buffers: shared hit=8251
              ->  CTE Scan on m  (cost=0.00..0.20 rows=10 width=49) (actual time=0.001..0.317 rows=4082 loops=1)
Planning:
  Buffers: shared hit=159
Planning Time: 0.641 ms
Execution Time: 48.743 ms
```

### corrected statement 'jonh smiht' (parallel)

```
Limit  (cost=50232.80..50232.81 rows=5 width=65) (actual time=49.665..54.171 rows=24 loops=1)
  Buffers: shared hit=8262
  CTE m
    ->  Gather  (cost=8571.65..50232.33 rows=7 width=34) (actual time=19.514..53.997 rows=24 loops=1)
          Workers Planned: 2
          Workers Launched: 2
          Buffers: shared hit=8251
          ->  Parallel Bitmap Heap Scan on cust t  (cost=7571.65..49231.63 rows=3 width=34) (actual time=18.393..46.492 rows=8 loops=3)
                Recheck Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                Filter: ((archived_at IS NULL) AND (company_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid) AND ((nsm_search_key ~~ '%jonhsmiht%'::text) OR (((nsm_search_key ~~ '%jonh%'::text) OR (nsm_search_key ~~ '%john%'::text)) AND ((nsm_search_key ~~ '%smiht%'::text) OR (nsm_search_key ~~ '%smith%'::text)))))
                Rows Removed by Filter: 33325
                Heap Blocks: exact=2317
                Buffers: shared hit=8251
                ->  Bitmap Index Scan on cust_pkey  (cost=0.00..7571.65 rows=98273 width=0) (actual time=13.787..13.788 rows=100000 loops=1)
                      Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                      Buffers: shared hit=2224
  ->  Sort  (cost=0.47..0.48 rows=5 width=65) (actual time=49.662..49.666 rows=24 loops=1)
        Sort Key: m.exact DESC, m.name, m.id
        Sort Method: quicksort  Memory: 26kB
        Buffers: shared hit=8262
        ->  Nested Loop  (cost=0.18..0.41 rows=5 width=65) (actual time=49.573..49.581 rows=24 loops=1)
              Join Filter: (m.exact OR ((count(*) FILTER (WHERE m_1.exact)) < 5))
              Buffers: shared hit=8251
              ->  Aggregate  (cost=0.18..0.19 rows=1 width=16) (actual time=49.564..49.565 rows=1 loops=1)
                    Buffers: shared hit=8251
                    ->  CTE Scan on m m_1  (cost=0.00..0.14 rows=7 width=1) (actual time=19.522..49.534 rows=24 loops=1)
                          Buffers: shared hit=8251
              ->  CTE Scan on m  (cost=0.00..0.14 rows=7 width=49) (actual time=0.001..0.004 rows=24 loops=1)
Planning:
  Buffers: shared hit=159
Planning Time: 0.873 ms
Execution Time: 54.266 ms
```

### corrected statement 'forklfit' (serial-bitmap)

```
Limit  (cost=78878.00..78878.02 rows=7 width=65) (actual time=68.556..68.564 rows=50 loops=1)
  Buffers: shared hit=8262
  CTE m
    ->  Bitmap Heap Scan on cust t  (cost=7571.65..78877.32 rows=10 width=34) (actual time=11.920..65.717 rows=4082 loops=1)
          Recheck Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
          Filter: ((archived_at IS NULL) AND (company_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid) AND ((nsm_search_key ~~ '%forklfit%'::text) OR (nsm_search_key ~~ '%forklift%'::text)))
          Rows Removed by Filter: 95918
          Heap Blocks: exact=6027
          Buffers: shared hit=8251
          ->  Bitmap Index Scan on cust_pkey  (cost=0.00..7571.65 rows=98273 width=0) (actual time=11.244..11.245 rows=100000 loops=1)
                Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                Buffers: shared hit=2224
  ->  Sort  (cost=0.68..0.70 rows=7 width=65) (actual time=68.554..68.557 rows=50 loops=1)
        Sort Key: m.exact DESC, m.name, m.id
        Sort Method: top-N heapsort  Memory: 32kB
        Buffers: shared hit=8262
        ->  Nested Loop  (cost=0.25..0.58 rows=7 width=65) (actual time=67.070..67.664 rows=4082 loops=1)
              Join Filter: (m.exact OR ((count(*) FILTER (WHERE m_1.exact)) < 5))
              Buffers: shared hit=8251
              ->  Aggregate  (cost=0.25..0.26 rows=1 width=16) (actual time=67.064..67.065 rows=1 loops=1)
                    Buffers: shared hit=8251
                    ->  CTE Scan on m m_1  (cost=0.00..0.20 rows=10 width=1) (actual time=11.926..66.786 rows=4082 loops=1)
                          Buffers: shared hit=8251
              ->  CTE Scan on m  (cost=0.00..0.20 rows=10 width=49) (actual time=0.001..0.239 rows=4082 loops=1)
Planning:
  Buffers: shared hit=159
Planning Time: 0.622 ms
Execution Time: 68.716 ms
```

### corrected statement 'jonh smiht' (serial-bitmap)

```
Limit  (cost=79614.86..79614.88 rows=5 width=65) (actual time=81.171..81.177 rows=24 loops=1)
  Buffers: shared hit=8262
  CTE m
    ->  Bitmap Heap Scan on cust t  (cost=7571.65..79614.39 rows=7 width=34) (actual time=23.240..81.009 rows=24 loops=1)
          Recheck Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
          Filter: ((archived_at IS NULL) AND (company_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid) AND ((nsm_search_key ~~ '%jonhsmiht%'::text) OR (((nsm_search_key ~~ '%jonh%'::text) OR (nsm_search_key ~~ '%john%'::text)) AND ((nsm_search_key ~~ '%smiht%'::text) OR (nsm_search_key ~~ '%smith%'::text)))))
          Rows Removed by Filter: 99976
          Heap Blocks: exact=6027
          Buffers: shared hit=8251
          ->  Bitmap Index Scan on cust_pkey  (cost=0.00..7571.65 rows=98273 width=0) (actual time=14.111..14.111 rows=100000 loops=1)
                Index Cond: ((tenant_id = north_star_internal.trusted_tenant_id()) AND (environment_id = north_star_internal.trusted_environment_id()))
                Buffers: shared hit=2224
  ->  Sort  (cost=0.47..0.48 rows=5 width=65) (actual time=81.169..81.171 rows=24 loops=1)
        Sort Key: m.exact DESC, m.name, m.id
        Sort Method: quicksort  Memory: 26kB
        Buffers: shared hit=8262
        ->  Nested Loop  (cost=0.18..0.41 rows=5 width=65) (actual time=81.100..81.105 rows=24 loops=1)
              Join Filter: (m.exact OR ((count(*) FILTER (WHERE m_1.exact)) < 5))
              Buffers: shared hit=8251
              ->  Aggregate  (cost=0.18..0.19 rows=1 width=16) (actual time=81.093..81.094 rows=1 loops=1)
                    Buffers: shared hit=8251
                    ->  CTE Scan on m m_1  (cost=0.00..0.14 rows=7 width=1) (actual time=23.247..81.063 rows=24 loops=1)
                          Buffers: shared hit=8251
              ->  CTE Scan on m  (cost=0.00..0.14 rows=7 width=49) (actual time=0.001..0.002 rows=24 loops=1)
Planning:
  Buffers: shared hit=159
Planning Time: 0.694 ms
Execution Time: 81.291 ms
```
