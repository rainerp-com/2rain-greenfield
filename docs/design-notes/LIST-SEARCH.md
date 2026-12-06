# LIST-SEARCH — one search block for every list, picker, search query and the shell box

Status: design note (cloud lane, 2026-12-06), written against `origin/main` `79fdcdac3`.
Design only: no product code, no migration written. Packet record:
[`../execution/packets/LIST-SEARCH-DESIGN.md`](../execution/packets/LIST-SEARCH-DESIGN.md).

**The owner's request (2026-12-06).** A search on a list looks at every field that makes sense
for the record, as many as is reasonable. It forgives dashes, spaces and small typos. If nothing
comes up, an AI search runs on its own, and a small button starts it by hand. This works the same
for every kind of search (list pages, record pickers, search and resolve queries, the shell box)
and nobody tunes it per list.

**The answer in one paragraph.** The compiler works out a *search profile* for every record type
from its definition: which own fields, which linked records' names and which child lines are
searched. It is written into each list, search and resolve query, so the existing query
permission covers it. One normalising function, `nsm_search_key_v1`, folds case, strips accents
and removes everything that is not a letter or digit. Trigram indexes on it make `AB-123`,
`ab 123` and `ab123` the same text and catch small typos. Results are ranked exact, then prefix,
then normalised, then close. When nothing matches, a two-step AI find (read, then pick) runs over
a shortlist that the same authorized query builds. The model can only point at rows on that
shortlist. A business can add or remove a field in Customize, but the defaults are meant to be
good enough to leave alone.

## 1. What exists today (verified on `79fdcdac3`)

