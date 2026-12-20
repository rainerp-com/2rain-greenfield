# SHARED-RECORD-TYPE-1 — two business setups share one record type: "use the existing record type" or "keep both", resolved into an ordinary draft

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Lane 2026-12-19, `packet/SHARED-RECORD-TYPE-1` from `claude/fix-245` at `b8c587ad3`. No migration, no rung, no grant, no Critical path. Gap G01 closed.

## Start: what exists, what is missing, the slice (owner-endorsed review 2026-12-18)
- Exists: `addRecordType` refuses a second type with the same label (`apply/record-type.ts`, `CUSTOMIZE_RECORD_TYPE_EXISTS`). The combined
  business worked around it by hand: `ADAPTED['repair:H35']` replaced the repair Invoice with one hand-typed `addLink` (`test/helpers/combined-business.ts`).
- Missing: any block that compares an incoming type with an existing one, maps same parts, adds missing ones, names incompatible ones and
  rewrites later references; any owner choice between "use existing" and "keep both".
- Slice (generic, no new change kind): `changeSet` gains an optional `reuse` list (`record-type-reuse-schema.ts`). It is resolved against the
  active chain BEFORE drafting (`resolveRecordTypeReuse`, `record-type-reuse.ts`) into ordinary additive members (addField, addLink,
  addLineTable, untouched other members); the recorded draft never carries `reuse`, so preview, independent approval and release are the
  ordinary ones. `applyCustomizationPatches` refuses an unresolved `reuse`. Any starter, import, AI-drafted or hand-made set can carry it.
