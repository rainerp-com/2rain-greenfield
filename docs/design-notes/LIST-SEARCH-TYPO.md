# LIST-SEARCH-TYPO — typo-tolerant search by correcting the query, not every row

> **Historical; see record `LIST-SEARCH-TYPO-T1` (`packet/LIST-SEARCH-TYPO-T1`, PR 266, not in this tree when carried).** The harness `scripts/perf/list-search-typo.mjs` was not carried.**
>
> Carried by NOTES-CARRY-1 from `packet/LIST-SEARCH-TYPO-DESIGN` `40fffeed2`. The text below is as written then: its status,
> line numbers and plans are not current. Records and reviews it names may exist only on that branch.

Status: design note, **measured and amended** (cloud lane, 2026-12-10, packet `LIST-SEARCH-TYPO-DESIGN`, base
`origin/main` `506750fd`; amendments 1-12 of the design read applied, table in §7). It replaces §3.5 and slice 2 of
[`LIST-SEARCH.md`](LIST-SEARCH.md) (on `packet/LIST-SEARCH-1`, PR 225). Everything else in that note stands.
Measurements: [`../execution/measurements/LIST-SEARCH-TYPO-DESIGN.md`](../execution/measurements/LIST-SEARCH-TYPO-DESIGN.md).
Harness: `scripts/perf/list-search-typo.mjs`. Record:
[`../execution/packets/LIST-SEARCH-TYPO-DESIGN.md`](../execution/packets/LIST-SEARCH-TYPO-DESIGN.md).

**Plain words.** Typing "forklfit" can find Forklift, and "jonh smiht" can find John Smith. The database keeps a list of
the words that appear in each company's records. When a typed word is not on that list and is one keystroke away from a
word that is (one letter added, missing, wrong or swapped), the search also looks for that word. Searching works in two
steps. The ordinary exact search always runs first, exactly as PR 225 ships it. Only when it finds fewer than five rows
does the second step run, and its rows appear under a quiet "Close matches" divider, after the exact ones, never paged.
So a correctly spelled word is never "corrected", and exact hits are never pushed down by neighbours. The second step
costs about one more scan of the table. Run at the same time as the first on a second connection, the whole thing is 77-85
ms at the 95th percentile with 100,000 rows on the test host, and 98-127 ms one after the other on customers.

Two limits to know. **Numbers in codes are not typo-corrected.** Typed `so12` can find `SO-000012` (zeros are padding, not
a typo) when nothing else contains `so12`, but swapped or wrong digits (`so132` for `SO-000123`) find nothing, and `so12`
finds only the codes that contain it when there are any. And **a typo that happens to be another word in the records is not
corrected** (`gray` for `gary`): the list is trusted. Greek and Cyrillic work, the same under any database locale. No
database extension is needed (door D1: **no**).

## 1. What failed before, and why this is different

LIST-SEARCH-0 M4 and LIST-SEARCH-2 measured `word_similarity` over each row's key: 378-485 ms p95 at 100k rows, recall
61-75%, 0% for Greek and Cyrillic in a C-ctype database. The cost is per row (about 30 µs each over 150-byte keys), and under
`FORCE ROW LEVEL SECURITY` no trigram index can serve it (verdict `pr6-rls-index-access-verdict.md` :18-31). Doing less work
per row does not change that.

**Correct the query instead.** The distinct words in one company's records of one type are thousands to tens of thousands,
not 100,000 rows. Finding the near words of a typed token in that list is a small, indexable lookup (0.3-0.8 ms, flat to
148,000 words). The row side is then PR 225's own predicate, once per alternative.

## 2. Design

### 2.1 The vocabulary (storage): one shape

```
north_star_module.nsm_search_vocab (
  tenant_id uuid, environment_id uuid,        -- forced RLS, the repository's policy shape
  entity text COLLATE "C",                    -- the record type's physical table
  company_id uuid,                            -- the record's company; for the company master, its own id; nil for unscoped types
  del text COLLATE "C",                       -- the word itself, or the word with one code point deleted
  tag text COLLATE "C",                       -- the segment tag of the field the word came from (PR 225: searchKeySegmentTag)
  word text COLLATE "C",
  n integer,                                  -- rows holding the word; set by the runner, 1 on insert
  PRIMARY KEY (tenant_id, environment_id, entity, company_id, del, tag, word))

north_star_module.nsm_search_vocab_pending (  -- append-only log: no primary key, no unique index
  tenant_id uuid, environment_id uuid, entity text, company_id uuid, tag text, word text)
```

The harness builds exactly these two tables. The first version of the note named one table and the harness two; that is
corrected.

- **One row per (word, deletion).** A word of *k* code points has at most *k*+1 rows (8.85 per word measured). The rows
  where `del = word` are the vocabulary itself. Two words are one edit apart (insertion, deletion, substitution or an
  adjacent swap) only if they share a `del` value, so the lookup is `del = ANY($deletes)`, a plain text equality. `texteq`
  and `uuid_eq` are leakproof, so the lookup **is an index condition under forced RLS** (plans in the measurements:
  `Index Cond: (… AND company_id = ANY(…) AND del = ANY(…) AND tag = ANY(…))`).
