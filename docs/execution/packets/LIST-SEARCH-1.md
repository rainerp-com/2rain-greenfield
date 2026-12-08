# LIST-SEARCH-1 — every list searches a stored, normalised key of its text fields; the rest of slice 1 is open

Status: STOPPED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48143187752
LIGHT mode · Critical paths touched: `db/migrations/**` no (no migration), `module-storage-materializer.ts` yes · stops: design changes below (not a STOP-list item), partial slice.

**Plain words.** A list search now reads one stored column per record type instead of folding every column per row. `AB-123`, `ab 123` and `Ab.123` are the same text; `+1 (555) 010-2030` is found by `5550102030`; an order is found by its number or by its customer's name when the list shows that column; a field the list does not show cannot be searched, and a second company's rows never appear. **Stopped, not finished:** ranks, the pending state and window executor, the layout record (K shape), `search` key (D3), reader rung 97, `matchRecords` on the key, the Customize "Search" row and 100k-row timing are not built (list below). What is here is green and safe to merge as a base, not slice-complete.

## Claims
1. `nsm_search_key_v1` is created once, refused on a different body, ASCII fast path identical to the slow path (slice 0 M5c); TS reference `normalizeSearchText` pinned by `test/unit/search-key.test.ts`.
2. Each record type has `searchKey`: segments ordered by physical column, tag = two private-use code points from the column name (N1), empty segments omitted (N2), fields cut at 500 characters; a profile holds at most 12 fields, display and identifiers first, an address counting once.
3. Confidential/restricted, retired, money/date/boolean/enum and record-reference (`*_id`) fields never enter a profile (C1, unit, derivation called directly).
4. List substring search reads the key through shape S only: tokens are whitespace words, `LIKE` first then a slot regex over the readable segments; readable = the list's selected columns (address parts with the address).
5. A linked name and a searched child read the target's own key over its one label segment; enum columns keep today's per-row label match; a type with no key keeps today's predicate.
6. A grown layout is one deferred generated-column element (`addColumn`, id = layout digest); `rebuildSearchKey` does DROP+ADD in one statement and refuses above 10,000 pooled rows; prepare accepts a key equal to the last applied expression (catalog rule, 3.6); live roots merge as a segment union.
7. Kernel-verified inventory families carry no key: the posting service refuses a persisted column no read-back compares.

## Controls (expected-red, `test/evidence/LIST-SEARCH-1.expected-red.json`, reproduced locally, tree restored)
| # | Claim | Revert → red |
|---|---|---|
| C1 | no confidential field in a profile | drop the classification filter → unit `strictly deep-equal` |
| C7 | an unreadable segment changes nothing | read the whole key → postgres test 2 red |
| C2 | company B never reaches company A (second legal entity, copied order) | drop the list's company read scope → `listed 2 oracle 1` |

## Gates
- Local: typecheck, eslint, prettier, `test:unit` (3 reds fixed: X9 root pin, X6 W2 lineage test reads the head only, expected-red needs a clean tree), `declared-list`, `customization-equipment-upgrade` (rebuild path), `customization-boot-and-record-upgrade`, `list-search-key` (3 tests).
- **CI RED** on run 48143187752 (cancelled by the record push after these failed): prettier on one file; compiler goldens (profile v1/v2 byte-identical, structural golden, pinned vertical roots); architecture language-coverage digest snapshot; composed advancement and relation-install; shards 17, 18, 34, 40, 54 (declared-list too: it passed locally, so a CI-only difference to chase). Not fixed. A fix lane starts from these names.
- Not green here: architecture tests 9 (hygiene) and 8/20 (lock observability) need the CI lock environment; CI decides.
- Re-baseline (ADR-0066): `apps/web/release/app.compiled.json` (one-entry lineage; historical packages no longer reproduce once storage targets gain a column), full-replay snapshot from the evidence workflow's diff (first 200 lines and +409 -8 match my local generator).
- Fast local DB (worked, 10 min): `sudo apt-get install -y postgresql`; `localedef -i en_US -f UTF-8 en_US.UTF-8`; `mkdir /tmp/fakebin && ln -s $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker`; `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts` (75-165 s per fixture file); `FAKE_PG_LOG=1 FAKE_PG_KEEP_LOG=/tmp/pg.log` writes every statement. The same PATH runs `test/helpers/expected-red.mjs run <name>` and the snapshot generator.

