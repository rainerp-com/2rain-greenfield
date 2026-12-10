# LIST-SEARCH-TYPO — typo-tolerant search by correcting the query, not every row

Status: design note, **measured** (cloud lane, 2026-12-10, packet `LIST-SEARCH-TYPO-DESIGN`, base
`origin/main` `506750fd`). It replaces §3.5 and slice 2 of
[`LIST-SEARCH.md`](LIST-SEARCH.md) (on `packet/LIST-SEARCH-1`, PR 225). Everything else in that
note stands. Measurements:
[`../execution/measurements/LIST-SEARCH-TYPO-DESIGN.md`](../execution/measurements/LIST-SEARCH-TYPO-DESIGN.md).
Harness: `scripts/perf/list-search-typo.mjs`. Record:
[`../execution/packets/LIST-SEARCH-TYPO-DESIGN.md`](../execution/packets/LIST-SEARCH-TYPO-DESIGN.md).

**Plain words.** Typing "forklfit" now can find Forklift, and "jonh smiht" can find John Smith,
well within the 150 ms budget at 100,000 rows (under 60 ms with the database's normal parallel scan). The earlier design compared the typed word with
every row, and every row took about 400 ms. This design does it differently. The database keeps
a small list of the words that appear in each company's records. A typed word that is one
keystroke away from a word on that list (one letter added, missing, wrong or swapped) is
corrected to that word. The ordinary exact search then runs with the corrected word as well.
Exact hits come first. Corrected hits appear under "Close matches" only when fewer than five
exact hits exist. No database extension is needed, so door D1 is **no**. Greek and Cyrillic
work, and they work the same under any database locale.

## 1. What failed before, and why this is different

LIST-SEARCH-0 M4 and LIST-SEARCH-2 measured `word_similarity` over each row's key: 378-485 ms
p95 at 100k rows, recall 61-75%, 0% for Greek and Cyrillic in a C-ctype database. The cost is
per row (about 30 µs each over 150-byte keys), and under `FORCE ROW LEVEL SECURITY` no trigram
index can serve it (verdict `pr6-rls-index-access-verdict.md` :18-31). Doing less work per row
does not change that.

**Correct the query instead.** The number of distinct words in a company's records of one type
is thousands, not 100,000. Finding the near words of a typed token in that list is a small,
indexable lookup. The row side is then today's exact predicate (stored key, `LIKE`, no function
per row). It has a few more literal alternatives and runs in the same single scan.

## 2. Design

### 2.1 The vocabulary (storage)

```
north_star_module.nsm_search_vocab (
  tenant_id uuid, environment_id uuid,       -- forced RLS, the repository's policy shape
  entity text COLLATE "C",                    -- the record type's physical table
  company_id uuid,                            -- the record's company (a fixed nil id for unscoped types)
  del text COLLATE "C",                       -- the word itself, or the word with one code point deleted
  tag text COLLATE "C",                       -- the segment tag of the field the word came from (§3.2 of LIST-SEARCH)
  word text COLLATE "C",
  n integer,                                  -- rows holding the word; set by the sweep, 1 on insert
  PRIMARY KEY (tenant_id, environment_id, entity, company_id, del, tag, word))
```

- **One row per (word, deletion).** A word of *k* code points has at most *k*+1 rows. The rows
  where `del = word` are the vocabulary itself. This is a *deletion neighbourhood* (the
  SymSpell idea): two words are one edit apart (insertion, deletion, substitution or an
  adjacent swap) only if they share a `del` value. So the lookup is `del = ANY($deletes)`, a
  plain text equality. `texteq` and `uuid_eq` are leakproof, so the lookup **is an index
  condition under forced RLS** (plan in the measurements: `Index Cond: (… AND (del = ANY
  ('{forklfit,orklfit,…}')) AND (tag = ANY (…)))`). That is the one shape the verdict allows
  an index for.
- **Words.** `nsm_search_words_v1(value)` uses the same case fold, accent table and explicit
  removal ranges as `nsm_search_key_v1` (§3.4), with the ASCII fast path that slice 0's M5c proved
  output-identical. The removed ranges **split** words instead of being deleted. A word is 3-32
  code points and contains no ASCII digit. `nsm_search_deletes_v1(word)` is the word plus its
  one-code-point deletions. Both are materializer-created, create-once and refused on a
  different body, like `nsm_search_key_v1`. Neither depends on collation or `datctype`.
