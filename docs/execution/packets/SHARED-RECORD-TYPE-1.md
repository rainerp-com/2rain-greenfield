# SHARED-RECORD-TYPE-1 — two business setups share one record type: "use the existing record type" or "keep both", resolved into an ordinary draft

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50611346376
Lane 2026-12-19/20, `packet/SHARED-RECORD-TYPE-1` from `claude/fix-245` at `b8c587ad3`; review fix round on REVISE `bf645ee5f`. No migration, no rung, no grant, no Critical path. G01 closed.

## Start (owner-endorsed review 2026-12-18)
- Exists: `addRecordType` refuses a second type of the same label (`CUSTOMIZE_RECORD_TYPE_EXISTS`); the combined business worked around it by hand (`ADAPTED['repair:H35']`).
- Slice: `changeSet.reuse` (input only) is resolved against the active chain before drafting (`resolveRecordTypeReuse`) into ordinary members; the recorded change
  carries the resolution's report (`reuseReport`, inert to apply). Preview, independent approval and release are the ordinary ones. Apply refuses an unresolved `reuse`.
- Follow-ups: reusing a first-party type; widening an existing field or lifecycle (always map/add as new/leave out); staff (Decisions) review of change sets stays
  limited to refunds and linked documents, as before (`prepareStaffReview`), so a sharing change is approved on the owner path.