- **Words.** `nsm_search_words_v1(value)` uses the same case fold, accent table and explicit removal ranges as
  `nsm_search_key_v1`, with the removed ranges **splitting** words instead of being deleted. A word is 3-32 code points and
  contains no ASCII digit. `nsm_search_deletes_v1(word)` is the word plus its one-code-point deletions. Both are
  materializer-created, create-once, refused on a different body. Neither depends on collation or `datctype`.
- **Which fields (v1).** The record type's **display name, person-name fields, city and address lines**, nothing else.
  Notes, descriptions and other free text are **not** in v1. Identifiers, codes, phone numbers, e-mail addresses, URLs and
  serials are never corrected. A segment that is *pending* (PR 225's rebuild state) has no vocabulary until its rebuild.
  Free text joins later, only after the dense measurement below is repeated on a real tenant, and behind the ceiling.
- **Measured size, per scope and per tenant** (dense, dictionary-derived data; 8.85 rows per word, **307 bytes per row**
  with its key index, 2.7 KB per word):

  | Scope | Distinct words | Vocabulary rows | Size |
  |---|---|---|---|
  | Customers, one company (100,000 customers, 2 companies) | 29,701 | 454,488 | 133 MB |
  | Items (60,000, unscoped) | 60,769 | 564,175 | 165 MB |
  | **The dense tenant** (160,000 records) | 120,218 | 1,475,781 | **432 MB** |
  | Customers, one company, **with notes added** | 68,225 (notes alone 48,461) | about 600,000 | about 177 MB |
  | Items with descriptions added | 78,355 | about 690,000 | about 203 MB |

- **Ceiling and alarm.** Per scope (tenant, environment, entity, company): **100,000 distinct words** (about 260 MB),
  alarm at 80,000. Per tenant: **250,000 distinct words** (about 650 MB), alarm at 200,000. The densest measured scope
  (items, 60,769) is 61% of the scope ceiling; adding notes to customers (68,225) would be 68%, which is why notes wait
  for a real tenant's number. At a ceiling the runner stops **promoting** new words for that scope: the pending rows
  are deleted after being counted, a `SEARCH_VOCAB_CEILING` worker log line and a diagnostic row name the scope, and the
  scope stays searchable (exact search is unaffected; unlisted words are simply not correctable). The sweep can free room.
  The ceilings are numbers, not doors; they change with a deploy.
- **Who writes it: the trigger writes a log, the runner writes the vocabulary.** The stored key is a generated column,
  maintained on every write path. The vocabulary is fed by a **statement-level `AFTER INSERT` and `AFTER UPDATE` trigger
  with a transition table**, generated next to the key expression for the same segments. The trigger inserts into
  `nsm_search_vocab_pending` only the (word, tag) pairs that the **committed** vocabulary does not already hold
  (a `NOT EXISTS` read: MVCC, no lock). The **runner** drains `pending` into the vocabulary in primary-key order,
  5,000 words a transaction, and is the vocabulary's only writer besides the sweep. No import, kernel path or hand-written
  SQL can write a record without feeding the log.
- **What concurrent writers really do (amendment 7; measured, two real sessions).** The first version said writers of a
  common word "never queue on each other and cannot deadlock". That is true only for a word already committed. An
  `INSERT … ON CONFLICT DO NOTHING` of a word that another **uncommitted** transaction has inserted **waits for that
  transaction**, and two transactions that insert two new words in opposite orders **deadlock**:

  | Case | Direct trigger (rejected) | Pending log (design) |
  |---|---|---|
  | A holds a new word 2.0 s; B writes the same word | **B waits 1,737 ms** | B 36 ms |
  | A holds a committed word; B writes it | B 39 ms | B 36 ms |
  | Two new words each, opposite order | **B fails `deadlock detected` after 1,340 ms** | both commit (B 341 ms) |
  | 10,000 rows, each with a new 32-letter word | 6,161 ms | 1,263 ms (no trigger 886) |

  The **safe write path** is therefore the log: an append-only heap insert takes no row lock and waits for no one, the
  word is invisible to other sessions until its writer commits (a rollback removes it), and the runner, a single writer per
  scope (one pass per scope at a time, `FOR UPDATE SKIP LOCKED` on the log, ordered inserts), cannot deadlock with request
  writers. The price is a delay: a new word is **correctable one runner pass later** (the scheduler polls every second; a
  1,000-row drain took 82 ms). It is findable by exact search the instant its row commits, because that is the stored key.
- **The runner (amendment 8): T1 builds it, on the existing worker scheduler; it does not wait for LIST-SEARCH's window
  executor.** There is no `apply-pending-search-keys` and no window executor in PR 225 (`module-storage-materializer.ts`
  :6694 says "no window executor in slice 1"). The repository does have a scheduler: `superviseWorkerPolls`
  (`worker-scheduler.ts`: one pass at a time, every second, drains on shutdown), started by `startWorkflowScheduler`
  (`workflow-worker.ts:205`) with a list of `(pool) => ScheduledWorker` registrations
  (`composition-root.ts:271-280` passes `registerBookingDueWork`, `registerDiscussionInboxWork`). T1 adds
  `registerSearchVocabularyWork` there. Its `poll()` (1) drains `pending` for every scope that has rows, (2) runs the
  **sweep** for every scope whose last sweep is over a day old, and (3) runs the **backfill** when a segment has just been
  built (a profile change) as the same sweep. The runner uses the worker role's pool and sets the tenant and environment
  per scope, as the workflow consumer does. Today the scheduler starts only with `workflowScheduler` configured and
  `identityMode === 'LOCAL_DEMO'`; the production start condition is the program's, not this note's.
- **The sweep rebuilds one (tenant, entity) in short transactions, never one long one.** It computes the live words,
  upserts `n` in 40 range-chunked statements and prunes stale words 5,000 rows a transaction. Measured: the slice-0 tenant
  builds in 1.0 s, the longest transaction 5.8 ms; dense customers 17.9 s (longest 0.55 s), dense items 10.5 s (0.27 s); a
  nightly pass over unchanged data 0.94 s (longest 4.5 ms); pruning 20,000 stale words 16.8 s in 46 transactions, longest
  0.50 s. A writer that needs a row the sweep holds waits at most that long. (The first version's single 3.3 s
  delete-and-rebuild transaction would have blocked every writer of an existing word for 3.3 s.)
- **Derived, so not one-way.** Changing the word rule is a `v2` function plus a sweep. It never rewrites business rows.

### 2.2 The search

**The tokeniser is PR 225's, not a new one (amendment 3).** `parseSearchText` (canonical-model `search-key.ts`):

- The typed text is split on whitespace. Each whitespace word is normalised with `normalizeSearchText` (case fold, the
  Latin accent table, then **every removed character is deleted**, including `-`, `.`, `/`, `_` and spaces) and kept when it
  has **two or more code points**. So `SO-000001` is one token `so000001`, and `Müller-Schmidt` is one token
  `mullerschmidt`. `compact` is the whole text normalised and joined.
- The stored key has no word boundaries: a segment is the field's normalised value in one run (`John Smith` is
  `johnsmith`). The predicate (`buildSearchKeyPredicate`) is, for a compact of 3 or more code points,
  `within(compact) OR (within(token₁) AND … AND within(tokenₙ))`, where `within(x)` is
  `key LIKE '%x%' AND key ~ '\x1e(?:tags of the readable segments)\x1f[^\x1e]*x'`. A compact of 1-2 code points is a
  segment-prefix match on the display and identifier segments, and searches of 1-2 characters keep today's per-row fold.
  Columns the key does not read (money, date, boolean, enum, reference, a field over 500 characters) keep today's per-row
  fold, **ORed in** (`searchPredicate` :9931-9933).