- **Which fields.** Only the profile fields (§2.1) of text kinds that people mistype: the display
  name, person names, address lines, city, descriptions and notes. Identifiers, codes, phone
  numbers, e-mail addresses, URLs and serials are never corrected. They are matched exactly, as
  today. A segment that is *pending* (§3.6) has no vocabulary until its rebuild.
- **Who writes it: the same writer as the key.** The stored key is a generated column, so the
  database maintains it on every write path. The vocabulary is kept by a **statement-level
  `AFTER INSERT` and `AFTER UPDATE` trigger with a transition table**. The materializer generates
  it next to the key expression, for the same segments (the union layout, N1). It runs as the
  invoker, so its rows pass the vocabulary's own RLS `WITH CHECK` under the writer's tenant.
  No import, kernel path or hand-written SQL can write a record without it.
- **Insert-only, then swept.** The trigger runs `INSERT … ON CONFLICT DO NOTHING`. A conflict on
  a committed row takes no lock, so writers of common words ("smith") never queue on each other
  and cannot deadlock. Words that no row holds any more are removed by the **sweep**: it deletes
  and rebuilds one (tenant, type) in one transaction, and it also refreshes `n`. The sweep runs in
  slice 1's window executor (`apply-pending-search-keys`) and nightly. Until the sweep runs, a
  stale word can be a candidate. It then matches no row, so it is never shown (§3).
- **Derived, so not one-way.** The vocabulary is rebuilt from the records in 3.3 s per 100k rows.
  Changing the word rule is a `v2` function plus a sweep. It never rewrites business rows.

### 2.2 The search (one statement)

1. **Tokens** are today's tokens (§3.3): the normalised text split on the removed ranges. A token
   of **4 or more code points** is corrected. Shorter tokens are not: too many words are one edit
   from "jon".