| # | Fact | Evidence |
|---|---|---|
| E1 | A plain list surface reads `q` into `list.search` with `matchMode: 'substring'`. Search and resolve surfaces read `q` into `text`. | `apps/web/src/surface-runtime.ts:3666-3686` (`q` at :3672, :3677) |
| E2 | A declared list reads `q` into its state. Its form is rendered at `component-registry.ts:3840`. The plain list form is `renderListSearch`. | `apps/web/src/list-declaration.ts:132`; `apps/web/src/component-registry.ts:2370-2393`, `:3840` |
| E3 | `listSharedRecords` searches every *selected* column except dateTime (ADR-0087 gap), plus the label column of each relation shown in the list. | `packages/postgres-provider/src/module-runtime-interpreter.ts:9673`, `:9735-9750` |
| E4 | An address is searched as all its parts joined. A text field with a stored folded column uses that column. Otherwise the fold is computed at query time. | `module-runtime-interpreter.ts:10446-10474` |
| E5 | Child lines (an item's aliases) are searched only when the list declares `searchChildren`, at most 2 per list, through an `EXISTS`. | `module-runtime-interpreter.ts:9510-9530`, `:9761-9786`; `packages/canonical-model/src/schemas.ts:2105` |
| E6 | Matching is `fold(col) LIKE '%' || fold(q) || '%'`, or prefix or exact. Only case is folded: no punctuation or space stripping, no accent stripping, no trigram, no tsvector. | `module-runtime-interpreter.ts:10661-10700`; the fold is a `translate`/`replace` chain, `module-storage-materializer.ts:4966-4978` |
| E7 | A `search` query (`matchRecords`) only matches selected columns whose `searchMapping` is `normalizedTextIndex`. That mapping exists only when the field's canonical `searchable` flag is true. The flag defaults to false. | `module-runtime-interpreter.ts:10494-10530`; `packages/compiler/src/storage.ts:3521-3523`; `schemas.ts:669`; `packages/canonical-model/src/constants.ts:237` |
| E8 | Stored folded columns are `GENERATED ALWAYS AS (fold(col)) STORED`. They exist only for unique, `searchable` or resolve-key fields. | `packages/compiler/src/storage.ts:832-858`; `module-storage-materializer.ts:1375-1384`, `:1636-1638` |
| E9 | The fold function is created and checked against its own source by the materializer, not by a migration. | `module-storage-materializer.ts:4924-4970` |
| E10 | No `pg_trgm` and no `unaccent` anywhere. The only extension is `btree_gist`. | `db/migrations/0050_booking_commitments.sql:3` (sole `CREATE EXTENSION`) |
| E11 | Customize marks only the first field of a new record type (and currency fields) `searchable`. A field added later is never searchable. | `packages/customization/src/apply/record-type.ts:73-79`; `apply/field.ts:243`, `:257`, `:278`; `apply/line-table.ts:139-141` |
| E12 | A conformance probe proves that a non-`searchable` field is *not* matched by a search query. | `packages/compiler/src/projections.ts:3153-3225`; `packages/postgres-provider/src/release-verification-service.ts:1006-1015`, `:1788` |
| E13 | Fields carry a `classification`: public, internal, confidential or restricted. No runtime path reads it for search today. | `schemas.ts:653` |
| E14 | A per-field read grant already exists for report columns: `reportColumnPermission(fieldId)`. The gateway checks it per request. | `packages/canonical-model/src/declared-report.ts:352-354`; `packages/runtime/src/semantic-query-gateway.ts:919-940` |
| E15 | Linked labels and searched children are each authorized through the target's own list query permission, and the field must be selected by that query. | `semantic-query-gateway.ts:2337-2385` (relation labels), `:2505-2560` (search children) |
| E16 | The list cursor fingerprints `search` with the rest of the request. | `packages/runtime/src/list-behavior/cursor.ts:98-106` |
| E17 | Record pickers in the workspace search through the same list path (`workspaceSearch`, substring, page size at most 20). A form's relation picker loads one unsearched page and refuses when there is more. | `apps/web/src/workspace-entry.ts:243-288`; `apps/web/src/document-editor.ts:2462-2503`; `apps/web/src/surface-runtime.ts:3918-3976`, `:4029-4036` |
| E18 | The shell search box is the landing launcher's scan. It opens the first target whose resolve query matches the code exactly. There is no free-text fallback. | `surface-runtime.ts:4962-4979`, `:756-773`; `schemas.ts:2150-2213` |
| E19 | AI path: `anthropicModel` (default `claude-opus-5-5`, Sonnet tariff), `ModelAdapter`, `loadModelKey`, `NORTH_STAR_AGENT_KEY_FILE`, `keyFileAssistantModel` with `NORTH_STAR_AGENT_MODEL` override. It returns `{unavailable}` when no key is found. | `packages/operations-agent/src/anthropic-model.ts:14-23`; `model.ts:47-65`; `keys.ts:11`, `:47`; `apps/api/src/composition-root.ts:403-424` |
| E20 | Spend is metered in memory per conversation (`SpendMeter`, cap USD 1.50). No persisted AI usage or budget table exists. | `packages/operations-agent/src/loop.ts:30-60`; `apps/api/src/assistant-endpoint.ts:37`, `:173` |
| E21 | The assistant endpoint is only composed under `LOCAL_DEMO`. It proves the page's company through the workspace entry. | `apps/api/src/composition-root.ts:231-246`; `assistant-endpoint.ts:79-83` |
| E22 | The panel posts to `/?assistant=<action>` with header `x-northstar-assistant`. | `apps/web/src/assistant-panel.ts:114-118` |
| E23 | Rate limiting today is `platform.staff_spend_attempt(t, e, bucket, allowance)`, used by sign-in. | `db/migrations/0049_staff_login_creation.sql:3-17`; `apps/api/src/staff-identity.ts:439-450` |

So: fields that matter but are not shown in the list (serials, phone, email, notes, a linked
customer's name) are not searched. `AB-123`, `ab 123` and `ab123` do not match each other.
Typos do not match. A `search` query sees only the first field of a Customize-built type.

## 2. Which fields are searched — the search profile

### 2.1 The default, derived from the definition

The compiler derives one **search profile** per record type and writes it into every active
`list`, `search` and `resolve` query on that type (as `query.search`). The rules, in order:

| Field kind | Default | How it is matched |
|---|---|---|
| The record's display field (the first field) | searched, rank boost | full |
| A text field with a business key or a resolve `identifier` match key | searched, rank boost ("identifier") | full, plus exact-compact |
| Any other text field (names, phone, email, serials, references, notes) | searched | full. Only the first 500 characters are indexed (see 3.3). |
| Address | searched | all parts joined (as in E4) |
| Integer (unit number, sequence) | searched | exact or prefix on its digits only |
| Enum | searched by **label** | the query text is matched against option labels in memory, then becomes `col IN (option ids)` |
| To-one relation | the target's **display field** is searched | `fk IN (ids of matching target rows)`, through the target's own profile index |
| Parent-scoped child type with a text field (aliases, line descriptions) | its display field and identifier fields are searched | `EXISTS` (as in E5), derived rather than declared |
| Money, exact decimal, quantity, date, time, dateTime, boolean | **not searched** | Amounts and dates are filters, and the AI step reads numbers (§4) |
| Classification `confidential` or `restricted` | **not searched by default** | §2.3 |
| Retired fields, files, computed figures, internal JSON | not searched | — |

Caps keep it reasonable: at most **12 own fields**, **4 relations** and **2 child types**
(today's limit, E5). When a type has more, the order is: display field, identifiers, then by the
field's `orderKey`. These caps are constants named in the compiler, not per-list settings.

Every surface gets the same profile, so the list page, its pickers, the search query, the
resolve query, the shell box and the agent all search the same fields. Nothing is configured per
list. A record type built in Customize gets its profile when it compiles.

### 2.2 What happens to `searchable`

`searchable` stays in the canonical schema, because removing a key is a language change. Its
meaning narrows:

- **Decision S1.** Add one optional v6 key on `fieldDefinition`: `search: 'include' | 'exclude'`.
  When it is absent, the derived default in §2.1 applies. `searchable: true` keeps meaning
  `include`, so the first-party definitions that set it compile unchanged. `searchable: false`
  (the default, E7) now means "use the derived default". The flag can no longer exclude a field.
- The E12 probe (`searchableExclusion`) is re-keyed to the **effective** profile. A field the
  profile leaves out still has to be proven unmatched, so the probe keeps its teeth.
- `searchMapping: 'normalizedTextIndex'` (E7, E8) becomes "in the profile". `matchRecords` reads
  the profile instead of the flag, so a `search` query sees what a list sees.
- **Reader rung.** The query projection gains `search`, so one reader rung is needed:
  `SEARCH_PROFILE_QUERY_READER`, provisionally **97** (`scripts/renumber-rungs.mjs` renumbers it
  at merge). An older reader that meets a profile refuses, as rungs do today.

### 2.3 Read policy holds inside the search

A search must never answer "this record matches" about a value the person could not read.

1. **Own fields.** The profile is part of the query definition, like `selections`, so the
   query's permission covers it. Searching a field that is not shown is fine: the query's
   permission already decides who may read that record type through it. Only `public` and
   `internal` fields are in the default profile for exactly that reason.
2. **Confidential or restricted fields** are searched only when Customize adds them
   (`search: 'include'`). Even then, the gateway drops the field from the request when the viewer
   lacks that field's read grant. This reuses `reportColumnPermission(fieldId)` (E14), the
   existing per-field read grant, checked per request the way report columns are
   (`semantic-query-gateway.ts:919-940`). These fields are matched through their own folded
   column (E8), never through a shared index, so dropping one is a predicate left out.
3. **Linked names and child lines** are authorized as relation labels and search children are
   today (E15): through the target's own list query permission, with the field selected by that
   query. If the viewer is refused, that relation or child is left out of the search; the list
   itself is not refused.
4. **"Matched in."** A row may show *where* it matched ("matched in: Serial number"), but only
   for a field the row already shows or the viewer holds the field grant for. Otherwise it shows
   nothing. The row's appearance is the only signal, and it is allowed by points 1-3.
5. **Company and tenant** are the existing read scope: `appendLegalEntityReadScopePredicate` on
   the source (`module-runtime-interpreter.ts:9729-9735`) and on every child
   (`legalEntityReadScopeJoinConjunction`, `:9764`). Every new subquery for relation targets
   carries the same conjunction.

### 2.4 How a business changes it

Customize shows a **"Search"** row on the record type: one line per searched field, in plain
sentences ("Customers are found by Name, Customer number, Phone, Email, City and Notes"). Each
line has a switch. Turning one off writes `search: 'exclude'`; turning a field on writes
`search: 'include'`. It is a normal patch: drafted, shown as a diff, approved and activated, so
rollback works as for any field change. A confidential field shows "Only people allowed to see
this field will find records by it." The assistant's Customize handoff can draft the same patch.

## 3. Normalised matching, typos and ranking

### 3.1 One normalising function

`north_star_module.nsm_search_key_v1(value text) RETURNS text IMMUTABLE`, created and checked
against its own source by the materializer, exactly like the fold function (E9). It:
1. applies `nsm_unicode_case_fold_v1` (E6);
2. strips accents through a fixed `translate` table (é→e, ø→o, ß is already ss), so it needs no
   `unaccent` extension and stays immutable;
3. removes every character that is not a letter or a digit. Digits are kept.

`AB-123`, `ab 123`, `Ab.123` and `ab123` all become `ab123`. `Müller-Schmidt` becomes
`mullerschmidt`.

The query text is split into **tokens** on spaces and punctuation, and each token is normalised.
The whole text is also normalised as one **compact** string. A row matches when:
- the compact string is a substring of a searched field's key, or
- every token (of 2 or more characters) is a substring of some searched field's key (it may be a
  different field per token, so "john smith" finds first name John and last name Smith).

**Decision S2: computed at query time and indexed, not stored.** Each searched text field gets an
expression index, `GIN (nsm_search_key_v1(col) gin_trgm_ops)`. We do not keep a stored document
column, for three reasons. Customize adds fields all the time. A stored concatenated document
would change its expression on every added field and rewrite the whole table under an exclusive
lock. A per-field index is added or dropped by itself instead. And a confidential field can be
left out per viewer (§2.3) only if it is not folded into a shared document. An address is indexed
on `coalesce(a,'') || ' ' || coalesce(b,'') ...`, because `concat_ws` is only `STABLE` and
Postgres refuses it in an index.

### 3.2 Typos: pg_trgm on the server, not a scorer in the app

**Decision S3.** Use `pg_trgm`'s `word_similarity` (operator `<%`, served by the same GIN
indexes) for the fuzzy tier. Do not use an app-side scorer like rent_soft's. The fuzzy tier then
runs inside the same SQL statement, under the same company predicate, read scope, archive
predicate and filters, and is counted and paged by the database. An app-side scorer only sees the
rows it already fetched. Threshold: `word_similarity >= 0.5` per token of 3 or more characters, so
"Jonh Smtih" finds "John Smith" and "forklfit" finds "Forklift". Very short tokens never go fuzzy.

The fuzzy tier is used only when the exact and normalised tiers return **fewer than 5 rows** on
the first page. Its rows appear under a quiet "Close matches" divider after the real matches, and
they do not take part in paging.

`pg_trgm` is required, not optional (§5 door D1). If it is missing, the install stops with a
plain sentence. The search never runs quietly without its fuzzy tier.

### 3.3 Ranking and paging

When there is search text and the person has not picked a sort, rows are ordered by rank, then by
the list's default sort:

| Rank | Meaning |
|---|---|
| 0 exact | The compact text equals the display field's or an identifier's key |
| 1 prefix | The display field's or an identifier's key starts with the compact text |
| 2 normalised | The compact text is a substring of any searched key |
| 3 all words | Every token is found, across fields |
| (4 close) | The fuzzy tier, shown as its own block (3.2), never paged |

The rank goes into the cursor's sort key (E16 already fingerprints `search`), so pages stay stable.
When the person picks a sort column, the rank only filters and their sort wins.

**Short text.** When the compact text has 1 or 2 characters, only ranks 0-1 apply: prefix on the
display field and identifiers, through the folded C-collation range that exists today
(`module-runtime-interpreter.ts:10693-10696`). Trigram indexes do not help below 3 characters, and
a 1-letter substring over 100k rows is noise.

### 3.4 Performance at 100k records per type

- **Own fields.** Each token is a `BitmapOr` over up to 12 GIN trigram indexes, and tokens are
  combined with `BitmapAnd`. For text of 3 or more characters, expect single-digit milliseconds on
  100k rows. Only the first 500 characters of a field are indexed (`left(col, 500)` inside the
  expression). Longer notes beyond that point are found by the AI step, not the indexed search,
  and the design says so plainly.
- **Linked names.** `fk IN (SELECT id FROM target WHERE key LIKE ...)` hits the target's own
  index, then the source's relation column. Slice 2 adds a btree index on any profile relation column that has none (not verified per type today).
- **Children.** `EXISTS` over the child's index and its parent-relation column (as E5).
- **Count.** The same predicate, so the "N visible" count is exact.
- **Index cost.** At most 12 extra GIN indexes per type. At 100k rows of short text that is tens
  of MB per type, and writes slow only a little (GIN fast-update).
- **Proof.** The postgres shard gets an `EXPLAIN` test that checks each tier uses a bitmap index
  scan on a 100k-row fixture. A p95 budget of 150 ms for page plus count runs in the evidence
  workflow, not in every CI run.

### 3.5 Storage, release and backfill

- The compiled storage target gains `searchIndexes` per entity: `{fieldId, physicalName,
  expression: 'nsm_search_key_v1/v1'}`. They are derived from the profile, never authored. The
  materializer (Critical, `module-storage-materializer.ts`) creates them with `CREATE INDEX IF NOT
  EXISTS` and verification checks them. A profile change only adds or drops indexes. That is
  additive and derived data, so no business data moves and the planner can accept it without a
  transition element, like today's additive `searchMapping` change (`storage.ts:2853-2870`;
  materializer `:5652-5690`).
