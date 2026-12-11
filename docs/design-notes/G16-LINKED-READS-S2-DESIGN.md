# G16-LINKED-READS-S2 — design addendum: a stored derived value reads its own header (one hop)

Status: DRAFT, design read owed. Docs only, 2026-12-11. Answers the four questions in
`docs/execution/packets/G16-LINKED-READS-S2.md` (STOP record, same branch). Amends the "s2" bullet of
`docs/design-notes/G16-LINKED-READS.md` ("Conditions for later slices"). Sources: MFG-AUDIT-1 read (am. 4, 11, build
order wave 2), `line-totals.ts` X12 refusal of stored values that go stale.

## Decision

1. **Slice 2 is the header hop only (C05).** A stored derived value on a line may read a field of the line's own
   header through the canonical one-hop operand `{ kind: 'path', relationIds: [r], fieldId }`, where `r` is the
   line table's own parent relation. Nothing else: a path through any other link (another record, the built-in Item,
   a sub-BOM) is refused at compile **and** at apply with the same sentence: "Show {field} as a column instead; a
   stored value can only read this record's own header." (A03 is slice 3; A07/A08 are BOM-3; F01 is BOM-5 or "see the
   Buying worklist", MFG read am. 10-11.)
2. **Stored and re-derived, never a snapshot.** This replaces the note's "documented as a snapshot". A header write
   that changes a field any line's derived value reads re-derives every live line of that header in the same
   transaction, under the header lock LINE-TOTALS already takes, bounded by the line maximum (100). Same record, same
   company: no isolation hop. Staleness: none, by construction (same answer as X12 gives for totals).
3. **Computed-on-read linked values (the record's D3) are not slice 2.** They are view columns: G16 slice 3
   (`surface-presentation.ts`), which already owns "unreadable renders blank like an empty link". No stored value,
   total or rule may read a slice-3 value (refused at compile and apply).
4. **Order: hold to the MFG read's wave 2, after FAB F2** (shared `filtered-aggregates.ts` and derived-value apply).
   F1/F2 are on `packet/FAB-GAPS-3-S1`; the build lane merges that branch (two-parent, no rebase) or starts once it is
   on the train.
5. **Apply parity is not this packet.** APPLY-PARITY-1 (MFG read am. 11) runs now and independently; slice 2 adds its
   own refusal text to the same shared check so compile and apply cannot drift.

## Generic building block

No new member and no screen. The existing `addDerivedValue` (Customize) gains one admitted operand shape; the
form and drafter offer "<header> -> <field>" from `targets.ts relatedFields`, filtered to the parent relation.
Any line table on any tenant type gets it (work order lines, quote lines, repair lines), not a manufacturing case.

## Invariants

- I1 After every committed write, each live line's stored value equals f(line, header) at that commit.
- I2 Re-derive is all-or-nothing: if any live line refuses the write (locked, posted, its own rules), the header
  write refuses with that line's sentence; nothing partial commits.
- I3 Archived lines are records: never re-derived.
- I4 Cycle-free: `evaluationOrder` gains the line->header edge; a type-level cycle (line value -> header field ->
  header total of lines -> line value) refuses at apply by name. A self link is never followed for a stored value.
- I5 One hop only; the bare foreign `field` operand (no link named) stays refused.
- I6 Classification of the derived field >= the source header field (kept from the s1 read; no laundering).

## Permissions

- A line and its header are one document under one record grant, so readers of the line already read the header.
  Field classification (I6) still binds: a header field classified above the derived field refuses at apply.
- **Cost:** no path may read a field behind a cost permission until the owner's "who sees cost" ruling (MFG read
  am. 4). Refused at apply: "{field} is a cost figure; it can be read here once cost visibility is set."

## Tests and expected-red controls owed (`test/evidence/G16-LINKED-READS-S2.expected-red.json`)

- C1 Edit the work order quantity -> every C05 line's quantity required changes in the same commit (drop the
  re-derive call -> red: stale value).
- C2 One locked line under the header -> the header edit refuses and no line changes (per-line commit -> red: partial).
- C3 Type-level cycle line -> header -> total -> line refuses at apply (remove the new graph edge -> red).
- C4 A path through a non-parent link refuses at apply with the compile's exact text (skip the apply check -> red).
- C5 Header field classified above the derived field refuses (drop I6 -> red).
- Tests: re-derive at the 100-line maximum stays inside the header lock; archived line untouched; drafter offers only
  parent fields; MFG walk C05 "accepted -> compiles"; whole walk re-run after the train merge (MFG am. 13).

## Out of scope

Linked records other than the header, the built-in Item (s3), view columns (s3), two hops (s4), multi-level cost
roll-up (BOM-3), on-hand/short figures (BOM-5), cost paths (owner ruling), apply parity (APPLY-PARITY-1).

## Answers to the record's questions

Q1 D2 yes; D3 moved to slice 3. Q2 blank on screen is slice 3's rule; a stored read never blanks (it refuses).
Q3 after F2 (wave 2). Q4 still owed by the owner; slice 2 does not need it (cost paths refused).
