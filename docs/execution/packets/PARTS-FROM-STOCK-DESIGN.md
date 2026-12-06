# PARTS-FROM-STOCK-DESIGN — lines on a Customize-built record take parts from stock, designed

Status: AMENDED
Design only, no product code · docs only · this packet touches no Critical path; slices 1–4 will (note §10) · stops: none.
Base `origin/main` `79fdcdac3` (migration top 0127, operation reader top 44).
Design note: [`docs/design-notes/PARTS-FROM-STOCK.md`](../../design-notes/PARTS-FROM-STOCK.md).
Design read: [`docs/execution/reviews/PARTS-FROM-STOCK-design-read.md`](../reviews/PARTS-FROM-STOCK-design-read.md)
(BUILD WITH AMENDMENTS). All 18 items adopted, A5 and A7 with a different mechanism. Each is checked against
`origin/main` in note §13.

## Summary

One generic member, `declareLineStock` ("Lines take stock"). It works on any company-owned record type with a lines
table, such as a repair order, fabrication job or handyman call, in the business's own word (`noun`). It maps a line
Item link, a quantity field, an optional unit field and a Location link (on the line or the header). The business
chooses when stock leaves (`take`: a move, per line or a button), which moves need every line settled (`settledOn`)
and which need everything back (`putBackOn`), with or without cost. It mints a slip and a return beside the host on
the existing `documentStock/v3` binding, with no create path except a draft step that fills a slip from the
outstanding lines. Guards keep the host's moves and line edits in step with the slips.

## Claims

1. A tenant type reaches the existing stock posting without a kernel change or a new SQL migration (note §2, §3 B).
2. Binding stock on the host itself is refused, because it would weaken five kernel invariants (note §2.2).
3. Stock moves only on a person's confirmation, whatever trigger the business picks (note §4.4, door D2).
4. Lines without an item, with a Non-stocked item, or with a quantity of zero or less never reach a slip (note §4.3,
   C3, C21).
5. Nobody can make or edit a slip by hand. A stray slip line counts against its host as "to put back" (note §4.2,
   C12, C13).
6. Concurrent takes, line edits and reopen while a slip waits, and double posts are each serialized or refused
   (note §5.2, C1, C6, C7, C15).
7. A quantity cut is a full return plus re-take in v1. If the re-take fails, the record cannot pass a `settledOn`
   move (C14). A line-level return is optional slice 6 (Critical, door D3).
8. A slip moves stock as of the day it was prepared and expires at the end of that business day (door D7, C17).
9. Price stays on the host's lines for X5-DOCGEN `bill`. Cost is the frozen relief for X22 on the same cost object
   (note §9).

## Decisions

- Option B (minted slips) over A (host binding), C (partial return now) and D (workflow posts). Reasons in note §3.
- The draft capability `lineStockDraft` is a provider route, not the posting kernel.
- Recorded `ids`, as `bindRatePlan` does, stem by line table. An authored `ids` is refused.
- `withCost` maps to `movingAverage` and is fixed once published. The drafter proposes it because X22 refuses
  unvalued issues against managed stock.
- Base unit only in v1; a mapped line unit that differs refuses (X39 follows).

## Slices

1 button take, quantity only, the `lineStock` operand on reader rung 92 (corrected by the confirming read, N3: G13
cannot count capability-written slips), reopen guard and line-edit rule · 2 put back, cut and `settledOn` · 3 with
cost · 4 move and per-line triggers, `putBackOn` with `allBack` · 5
drafter · 6 optional line-level return (`documentStock/v4`, provisional 0129). Slices 1–4 are Critical
(`engines.manifest.json`, `release-activation.ts`). Migration and rung numbers are provisional, and the orchestrator
assigns them.

## Controls

The design names C1–C23 (note §12). Each is a mutation that must turn a named test red, owed by the slice that builds
it.

## One-way doors for the owner

D1 member name and shape · D2 person-confirmed stock only · D3 cut = full return and re-take · D4 price on host lines,
cost on slips · D5 recorded IDs by line table · D6 base unit · D7 time of the movement · D8 costing fixed, what
retirement leaves live · D9 host as a ledger cost object. The recommendations are in note §11; the design proceeds on
them.

## Gates

Docs only: `scripts/check-records.sh`. Prettier run on both files.

## Test it yourself

Read note §1 (RP-4 scenario), §4.4 (a failed re-take) and §7.2 (what the mechanic sees). Check that the rulings
hold: the block is generic, the business decides when stock moves, a person confirms every move, and the sentences
are plain.
