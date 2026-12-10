# LIST-SEARCH — one search block for every list, picker, search query and the shell box

Status: design note, **redesigned**, then **amended N1-N15** by the confirming read
[`../execution/reviews/LIST-SEARCH-design-confirm.md`](../execution/reviews/LIST-SEARCH-design-confirm.md)
(packet `LIST-SEARCH-0`; amendments are marked **N1**-**N15** in the text; answer table in
[`../execution/packets/LIST-SEARCH-0.md`](../execution/packets/LIST-SEARCH-0.md)). (cloud lane, 2026-12-06). First written against `origin/main`
`79fdcdac3` (`c0586fef6`). Redesign of §3 and of slices 1-2 and every amendment, on
`packet/LIST-SEARCH-DESIGN` at `414e75245`, answering the read
[`../execution/reviews/LIST-SEARCH-design-read.md`](../execution/reviews/LIST-SEARCH-design-read.md)
(R1, A1-A14). Design only: no product code, no migration written. Packet record:
[`../execution/packets/LIST-SEARCH-DESIGN.md`](../execution/packets/LIST-SEARCH-DESIGN.md).

**The owner's request (2026-12-06), unchanged.** A search on a list looks at every field that
makes sense for the record, as many as is reasonable. It forgives dashes, spaces and small typos.
If nothing comes up, an AI search runs on its own, and a small button starts it by hand. This works
the same for every kind of search (list pages, record pickers, search and resolve queries, the
shell box). Nobody tunes it per list. One generic derived block; plain sentences; no data from
another company; agent speed.

**Binding input this redesign follows and does not relitigate.**
[`../execution/debates/pr6-rls-index-access-verdict.md`](../execution/debates/pr6-rls-index-access-verdict.md)
(closed, :8-10): PostgreSQL will not use a non-leakproof predicate as an index condition on a
`FORCE ROW LEVEL SECURITY` table, so **no index of any shape serves a `LIKE` predicate** (:18-31).
`LEAKPROOF` marking is rejected (R5, :63-67). **Stored generated columns are the proven mechanism**
(R1, :35-40). Unanchored substring search is a bounded tenant-partition scan (R4, :57-61). The
reopen trigger for a search projection is partitions over about 10^6 rows that need sub-100 ms
substring search (:192-193). That is not met at 100k rows. The pinned-image probe C (trigram GIN
present, forced RLS, restricted role) showed a scan with the predicate as a filter
([`PR-6.md`](../execution/packets/PR-6.md):66-72). The same fact is current operating doctrine in
[`runtime-slos.md`](../operations/runtime-slos.md):22 and `learnings.md`:171-174.

**The answer in one paragraph.** The compiler derives a *search profile* per record type from its
definition (§2). Each record type gets **one stored search key**, `nsm_search_key`. It is a
generated `COLLATE "C"` text column that holds every profile field's normalised value, one marked
segment per field (§3.2). Search is a measured filter over that one stored column, with no index,
as the verdict requires. The row side is a plain stored column, so there is no per-row function
call. A query whose readable fields are only part of the key confirms each hit against its own
segments (§3.3). Typos are a second, measured filter with `pg_trgm` `word_similarity` over the same
column. It ships only if slice 0's measurement fits the budget (§3.5). A profile change rebuilds the
key once per type. Up to the repository's existing row ceiling that happens inside the activation.
Above it the new field stays *pending* and is honestly not searched until a maintenance window
(§3.6). AI find runs over a shortlist built by the surface's own authorized list query. It sends
only the fields that list shows, and its reason line is written by the server, never by the model
(§4).

## 1. What exists today (verified on `79fdcdac3`; corrections from the read marked)

| # | Fact | Evidence |
|---|---|---|
| E1 | A plain list surface reads `q` into `list.search` with `matchMode: 'substring'`. Search and resolve surfaces read `q` into `text`. | `apps/web/src/surface-runtime.ts:3666-3686` (`q` at **:3670** and **:3677**, corrected per A7b) |
| E2 | A declared list reads `q` into its state. Its form is rendered at `component-registry.ts:3840`. The plain list form is `renderListSearch`. | `apps/web/src/list-declaration.ts:132`; `apps/web/src/component-registry.ts:2370-2393`, `:3840` (not verified by the read) |
| E3 | `listSharedRecords` searches every *selected* column except dateTime, plus the label column of each relation shown. **Selection is today's read boundary for search** (A1). | `packages/postgres-provider/src/module-runtime-interpreter.ts:9673`, `:9735-9750` |
| E4 | An address is searched as all its parts joined. A text field with a stored folded column uses it. Otherwise the fold is computed per row at query time. | `module-runtime-interpreter.ts:10446-10474` |
| E5 | Child lines are searched only when the list declares `searchChildren` (at most 2), through an `EXISTS`. | `module-runtime-interpreter.ts:9510-9530`, `:9761-9786`; `packages/canonical-model/src/schemas.ts:2105` |
| E6 | Matching is `fold(col) LIKE '%' \|\| fold(q) \|\| '%'`, or prefix or exact. Only case is folded. | `module-runtime-interpreter.ts:10661-10700`; fold `module-storage-materializer.ts:4966-4978` |
| E7 | A `search` query (`matchRecords`) matches only selected columns whose `searchMapping` is `normalizedTextIndex`. That exists only when `searchable` is true (default false). | `module-runtime-interpreter.ts:10494-10530`; `packages/compiler/src/storage.ts:3521-3523`; `schemas.ts:669`; `constants.ts:237` |
| E8 | Stored folded columns are `GENERATED ALWAYS AS (fold(col)) STORED` `COLLATE "C"`, only for unique, `searchable` or resolve-key fields. Adding one to an existing table is an `addColumn` element executed in the approved attempt (an `ACCESS EXCLUSIVE` rewrite). | `storage.ts:832-858`; `module-storage-materializer.ts:1376-1384`, `:1636-1638`, `:6484-6495` |
| E9 | The fold function is created once by the materializer and refused on a different body. | `module-storage-materializer.ts:4924-4964` |
| E10 | No `pg_trgm`, no `unaccent`. The only extension is `btree_gist`. `pg_trgm` 1.6 is **available** on the pinned image, which is not the same as usable. | `db/migrations/0050_booking_commitments.sql:3`; `PR-6.md`:53-54 |
| E11 | Customize marks only the first field of a new type (and currency fields) `searchable`. It always writes classification `internal`. | `packages/customization/src/apply/record-type.ts:73-79`; `apply/field.ts:243`, `:257`, `:278`; `apply/field-definition.ts:58` |
| E12 | A conformance probe proves a non-`searchable` field is not matched by a search query. It appears to be emitted only for entities that have a search query. | `packages/compiler/src/projections.ts:3153-3225`; `release-verification-service.ts:1006-1015`, `:1788` |
| E13 | The compiler **refuses** any field classified `confidential` or `restricted` (`MODULE_CLASSIFICATION_UNSUPPORTED`). | `packages/compiler/src/conformance.ts:2522-2535`; `diagnostics.ts:73-77` |
| E14 | **Corrected (A3, A7c).** `reportColumnPermission(fieldId)` is a *report-column* grant. Its policy bindings exist only for fields in a report aggregate. It is not a field read grant. | `packages/canonical-model/src/declared-report.ts:352-354`; `serving-gateways.ts:999-1003` |
| E15 | **Corrected (A4, A7d).** A relation label or searched child must be a selected field of the target's list query. A denied one **throws** `SemanticQueryPolicyDeniedError`. A searched child's list query must have no company scope and no read model. | `packages/runtime/src/semantic-query-gateway.ts:2337-2385`, `:2505-2560` |
| E16 | **Corrected (A7a).** The list cursor is an offset plus a binding digest that includes `search`. It has no sort key. | `packages/runtime/src/list-behavior/cursor.ts:64-81`, `:90-119` |
| E17 | Workspace pickers search through the list path. A form relation picker loads one unsearched page and refuses when there is more. | `apps/web/src/workspace-entry.ts:243-288`; `surface-runtime.ts:3918-3976`, `:4029-4036` |
| E18 | The shell box is the launcher scan: it opens the first exact resolve hit. Its coverage is the launcher's declared scan targets. | `surface-runtime.ts:4962-4979`; `schemas.ts:2150-2213` |
| E19 | AI path: `anthropicModel`, `ModelAdapter` (`system, tools, conversation, signal, onText, maxOutputTokens`: **no structured output**, A7g), `SONNET_MODEL` at USD 2 / 10 per million tokens in / out. | `packages/operations-agent/src/anthropic-model.ts:14-23`; `model.ts:47-63` |
| E20 | Spend is metered in memory per conversation. No persisted AI usage or budget exists. | `operations-agent/src/loop.ts:30-60` |
| E21 | The assistant endpoint is composed **only under `LOCAL_DEMO`** and checks loopback Host values (A11 D8). The page names a company and the server proves it against the person's eligibility. | `apps/api/src/composition-root.ts:231-247`; `assistant-endpoint.ts:976-993`; `surface-runtime.ts:5444-5448`, `:5487-5502` |
| E22 | The panel posts to `/?assistant=<action>` with header `x-northstar-assistant`. | `apps/web/src/assistant-panel.ts:114-118` |
| E23 | Atomic attempt accounting is `platform.staff_spend_attempt(t, e, bucket, allowance)`. | `db/migrations/0049_staff_login_creation.sql:3-17` |
| E24 | **New.** Locking DDL on an existing table runs in the approved attempt only under a row ceiling: `module_table_exceeds(table, ceiling)`, default 10,000 rows, counted across **all tenants** of the pooled table. Above it the element waits for the online family, which is not built yet. | `module-storage-materializer.ts:240-249`, `:3005-3034`; `report-index-build.ts:7-35`; `db/migrations/0061_date_time_window_probe.sql:8` |
| E25 | **New.** The repository's own generated-column rehearsal measured a queued writer blocked **1,318 ms at 10,000 rows** and **3,503 ms at 25,000 rows**. The promotion trigger is **2,000 ms** of writer blocking, after which an online strategy or an explicit window is required. | `docs/operations/runtime-slos.md:196-213` |

