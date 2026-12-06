# LIST-SEARCH-DESIGN — one derived search block for every list, picker, search query and the shell box

Status: DESIGNED
CI tier: pending quick
Design only, no product code, no migration written · tier: none (docs) · Critical paths touched: none · stops: none.

- Design: [`docs/design-notes/LIST-SEARCH.md`](../../design-notes/LIST-SEARCH.md). Base `origin/main` `79fdcdac3`; every claim about existing code cites file:line there (§1, E1-E23).
- Owner request 2026-12-06: search every sensible field, forgive dashes, spaces and typos, AI search when nothing comes up (auto, plus a small button), the same for all search types, with no per-list tuning.

## Claims (the design read tests these)
1. A search profile is derived per record type from field kinds (§2.1) and compiled into every list, search and resolve query. Every surface and the agent search the same fields, and a Customize-built type gets it when it compiles.
2. Read policy holds inside search: own fields are covered by the query permission (public/internal only by default). Confidential and restricted fields need `reportColumnPermission` per request. Linked names and child lines are authorized like relation labels and search children today. "Matched in" never names a field the viewer cannot read (§2.3).
3. One immutable, versioned `nsm_search_key_v1` (fold, accents, non-alphanumerics removed) makes `AB-123` = `ab 123` = `ab123`. Matching is per-token AND across fields plus a whole compact substring (§3.1).
4. Per-field GIN trigram expression indexes, not a stored document: adding a field never rewrites the table (§3.1, §3.5).
5. Typos are handled by `pg_trgm` `word_similarity` inside the same SQL (same scope, filters, count), shown as "Close matches" only when fewer than 5 real rows (§3.2).
6. Ranking is exact > prefix > normalised > all words > close. The rank is in the cursor, and 1-2 character text is prefix-only (§3.3).
7. AI find: read (model), shortlist (the surface's own authorized list query, at most 80 rows), pick (model, numbered lines, at most 5). The server drops any pick not on the shortlist. The body carries no company, tenant or query (§4.2, §5).
8. Data minimisation: profile fields of shortlisted rows only, no ids, no confidential or restricted fields, no money, no names of the person, tenant or company (§4.3).
9. A per-company monthly budget, per-person and per-company rate limits, and one usage row per find (digest, not text). No key means no button and no model call (§4.4, §4.5).

## Decisions
- S1 `searchable` stays and narrows to "include"; a new optional v6 key `fieldDefinition.search` (include or exclude) is added; the E12 probe is re-keyed to the effective profile (§2.2).
- S2 query-time and indexed, not stored: Customize adds fields constantly, and a stored concat would rewrite the table each time (§3.1).
- S3 `pg_trgm` is required, not optional, and fuzzy runs in SQL, not an app scorer (§3.2, §6.5).
- Reader rung `SEARCH_PROFILE_QUERY_READER`, provisional 97, renumbered at merge (§2.2).
- AI find reuses `/?assistant=find`, its header and company proof, `SONNET_MODEL` effort low, and a new `NORTH_STAR_FIND_MODEL`. `NORTH_STAR_AGENT_MODEL` is not reused because it routes to Opus at high effort (§4.2).
- The budget answer is a 200 with a sentence, not a 402. The button sits inside the search box. Suggestions get Dismiss (§4.6, §6.5).
- Caps are compiler constants (12 own fields, 4 relations, 2 child types) ordered display, identifiers, then orderKey (§2.1).

## Slices
1. Every sensible field, normalised: profile, key, rung, function, tiers 0-3, field gate, Customize "Search" row (§6.1).
2. Fast and forgiving: `pg_trgm` migration (D1), indexes, close matches, 100k EXPLAIN test.
3. AI find on lists: endpoint, steps, button and auto-run, budget, rate and usage migration (D2).
4. Pickers and the shell box: picker debounce plus AI, searchable form relation picker, resolve fallback, grouped shell results.

## Controls (silent-harm claims; written in each slice, design §6.3)
C1 field grant (claim 2) · C2 company scope in subqueries and the shortlist (claims 2, 7) · C3 off-shortlist pick dropped (claim 7) · C4 linked-name permission (claim 2) · C5 no model call past the budget (claim 9) · C6 excluded field unmatched (claim 1).

## One-way doors (owner; recommendations in design §6.4)
D1 `pg_trgm` extension migration — yes, required. D2 AI usage, budget and setting migration — yes, digest only, keep 13 months. D3 canonical `search` key — yes. D4 normalisation v1 — yes. D5 record text sent to the provider by default — on, with a per-company off switch. D6 default budget — USD 10 per month.

## Gates
Docs only: `scripts/check-records.sh`. No CI tier is owed for a design-only commit.

## Test it yourself
1. Open `docs/design-notes/LIST-SEARCH.md` §1 and spot-check three citations, e.g. `module-runtime-interpreter.ts:10661-10700` (fold-only LIKE), `storage.ts:3521-3523` (`searchable` → `normalizedTextIndex`), `db/migrations/0050_booking_commitments.sql:3` (sole extension).
2. Read §2.1's table and §6.4's doors. Those are the decisions that are yours.

## Filed
- A `CONCURRENTLY` index path for types above about 1M rows; full-text search of notes beyond 500 characters (design §7).
- The form relation picker refuses lists longer than one page today (`surface-runtime.ts:4029-4036`); slice 4 closes it.
