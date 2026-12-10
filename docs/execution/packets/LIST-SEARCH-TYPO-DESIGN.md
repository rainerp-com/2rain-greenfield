# LIST-SEARCH-TYPO-DESIGN — typo search by correcting the query: meets the 150 ms budget

Status: DESIGNED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48464794382

Design + measure only: no product code, no migration · LIGHT mode · Critical paths touched: none · base `origin/main` `506750fd` · stops: none.

**Plain words.** Typo-tolerant search ("forklfit" finds Forklift, "jonh smiht" finds John Smith)
failed twice because it compared the typed word with every row (about 400 ms at 100,000 rows).
This design corrects the typed word against a small, indexed list of the words in that company's
records. The ordinary exact search then runs with the corrected word as well. Measured: 44-57 ms
p95 in total (65-101 ms without parallel workers). 97 of 100 typos find the word they came from,
including every 4-5 letter typo and every Greek and Cyrillic one, under any database locale. No
database extension is needed (door D1: **no**).

Design: [`../../design-notes/LIST-SEARCH-TYPO.md`](../../design-notes/LIST-SEARCH-TYPO.md) (replaces
§3.5 and slice 2 of `LIST-SEARCH.md` on `packet/LIST-SEARCH-1`). Numbers and plans:
[`../measurements/LIST-SEARCH-TYPO-DESIGN.md`](../measurements/LIST-SEARCH-TYPO-DESIGN.md).
Harness: `scripts/perf/list-search-typo.mjs` (not in CI).

## Claims
1. The query-correction design meets the 150 ms p95 budget at 100k rows in every plan mode where
   today's exact statement does: lookup + one statement p95 44-57 ms (2 workers), 65-101 ms (serial,
   bitmap). Today's exact statement on the same host: 35-50 / 53-79.
2. The lookup is an index condition under forced RLS (`del = ANY(…)`, leakproof `texteq`) and is flat
   at 0.3 / 0.5 ms from 641 to 148,432 words per scope. The alternatives grow with the vocabulary:
   Levenshtein p95 62.5 ms, `pg_trgm` under RLS 192.8 ms, client fetch 230.1 ms at 148k words.
   `pg_trgm` GIN is fast only on an owner path that bypasses forced RLS (rejected).
3. Recall on slice 0's 100-typo set: intended word found 97/100 (the 3 misses are 3-letter typos,
   not corrected by rule), 32/32 of 4-5 letters, Greek 20/20, Cyrillic 20/20, slice-0 recall 87.3%
   (word_similarity: 61-75%). Identical under C ctype, where `pg_trgm` finds 0/20 Greek and 0/20 Cyrillic.
4. Write cost: +0.4-0.9 ms per single-row write; bulk +65% with known words; sweep 3.3 s per 100k rows.
5. Security: no cross-tenant, cross-company or unreadable-field candidate, and no row a viewer could
   not find by typing the candidate. The one residual is a measured timing bit (+4 ms per candidate
   parallel, +12 ms serial). It is accepted for staff lists (door D12). Party-facing queries never
   run correction.

## Gates
- Measurement run (this lane, local PostgreSQL 16.15 en_US.UTF-8 plus a C-ctype database, 4 cores,
  slice 0's generator): every phase of the harness, 25 timed runs per series.
- `prettier --check` and `eslint` on the harness: clean. Docs are prettier-ignored.

## Controls
None owed: nothing executable ships. The design names five for slices T1-T2 (C2-vocab, C6/C7-vocab,
C19, C20, C21; note §5).

## Decisions (one line each)
- Base `origin/main` `506750fd`. PRs 225 (LIST-SEARCH-1) and 231 (LIST-SEARCH-2) were still open, so this is a separate note, not a section of `LIST-SEARCH.md`.
- The deletion index (A) was chosen over a Levenshtein scan (B, the same candidates via `fuzzystrmatch`), `pg_trgm` on the vocabulary (C, C2) and a client-side fetch (D).
- D1 = no. No `fuzzystrmatch` either. OSA runs in TypeScript on at most a few dozen candidate words.
- The cap of 3 per token and 4 per search was set from the measured per-candidate cost (4 keep serial bitmap p95 at 120 ms; 8 reach 174).
- Constant-arity padding was measured (+30 ms parallel, +96 ms serial on every search) and rejected in favour of D12.
- The vocabulary is insert-only from a statement trigger (no locks on hot words) and pruned by the sweep. It is derived data, so the word rule is not a one-way door.
- The harness ran on local PostgreSQL 16.15 instead of the pinned 16.14 image (no Docker). Query tokens are normalised with `nsm_search_key_v1` (Greek final sigma folds), as the server does.
- Filed for LIST-SEARCH slice 1: with no parallel workers, this host plans today's exact statement as a whole-tenant pkey index scan (p95 123-188 ms).

## Test it yourself
Nothing in the app changes. To check the numbers (about 15 minutes): install PostgreSQL 16 with
contrib, create a cluster with trust auth on port 5433 and an `en_US.UTF-8` locale, then run
`node --experimental-strip-types scripts/perf/list-search-typo.mjs all --out=./tmp/lst`. Then
open `./tmp/lst/report.md`. The "Corrected search" table shows total p95 under 60 ms for
"forklfit" and "jonh smiht". The recall table shows 97/100 for `del`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LIST-SEARCH-TYPO-DESIGN","base":"506750fd6cedcc70ecb109ed580564d5a7d63ce3","head":"da8988db36cac8bbcea2c354062d5ba7f5a98733","changedPaths":["docs/design-notes/LIST-SEARCH-TYPO.md","docs/execution/measurements/LIST-SEARCH-TYPO-DESIGN.md","scripts/perf/list-search-typo.mjs"],"symbols":[{"path":"scripts/perf/list-search-typo.mjs","name":"correctedSql"},{"path":"scripts/perf/list-search-typo.mjs","name":"osa"}]}
```