## 2. Which fields are searched — the search profile (stands, with A1, A3, A4, A8 folded)

### 2.1 The default, derived from the definition

The compiler derives one **search profile** per record type and writes it into every active
`list`, `search` and `resolve` query on that type (as `query.search`):

| Field kind | Default | Matched as |
|---|---|---|
| Display field (the first field) | searched, rank boost | its key segment |
| Text field with a business key or resolve `identifier` key | searched, rank boost ("identifier") | its key segment, plus exact-compact rank |
| Other text (names, phone, email, serials, references, notes) | searched | its key segment, first 500 characters |
| Address | searched | all parts joined into one segment |
| Integer (unit number, sequence) | searched | its digits as a segment |
| Enum | searched by **label** | text matched against option labels in memory, then `col IN (option ids)`. Not in the key. |
| To-one relation | the target's display field | `fk IN (…)` over the target's own key, A4 |
| Parent-scoped child type | its display and identifier fields | semi-join over the child's own key, A4 |
| Money, decimal, quantity, date, time, dateTime, boolean | **not searched** | filters. **Behaviour change** from today, door D10 (A7i) |
| Classification `confidential` or `restricted` | **never searched in v1** | A3, §2.3 |
| Retired fields, files, computed figures, internal JSON | not searched | — |

**Caps** (compiler constants, not per-list settings): **12 own fields, 4 relations, 2 child
types**. **Order when cut (A8e):** display field, identifiers, **fields added in Customize**, then
first-party fields by `orderKey`. A business's own fields are never the first cut. The Customize
"Search" row names any field that was cut ("Not searched: the 12-field limit is reached").

**Coverage, stated plainly (A14).** Every surface whose query is on a record type gets that type's
profile. The shell box covers exactly the launcher's declared scan targets (E18), not every type.

### 2.2 `searchable`, the new `search` key, and precedence (A8b)

- **Decision S1 (door D3).** One optional v6 key on `fieldDefinition`: `search: 'include' | 'exclude'`.
- **Precedence:** an explicit `search` wins. With no `search`, `searchable: true` means `include`.
  With no `search` and `searchable` false or absent, the derived default applies. `searchable` can
  no longer exclude a field.
- `searchable` keeps its storage meaning: it still produces the per-field folded column and its
  `foldedAccess` btree (E8, `runtime-slos.md`:23), which serve resolve and prefix typeahead. The
  search key is a separate stored column (§3).
- The E12 probe is re-keyed to the **effective** profile and **extended to list queries** (A10),
  so most profile fields, which sit on list-only types, are proven too. The probe must not stay
  green just because those types have no search query.
- **Reader rung `SEARCH_PROFILE_QUERY_READER`, provisionally 97 (reserved)**, renumbered at merge
  by `scripts/renumber-rungs.mjs`.

### 2.3 Read policy holds inside the search

1. **Own fields: only what the invoked query may read (A1).** Until door **D7** is ruled, a query
   searches only the profile fields **it selects**. That is today's boundary (E3, E7, E15), and
   it closes the hidden-field oracle: typing three characters at a time cannot read out a field
   the list does not show. If D7 is ruled *yes*, a **staff** list query also searches the
   public/internal profile fields it does not show. A **party-facing** query always searches selected fields only
   (N7). The earlier citation (`semantic-query-gateway.ts:886-910`) is a local flag in one
   open-item report path (`authorizeOpenItemDetail`, `:864-897`), **not** a property of a list
   query. Slice 1 names the compiled attribute that marks a query as party-facing (or adds one),
   and **an absent attribute defaults to "selected fields only"**. **Control C7:** a field
   outside the query's readable set changes neither the result set, nor the rank, nor any count.
2. **Confidential and restricted fields are never searched in v1 (A3).** They cannot compile today
   (E13). The derivation drops them anyway, and Customize refuses `search: 'include'` on them. A
   real per-field read grant is its own packet, next to the work `diagnostics.ts:75` names. The
   report-column grant (E14) is **not** reused.
3. **Linked names and child lines (A4).** A relation or child is derived only when **exactly one**
   eligible target list query exists under today's rules (`semantic-query-gateway.ts:2343-2350`,
   `:2514-2523`). Today a refusal throws. **Deliberate change:** if the viewer is refused that
   target query, the relation or child is *left out* of the search, and the list still answers.
   That change has its own control, C4. Inside every `fk IN (…)` and child semi-join, the
   **target query's own filter predicate and its company scope** are applied, not only the tenant
   predicate. Today's rule that a searched child must have no company scope and no read model
   stays. A company-scoped child type is simply not derived, so it can never throw or cross
   companies.
4. **"Matched in"** may name only a field the row shows. **Control C15** (N15): a hidden-field
   match names no field in the reason line.