2. **Lookup** (server, TypeScript): build the token's deletions and run one indexed `SELECT DISTINCT
   word, n … WHERE entity = $type AND company_id = $company AND tag = ANY($R) AND del = ANY($deletes)`.
   Here `$R` is the readable segments of §3.3 and `$company` is the request's proven company.
   Then keep the words whose **optimal-string-alignment distance** to the token is 1 (a swap
   counts as one edit, so "jonh" and "smiht" qualify). Rank them by `n` descending, then by word.
   Keep at most **3 per token and 4 per search** (§4.4 explains the cap).
3. **One scan.** Today's statement, with each token's alternatives ORed in:
   `AND_i (key LIKE %tok_i% OR key LIKE %cand_i1% OR …)`, plus the compact form as today. The
   scan computes `exact` (today's predicate) per matched row. Exact rows come first. Close rows
   are kept only while the exact count is below 5. Same company scope, read scope, archive
   predicate, filters, shape K/S and escaping as the exact tier. With no candidates, it is
   exactly today's statement.
4. **What is shown.** Exact rows as today. Close rows sit under a quiet "Close matches" divider
   and are never paged. "Showing results for *forklift*" names **only a candidate that matched a
   returned row in a readable segment**. That is text the viewer sees on that row anyway.

### 2.3 Measured (100k rows in the viewer's tenant, 99 × 1,000 elsewhere, forced RLS, runtime role)

Local PostgreSQL 16.15, 4 cores, en_US.UTF-8 (plus a C-ctype database for §2.3.4). The data
generator and typo set are slice 0's, verbatim. 25 timed runs per series. Medians and p95 are in
ms. Every number is in the measurements file.

**2.3.1 Total latency: lookup + the one statement (budget p95 ≤ 150 ms).**

| Plan mode | Today's exact statement, p95 | **Typo search total, p95** | Added (median) |
|---|---|---|---|
| default (2 parallel workers) | 35-50 | **44-57** (8 typo queries incl. "jonh smiht") | +4 to +8 |
| serial, bitmap scan (slice 0's serial plan) | 53-79 | **65-101** | +11 to +22 |
| serial, the planner's pkey index scan on this host | 123-188 | 146-191 | +8 to +28 |

The third row is a pre-existing plan choice for **today's** exact statement: with no parallel
workers this host walks the primary key over the whole tenant. It is not caused by the
correction. It is filed for slice 1 (§6). Without it, the typo search meets the budget in every
mode, with room. Fuzzy `word_similarity` measured 318-485 ms for the same tokens.

**2.3.2 The lookup, by vocabulary size in one scope (median / p95, including the OSA step).**

| Words in scope | **A: deletion index** | B: `levenshtein_less_equal` scan | C: `pg_trgm` similarity, forced RLS | D: fetch + OSA in the server | C2: `pg_trgm` GIN, owner path (no RLS) |
|---|---|---|---|---|---|
| 641 (generator) | **0.3 / 0.5** | 4.9 / 6.4 | 1.4 / 2.6 | 4.1 / 5.2 | 1.6 / 3.7 |
| 10,641 | **0.3 / 0.5** | 1.7 / 4.5 | 10.0 / 13.1 | 4.0 / 7.9 | 1.7 / 4.0 |
| 44,452 | **0.3 / 0.5** | 7.3 / 9.1 | 41.7 / 55.2 | 20.6 / 42.5 | 1.7 / 4.3 |
| 148,432 | **0.3 / 0.5** | 20.7 / 62.5 | 136.9 / 192.8 | 83.7 / 230.1 | 2.1 / 4.9 |

A is flat because it is an index probe. B needs `fuzzystrmatch`. C needs `pg_trgm`, cannot use
an index under forced RLS, and grows with the list. D ships the list to the server and grows
with it. C2 is fast, but it needs `pg_trgm` and a reader that bypasses forced RLS (a
`SECURITY DEFINER` or owner path). That is the shape the verdict and `learnings.md` reject.

**2.3.3 Recall on slice 0's typo set (100 typos: 60 Latin, 20 Greek, 20 Cyrillic; each a single
deletion, swap, doubling or substitution).** "Intended word found" counts a typo whose every row
holding the word it came from (in first name, last name or city) is returned. "Slice-0 recall" is
slice 0's own ground truth (rows with Levenshtein ≤ 2), so it compares with the 61-75% measured
for `word_similarity`.

| Variant | Intended word found | 4-5 letter typos | Greek | Cyrillic | Slice-0 recall | Precision vs slice-0 truth |
|---|---|---|---|---|---|---|
| **A (and B: same candidates)** | **97/100** | **32/32** | **20/20** | **20/20** | **87.3%** | 79.5% |
| C: `pg_trgm` on the vocabulary, θ 0.3, top 8 | 79/100 | 21/32 | 20/20 | 18/20 | 73.1% | 73.9% |

A's three misses are the three typos of 3 letters ("jon", "ana", "lim"), which the rule does not
correct by design. "jon" still finds John's rows as a substring. The precision is the substring
rule's precision, the same as the exact search today: "john" also finds "Johnson".

**2.3.4 Locale.** Same 60 typos (20k rows), en_US.UTF-8 against C ctype: A is identical
(Greek 20/20 and Cyrillic 20/20 under both). C drops to **0/20 Greek and 0/20 Cyrillic under C
ctype**. That is slice 0's N9 hazard, and A does not have it.

**2.3.5 Vocabulary size and write cost.**

- Generator data: 641 vocabulary rows (words × fields) for company A, 286 distinct words for the
  whole tenant, 9,062 deletion rows for 100k customers. Real names are far more varied. The
  synthetic scopes show that the lookup does not care (148k words: 1.39M rows, still 0.3 ms).
  Storage is about **250 bytes per row including the key index, about 8 rows per word**. So 50k
  distinct words in one scope cost about 100 MB, and the generator's tenant costs about 2 MB.
- Single-row writes, autocommit (200 each): insert +0.4 ms median (0.4 → 0.8; p95 0.7 → 1.4).
  Insert bringing new words +0.9 ms (p95 1.6). Update +0.5 ms (p95 0.7 → 2.0).
- Bulk 10,000 rows in one statement: 596 → 984 ms when the words are known (+65%), 630 → 5,234 ms
  when every row brings one new **32-letter** word (33 new deletion rows per row, the worst case).
  An import of novel long words costs about 0.46 ms per new word.
- Sweep (delete + rebuild one tenant's 100k-row type, both kinds of row, one transaction, runtime
  role under RLS): 3.3 s.

## 3. Security: can the vocabulary leak a word?

A word in the vocabulary can affect what a viewer sees in exactly two ways: as a **search
alternative** and as a **timing difference**. It is never returned, displayed or sent anywhere by
itself.

1. **Across tenants: no.** The table has forced RLS with the module tables' policy. The trigger
   writes under the writer's tenant, and `WITH CHECK` refuses any other tenant.
2. **Across companies: no**, by predicate, with a control. Every row carries its record's company.
   The lookup filters on the request's **proven** company, the same value the list's scope uses.
   Company isolation is not RLS-backed (§2.3.5 of LIST-SEARCH), so C2 gains a site (§5).
3. **Fields the query cannot read: no.** Each row carries its field's segment tag, and the lookup
   reads only tags in *R*. A word that exists only in an excluded, unselected, pending or other
   tenant's field is never a candidate. This is the same set that governs every tier (N14).
4. **Rows the query cannot return.** These are other parties' rows on a party-facing query, rows
   outside a staff query's filter, and archived or deleted-from-view rows. The vocabulary is not
   row-filtered. But a candidate only feeds **the existing exact statement**, with that query's own
   filter, scope and *R*. So the result set is exactly what the viewer would get by typing the
   candidate themselves. No row appears that an exact search for a word they can type would not
   return. The "Showing results for …" line names only a candidate that matched a **returned** row
   in a readable segment. That is text the viewer already sees.
5. **What remains is timing, and it is measurable.** Each candidate adds one `LIKE` per scanned row:
   about **+4 ms per candidate with parallel workers and +12 ms serial** (measurements, "Cost per
   candidate"). Unlike N8's regex, which cost nothing measurable, that signal is real. A viewer
   who repeats a query can learn one bit: "some record of this type in my company has, in a field
   my list shows, a word one edit away from what I typed." That bit can come from a row they
   cannot see. **Decision:**
   - **Party-facing queries: no correction, ever.** Their rows are a slice of the company, so the
     bit would tell a customer about another customer's records. A query without the party-facing
     attribute counts as party-facing for this purpose (fail closed, as §2.3.1).
   - **Staff queries: correction on, and the bit is accepted.** Inside a tenant the company is the
     isolation unit (§2.3.5). Staff who may run a list of that type in that company may read the
     type's rows in that company, and the bit is about a field that list shows. *Condition:* if
     the platform ever gives staff a row-level read restriction inside a company, correction for
     that type must be off, or the vocabulary must be keyed by that restriction. This is door
     **D12**, the owner's.
   - **Padding was measured and rejected.** Always running 8 alternatives makes the cost constant
     and removes the bit. It also costs +30 ms (parallel) and +96 ms (serial) on **every** search,
     typo or not. For staff that buys nothing D12 does not already accept. Party-facing queries
     have correction off.
6. **Stale words** (removed from every row, not yet swept) can only be a candidate that matches
   nothing. That is invisible, and the timing is bounded by the cap. Rows are never hard-deleted,
   so archived rows keep their words in any case. The sweep bounds staleness to a day.
7. **Writers.** The runtime role gets `SELECT, INSERT` on the vocabulary. `DELETE` belongs only to
   the sweep's maintenance role. A writer can add words only under its own tenant, and a forged
   word in its own company can only be a search alternative inside that same company.

## 4. Decisions

1. **Leading candidate confirmed: correct the query.** It meets the budget in every plan mode
   that today's exact search meets (§2.3.1). Recall is 97/100 by intended word, against 61-75% by
   slice 0's measure.
2. **Lookup = the deletion index (A).** It is the only variant that is index-served under forced
   RLS, flat in vocabulary size, locale-independent and extension-free. B gives the same
   candidates but needs `fuzzystrmatch` and grows to 62 ms p95 at 148k words. C is slower,
   locale-dependent and has lower recall. D grows with the list and moves it into the server.
   C2 bypasses forced RLS.
3. **Door D1 (`pg_trgm`): NO.** Nothing in this design calls it, and `fuzzystrmatch` is not
   needed either. The OSA check runs in TypeScript on at most a few dozen candidate words. No
   extension is installed, nothing survives a reset for this, and LIST-SEARCH's
   `nsm_search_key_slots_v1`, prefilter and θ are dropped.
4. **The cap is 3 candidates per token and 4 per search.** Measured (absent token, absent
   candidates): 4 candidates keep the serial bitmap plan at p95 120 ms and the parallel plan at
   55 ms. 8 would reach 174 ms serial. In this data a typo never had more than one candidate.
   Real, denser vocabularies are what the cap is for.
5. **Distance 1 (OSA) only, tokens of 4+ code points.** Every typo in the set is a single edit,
   and all of those of 4+ letters are found. Distance 2 would need about *k*²/2 rows per word and
   would bring much more noise. It is not offered in v1.
6. **One statement, not a second pass.** LIST-SEARCH §3.5 ran a second statement when the exact
   tier returned fewer than 5 rows. Here the alternatives ride in the exact scan, so a typo search
   costs one scan, not two.
7. **AI find (§4)** no longer carries typos. Its read step may still correct words, but the
   owner's "forgiving of typos" no longer depends on it.

## 5. Slices, controls, doors

| # | Slice | Migration | Controls |
|---|---|---|---|
| T1 | **The vocabulary.** The `nsm_search_vocab` table (forced RLS; runtime `SELECT, INSERT`; maintenance `DELETE`), `nsm_search_words_v1` and `nsm_search_deletes_v1` (materializer, create-once), the per-table statement trigger generated with the key for the same built segments, backfill in the rebuild that builds a segment, the sweep in the window executor and nightly. *Test:* save a customer with notes "Forklift on hire". As the runtime role, the vocabulary holds `forklift` under the Notes tag for that company only. No screen changes. | next free at build time (door D11) | C2-vocab, C21 |
| T2 | **Close matches.** Tokeniser rule (4+), the TypeScript deletions and OSA, the lookup with company and *R*, the cap, the one-statement corrected scan, the "Close matches" divider, "Showing results for …" from returned rows only, off on party-facing and on attribute-absent queries, the same in pickers, `matchRecords` and the shell box (resolve candidates stay never auto-accepted, C12). *Test:* on Customers, "forklfit" shows the rows with Forklift under "Close matches"; "jonh smiht" shows John Smith; "иванв" shows Иванов; a portal (party-facing) search for "smiht" shows nothing new. | none | C6/C7-vocab, C19, C20 |

Both slices come **after LIST-SEARCH slice 1** (the stored key, *R*, the profile and the window
executor), and in place of its slice 2. T2 also needs slice 1's party-facing attribute. They share
the materializer with slice 1, so they run after it, not beside it (AGENTS.md §3).

**Controls (silent-harm claims only; revert, then red).**

| # | Claim | Revert |
|---|---|---|
| C2-vocab | A company-B word is never a candidate for a company-A search | drop the company predicate from the lookup; a Postgres test asserts the candidate list |
| C6/C7-vocab | A word only in a field outside *R* (excluded, unselected, pending) is never a candidate | drop `tag = ANY($R)` |
| C19 | A party-facing query, or one without the attribute, never runs the lookup | default the attribute to staff |
| C20 | "Showing results for X" names only a word that matched a returned row | name every candidate; fixture: X occurs only in a row outside the query's filter |
| C21 | Another tenant's word is never a candidate | remove the vocabulary's RLS policy predicate (the tenant fixture is red) |

The existing C2 and C7 cover the result rows themselves: the corrected statement is the exact
statement with more literal alternatives. T2 runs them over the corrected path too.

**Doors (the owner's).**

| # | Door | Recommendation |
|---|---|---|
| D1 | Install `pg_trgm` | **No.** Measured: not needed, and slower, locale-dependent and lower-recall where it would be used. |
| D11 | Migration: the vocabulary table (platform schema, derived data) | **Yes.** It is a cache of words that the sweep rebuilds in seconds. Only its shape survives a reset. |
| D12 | Accept the measured "a near word exists in my company" timing bit for staff lists; never for party-facing | **Yes for staff, never party-facing**, with the stated condition (no staff row-level read restriction inside a company). |

Not doors (each can change with a sweep): the word rule, the distance, the 4-letter minimum and
the cap.

## 6. Filed, and limits of these numbers

- **Filed for LIST-SEARCH slice 1 (one line):** with no parallel workers, this host plans today's
  exact statement as a primary-key index scan over the whole tenant (p95 123-188 ms). A bitmap or
  sequential scan takes 53-79 ms. Slice 1's M1 check should pin the serial plan on the target host.
- One host, warm cache, one connection at a time, literal SQL. Local PostgreSQL 16.15, not the
  pinned 16.14 image (no Docker here). The vocabulary density of real tenants is unmeasured.
  The cap bounds its cost, and the lookup was flat to 148k words. Recall was measured on single-edit
  typos. A word the user misspells by two edits is not corrected.
