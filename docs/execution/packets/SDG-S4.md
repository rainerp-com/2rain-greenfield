# SDG-S4 — a time-of-day field (opening time, earliest delivery) in Customize, entered and shown HH:MM

Status: AMENDED (built; full CI rides an integration train; review owed)
CI tier: full (pending)

Build mode, tier **not Critical**: no money, bookings, permissions, signing or stock, and no Critical pathspec touched
(the storage materializer is unchanged; `time(0) without time zone` was already allowed). Base `origin/main` `aae9fe1a0`;
branch `packet/SDG-S4`. Design: `SERVICE-DIST-GAPS.md` §3 S4 (branch `packet/SERVICE-DIST-GAPS-DESIGN`). No migration,
no new reader rung, no new shard list entry. Stops: none.

**For a shop owner:** in Customize, *Add a field* now offers **Time of day**. A Site can say it opens at 07:00. You type
07:00, you see 07:00, the list sorts by it. 25:00 or 07:00:30 comes back with "Enter a time of day as HH:MM on a 24-hour
clock, such as 07:00 or 17:30." It has no date and no time zone and is never converted.

## Claims
1. `addField` accepts `type: 'timeOfDay'` (`CUSTOM_FIELD_TYPES`; before S4 `field.type: Invalid option`). The same field
   list serves `addRecordType` and `addLineTable`, which take it too (not separately tested in S4).
2. It maps to the existing canonical `timeFieldType` (`precision: 'second'`, `localWallTime`), stored `time(0) without
   time zone` by the compiler table, plus a logical declaration `timeOfDay` (`LOGICAL_FIELD_TYPES`) so readers know it
   is HH:MM; the binding refuses the declaration on any other field type or precision (compile and serving).
3. Entry is HH:MM: the record form renders `<input type="time" step="60">` showing HH:MM, stores `HH:MM:00`, and refuses
   anything else beside the field with the owner sentence before invoking (`timeOfDayRefusal`; a linked move refuses it
   too); the document editor does the same per row (`captureDraftFields`, labelled notice).
4. Lists and record pages show it HH:MM (`displayFieldValue`); the list query sorts by it (time order, PostgreSQL).
5. Tenant record types only, like the CUSTOMIZE-6 kinds: a built-in type is a named gap (`unsupported`).
6. The drafter offers it (`addField`/`addRecordType` guidance and the patch schema's type description); the approval
   text reads "Opens (time of day, HH:MM)" (render.ts; not separately tested).

## Decisions (one line each)
- A logical `timeOfDay` declaration (not a new canonical kind): the canonical field stays seconds as the note says;
  the declaration is the only marker a reader has to show minutes, and it needs no language change.
- No reader rung: any logical declaration already raises the surface floor to `LOGICAL_FIELD_READER` (49), and an older
  runtime at or above 49 strict-parses the declaration and refuses the release ("invalid logical field declaration").
- Minute precision is enforced at entry (form, editor, Customize); the storage boundary admits the canonical seconds an
  API or import caller sends, and such a value is shown with its seconds, never rounded (Filed).
- Arithmetic on a time of day (`time - time`) is not in S4 (S16 / derived values later); unique is refused as for any
  non-text, non-number field.
- PostgreSQL scene in its own file on shard 72 (estimate 120 s; measured 113 s): `logical-fields.test.ts` plus the scene
  would put shard 19 at 585 s, over the 480 s budget, and no shard had room for the file.

## Controls (`test/evidence/SDG-S4.expected-red.json`, 4, all reproduced locally `MUTATION_RED`)
- `s4-hhmm-seconds` -> claim 3 (seconds admitted at entry; kills the HH:MM and document-editor tests).
- `s4-canonical-mapping` -> claim 2 (mapped to millisecond; kills the mapping, compile and binding tests).
- `s4-binding-precision` -> claim 2 (binding no longer checks precision).
- `s4-form-refusal` -> claim 3 (the form stops refusing 07:00:30).

## Gates
- Local (Node 22.23.5): typecheck clean; eslint and prettier clean on changed files; `test/unit/logical-field.test.ts`
  31/31; `test:unit` 1423/1424 (the one red was `record-import-task` "import controls…", tree not frozen while I edited the record; it passes on the committed tree); expected-red 4/4 reproduced and restored; `rental-customize-discovery` 51/51 (limit unchanged).
- PostgreSQL (sandbox recipe): `test/postgres/time-of-day-field.test.ts` 1/1 (113 s).
- Architecture: shard budget and hygiene green; the matrix-lock test fails locally only because there is no docker.
- Full CI: pending (integration train).

## Discovery steps flipped (recorded, tests not on main)
- Logistics L04: `field.type: Invalid option…` -> accepted, compiles (used later by S1 and S5).

## Test it yourself
1. `node --import tsx --test test/unit/logical-field.test.ts` (31 tests, about a minute): the nine S4 tests at the end.
2. With PostgreSQL: `node --import tsx --test test/postgres/time-of-day-field.test.ts` (~2 min): a Site with "Opens";
   the form refuses 25:00 and 07:00:30 with the sentence; Depot 09:30 and Yard 07:00 save, list sorted Yard, Depot; the
   list shows "09:30"; the database column is `time(0) without time zone`.
3. In the app: Customize -> *Add a field* -> type **Time of day** on your own record type; approve, activate, open the
   form: a time picker in minutes.

## Filed
- Minute precision at the storage boundary (API/import may write seconds; shown as written): a write-contract bound
  like `allowedTexts` if a caller other than the form needs it.
- Customize list filters and validation rules were not given a time-of-day literal in S4 (not checked).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SDG-S4","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"bdd633978032c0167b520f33484cd43ecdc4fdb8","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/document-editor.ts","apps/web/src/field-value-format.ts","apps/web/src/surface-runtime.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/logical-field-bindings.ts","packages/canonical-model/src/logical-field.ts","packages/canonical-model/src/time-of-day.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply/field-definition.ts","packages/customization/src/apply/field.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","test/evidence/SDG-S4.expected-red.json","test/postgres/time-of-day-field.test.ts","test/unit/logical-field.test.ts"],"symbols":[{"path":"packages/canonical-model/src/time-of-day.ts","name":"timeOfDayStoredValue"},{"path":"packages/canonical-model/src/time-of-day.ts","name":"timeOfDayText"},{"path":"packages/canonical-model/src/logical-field-bindings.ts","name":"deriveLogicalFieldBindings"},{"path":"packages/customization/src/apply/field-definition.ts","name":"fieldDefinition"},{"path":"apps/web/src/surface-runtime.ts","name":"timeOfDayRefusal"},{"path":"apps/web/src/document-editor.ts","name":"captureDraftFields"}]}
```