5. **Company and tenant:** the existing read scope on the source (`module-runtime-interpreter.ts:9729-9735`)
   and on every child (`:9764`), plus point 3 for relation targets. Forced RLS backs tenant
   isolation by itself. **Company isolation inside a tenant is not backed by RLS**, so C2 tests it
   at every site (§6.3).

### 2.4 How a business changes it

Customize shows a **"Search"** row with one plain sentence per type ("Customers are found by Name,
Customer number, Phone, City and Notes"). Each field has a switch. It is a normal patch: drafted,
shown as a diff, approved, activated, and rolled back like any field change. A switched-on field
whose stored key is still pending (§3.6) reads: "Search by Serial number starts after the next
maintenance window." The assistant's Customize handoff can draft the same patch.

## 3. Matching and storage — REDESIGNED (R1)

### 3.1 What the verdict leaves us

| Shape | Under forced RLS | Measured (verdict, 500k-row partition, runtime role) |
|---|---|---|
| Per-row `fold(col) LIKE …` (today for unstored columns) | scan, function per row | 1,005 ms (20-match exit); 4,472 ms for equality |
| **Stored column `LIKE '%…%'`** | scan, plain `~~` filter | **123 ms** (20-match exit), **188 ms** (zero matches, full partition) |
| Trigram GIN on any expression | **not used** (probe C) | — |
| Stored C-collated column, range quals | index condition | 0.31 ms (prefix only, R3) |

So the decision is not *which index*. It is **what stored column the filter reads, and what it
costs to change**. At 100k rows, the 188 ms zero-match figure scales to about **38 ms per scan
for one name-length stored column**, before key length and token count (§3.7 measures the rest).

### 3.2 Decision S2 (door D9): one stored search key per record type, segmented by field

```
nsm_search_key text COLLATE "C"
  GENERATED ALWAYS AS (
      CASE WHEN nullif(v_a,'') IS NOT NULL THEN U+001E || tag_a || U+001F || v_a ELSE '' END
   || CASE WHEN nullif(v_b,'') IS NOT NULL THEN U+001E || tag_b || U+001F || v_b ELSE '' END
   || … || U+001E
  ) STORED          -- v_x = nsm_search_key_v1(left(col_x, 500)); terms ordered by physical column name
```

- **Segment identity (N1: no slot numbers).** A storage target belongs to one release of one
  tenant, but the table is shared by all tenants (physical name is a hash of the entity id only,
  `storage.ts:766`; the expected shape is the merge of every tenant's live roots,
  `module-storage-materializer.ts:5472-5514`). Numbered slots handed out per lineage would collide
  (tenant A's "Gate code" and tenant B's "Loyalty tier" both slot 13; `mergeCompatibleEntity`
  refuses it as `LIVE_SET_SHAPE_CONFLICT`, `:5568-5584`). So **a segment's tag is derived from the
  field's physical column name**, which is already a tenant-independent hash (`storage.ts:3161-3178`),
  encoded in private-use code points (`U+E000-F8FF`) so no query token can match it. The table's
  layout is then a plain **set union of segments ordered by physical column name**, like
  `mergeColumns` (`:5621-5700`), and the materializer states that merge rule. A fresh-tenant replay
  reaches the same layout whatever order other tenants activated in. **Control C13:** two tenants
  each add a different field to the same type, both activate, and each finds only its own value.
  Normalisation strips the private-use range from every value and every query text (§3.4), so a
  token can never match a tag. Tokens and compact text contain no `U+001E`/`U+001F`, so **a
  substring match can never span two segments**.
- **Empty segments are not emitted (N2).** A segment is written only when its value is not null
  and not empty (`CASE WHEN … THEN tag || value ELSE '' END`). Otherwise every row of every tenant
  would carry every other tenant's empty segments for ever (about 5 bytes each; 800 foreign fields
  is about 4 kB on every row, past the 2 kB TOAST line, and an 800-term expression). Slice 0 adds a
  foreign-slot variant of M1/M2 (§3.7) so this is measured, not assumed.
- **Layout = the union over live roots (A8c, N1).** The shared table carries one layout for every
  tenant. A tenant's exclusion or narrower selection never shrinks storage. It changes only that
  tenant's compiled predicate (§3.3). A rolled-back field keeps its segment. Its tenant's predicate
  no longer reads it.
- **Why one key and not one per field.** The rewrite count is the same either way. Several
  `ADD COLUMN … STORED` in one `ALTER TABLE` is one rewrite, so per-field keys emitted together
  would also cost one rewrite per profile change. **The scan cost is what differs.** Per-field keys
  cost *fields × tokens* operator calls per row (12 × 3 = 36). One key costs *tokens* calls per row
  (3). One key also means one generated column per type in the catalog, one drift probe and one
  catalog expression to pin (verdict E4, :166-169).
- **What it costs in space.** Typical keys are 100-300 bytes, which is 10-30 MB per 100k rows of a
  type. Keys over 2 kB (long notes) are TOASTed and are slower to scan. The 500-character
  per-field cut bounds that.
- Today's per-field folded columns (E8) stay for resolve, uniqueness and prefix typeahead. The key
  does not replace them. **`matchRecords` reads the key**, so a `search` query sees what a list
  sees (A8d), and no per-field stored column is added for it.

### 3.3 The predicate, in two shapes

*Wording note (N1): where this note still says "slot", read "segment" (identified by a tag derived from the physical column name, never a number).*

Let *R* be the segments the invoked query may read: the tenant's compiled profile ∩ the query's
readable fields (§2.3.1) ∩ the segments built in storage (§3.6).

- **Which shape (N4).** K versus S is decided from a **table-level record of the physical
  layout**, written in the same transaction as the rebuild and read per request, never from the
  tenant's own release. Another tenant's activation changes the shared layout without touching this
  tenant's release, so a release-derived "layout = my profile" goes stale: tenant B switches on a
  first-party "Internal remarks" that tenant A leaves out, and A's clerk would match on it. If that
  record is not available to the request, use S. **Control C14:** tenant B grows the layout after
  tenant A's release is active; A's search for a value that exists only in the new segment of an A
  row returns nothing.
- **Whole key (K):** when *R* equals the stored layout, read from that record. Each token is one filter,
  `t.nsm_search_key LIKE '%' || $tok || '%' ESCAPE '!'`. Tokens are ANDed. The compact text is ORed
  in the same way. That is the shipped stored-column shape (`runtime-slos.md`:22), and the escaping
  is unchanged.
- **Restricted (S):** otherwise, which means a narrower selection, a tenant exclusion, another
  tenant's custom slots, or a pending slot. Each token is
  `t.nsm_search_key LIKE '%'||$tok||'%' AND t.nsm_search_key ~ $slot_pattern`, with
  `$slot_pattern = U+001E [R's segment tags] U+001F [^U+001E]* <tok>`. The cheap `LIKE` stays
  first: equal-cost quals keep their written order, so the regex runs only on rows that already
  contain the token somewhere. **Timing (N8):** S's time grows with the number of rows whose
  *unreadable* segment contains the text, so a very slow count can leak that many rows exist.
  One row is not measurable, ten thousand might be. This is accepted and stated, and slice 0
  measures the regex alone (§3.7) so the size of the effect is known. Tokens are letters and digits only (§3.4), so they carry no regex
  metacharacters. **Control C6/C7:** S with a value present only in an unreadable slot returns
  nothing. Reverting S to K turns it red.
