**FIX — do not merge LIST-SEARCH-1 as it stands.** The record says the slice is green, but the CI run it cites (48143187752, on a6c51286a) finished with 13 failed jobs, and the change breaks replay of recorded Customize patches. The normaliser, profile derivation and key predicate themselves are sound and worth keeping.

I read the code and the CI logs; I could not run tests here. Defects 1 and 4 are derived from the code, not executed. I read the logs for 8 of the 13 failed jobs; shards 34, 40, 42, composed advancement and the Customization rules browser runner are unread.

## Production defects

1. **The rebuild builds one tenant's layout; the check expects the union.** `rebuildSearchKey` (`module-storage-materializer.ts` ~6618) gets its key from `applyDdlElement(client, target.target, …)` (~636), which holds the activating tenant's segments only. The post-attempt `verifyCatalogOnClient` (~656) expects `mergeSearchKey` over every live root.
   - **Two tenants:** tenant A has custom text field `a` on Customers. Tenant B adds `b`. The DROP+ADD commits a key without `a`, then the check fails `CATALOG_DRIFT`. A's search on `a` now finds nothing, and every later prepare touching that table drifts.
   - **One tenant, a segment leaves:** the planner (`storage.ts` ~2718) fires on any layout change, though the design (§3.2, §3.6) says the layout only grows. A retired field or a 12-cap eviction ends in the same drift.

2. **Compiler output changed under every existing compiler profile.** `storage.ts` ~874-934 adds `searchKey` unconditionally. Patches drafted by an earlier server no longer reproduce: `CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE` in shard 17 (`document-attachments.test.ts:1389`) and shard 18. The "cutting profile vN leaves vN-1 byte-identical" pins and the shard 54 envelope fail for the same reason.

3. **`*_id` exclusion is a name test, not a relation test** (`search-profile.ts:49-52`). Customize field ids are `custom_<type>_<label slug>` (`ai-draft-kinds.ts:339`), so a field labelled "Tax ID" is silently never searched.

4. **Rebuild locking.** `LOCK … SHARE` then `ALTER` upgrades to ACCESS EXCLUSIVE in one transaction. A save that has read the table and then writes can deadlock against it. I found no `lock_timeout` in the materializer. The DROP runs as an `addColumn` element, so `assertNonDestructiveStorageStatements` never sees it.

## Test and mechanics blockers

- `staff-worker-link.test.ts:427` reads `.applications`, which the one-entry file no longer has (shard 19, TypeError). ADR-0066 requires fixing this in the same commit.
- The new rebuild element is unpinned: relation-install expects one `addColumn` and gets two; `freeze-b` 2≠1; `g2-module-storage` 7≠6.
- Prettier fails on `scripts/perf/list-search-0.mjs`.
- Language coverage has five undeclared `searchKey` obligation kinds (`preflight.test.ts`).
- The record's "green" claim and its `CI tier: full` URL point at a red run.

## (A) Is the built part safe to land alone?

No, for the reasons above. On the specific questions:

- **Confidential/restricted:** never enter the key. The derivation filters them, and tags are private-use code points stripped from every value and query.
- **Fields the list does not show:** not searchable. The readable set is the selected columns; linked names and children read one label segment only.
- **Cross-company:** the key predicate is ANDed with the existing scope, and the child `EXISTS` keeps its company conjunction.
- **Enum labels, types with no key, exact/prefix modes:** keep today's predicate.
- **Regressions against today:**
  - Selected money, decimal, date and boolean columns stop matching. This is door D10; the note lists it as open, and the record shows no ruling.
  - Selected `*_id` columns and any text column cut by the 12-cap stop matching, with no fallback.
  - One- and two-character searches become prefix-only on display and identifier segments, so `42` no longer finds `SO-000042`.
  - Text past 500 characters is not searched.
- **Not traced:** `to_jsonb(row)` images (`move-approval.ts:129`, `document-stock.ts:218`) and the board's `SELECT *` now carry the key column. I did not follow them to client output.
- **Nit:** tag collisions are not asserted at compile time.

## (B) The five design changes

| Change | Ruling |
|---|---|
| Whitespace-word tokens | **Keep.** Amend note §3.3. Add a literal-expectation test: the postgres oracle imports `parseSearchText`, so it cannot catch a tokenizer regression. |
| `*_id` excluded | **Change.** Exclude by relation metadata (defect 3). |
| Kernel inventory families get no key | **Keep.** No inventory job is among the failures. Derive the list from the kernel's own declaration instead of eleven hand-kept names. |
| No ranks | **Keep for now.** Filter-only with the list's sort is coherent. |
| Lineage collapsed to one entry | **Change.** See below. |

The collapse itself is the sanctioned ADR-0066 path (`--pre-tenant-rebaseline`), and the next compile appends again, so "grows per compile" holds. What breaks replay is defect 2. ADR-0047 §4 already says an output-contract change is a profile move that mints a new lineage entry. Gate the key behind a new compiler profile: old roots then reproduce and no collapse is needed.

## (C) Customize above 10,000 pooled rows

Acceptable pre-tenant, with three things stated plainly:

- Every searchable field add now carries a rebuild, so above the ceiling the whole activation fails, not just search.
- The 10,000 is pooled across all tenants and environments.
- The pending state and window executor must land before the first-tenant ruling.

## (D) Performance

- **Rebuild:** one full rewrite under ACCESS EXCLUSIVE on a table shared by all tenants. Each rebuild burns a column number toward PostgreSQL's 1,600 cap; the counter and alarm the design requires (§3.6) are not built.
- **Save paths:** nothing in the app writes the key; PostgreSQL maintains it. Per-write cost of the generated column was not measured.

## (E) Mechanics

- **Shard 70:** 321 s measured (three fixtures of about 105 s each) against a header estimate of 150 s. It fits the budget; correct the header.
- **`test:unit` order:** `search-key.test.ts` is appended last in both `package.json` and `reachability-producers.ts`, and sits alphabetically in the hygiene list.
- **Expected-red controls:** C1 and C7 kill for their stated reasons. C2 kills, but by removing the pre-existing company scope; the linked-name and child sites the design asks for have no revert.
- **`CI tier: pending` line:** none present.
- **UUIDs:** the new tests use `gen_random_uuid()`. `list-search-0.mjs` has patterned literals; I did not find the repo's rule text to judge them.

## LIST-SEARCH-2, in order

1. Owner rulings: D7 (may staff lists search fields they do not show — "all sensible fields" depends on it), D10, and the pending-field choice in D9.
2. New compiler profile for the key, restoring the lineage.
3. Union-built rebuild with a table-level layout record, grow-only planner, and controls C13/C14.
4. Pending state, window executor, rebuild counter, lock timeout, and the drift probe run as the runtime role.
5. Profile completeness: the `search` key (D3), the Customize "Search" row, cut order with custom fields first, relation-based exclusion, and a fallback for shown columns with no segment.
6. Every search path on the key: `matchRecords`, enum labels within the readable set, linked names and children with target scope and one C2 revert per site, the party-facing attribute (rung 97).
7. Ranks 0-3, one-scan count, and the 100k-row timing.
8. Fuzzy: `pg_trgm` close matches, only if the M4 measurement passes (door D1).
9. AI find: automatic on zero results plus the manual "Ask AI" button, with budget and reserve-then-settle (doors D5, D6, D8).
10. Pickers, shell box and resolve fallback.
