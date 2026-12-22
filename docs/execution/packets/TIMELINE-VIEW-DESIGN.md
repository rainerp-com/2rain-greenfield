# TIMELINE-VIEW-DESIGN · A timeline (Gantt) of records grouped by a link, and a start page and favourites per person

Status: DESIGNED
Design only, no product code, no migration · tier: none (docs) · Critical paths touched: none · stops: none.
Base `origin/main` `506750fd6`. Design note: `docs/design-notes/TIMELINE-VIEW.md`. LIGHT (owner, 2026-12-10): no
separate design read; one code review after the build.

## Summary
A new generic Customize block `addTimelineViewRevision` writes the already-served `calendarResourceRows` layout with a
`relatedInterval` source: rows are the records a link points to, bars are the records' start/end. No query,
permission, rung or migration in slice 1. Progress fill, dependency arrows (with and without a dependency block) and
drag-to-reschedule through the record's own update operation are later slices. Per-person start page and favourites
are personal platform state (one migration), not a release member.

## Claims
- The runtime for a related-interval timeline exists and is served at reader 79; only the authoring member is missing
  (note section 2).
- Slice 1 mints nothing, so it cannot widen a grant; the gateway's per-dependency checks govern every read.

## Slices
1 member + form + drafter; 2 % done (rung); 3 dependency block then arrows (rung); 4 drag; 5 start page + favourites
(migration, next number at merge).

## Decisions (one line each)
- D1 new member, same layout as booking rows; D2 `custom_gantt_` prefix; D3 rows by record ID; D4 favourites are not a
  release member. Owner questions with recommended answers: note section 9.