- **Matching rule, unchanged from the first design:** the compact text is a substring of a readable
  segment, **or** every token of 2+ characters is a substring of some readable segment. Tokens may
  sit in different fields: "john smith" finds first name John and last name Smith. Text that
  normalises to nothing (`---`) matches nothing and says "Type letters or digits to search."
- **R governs every tier (N14).** Rank 0 and 1 (§3.8), the 1-2 character prefix tier, the
  close-match tier and the enum-label match all use *R* only. An enum field the list does not
  select is not matched by label either: typing "over" must not surface overdue rows on a list that
  does not show Status. **Control C7** gains one revert for an unselected enum (§6.3).
- **Short text (1-2 characters):** a segment-prefix match on the display and identifier segments
  only (`U+001E <tag> U+001F <text>` as a `LIKE` prefix inside the key). It is the same single scan.
- **Linked names (N13): always shape S.** `fk IN (SELECT id FROM target WHERE <S over target.nsm_search_key> AND <target query filter> AND <company scope>)`,
  where the target's readable set is exactly the fields of §2.1 rows "To-one relation" and
  "child" that the **target's own list query selects** (display and identifier). K is the whole
  key and would let a clerk typing into Orders find orders by the customer's notes, phone or tax
  number, a character-by-character read of fields neither list shows (the A1 oracle through the
  link). **Control C7** gains a revert: a value present only in another field of the target matches
  no source row.
  **Children:** the same shape (always S) as a semi-join on the child's parent relation column.
- **Read-model lists (open point).** A list query may carry a read model (`semantic-query-gateway.ts:906`,
  `:2520`; `module-runtime-interpreter.ts:1193`, `:1294`). The note had not said where the key lives
  for it. Stated now: search over a read-model list **does not use the key** in v1. It keeps
  today's behaviour on the read model's own columns, and slice 1 adds a test that names which
  lists those are. A searched child must still have no read model (E15).
- **Page and count in one scan.** The key filter is a full-partition scan, so a separate count
  statement doubles the cost. The list statement returns `count(*) OVER ()` with the page. This
  changes `listSharedRecords` and is measured in slice 0.

### 3.4 Normalisation `nsm_search_key_v1` (door D4, pinned per A12)

`north_star_module.nsm_search_key_v1(value text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog`.
It is created once by the materializer and refused on a different body (E9, learnings :174). Its
source is pinned verbatim in the materializer:

1. `nsm_unicode_case_fold_v1(value)` (the existing fixed table).
2. Accents: one fixed `translate` table over Latin-1 Supplement and Latin Extended-A letters to
   their base letters (é→e, ø→o, å→a). `ß` is already `ss`.
3. Removal by **explicit code-point ranges** with `regexp_replace(x COLLATE "C", '[…]', '', 'g')`.
   No character classes are used, so the result does not depend on collation or OS. Removed (a regex pattern cannot contain U+0000, so the first range starts at U+0001; N-wording):
   U+0001-002F, U+003A-0040, U+005B-0060, U+007B-00BF, U+00D7, U+00F7, U+2000-206F, U+2E00-2E7F,
   U+3000-303F, U+E000-F8FF (private use, which reserves the slot markers), U+FE10-FE6F,
   U+FF00-FF0F, U+FF1A-FF20, U+FF3B-FF40, U+FF5B-FF65.
4. **Everything else is kept**, including letters and digits in every script, so Greek, Cyrillic
   and CJK names are findable. Digits in other scripts are kept as they are and not mapped to ASCII.
   An empty result is an empty segment, and an empty segment matches nothing.

`AB-123`, `ab 123`, `Ab.123` → `ab123`. `Müller-Schmidt` → `mullerschmidt`. A future change to what
counts as equal is `nsm_search_key_v2`, a new column definition and an accounted rewrite. It is
never an edit of v1 (verdict E4, :169).

### 3.5 Typos: `word_similarity` as a measured filter (S3, door D1 re-argued per A12)

- **Where:** a second statement, run only when the exact tiers return **fewer than 5 rows** on the
  first page. Its rows appear under a quiet "Close matches" divider and are never paged.
- **Shape:** per token of 3+ characters:
  `<prefilter> AND word_similarity($tok, t.nsm_search_key) >= $θ`, and for shape S additionally
  `AND word_similarity($tok, nsm_search_key_slots_v1(t.nsm_search_key, $R)) >= $θ`.
  `nsm_search_key_slots_v1` keeps only the readable segments. It is a materializer-created,
  create-once SQL function, evaluated only on rows that already passed. Same company predicate,
  read scope, archive predicate and filters as the exact tier. No index is expected or claimed.
- **Locale and trigram set (N9).** `pg_trgm` decides what a word character is from the
  **database locale** (`datctype`), not from the column's `COLLATE "C"`. Under a C-ctype database
  every non-ASCII letter is a separator, so Greek, Cyrillic and accented names get no typo
  tolerance, and under libc or ICU it can change with an OS upgrade (the A12 hazard again). M4
  therefore records `datctype` and includes non-Latin typos in the recall set. The prefilter's
  trigram set (interior 3-grams plus one start 2-gram) is **not** `pg_trgm`'s (which pads word
  starts and ends), so M4 must **assert that prefilter-on and prefilter-off return the same rows**
  on the recall set, for 3-4 character tokens too, not only time them.
- **Prefilter (a necessary condition, cheap):** the row must share at least one trigram with the
  token. That is a `LIKE` OR-chain of the token's interior 3-grams plus its segment-start 2-gram
  (`U+001F jo`). A row with no shared trigram cannot reach any θ > 0, so recall is unchanged.
- **Threshold θ is set by slice 0 on a recall set, not asserted here.** 0.5 is the starting point.
  The key is space-free, and a transposed 4-letter word scores low: `jonh` against `johnsmith`
  shares 2 of 5 trigrams, so it scores 0.4. The recall set must include such cases, and the note
  will state which typos are caught.
- **`pg_trgm` is needed for the fuzzy function only**, not for any index (R1). It is available on
  the pinned image at 1.6 (`PR-6.md`:53-54). Availability is not usability: what makes it usable
  is the slice-0 measurement below. Its control file marks it `trusted` since PostgreSQL 13. Slice 0
  checks that with `SELECT trusted FROM pg_available_extension_versions WHERE name = 'pg_trgm'` on
  the pinned image. Managed-host availability is otherwise unchecked (A9).
- **Budget:** fuzzy statement p95 **≤ 150 ms** at 100k rows (§3.7).
- **If it misses**, in this order. (1) Tighten the prefilter to two shared trigrams for tokens of
  6+ characters. (2) If p95 is still above 150 ms but below 600 ms, ship fuzzy with
  `SET LOCAL statement_timeout = '150ms'` on that statement. An expired pass shows the "Ask AI"
  line instead of close matches. That is a stated, logged non-determinism, kept only as a **logged fallback**: the same search
  would sometimes show close matches and sometimes not, and would push people to the paid path under
  load, so each expiry is counted in the usage record (N9). (3) If p95 is 600 ms or
  more, **fuzzy does not ship**: D1 becomes *no*, no extension is installed, and typos are handled
  only by AI find (its read step corrects "Jonh" to "John" before the exact shortlist). The owner's
  "forgiving of typos" then holds only where AI find is available, and the note says so.

### 3.6 How a profile change is applied (A7e, A7f, A7j, A8a, A8g)