- **Backfill.** Building an index *is* the backfill. No tenant exists (ADR-0066), so slice 1's
  environments are reset. After the first tenant, building an index on 100k rows takes seconds.
  The materializer runs in a transaction, so the index is built non-concurrently and holds a
  write lock for those seconds. That is acceptable at that size. Above about 1M rows it would need
  a `CONCURRENTLY` path outside the transaction, filed rather than built.
- The normalising function is versioned by name. A future change to what counts as equal is
  `nsm_search_key_v2` plus new indexes, never an edit of v1.

### 3.6 One engine for every kind of search

| Search | Today | After |
|---|---|---|
| List page (`q`) | E1-E3 | the profile + tiers. `matchMode` stays in the request for compatibility and `substring` now means "the search block". |
| Declared list | E2 | the same |
| Workspace record picker | E17 (list path) | the same, with a 250 ms debounce in the picker |
| Form relation picker | one unsearched page, refuses when there is more (E17) | gets a search box over the same list path when there are more than one page of options (slice 4) |
| `search` query | `searchable` columns only (E7) | the profile + tiers |
| `resolve` query | exact identifier keys | unchanged first. If there is no exact hit, it falls back to the profile and offers up to 5 candidates instead of none. |
| Shell box (launcher scan) | exact resolve only (E18) | the exact scan still opens one hit directly. Otherwise it shows grouped results (up to 5 per scan target) from each target's list query, and AI find covers them in slice 4. |
| Agent list reads | `search: ''` (`operations-agent/src/session.ts:1285-1297`) | it gets the same engine through the gateway with no change of its own |

