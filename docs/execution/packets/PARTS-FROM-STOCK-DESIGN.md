# PARTS-FROM-STOCK-DESIGN — lines on a Customize-built record take parts from stock, designed

Status: DESIGNED
Design only, no product code · docs only · Critical paths touched: none · stops: none.
Base `origin/main` `79fdcdac3` (migration top 0127, operation reader top 44).
Design note: [`docs/design-notes/PARTS-FROM-STOCK.md`](../../design-notes/PARTS-FROM-STOCK.md).

## Summary

One generic member, `declareLineStock` ("Lines take stock"). It works on any company-owned record type with a lines
table, such as a repair order, fabrication job or handyman call. It maps a line Item link, a quantity field and a
Location link (on the line or the header). The business chooses when stock leaves (`take`: a move, per line or a
button) and which moves need every part back (`putBackOn`), with or without cost. It mints a parts slip and a parts
return beside the host on the existing `documentStock/v3` binding, adds a draft step that fills a slip from the
outstanding lines, and adds an X3 guard operand that keeps the host's moves in step with the stock.

## Claims

1. A tenant type reaches the existing stock posting without a kernel change or a new SQL migration (note §2, §3 B).
2. Binding stock on the host itself is refused, because it would weaken five kernel invariants (note §2.2).
3. Stock moves only on a person's confirmation, whatever trigger the business picks (note §4.4, door D2).
4. Lines without an item, or with a Non-stocked item, never reach a slip (note §4.3, control C3).
5. Concurrent takes, reopen during a waiting slip and double posts are each serialized or refused (note §5.2, C1, C6, C7).
6. A quantity cut is a full return plus re-take in v1. A line-level return is optional slice 6 (Critical, door D3).
7. Price stays on the host's lines for X5-DOCGEN `bill`. Cost is the frozen relief for X22 on the same cost object (note §9).

## Decisions

- Option B (minted slips) over A (host binding), C (partial return now) and D (workflow posts). Reasons in note §3.
- The draft capability `lineStockDraft` is a provider route, not the posting kernel, so slices 1–5 touch no Critical path.
- Recorded `ids`, as `bindRatePlan` does. An authored `ids` is refused.
- `withCost` maps to `movingAverage`. The drafter proposes it because X22 refuses unvalued issues against managed stock.
- Base unit only in v1 (X39 follows).

## Slices

1 button take, quantity only · 2 put back and cut · 3 with cost · 4 move and per-line triggers, `putBackOn`, guard
operand (rung 45 provisional; migration 0128 only if the guard reader is SQL) · 5 drafter · 6 optional line-level
return (`documentStock/v4`, provisional 0129, Critical). Migration and rung numbers are provisional, and the
orchestrator assigns them.

## Controls

The design names C1–C11 (note §12). Each is a mutation that must turn a named test red, owed by the slice that builds
it.

## One-way doors for the owner

D1 member name and shape · D2 person-confirmed stock only · D3 cut = full return and re-take · D4 price on host lines,
cost on slips · D5 recorded IDs · D6 base unit. The recommendations are in note §11.

## Gates

Docs only: `scripts/check-records.sh`. Prettier run on both files.

## Test it yourself

Read note §1 (RP-4 scenario) and §7.2 (what the mechanic sees). Check that the rulings hold: the block is generic,
the business decides when stock moves, the refusals are plain, and the drafter can propose it.
