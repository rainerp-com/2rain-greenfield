FIX LANE UNIVERSAL-CALCULATIONS-1. Continue branch packet/UNIVERSAL-CALCULATIONS-1 from its current tip (git fetch origin; git switch packet/UNIVERSAL-CALCULATIONS-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L25.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
AFTER the fixes are pushed with that status line, continue on a NEW branch packet/UNIVERSAL-CALCULATIONS-2 cut from your fixed tip (own record) and build the scope the first packet cut, in this order, pushing after each: (a) lookups along relationships beyond the line's own header (linked record fields, e.g. the customer's discount percent read from the customer record), (b) totals/aggregates over lines and linked records inside expressions, (c) the same expression accepted as a default value, a condition (visibility, required, move guard) and a price/billing input, (d) 'posted amounts are never recalculated' enforced by the platform for any posted or issued document, not only by an owner-declared lock. Each through the same Customize draft-preview-approval path with a screen form and a drafter entry.

===== REVIEW =====
VERDICT: REVISE 8469616a957a5a3c6d2c8630c0169daa0c5b1901

Reviewed: origin/packet/UNIVERSAL-CALCULATIONS-1 at 8469616a957a5a3c6d2c8630c0169daa0c5b1901, diff from merge-base 3071170a5acda7a1bd0b53bcec4081c6be1a32cc (as expected). Read-only review by reading the code; nothing was executed. No migration, no GRANT/REVOKE/SECURITY DEFINER line in the diff.

You are the fix lane. You have not seen this review. Fix S1 on the same branch with its control; the rest is listed so you can take the cheap ones.

## Silent defects (fix these)

### S1 (MEDIUM, wrong stored amount on ties) — `round(a / b, n, half_even)` does not round half-even; the division has already been rounded half away from zero to the same places
Files: `packages/customization/src/apply/derived-value.ts` `placeDerivedTerm` (the `nestedScale` line and `case 'arithmetic'`: `scale: term.scale ?? (top ? ownScale : nestedScale)`; `case 'round'` resolves its operand with `top = false`), evaluated by `packages/canonical-model/src/line-totals.ts` `evaluateDerivedField` (`case 'round'` after `exactQuotient`).

Why. A division directly under `round(...)` is not the top term, so it is placed with `nestedScale = ownScale + multiplierPlaces(root)`; the root is a `round`, `multiplierPlaces` returns 0 for anything that is not arithmetic, so the quotient is rounded half away from zero to the field's own places. The explicit `round` then receives a value that already has `ownScale` places and does nothing, whatever mode the owner chose (`half_even`, `up`, `down`).

Failing scenario. A 2-place money field with the formula `round([Amount] / 8, 2, half_even)` and Amount = 1.00. Exact value 0.125. The owner asked for 0.12; the system stores 0.13. Same for `down`: `round([Amount] / 3, 2, down)` with Amount = 2.00 stores 0.67, not 0.66. The editor's "Check with samples" shows the same wrong value (it shares the placement), and the approval sentence says "rounded half to even", so nothing tells the owner. This is exactly the brief's first required control (rounding drift) for the most common use of rounding: a rate, a split or a per-unit price.

Fix expected (pick one, say which in the record):
(a) Exact: when a `round`'s operand is a `divide` (directly, or after exact +, -, x of exact operands), evaluate the quotient straight to the round's scale with the round's mode in one step (extend `exactQuotient` to take the four modes; place the division with the round's scale and mode and drop the outer no-op), or
(b) Loud: refuse at bind, with an owner sentence, any `round` whose operand contains a division whose places are not strictly an exact carrier of the result (simplest: any division under a `round` other than half_up at the same places), so the owner is told to use the division's own places instead.
Giving the inner quotient "a few guard digits" is NOT a fix (a non-terminating quotient rounded at the guard digit can land exactly on a false tie).
Add a unit case and a PostgreSQL case (1.00 / 8 half-even stores 0.12; 2.00 / 3 down stores 0.66, or the refusal) and one expected-red control for it. Remove the "halfEven of a quotient without double rounding" follow-up line from the record once fixed.