## 4. AI find

### 4.1 When it runs

- **Automatically**, once, when the first page of a list or picker search returns **zero rows**
  (counting the close-match block). It is skipped when the text is under 3 characters, has no
  letter, or looks like a code (`^[a-z]{0,4}[-\s]?\d+$`, matched after folding). It is also
  skipped when AI find is unavailable or the company's budget is used up.
- **By hand.** A small sparkle icon button sits *inside* the search box at its right edge,
  labelled "Ask AI" for screen readers, with a tooltip. It is shown whenever AI find is available
  and the text is 3 or more characters. With rows already on the page, it looks for records the
  normal search missed.
- On server-rendered lists the page runs AI find once after load. On pickers it runs 600 ms after
  typing stops. Changing the text cancels a running request (`AbortSignal`, `model.ts:55`).

### 4.2 Three steps, one endpoint

The endpoint is `POST /?assistant=find`, so it reuses the panel's route, header and company proof
(E21, E22). Body: `{surfaceId, page, text}`. **There is no company, tenant or query id in the
body.** The server takes the query from the surface binding it already resolves, and the company
from `assistantCompany` (composition-root.ts:238-243).

1. **Read** (model call 1). Input: the text (cut to 500 characters), today's date in the
   business calendar, the record type's label, and the profile's field labels. Output, checked
   against a schema: `{summary, names[], places[], numbers[], words[], dateFrom?, dateTo?}`, each
   list at most 8 entries of at most 60 characters. There are no tools (`tools: []`).
