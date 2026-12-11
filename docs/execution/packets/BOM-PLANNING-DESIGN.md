# BOM-PLANNING-DESIGN — parts lists, nested structures, a shortage list and light planning as generic blocks, designed

Status: DRAFT (design; design read owed)
CI tier: docs
Design only, no product code · no Critical path touched · stops: none.
Base `origin/packet/TRAIN-3` `c3910fd22` (migration top 0140; operation rung 108, query rung 19, surface rung 106).
Design note: [`docs/design-notes/BOM-PLANNING.md`](../../design-notes/BOM-PLANNING.md).

## Summary

Four blocks, three new Customize members and one platform capability. Block 1 ("fill lines from a linked record ×
quantity") already runs as X29-S1 line fill and is JSON-only; the work is a member, form and drafter kind, plus append,
round-up and multi-level. Block 2 is new: a line may link to a record of its own type, kept acyclic under a lock,
exploded by one recursive query, with cost rolled up on read. Block 3 extends the REPLENISHMENT Buying worklist so that
Customize-built work records count as committed or on order. Block 4 is a planner that runs on read and drafts purchase
orders and work orders when a person confirms. The planner is fenced by the digest the person saw and is replay-safe.

## Claims

1. No block moves stock or money; drafts are released by a person as today (note §7 I7).
2. No structure cycle can be stored, including under concurrent writes and restores; an explosion that meets one refuses (I4).
3. Multiplied quantities are exact and rounded once, at the leaf (I2).
4. A withheld or archived input refuses or withholds; never a partial explosion, figure or plan (I6).
5. Plan → draft → plan proposes nothing new; a retried draft press drafts nothing twice (I8, I10).
6. Planning's projected for today equals the Buying worklist's for every item (I9).

## Decisions

- Build on X29 line fill rather than a new copy engine (it is proven, six expected-red controls).
- Phase-like work stays a linked record; line tables still do not nest (ROLLUPS §5); the self-link is on the line.
- The planner runs on read, with no stored run; a digest fences the press (note D11).
- Valuation is not designed here; seams with INV-VALUATION are named in note §11. The receipt of a made item (BOM-8) is outside this split.
- MFG-GAPS (MFG-AUDIT-1 `cc55d8d02`) is mapped row by row in note §1.1. The production seam with INV-VALUATION `2dd62ca90` (`declareProduction`) is in §11.

## Packet split (note §9)

BOM-1 fill member (1 d, —) · BOM-2 append + round up (0.5-1 d, BOM-1) · BOM-3 structure (1-1.5 d, —) · BOM-4 deep
fill (1 d, BOM-2 + BOM-3) · BOM-5 item flow (1 d, —) · BOM-6 plan read + item lead time/supplier (1-1.5 d, BOM-3 +
BOM-5, mount chain) · BOM-7 plan draft (1 d, BOM-6 + BOM-1). Wave 1: BOM-1, BOM-3 and BOM-5 in parallel. None needs a SQL
migration. None is in the Critical set, but BOM-6 rebuilds the release lineage. Named seam outside this split: BOM-8,
the receipt of a made item, which is INV-VALUATION P9 (Critical).

## Controls

Sixteen expected-red mutations are named per packet in note §10, against oracles O1-O6. Each build packet owes its own.

## Owner decisions

D1-D20 in note §12, each with a recommended choice; the design proceeds on them.

## Gates

Docs only: `scripts/check-records.sh`. No CI dispatched, no PR (as chartered).

## Test it yourself

Read note §0 and §13. Check that every block is generic, that a person confirms every draft, and that the cycle refusal
names its path.