- The vocabulary splits at the removed ranges and the search tokens do not. T2 therefore **corrects per part**: a typed
  whitespace word is split at the same removed runs (`searchTokens`), each part of 4 or more code points is corrected on its
  own, and the alternative text is the typed word with that part replaced (`smith-jnes` finds `Smith-Jones`). A part that
  contains an ASCII digit is never corrected (no vocabulary word has one).

**The flow (amendment 6: exact never pays for, and is never crowded by, neighbours).**

1. **Page statement: PR 225's, unchanged.** Its page statement and, when more than 50 rows exist, its count statement.
   This alone answers every search that finds **5 or more** rows. The correction costs such a search **nothing**: no
   lookup, no extra scan.
2. **When the page returns fewer than 5 rows** (the same threshold as the "Close matches" display; it applies to the rows of
   the exact tier, whatever the list's sort), run the lookup and, if it yields candidates, the close tier. A token is
   a **candidate for correction only if it has 4 or more code points, contains no digit, and is not itself a word of the
   scope's vocabulary** (a vocabulary word is the user's own spelling: `gray` is not a typo of `gary`). This rule costs
   0.3 points of recall (§2.3.4) and removes every false correction of a word the records contain (60.6% of vocabulary
   words have a neighbour; with the rule, 0%).
3. **Lookup** (server, TypeScript): build the token's deletions and run one indexed
   `SELECT word, n … WHERE entity = $e AND company_id = ANY($companies) AND tag = ANY($R) AND del = ANY($deletes)` per
   branch (below), one statement. Keep the words whose **optimal-string-alignment distance** to the token is 1 (a swap
   counts as one edit). Rank by `n` descending, then by word. Keep at most **3 per token and 4 per search** (each corrected
   token keeps its best first). Cost: 0.3-0.8 ms.
4. **Close tier: a second statement, never a re-ranking of the first.** The page statement's predicate with each
   alternative token substituted (`buildSearchKeyPredicate` called per alternative, ANDed over tokens), `AND NOT` (the exact
   predicate), the same archive predicate, company set, read scope and filters, **keyed segments only** (the per-row
   legacy fold is not repeated per alternative: at 0.72-0.81 s each it would be unaffordable), ordered by the list's sort,
   `LIMIT 10`. Not paged.
5. **What is shown.** Exact rows as today. Close rows under a quiet "Close matches" divider, only when fewer than five exact
   rows exist. "Showing results for *forklift*" names **only a candidate that matched a returned row in a readable
   segment**, text the viewer already sees on that row.