2. **Shortlist** (no model). Each term runs through the same search block (§3) as an OR of
   tokens, by calling `queryGateway.invoke` with the surface's own list query. The shortlist is
   therefore policy-checked, company-scoped, archive-filtered and field-gated by exactly the code
   that serves the list (§2.3). Each row is scored by tier per term, with a bonus when a number
   term matches an identifier and a bonus for rare terms (a term matching under 1% of rows). An
   optional date window applies only to a date field the profile names. At most **80** rows are
   kept.
3. **Pick** (model call 2). The candidates are numbered `1..80`. Real record ids are never sent.
   Each line is `n | Label: value; Label: value`, built only from profile fields at most 120
   characters each, at most 600 characters per line, and at most 60k characters in all. Output,
   checked against a schema: up to **5** of `{n, fit: 'match'|'maybe', reason}`, with `reason`
   cut to 160 characters. The server **drops any `n` that is not on the shortlist** and any
   duplicates, and maps the rest back to record ids it holds.

Speed is the owner's priority. Both calls use `SONNET_MODEL` at effort `low`
(`anthropic-model.ts:16`), use structured output and no thinking replay, and send a cached system
prompt. Target: median under 3 s and p95 under 6 s end to end, with a 10 s timeout. A different
model can be set with `NORTH_STAR_FIND_MODEL` (new). `NORTH_STAR_AGENT_MODEL` is not reused,
because it routes the panel to Opus at high effort (`anthropic-model.ts:26-46`). On customized
modules the read step's input is just the profile's labels, so a 40-field type costs no more than
a 5-field one.