**What changes physically.** Adding a slot changes the generated expression. PostgreSQL cannot
alter a generated expression in place, so the materializer emits one statement per table:
`ALTER TABLE … DROP COLUMN nsm_search_key, ADD COLUMN nsm_search_key … GENERATED ALWAYS AS (…) STORED`.
That is **one full rewrite under `ACCESS EXCLUSIVE`**, and the table is shared, so **every
tenant's reads and writes to that type stop** for its duration (verdict S1, :135-139), and for the
whole rewrite every other tenant's `prepare` and `executeApprovedAttempt` fails
`MIGRATION_LOCK_TIMEOUT` platform-wide (`runtime-slos.md`:222-237). The outage is wider than a
write stop. **Column budget (N6):** PostgreSQL never reuses a dropped column's number and caps a
table at 1,600 including dropped ones, so each rebuild burns one. The pinned image is 16.14, which
has no `ALTER COLUMN … SET EXPRESSION` (that arrived in 17). After roughly 1,500 rebuilds of a
shared table the next `ALTER` fails for every tenant and only a full table recreate fixes it.
Therefore: pending rebuilds are **batched** (one per table per window), the materializer keeps a
**rebuild counter and an alarm** well below 1,600 (the number is set from M5's `attnum` reading),
and the move to `SET EXPRESSION` is filed for the next major upgrade. Slice 0's M5 confirms the
single-statement `DROP COLUMN x, ADD COLUMN x` is accepted and records `attnum`. Removing a field from a profile
changes no storage (§3.2). This would be the materializer's first `DROP` (A7e: it has none today).
It drops only the derived key column, in the same statement that re-adds it. It never drops
business data.

**The cost, from this repository's own numbers:**

| Shared-table rows (all tenants) | Verdict rate (12 s / 599k ≈ 20 µs/row) | Rehearsal rate (`runtime-slos.md`:204-205, ≈ 130-140 µs/row, 256 MiB container) |
|---:|---:|---:|
| 10,000 | 0.2 s | **1.3 s** (measured) |
| 25,000 | 0.5 s | **3.5 s** (measured) |
| 100,000 | 2 s | ~14 s |
| 1,000,000 | 20 s | ~2.3 min |

**Safe path, which is what the repository already does (E24, E25):**

1. **Pre-tenant (now):** a refused or rewriting transition is a re-baseline (ADR-0066). Slice 1's
   environments are reset. Nothing is backfilled.
2. **Up to the ceiling:** the key rebuild is a transition element `rebuildSearchKey`, classified
   like E8's folded `addColumn` (`deferredOnlineFamily`, executed in the approved attempt). **It
   needs a new guard.** Today the folded `addColumn` has no ceiling guard (`:1376-1384`), and the two
   existing guards *refuse* the attempt above the ceiling (`:3029-3034` throws
   `DATE_TIME_WINDOW_CEILING_EXCEEDED`; `:1436-1441` throws `REPORT_INDEX_UNAVAILABLE`).
   "Activation succeeds and the element stays pending" has no precedent, so slice 1 builds that
   outcome and tests it. The probe is `module_table_exceeds` (pooled count, `LOCK … IN SHARE MODE`
   first). **The ceiling is set by M5 (N5), not borrowed.** The 1.3 s at 10,000 rows was one fold of
   one column; the key is up to 12 fields through fold, translate and `regexp_replace` in a
   non-inlined function. So the `rebuildSearchKey` ceiling is **the largest row count M5 measured
   under the 2,000 ms trigger with a 12-field key, and may only be lower than 10,000**.
3. **Above the ceiling:** the activation **succeeds** and the storage element stays *pending*. The
   compiled predicate reads only segments built in storage (*R* in §3.3), so a pending field is
   **not searched, never mis-matched**, and Customize says so (§2.4).
   **Who applies it (N3).** Almost every Customize field add in a real fleet lands above a pooled
   10,000-row ceiling (100 tenants of 100 customers is already over), so "pending" must not mean
   "never". **Slice 1 builds the window executor**: an operator command (`apply-pending-search-keys`)
   that takes the table's pending elements together, runs one rewrite per table inside the window,
   writes the layout record of §3.3 and a receipt, and reports the rebuild counter (N6). If slice 1
   is not given that executor, the note says plainly that slice 1 is **pre-tenant only**.
   **What a pending field does meanwhile (door D9, owner's choice, both prices stated):** (a) *not
   searched* (the note's choice): a regression against today, where a field the list shows is
   searched at once (`module-runtime-interpreter.ts:10466-10474`); or (b) *searched with today's
   per-row predicate on that one column*: today's behaviour, but the shape the verdict measured at
   1,005 ms per 500k rows (about 200 ms at 100k), and it needs an exception to the "no row-side
   function call" guard (§3.7). The recommendation stays (a) until the owner rules.
   **Catalog rule for a pending rebuild.** The catalog check pins the exact expression, but a
   pending table deliberately does not match the tenant's target. `verifyCatalogOnClient` (`:413-434`)
   therefore pins the **last applied** expression for that table, taken from the layout record, and
   a pending element is outside the allowed-missing set (`:6477-6510`, which covers only objects that
   do not exist yet, not a column that exists with an older expression). Slice 1 states and tests
   this rule.
4. **Filed, not built: the online family for search keys.** That is an ordinary nullable column
   (catalog-only `ADD COLUMN`), a materializer-owned `BEFORE INSERT OR UPDATE` trigger, and a
   background batched fill. It is rejected for v1 for three reasons. (a) Immutable fact and receipt
   tables reject `UPDATE` through their custody triggers (`module-storage-materializer.ts:1587`,
   `:2681-2682`, `:3726`), so a fill would need a hole in the posting kernel. (b) The materializer
   sees zero rows under forced RLS (learnings :168), so the fill must run per tenant as the runtime
   role. (c) It is a second maintenance mechanism and a second source of key truth. It becomes
   worth building when maintenance windows for a shared table become unacceptable.

**Planner and replay (A8a, A8f, A8g).** Profile membership does **not** enter any column
fingerprint. The layout is its own storage-target element. It only grows, slot by slot, in lineage
order, so the planner sees "layout grew" (`rebuildSearchKey`) or "unchanged", and never a shrink
(no retype refusal, `storage.ts:2349-2357`). Rollback leaves the slot in place. A fresh-tenant
full replay applies the same lineage, so it reaches the same layout as an upgraded tenant. Slice 1
adds that case to `test/postgres/fresh-tenant-full-replay-schema.snapshot.json`. Slice 1
**re-baselines** first-party release roots and conformance scenarios, because every first-party
query's projection gains `search`. Catalog conformance pins `attgenerated = 's'` and the exact
expression. A drift probe asserts `count(*) WHERE nsm_search_key IS DISTINCT FROM <expression> = 0`,
run **as the runtime role with a nonzero visible-row assertion** (verdict E4, learnings :168).

### 3.7 Measurement plan (slice 0) and budget

All measurements run **as `north_star_module_runtime` under forced RLS** with a **nonzero
visible-row assertion**, on the pinned image, in the evidence workflow (not every CI run). The
shape is the verdict's: 100 tenants, one with **100,000** rows of the type and 99 with 1,000.
Keys are realistic, with a median of about 150 bytes and 5% long notes cut at 500 characters per
field.

| # | Statement | Budget (p95) |
|---|---|---|
| M1 | K, 1 / 2 / 3 tokens, page + `count(*) OVER ()` in one scan, zero-match and 20-match | **≤ 150 ms** |
| M2 | S, same tokens, with *R* = half the slots | ≤ 150 ms |
| M3 | M1 + 2 relations (target partition 100k) + 1 child type (partition 300k) | ≤ 300 ms, recorded |
| M4 | Fuzzy statement, prefilter on and off, θ ∈ {0.4, 0.5}, plus recall and precision on a fixed typo set | ≤ 150 ms |
| M5 | Key rebuild on the populated table: queued-writer **and queued-reader** blocking window at 10k and 25k, a **12-field** key, `attnum` after the rebuild, the single-statement `DROP COLUMN, ADD COLUMN` accepted (N5, N6) | recorded against the 2,000 ms trigger; sets the `rebuildSearchKey` ceiling |

**Variants added by the confirming read (N2, N5, N6, N8, N9).** *Foreign-slot variant (N2):* M1/M2
repeated on a table whose key also carries 200 other tenants' segments (empty for these rows, and
filled for some rows), to show empty segments cost nothing. *Rebuild (N5, N6):* the 12-field
rebuild with reader blocking, the platform-wide materializer lock effect, and `attnum`. *Locale and
prefilter (N9):* `datctype` and the prefilter-on versus prefilter-off result equality. *Regex-only
S (N8):* the S regex alone, timed over rows whose unreadable segment holds the token.

**Vacuity guards** (learnings :165-169, :176-178), each with a recorded red. The probe refuses if
the role is the table owner or a superuser, if `relforcerowsecurity` is false, or if zero rows are
visible. It asserts from `EXPLAIN (ANALYZE, FORMAT JSON)` that the key filter reads the stored
column and that **no `nsm_search_key_v1` call appears on the row side**. The probe does not assert
an index. None is claimed.

**If M1 misses 150 ms:** cut long-text fields to 200 characters in the key, then re-measure. If it
still misses, that is a product-visible consequence (STOP list (d)), so slice 1 stops and the owner
decides. It does not meet the verdict's reopen trigger (10^6 rows), so a search projection is not
the answer. **If M3 misses:** the relation cap drops from 4 to 1. **If M2 misses** while M1 passes,
door D7 *yes* moves most staff lists onto K. **M4** follows §3.5.

### 3.8 Ranking and paging (A7a corrected)

With search text and no person-picked sort, rows are ordered by rank, then by the list's default
sort. Ranks: 0 exact (compact equals a display or identifier segment), 1 prefix of one, 2 compact
substring of a readable segment, 3 all tokens across segments. Close matches are a separate block
(§3.5). Paging is **offset paging over a deterministic rank order**: the cursor is an offset plus
the binding digest, which already includes `search` (E16). It has no sort key. A person-picked sort
wins, and the rank then only filters.

### 3.9 One engine for every kind of search (A13 resolve rule)

| Search | After |
|---|---|
| List page, declared list | profile + key + ranks. `matchMode: 'substring'` now means "the search block". |
| Workspace picker | the same, 250 ms debounce |
| Form relation picker | a search box over the same list path when there is more than one page (slice 4) |
| `search` query (`matchRecords`) | the key (A8d) |
| `resolve` query | exact identifier first, unchanged. With no exact hit it may return up to 5 **candidates** in a new field. **A candidate is never auto-accepted.** Only an exact identifier match opens a record or binds a value, for the shell, imports and the agent alike. Callers that read only the exact result see no change. Control C12. **N11:** `operations-agent/src/session.ts:1098-1108` already runs the list with `search = text` when resolve finds nothing and reports `'exact'` when exactly one row returns. After slice 1 that match spans fields, linked names and child lines, so that fallback reports `'exact'` **only for rank 0 on an identifier or display segment**, else `'ambiguous'` (added to C12). Candidates obey the resolve query's own readable set and are never returned on a party-facing query. |
| Shell box | an exact scan hit still opens directly. Otherwise grouped results (up to 5 per scan target) appear, and AI find joins in slice 4 |
| Agent list reads | the same engine through the gateway |

## 4. AI find (stands, with A2, A5, A5b, A5c, A6, A7g, A7h, A14 folded)

### 4.1 When it runs (A14)

- **Automatically**, once, when the first page of a list or picker search returns **zero rows**
  (counting close matches), paced by the automatic allowance (§4.4). It is skipped when the text is
  under 3 characters, or has no letter and no digit. It is also skipped when the text **looks like
  an identifier of this type**: a single token containing a digit, on a type that has at least one
  identifier field. That rule comes from the type's own identifier fields, not from one numbering
  style, so `2026/00123-A` and an all-digit serial are both treated as identifier lookups. The miss
  then reads "No <type> with number <text>", and the button stays.
- **By hand:** a small sparkle button *inside* the search box, labelled "Ask AI", shown whenever
  AI find is available and the text has 3+ characters. **Automatic spending never hides it** (A5).
- Server-rendered lists run AI find once after load. Pickers run it 600 ms after typing stops.
  Changing the text cancels the run (`AbortSignal`, `model.ts:55`).

### 4.2 Three steps, one endpoint (A5c, A6, A7g, A7h)

`POST /?assistant=find`, body `{surfaceId, page, text}`. **The client names a company through the
page string; the server proves it** against the person's eligibility (E21, A6). A page naming a
company the person is not eligible for, or a page that settles on no company, gets **no find and no
model call** (controls C11). Tenant and environment come from the request view. The query comes
from the compiled surface binding.

1. **Read** (model call 1). Input: the text (500 characters max), today's date in the business
   calendar, the type's label, and the **labels of the fields the list shows**. Output, checked
   against a schema: `{names[], places[], numbers[], words[], dateFrom?, dateTo?}`, each entry at
   most 60 characters. **At most 12 terms in total** (A5). No tools. Structured output is **new
   adapter work**: `ModelAdapter.next` gains an optional output schema (E19, A7g).
2. **Shortlist** (no model). At most **3** `queryGateway.invoke` calls on the surface's own list
   query, one per term group, each in an internal any-term mode over the same key predicate (§3.3).
   That is at most 3 partition scans per find, inside the §3.7 budget each. `dateFrom`/`dateTo`
   apply **only** if the surface exposes a declared date filter, and are dropped otherwise (A7h).
   Numbers are matched as text against identifier and integer segments, never as amounts. At most
   **80** rows are kept.
3. **Pick** (model call 2). Candidates are numbered `1..80`. **Each line holds only the columns the
   list returned for that row** (A5c, `module-runtime-interpreter.ts:9688-9700`): no second read,
   no unselected value. That holds even under D7 *yes*, because D7 is about matching, not sending.
   Values are capped at 120 characters, lines at 600, the prompt at 60k characters. Output: up to
   **5** `{n, fit: 'match'|'maybe', fields: [indices into that row's shown columns]}`. There is
   **no free-text reason field** (A2). The server drops any `n` not on the shortlist it holds,
   duplicates, and any row that policy removed between steps, then maps the rest to record ids.

Both calls use `SONNET_MODEL`, effort `low`, a cached system prompt and no thinking replay. Targets:
median under 3 s, p95 under 6 s, 10 s timeout. `NORTH_STAR_FIND_MODEL` (new) overrides the model.
`NORTH_STAR_AGENT_MODEL` is not reused.

### 4.3 What the model sees

Only: the person's text, the date, the type's label, the shown fields' labels, and the shown values
of up to 80 shortlisted rows. **Never:** record ids, rows of another company, unselected fields,
confidential or restricted fields, money, the person's name, or the tenant or company name.
**Control C9** asserts that on the scripted model's received prompt.

### 4.4 Budget, pacing, caps, usage record, cache (A5, A5b)

- **Per-company monthly budget** (door D6, default USD 10). At E19's tariff, a capped find costs
  at most about USD 0.04 (about 16.5k input and 0.8k output tokens across both calls). A typical
  find costs about USD 0.02, so about 500 finds a month.
- **Two allowances, so automatic runs cannot starve the button.** The **automatic** allowance
  defaults to 50% of the budget and is **paced**: on day *d* of a *D*-day month, automatic runs may
  spend at most *(automatic remaining) ÷ (D − d + 1)* that day. Fifteen people keying unknown part
  numbers spend about USD 0.17 a day and then stop auto-running until tomorrow. They do **not**
  spend the month. The **manual** allowance (the other 50%) is touched only by the button. When the
  manual allowance is spent, the button stays. Clicking it says "AI search has used this month's
  budget for <company>." as a normal 200.
- **Reserve, then settle, in one statement each (A5).** A find first reserves its capped maximum
  (USD 0.05) through `platform.ai_find_reserve(…)`, which locks the company-month row and checks
  the allowance atomically, in the `staff_spend_attempt` shape (E23). Concurrent finds therefore
  cannot overshoot: a reservation that does not fit is refused **before** any model call. After the
  calls the find settles the actual cost and releases the rest. **Settle in a `finally` path
  (N10a):** an abort after the request was sent settles the capped maximum, an abort before it
  settles zero, and an unsettled reservation expires after the 10 s timeout (pickers cancel on every
  keystroke and a crash never settles). **Control C16:** three cancelled finds, the fourth still
  runs. The reserve row is keyed by tenant, environment and company, like the usage row (N10d).
  **In plain words (N10b, door D6):** at the default, "runs on its own" is about **8 automatic
  finds per company per day** (0.17 ÷ 0.02). **Floor (N10c):** with a small budget the daily
  automatic share can be below one reservation (budget USD 2: 1.00 ÷ 30 = 0.033 < 0.05), so the
  automatic allowance is at least **one reservation per day while money remains**. **Control C5** runs two parallel
  finds at the limit.
- **Rate limits:** 20 finds per person per 10 minutes and 300 per company per hour, through the
  same function.
- **Usage row** (door D2): tenant, environment, company, person, surface, record type, kind
  (automatic or manual), **text length and outcome only** (no text, no digest, A12), model,
  tokens, USD reserved and settled, shortlist size, picks kept and dropped, time. Kept 13 months,
  then aggregated.
- **Cache (A5b):** 5 minutes in memory, keyed by **tenant, environment, proven company, person,
  the person's grant digest (policy version plus the grants that decided the list)**, surface, the
  full list-request digest (`cursor.ts:90-119`), text and release. **Every cached id is re-read
  through the surface's list query before it is shown**, with the **same list request** (filters and
  parent scope), not only the same query. Errors are never cached. **Control C10:**
  same person, same text, second company: no company-A row.

### 4.5 Availability, production composition (door D8), errors

- **Production composition (A11 D8).** Today the assistant exists only under `LOCAL_DEMO` (E21),
  so the owner's "AI when nothing comes up" would not exist for a signed-in user. Slice 3 composes
  the find endpoint under the signed-in staff identity with the same company proof and header
  check. The loopback Host check stays `LOCAL_DEMO`-only. This is door D8.
- **No key, endpoint not composed, budget 0, or no proven company:** no button, and the empty page
  says "No records match." Availability is a cheap check made at render time. It never calls the
  model.
- **Model error or timeout:** "AI search did not answer. Try again", with a button. Not cached.
- **Policy refusal on the shortlist:** no model call, nothing shown.

### 4.6 How results look (A2)

A **"Suggestions"** block sits under the search controls, with a sparkle and a Dismiss (×). Each
suggestion is the record's label, linked to its page. **The reason line is built by the server**
from the cited indices, restricted to columns the row shows: "Matches your words in Name and City."
It is never model text, so an injected vendor note cannot put a sentence on screen (**control C8**).
A *maybe* carries "Check". **In pickers a suggestion is never preselected and always carries
"Check"**. Choosing one is a deliberate click.

## 5. Security

1. **Scope.** The client names a company and the server proves it (A6). Tenant and environment come
   from the request view, and the query from the compiled binding. A forged `surfaceId` names only a
   surface the gateway then authorizes or refuses.
2. **Prompt injection (A2 corrected).** Record text is third-party authored. The model has no tools
   and no free-text output. Its only effect is choosing numbers from a shortlist the server already
   authorized, plus field indices the server turns into fixed sentences. In pickers nothing is
   preselected. The read step's terms feed the authorized search as literal text (escaping,
   `module-runtime-interpreter.ts:10680`; tokens are letters and digits only after §3.4).