6. **Latency option, measured.** The close tier does not need the page statement's answer to be built, only to be shown. When
   the lookup returns candidates, the server may start the close tier on a second connection while the page statement
   runs, and discard it if the page returns 5 or more rows. Measured: p95 87-102 → 77-85 ms parallel and 140-232 → 112-134 ms serial-bitmap on slice 0's data. Because a token
   that is a vocabulary word has no candidates, a correctly spelled common word never starts it.

**Company scope is a set, and linked names are addressed (amendment 9).**

- The read scope is a **set**: `VerifiedLegalEntityReadScope.legalEntityIds` is a `uuid[]` and the shipped predicates are
  `company = ANY($ids::uuid[])` (`appendLegalEntityReadScopePredicate` :13260-13285). The lookup is
  `company_id = ANY($ids)` over the **same array**, never one company. Measured: a two-company set costs 0.5 / 0.6 ms (one
  company 0.4 / 0.8). A type with no `legalEntityReadScopeRequirement` is stored under the nil company and looked up as
  `ANY('{nil}')`. The legal-entity master (`companyListOnly`) is keyed by its own record id, as its list predicate is.
- **A list also searches linked names and child lines.** PR 225's `searchPredicate` ORs the list's own key, each relation
  plan's **target** key over its label segment (joined under the target's own legal-entity scope, :10523-10545), and each
  search-child plan's key (`EXISTS` under the child's own scope). The lookup therefore has **one branch per searched
  entity**: `(entity, tags, company set)` for the own entity with *R*, for each relation target with its label segment, and
  for each child with its searched column; the branches are `UNION ALL`ed in one statement (measured: own plus one linked
  entity, 0.4 / 0.5 ms, two index scans under an `Append`). A target whose label field is outside the v1 vocabulary has no
  branch and is not corrected. The close tier calls the same builders per alternative, so linked and child terms get the
  alternatives too.

**Identifiers: padding is not a typo (amendment 1).** Typed `so12`, `so-0012` and `so000012` are one thing to a person and
four strings to a database. When the page statement returns **zero** rows and the search is a single token of **letters then
digits** (`^\p{L}+\d+$`, after normalising), the close tier also matches the identifier segments with
`\x1e(?:identifier tags)\x1f<letters>0*<digits without leading zeros>\x1e`: anchored to the segment's end, so `so0*12`
matches `SO-000012`, `SO-0012`, `SO-12` and never `SO-000120` or `SO-1200`. A `LIKE '%<letters>%<digits>\x1e%'` prefilter
keeps the regex to rows that can match. These rows also appear under "Close matches". **There are no general digit edits.**
Swapped, missing or wrong digits are not forgiven (`so132` for `SO-000123` finds nothing), because a code with a digit wrong
is another valid code, and the "Plain words" paragraph says so. A known gap: `so12` finds `SO-000012` only when no other
code contains `so12` (`SO-12`, `SO-1200`, `SO-123` all do); the fix is not a correction but PR 225's rank-0 identifier
tier (`LIST-SEARCH.md` §3.8), filed in §6.

### 2.3 Measured

Local PostgreSQL 16.15, 4 cores, `en_US.UTF-8` (plus a C-ctype database for §2.3.5). **The statement is PR 225's**: the
harness imports its tokeniser, key expression, segment tags, normaliser body and predicate builder from
`origin/packet/LIST-SEARCH-1` (`645d0fb3`) instead of re-implementing them (amendment 2), and builds the page and count
statements as `listSharedRecords` does. Medians / p95 in ms; 25 runs per series; every number is in the measurements file.

**2.3.1 Latency at 100,000 rows in the viewer's tenant** (budget p95 ≤ 150 ms for the whole answer).

| What | Plan | PR 225 page statement | Typo search: page + lookup + close tier (one after the other) | **Close tier started with the page (two connections)** |
|---|---|---|---|---|
| Slice 0's data (key-only list) | parallel | 35-48 / 38-52 | 81-97 / 87-102 | **p95 77-85** |
| | serial, bitmap | 49-81 / 55-90 | 132-185 / 140-232 | **p95 112-134** |
| Dense customers (60% have notes) | parallel, planner's own plan | **129-146 / 137-210** | 206-234 / 218-304 | 133-142 (p95 151) |
| | parallel, bitmap (`enable_indexscan = off`) | 38-42 / 43-56 | 90-100 / 98-127 | **p95 78-85** |
| | serial, bitmap | 55-64 / 61-76 | 145-189 / 158-203 | 101-136 (p95 126-142) |
| Dense items | parallel, bitmap | 15-18 / 17-26 | 31-35 / 33-49 | p95 26 |

Reading it. (1) The close tier costs about one more scan of the table. The first alternative adds +9 ms (parallel) / +29
(serial-bitmap) / +35 (serial) over the page statement, each further one +5 / +15 / +16 (the cap, §4.4). (2) The page statement is PR 225's, so two things in it are not this
note's to fix and are filed in §6: on this host it plans the dense customers as a **serial primary-key index scan**
(129-146 ms with workers available, against 37-42 ms with the bitmap plan), and a list with **one enum column selected**
costs **0.72-0.81 s per statement**, exact searches included. (3) One after the other, the typo path meets the budget with the parallel plans on slice 0's data and with the bitmap
plan on dense data. It does not with the serial plans, nor with the planner's index-scan plan on dense customers (the page
statement alone is 129-146 ms there). Started together on a second connection it does in every bitmap plan, and misses by
1 ms of p95 in the index-scan one.

