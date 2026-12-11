# BOM-2 — "Fill lines from a linked record" adds after existing lines and rounds up to whole units

Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)
Built on `origin/packet/BOM-1` `64f4c5ec`; BOM-1's fix round `4f48d67b5` merged in (`cd35e9a68`, no rebase), re-verified. Design:
`docs/design-notes/BOM-PLANNING.md` §3.2-§3.3 and the design read (amendments 1, 3, 6, 7; H7) on `origin/packet/BOM-PLANNING-DESIGN`.
Migration `0141_line_fill_append_source.sql` (Critical path `db/migrations/**`: rides the train); operation rung 109. Stops: none.

## Claims
1. Binding keys `mode: 'append'`, `round: 'up'`, `offset` (`canonical-model/src/line-fill-schema.ts`) are optional; absent on every
   older fill, so its bytes, catalog and floor are unchanged. Any of them asks for `LINE_FILL_APPEND_OPERATION_READER` (109).
2. `round: 'up'` rounds away from zero once, after the exact product (`scaledLineValue`): 3 × (1 ÷ 3) = 1, −1 ÷ 3 = −0.34; never
   rounds a nonzero value to zero. A seeded 2 000-case grid equals an independent rational oracle for half-up and up (O3).
3. Append adds after the record's lines and never edits them; the copied whole-number `offset` field (the Customize line number)
   continues after the record's largest live value, read under the target header lock the fill already holds.
4. Each appended fill's claims record the source record and a digest of its header and line revisions (amendment 6, migration
   0141, written by the sealing trigger from the receipt). A press whose source image already has live filled lines on the record
   refuses `lineFill.sourceAlreadyFilled`; after the source changes it may be added again.
5. A claim with no recorded source (an older or empty-only fill) refuses an append while its lines are live.
6. A restore of an appended line is refused while another live fill of the same source image is on the record.
7. The member (`declareLineFill` `mode`, `round`) writes the keys only off their defaults; apply sets `offset` to the copied line
   number and refuses multiplying it in a sentence. Preview sentences, the Customize form (two selects) and the drafter choice
   (`append`, `roundUp`) reach both. The runtime says `sourceAlreadyFilled` in plain words.

## Decisions
- Source "revision" is a digest of the source header revision and its live line ids and revisions: a line edit (which does not
  bump the header) counts as a change, as H5 warns.
- Empty-only fills keep claims without a source; that null is the "unknown" amendment 6 asks to refuse, so no mode column is stored.
- `offset` is a general binding key (a mapped, unscaled integer target field), not a line-number rule; the member picks the field.
- No `label` key: the button text stays X29's (BOM-1 filed it); not in BOM-2's amended scope.
- Bridge: BOM-1's `bom1-repeat-press` control text re-pointed at the reworded refusal line (same mutation, same red).
- Compile cost (amendment 3): the member adds no pass; rental-customize-discovery 52/52 under its unchanged in-file 90 s limit
  (file 99 s wall, sandbox). New PostgreSQL file in postgres-57 (estimate 150 s, 46 s local; shard 450/480).
- mfg-discovery is not on this base (amendment 2): nothing to flip.

## Controls (`test/evidence/BOM-2.expected-red.json`, 4/4 reproduced and restored locally)
- `bom2-same-source` (source check made false; `$6`/`$7` stay referenced) -> claim 4: "an append of the same source doubled the lines".
- `bom2-unknown-source` (null-source claims ignored) -> claim 5: "an unknown source did not refuse an append".
- `bom2-restore` (restore skips appended claims) -> claim 6: "a restore put one source image on the record twice".
- `bom2-round-once` (up rounds s ÷ b, then multiplies) -> claim 2: "up was rounded per step, not once after the exact product".

## Gates
typecheck, eslint, prettier green. test:unit 1454/1475 first run; the 21 needed two history commits a shallow clone lacked, 88/88
green after fetching them. PostgreSQL (sandbox recipe): line-fill-append, line-fill (X29) and line-fill-member (BOM-1) green on
0141, and again after the BOM-1 merge with all 4 controls plus `bom1-repeat-press`. Schema snapshot regenerated (fresh-tenant replay snapshot identical). regen-shared run. Architecture: repository-hygiene
"matrix lock and legacy-process waits" fails here and identically on the base (sandbox lock); reachability green. Full CI rides a train.

## Test it yourself
1. `node --import tsx --test test/unit/line-fill-append.test.ts` — 8 pass.
2. PostgreSQL (sandbox recipe): `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/line-fill-append.test.ts` — 1 pass.
3. In the app (BOM-1 step 3 setup), choose "Add after its lines" and "Up, to whole units". A Draft work order with its own line 5:
   press the fill — lines arrive as 6, 7…, each quantity rounded up; press again — refused "already added from this source";
   edit the parts list, press again — lines continue after the last number.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BOM-2","base":"64f4c5ec2c1311b6d4af3263865dbba390d4586f","head":"dcc0828217c09ee2773e6037c32a04e6e5d7c0d6","changedPaths":["apps/web/src/customize-screen.ts","apps/web/src/surface-runtime.ts","db/migrations/0141_line_fill_append_source.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/line-fill-schema.ts","packages/canonical-model/src/line-fill.ts","packages/canonical-model/src/reader-rungs.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/line-fill.ts","packages/customization/src/line-fill.ts","packages/customization/src/render.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BOM-1.expected-red.json","test/evidence/BOM-2.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/line-fill-append.test.ts","test/unit/line-fill-append.test.ts"],"symbols":[{"path":"packages/canonical-model/src/line-fill.ts","name":"LINE_FILL_APPEND_OPERATION_READER"},{"path":"packages/canonical-model/src/line-fill.ts","name":"declaresLineFillOptions"},{"path":"packages/canonical-model/src/line-fill.ts","name":"scaledLineValue"},{"path":"packages/customization/src/apply/line-fill.ts","name":"declareLineFill"},{"path":"apps/web/src/customize-screen.ts","name":"lineFillSubmission"}]}
```