3. **Field policy.** Search and prompts are limited to the query's readable fields (A1, A5c), and
   confidential and restricted fields are never searched or sent (A3).
4. **Limits.** Reserve-then-settle budget, pacing, rate limits, term and shortlist caps (§4.4).

## 6. Slices, tests, controls, doors (new order per A13)

Every slice is user-observable or a decision gate, and ends with "Test it yourself". Migration
numbers are **"next free at build time"** (renumbered at merge, AGENTS.md §3). Rung 97 is reserved
for slice 1.

| # | Slice | Migration | Rung | Controls |
|---|---|---|---|---|
| 0 | **Storage decision and measurement.** M1-M5 of §3.7 as an evidence-workflow probe. Numbers go into §3.7 and `runtime-slos.md`. Confirms or changes D1 and D9, θ, the relation cap, and the 200-character cut. | none (the probe creates `pg_trgm` in its disposable database) | none | vacuity reds of §3.7 |
| 1 | **Every sensible field, normalised, on the stored key.** `search` key (D3), profile derivation (§2.1, caps, cut order), `nsm_search_key_v1` (D4), the stored segmented key, the `rebuildSearchKey` element with the ceiling and the pending state, the K and S predicates, ranks 0-3, one-scan count, A1 readable sets, A3 drop, A4 relations and children, `matchRecords` on the key, the Customize "Search" row, D10, re-baseline. *Test:* phone `+1 (555) 010-2030` found by `5550102030`; `AB-123` found by `ab 123`; an order found by its customer's name **when the list shows the customer column** (and, if D7 is yes, when it does not). | none expected (function and column are materializer DDL, like E9); if one is needed, next free at build time | **97** `SEARCH_PROFILE_QUERY_READER` | C1, C2 (relation, child), C4, C6, C7, drift probe, replay snapshot |
| 2 | **Fuzzy as a measured filter**, only if slice 0 passed M4. `CREATE EXTENSION pg_trgm` (D1), with schema-qualified calls so the `0033` definer `search_path` rules hold, `nsm_search_key_slots_v1`, the prefilter, the close-match block, θ from slice 0, and the evidence-workflow budget gate. *Test:* "forklfit" shows Forklift under "Close matches". | next free at build time (D1) | none | C2 (close-match block), C6 (fuzzy over an excluded slot) |
| 3 | **AI find with server-built reasons, composed in production.** Endpoint under signed-in staff identity (D8), adapter output schema, the three steps, the selected-columns-only prompt, server reasons, two allowances with pacing, reserve-then-settle, rate limits, usage table, cache key, Settings line. *Test:* with a key, "forklift we rented to Bob" on Rentals shows suggestions with "Matches your words in …". Without a key, no button. With the automatic allowance spent, the button still works. | next free at build time (D2) | none | C2 (shortlist), C3, C5, C8, C9, C10, C11 |
| 4 | **Pickers, shell, resolve fallback.** Picker debounce and AI, searchable form relation picker, resolve candidates (never auto-accepted), grouped shell results and AI. *Test:* the shell box with `AB-12` (no exact hit) lists candidates and opens nothing until clicked. | none | none | C12, C2 (shell groups) |