**2.3.2 The lookup, by vocabulary size in one scope (median / p95, including the OSA step, one vocabulary table).**

| Words in scope | **A: deletion index** | B: `levenshtein_less_equal` scan | C: `pg_trgm`, forced RLS | D: fetch + OSA in the server | C2: `pg_trgm` GIN, owner path (no RLS) |
|---|---|---|---|---|---|
| 238 (generator) | **0.3 / 0.5** | 0.6 / 1.0 | 1.3 / 1.8 | 0.7 / 1.1 | 2.3 / 6.0 |
| 10,310 | **0.4 / 0.7** | 6.8 / 9.7 | 17.3 / 22.0 | 9.0 / 12.4 | 2.4 / 4.7 |
| 44,093 | **0.3 / 0.6** | 37.4 / 43.9 | 76.1 / 90.9 | 46.5 / 58.5 | 2.2 / 4.6 |
| 148,151 | **0.4 / 0.8** | 84.1 / 93.9 | 130.3 / 148.1 | 104.9 / 140.5 | 2.5 / 4.2 |

A is flat (an index probe). B needs `fuzzystrmatch`. C needs `pg_trgm`, cannot use an index under forced RLS and grows with
the list. D grows with it and ships it to the server. C2 is fast but needs `pg_trgm` and a reader that bypasses forced RLS
(a `SECURITY DEFINER` or owner path), the shape the verdict and `learnings.md` reject.

**2.3.3 Recall on slice 0's 100 typos** (60 Latin, 20 Greek, 20 Cyrillic, one edit each; the T2 rule: skip rule on, cap
3 per token, v1 fields): intended word found **94/100** (97/100 in the first version), Greek 20/20, Cyrillic
20/20, 4-5 letters 29/32. The six misses are the three 3-letter typos the rule does not correct, one typo that equals its
word (`emma`), and two typos that are themselves vocabulary words or exact hits (`gary`→`gray`, `smith`→`sith`).
Slice-0 recall (rows with Levenshtein ≤ 2): 85.2%; `word_similarity` 61-75%.

**2.3.4 Dense vocabulary: recall and false correction** (amendment 5; dictionary words, Zipf use, 29.7k and 60.8k words per
scope; 630 words in 9 length × frequency cells, one edit each, kinds rotated, keyboard-neighbour substitutions).

| | Intended word first | within the cap of 3 | within 8 | the typo is itself a vocabulary word |
|---|---|---|---|---|
| all (630) | 90.2% | **97.0%** (96.7% with the skip rule) | 99.8% | 0.6% |
| 4-5 letters (210) | 76.7% | 91.9% (91.0%) | 99.5% | 1.9% |
| 6-8 letters (210) | 94.8% | 99.0% | 100% | 0% |
| 9+ letters (210) | 99.0% | 100% | 100% | 0% |

The cap of 3 loses 3 points against 8 in dense data, 8 points for 4-5 letter words; raising it to 8 costs +19 ms parallel
and +54 ms serial-bitmap for every typo search, so it stays 3 (§4.4). **False correction**, the question that matters, is
a correctly spelled word that is **not** in the scope's records (dictionary words absent from the scope): **52.5%** are
offered a neighbour (mean 0.9 candidates); 92.9% of 4-5 letter words, 58.0% of 6-8, 33.2% of 9+; customers 36.3%, items
68.7% (items are denser). Those words then show a "Close matches" block of neighbours, labelled and below nothing exact.
It is noise, not harm, and it is why the threshold is 5 and the divider is quiet. Words **present** in the records are
never corrected (skip rule): without it 60.6% would be, and a word with one row would drag in about 9 neighbour rows per
own row.

