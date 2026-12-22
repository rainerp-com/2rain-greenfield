VERDICT: FIX

Packet BOM-2, head 0c76bcbc7 (origin/packet/BOM-2), reviewed as the range 64f4c5ec2..0c76bcbc7 (the branch also carries
BOM-1, already ruled FIX; TRAIN-3 has moved to ecbee4cc0, merge-base 5ea65f0fd). Static read only: no test, tsc or
expected-red control was run. Small fixes; no arithmetic or double-fill defect found.

1. apps/web/src/customize-screen.ts:3166, packages/customization/src/ai-draft-kinds.ts:302, docs/execution/packets/BOM-2.md:1
   — "Up, to whole units" is not what the code does.
   - Wrong: `round: 'up'` rounds to the target field's decimal places (canonical-model/src/line-fill.ts:74-77, scale from
     the field at module-runtime-interpreter.ts:3281), not to whole units. The form option, the drafter guidance
     ("up to whole units (bolts, sheets)") and the record title all promise whole units.
   - Example: the packet's own test (test/postgres/line-fill-append.test.ts:163-166): Bolt 1 x 1 / 3 with "up" gives
     0.34, not 1. An owner who picks "Up, to whole units" for a Qty with two decimals gets 3.34 bolts for 10 / 3.
   - Fix: say what it does ("Up, to the field's decimal places; never less than the exact amount") in the form,
     drafter guidance and record; or, if whole units is what the owner wants, that is a design change (scale 0), not this packet.

2. packages/postgres-provider/src/module-runtime-interpreter.ts:3104 and :3129-3132, apps/web/src/surface-runtime.ts:2592
   — an unknown-source refusal gives advice that cannot work.
   - Wrong: a live claim with no recorded source (older or empty-only fill) refuses an append with
     `lineFill.sourceAlreadyFilled`: "...or add again after the source changes". Changing the source never clears it.
   - Example: the test's last step (line-fill-append.test.ts:229-244) renames the source and is still refused with that
     sentence. A person edits the parts list as told and is refused again, for ever.
   - Fix: when the blocking claim has `source_id IS NULL`, refuse `lineFill.targetNotEmpty` (or a new code) with
     "remove the lines this fill added earlier first"; assert that code in the test.

3. test/evidence/BOM-2.expected-red.json — amendment 7 asks for two rounding controls (3 x 1/3 and a negative line); only one exists.
   - Wrong: `up rounds a negative line away from zero` (test/unit/line-fill-append.test.ts:90) is a test with no red.
     `bom2-round-once` runs only the 3 x 1/3 test by name pattern.
   - Example: change `up` to round toward +infinity for a negative numerator (-1 / 3 -> -0.33): no listed control reds.
   - Fix: add one entry (e.g. apply the `up` branch only when `numerator >= 0n`) killing the negative-line test with its own message.

4. packages/customization/src/apply/line-fill.ts:96-109 with apps/web/src/customize-screen.ts:3157 (BOM-1 base, unfixed)
   — "Test it yourself" step 3 refuses with the form's defaults.
   - Wrong: on this base the form still pre-selects Multiply for "Line number" (BOM-1 review finding 1). With
     "Add after its lines" chosen, apply now refuses `appendLineNumber`; step 3 does not say to switch it to Copy.
   - Example: follow step 3 exactly: the draft is refused "the line number is copied... it cannot be multiplied".
   - Fix: lands with BOM-1's fix (line number copy-only). Do not merge BOM-2 ahead of it; add a form-defaults + append test.

5. Merge notes (announce themselves; one line each).
   - Rung 109 is taken by both BOM-2 (`LINE_FILL_APPEND_OPERATION_READER`) and BOM-3a (`STRUCTURE_OPERATION_READER`); renumber at merge.
   - PostgreSQL shards: postgres-57 is 300 + 150 (BOM-2) + 150 (BOM-3a structure-writers) = 600 s, and postgres-64 is
     270 + 150 (BOM-1) + 200 (BOM-3a) = 620 s, both over the 480 s budget once the three meet. Re-tag before the train.
   - module-runtime-interpreter.ts:3207-3225: the offset is the largest LIVE line number. Archive hand line 5, append
     (new lines 5, 6), restore the old line: two lines numbered 5. Cosmetic; file it or count archived lines too.

Checked and sound by reading
- Arithmetic: BigInt only; `up` is one ceiling division of the exact product, away from zero, never nonzero -> 0; half-up
  path unchanged; the O3 oracle is independent of the implementation. No money field can be mapped (X29 binder unchanged).
- Same-source guard: checked in preview and again in the press after the stale-preview compare, under the target header
  FOR UPDATE; restore takes the header lock and passes the claim's own source; digest covers header revision and live line ids/revisions.
- Migration 0141: additive nullable pair with a both-or-neither check; trigger and both readers match 0089 plus the two
  columns; grants re-issued; positional insert order matches the table.
- Older fills: keys absent -> bytes, catalog and floor unchanged; any key raises rung 109; binder refuses an offset
  outside append, uncopied, multiplied or non-integer.
- Controls: all four anchors occur exactly once; each reds the named assertion (BOM-1's re-pointed control text matches).
- Scope: changed paths match the record-claim block.

For the owner
The adding-after and never-twice logic is right and the numbers are exact. Two sentences on screen promise things the code
does not do ("whole units", "add again after the source changes"); fix those and add one missing safety check before merging.
BOM-2 must go in after BOM-1's own fixes, and three test groups need re-shelving so the test run stays inside its time limit.

## Orchestrator ruling (2026-12-11)
FIX: findings 1-5. (1) Make the behaviour match the words: "up" rounds up to whole units, as the form and the record say; the 0.34-bolt test becomes 1. (2) An unknown-source claim gets its own refusal code and sentence. (3) Add the missing negative-line rounding control. (4) Merge packet/BOM-1's fixed tip (never rebase) and prove step 3 with the form defaults. (5) Never raise the 480 s shard limit: split the over-budget postgres shards. Take the next free rung, not 109 (BOM-3a moves). Close the duplicate line number after a restore, with a test. Reviewer: Fable 5.2.