**Slice gating after the confirming read.** Slice 1 starts only after N1-N4, N13 and N14 are in
§§2-3 (this edit) **and** slice 0 has reported M1, M2 and M5. Slice 2 only after M4 passes with N9.
Slice 3 after doors D8 and D5/D6 with N10. Slice 4 with N11. N7, N12 and N15 land with slice 1.

### 6.1 Tests

Unit: the normalisation table (every removed range, Greek/Cyrillic/CJK kept, private-use stripped,
empty key), tokeniser, slot pattern builder, identifier-skip rule, profile derivation per kind, cap
order with custom fields, pick-schema filter, server reason builder. Postgres: K and S over every
tier, readable-set narrowing, relations and children with target filter and scope, rank order,
offset stability, pending slot, layout growth and replay parity, drift probe. Web: button
visibility (key, allowance, length, company), suggestions, Dismiss, picker "Check". Agent: a
scripted `ModelAdapter` covers both steps and records its received prompt, so no live model runs
in CI.

### 6.2 Plan and evidence rules

The evidence follows the verdict's E1 and learnings :165-178. Probes run as
`north_star_module_runtime` under forced RLS, with nonzero subject and visible-row assertions. Each
vacuity vector has a recorded red. The key path claims **no index**. Its gate is the absence of a
row-side function call plus the §3.7 budget, never "no Seq Scan".

