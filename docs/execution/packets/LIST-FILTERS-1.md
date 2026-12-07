# LIST-FILTERS-1 — saved views filter by "mine" through a worker link and by a choice or status

Status: FIX ROUND 1 DONE
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47718939238

Slices 1 (read it) and 2 (say it in Customize) of `docs/design-notes/LIST-FILTERS.md`, plus the PostgreSQL proof
(slice 3's link cases moved earlier, P4). No migration. Reader rung **94 is provisional** (renumbered at merge).
Closes gaps S32 and S33 (`docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md`).

## Claims
- `saveListView` filters are `{field, value}` (declared value, choice option, lifecycle status) or
  `{field, viewer: 'linkedRecord'}`. Apply writes the reserved operand; patch history and drafts never hold it.
- "Mine" works on any tenant list and record type through any to-one link to the entity that declares the account link.
- The person resolves in the read transaction from the session and the live link; the request carries the operand only.
  The page, the tab counts and the export share one predicate (PostgreSQL case: Bea 2 rows, Ivo 1, unlinked 0).
- A release without the feature keeps its reader floor; one with it is lifted to 94 and the repository checks both ways.

## Amendment closure (docs/execution/reviews/LIST-FILTERS-design-read.md)
- P1: a "worker link" is any link to Party; the Customer sentence is gone. Only a link to another record type is refused
  ("Only a link to your workers can mean 'mine'. Site is not one."). S32 is rebuilt on a Technician link. Summary and tab say which link.
- P2: canonical rule counts a view's pins plus its unpinned declared filters at most four (unit test, control).
- P3: the gateway admits a non-selected field only for the linked-record operand (current user still needs a selected field);
  the provider accepts only a relation from this entity to the account-link entity. No read of the linked list is needed.
- P4: PostgreSQL cases for C1, C2, C3, C5 are in this slice (`test/postgres/viewer-filters.test.ts`). C7 is the floor unit test.
- P5: the change summary and the list tab name the column and the value ("Status is Out"), never an identifier.
- W1 one "mine" entry per view. W2 floor control for an undeclared pin. W3 each control names its layer (apply or canonical).
  W4 hiding a link column a "mine" view uses is refused. W5 drafter guidance and prompt say a view is not a permission and
  propose addLink first (guidance text and a unit test; no live model eval). W6 a reserved ID in `value` is refused.
  W7 `value` is the option or state ID, or its exact label; apply stores the ID. W8 not built as written: one live link
  per sign-in, so the proof is two linked workers and one unlinked. W9 citations are the build's own.

## Controls (expected-red, `test/evidence/LIST-FILTERS-1.expected-red.json`; each reproduced red and restored)
Provider link predicate (C1), unlinked gets all (C2), count skips the link predicate (C5) and gateway current-user on a link
(PostgreSQL, run by the evidence workflow); apply worker-link check (C4), apply status sentence (C8), floor unchanged (C6),
floor for a link (C7), floor for an undeclared pin (W2), four exact filters (P2) (unit, reproduced locally).

## Gates
Full CI on the final code (SHA `3eac4afe`) green: tsc, eslint, prettier, unit, architecture, PostgreSQL shards, browser. An earlier full run failed the Location saved-view browser spec (a declared-filter field was also offered as a choice and shadowed it); fixed and the spec is green. Unit files touched pass; `viewer-filters.test.ts` PostgreSQL passes on CI (files mode);
reader-rung registry and canonical surface-list tests pass; expected-red validate OK; no migration, no schema snapshot change.

## Test it yourself (owner steps in Customize, plain words)
1. In Customize add a record type "Job" with a link "Technician" to People, and a choice or a lifecycle ending "Out".
2. Open Save a view for Jobs. Tick "Only records where Technician is the person looking", name it "My jobs", save.
3. Sign in as a worker linked to a People record: the tab shows only their jobs and says "Filtered to you".
   Sign in as someone not linked: the tab is empty and says they are not linked to a worker.
4. Save another view "On rent" with Status set to Out; the tab says "Status is Out". Pick a Site link instead and you are told only a worker link can mean mine.

## Owed
- Rung 94 renumber at merge (a no-op unless a lower rung lands first; tests assert the constant). Release-repository mismatch errors (both directions) have no direct test, as for rung 84.
- No unit test of the Customize web form markup (browser spec not run here). Drafter behaviour is guidance text, not a live eval.
- Close matches and AI shortlist (LIST-SEARCH) must carry the view's pins and viewer predicate; one test when both have landed.
- Not here: `currentUser` on tenant lists (D3) and the Booking-slot "My jobs" membership form (X17-S2).

## Decisions
- Any link to Party counts as a worker link (P1). Ownership of the relation is not restricted (a role's party link works too).
- An undeclared pin must be an enumeration or status field; text, number, date and link pins stay refused.

## Fix round 1 (review `docs/execution/reviews/LIST-FILTERS-1-review.md`, verdict FIX)
- Production: a standard (no-layout) view bound to a link now lifts the floor to 94. `listNeedsListFilterReader` applies the `layout` condition to the undeclared-pin branch only. Unit case plus control C11 (`list-filters-floor-standard-link`).
- Nits fixed: the three PostgreSQL refusals assert their real codes (`LIST_INPUT_MALFORMED`, `MODULE_LIST_FIELD_INVALID`, `LIST_FIELD_NOT_AUTHORIZED`); control C9 (`list-filters-provider-relation-check`) removes the provider source/target check. W4 uses a view without the Technician column and asserts the new guard's sentence. C8 now mutates the sentence and asserts it. Tests assert against `LIST_FILTER_SURFACE_READER`. Floor-pin control re-pointed at the narrowed line.
- Merged `origin/main` (#205) without conflicts; no migration.
- Evidence: all eight PostgreSQL and unit controls reproduced red on evidence.yml run 47718942115; the three new or changed unit controls also reproduced locally.
- Not run locally: PostgreSQL (no Docker here); the touched file ran in the full CI run above.
- Owed (not built): P3 PostgreSQL case "a worker with no read access to People still gets My jobs" (needs a fixture role; not cheap); S33 runtime and export cases; cross-company case; a rung-94 release through the release repository; a plain apply sentence for P2; empty-tab pin label wording (`component-registry.ts:3772`); Calendar, Board and Map with a value pin not traced to the provider; a C6 digest assertion.
- Owed, shard 21: measured 540 s on run 47712691779; the dispatch-day estimate (325 s) is stale (its five tests took about 528 s). Shards unchanged.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LIST-FILTERS-1","base":"321b8770cf96480004ed86332129bb4f5c9d6fcb","head":"0eba0d935f018b4f9f2f267a9083d04cac804359","changedPaths":["packages/canonical-model/src/surface-list.ts","test/evidence/LIST-FILTERS-1.expected-red.json","test/postgres/viewer-filters.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/canonical-model/src/surface-list.ts","name":"listNeedsListFilterReader"}]}
```
