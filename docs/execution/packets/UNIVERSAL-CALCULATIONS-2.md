# UNIVERSAL-CALCULATIONS-2 — the one formula language reaches linked records, totals, defaults, conditions and posted documents

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/UNIVERSAL-CALCULATIONS-2` cut from the fixed `packet/UNIVERSAL-CALCULATIONS-1` tip. No migration, no permission or grant change.
CI tier: pending full
Scope: (a) linked-record lookups, (b) totals inside formulas and (d) the platform's posted-amount rule are BUILT; (c) formulas as defaults / conditions / price inputs is NOT built (reason under Not built).

## Inventory (what existed, what was missing, the slices)

- Existed (UNIVERSAL-CALCULATIONS-1): one derived-value language (`DerivedTerm`) placed by `addDerivedValue`, a formula editor, a `path` term that reads only the line's own header (G16, rung 114; `headerReadRefusal` refused every other link); derived totals over totals (computed on read); `addLink` reference links fixed once created unless a set operation is emitted (LINK-SET-LATER, deny by default for unclassified dependents).
- (a) built: a stored formula reads a number of the record a link of its record points to — `[Client].[Discount percent]` — same `path` term, same member, rung 128.
- (b) built: `sum([Lines].[Rental net])`, `count([Lines])`, `lowest(..)`, `highest(..)` over a line table or the records linking to this one, and a record's totals by name. The formula is then a new derived total (computed on read), drafted as ONE changeSet of `addDerivedValue` totals + the `derivedTotal` reading them; the editor offers "A new value" and samples each total by name.
- (d) built: `deriveStoredDecimals` reads the posted states from the pinned catalog (`documentPosting.state.to`; every open-item state but draft; their lines through their document link, `posted-amounts.ts`) and refuses `MODULE_POSTED_AMOUNT_FROZEN` for any write that would change a stored amount of a posted/issued document or one of its lines, after the write's own checks (so an owner's precondition still answers first).

## Not built

- (c) Formulas as default values, as conditions (visibility, required, move guard) and as price/billing inputs. Conditions use the validation predicate language, whose witness model refuses every rule reading a derived value ("Validate the operands of a derived value", `line-totals.ts`); joining the two languages is a design decision, not a slice. A default needs a create-time evaluation path in the runtime that does not exist. A stored formula field read as a billing price is untested. Needs an orchestrator charter (one-language design note).
- (d) has no PostgreSQL proof: no fixture holds a posted document that carries stored formulas. The rule is unit-proved (`posted-amounts.ts`), wired at all five derive sites, and the PostgreSQL suites that derive (`universal-calculations` 7, `-2` 6, `g16-linked-reads-s2` 13, `fab-gaps-2` 2, `document-stock-issue` 13, `open-item-payable-posting` 8) stay green.

## Claims

1. (a) A formula reading a linked record's number stores it from the record linked in the SAME company; a link to another company's record refuses by name (`MODULE_DERIVED_LINK_NOT_FOUND`), nothing is read.
2. (a) The value is read when this record is saved (create, or an edit of one of the formula's own fields); a later change of the linked record alone does not recalculate it. A link a formula reads gets no set-later operation, so the link and the stored value cannot disagree.
3. (a) A line reads the copy through its header (`header[Linked discount]`), so the client's discount reaches the rental line's net (153.94 on PostgreSQL).
4. (a) The editor, the AI drafter's target listing and the release review name the link (`[Client].[Discount percent]`; "the “Discount percent” of the linked Client (read when this record is saved)").
5. (b) A formula over the lines' total stores nothing and reads exactly: 2 x 153.94 x (1 - 0.1) = 277.09 on PostgreSQL; the editor's sample check for the same formula is the evaluator's value (270.04 for 300.05).
6. (b) The total placed is exactly the named field of the named collection.
7. (d) A posted document's (or issued open item's) stored amounts, and its lines', are never rewritten by recalculation: the platform refuses, independent of the owner's guard.

## Controls — `test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json`

`link-read-in-company` (claim 1), `read-link-not-relinkable` (claim 2), `aggregate-totals-the-named-field` (claim 6), `issued-document-counts-as-posted` (claim 7, unit level). All four run red. Also re-pointed: G16 `header-write-whole-or-nothing`, UNIVERSAL-CALCULATIONS-1 `preview-reads-the-placed-declaration` and `ambiguous-field-name-refused` (lines reshaped here; all red); `expected-red validate`: 3894 entries live. Re-pointed in `G16-LINKED-READS-S2.expected-red.json` because this packet rewrote their lines: `parent-relation-only` (now: a path through a reference link reads only a field of the linked record), `header-read-closure`, `line-reads-header-under-lock`; all red in lane.

## Gates (lane)

Typecheck clean; eslint/prettier clean on touched files; `regen-shared --check` current; unit `universal-calculations-2` 8/8, `universal-calculations` 22/22, `g16-linked-reads-s2` 28/28, `line-totals` 37, `derived-chains` 10, `link-set-dependents` 8, `link-set-later` 7, `customization-ai-draft*` 17/21/11, `customization-upgrade` 105, `reader-rung-registry` 4; PostgreSQL `universal-calculations-2` 6/6, `universal-calculations` 7/7, `g16-linked-reads-s2` 13, `fab-gaps-2` 2, `document-stock-issue` 13, `open-item-payable-posting` 8.

## Disclosed edits outside the topic

- `module-runtime-interpreter.ts` (Critical path): `readHeaderOperands` also reads a reference link (FOR KEY SHARE, company predicate unchanged); `deriveStoredDecimals` gains the posted rule and a `frozen` result raised by `refuseDerivedOverflow` at its five callers.
- `targets.ts`, `validation-draft.ts`, `ai-draft.ts`: the target gains `linkFields` and `collections`, which the AI listing names.
- `test/unit/g16-linked-reads-s2.test.ts` C4 and item-1 cases: they asserted that any reference-link read is refused, the exact behaviour this brief orders changed; they now assert the refusal of a path to a field the linked record lacks (same controls, same sentence check at apply and alone) and that the linked number is placed.

## Test it yourself

```
node --import tsx --test test/unit/universal-calculations-2.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/universal-calculations-2.test.ts
```

For (b), choose "A new value", name it, and type `round(sum([Lines].[Rental net]) * (1 - [Commission rate]), 2, half_even)`. A sample box appears for "Sum of Rental net (Lines)", and Check shows the amount. Draft proposes the total and the new value together. For (a): in Customize, give a record type a link to a Client type with a "Discount percent" number, open "Calculate a field with a formula", and type `[Client].[Discount percent]`: the field list shows the linked numbers; drafting reviews as "the “Discount percent” of the linked Client (read when this record is saved)".

## Decisions

- Snapshot semantics for linked reads (read when this record is saved), no fan-out re-derive: a document keeps the terms it was written with; live propagation is a follow-up.
- Rung 128 (`LINK_READ_OPERATION_READER`) for releases with a linked read; renumber at integration if taken.
- Money is not read through a link (a different currency could be read); numbers and quantities only.
- (b) A formula over totals is a derived total, a new value computed on read, never a stored field: a stored field does not re-derive when lines change (X12).
- (d) The refusal is raised with the overflow refusals, after preconditions, so existing posted-edit refusals keep their codes.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UNIVERSAL-CALCULATIONS-2","base":"ce22694b79abd5abf10eac624a874cf478b5e1e6","head":"2439e27300a6d51717a0b39ebe3e9f533cad95da","changedPaths":["apps/web/src/customize-formula.ts","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/header-reads.ts","packages/canonical-model/src/line-totals.ts","packages/canonical-model/src/posted-amounts.ts","packages/canonical-model/src/reader-rungs.ts","packages/customization/src/ai-draft.ts","packages/customization/src/derived-value.ts","packages/customization/src/formula-text.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/customization/src/validation-draft.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","test/architecture/repository-hygiene.test.ts","test/evidence/G16-LINKED-READS-S2.expected-red.json","test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json","test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/universal-calculations-2-fixture.ts","test/helpers/universal-calculations-fixture.ts","test/postgres/universal-calculations-2.test.ts","test/unit/g16-linked-reads-s2.test.ts","test/unit/universal-calculations-2.test.ts"],"symbols":[]}
```
