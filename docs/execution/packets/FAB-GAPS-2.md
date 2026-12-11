# FAB-GAPS-2 — divide in computed values, later links on line tables, customer decisions on records without lines

Status: INTEGRATED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48579679548
Packet: three generic Customize blocks closing FAB-PROJECT-GAPS rows 5, 11, 12. Base `origin/main` `506750fd6` (+ `packet/FAB-PROJECT-AUDIT-1` merged for the audit and discovery test). No migration (next on main stays 0138). Critical path touched: `packages/postgres-provider/src/release-verification-service.ts` (one bound line). No stops.

## Claims
1. **Divide** (row 5): `arithmetic` `divide` in derived values and derived totals. Exact decimal division, rounded once half away from zero to the quotient's declared `scale` (`exactQuotient`); a zero divisor makes the value absent (stored null / empty on read), never an error or infinity. Types (`quotientType`): money ÷ money (same currency field) = number; money ÷ number or quantity = money; quantity ÷ quantity (same unit) = number; quantity ÷ number = quantity; number ÷ money or quantity refused in a sentence. A quotient that is the whole value may not be finer than the value (no double rounding).
2. A release that divides anywhere takes operation reader rung 107 (`DIVISION_OPERATION_READER`, via `postingOperationReaderFloors`); one rung covers stored values and derived totals read on a get.
3. Customize: patch `scale` optional (whole value: the value's places; nested: 6); preview sentence names the rounding and the empty case; drafter guidance replaced "Never divide"; screen form "Divide one value by another" (`ratioDraft`: numbers or totals, places 0-6, as percent × 100) refuses typing mistakes before drafting.
4. **Link later on lines** (row 11): `linkableLaterTypes` now includes the line tables of record types the owner built; same rule as a record type (optional only, lines saved before keep it empty; built-in types stay refused). Screen form "Add a link"; drafter prompt and authoring rule updated.
5. **Decide without lines** (row 12): real requirement found in `customerDecisionRefusal` — an approved record must not be editable. A record got that rule (edit only in its first state) only from a line table. Now the decide link gives a line-less record the same rule (`lockDecidedRecord`); a decision move that returns to the first state is refused: "A customer decision locks the record once decided, so it can be changed only while “X”. …".
6. Discovery test: B12 and A03 accepted and compile; B03b kept out of the chain and B31 compiles on a Project with no line table; the full chain compiles.

## Decisions
- Rounding is `halfAwayFromZero` only (the platform's one rounding); the key is declared so another mode is additive.
- Verification bound: a quotient is unbounded by its operands, so its operands take the fallback probe value "1" (`derivedOperandValues`).
- Language coverage: 33 new obligation kinds (a quotient's `scale`/`rounding`) declared in `test/fixtures/g2/language-conformance/decisions/FAB-GAPS-2.json`; first full run 48471912050 failed only on that preflight.
- PostgreSQL cases joined shard 71 (240 s → 440 s, under budget) instead of wiring shard 91: a tag is the only wiring.
- Row 12 refusal uses `CUSTOMIZE_TARGET_NOT_FOUND` (no new refusal code); authoring rule added under it.
- `test/unit/fab-project-discovery.test.ts` was missing from the reviewed unit inventory and the reachability producers on the audit branch; added with the new test.

## Controls
`test/evidence/FAB-GAPS-2.expected-red.json`, all five reproduced and restored locally at the code commit:
- `division-rounds-half-away` → a truncating division (16.66 for 50.00 ÷ 3).
- `division-by-zero-is-empty` → a zero divisor fails the write ("Division by zero").
- `division-takes-its-rung` → an old runtime serves a dividing release.
- `money-divided-by-money-is-a-number` → a ratio typed as money.
- `decide-link-locks-lineless-record` → an approved line-less record stays editable.

## Gates
- Full CI green: run 48488563929 at `e0ffe2597` (conclusion success).
- Local: `tsc` (both configs), eslint, prettier --check, `test/unit/fab-gaps-2.test.ts` 10/10, discovery 49/49, line-totals/derived/date-maths/ai-draft/link-later/line-rows/customize-screen/rung registry green; PostgreSQL `test/postgres/fab-gaps-2.test.ts` 2/2 on local PG 16. Full CI: the run on line 4.

## Test it yourself
1. Customize → Pages, buttons and calculations → "Divide one value by another" → a record type with two totals (e.g. Project: Earned hours, Planned hours) → name "Percent done", Divide Earned hours by Planned hours, 1 place, Show as a percent → Draft. The preview says "(“Earned hours” ÷ “Planned hours”, rounded half away from zero to 3 decimal places; empty when “Planned hours” is zero) × 100". Approve, activate; a project with 10 earned of 30 planned shows 33.3; one with no phases shows the value empty.
2. Same form, divide a number by an amount of money: refused "A number or quantity cannot be divided by money." before anything is drafted.
3. Customize → Record types and fields → "Add a link" → On: a line table you built (e.g. Phases) → name Foreman → Links to: People → Draft, approve, activate. Old lines show no Foreman; add a line and pick one.
4. Give a record type with no line table states (Quote → Sent → Accepted / Declined), a quote template and a customer link; declare the approve/decline link with Accept and Decline. It compiles; after Send the record can no longer be edited. Choose a decline move that goes back to Quote: refused with the "locks the record once decided" sentence.

## Filed
- A record whose line table is added after a decide link keeps the lock (same precondition); no conflict, noted only.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FAB-GAPS-2","base":"506750fd6cedcc70ecb109ed580564d5a7d63ce3","head":"e0ffe2597045e98f0344d407bb197d6fe31276b0","changedPaths":["apps/web/src/customize-screen.ts","docs/execution/audits/FAB-PROJECT-GAPS.md","package.json","packages/canonical-model/src/derived-division.ts","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/line-totals-schema.ts","packages/canonical-model/src/line-totals.ts","packages/canonical-model/src/reader-rungs.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/derived-value.ts","packages/customization/src/apply/document.ts","packages/customization/src/apply/link.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/derived-value.ts","packages/customization/src/ratio-draft.ts","packages/customization/src/render.ts","packages/postgres-provider/src/release-verification-service.ts","test/architecture/repository-hygiene.test.ts","test/evidence/FAB-GAPS-2.expected-red.json","test/fixtures/g2/language-conformance/decisions/FAB-GAPS-2.json","test/helpers/reachability-producers.ts","test/postgres/fab-gaps-2.test.ts","test/unit/customization-ai-draft-slice2.test.ts","test/unit/customization-ai-draft.test.ts","test/unit/fab-gaps-2.test.ts","test/unit/fab-project-discovery.test.ts","test/unit/line-rows.test.ts"],"symbols":[{"path":"packages/canonical-model/src/line-totals.ts","name":"exactQuotient"},{"path":"packages/canonical-model/src/line-totals.ts","name":"quotientType"},{"path":"packages/canonical-model/src/derived-division.ts","name":"declaresDivision"},{"path":"packages/customization/src/ratio-draft.ts","name":"ratioDraft"},{"path":"packages/customization/src/apply/link.ts","name":"linkableLaterTypes"},{"path":"packages/customization/src/apply/document.ts","name":"lockDecidedRecord"}]}
```

## Fix round 1

Review verdict FIX; orchestrator rulings applied.

1. **Nested quotient rounds once.** A division inside a larger expression defaulted to 6 places, so `earned / planned x 100` at 2 places (4937.99 / 40000) stored 12.35 on the hand and drafter paths while the screen form stored 12.34. Now the nested default is the value's places plus the power of ten of any literal multiplier (`apply/derived-value.ts`, as `ratio-draft.ts` does), and the binder (`nestedQuotientTooFine`, `line-totals.ts`) refuses a nested quotient finer than that, for a derived value and a derived total, with a plain sentence. The drafter guidance (`derived-value.ts`) says so. Test: `earned / planned x 100 at 2 places is 12.34 on the hand, drafter and form paths`, plus the binder refusal test and an expected-red control (`nested-quotient-keeps-the-multiplier-places`).
2. **Decide link on a record with no line table.** Behaviour kept (first-state update precondition, the line-table convention); the preview now says "<record> can then be changed only while <first state>." (`render.ts`), tested.
3. **Screen parity.** The "Divide one value by another" form now offers money whose currency is a stored field and derived totals, typed as the binder types an operand (`ratioOperands` on the validation target, from `decimalOperandType` and `BoundLineTotals.totalTypes`); money / money of the same currency binding is a number, a different binding is refused in a sentence. Test with Contract price / Budget.

## Integration with main

Merged `origin/main` 1875077fbd0650afc858230c1a3c4bf10c3f46a6 (two-parent merge, no rebase). Conflicts: `package.json` `test:unit` list (union of main's `search-key` and `contract-signing-http` with this packet's two tests, in reachability-producers order). Consequence: `postgres-71` went over its 480 s budget (680 s) with main's `list-search-tenants`; moved `test/postgres/fab-gaps-2.test.ts` to `postgres-72` (460 s). No behaviour change. Full CI green: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48579679548