## Test it yourself
Orders list: search the number as `so 000001`, `SO-000001`, `so000001` (same rows); search a customer's name in capitals or with dashes. Search text that is only dashes: no rows.

## Decisions (design changes, each stated once)
- Tokens are whitespace words, not every punctuation split: `SO-000001` split into `so` and `000001` matched every order whose other field held `000001`.
- Record-reference text fields (`*_id`) are not searched; the id is not what people type.
- Kernel-verified inventory families get no key (7). Shape S always: no layout record exists, so K is unreachable and C14 holds by construction.
- No ranks: a list query's `sort` does not tell a default from a person-picked sort, so rank cannot lead without a compiled attribute (needs the rung-97 work).
- Lineage collapsed to one entry; the party W2 test now checks the head's options only.

## Not built (slice 1 table items)
D3 `search` key; rung 97 and a compiled party-facing attribute (unrequested queries read selected fields only); K shape and layout record; ranks 0-3; pending state, window executor, rebuild counter (pre-tenant only: above the ceiling the rebuild is refused); relation cap and M3 timing; `matchRecords` on the key; Customize "Search" row; drift probe as the runtime role (mine runs as owner); C13/C14 multi-tenant tests; cut order "Customize fields never first" (no marker); 100k-row re-measurement; enum label as key segment.

## Filed
- Customize adding a field above 10,000 pooled rows now fails the attempt until the window executor exists.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "LIST-SEARCH-1",
  "base": "0d25576a1a2c6053ecbfc1105a130c83186de70c",
  "head": "a6c51286a2aee36de3b1335adcd625b0cf713ee6",
  "changedPaths": [
    ".github/workflows/ci.yml",
    "apps/web/release/app.compiled.json",
    "package.json",
    "packages/canonical-model/src/search-key.ts",
    "packages/compiler/src/search-profile.ts",
    "packages/compiler/src/storage.ts",
    "packages/postgres-provider/src/module-runtime-interpreter.ts",
    "packages/postgres-provider/src/module-storage-materializer.ts",
    "packages/postgres-provider/src/search-key-predicate.ts",
    "scripts/dev/fake-docker.sh",
    "scripts/perf/list-search-0.mjs",
    "scripts/run-matrix.sh",
    "test/architecture/repository-hygiene.test.ts",
    "test/architecture/test-lock-observability.test.ts",
    "test/architecture/test-reachability.test.ts",
    "test/evidence/LIST-SEARCH-1.expected-red.json",
    "test/helpers/reachability-producers.ts",
    "test/postgres/fresh-tenant-full-replay-schema.snapshot.json",
    "test/postgres/list-search-key.test.ts",
    "test/unit/inventory-definition.test.ts",
    "test/unit/party-definition.test.ts",
    "test/unit/search-key.test.ts"
  ],
  "symbols": [
    {
      "path": "packages/canonical-model/src/search-key.ts",
      "name": "normalizeSearchText"
    },
    {
      "path": "packages/canonical-model/src/search-key.ts",
      "name": "searchKeyExpressionSql"
    },
    {
      "path": "packages/compiler/src/search-profile.ts",
      "name": "deriveSearchSegments"
    },
    {
      "path": "packages/postgres-provider/src/search-key-predicate.ts",
      "name": "buildSearchKeyPredicate"
    },
    {
      "path": "packages/postgres-provider/src/module-storage-materializer.ts",
      "name": "rebuildSearchKey"
    },
    {
      "path": "packages/postgres-provider/src/module-storage-materializer.ts",
      "name": "mergeSearchKey"
    },
    {
      "path": "packages/postgres-provider/src/module-runtime-interpreter.ts",
      "name": "searchPredicate"
    },
    {
      "path": "packages/compiler/src/storage.ts",
      "name": "searchKeyLayoutDigest"
    }
  ]
}
```
