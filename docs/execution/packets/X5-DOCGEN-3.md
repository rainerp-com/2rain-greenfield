# X5-DOCGEN-3 — Raise from the built-in sale order, into the built-in purchase order, one record per source line

Status: STOP — design read owed (no code; STOP (d): the X5 design does not define built-in sources/targets or per-line generation)
CI tier: full (pending)

Cloud lane, 2026-12-11, `packet/X5-DOCGEN-3` from `origin/packet/X5-DOCGEN-2` `738400936`, `origin/packet/TRAIN-3`
`5ea65f0fd` merged (two-parent). MFG-GAPS block 3 (C02, C03, C03b, F03, F07; E05 dropped). Narrative only: no
record-claim block, no controls, nothing run but `scripts/check-records.sh`. Critical paths touched: none.

## Why this stops
- X5-DOCGEN §1 "tenant-built types only"; §8 row 4 lists "first-party sales-order target" with no design. The apply
  check `documentGenerationProblem` (`canonical-model/src/document-generation.ts:332-347`) refuses any non-`custom_`,
  non-company-owned or line type as source or target by design.
- SERVICE-DIST-GAPS S13a (built-in target) and S13b (built-in source) are ruled "Build only after their section is
  rewritten" (`SERVICE-DIST-GAPS-DESIGN-design-read.md:3`, ruling :204). No design defines raising per source line.
- MFG read amendment 3 drops E05 (docgen into a stock transaction; finished goods in is INV P9 / BOM-8); amendment 7
  (capabilityInserts classes docgen `create` as `generatedTarget`) is unanswered. Both change this slice's scope.

## Design (design read owed) — proposed, not built
D1 **Built-in target = purchase order only** (F03). The raise calls the PO module's own create operation as a person's
   create would: the record lands in the PO's landing state (Draft), its number comes from the PO's own sequence at
   that create, its lines go through the PO's own line create (unit, item, company and approval checks unchanged). No
   confirm, approve, receive or post is ever called; the existing PO approval and cancel-while-billed rules then apply
   untouched. Mappable target fields = those the PO's create input admits from a person; system fields (number,
   status, totals, received/billed quantities, approval) are refused at apply with a plain sentence.
D2 **Back link on a built-in target.** `create.backLink` needs a link on the PO to the source; links on built-in types
   are refused today (F04 = block 4, LINK-SET-LATER / S8d, mount chain). Fork for the read: (a) wait for S8d, or
   (b) make `backLink` optional for built-in targets and show provenance from `generated_document_sources` (0060)
   only ("Raised PO-000123" on the source; nothing on the PO). Recommend (b) now, (a) added additively later.
D3 **Built-in source = sale order header** (C02). The button is a declared action on a first-party type: needs the
   tier-B dependency-set admission for an action (same family as S8c/S8d) and the materializer/first-party-names
   baseline edit (Critical). `gate.states` names the sale order's own lifecycle states. The target's back link is an
   ordinary reference from the tenant type to the built-in sale order. The source read grant is the sale order's get.
D4 **Per line** (C03, C03b, F03 per material line). New optional `perLine: { relation }` on `create`: the source is
   still the header record and the press; one target record per live source line, header map reads the header and
   `line.` fields. One press = one transaction: every eligible line raises or none does (all-or-nothing; cap 25 lines
   per press, refused above). Once-key becomes (tenant, env, company, generation, source, source line): a repeat press
   raises only lines with no live raised record and says "nothing new to raise" otherwise, so a press never doubles.
   A line archived after its raise leaves the raised record alone (it is a record, not a draft).
D5 **No side door.** Every target create, line insert, numbering and gate runs inside the target's own operation and
   grant (dedicated generation grant = copy of the target's create grant, as slice 1). A built-in target with an
   approval lands unapproved; X5 never moves a lifecycle past landing. Posting: none (Draft PO posts nothing).
D6 **Stock transaction target: out** (MFG read amendment 3; E05 re-pointed to INV P9 / BOM-8).
D7 **Inserts classing** (amendment 7): a raised record goes through its own generic create (header lock, 100-line
   maximum), so docgen `create` should be classed `none` like line fill; the read rules it before C04/E01 claims.

## Slices proposed (after the read)
1. X5-DOCGEN-3a per line, tenant types only (D4): flips C03, C03b; no Critical path beyond `engines.manifest.json`.
2. X5-DOCGEN-3b built-in PO target (D1, D2b, D5): flips F03; Critical (money, permissions; red = raise without PO create grant).
3. X5-DOCGEN-3c built-in sale order source (D3): flips C02; mount chain, serial with S8c/S8d (Critical).
F07's form and drafter entry stay with CUSTOMIZE-FORMS-1 re-landed (MFG read, contradiction 6).

## Controls owed per slice (expected-red, `test/evidence/X5-DOCGEN-3*.expected-red.json`)
- 3a: repeat press raises nothing new (drop the line key -> doubles); one line refusing commits none (per-line commit -> partial).
- 3b: PO raised without PO create grant refused; raised PO lands in Draft with its own number (call confirm in the raise -> red).
- 3c: action on a built-in type readable/runnable only under the sale order's own grants (RLS red).

## Decisions
- Branch cut from X5-DOCGEN-2 tip, TRAIN-3 merged two-parent (charter); no rebase, no force-push.
- Stopped before code per charter: built-ins and per-line are not in the X5 design.

## Gates
- `scripts/check-records.sh` exit 0 (build mode; one warning: line 4 kept as the charter wrote it). No typecheck or tests run: no code changed. No PR, no queue.

## Test it yourself
- `git show origin/packet/X5-DOCGEN-3:docs/execution/packets/X5-DOCGEN-3.md` — read D1-D7; rule D2 and D7.

## Filed
- MFG-GAPS block 3 still lists E05 and "stock transaction": update with amendment 3 on the next re-record.
