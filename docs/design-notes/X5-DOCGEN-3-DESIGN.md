# X5-DOCGEN-3 — design addendum: raise one record per source line; the built-in purchase order as a target

Status: FOLDED 2026-12-11 (design read `docs/execution/reviews/X5-DOCGEN-3-design-read.md` amendments 1-9 folded;
orchestrator ruling: GO 3a and 3b, 3c not ruled). Amends `docs/design-notes/X5-DOCGEN.md` §1 ("tenant-built types
only") and §8 row 4. Answers `docs/execution/packets/X5-DOCGEN-3.md` D1-D7. Sources: MFG-AUDIT-1 read am. 3, 7.

## Decision

1. **Two slices built, one not ruled.** 3a per line, tenant types; 3b built-in target, purchase order first (= S13a).
   3c (built-in sale order source, S13b) is out of this branch and needs its own read (am. 10, §3c below).
2. **Per line (3a).** `create.perLine: { relation }`: the press is on the source header; one target record per live
   line of `relation`, raised from the first un-raised lines in line order (§Cap). One press = one transaction (§Batch).
3. **Once-store (am. 1, 2).** "Raised from" is stored, not inferred from a back link (§Store). The key is what was
   raised from what: (tenant, environment, company, source record, source line or none, target record type). It holds
   for header raises too, so a back link is no longer what makes "once" hold.
4. **Built-in targets are admitted by declaration, not by name (am. 9).** A first-party module declares, on its own
   create operation, `generationTarget` with an allow-list of the header and line fields a raise may fill (§3b).
5. **Back link on a built-in target: D2(b).** `backLink` is optional only on a built-in target; provenance is the
   once-store row ("Raised PO-000123" in the press result); the PO page shows nothing until S8d.
6. **Inserts classing is not this branch's (am. 8).** The proof that a raised header is counted by a parent total
   through the back link (not only its lines), and `capability-inserts.ts` classing docgen `create` as `none` (`bill`
   unchanged), belong to the FAB F1 integration lane (MFG am. 7), its one owner. 3a does not stop on it.
7. **Stock transaction target: out** (MFG am. 3; finished goods in is INV P9 / BOM-8).

## Store (am. 1, 2) — migration, Critical

`platform.docgen_raised_records` (one new migration; renumbered at merge): `tenant_id, environment_id,
legal_entity_id, source_entity_id, source_record_id, source_line_id NULL, target_entity_id, target_record_id,
operation_id, request_key, raised_at, released_at NULL`. Unique partial index on (tenant, environment, company, source
record, coalesce(source line, nil UUID), target entity) WHERE `released_at IS NULL`. RLS enabled and forced, no
policy, no table grant: only three SECURITY DEFINER functions, tenant and environment from the trusted context:

- `platform.docgen_record_raised(rows jsonb)`: insert-only, in the target create's transaction (under the press
  lock); a second live row for one key is a unique violation, raised as `docgen.alreadyRaised` (the floor if the lock
  is ever bypassed).
- `platform.docgen_raised_for(company, source)`: the live rows of one source (the press's "already raised" read).
- `platform.docgen_release_raised(target table, target entity, ids)`: releases rows only for targets the definer
  itself reads as archived in that table; a live target refuses `docgen.releaseRefused`. So an archived raised
  record lets its line be raised again, and nothing can release a live one.

The generation's operation ID is recorded for provenance only, never keyed: retire and declare again, and the press
raises nothing new (control). `repeat: 'eachPress'` writes no row (it is not once). The advisory lock stays per
source record (tenant, environment, company, source), not per generation and not per line, so two buttons on one
source serialize and two concurrent presses raise one set (control).

## Batch (am. 3)

One press = one receipt (the target create's receipt under the press's request key, as slice 1) and one transaction
holding N target creates. Record IDs come from (operation, request key, source line), so a retry replays the receipt
and a fresh key cannot collide. Each create runs the target's own create path (numbering, derivation, validations,
write invariants, line inserts, its own change document); the first is the receipt's command, the others are
persisted as further accepted commands in the same transaction (one invocation row and change document each). Any
refusal rolls back every record. Source lines are read before the lock on a separate connection (the plan); under
the lock the press re-reads the header revision, each planned line's revision and liveness, and the store: a line
edited, archived or raised by another press since the plan refuses the whole press (`Something changed …; try
again.`, or `Nothing new to raise` when every planned line was raised meanwhile). Red: a line archived between plan
and lock refuses and commits nothing.

## Stored shape (am. 4)