### 4.3 What the model sees

Only: the person's text, the date, the record type's label, the profile's field labels, and the
profile field values of up to 80 shortlisted rows. Never: record ids, other companies' rows,
fields outside the profile, confidential or restricted fields (even when the viewer may read them
and Customize included them; the AI path leaves them out), money, the person's name, or the tenant
or company name.

### 4.4 Budget, caps, usage record

- **Per-company monthly budget.** Default USD 10 a month (about 300 finds at roughly USD 0.03
  each). An admin can change it in Settings, and 0 turns AI find off for that company. The spend
  is checked before each call against the remaining budget, priced with the existing
  `SpendMeter` tariffs (`loop.ts:30-60`), and charged after. When the budget is used up, the
  button is hidden and a manual attempt says "AI search has used this month's budget for
  <company>." The response is a normal 200 with that sentence, not a 402.
- **Rate limits.** Each person gets 20 finds per 10 minutes and each company 300 per hour, through
  a spend-attempt function shaped like `staff_spend_attempt` (E23).
- **Caps.** Text 500 characters. Shortlist 80. Picks 5. Prompt 60k characters. 10 s per call.
- **Usage record.** One row per find: tenant, environment, company, person, surface, record type,
  the text's length and a salted digest (not the text), model, tokens, USD, shortlist size, picks
  kept and dropped, outcome, and time. This row is both the budget ledger and the audit trail.
  Both live in one migration (§5 door D2).
