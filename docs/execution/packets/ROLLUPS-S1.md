# ROLLUPS-S1 — a total may add a total of the records that link to it (a project adds its phases' material cost)

Status: AMENDED (integrates on TRAIN-2; full CI rides TRAIN-3)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48605169133
(Green exact full on branch tip b0a3bf48e, which carries code tip f92aaca35: merge(main) plus the rollups-nested shard move to postgres-72; this line is recorded in the next, docs-only commit.)
Design `docs/design-notes/ROLLUPS.md` §4 and §7 slice 1 (LIGHT: no design read; one code review after the build). Base
`origin/main` `506750fd6` plus `packet/ROLLUPS-DESIGN`. No migration (next on main stays `0138`). No Critical path.
Query reader rung `NESTED_AGGREGATE_QUERY_READER` = 19 (`renumber-rungs --base origin/main`: already follows main).
Stops: none. Amounts are displayed totals computed on read; nothing is posted.

## Claims

1. `addDerivedValue` `total` over a link may name, as `aggregandFieldId`, a total of the linking record type declared
   earlier (sum, min or max). The binder compiles it as `aggregandTotal` (the inner `CompiledRollup`) in place of a
   field (`line-totals.ts`, `bindLineTotals`); precision is the inner precision plus the outer maximum's digits.
2. Refused by name: a total that is not of the records counted ("A total of totals reads a total of the records it
   counts."); a windowed inner total ("without a date window": its ends are child dates no authorizing list
   selects); a twice-nested inner; a stored-currency inner ("fixed-currency amounts only"); over
   lines rather than a link; a validation rule reading it ("A rule cannot read a total of totals yet: …"), because a
   grandchild write locks its parent, not the grandparent.
3. Runtime (`module-runtime-interpreter.ts`, `rollupSubquery`): the inner total is computed once per child row in a
   `CROSS JOIN LATERAL`, correlated to that child, with the same archive, same-company and viewer-scope predicates at
   both levels; an inner malformed child refuses the outer total (B5).
4. The gateway reads the total only when the viewer may list the children AND the inner total's lines; otherwise it
   is withheld, never partial (`semantic-query-gateway.ts`).
5. `parseCompiledRollups` admits `aggregandTotal` only on a link sum/min/max without a field and never nested twice.
6. Floors: compiler, release registration and the runtime view raise the query floor to the nested rung.
7. `addLineTable` on a line table is refused in words ("make it a record type that links here") instead of failing at
   normalization (`CANON_RELATION_PARENT_TOPOLOGY_INVALID`).
8. Approval text: "as the sum of “Material cost” over the live Visit records that link to it". Drafter guidance names
   the total of totals (rule 12: guidance only; no new patch kind, no schema change).

## Tests and controls

- `test/unit/rollups-nested.test.ts` (in `test:unit`): binder, pinned shape, parse refusals, compiled floor, refusals,
  approval text.
- `test/postgres/rollups-nested.test.ts` (shard `postgres-71`; 86 does not exist on main and a new shard edits `.github/`): two companies; 100 + 50 and 25 → 175, an archived
  1000 line, another project's 3000 and South's 7 never count; edit 50→60 → 185; archived visit → 12 h; South reads
  7 / 32; without the materials list the total is withheld and the plain hours total still shows.