Member: `target.create.perLine?: z.strictObject({ relation: id })`. Compiled: `perLine?: { relationId }`. A header map
`from` may name a stored field or link of the source header **or** of the `perLine` line type: canonical field IDs
name their own record type, so no `line.` prefix and no parser change (the strict map stays `{from, to}`).
Refused at apply: `perLine` with `lines` (3a: "Raise one record per line copies line values into the record; choose
one of the two"), with `repeat: 'eachPress'`, or naming a table that is not a line table of the source. Surface reader
rung `DOCGEN_PER_LINE_SURFACE_READER` (next free, renumbered at merge; a runtime that cannot parse `perLine` refuses
the release). Replay fixture: a `perLine` member replays verbatim. Preview: "**Raise work order** on **Sale order**:
creates one **Work order** for each line of **Lines** (up to 25 a press), copying … Pressing again raises only lines
not raised yet."

## Cap (am. 5)

A press raises the first 25 un-raised live lines in line order (line number, then ID). Lines beyond stay for the next
press, and the result says so: `Raised 25 work orders; 7 lines are left, press again.` A 26-line order is raised in
two presses; nothing is ever unreachable. With no un-raised line: `Nothing new to raise on SO-12.`

## Company (I4, am. 6)

The target lands in the source's STORED company (read under the module role, never the request scope). Controls:
"company from the request scope → red" for the per-line case and for the purchase order; and a person holding
purchase order create only in another company is refused in the source's company.

## Permissions (am. 7)

Tenant targets: unchanged — the minted generation grant (a copy of the target's create grant) and the source get
(D3 pins it). **Built-in targets only:** the executor also checks, at the press, against the **current** policy (not
the apply-time copy), the target's own create grant in the source company, and, when the raise writes target lines,
the line create grant (`purchase_order_line_create` is its own grant). A raised PO lands in Draft, unapproved; PO
approval and cancel rules apply untouched. Cost fields are not in the PO allow-list (§3b), so no cost mapping exists.

## 3b — the built-in purchase order (am. 9)

- **Key:** `generationTarget` on a v6 create operation: `{ fields: id[], lines?: { relation: id, fields: id[] } }`,
  the allow-list of header and line fields a raise may fill. Read by the binder only (apply and compile); not
  projected, so it takes no operation reader rung. The `documentGenerations` entry for a built-in target (no
  `backLinkRelationId`) takes `DOCGEN_BUILT_IN_SURFACE_READER`.
- **Where:** the purchasing definition's own `purchase_order_create` declares it. `builder.ts` needs no edit (it
  merges operations verbatim). No platform file names the purchase order, so the first-party-names baseline is
  unchanged. The binder admits the key only on a non-`custom_` entity: a tenant type carrying it refuses (red).
- **PO allow-list:** header supplier party, currency, expected date, notes, receive-into; lines item, ordered
  quantity. Not listed, so refused at apply: number, status, order date (see below), unit price (cost, owner's "who
  sees cost" ruling), received or billed quantities, approval and totals. The required order date is the press's
  server instant (the PO's own default for a person's create when one exists; else the executor writes the instant).
- **Cost deadlock:** none. The PO's required inputs (supplier, order date, currency; line item and quantity) are
  filled without a cost field; unit price is optional and refused.
- **Second writer:** BOM-PLANNING BOM-7 also drafts POs through `purchase_order_create`; it must use this admitted
  path and grant rule (filed for BOM-7's charter).

## 3c (am. 10) — not built

One line pending its own read: `perLine` over built-in sale order lines is out until 3c is ruled; the SERVICE-DIST
note points here (S13b) instead of rewriting S13.

## Walk, assistant, base (am. 11-13)

- Walk: MFG-GAPS and its walk test live on MFG-AUDIT-1, so no flip is recorded here. C03, C03b, F03 move from
  missing to JSON-only (not closed) until the Raise form and drafter ship in CUSTOMIZE-FORMS-1 re-landed, whose form
  carries `perLine`. Pins that move: the "record type you built" sentence (now names built-in admission) and D13's
  "offer a first-party target" mutation (the drafter still offers none in this branch).
- Assistant: may propose the block for a person to approve; a raise is confirmed as the target's create is (tenant)
  and, into a purchase order, always by a person (`humanRequired`), the recommended preset.
- Base: this branch stays stacked on X5-DOCGEN-2 (reverted on TRAIN-3) per the charter "continue from its tip"; it
  lands only after X5-DOCGEN-2 re-lands (no rebase here).

## Invariants

- I1 A press never doubles: per (source, line, target type) at most one live raised record — the store's index.
- I2 All-or-nothing per press; a refusal names the line or the change and commits nothing.
- I3 No side door: every create, line insert, number and check runs inside the target's own create operation; X5
  never moves a lifecycle past landing (Draft PO). Posting: none.
- I4 Same company: the target lands in the source record's stored company.
- I5 (3c, not built) A built-in source reads under its own get grant.

## Tests and expected-red controls (`test/evidence/X5-DOCGEN-3.expected-red.json`)

- 3a: repeat press raises nothing new (drop the line from the store key → doubles); two concurrent presses raise one
  set (drop the advisory key and the index's line column → doubles); retire, redeclare, press raises nothing (key by
  generation → doubles); one refused line commits none (commit per line → partial); a line archived between plan and
  lock refuses (skip the re-read → raised from an archived line); 26 lines raise 25 then 1 (drop the cap → 26 in one
  press); company from the request scope → red.
- 3b: raise without PO create grant refuses (skip the current-policy check → red); PO create only in another company
  refuses; raised PO lands Draft with its own number; a field outside the allow-list refuses at apply; a tenant type
  carrying `generationTarget` refuses.

## Out of scope

Stock transaction targets (E05), approve/confirm on a target, generation without a press (X2), cross-company raise,
built-in targets other than the PO, a back link on a built-in target before S8d, the Raise form and drafter
(CUSTOMIZE-FORMS-1), credit notes, cost-field mapping (owner ruling), 3c.