- **Cache.** A successful result is kept in memory for 5 minutes, keyed by (person, surface,
  text, release, policy version), so a reload does not pay twice. Errors are never cached.

### 4.5 No key, offline, refused

- **No key, or AI find not composed** (today only `LOCAL_DEMO` composes the assistant, E21): the
  button is not rendered, and the zero-result page says only "No records match." Availability is
  a cheap check that a key is present. It is decided when the page renders and never makes a
  model call.
- **Model error or timeout:** an inline line in the suggestion area reads "AI search did not
  answer. Try again", with a button. It is not cached.
- **Policy refusal on the shortlist** (the person cannot read the list): no model call is made,
  and nothing is shown.

### 4.6 How results look

A **"Suggestions"** block sits directly under the search controls. When the list is empty it
takes the empty table's place. It has a small sparkle and the label "Suggestions". Each suggestion
is the record's display label, linked to its record page. A *maybe* gets a quiet "Check" tag. The
reason is shown as plain, escaped text and never as a link. Rows already on the page are left out.
A small "Dismiss" (×) hides the block, and changing the text rebuilds it. Pickers show the same
block under their result list, and choosing a suggestion fills the picker as a normal option would.

## 5. Security

1. **No client-supplied scope.** The find body carries text and the surface only. Company comes
   from the workspace proof (E21), tenant and environment from the request view, and the query
   from the compiled surface binding. A forged `surfaceId` can only name a surface the gateway
   then authorizes or refuses.
2. **Prompt injection cannot widen scope.** The model has no tools. Its only effect is to choose
   numbers from a shortlist the server already authorized and holds. An injected "pick record
   X" can at worst reorder or relabel rows the person could already find, and the reason is
   inert text. The read step's terms only feed the authorized search, which treats them as
   literal text: the existing escaping, `module-runtime-interpreter.ts:10680`.
3. **Field policy.** Confidential and restricted fields are never sent (4.3) and are searched
   only with the field grant (2.3).
4. **Limits.** Rate limits and budget (4.4). The text cap keeps a request small. The endpoint keeps
   the panel's header check (E22) and host check (`assistant-endpoint.ts:91-95`).

## 6. Slices, tests, controls, doors

### 6.1 Slices (each user-observable; each ends with "Test it yourself")

1. **Every sensible field, normalised.** Canonical `search` key and profile derivation, rung 97,
   `nsm_search_key_v1` (query time, no index yet), tokens, ranking ranks 0-3, the field-grant gate,
   linked names, derived children, the Customize "Search" row, and `matchRecords` on the profile.
   *Test:* a customer with phone `+1 (555) 010-2030` is found by `5550102030`. An item `AB-123` is
   found by `ab 123`. An order is found by its customer's name when that column is hidden.
2. **Fast and forgiving.** Migration `pg_trgm` (door D1), per-field GIN indexes, the close-match
   tier, and the EXPLAIN test. *Test:* "Jonh Smtih" shows John Smith under "Close matches".
3. **AI find on lists.** Find endpoint, the three steps, button and auto-run, the budget, rate and
   usage migration (door D2), and the Settings budget line. *Test:* with the key file set,
   "the forklift we rented to Bob last week" on Rentals shows suggestions with reasons. Without a
   key, no button appears.
