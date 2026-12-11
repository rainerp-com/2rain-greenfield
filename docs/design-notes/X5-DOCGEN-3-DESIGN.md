# X5-DOCGEN-3 — design addendum: raise one record per source line; built-in targets and sources

Status: DRAFT, design read owed. Docs only, 2026-12-11. Answers `docs/execution/packets/X5-DOCGEN-3.md` (STOP
record, same branch, D1-D7). Amends `docs/design-notes/X5-DOCGEN.md` §1 ("tenant-built types only") and §8 row 4.
This is the rewritten section SERVICE-DIST-GAPS S13a/S13b were waiting for. Sources: MFG-AUDIT-1 read am. 3, 7 and
build order (S13a -> S13b in wave 4, after the BOM-6 -> S8d -> S8c mount chain).

## Decision

1. **Three slices, in dependency order, not one.**
   - **3a per line, tenant types (now, wave 2):** `create.perLine: { relation }` on `declareDocumentGeneration`.
   - **3b built-in target, purchase order first (= S13a, wave 4, after S8c):** record D1 + D2(b) + D5 adopted.
   - **3c built-in source, sale order header (= S13b, after 3b):** record D3 adopted; mount chain, Critical.
2. **Per line (3a).** The press is still on the source header; one target record per live line of `relation`.
   Header map reads the header; `line.<field>` reads the line. One press = one transaction: all eligible lines raise or
   none does. Cap 25 lines per press (refused above, with the count). `perLine` with `repeat: 'eachPress'` is refused
   at apply (a per-line raise is once per line by definition).
3. **Once-key** becomes (tenant, env, company, generation, source record, source line); the line is null for a
   header raise, so existing keys are unchanged. A repeat press raises only lines with no live raised record and says
   "Nothing new to raise" when there are none. A line archived after its raise leaves the raised record alone.
4. **Built-in targets are admitted by declaration, not by name.** A first-party module marks an operation
   `generationTarget: true` on its own create (person-facing input only). The PO module declares it first; docgen
   reads the flag, never a type list. Mappable fields = that create's person input; system fields (number, status,
   totals, received/billed quantities, approval) refuse at apply with a plain sentence.
5. **Back link on a built-in target: D2(b).** `backLink` is optional only when the target is built-in; provenance
   comes from `generated_document_sources` (0060): the source shows "Raised PO-000123"; the PO shows nothing until
   S8d lets a tenant link live on a built-in type, then `backLink` is added additively.
6. **Inserts classing (MFG am. 7).** 3a first proves, with a test, that a raised record and its lines go through the
   target's generic create (header lock, 100-line maximum). With that proof, `capability-inserts.ts` classes docgen
   `create` as `none` (as line fill is), so a raised work order keeps its Materials total. Without it, 3a stops.
7. **Stock transaction target: out** (MFG am. 3; finished goods in is INV P9 / BOM-8).

## Generic building block

The existing `declareDocumentGeneration` member (Customize "Raise" form, X5 slice 4 for the form/drafter; F07 stays
JSON-only until then, MFG read contradiction 6). `perLine` is one optional key; `generationTarget` is one flag any
first-party module can set. No manufacturing or purchasing screen.

## Invariants

- I1 A press never doubles: per (generation, source, line) at most one live raised record.
- I2 All-or-nothing per press; a refusal names the line and commits nothing.
- I3 No side door: every create, line insert, number and check runs inside the target's own create operation; X5
  never moves a lifecycle past the landing state (Draft PO; no confirm, approve, receive, post). Posting: none.
- I4 Same company: the target lands in the source record's company; cross-company raise refuses.
- I5 The built-in source's action reads the source under its own get grant; gate states are its own lifecycle states.

## Permissions

- Raise requires: source get, the generation grant (minted, copy of the target's create grant, as slice 1) **and**
  the target's own create grant in the source company. A PO lands unapproved; PO approval rules apply untouched.
- Mapping a field classified as cost (or behind a cost permission) refuses at apply until the owner's "who sees
  cost" ruling (MFG am. 4).

## Tests and expected-red controls owed (`test/evidence/X5-DOCGEN-3{a,b,c}.expected-red.json`)

- 3a: repeat press raises nothing new (drop the line from the once-key -> doubles); one line refusing commits none
  (per-line commit -> partial); 26 lines refuse (drop the cap -> red); raised work order keeps its Materials total
  (keep `generatedTarget` classing -> red). Walk: C03, C03b flip; whole MFG walk re-run after train merge.
- 3b: raise without PO create grant refuses (skip the check -> red); raised PO lands Draft with its own sequence number
  (call confirm in the raise -> red); a system field in the map refuses at apply. Walk: F03 flips.
- 3c: the action on the built-in sale order is readable and runnable only under the sale order's own grants (RLS red);
  first-party-names baseline edit disclosed (Critical). Walk: C02 flips.

## Out of scope

Stock transaction targets (E05), approve/confirm on a target, generation without a press (X2), cross-company raise,
built-in targets other than the PO until their module sets the flag, a back link on a built-in target before S8d,
the Raise form and drafter (X5 slice 4), credit notes (slice 4), cost-field mapping (owner ruling).
