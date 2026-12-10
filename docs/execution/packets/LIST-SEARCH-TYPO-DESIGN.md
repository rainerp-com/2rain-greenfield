# LIST-SEARCH-TYPO-DESIGN — typo search by correcting the query, amended and re-measured

Status: AMENDED
CI tier: pending full

Design + measure only: no product code, no migration · LIGHT mode · Critical paths touched: none · base `origin/main` `506750fd` · stops: none.

**Plain words.** Typo-tolerant search ("forklfit" finds Forklift, "jonh smiht" finds John Smith) failed twice because it
compared the typed word with every row (about 400 ms at 100,000 rows). This design corrects the typed word against a small,
indexed list of the words in that company's records. PR 225's exact search always runs first, unchanged. Only when it finds
fewer than five rows does a second step look for the corrected words and show them under "Close matches". Correctly spelled
words are never corrected. Measured against PR 225's own statement: 87-102 ms p95 for the whole typo search, 77-85 ms when
the second step starts with the first. Zero-padded codes (`so12` for `SO-000012`) are matched; wrong digits are not.
No database extension is needed (door D1: **no**).

Design: [`../../design-notes/LIST-SEARCH-TYPO.md`](../../design-notes/LIST-SEARCH-TYPO.md) (replaces §3.5 and slice 2 of
`LIST-SEARCH.md`; §7 lists amendments 1-12). Numbers and plans:
[`../measurements/LIST-SEARCH-TYPO-DESIGN.md`](../measurements/LIST-SEARCH-TYPO-DESIGN.md). Harness:
`scripts/perf/list-search-typo.mjs` (not in CI).

## Claims
1. Against the exact statement PR 225 ships (its own modules imported at `645d0fb3`), the typo search meets the 150 ms p95
   budget when the close tier starts with the page statement: 77-85 ms (slice 0 data, parallel), 112-134 ms (serial bitmap),
   78-85 ms (dense customers, bitmap plan). One after the other: 87-102 ms and 98-127 ms; not in serial plans.
2. The lookup is an index condition under forced RLS, 0.3-0.8 ms flat from 238 to 148,151 words; the alternatives grow
   (levenshtein 94 ms, `pg_trgm` under RLS 148 ms, client fetch 141 ms at 148k words).
3. Dense dictionary-derived data (29.7k and 60.8k words per scope): intended word within the cap of 3 for 97.0% of 630
   typos (91.9% for 4-5 letters), within 8 for 99.8%. Of words absent from a scope, 52.5% are offered a neighbour; words
   present in the scope are never corrected (skip rule, -0.3 points).
4. Exact never pays: 5 or more exact rows run PR 225's statement alone. The first version's "never queue, cannot deadlock"
   is false for uncommitted words: B waited 1,737 ms and opposite-order writers deadlocked. The append-only log waits 36 ms.
5. Vocabulary size: 307 bytes per row, 8.85 rows per word; the dense tenant (160k records) is 1.48M rows, 432 MB; ceilings
   100,000 words per scope, 250,000 per tenant. Padding match: 300/300, anchored (control C22).
6. Security: no cross-tenant, cross-company-set or unreadable-field candidate. `viewerFilters` filter, they do not restrict, so
   D12 holds today. The party-facing attribute does not exist in PR 225; T2 builds it.

## Gates
- Measurement run (this lane, local PostgreSQL 16.15, `en_US.UTF-8` plus a C-ctype database, 4 cores, 25 timed runs per
  series): every phase of the harness (`up load vocab write concurrency ident cap scan lookup recall dense overlap locale report`).
- `prettier --check` on the harness: clean. A strict `no-unused-vars` and `no-undef` pass: clean (the repository's eslint
  config needs packages this container lacks). Docs are prettier-ignored.

## Controls
None owed: nothing executable ships. The design names six for slices T1-T2 (C2-vocab, C6/C7-vocab, C19, C20, C21, C22; note §5).

## Decisions (one line each)
- Base `origin/main` `506750fd`; PRs 225 and 231 were open, so a separate note.
- One vocabulary table plus an append-only log; the runner (T1, on `startWorkflowScheduler`) is its only writer.
- Threshold 5; skip rule for vocabulary words; cap 3 per token, 4 per search; keyed segments only in the close tier.
- v1 fields: display name, person names, city, address. Free text waits for a real tenant's number.
- Filed for the orchestrator: PR 225's page statement is 0.72-0.81 s p95 at 100k rows when a list selects one enum column;
  and plans as a serial index scan on dense customers (129-146 ms) while workers are available.
- Amendment 12's text was not in this lane's context; the corrections made are listed in note §7.

## Test it yourself
Nothing in the app changes. To check the numbers (about 40 minutes): install PostgreSQL 16 with contrib, create a cluster
with trust auth on port 5433 and an `en_US.UTF-8` locale, `apt-get install wamerican wfrench wspanish witalian wngerman`,
then run `node --experimental-strip-types scripts/perf/list-search-typo.mjs all --out=./tmp/lst` from a checkout that can
`git show origin/packet/LIST-SEARCH-1`. Open `./tmp/lst/report.md`: "PR 225's statement, then ..." and "two connections at once".

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LIST-SEARCH-TYPO-DESIGN","base":"506750fd6cedcc70ecb109ed580564d5a7d63ce3","head":"fa42b3503912b24a9fb11bace4c783c8233558ee","changedPaths":["docs/design-notes/LIST-SEARCH-TYPO.md","docs/execution/measurements/LIST-SEARCH-TYPO-DESIGN.md","scripts/perf/list-search-typo.mjs"],"symbols":[{"path":"scripts/perf/list-search-typo.mjs","name":"s2Close"},{"path":"scripts/perf/list-search-typo.mjs","name":"osa"}]}
```
