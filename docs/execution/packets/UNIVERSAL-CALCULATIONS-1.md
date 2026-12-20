# UNIVERSAL-CALCULATIONS-1 — one formula language for every derived value, editable in Customize

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Branch `packet/UNIVERSAL-CALCULATIONS-1` from `claude/batch-240` at `3071170a5`. No migration, no permission or grant change.
CI tier: full https://github.com/arpabove/arp/actions/runs/50594610357

## Inventory (what existed, what was missing, the slice)

- Existed: ONE typed derived-value language, `DerivedTerm`/`NumberTerm` (`packages/canonical-model/src/line-totals-schema.ts`): + − × ÷ (exact decimals, ÷ rounds once), durations and date shifts, one-hop header reads; aggregates with filter and window (`RollupDeclaration`); conditions as `ValidationPredicate`; ranked price-list sources (`resolvedValues`). Typed, ordered and cycle-refused by `bindLineTotals`; evaluated by `evaluateDerivedField`; placed by Customize `addDerivedValue`, which the AI drafter already proposes (`ai-draft-kinds.ts`).
- Missing: min/max, explicit rounding modes (half even), if/else, weekday/weekend counts, a formula editor with field picker and sample result.
- Built (widening, no second language, no new change kind): `least`, `greatest`, `round` (halfEven | halfAwayFromZero | ceiling | floor), `conditional` (compare / all / any, three-valued: an empty compared value leaves the result empty), `dayCount` (weekdays | weekendDays) — in stored values on records and lines and (except day counts) in document derived totals. A plain literal in min/max/if takes the other side's currency/unit (`max(margin, 0)`). Operation reader rung 129 (`CALCULATION_OPERATION_READER`; 127 at the lane, moved at batch-243).
- Customize: formula text (`packages/customization/src/formula-text.ts`) parsed into `addDerivedValue` and printed back; editor page `/?customize&formula=<record type>` (`apps/web/src/customize-formula.ts`): pick the field, type the formula, list of usable names, "Check with samples" shows the server evaluator's result over exactly what Customize places (`placeDerivedTerm`, shared with apply), "Draft formula" proposes the member. AI drafter guidance names the new terms; same member, same review.
- Follow-ups (not built): range overlap days; lookups beyond one hop (customer.discount through the header's customer link, item.price by name — price lists already work through `resolvedValues`); units conversion; a script-side live preview (the check is a form post); formulas as default values and as billing or document-generation inputs (a stored formula field on a line should feed them, but that path is not exercised here).

## Claims

1. Weekend rental (min duration, weekend rate, header customer discount, half even), commission as % of margin (0 on a loss), labour with 1.5× overtime after 8 hours store exactly on PostgreSQL and recalculate in dependency order on a draft edit.
2. The value shown by the editor's sample check is the stored value (same placement, same evaluator).
3. A cycle of formulas is refused at compile by name; a type mismatch is refused with an owner sentence.
4. A formula's header lookup never crosses companies.
5. A released record's amounts do not change when the record type's lifecycle locks it (an owner-declared guard): header and line edits are refused, nothing recalculates. A platform rule for every posted document is UNIVERSAL-CALCULATIONS-2 (d).
6. A division under `round` is rounded once, by the owner's mode, from the exact operands (1.00 / 8 half even = 0.12; 2.00 / 3 down = 0.66), stored and previewed alike; a division elsewhere under a round is refused.

## Controls (silent-harm claims) — `test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json`

Original six (`stored-half-even`, `preview-reads-the-placed-declaration`, `formula-cycle-refused` (now also kills the cycle through a condition), `formula-lookup-in-company`, `released-header-not-recalculated`, `released-line-not-recalculated`) plus review fixes: `quotient-rounded-once-by-the-owner-mode` (S1; unit + PostgreSQL), `quotient-inside-a-rounded-calculation-refused` (S1), `derived-total-finer-round-refused` (L1), `ambiguous-field-name-refused` (L2), `printed-formula-keeps-its-unit` (L3), `condition-operand-is-a-dependency` (missing control). All 12 run red in lane (`node test/helpers/expected-red.mjs run --manifest test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json`).

## Review fixes (REVISE 8469616) — item -> change

- S1 -> option (a), exact: `exactQuotient` takes the four modes; the evaluator's `roundedTo` computes a quotient in the rounded position (the operand, or an if/else or min/max branch under it; every mode is monotone) straight to the round's places by its mode; Customize places that division at the round's places. Option (b) for the rest: `roundsAQuotientTwice` refuses a division under +, -, x or another division inside a round, with an owner sentence. Unit and PostgreSQL cases; AI guidance says so.
- L1 -> the derived-total binder refuses a round finer than the total's places.
- L2 -> `fieldNamed` refuses a name two fields share up to case/spaces, naming both.
- L3 -> a duration prints `days(a, b)` only when it is whole days half up, else `duration(a, b, unit, places, rounding)`; a shift prints `shift(a, n, unit)`; a division with declared places prints `divide(a, b, n)`; the parser reads all three back to the same term.
- L4 -> HELP and the module comment say `days()` is for date fields (a date-time span rounds half up to whole days); `duration(..., hours, ...)` covers date-times.
- L5 -> claim 5 reworded (lifecycle lock, not "never"); the platform rule is UNIVERSAL-CALCULATIONS-2 (d).
- L6 -> noted only (the `dayCount` witness bound 10_000 is conservative).
- Leading minus -> `-[Margin]`, `-(a + b)` parse as `-1 x value` (keeps currency/unit; `0 - money` would not type).
- Drift found by `expected-red validate`: the S1 change moved `exactQuotient`'s half-away step; the BC-0 `bc0-round-half-up` and FAB-GAPS-2 `division-rounds-half-away` controls are re-pointed at that step (both run red; all 3890 entries validate).
- Missing control -> unit case (a field read only in an if condition is ordered first; a cycle through it is refused) and its control.
- Announce-themselves, left for integration: rung 127 collided with the linked move and INVENTORY-FOR-CUSTOM-APPS-1; batch-243 renumbered it to 129; shared-file conflicts regenerate with `regen-shared`; nesting limit stays 4 (loud); shallow-clone/hygiene reds re-check on full CI; shard moved to postgres-115 at batch-243.

## Gates (lane, at the record-claim head)

Typecheck clean; eslint and prettier clean on touched files; `regen-shared --check` current; `test/unit/universal-calculations.test.ts` 22/22; `test/postgres/universal-calculations.test.ts` 7/7 (shard postgres-102); expected-red 12/12; neighbouring unit suites green (fab-gaps-2 14, date-maths 16, derived-value-member 3, reader-rung-registry 4, customization-upgrade 105, filtered-aggregates-member 3, time-totals 11, line-fill-member 12, customization-ai-draft 17/slice2 21/gates 11, formula-validation 5), and after unshallowing the clone `g16-linked-reads-s2` 28, `line-totals` 37, `derived-chains` 10 (the earlier shallow-clone reds are gone). `scripts/check-records.sh` clean for this record. `repository-hygiene` 12/13: its one red (matrix lock bounded deadline, a timing case) is equally red on base `3071170a5` in this sandbox; full CI decides.

## Disclosed edits outside the topic

- `packages/postgres-provider/src/release-verification-service.ts` (Critical path): witness bounds and operand walk learn the five new terms (29 lines, no behaviour change for existing terms).
- `header-reads.ts`, `derived-division.ts`: their shape scanners also walk `operand`/`when`/`then`/`else`/`terms`, so a header read or division inside a calculation still takes its rung and re-derive.

## Test it yourself

```
node --import tsx --test test/unit/universal-calculations.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/universal-calculations.test.ts
```

In plain terms: open Customize, "Calculate a field with a formula", choose a record type, pick the field, type `round(if([Margin] > 0, [Margin] * [Commission rate], 0), 2, half_even)`, enter sample values and press "Check with samples": the sentence shows the amount the system will store. Press "Draft formula": the review shows the formula in words; approval and publication follow the usual path. Then try `round([Amount] / 8, 2, half_even)` with Amount 1.00: the check shows 0.12 (not 0.13); `round([Amount] / 8 * 100, 2, half_even)` is refused with a sentence telling you to round the division itself.

## Decisions

- Widened the existing derived-value language and `addDerivedValue` instead of adding a language or change kind (brief: prefer widening).
- New operation rung (129 after batch-243 renumbering) rather than reusing 107/114: older runtimes cannot parse the new terms.
- Nesting stays at 4 levels (runtime parser limit); longer formulas chain derived fields, which the binder orders and cycle-checks.
- "Posted" proven as a released lifecycle state of an owner-built record; ledger postings were already immutable in the posting kernel.
- PostgreSQL proof placed on shard postgres-115 at batch-243 (postgres-102, the lane's choice, would have reached 545 s; postgres-86 was over its time budget).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UNIVERSAL-CALCULATIONS-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"3872d4109633c2720a8d4b1a93df5cf3cddec89e","changedPaths":["apps/web/src/customize-formula.ts","apps/web/src/customize-screen.ts","package.json","packages/canonical-model/src/derived-calculation.ts","packages/canonical-model/src/derived-division.ts","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/header-reads.ts","packages/canonical-model/src/line-totals-schema.ts","packages/canonical-model/src/line-totals.ts","packages/canonical-model/src/reader-rungs.ts","packages/customization/src/apply/derived-value.ts","packages/customization/src/derived-value.ts","packages/customization/src/formula-text.ts","packages/customization/src/index.ts","packages/customization/src/render.ts","packages/postgres-provider/src/release-verification-service.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BC-0.expected-red.json","test/evidence/FAB-GAPS-2.expected-red.json","test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/universal-calculations-fixture.ts","test/postgres/universal-calculations.test.ts","test/unit/universal-calculations.test.ts"],"symbols":[]}
```
