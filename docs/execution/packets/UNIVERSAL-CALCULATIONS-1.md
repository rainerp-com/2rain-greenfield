# UNIVERSAL-CALCULATIONS-1 — one formula language for every derived value, editable in Customize

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/UNIVERSAL-CALCULATIONS-1` from `claude/batch-240` at `3071170a5`. No migration, no permission or grant change.

## Inventory (what existed, what was missing, the slice)

- Existed: ONE typed derived-value language, `DerivedTerm`/`NumberTerm` (`packages/canonical-model/src/line-totals-schema.ts`): + − × ÷ (exact decimals, ÷ rounds once), durations and date shifts, one-hop header reads; aggregates with filter and window (`RollupDeclaration`); conditions as `ValidationPredicate`; ranked price-list sources (`resolvedValues`). Typed, ordered and cycle-refused by `bindLineTotals`; evaluated by `evaluateDerivedField`; placed by Customize `addDerivedValue`, which the AI drafter already proposes (`ai-draft-kinds.ts`).
- Missing: min/max, explicit rounding modes (half even), if/else, weekday/weekend counts, a formula editor with field picker and sample result.
- Built (widening, no second language, no new change kind): `least`, `greatest`, `round` (halfEven | halfAwayFromZero | ceiling | floor), `conditional` (compare / all / any, three-valued: an empty compared value leaves the result empty), `dayCount` (weekdays | weekendDays) — in stored values on records and lines and (except day counts) in document derived totals. A plain literal in min/max/if takes the other side's currency/unit (`max(margin, 0)`). Operation reader rung 127 (`CALCULATION_OPERATION_READER`).
- Customize: formula text (`packages/customization/src/formula-text.ts`) parsed into `addDerivedValue` and printed back; editor page `/?customize&formula=<record type>` (`apps/web/src/customize-formula.ts`): pick the field, type the formula, list of usable names, "Check with samples" shows the server evaluator's result over exactly what Customize places (`placeDerivedTerm`, shared with apply), "Draft formula" proposes the member. AI drafter guidance names the new terms; same member, same review.
- Follow-ups (not built): range overlap days; lookups beyond one hop (customer.discount through the header's customer link, item.price by name — price lists already work through `resolvedValues`); halfEven of a quotient without double rounding; units conversion; a script-side live preview (the check is a form post); formulas as default values and as billing or document-generation inputs (a stored formula field on a line should feed them, but that path is not exercised here).

## Claims

1. Weekend rental (min duration, weekend rate, header customer discount, half even), commission as % of margin (0 on a loss), labour with 1.5× overtime after 8 hours store exactly on PostgreSQL and recalculate in dependency order on a draft edit.
2. The value shown by the editor's sample check is the stored value (same placement, same evaluator).
3. A cycle of formulas is refused at compile by name; a type mismatch is refused with an owner sentence.
4. A formula's header lookup never crosses companies.
5. A released record's amounts never change: header and line edits are refused, nothing recalculates.

## Controls (silent-harm claims) — `test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json`

`stored-half-even` (half-even → half-up kills rental and commission), `preview-reads-the-placed-declaration` (preview placed at other places), `formula-cycle-refused`, `formula-lookup-in-company`, `released-header-not-recalculated`, `released-line-not-recalculated`. All six run red in lane (`node test/helpers/expected-red.mjs run --manifest test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json`). The released-header control removes the shared precondition refusal: the update is guarded twice (prior and projected image), so either alone survives.

## Gates (lane)

Typecheck clean; eslint and prettier clean on touched files; `regen-shared --check` current; `test/unit/universal-calculations.test.ts` 14/14; `test/postgres/universal-calculations.test.ts` 6/6 (shard postgres-102); neighbouring unit suites green (fab-gaps-2, date-maths, derived-value-member, reader-rung-registry, customization-upgrade, filtered-aggregates-member, time-totals, line-fill-member). Pre-existing, also red on the base commit in this sandbox: two `repository-hygiene`/`test-lock-observability` cases, and three cases in `g16-linked-reads-s2`/`rollups-nested` that `git show` a commit absent from the shallow clone.

## Disclosed edits outside the topic

- `packages/postgres-provider/src/release-verification-service.ts` (Critical path): witness bounds and operand walk learn the five new terms (29 lines, no behaviour change for existing terms).
- `header-reads.ts`, `derived-division.ts`: their shape scanners also walk `operand`/`when`/`then`/`else`/`terms`, so a header read or division inside a calculation still takes its rung and re-derive.

## Test it yourself

```
node --import tsx --test test/unit/universal-calculations.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/universal-calculations.test.ts
```

In plain terms: open Customize, "Calculate a field with a formula", choose a record type, pick the field, type `round(if([Margin] > 0, [Margin] * [Commission rate], 0), 2, half_even)`, enter sample values and press "Check with samples": the sentence shows the amount the system will store. Press "Draft formula": the review shows the formula in words; approval and publication follow the usual path.

## Decisions

- Widened the existing derived-value language and `addDerivedValue` instead of adding a language or change kind (brief: prefer widening).
- New operation rung 127 rather than reusing 107/114: older runtimes cannot parse the new terms.
- Nesting stays at 4 levels (runtime parser limit); longer formulas chain derived fields, which the binder orders and cycle-checks.
- "Posted" proven as a released lifecycle state of an owner-built record; ledger postings were already immutable in the posting kernel.
- PostgreSQL proof placed on shard postgres-102 (postgres-86 was over its time budget).
