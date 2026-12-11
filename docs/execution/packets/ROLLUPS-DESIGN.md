# ROLLUPS-DESIGN — totals over linked records, totals of totals, time and stock as sources, designed

Status: DESIGNED
Design only, no product code · docs only · no Critical path · stops: none. LIGHT (owner 2026-12-10): no separate design read.
Base `origin/main` `506750fd6` (migration top 0137, query reader top 18).
Design note: [`docs/design-notes/ROLLUPS.md`](../../design-notes/ROLLUPS.md).

## Summary

The generic "total over records linking here" block already exists (G13, `addDerivedValue` `total` over a link, with
state/choice `where` and a date window, on read). The fab walk's real gaps are: a total of a child's total (G1), divide
for percent complete (G2), time entries as a source (G3, migration), stock slips as a source (G4, migration,
Critical), and stored totals (G5, not recommended). Line tables do not nest (`normalize.ts:2306-2315`); a phase is a
linked record. All amounts are displayed on read, never posted.

## Decisions

- On read, not stored: a repointed link, an archived or edited record is right on the next read; stored totals carry
  CUSTOMIZE-6's repoint hazard (owner Q1).
- Slice 1 = total of totals, one level, fixed currency only, withheld unless both child lists are readable; a
  validation on a nested total refused until slice 1b. No migration, no one-way door: PART 2 builds it.
- Slices 3 and 4 need migrations; slice 4 cost needs a permission ruling (Q3).
