# SHARED-LISTS-2 — Lists open without the names a person may not read, and home opens in their own company

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Branch `packet/SHARED-LISTS-2` from `packet/BATCH-251L`, then `packet/OWNER-REPAIR-1` merged. Design: `claude/design-SHARED-LISTS-1`, slices 1 and 2 only. No migration, permission, role, grant or dependency.

## Today, missing, slice
- **Today:** a role is held in one company; contacts, items and locations belong to every company, so a one-company role may not read them (`current-policy.ts`, `evaluate`). One such name refused the whole list (`semantic-query-gateway.ts`, `authorizeSharedListProjection`), or the lines of a record page. A link to a record the company itself owns was asked about without its company, so it was refused too. Home asked for a stock read it never uses (`workspace-entry.ts`).
- **Missing:** opening what the person may read, and saying plainly what is held back.
- **Slice:** the two faults that need no permission ruling. Every List and record page gets it, built-in or owner-built; Customize and the AI drafter need nothing new.
- **Left out:** slices 3 and 4 (the tick on a role).

## What was built
1. **Lists.** Before the read, the page asks once per linked list whether the person may read its names; the question records no denial. A hidden column reads "not shown to you", never an ID, never a dash (a dash means there is no link). A line above the list says which columns. The CSV leaves them out and its last heading says so.
2. **No guessing by order.** Sorting, searching or narrowing by a hidden name is refused, with a link back to the plain list. The search box and those sort links are not offered. A view filtered to the signed-in person still opens.
3. **Links to the company's own records** (a slip to its job) are decided for the companies the list reads. The database join was already held to them.
4. **Record pages.** Header fields and lines open the same way. Tasks on lines with a hidden name stay refused and are not offered, and the printed document stays refused, as while the lines were unread (OWNER-REPAIR-1, N1).
5. **Home** offers each active company the person's own company list returns; tiles check themselves, and a tile no longer disappears only because a link name is hidden. With no tile left: "Nothing here for your role yet. Use the menu." One line in ADR-0037.

## Owner may change (rulings taken by the orchestrator)
- Slices 3 and 4, the tick "Sees records shared by every company", change who may see records and wait for the owner. Until then the technician sees "not shown to you" for customer, location and product.

## Controls (`test/evidence/SHARED-LISTS-2.expected-red.json`, each run red and restored here)
`shared-lists-own-company-link` (PostgreSQL), `shared-lists-home-other-company` (PostgreSQL), `shared-lists-hidden-name-prints-id`, `shared-lists-hidden-name-orders-rows`, `shared-lists-task-on-hidden-lines`.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- Clicked journey `owner-clicks-repair` 1/1 (531 s, two hosting debts only), after two runs that went red: one on my own wording check, one on batch 251's new approval panel wording. After the green run only its shard tag changed.
- New `shared-list-names` (PostgreSQL) 6 tests green: one-company role, two companies, real grants. New `withheld-list-names` (unit) 5/5.
- Other PostgreSQL files run on the changed paths, all green: `staff-published-assignment-part-1` 1 (its three refusals unchanged), `order-lists` 1, `order-lists-supply` 1, `price-lists` 7, `packing-retrieval` 1, `custody-binding` 1, `time-totals` 14, `tasks-survive-today` 17, `booking-slot-ui-tasks` 4, `customization-governed-reads-today-card` 1, `inventory-documents` 10.
- Unit core, three parts: 971, 901 and 1082 tests, one red: the shard packing check, because the two parent branches both used shard 180. Packed with the repository's command (the journey moves to shard 190) and that file rerun green.
- `surface-data-binding`, `surface-runtime-contract`, `repository-hygiene`, `expected-red-live-target`: 285 tests, 1 red, `matrix lock and legacy-process waits` (red in earlier lanes too: it needs real docker).
- `tsc` (5120 MB) 0 errors, eslint and prettier clean on touched files, `regen-shared --check` current, expected-red validate OK.
- **Not verified:** full CI, the browser spec suites, unit walkthroughs and compile-perf, compiler, agent and contract suites, the rest of the architecture suite, PostgreSQL files not named here, the other clicked journeys, phone width, and the time the extra questions take on a page.

## Existing tests changed, and why
- `surface-data-binding`: a hidden order on an invoice or bill page now reads "not shown to you" where the test wanted a dash, and an item page with a hidden preferred location opens instead of failing its details. Both are what the design asks for; the tests now also check that the name (and for the location its ID) is absent.
- `owner-clicks-repair`: the technician opens home, finds the job on the Jobs list and reads its lines; the slip list names the job. The approval panel is read in batch 251's words, the same line as on `packet/BATCH-252`.
- `repair-click-technician-beyond-role` (OWNER-REPAIR-1) was red on GitHub for another reason than declared: the new check of the technician's home meets the same mutation first. Its claim and expected text now name that line; the journey still checks that Bill lines is not offered.

## Test it yourself
1. As the owner, give a colleague a company role that may read Jobs but not contacts (OWNER-REPAIR-1, "Test it yourself").
2. As the colleague, open home: it opens in your company. Open Jobs from the menu: the job is there, and Customer reads "not shown to you".
3. Open the job: its lines are shown, the product reads "not shown to you". Take is still refused.
4. Or run `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/shared-list-names.test.ts` (about a minute).

## Follow-ups (listed, not built)
- A list whose own first order is a hidden name (Stock by location, by SKU) still refuses to open, as the design rules.
- A hidden name takes the whole search box away, because a search looks in every name shown. Searching only the readable columns would be kinder; it needs a ruling.
- Stock figures a role may not read still write a denial on each view of the sales order list, as before.
- The latest-document label inside list figures still refuses the list.
- A slip list has no menu entry, so the journey opens it by address.

## Decisions
- The eligibility question got an optional "as a label" form, so it is decided exactly as the read is; if the read still refuses a name, the list withholds it then.
- PostgreSQL shards 189 (new file) and 190 (the repair journey) are provisional.
- Edits outside the topic: none in role, grant, release, billing or stock files.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SHARED-LISTS-2", "base": "e8fb370660d4c680da5163a16156f16cee185a68", "head": "2ac81550da91f710da6c71436cea8fbb83ea89fd", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/component-registry.ts", "apps/web/src/list-declaration.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-launcher.ts", "apps/web/src/surface-runtime.ts", "apps/web/src/withheld-names.ts", "apps/web/src/workspace-entry.ts", "docs/decisions/ADR-0037-workspace-context-bar.md", "docs/execution/packets/SHARED-LISTS-2.md", "package.json", "packages/runtime/src/semantic-query-gateway.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/SHARED-LISTS-2.expected-red.json", "test/helpers/reachability-producers.ts", "test/integration/surface-data-binding.test.ts", "test/postgres/owner-clicks-repair.test.ts", "test/postgres/shared-list-names.test.ts", "test/unit/withheld-list-names.test.ts"], "symbols": [{"path": "apps/web/src/withheld-names.ts", "name": "nameWithheld"}, {"path": "apps/web/src/withheld-names.ts", "name": "withheldListNames"}, {"path": "apps/web/src/list-declaration.ts", "name": "needsWithheldName"}, {"path": "apps/web/src/list-declaration.ts", "name": "columnNameWithheld"}]}
```
