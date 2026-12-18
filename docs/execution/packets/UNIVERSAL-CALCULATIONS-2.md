# UNIVERSAL-CALCULATIONS-2 — the one formula language reaches linked records, totals, defaults, conditions and posted documents

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/UNIVERSAL-CALCULATIONS-2` cut from the fixed `packet/UNIVERSAL-CALCULATIONS-1` tip. No migration, no permission or grant change.
CI tier: pending full

## Inventory (what existed, what was missing, the slices)

- Existed (UNIVERSAL-CALCULATIONS-1): one derived-value language (`DerivedTerm`) placed by `addDerivedValue`, a formula editor, a `path` term that reads only the line's own header (G16, rung 114; `headerReadRefusal` refused every other link); derived totals over totals (computed on read); `addLink` reference links fixed once created unless a set operation is emitted (LINK-SET-LATER, deny by default for unclassified dependents).
- (a) built: a stored formula reads a number of the record a link of its record points to — `[Client].[Discount percent]` — same `path` term, same member, rung 128.

## Claims

1. (a) A formula reading a linked record's number stores it from the record linked in the SAME company; a link to another company's record refuses by name (`MODULE_DERIVED_LINK_NOT_FOUND`), nothing is read.
2. (a) The value is read when this record is saved (create, or an edit of one of the formula's own fields); a later change of the linked record alone does not recalculate it. A link a formula reads gets no set-later operation, so the link and the stored value cannot disagree.
3. (a) A line reads the copy through its header (`header[Linked discount]`), so the client's discount reaches the rental line's net (153.94 on PostgreSQL).
4. (a) The editor, the AI drafter's target listing and the release review name the link (`[Client].[Discount percent]`; "the “Discount percent” of the linked Client (read when this record is saved)").

## Controls — `test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json`

`link-read-in-company` (claim 1), `read-link-not-relinkable` (claim 2). Re-pointed in `G16-LINKED-READS-S2.expected-red.json` because this packet rewrote their lines: `parent-relation-only` (now: a path through a reference link reads only a field of the linked record), `header-read-closure`, `line-reads-header-under-lock`; all red in lane.

## Gates (lane)

Typecheck clean; eslint/prettier clean on touched files; `regen-shared --check` current; unit `universal-calculations-2` 5/5, `universal-calculations` 22/22, `g16-linked-reads-s2` 28/28, `line-totals` 37, `derived-chains` 10, `link-set-dependents` 8, `link-set-later` 7, `customization-ai-draft*` 17/21/11, `customization-upgrade` 105, `reader-rung-registry` 4; PostgreSQL `universal-calculations-2` 5/5, `universal-calculations` 7/7, `g16-linked-reads-s2` (inside its control run, 13 passing); expected-red validate: 3890 entries live.

## Disclosed edits outside the topic

- `module-runtime-interpreter.ts` `readHeaderOperands`: also reads a reference link (FOR KEY SHARE, company predicate unchanged).
- `test/unit/g16-linked-reads-s2.test.ts` C4 and item-1 cases: they asserted that any reference-link read is refused, the exact behaviour this brief orders changed; they now assert the refusal of a path to a field the linked record lacks (same controls, same sentence check at apply and alone) and that the linked number is placed.

## Test it yourself

```
node --import tsx --test test/unit/universal-calculations-2.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/universal-calculations-2.test.ts
```

In Customize, give a record type a link to a Client type with a "Discount percent" number, open "Calculate a field with a formula", and type `[Client].[Discount percent]`: the field list shows the linked numbers; drafting reviews as "the “Discount percent” of the linked Client (read when this record is saved)".

## Decisions

- Snapshot semantics for linked reads (read when this record is saved), no fan-out re-derive: a document keeps the terms it was written with; live propagation is a follow-up.
- Rung 128 (`LINK_READ_OPERATION_READER`) for releases with a linked read; renumber at integration if taken.
- Money is not read through a link (a different currency could be read); numbers and quantities only.
