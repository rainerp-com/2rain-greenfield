# G16-LINKED-READS-S2 — a computed value reads a field through one link (STOPPED: design read owed)

Status: STOP (design read owed, before code; STOP list (d), and (b) by the MFG read's build order)
CI tier: full (pending)

Branch `packet/G16-LINKED-READS-S2` from `origin/packet/TRAIN-3` `5ea65f0fd`. Slice 1 (`packet/G16-LINKED-READS`,
validation rules) is on TRAIN-3 (its note, tests and controls are there); no slice-2 branch existed. **No code changed**; this record is the
only file. Charter: MFG-GAPS block 2 (`origin/packet/MFG-AUDIT-1`) — derived values read the header, a linked record
or the item (A03, A07, C05, F01), and apply refuses at save what the compile refuses.

## Why it stops

The G16 note (`docs/design-notes/G16-LINKED-READS.md`, "Conditions for later slices") fixes s2 as a **stored
snapshot**, guarded by "derived classification >= source". Four questions are open and each is product-visible:

1. **Stale reads contradict X12.** `line-totals.ts:2042` refuses a stored derived value that reads a total *because*
   it "changes when its lines change, which never rewrites this row". A snapshot of a linked field is the same harm:
   C05 (`quantity required = quantity per x work order quantity`) stays wrong after the work order quantity is
   edited, and line stock / line fill then move the wrong quantity. No note says whether the header hop re-derives.
2. **Permissions.** The charter requires a value never to reveal a field the reader cannot open. A stored copy is
   readable by whoever reads the line; classification >= source does not bind the target get's *grant*. "Who sees
   cost" is unruled and answered three ways (MFG read am. 4: FAB `readCost`, INV D11 `inventory.cost.read`, BOM D10
   none; BOM-PLANNING.md:440), and A03 copies the item's standard cost onto a BOM line: a cost figure.
3. **Ownership of the steps.** MFG read am. 11 and BOM-PLANNING row 83 give A03/A07 to BOM-3 (`rollUp`, item leaf,
   recursive); F01 reads `posted_stock_balance` keyed by item x location x company, not a link (BOM-5 seam, am. 10).
   Only C05 (the parent hop) is plainly slice 2, and that is the case question 1 bites hardest.
4. **Order.** The MFG read's build order puts "G16 slice 2 (after F2)" in wave 2 (FAB F1 -> F2 share
   `filtered-aggregates.ts` and the derived-value apply). F1 is on `packet/FAB-GAPS-3-S1`, not on TRAIN-3; F2 is unbuilt.

## Design (proposed; design read owed)

- **D1 Operand.** Only the canonical `{ kind: 'path', relationIds: [r], fieldId }` (one hop) through
  `resolveValidationPath`; the bare foreign `field` the audit steps author stays refused (it names no link, and two
  links to one type would be ambiguous). Drafter/form offer "<link> -> <field>" from `targets.ts relatedFields`.
- **D2 Header hop (line reads its own header): stored, re-derived.** A header write that changes a read field
  re-derives every live line in the same transaction, under the header lock LINE-TOTALS already takes, bounded by the
  line maximum. Same company and same record, so no isolation question. Defined staleness: none.
- **D3 Linked record or item: computed on read, never stored** (as derived totals are, X12). Each read is decided per
  reader: target get granted in the source row's company (s1 A1), active, not archived; otherwise the value is blank
  exactly like an empty link (s3 condition). Nothing is copied, so nothing launders and nothing goes stale. A stored
  derived value, total or rule may not read such a value (refused at compile and apply). Replaces the note's snapshot.
- **D4 Cycles.** The binder's evaluation order (`evaluationOrder`) gains the header edge; a type-level cycle
  (line -> header -> total of lines -> line) refuses by name. A self link (BOM line -> sub-BOM) is never followed
  for a stored value (multi-level cost is BOM-3).
- **D5 Cost.** No path may read a field behind a cost permission until the owner rules "who sees cost" (am. 4).
- **D6 Apply parity is separate and needs no design.** MFG read am. 11: its own S packet, start now. `apply/
  derived-value.ts` places `derivedDecimals` with no type check, so A03, A07, C05, F01 are accepted and fail at
  compile (C04, E01 are the totals' twin, block 8). Fix: run the same check `line-totals.ts` runs at compile on the
  candidate and return its exact text as a refusal. Recommended as packet APPLY-PARITY-1 now.

## Steps this would flip (cause: this packet; audit not edited, re-recorded on the train)

None flipped (STOP). After the design read: C05 accepted -> compiles (D2). A03/A07 move to BOM-3; F01 to BOM-5 or
"see the Buying worklist". With APPLY-PARITY-1: A03, A07, C05 (until D2), F01 accepted -> refused at apply.

## Questions for the design read

1. D2 + D3 (re-derive the header hop; compute linked reads on read) instead of the note's snapshot?
2. Blank (D3) or refuse the read for an unreadable linked value on screen?
3. Build slice 2 before FAB F2, or hold to the read's wave 2?
4. Owner: who sees cost (am. 4) — needed before any path to a standard cost field.

## Gates

None run: no code. `scripts/check-records.sh` (docs-only). Narrative-only: no `record-claim` block owed.