## Low (list, fix if cheap)
- L1. `line-totals.ts` `finerRound` (the "round to no more than the field's places" refusal, about line 2797) is applied to stored derived values only; the derived-total binder (about line 3575) types the new terms but has no such refusal, so `round(x, 4)` in a 2-place derived total is rounded a second time, half away from zero, when stored. Apply the same refusal there.
- L2. `formula-text.ts` `fieldNamed`: a name is matched case-insensitively and the FIRST hit wins. Two fields whose labels differ only by case or surrounding spaces ("Rate" / "rate") resolve silently to the first. Refuse an ambiguous name with both labels.
- L3. `formula-text.ts` `formulaText`: a `duration` prints as `days(a, b)` whatever its unit, scale and rounding, and a `shift` prints as `(a + b)`. Printing an AI-drafted hours duration back and re-drafting it from the editor silently turns hours into days. Print the unit (or refuse to print terms the text cannot express).
- L4. `formula-text.ts` `days(a, b)` always places `scale: 0, rounding: 'halfAwayFromZero'`; fine for two dates, wrong-looking for date-times (a 1.5-day span becomes 2). Either restrict `days()` to date fields in the parser's field list (the picker already excludes date-times) or say so in HELP.
- L5. "Posted amounts are never recalculated" is proven only as an owner-declared lifecycle guard on a fixture record (both `released-*` controls remove pre-existing precondition checks in `module-runtime-interpreter.ts`). No engine rule ties re-derivation (including the header-change re-derive of lines that read `header[...]`) to a posted document. That is pre-existing behaviour, not introduced here, but the record's claim 5 should say "when the record type's lifecycle locks it", not "never".
- L6. `release-verification-service.ts` bounds: `dayCount` bound 10_000 while its type is nine digits; conservative and harmless for the witness, note only.

## Announce-themselves issues (one line each)
- Reader rung 127 (`CALCULATION_OPERATION_READER`) collides with INVENTORY-FOR-CUSTOM-APPS-1, which also claims 127; renumber at integration.
- Both packets edit `reader-rungs.ts`, `document-posting-engines.ts`, `render.ts`, `customize-screen.ts`, `package.json`, `repository-hygiene.test.ts`, `reachability-producers.ts`: expect merge conflicts; regenerate with `scripts/regen-shared.mjs`.
- A leading minus on anything but a number (`-[Margin]`, `-(a + b)`) is refused ("cannot start a value"); loud, but owners will hit it. Accept it as `0 - x`.
- Nesting limit stays 4, so the brief's own example (weekend rate + minimum duration + discount + rounding) needs a chain of helper fields; the refusal is loud.
- Record admits two repository-hygiene / test-lock cases and three shallow-clone cases red in the lane sandbox ("also red on base"): re-check them on full CI.
- The PostgreSQL test was moved to shard 102 by the lane; confirm the shard list after regen.

## Controls
- `stored-half-even`: genuine (flips half-even to half-up in `roundExact`; two PostgreSQL cases die). It does not cover S1, because both proofs round a product, never a quotient.
- `preview-reads-the-placed-declaration`: genuine (preview placed at 0 places diverges).
- `formula-cycle-refused`: genuine, but it removes the PRE-EXISTING cycle refusal in `bindLineTotals`; it shows new terms are covered by it (dependency collection goes through `termChildren` -> `calculationChildren`, including condition operands; I checked that path), not a new protection.
- `formula-lookup-in-company`: genuine, pre-existing header-read company predicate.
- `released-header-not-recalculated`, `released-line-not-recalculated`: genuine mutations of pre-existing precondition checks; see L5 for what they do and do not prove.
- Missing: a control that a field read ONLY inside an `if` condition is a dependency (mutate `calculationChildren`'s `conditional` case to drop `conditionOperands(term.when)`; a unit case where editing the compared field must re-derive, and a cycle through a condition must refuse). Today nothing would notice that regression, and it would store stale amounts.

## Generic?
The language part is generic and well placed: it widens the one existing derived-value language and the existing `addDerivedValue` change kind, the AI drafter drafts the same member, one evaluator serves stored values, derived totals, the preview and release verification, and no second language or change kind was added. I found no tenant/company crossing, no permission or grant change, and the editor goes through `service.draft` (draft, preview, independent approval), not around it.

## Rulings the packet made for the owner (scope cut against the brief)
- Built: min/max, explicit rounding modes, if/else, weekday/weekend counts, a text formula editor with sample check. NOT built although the brief asked: lookups along relationships beyond the line's own header (customer.discount, item.price), sum/count/min/max over related lines inside a formula, date-range overlap, unit handling, formulas as default values, as conditions elsewhere (validation/workflow conditions keep their own predicate language), and as the price/quantity inputs billing and document generation read (said to "probably work" through a stored field, not exercised). The "customer discount" in the rental proof is a number typed on the header, not a lookup of the customer.
- "Posted" was interpreted as "a released lifecycle state of an owner-built record" (see L5).
- The separate display-only calculation language (`calculated-display-*`) still exists beside this one; "one language everywhere" is not yet true.
