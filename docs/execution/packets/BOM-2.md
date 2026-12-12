# BOM-2 — "Fill lines from a linked record" adds after existing lines and rounds up to whole units

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48889496391
Built on `origin/packet/BOM-1` `64f4c5ec`; BOM-1's fix round `4f48d67b5` merged in (`cd35e9a68`, no rebase), re-verified. Design:
`docs/design-notes/BOM-PLANNING.md` §3.2-§3.3 and the design read (amendments 1, 3, 6, 7; H7) on `origin/packet/BOM-PLANNING-DESIGN`.
Migration `0141_line_fill_append_source.sql` (Critical path `db/migrations/**`: rides the train); operation rung 109. Stops: none.
**Train-drop fix (TRAIN-5 round 1):** `origin/main` merged (no rebase). `db/schema.snapshot.json` regenerated from the stream against a
C-locale cluster (CI's and main's order; a private fake-docker copy with `--locale=C`): only the two `attest_booking_approval`
overloads and their grants change order. `decisions/BOM-2.json` reviews the 5 `$.lineFills[]` mode/offset/round kinds (unobserved).
X29's `x29-line-fill-duplicate` now mutates BOM-2's live `line_fill_claims` body in 0141 (bridge into X29's manifest).

## Claims
1. Binding keys `mode: 'append'`, `round: 'up'`, `offset` (`canonical-model/src/line-fill-schema.ts`) are optional; absent on every
   older fill, so its bytes, catalog and floor are unchanged. Any of them asks for `LINE_FILL_APPEND_OPERATION_READER` (109).
2. `round: 'up'` rounds the exact product once, up to whole units, away from zero (`scaledLineValue`): 1 ÷ 3 = 1, 3 × (1 ÷ 3) = 1,
   −1 ÷ 3 = −1; never rounds a nonzero value to zero. A seeded 2 000-case grid equals an independent rational oracle (O3).
3. Append adds after the record's lines and never edits them; the copied whole-number `offset` field (the Customize line number)
   continues after the record's largest value, archived lines included (a restore never repeats a number), under the header lock.
4. Each appended fill's claims record the source record and a digest of its header and line revisions (amendment 6, migration
   0141, written by the sealing trigger from the receipt). A press whose source image already has live filled lines on the record
   refuses `lineFill.sourceAlreadyFilled`; after the source changes it may be added again.
5. A claim with no recorded source (an older or empty-only fill) refuses an append while its lines are live, as
   `lineFill.unknownSourceFilled` ("remove the lines that fill added first"); once removed, the append is offered again.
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

- Fix round (review 1-5, ruling 2026-12-11): rung 109 kept (BOM-3a moves). Shards split, limit unchanged: line-fill-append
  57 -> 68 (450 s with linked-step), line-fill-member (BOM-1) 64 -> 60 (460 s); 69 avoided (TIME-TOTALS-1 adds 150 s there).
- Bridge: BOM-1 controls `bom1-repeat-press` and `bom1-snapshot-live-lines` re-anchored on the edited text (same mutations, both red).

## Controls (`test/evidence/BOM-2.expected-red.json`, 9/9 reproduced and restored at `4669f2d6c`)
- `bom2-same-source` (source check made false; `$6`/`$7` stay referenced) -> claim 4: "an append of the same source doubled the lines".
- `bom2-unknown-source` (null-source claims ignored) -> claim 5: "an unknown source did not refuse an append".
- `bom2-restore` (restore skips appended claims) -> claim 6: "a restore put one source image on the record twice".
- `bom2-round-once` (up rounds s ÷ b, then multiplies) -> claim 2: "up was rounded per step, not once after the exact product".
- `bom2-whole-units` (up at the field's places) -> claim 2: "up rounded to the field’s decimal places, not to whole units".
- `bom2-negative-up` (up only for `numerator >= 0n`) -> claim 2: "up rounded a negative line toward zero".
- `bom2-unknown-code` (unknown claim ignored in the code choice) -> claim 5: "an unknown source was refused as the same source".
- `bom2-archived-number` (offset reads live lines only) -> claim 3: "an append reused an archived line’s number".
- `bom2-form-defaults` (line number offered as Multiply) -> step 3: "the form’s defaults with append were refused".

## Gates
Train-drop fix: typecheck, eslint, prettier, `regen-shared`, preflight coverage, expected-red-live-target 13/13 green; `test:unit`
1566/1566; check:schema PASS (C locale; an en_US cluster drifts as main does); PostgreSQL line-fill-append, line-fill,
line-fill-member 1/1 each; `expected-red.mjs run` x29-line-fill-duplicate red as declared ("another release and principal lost
the live fill claim") and restored.
typecheck, eslint, prettier green. test:unit 1454/1475 first run; the 21 needed two history commits a shallow clone lacked, 88/88
green after fetching them. PostgreSQL (sandbox recipe): line-fill-append, line-fill (X29) and line-fill-member (BOM-1) green on
0141, and again after the BOM-1 merge with all 4 controls plus `bom1-repeat-press`. Schema snapshot regenerated (fresh-tenant replay snapshot identical). regen-shared run. Architecture: repository-hygiene
"matrix lock and legacy-process waits" fails here and identically on the base (sandbox lock); reachability green. Full CI rides a train.

- Fix round (`4669f2d6c`): typecheck, eslint ., prettier green; test:unit 1566/1566 (full history); PostgreSQL line-fill-append,
  line-fill-member, line-fill green; schema check 141/141, no drift; regen-shared nothing to regenerate; rental-customize-discovery
  52/52 under its unchanged 90 s limit (89 s wall); BOM-2 9/9 and the two re-anchored BOM-1 controls red and restored.

## Test it yourself
1. `node --import tsx --test test/unit/line-fill-append.test.ts` — 10 pass.
2. PostgreSQL (sandbox recipe): `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/line-fill-append.test.ts` — 1 pass.
3. In the app (BOM-1 step 3 setup), choose "Add after its lines" and "Up, to whole units". A Draft work order with its own line 5:
   press the fill — lines arrive as 6, 7…, each quantity rounded up to a whole unit; press again — refused "already added from this source";
   edit the parts list, press again — lines continue after the last number.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BOM-2","base":"64f4c5ec2c1311b6d4af3263865dbba390d4586f","head":"4669f2d6c9dba364fcec214e6db825a765f7e1e9","changedPaths":["apps/web/src/customize-screen.ts","apps/web/src/surface-runtime.ts","db/migrations/0141_line_fill_append_source.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/line-fill-schema.ts","packages/canonical-model/src/line-fill.ts","packages/canonical-model/src/reader-rungs.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/line-fill.ts","packages/customization/src/line-fill.ts","packages/customization/src/render.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BOM-1.expected-red.json","test/evidence/BOM-2.expected-red.json","test/evidence/X29-S1-LINE-FILL.expected-red.json","test/fixtures/g2/language-conformance/decisions/BOM-2.json","test/helpers/reachability-producers.ts","test/postgres/line-fill-append.test.ts","test/postgres/line-fill-member.test.ts","test/unit/line-fill-append.test.ts"],"symbols":[{"path":"packages/canonical-model/src/line-fill.ts","name":"LINE_FILL_APPEND_OPERATION_READER"},{"path":"packages/canonical-model/src/line-fill.ts","name":"declaresLineFillOptions"},{"path":"packages/canonical-model/src/line-fill.ts","name":"scaledLineValue"},{"path":"packages/customization/src/apply/line-fill.ts","name":"declareLineFill"},{"path":"apps/web/src/customize-screen.ts","name":"lineFillSubmission"}]}
```