4. **Pickers and the shell box.** Workspace picker debounce plus AI, a searchable form relation
   picker, resolve fallback, and grouped shell results plus AI.

### 6.2 Tests

Unit: normalisation table (dash, space, dot, accents, ß, digits), tokeniser, code-like and skip
rules, profile derivation per field kind, cap ordering, the pick-schema filter.
Postgres: every tier, the field-grant drop, linked-name and child matches, company scope, rank
order, cursor stability, the 100k EXPLAIN test. Web: button visibility (key, budget, length), the
suggestions block, dismiss. Agent: a scripted `ModelAdapter` covers both steps, so no live model
runs in CI.

### 6.3 Expected-red controls (silent-harm claims only)

| # | Claim | Control (revert, then red) |
|---|---|---|
| C1 | A confidential field's value finds nothing for a viewer without its field grant | skip the grant check in the gateway |
| C2 | A company-B record never appears in company A's search, close matches or AI shortlist | drop the read-scope conjunction from the relation-target subquery |
| C3 | A pick outside the shortlist (n = 81, or a real id of another company) is never rendered | remove the shortlist filter |
| C4 | A linked name the viewer may not read never makes a row match | skip the target permission check for profile relations |
| C5 | No model call is made once the budget is used up | skip the budget check (the scripted model counts calls) |
| C6 | A field the profile excludes is not matched (E12, re-keyed) | add the excluded field to the predicate |

### 6.4 One-way doors (the owner's, with recommendations)

| # | Door | Recommendation |
|---|---|---|
| D1 | Migration: `CREATE EXTENSION pg_trgm` in every environment database. It lives in its own schema, with operators schema-qualified so the definer `search_path` rules of `0033` hold. | **Yes.** It ships with stock Postgres and every managed host, and it is the only way to index substring and typo matching. Make it required. |
| D2 | Migration: platform AI usage table (budget ledger and audit), company AI setting (budget, 0 = off), and an AI spend-attempt function. It survives a lineage reset. | **Yes**, in one migration. Store a digest of the text and never the text. Keep 13 months, then aggregate. |
| D3 | Canonical optional v6 key `fieldDefinition.search` (include or exclude), and `searchable` narrowed to mean include only. | **Yes.** It is additive and fits ADR-0047 §7. |
| D4 | Normalisation v1: what counts as the same text (case, accents, non-alphanumerics removed). | **Yes, as written.** Any later change is v2 plus a reindex. |
| D5 | Record text is sent to the model provider by default when a key is present. | **Default on, with a per-company off switch** (budget 0). Say so on the Settings line. |
| D6 | Default budget USD 10 per company per month. | Owner's number. Recommend 10. |

### 6.5 What rent_soft does that we should not copy

- **Creating the trigram extension only if it is available.** That gives two behaviours for one
  product. We require it (D1).
- **Per-list hand tuning** (equipment strips punctuation per word, work orders keep a trigger-built
  text). We have one derived profile and one normalising function.
- **A JavaScript fuzzy scorer over rows already fetched.** It is blind to rows outside the page and
  sits outside SQL scoping. We use `pg_trgm` in the same statement.
- **`ILIKE` over every column of the list row.** That includes money and dates and misses hidden
  fields. We search the profile instead.
- **Sending real record ids to the model.** We send shortlist numbers.
- **Hard-coded role gates by record kind.** Policy and the field grant decide.
- **A 402 when the budget is used up, the button after the table, and no way to clear
  suggestions.** We return a plain sentence, put the button in the search box, and add Dismiss.

## 7. Open questions for the owner (not stops)

1. The D6 budget number, and whether AI find is on by default (D5).
2. Whether "matched in: <field>" is wanted on rows (2.3 point 4). Recommended: yes, small and grey.
3. Filed, not built: a `CONCURRENTLY` index path for types above about 1M rows (3.5); full-text
   (tsvector) search of long notes beyond 500 characters.
