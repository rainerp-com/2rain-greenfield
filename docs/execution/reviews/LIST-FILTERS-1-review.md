VERDICT: FIX (1 production defect, small and loud; no path found that shows a viewer another person's or another company's records; everything else is nit or owed proof).

Review of origin/packet/LIST-FILTERS-1 f152c56cf (code 3eac4afe), merge base 064a24fb0, against origin/main 5cae85a40 (#205 merged). Read from git archive copies only; nothing was run (no tests, no pnpm, no checkout). The expected-red controls were judged by reading, not reproduced. Paths and lines are at the packet tip.

PRODUCTION DEFECT

1. A standard (no-layout) view bound to a link is accepted but does not lift the reader floor to 94.
   Where: packages/canonical-model/src/surface-list.ts:53 (`isObject(view.layout) &&` in listNeedsListFilterReader) against :355-372 (the new link branch of `filterable`), which :429 runs for every view, saved or standard.
   Scenario: a hand-authored or first-party list declares a standard tab `{field: <link to Party>, value: current_linked_record}` (the design's own slice 1 case: "from a hand-authored release"). The canonical rule accepts it. The floor function skips it because it has no `layout`, so the release keeps its old floor (84 or 85) and release-repository.ts:837-853 sees no feature and accepts. Today's reader at 85 is told it can serve the release, then refuses every request on that tab (its gateway rejects a non-selected field). Loud, not silent, and not reachable from Customize (saved views always carry a layout), but the "checked both ways" claim is untrue for this shape.
   Fix: apply the `layout` condition to the undeclared-pin branch only (standard views have always been allowed such pins); a viewer operand on a link column lifts the floor for any view. One unit case: standard link view -> floor 94.

WHAT HOLDS (traced in code)

- Person is server-side only. The request carries {fieldId, operand}; any other key, including `value`, is refused (packages/runtime/src/list-behavior/index.ts:984-1003); an operand as a literal is refused (:829-830). The person comes from the session setting and the live link inside the read transaction (module-runtime-interpreter.ts:8684-8703). The answer carries `linked` only.
- Unlinked viewer gets none: the link predicate is `false` when no record resolves (interpreter ~:9874-9876).
- Page, total, tab counts and export agree. listSharedRecords has one caller (:6502) and it passes `storage`. The link predicate goes into the same AND-ed `predicates` as the scope predicates, ahead of paging; the count statement reuses that WHERE; tab counts call the same `viewerFilter` (~:9966-9972). The web builds page, export and counts from one function (apps/web/src/list-declaration.ts:553-554, :707-741; surface-runtime.ts:1881-1887).
- A tab whose count comes from a launcher queue tile uses the same arguments: the tile count is built by declaredListArguments in count mode with the tile's view (apps/web/src/surface-launcher.ts:228-233), so it carries the view's pins and viewer filter. Customize has no way to add a tile.
- Other company: no new path. The link predicate only narrows inside the existing company read scope; the link is keyed by tenant, environment and principal.
- Gateway admission is not wider than declared. list-behavior/index.ts:587-588, :622, :625 skip the selected-field check only for the linked-record operand. The gateway's set and the provider's `selectedColumns` are the same list (semantic-query-gateway.ts:2100-2104), so a non-selected field reaches only the new branch, which requires a relation from this entity to the account-link entity or throws (interpreter ~:9854-9872). Current-user on a link is refused at the gateway.
- Not a permission anywhere found. The assistant catalog still drops viewer-bound views (compiler projections.ts:2855) and carries value pins as literal filters; Map refuses a bound view (interpreter :7992-7997); Calendar and Board refuse or exclude bound views (calendar-read.ts:35-42, apps/web/src/calendar.ts:230-238, board.ts:165). No row read, export or grant was found that consults a view.
- Four-filter limit holds. Gateway cap is unchanged (:817). The new canonical rule counts a saved view's value pins plus unpinned declared filters (surface-list.ts:485-497), which is exactly what the web sends; tab counts send each view's pins only.
- Release without the feature: floor and bytes unchanged. The only lift is listNeedsListFilterReader; saved views could not hold an undeclared pin or a link operand before. No storage, schema or migration change.
- Rung 94: registered in every place 84 is (constants.ts:234, index.ts, reader-rungs.ts:76/:241, projections.ts:1920, release-repository.ts:848). No other unmerged branch takes 94. Seen elsewhere: 86 X14-CUSTOMER-LINKS-S2, 88 X14-SIGN-4A1, 89 and 90 BOOKING-SLOT-UI-1, 92 PARTS-FROM-STOCK-1 (operation family), 98 SIGN-SLOT-CUSTOMIZE-S1 (worktree), 101 X5-DOCGEN-1; LIST-SEARCH design names 97. Main's highest is 85 and #205 touched no canonical-model file.
  Search limits: commits on any ref since 2026-11-20 that add a `..._READER|_FLOOR = N;` constant in code. Design notes that only name a number were not searched.
  What happens at merge (scripts/renumber-rungs.mjs header): a new rung moves only when it collides with, or sits at or below, the family top on main. 94 is above 85 and unique, so it stays 94; the record's "renumbered at merge" will be a no-op. The literal 94 in test/unit/customization.test.ts (three assertions) and in the control texts therefore stays true. If a colliding rung ever landed first, those literals would not be rewritten (the script rewrites only the declaration line); asserting against the constant would be safer. Nit.
  Side effect to know: the runtime's surface maximum is the highest registered rung (reader-rungs.ts header), so main will admit floors 86-93 once 94 is registered, before the packets holding 86, 88, 89 and 90 land. No compiler on main can produce those floors, and each of those packets is moved above 94 by the same script when it merges, so nothing is served wrongly. Their own tests that assert a literal rung will need the same care.
- Merge with main: the seven files both sides changed have no overlapping hunks (ai-draft-kinds, ai-draft, authoring-rules, render, customization.test, rental-customize-discovery.test, RENTAL-CUSTOMIZE-GAPS.md). Judged from hunk positions; no merge was run.
- Record-claim block: missing, as the record says. build-mode.json has `recordChecksReportOnly: true`, so it reports and does not block. Owed before hardening.

CONTROLS (nits unless marked)

- C1, C2, C5, gateway current-user, C4, C6, C7, W2, P2: each replacement would turn the named assertion red for the declared reason. C5's replacement keys on ':relation.' and the fixture ID is `...:relation.party_role_party`, so it bites.
- C8 (list-filters-status-honest): turns red through a TypeError on `match.value` (apply/list-view.ts:487), not through the sentence. It proves the line is reached, not that the wording is asserted. W3 asked for the latter. Nit.
- W4 has no control and its test does not exercise the new guard. test/unit/customization.test.ts:3295-3306 saves a view that shows every column, so the hide is refused by the older "Keep the columns used by" guard (list-view.ts:204-212); the test asserts only `refused`. The new guard (:213-229) is unproven. Removing it would still be refused loudly by the canonical rule. Nit: use a view that omits the Technician column and assert the sentence.
- The three new PostgreSQL refusals use `/./` (test/postgres/viewer-filters.test.ts:338, :352, :361), so any error passes. The `addressParty` case matters most: the provider's source and target check (interpreter ~:9858-9866) is the only guard behind the gateway's admission of a non-selected field, no control removes it, and with it removed the request would still fail (unknown column) and the test would still pass. Nit, but the one worth fixing: assert MODULE_LIST_FIELD_INVALID and add a control.
- C6 asserts `floor < 94`, not an unchanged digest as the design said. Sufficient for this change. Nit.

OWED PROOF (not defects; the code reads correct)

- P3 asked for a PostgreSQL case "worker with no access to People still gets My jobs". Not present; Bea, Ivo and Una are all staff-member.
- No PostgreSQL case for a value pin the list declares no filter for (S33 at runtime) or for the export, though the record claims export. Both follow the unchanged exact-filter path.
- No cross-company case (W8 dropped). Holds by reading only.
- No test publishes a rung-94 release through the release repository (record already says the mismatch errors are untested).
- P2 asked for a plain apply sentence; only the canonical error exists. Reachable only on a first-party list with declared filters; loud.

NITS

- apps/web/src/component-registry.ts:3772-3793: the new pin label is built for any active view, including existing first-party standard tabs, and reads its value from the first row. An empty tab shows "Only the chosen Status" or "Narrowed by this view".
- `filterable` also serves row-action conditions and declared filter options (surface-list.ts:1133, :1195), so a link operand is now accepted there canonically. Same looseness existed for text fields; a request would be refused at the gateway.
- Calendar, Board and Map with a value pin were not traced to the provider. Apply adds the pinned field's selection to the list's own query only (apply/list-view.ts ~:497-515); a Calendar, Board or Map that reads a sibling query may refuse that view. It would be a loud refusal, not a wrong list.

SHARD

viewer-filters.test.ts stays in postgres-21 (header: estimate 55 s, was 40 s) with dispatch-day.test.ts (325 s). Estimated shard total 380 s against the 480 s budget (365 s before). Main's shards 58 (200 s) and 59 (120 s) are separate and add nothing to 21.
Measured on run 47712691779: shard 21 took 540.5 s. The viewer-filters test took 8.3 s; the five dispatch-day tests took about 528 s. So the shard is already over 480 s measured, because dispatch-day's 325 s estimate is stale, not because of this packet. The budget test checks estimates and stays green.