**2.3.5 Locale.** Same 60 typos, 20k rows, `en_US.UTF-8` against C ctype: A identical (Greek 20/20, Cyrillic 20/20). `pg_trgm`
drops to 0/20 Greek and 0/20 Cyrillic under C ctype (slice 0's N9 hazard). A does not have it.

**2.3.6 Write cost** (single rows, autocommit, 200 each; the design's log trigger / the rejected direct trigger / none):
insert of known words 0.7 / 1.1 / 0.4 ms, insert with new words 0.8 / 1.5 / 0.3, update 0.9 / 0.6 / 0.6 (the rejected
trigger was insert-only). 10,000-row statement, known words: 1,232 / 1,393 / 779 ms (+58% / +79%); a new 32-letter word per
row: 1,263 / 6,161 / 886 ms.

**2.3.7 Identifier padding.** 300 random company-A codes typed without their zeros (`c1234` for `C-001234`): 300/300 found, and
every result equals the ground truth (`regexp_replace(lower(code), '[^a-z0-9]', '') ~ '^c0*1234$'`). Anchoring cases
(planted `SO-000012`, `SO-000120`, `SO-12`, `SO-0012`, `SO-1200`, `SO-000123`, `SO-000013`, `PO-000012`): `so13` finds
`SO-000013` only; `so120` finds `SO-000120` only; `so132` finds nothing. With the `LIKE` prefilter the close tier costs the
same as the page statement (35 / 39 ms parallel); the regex alone costs +20 ms parallel and +69 ms serial-bitmap.

## 3. Security: can the vocabulary leak a word?

A word in the vocabulary can affect what a viewer sees in exactly two ways: as a **search alternative** and as a **timing
difference**. It is never returned, displayed or sent anywhere by itself.

1. **Across tenants: no.** The tables have forced RLS with the module tables' policy; `WITH CHECK` refuses any other tenant.
2. **Across companies: no**, by predicate, with a control. Every row carries its record's company. The lookup filters on the
   request's **verified read scope, the whole set** (§2.2), the same array the list's own predicate uses. Company isolation is
   not RLS-backed (§2.3.5 of LIST-SEARCH).
3. **Fields the query cannot read: no.** Each row carries its field's segment tag and the lookup reads only tags in *R* for
   that entity (own, relation label, child column). A word that exists only in an excluded, unselected, pending or other
   tenant's field is never a candidate.
4. **Rows the query cannot return.** A candidate only feeds PR 225's own predicate under that query's own filter, scope and
   *R*. The result is exactly what the viewer would get by typing the candidate. "Showing results for …" names only a
   candidate that matched a **returned** row in a readable segment.
5. **What remains is timing, and it is measurable.** Each alternative adds one `LIKE` (and a regex on its hits) per scanned
   row: +5 ms parallel, +15 ms serial-bitmap per added alternative (the first +9 / +29). A viewer who repeats a query learns one bit: "some record in my
   company set has, in a field I can read, a word one edit from what I typed." That bit can come from a row they cannot
   see. **Decision:**
   - **Party-facing queries: no correction, ever.** Their rows are a slice of the company; the bit would tell a customer
     about another customer's records. A query without the party-facing attribute counts as party-facing (fail closed).
   - **Staff queries: correction on, the bit accepted (door D12)**, on the condition below.
   - Padding was measured and rejected (always running 8 alternatives costs +43 ms parallel on every search).
6. **D12's condition, checked against PR 225 (amendment 11).** D12 holds only while staff have no row-level read restriction
   inside a company. LS1's `viewerFilters` (`module-runtime-interpreter.ts:8890-8900`, `:10215-10216`, `:10294-10299`) are
   **filters, not restrictions**: they are `AND` predicates ("mine") that a **saved view declares**
   (`declaredViewerFilters(view)`, `apps/web/src/list-declaration.ts:707`) and the **client sends**; the server resolves the
   operand to the viewer, but a request that omits `viewerFilters` lists every row of the company
   (`list.query.viewerFilters ?? []`; the gateway only checks that the result echoes what was asked,
   `list-behavior/index.ts:700-730`). The only server-enforced row restrictions are the company set and the archive
   predicate. So D12's condition **holds today**. It would stop holding the day any role is enforced to "own records only";
   that day, correction for that role's queries is off, or the vocabulary is keyed by the restriction. This is a standing
   control on any such change, not a slice of this note.
7. **The party-facing attribute does not exist, and T2 builds it (amendment 11).** A search of PR 225 finds none:
   `RegisteredQueryDefinition` (`semantic-query-gateway.ts:275-330`) carries `permissionId`, `tier`, `queryType` and
   nothing that says who the reader is; `ActorKind` (`trust/contracts.ts:13`) is `HUMAN | AGENT | …` and says nothing about
   staff versus customer; `contact-http.ts` is a separate service. T2 adds `readerAudience?: 'staff'` to
   `RegisteredQueryDefinitionBase`, compiled from the module's query declaration (absent means party-facing), read by
   `listSharedRecords` from the `definition` it is already given. `LIST-SEARCH.md` D7 needs the same attribute.
8. **Stale words** (removed from every row, not yet swept) can only be a candidate that matches nothing. Rows are never
   hard-deleted, so archived rows keep their words. The sweep bounds staleness to a day.
9. **Writers.** The runtime role gets `SELECT` on the vocabulary and `INSERT` on the log **only**; the worker role gets the
   rest (`UPDATE`, `DELETE`, log `SELECT`/`UPDATE`/`DELETE`; the first harness granted the runtime role `DELETE` and `UPDATE`,
   which contradicted the note). A writer can add log rows only under its own tenant (`WITH CHECK`). The log row names its
   company, so a defective request path could name another company of the same tenant. Such a word is promoted like any
   other and removed by the nightly sweep (no live row holds it). Until then it is only a search alternative inside a scope
   of the same tenant, and it matches only rows that hold it in a readable segment.

## 4. Decisions

1. **Leading candidate confirmed: correct the query.**
2. **Lookup = the deletion index (A)**: the only variant index-served under forced RLS, flat in vocabulary size,
   locale-independent and extension-free.
3. **Door D1 (`pg_trgm`): NO.** No `fuzzystrmatch` either; OSA runs in TypeScript on a few dozen words.
4. **The cap is 3 per token, 4 per search.** Cost (absent token, absent alternatives): the first alternative +9 ms
   parallel / +29 serial-bitmap / +35 serial over the page statement, each further one +5 / +15 / +16; going from 4 to 8
   adds +19 ms parallel and +54 ms serial-bitmap for 2.8 points of recall (§2.3.4).
5. **Distance 1 (OSA), tokens of 4+ code points, no digits, not a vocabulary word.**
6. **Two statements, with the exact tier first and untouched** (amendment 6; the first version ran one statement with all
   alternatives and paid for every neighbour of a correct word). Threshold: fewer than **5** exact rows. Alternatives are
   keyed segments only.
7. **The vocabulary is fed through an append-only log and written by one runner** (amendment 7).
8. **AI find (§4 of LIST-SEARCH)** no longer carries typos.

## 5. Slices, controls, doors

| # | Slice | Migration | Controls |
|---|---|---|---|
| T1 | **The vocabulary and its runner.** `nsm_search_vocab` and `nsm_search_vocab_pending` (forced RLS; runtime `SELECT` and log `INSERT`; worker role the rest), `nsm_search_words_v1`, `nsm_search_deletes_v1` (materializer, create-once), the per-table statement trigger generated with the key for the same built segments (v1 fields only), the **runner** `registerSearchVocabularyWork` on `startWorkflowScheduler` (drain, nightly sweep, backfill on segment build, ceiling and alarm). *Test:* save a customer named "Forklift Hire Ltd" in company A. As the runtime role, the log holds `forklift` and `hire` under the display-name tag for company A. After one runner pass the vocabulary holds `forklift` and its deletions for company A and for no other company; a second transaction writing "Forklift" while the first is open does not wait. No screen changes. For an item type whose display field is called `description`, the same with that field. | next free at build time (door D11) | C2-vocab, C21 |
| T2 | **Close matches.** `readerAudience`, the per-part tokeniser rule, the TypeScript deletions and OSA, the lookup over the read-scope set and the own/linked/child branches, the skip rule, the cap, the close tier, the padding-only identifier match, the "Close matches" divider, "Showing results for …" from returned rows only, off on party-facing and on attribute-absent queries, the same in pickers, `matchRecords` and the shell box (resolve candidates stay never auto-accepted, C12), the overlapped execution. *Test:* on Customers, "forklfit" shows "Forklift Hire Ltd" under "Close matches"; "jonh smiht" shows John Smith; "иванв" shows Иванов; "forklift" (correct) shows no "Close matches"; `so12` finds `SO-000012` when no other code contains it; a party-facing search for "smiht" shows nothing new. | none | C6/C7-vocab, C19, C20, C22 |

Both slices come **after LIST-SEARCH slice 1** (the stored key, *R*, the profile) and in place of its slice 2. T1 does not
wait for any window executor. They share the materializer with slice 1, so they run after it, not beside it (AGENTS.md §3).

**Controls (silent-harm claims only; revert, then red).**

| # | Claim | Revert |
|---|---|---|
| C2-vocab | A company outside the read-scope set is never a candidate source (including a linked or child entity's scope) | drop the company predicate or search one company of the set; a Postgres test asserts the candidate list |
| C6/C7-vocab | A word only in a field outside *R* (excluded, unselected, pending) is never a candidate | drop `tag = ANY($R)` |
| C19 | A party-facing query, or one without the attribute, never runs the lookup | default the attribute to staff |
| C20 | "Showing results for X" names only a word that matched a returned row | name every candidate; fixture: X occurs only in a row outside the query's filter |
| C21 | Another tenant's word is never a candidate | remove the vocabulary's RLS policy predicate |
| C22 | The padding match is anchored: `so12` never returns `SO-000120` or `SO-1200` | drop the trailing `\x1e` from the pattern |

The existing C2 and C7 cover the result rows themselves: the close tier is PR 225's predicate with more literal alternatives.

**Doors (the owner's).**

| # | Door | Recommendation |
|---|---|---|
| D1 | Install `pg_trgm` | **No.** |
| D11 | Migration: the two vocabulary tables and the worker role's grants (derived data) | **Yes.** A cache the sweep rebuilds in seconds. |
| D12 | Accept the measured "a near word exists in my company set" timing bit for staff lists; never party-facing | **Yes for staff, never party-facing**, with the stated condition (§3.6: holds today). |

Not doors: the word rule, the distance, the 4-letter minimum, the cap, the threshold of 5, the ceilings.

## 6. Filed, and limits of these numbers

- **Filed for the orchestrator (PR 225, not this note):** a list that selects **one enum (or any column the key does not
  read)** ORs a per-row `nsm_unicode_case_fold_v1(initcap(replace(regexp_replace(…))))` into every search, and the page
  statement costs **0.72-0.81 s (p95 0.77-0.81 s) at 100,000 rows with workers** (several times that without), for exact searches
  too; the count statement costs the same again. Slice 0 measured keys only. The close tier here does not repeat it.
- **Filed for LIST-SEARCH slice 1:** the page statement on dense customers plans as a serial primary-key index scan over the
  whole tenant even with parallel workers (129-146 ms median, p95 up to 210), against 37-42 ms with the bitmap plan; slice
  1's M1 check should pin the plan on the target host. The first version filed the same plan for the no-workers case; it
  also occurs with workers.
- **Filed for LIST-SEARCH §3.8:** the rank-0 identifier tier (an identifier segment equal, after zero padding, to the typed
  code, shown first and not only when nothing else matches).
- One host, warm cache, one connection at a time except where stated, literal SQL (not the extended protocol). Local
  PostgreSQL 16.15, not the pinned 16.14 image (no Docker here). The dense data is dictionary-derived and Zipf-distributed,
  not a real tenant: real names repeat differently, and the free-text ceiling decision needs a real tenant's number. Recall
  was measured on single-edit typos; a word misspelled by two edits is not corrected.

## 7. Amendments applied

| # | Amendment | What was done (the reviewer's recommended choice where one was offered) | Evidence |
|---|---|---|---|
| 1 | Code and number mistakes | T2 adds the padding-only close match on identifier segments (`<letters>0*<digits>`, anchored to both segment ends, zero exact hits, single token, shown under "Close matches"); **no general digit edits; transposed digits stay unforgiven**, said in "Plain words" and §2.2; control C22. Measured: 300/300, anchoring cases, latency. Known gap named (`so12` vs `SO-12`, `SO-1200`) and filed. | §2.2, §2.3.7, measurements "Identifier padding" |
| 2 | Re-measure against PR 225's exact statement | The harness imports the shipped tokeniser, key expression, tags, normaliser and predicate builder from `origin/packet/LIST-SEARCH-1` at `645d0fb3` and builds the page and count statements as `listSharedRecords` does. Every number was re-run. Found: a selected enum column makes that statement 0.72-0.81 s; the planner's own plan on dense customers is an index scan. | §2.3, §6 |
| 3 | Describe the shipped tokeniser | Whitespace words, normalised, 2+ code points; separators deleted so `SO-000001` is one token; no word boundaries in the key; compact plus AND-of-tokens predicate; the vocabulary splits where the tokens do not, so T2 corrects per part and never a token with a digit. | §2.2 |
| 4 | One storage shape for design and harness | One `nsm_search_vocab` (with `del`, `tag`, `n`) plus the append-only log, in both the note and the harness; the harness's second table and `wlen` column are gone; alternatives B-D read `del = word` rows through an alternatives-only partial index that the design does not carry. | §2.1, harness `vocabDdl` |
| 5 | Dense-vocabulary recall and false-correction | Dictionary-derived, Zipf data (100k customers, 60k items): 29.7k and 60.8k words per scope; 630 typos: within cap 97.0%, first 90.2%, within 8 99.8%; false correction of absent words 52.5%, of present words 60.6% (0% with the skip rule). | §2.3.4 |
| 6 | Exact matches never pay for or are crowded by neighbours | Correction only when the page statement returns fewer than 5 rows (**the threshold is 5**), as a second statement after an unchanged PR 225 statement; a token that is a vocabulary word is not corrected. Searches with 5+ rows pay nothing. | §2.2, §4.6 |
| 7 | "Never queue, cannot deadlock" | False for uncommitted words, measured: B waited 1,737 ms; opposite order deadlocked. Real behaviour stated. Safe path: append-only log, one runner writing the vocabulary in key order, ordered short sweeps. | §2.1 |
| 8 | Sweep/backfill runner | **T1 builds it** on `superviseWorkerPolls` through `startWorkflowScheduler`'s registrations; it does not wait for a window executor (none exists in PR 225). | §2.1, T1 |
| 9 | Company scope is a set; linked names | Lookup uses `company_id = ANY(readScope.legalEntityIds)`; one branch per searched entity (own, relation target label, search child), each under its own scope; nil company for unscoped types; the master keyed by its own id. Measured 0.4-0.5 ms. | §2.2 |
| 10 | v1 vocabulary; ceiling; tests | v1 = display name, person names, city, address; notes join after a real tenant's measurement behind a per-scope ceiling (100,000 words) and alarm (80,000) and a per-tenant ceiling (250,000). Measured size per scope and tenant in §2.1. T1/T2 tests use name fields (and a type's display field called `description`). | §2.1, §5 |
| 11 | `viewerFilters` and the party-facing attribute | `viewerFilters` **filter, they do not restrict** (client-sent, view-declared, optional), so D12's condition holds today. The party-facing attribute **does not exist in PR 225**; T2 builds `readerAudience?: 'staff'` (absent = party-facing). | §3.6, §3.7 |
| 12 | Smaller corrections | The text of amendment 12 was not in this lane's context. Everything found on re-reading the first version against the code was corrected: runtime-role grants (the harness gave `UPDATE`/`DELETE`, the note said `SELECT, INSERT`; now `SELECT` and log `INSERT`); the vocabulary table shape (above); the harness measured with `notes` in the vocabulary, now v1 only; the tokeniser sentence; the 3.3 s one-transaction sweep (now chunked, longest 0.50 s); the cap table (re-measured with PR 225's predicate); "Party-facing queries never run correction" (no attribute existed); "T2 also needs slice 1's party-facing attribute" (slice 1 has none); the plan-instability filing (also with workers); slice-0 recall 97/100 (now 94/100 with the cap by `n`, misses listed); pending/stale wording; the sweep claim "inside slice 1's window executor". If amendment 12 had further items, they are not covered. | §2.1, §2.3, §3.7, §3.9 |