## Claims
1. No merge without the owner's choice per colliding type (`CUSTOMIZE_REUSE_CHOICE_NEEDED`, not AI-repairable); a choice naming no type, part or twice is refused.
2. Phased: every type choice first, then fields and line tables, then links (targets rewritten through every choice), then rules (rewritten through all maps).
3. Identities are mapped exactly: entity, fields, links, line tables by position (a type's first table is `<type>_lines`), their fields and parent link; only
   structural IDs follow the type's local, and a shorter mapped local never claims a longer type's identity. Keep both maps every own identity too.
4. A rule is keyed by kind + label/action; two of one name are refused. Identical to one already there -> `same`; a same-named different rule -> leave out only;
   a rule the existing type lacks (approval on/off, lifecycle, linked step, posting) -> explicit question naming the change, applied only on the owner's `add`.
5. Any member about the type (subject key or, without one, any ID) that the check does not compare is refused by name unless identical in the chain; leave out only.
6. A stored currency named by label follows the mapping (to the existing field's ID); reading a left-out field, or a rule bound to a left-out lifecycle, is refused.
7. A missing required field or link is a question; `add` adds it optional and says so. Existing state is the current form (later choices and line fields fold in).
8. The report names each target (label and ID) and the existing type; it is recorded with the change, appended to the reviewed text the approval binds
   (draft, `approve`), carried by the status list, re-shown by `reviewChange` after a reload; a report sent with a change is refused.
9. The owner chooses by hand in Customize: an "Add record type" whose name exists, or "Bring in a set of changes", opens the sharing form (per type: use existing or
   keep both; per part: as proposed, map onto, add as new, apply, leave out) over `proposeRecordTypeReuse`. The AI drafter proposes the same `reuse`.
10. Stored records are never rewritten (PostgreSQL). The combined business publishes the same members as before (`publishBatches` flattens the recorded set).

## Review items -> what changed
- H1 -> `partsOf` positional line-table IDs for chain and incoming; `mapTable` exact IDs; added table position checked. Tests: Charges/Items added, left out, same at position 2.
- H2 -> `plan` phases; `planLinks` compares `rewriteExact(target)`. Tests: share Invoice + keep both Jobs (refused, then added to Service job); two types shared (same).
- H3 -> keyed rules, duplicate refusal, `ruleChange` questions, `add` = apply. Tests: approvals on Issue and Cancel, the first taken off; a lacking rule asked.
- H4 -> `reuseReport` recorded (schema `ReuseReportSchema`), `describeReuseReport`/`reuseReportText`, `withReuseReport` at draft and approve, `reviewChange`,
  status `reuse`, page shows targets, list offers "Review sharing". No migration: the patch payload holds it (ruling 3).
- M1 -> `about` + `UNDERSTOOD_RULES`; uncompared kinds refused by name, leave out only. M2 -> `resolveCurrency`/`resolveExisting`, lifecycle dependents.
- M3 -> addChoice and line addField fold in; fields built by other kinds compared as kind. M4 -> required-field question. M5 -> `checkPartChoices`, one-to-one maps,
  duplicate choices. M6 -> `keepBothParts` exact IDs; `lineLocalOf` longest-owner fix. M7/ruling 1 -> sharing form (`sharingOffer`, `reuseFromForm`, `bringInForm`).
- Lows -> readable `describe` (scale, choices, unique; "differs"); members emitted in place; addField `screens`/`pickFrom` kept; >16 members refused by name;
  a lone type can carry `reuse`; `combined-business-compose` refused assert restored.

## Decisions
- Report in the recorded payload (changeSet `reuseReport`; one member allowed only with a report or a choice): approvers see it from every route; apply ignores it.
- Rule choice `add` means "apply it to the existing type" (schema description); `map` is refused for rules and line tables.
- Edited `apps/web/src/customize-screen.ts` (sharing form, review page, list) and `customization-service.ts` (`#draft`, `approve`, `reviewChange`, `status`).

## Controls (`test/evidence/SHARED-RECORD-TYPE-1.expected-red.json`), 14/14 reproduced red and restored
- Original four re-pointed: `incompatible-field-mapped`, `rule-dropped-unlisted`, `left-out-reference` (now also a reference from another type), `unmapped-type-reference`.
- `h1-line-table-position`, `h2-compare-after-type-choices`, `h3-rule-change-asked`, `h4-report-names-targets`, `m1-uncompared-member-refused`,
  `m2-currency-label-followed`, `m4-required-field-asked`, `m5-unknown-part-choice-refused`, `m5-two-fields-onto-one`, `m6-keep-both-exact-identities`.

## Gates (Node 22.23.5 sandbox; pin 22.22.2 unavailable; PostgreSQL 16 via fake-docker)
Typecheck clean (5120 MB); eslint and prettier clean on every touched file; `regen-shared --check` current; `check-boundaries` PASS (1072 files).
`expected-red run` OK 14/14 at `9bd5741e6`. Unit: `record-type-reuse` 26/26; 31 customization, AI-drafter, screen and combined files 664/664; 8 more
(ai-coverage, ai-builder-parity, change kinds, upgrade, handyman, apply digests, line rows) 248/248. PostgreSQL: `shared-record-type` 1/1 (319 s); combined-business
shards using the changed service: publish-1..13 13/13, rental 3/3, stock 5/5 (the stock shard and `shared-record-type` ran just before the lint-only `9bd5741e6`).
NOT run: full CI, browser suites, other PostgreSQL shards, `dependency-boundaries` (hung before), Node 22.22.2 digest runs, staff Decisions path for change sets.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/shared-record-type.test.ts` (about 5 minutes): B's Invoice is refused without a choice, refused
   naming the lifecycle and the unit; with "use existing" the review text lists every part with its target, the status list and a reload show the same report;
   old invoice unchanged; links work both ways; a third setup's Invoice kept as "Freight invoice" links from its Delivery.
2. In Customize, add a record type named like an existing one: the sharing form opens; pick "Keep both" or answer each part, then draft.
3. `node --import tsx --test test/unit/record-type-reuse.test.ts` (26 tests: one per review item).

## Filed
- Staff (Decisions page) review of a sharing change set: change sets other than refunds and linked documents are not staff-reviewable today.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SHARED-RECORD-TYPE-1","base":"b8c587ad38a7f4c29eb18e35db430eeaa8298780","head":"9bd5741e6f5c78637016d5595af22796d4796937","changedPaths":["apps/web/src/customize-screen.ts","package.json","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply.ts","packages/customization/src/apply/shared.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/record-type-reuse-schema.ts","packages/customization/src/record-type-reuse.ts","packages/postgres-provider/src/customization-service.ts","test/architecture/repository-hygiene.test.ts","test/evidence/SHARED-RECORD-TYPE-1.expected-red.json","test/helpers/combined-business-gaps.ts","test/helpers/combined-business.ts","test/helpers/reachability-producers.ts","test/postgres/shared-record-type.test.ts","test/unit/combined-business-compose.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/record-type-reuse.test.ts"],"symbols":[{"path":"packages/customization/src/record-type-reuse.ts","name":"resolveRecordTypeReuse"},{"path":"packages/customization/src/record-type-reuse.ts","name":"proposeRecordTypeReuse"},{"path":"packages/customization/src/record-type-reuse.ts","name":"fieldDifferences"},{"path":"packages/customization/src/record-type-reuse.ts","name":"ruleName"},{"path":"packages/customization/src/record-type-reuse.ts","name":"describeReuseReport"},{"path":"packages/customization/src/record-type-reuse.ts","name":"reuseReportText"},{"path":"packages/customization/src/record-type-reuse-schema.ts","name":"RecordTypeReuseSchema"},{"path":"packages/customization/src/record-type-reuse-schema.ts","name":"RecordTypeReuseListSchema"},{"path":"packages/customization/src/record-type-reuse-schema.ts","name":"ReuseReportSchema"},{"path":"packages/customization/src/record-type-reuse-schema.ts","name":"ReuseReportListSchema"},{"path":"apps/web/src/customize-screen.ts","name":"reuseFromForm"}]}
```