- Follow-ups (not built): a Customize screen page to paste/import a set and pick per part (today: service `proposeRecordTypeReuse` +
  `draft`, the AI drafter, and the drafted page's reuse list); reusing a first-party type (only types built in Customize); widening an
  existing field or lifecycle (always refused: map, add as new or leave out); line-table field-by-field merge (lines map only when identical).

## Claims
1. Per incoming type whose label exists, nothing merges without the owner's choice: no `reuse` entry -> `CUSTOMIZE_REUSE_CHOICE_NEEDED` naming it.
2. "Use existing": each field, link, line table and rule (any member naming the type: lifecycle, open item, posting, stock binding...) is
   compared with what the chain built for the existing type. Same -> maps; missing -> added; differing kind/unit/currency/scale/choices/
   required/unique, link target/required, line-table fields, company ownership, or a same-named rule -> refused by name until the owner
   chooses map (only onto a compatible part), add as new (new label) or leave out (`planExisting`, `fieldDifferences`).
3. Only additive members are emitted: an existing field, lifecycle, permission or binding is never changed; a same rule is listed `same`.
4. Every incoming part is in the report exactly once (`assertEveryPartListed`); the report rides the draft outcome and the drafted page.
5. Later incoming members are rewritten to the existing identities (exact map, then the type's local prefix); a reference to a left-out
   part, or one still naming the mapped-away type, is refused by name.
6. Stored records are never rewritten: a record saved before the merge reads back with the same values and revision (PostgreSQL).
7. The AI drafter proposes the same `reuse` on its change set (tool schema and guidance; no new exception); it resolves identically.
8. The combined business uses the block: repair H35+H36 arrive as one set with "use the existing Invoice"; the chain is byte-identical
   to the hand-made one (only the Job link), so the PostgreSQL combined shards are unaffected. G01 is deleted from the gap list.

## Decisions
- Pre-draft resolution, not a new kind or an apply-time merge: the stored chain stays ordinary; no other code learns a new shape.
- Existing types are read from the chain's own recorded members (posting `shape` pins stripped for comparison), not from the package.
- `CUSTOMIZE_REUSE_CHOICE_NEEDED` is not AI-repairable: the choice is the owner's; the model may propose, never repair it away.
- A missing required link on an existing type is a question (links added later are optional); `add` adds it optional, reported.
- Edited `apps/web/src/customize-screen.ts` minimally (drafted page lists the reuse report); `customization-service.ts` `#draft` and one new read method.

## Controls (`test/evidence/SHARED-RECORD-TYPE-1.expected-red.json`), 4/4 reproduced and restored
- `incompatible-field-mapped`: the map choice skips the compatibility check -> claim 2 (kills the unit-conflict test).
- `rule-dropped-unlisted`: a same rule is dropped without its report line -> claim 4 (kills 5 unit tests).
- `left-out-reference`: the left-out check removed -> claim 5 (a reference silently points at the existing same-id part).
- `unmapped-type-reference`: the prefix rewrite removed -> claim 5 (the last guard refuses the stale reference by name).

## Gates (Node 22.23.5 sandbox; repo pin 22.22.2 not available; PostgreSQL 16 via the fake-docker shim)
Typecheck clean (NODE_OPTIONS=--max-old-space-size=5120); eslint and prettier clean on every touched file; `regen-shared --check` current;
`expected-red run` OK 4/4 at `155be21fe`. Unit: `record-type-reuse` 9/9; 13 customization/AI-drafter files 260/260; combined-business-compose,
handyman and rental discovery, compile-perf-combined, customization-upgrade, line-rows 252/252. PostgreSQL: `shared-record-type` 1/1
(twice; 255 s at `155be21fe`). Architecture: 8 files 142/144; the 2 failures are environmental and fail on the base too (preflight
"matrix lock ... bounded deadline"; tenant-completeness needs real docker); `dependency-boundaries` hung on its PostgreSQL leak fixture, not run.
NOT run: full CI, browser suites, the combined-business PostgreSQL shards (their chain is byte-identical), other PostgreSQL shards.

## Test it yourself
1. Run `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/shared-record-type.test.ts` (about 3 minutes): business A builds an
   Invoice and a Rental order; business B brings its own Invoice and a Job. Without a choice B is refused as a duplicate; with a different
   lifecycle it is refused naming `declareLifecycle`; with Weight in lb it is refused naming Weight and the unit.
2. With "use the existing Invoice", the draft lists every part (Name, Currency, Weight, lifecycle: already there; Notes, Job: added), is
   approved and released; the old invoice reads the same; the Job, a new invoice and both Rental orders show their linked records.
3. With a model key, ask the Customize assistant: "Add a Job and its Invoice, using our existing Invoice"; the review page lists the
   reuse outcome per part before you approve.

## Filed
- No Customize page to import a set and answer the questions part by part (follow-up above).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SHARED-RECORD-TYPE-1","base":"b8c587ad38a7f4c29eb18e35db430eeaa8298780","head":"155be21fe83e2791e2bc3df2278e6a999fca20e4","changedPaths":["apps/web/src/customize-screen.ts","package.json","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply.ts","packages/customization/src/apply/shared.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/record-type-reuse-schema.ts","packages/customization/src/record-type-reuse.ts","packages/postgres-provider/src/customization-service.ts","test/architecture/repository-hygiene.test.ts","test/evidence/SHARED-RECORD-TYPE-1.expected-red.json","test/helpers/combined-business-gaps.ts","test/helpers/combined-business.ts","test/helpers/reachability-producers.ts","test/postgres/shared-record-type.test.ts","test/unit/combined-business-compose.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/record-type-reuse.test.ts"],"symbols":[{"path":"packages/customization/src/record-type-reuse.ts","name":"resolveRecordTypeReuse"},{"path":"packages/customization/src/record-type-reuse.ts","name":"proposeRecordTypeReuse"},{"path":"packages/customization/src/record-type-reuse.ts","name":"fieldDifferences"},{"path":"packages/customization/src/record-type-reuse.ts","name":"ruleName"},{"path":"packages/customization/src/record-type-reuse-schema.ts","name":"RecordTypeReuseSchema"},{"path":"packages/customization/src/record-type-reuse-schema.ts","name":"RecordTypeReuseListSchema"}]}
```