### 6.3 Expected-red controls (silent-harm claims only)

| # | Claim | Control (revert, then red) |
|---|---|---|
| C1 | A confidential/restricted field never enters a profile or key (A3) | drop the classification filter in the derivation. A unit fixture calls the derivation directly, because such fields cannot compile (E13). |
| C2 | A company-B record never appears in company A's search. Fixture (A10): two companies in **one** tenant, a company-scoped target, a viewer scoped to A, a value only in B. | one revert per site: relation subquery scope, child semi-join scope, close-match statement, AI shortlist, shell groups |
| C3 | A pick off the shortlist is never shown | scripted model returns an in-range `n` for a row policy removed between steps, plus a duplicate. Revert the membership check itself (A10). |
| C4 | A refused relation/child target never makes a row match, and does not refuse the list (A4) | include the target despite refusal |
| C5 | No model call beyond the allowance, even concurrently | two parallel finds at the limit. Revert reserve-then-settle to check-then-charge. |
| C6 | A field the tenant's profile excludes is not matched, by exact or fuzzy search | use K instead of S. Drop the slots confirm in fuzzy. The probe is extended to list queries. |
| C7 | A field the invoked query cannot read changes no row, rank or count (A1, N13, N14) | widen *R* to the whole layout; use K for the linked-name subquery; match an unselected enum label |
| C8 | The reason line shows only server text about shown columns (A2) | echo a model string; the scripted model returns an injected note |
| C9 | The prompt holds no id, no unselected or other-company value | send a second read's values |
| C10 | A cached result never crosses companies (A5b, N12) | **two reverts, each with the other defence disabled:** drop company from the cache key (re-read off); drop the per-id re-read (key off). Dropping one alone stays green. |
| C11 | An unproven or absent company makes no model call (A5, A6) | fall back to a default company |
| C12 | A resolve candidate never opens or binds (A13, N11) | auto-accept a single candidate; label a single widened agent-fallback hit `'exact'` |
| C13 | Two tenants' custom fields on one type never collide or cross (N1) | number segments per lineage, or merge two fields under one tag |
| C14 | A layout grown by another tenant never widens this tenant's search (N4, N12) | choose K from the tenant's own release |
| C15 | "Matched in" names only a shown field (N15) | name a hidden matched field |
| C16 | Abandoned finds do not spend the allowance (N10a) | drop the `finally` settle path |
| C17 | A picker suggestion is never preselected and always carries "Check" (N15) | preselect it, then red in a web test |

### 6.4 One-way doors (the owner's), with plain-words recommendations

| # | Door | Recommendation |
|---|---|---|
| D1 | Install `pg_trgm`, used only for the typo filter (no index). | **Decide after slice 0.** Yes if the typo check fits 150 ms at 100k rows. Otherwise no, and typos are left to AI find. |
| D2 | Migration: AI usage table, company AI setting (budget and split), reserve/settle function. Survives a lineage reset. | **Yes.** Store the text's length and the outcome, never the text or a digest of it. Keep 13 months. |
| D3 | Canonical optional `fieldDefinition.search` (include/exclude). An explicit value beats `searchable`. | **Yes.** It is additive. |
| D4 | Normalisation v1: what counts as the same text (§3.4's pinned ranges). | **Yes, as pinned.** Any change is v2 plus an accounted rewrite. |
| D5 | Shown record text goes to the model provider by default when a key is present. | **On, with a per-company off switch (budget 0).** Only columns the list shows are sent. |
| D6 | Default budget and split. | **USD 10 a month, half automatic (paced daily), half for the button.** In plain words: about 8 automatic finds per company per day, with a floor of one reservation a day while money remains (N10). |
| D7 | May a staff list search fields it does not show? | **Yes for staff lists, never for party-facing ones.** Until you rule, search covers only shown fields, which also means "fields not shown" is not delivered yet. |
| D8 | AI find for signed-in users, not just the local demo. | **Yes, in slice 3**, with the same company proof. |
| D9 | One stored search key per record type. Adding a field rewrites it, inside the activation up to the M5-measured ceiling (at most 10k rows), otherwise at a maintenance window that slice 1 builds the executor for. | **Yes.** It is the only shape that is fast under the security ruling. While a field is pending, either it is not searched (recommended) or it is searched with today's per-row predicate on that one column (about 200 ms at 100k rows, an exception to the no-row-side-function guard). Owner chooses knowing both prices (N3). |
| D10 | Amounts and dates are no longer matched as typed text (today they are, A7i). | **Yes.** Use the list's filters. Invoice and order numbers stay searchable because they are identifiers. |

### 6.5 What rent_soft does that we should not copy

- **Creating the trigram extension only if available.** That gives two behaviours for one product.
  D1 is decided once, by measurement.
- **Per-list hand tuning.** We have one derived profile and one normalising function.
- **A JavaScript fuzzy scorer over fetched rows.** We filter in the same SQL statement and scope.
- **`ILIKE` over every column of the row.** Today's list search does the same over selected columns
  (A7i). Dropping amounts and dates is door D10, not a silent change.
- **Sending real record ids or model-written reasons.** We send shortlist numbers and render our
  own sentence.
- **A 402 when the budget is used up, and a button that disappears.** We return a sentence, and
  the button survives automatic spend.

## 7. Open questions for the owner (not stops) and filed work

1. Doors D1 (after slice 0), D6, D7, D10.
2. Filed: the online search-key family (§3.6.4). A search projection (verdict F), only if its
   reopen trigger is met. A real per-field read grant for confidential fields (A3). Full-text
   search of notes beyond 500 characters.