- `test/evidence/ROLLUPS-S1.expected-red.json`: six reds, all reproduced with `check-expected-red.sh --run` — inner
  correlation, archive at both levels, inner list authorization, validation refusal, windowed inner refused, query floor (the binder flag; a
  single disagreeing floor site is already refused by the compiler's cross-projection check).
- Re-pointed at the refactored text: G13 `g13-archived-excluded`, LINE-TOTALS s1 `total-parent-join` and
  `total-withheld`. Local: typecheck, build typecheck, prettier, eslint, `test:unit` (1392, green after one fix).

## Code review (one, after the build)

- Fixed: a windowed inner total read child dates neither authorizing list selects (now refused, red
  `rollups-inner-window-refused`); the inner total was found only when its ID sorted first (totals of totals now
  bind after every plain total; test "whatever order its IDs sort in").
- Filed, not fixed (nit, announces nothing wrong): an inner total over its precision is added into the outer sum
  without the inner overflow refusal; the outer value is still exact.

## Fix round 1 (review verdict FIX 1, orchestrator ruling: fix, then merge)

- Defect: a total of totals whose inner total runs over a self-link (a phase under an optional parent phase;
  "Sub-phase hours", then the project sums it) bound and compiled, but `parseCompiledRollups` refused it (the
  `inner.lineEntityId === entry.lineEntityId` clause), so the catalog was refused whole on first lookup and one such
  total broke every query of the release.
- Fix: dropped the reader clause in `line-totals.ts`. Unsafe? No: the read joins the two levels under distinct aliases
  (`rollup_line_N` and `rollup_line_N_inner`, each inner total correlated to its own child row), and the PostgreSQL
  test below returns the right sums, so the binder keeps admitting the shape.
- Binder and reader cannot disagree again: unit test "a total of totals over a self-link binds, compiles, and the
  reader parses what the binder wrote" round-trips bind, compile, then parse of the pinned catalog entry. PostgreSQL
  test "over a self-link ... returns the right sums": project of phase A (1h; sub-phases B 2h and C 4h) and D (8h)
  reads Sub-phase hours 6 on the project and on A.
- Cost (review "Cost" a): a nested total visits outer maximum x inner maximum lines per read. The binder now refuses
  a product over `NESTED_LINE_CEILING` = 1,000,000 with "A total of totals may read at most 1000000 lines in all
  (its records times each record's lines): lower the maximum lines of this total or of the total it adds." The ceiling
  is 1,000,000, not 200,000: the default maxima (1,000 x 1,000) must stay admitted; only a raised maximum (up to 100,000
  each) can reach it. Unit test covers the refusal.
- Local PostgreSQL ran through a scratch docker shim (`scripts/dev/fake-docker.sh` is still not in the repo).

## Integration fix (2026-12-10)

- Merged `origin/packet/TRAIN-2` `d4b60881` (two-parent; `package.json` by `regen-shared`; drafter guidance keeps
  TRAIN-2's divide text plus the total-of-totals clause). No migration or rung to renumber.
- Cause: claim 7 refuses `addLineTable` on a line table at apply; FAB-GAPS-2's audit step A04 pinned the older truth
  (accepted at apply, refused at compile with `CANON_RELATION_PARENT_TOPOLOGY_INVALID`).
- Ruling (b), deliberate: the shape never compiled; the audit's row 1 names "the owner-facing refusal at apply" as
  its close. A04 now expects `unsupported` with the exact text; row 1 and the A04 step row in
  `docs/execution/audits/FAB-PROJECT-GAPS.md` say so. No product code changed. Row 3 / B09 unchanged (its probe keeps
  B07 out of the chain, so it still refuses for a missing inner total; re-probing it is FAB's next audit pass).
- Local on the merge: typecheck, eslint, prettier, `test:unit` 1518/1518 (fab-project-discovery 49/49, rental 52/52,
  fab-gaps-2 14/14), `test/postgres/rollups-nested.test.ts` 2/2, `check-expected-red.sh --run` 6/6 red and restored.

## Decisions

- On read only (design Q1). Totals of derived totals, deeper nesting, and validations on nested totals are later
  slices (1b); time entries and stock slips are slices 3–4 (migrations).
- Local PostgreSQL ran through a scratch docker shim (the prompt's `scripts/dev/fake-docker.sh` is not in the repo).

## Test it yourself (under ten minutes)

`corepack pnpm dev`, sign in as manager, **Customize**:
1. Add record type **Project** (Name). Add **Phase** (Name, Planned hours: decimal 2, required) with a link to
   Project. Add a line table **Materials** on Phase (Item, Cost: decimal 2, required).
2. Ask the assistant: *"On Phase, total the Cost of its Materials as Material cost. On Project, total the Material
   cost of its Phases, and their Planned hours."* Approve and activate.
3. Make a project, two phases, materials 100 + 50 and 25: the project shows **175.00** and the phases' hours.
4. Archive the 25 line: the project shows **150.00**.
