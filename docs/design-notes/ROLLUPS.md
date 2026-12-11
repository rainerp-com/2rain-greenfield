# ROLLUPS · Totals over linked records, totals of totals, and time and stock as sources

Design (cloud lane, 2026-12-10, LIGHT per owner: no separate design read; one code review after the build).
Base `origin/main` `506750fd6` (migration top `0137_booking_start_guard.sql`; query reader top 18,
`PROGRESS_QUERY_READER`). Inputs: `RENTAL-CUSTOMIZE-GAPS.md` (branch `packet/WALKTHROUGH-REAUDIT-1`), CUSTOMIZE-6
("parent path only"), TIME-CLOCK-1 (migration 0133), PARTS-FROM-STOCK-1 (reader 92), G13 filtered aggregates, X12
derived totals. Every amount here is a **displayed total computed on read; nothing is posted**.

**Owner rulings (binding, 2026-12-10).** Generic Customize blocks, never a fabrication feature. Go fast.

## 1. The problem in plain words

A fabrication shop builds a **Project** in Customize. Each project has **Phases** (Cut, Weld, Paint, Install); each
phase has **Materials** lines (item, quantity, cost) and planned hours; technicians clock time on the phase; parts
leave stock on a slip against the phase. Separately, **Change orders** link to the project; only approved ones count.

The owner wants on the project page: planned hours and actual hours (from clocked time), planned material cost and
actual material cost (from stock slips), approved change orders, contract total = quote + approved change orders,
and percent complete.

## 2. What exists today (origin/main `506750fd6`)

The generic block the owner asked for **already exists** for one hop. G13 widened the ADR-0094 on-read total:

| Fact | Where |
| --- | --- |
| A total is sum / count / min / max over (a) a record's lines or (b) **the records that link to it**, with `where` (state or choice filters) and `window` | `packages/canonical-model/src/filtered-aggregates.ts:17-35`, `:113-160`; patch `addDerivedValue` `total`, `packages/customization/src/derived-value.ts:136-147` |
| Drafter already told "of the records linking to it (relationId is their link)" | `derived-value.ts:166` (`DERIVED_VALUE_DRAFTER_GUIDANCE`) |
| Declaration has `materialize: 'onRead' \| 'stored'`; **stored is refused** | `packages/canonical-model/src/line-totals-schema.ts:98-116`; refusal `line-totals.ts:2185-2190` |
| Computed in the get as a correlated subquery; archived children excluded; same company + viewer scope | `packages/postgres-provider/src/module-runtime-interpreter.ts:11853-11928` (archive `:11920`, scope `:11904-11912`) |
| Read only when the viewer may read a list of the children with every field the total reads | `packages/runtime/src/semantic-query-gateway.ts:2092-2128` |
| Child writes on a totalled relation lock the parent and hold `maximumLines` (≤ 100 000); a filtered aggregate also locks on child transitions | `line-totals.ts:2364-2396`, `filtered-aggregates.ts:44-47` |
| Every relation column is indexed (tenant, environment, relation) | `packages/compiler/src/storage.ts:1423-1436` |
| Derived totals (`subtotal + freight`) compute on read from totals; add, subtract, multiply only ("Never divide") | `line-totals-schema.ts:121-139`, `derived-value.ts:166` |
| Line tables **do not nest**: `addLineTable` on a line type applies, then normalize refuses `CANON_RELATION_PARENT_TOPOLOGY_INVALID` (a child cannot be a parent) | `packages/canonical-model/src/normalize.ts:2306-2315`; the apply path does not refuse in words (`packages/customization/src/apply/line-table.ts:39-90`) |
| Time entries are a platform table, not module records: `platform.time_entry_revisions` / `time_entry_heads`, whole `seconds`, `state` open/closed, company on the head; read `platform.time_entries_for_record` (SECURITY DEFINER, company-filtered); **no sum anywhere** | `db/migrations/0133_time_entries.sql:18-61`, `:398-420`; `packages/postgres-provider/src/time-clock.ts:307-357`; UI rows only `apps/web/src/surface-composition.ts:4255` |
| Stock slips are tenant module records written by the server (`slip.host`, `slip.hostLine`), quantity only, no cost column; state waiting / taken / discarded + returned | `packages/canonical-model/src/line-stock.ts:40-73`, `:403-407`; writer `packages/postgres-provider/src/line-stock-draft.ts:459-497` |
| A total over server-written records is refused ("cannot count records the server writes itself") | `filtered-aggregates.ts:143-150`, `:162-200` |
| Stock cost lives only in `platform.inventory_cost_components` (unit cost, value), revoked from the runtime roles | `db/migrations/0101_document_stock_valued.sql:20-32` |

**Probe (2026-12-10, this lane).** Through the real apply and `bindLineTotals`: a Phase line table + a Phase total of
its material cost binds; a Project total of a Phase's stored hours over the link binds; **a Project total of the
Phase's material-cost total is refused**: "A total sums a derived value or a required stored decimal of its lines."
(`line-totals.ts:2234-2248`).

## 3. The real gaps (the fab walk, row by row)

| Owner wants | Today | Gap |
| --- | --- | --- |
| Materials per phase | Phase record + Materials line table | none (line tables do not nest; see §6) |
| Project planned hours = Σ phase planned hours | G13 link sum of a required stored decimal | none |
| Project material cost = Σ phase material totals | refused | **G1 total of totals** |
| Approved change orders added | G13 link sum `where` state = Approved; contract = derived total quote + that | none (slice 1 test proves it) |
| Percent complete | derived totals cannot divide | **G2 divide** |
| Actual hours (time entries) per phase, rolled to project | no sum of entries anywhere | **G3 time-entry source** (migration) |
| Actual material quantity/cost from slips | slips server-written (refused); cost revoked | **G4 stock-slip source** (migration, Critical) |
| Stored totals for lists, sorting, reports | refused | **G5 stored** — not recommended (§5) |

## 4. The block, generalized

One member stays: `addDerivedValue` `total` ("a value that totals the records that link here"). The general form
is **"an aggregate whose aggregand is any computed-on-read number of the counted record"**: a stored decimal, a
derived value, or (new) **that record's own total**, and whose children may come from a **platform source** declared
on the record (time entries, slips) as well as module records. Rule 17 (a) one general form; (b) used unchanged by
project→phase, job→visit, order→delivery, contract→change order, property→unit; (c) narrower on purpose: one level of
nesting in slice 1, fixed-currency money only across a link (§7).

### Shapes (slice 1, optional keys; absent keeps every existing release byte for byte)

- Declared (`RollupDeclaration`, unchanged): `aggregandFieldId` may now name a **total of the child record type**
  declared earlier in the revision.
- Compiled (`CompiledRollup`): new optional `aggregandTotal: CompiledRollup` — the inner total compiled for the child
  (its own `lineEntityId`, `relationId`, `lineQueryId`, operator, filter, window). Absent for every existing total.
- Query reader rung `NESTED_AGGREGATE_QUERY_READER` (provisional 19, renumbered at merge): a get with a nested total
  needs it; an older runtime refuses by name.

### Storage and computation: on read (recommended), why CUSTOMIZE-6 refused, and what that means here

CUSTOMIZE-6 slice 2 admitted a line amount's currency only through the line's parent, because "a link can be
repointed and would silently re-currency **stored** amounts, while a line's header is fixed for its life". The hazard
is a stored value that depended on a link at write time. A total **computed on read** has no such state:

- **Link repointed** (LINK-SET-LATER, #230 open): the next read counts the phase under its new project; nothing to
  recompute, nothing stale.
- **Record archived**: excluded at `module-runtime-interpreter.ts:11920`, at every level of a nested total.
- **Record edited** (hours, state, cost): read in the same statement snapshot.
- **Stored** (G5) would need, per write of a grandchild, a recompute of the phase and project rows, on both the old
  and new parent when a link is repointed, inside the parent locks, plus a rebuild path. That is the class of silent
  harm CUSTOMIZE-6 refused. Not designed here; owner question Q1.

### Currency and company

- Money across a link must be **fixed currency** (CAD or USD) at both levels. A stored-currency amount reads its
  currency through the parent path only (CUSTOMIZE-6); a nested total over a stored-currency inner total is refused by
  name ("A total of totals adds fixed-currency amounts only"). Mixed currencies never add.
- Same company at every level: the existing `sameCompanySql` and viewer scope apply to each subquery; the compiler's
  "same company ownership" check (`line-totals.ts:2205-2211`) applies to both hops.

### Scoping and permissions

The nested total is read only when the viewer may read **both** child lists (phases, with every field the outer
total reads; materials, with every field the inner total reads). Either refused → the total is withheld, never a
partial sum. A narrowed (company-pinned) principal is withheld as today (`semantic-query-gateway.ts:2096-2099`).

### Races

On read, one statement: a snapshot. Writes: the inner relation already locks the phase and holds the materials
maximum; the outer link locks the project and holds the phase maximum, so the grandchild count is bounded by the
product. **A validation rule reading a nested total is refused in slice 1**: a grandchild write locks the phase, not
the project, so a rule on the project could read a total that a concurrent material write is about to change. Lifting
that needs the grandchild write to lock the grandparent too (slice 1b).

### Cost at 10 000 rows

A total is read only in a direct get (one record; `line-totals.ts:2290-2303`), never in a list. Each level is an
index probe on `(tenant, environment, relation column)` (`storage.ts:1423-1436`). A project with 50 phases × 200
material lines (10 000 rows) is one nested aggregate over 50 index probes: one statement, sub-10 ms on the shard. The
precision bound `inner precision + digits(outer maximum)` keeps the result ≤ 38 digits or refuses at compile.

### Time entries (slice 3) and stock slips (slice 4)

- **Time entries.** A new source kind on the total: `source: 'timeEntries'` on a record type that has the time-entries
  block; operator sum (hours, at a declared scale, summed in **seconds** and rounded once, TIME-CLOCK §1) or count;
  closed entries only (TIME-CLOCK Q12: open entries are never in a total). Needs a SECURITY DEFINER
  `platform.time_seconds_for_record(...)` mirroring `time_entries_for_record` (holds, company): **a migration**. The
  phase's actual hours then roll to the project through slice 1's nesting.
- **Stock slips.** Quantity taken = Σ slip-line quantity where the slip is taken and not returned; the server writes
  slips, so it is a declared source, not a module total (the refusal at `filtered-aggregates.ts:143` stays). Cost needs
  `inventory_cost_components` (revoked from runtime roles): a definer read and **a permission ruling** (who may see
  material cost) — Q3. Migration and Critical.

## 5. Nested line tables vs linked records

| | Nested line table (Project → Phase lines → Material lines) | Phase as a linked record (recommended, works now) |
| --- | --- | --- |
| Platform | refused at `normalize.ts:2306-2315`; canonical topology, editor, document editor, line logical fields, line stock all assume one level | exists |
| Phase lifecycle, time entries, work log, slips per phase | no (lines have no lifecycle page, no Tasks) | yes, each block works on the phase record |
| Repoint a phase to another project | impossible (parent fixed) | possible later (LINK-SET-LATER); on-read totals stay right |
| Company | inherited | same-company check per hop |
| Totals | would need 2-level line totals | slice 1 |

Recommendation: do **not** nest line tables. A phase is a record. Also: make `addLineTable` on a line type refuse in
words (folded into slice 1: "A line table cannot have its own line table; make it a record type that links here.").

## 6. Tests and expected-red controls (slice 1)

Unit (`test/unit/rollups-nested.test.ts`): bind accepts the fab shape (Project ← Phase link, Phase ← Materials lines);
refusals by name — inner total on another record type; inner total declared after the outer; inner total itself
nested; stored-currency inner; validation reading a nested total; nested line table refused in words. Approval text
reads "as the sum of “Material cost” over the live Phase records that link to it". Change orders: a G13 `where`
on the change order's state = Approved binds, and a derived total `quote + approved` binds.

PostgreSQL (`test/postgres/rollups-nested.test.ts`, shard 86): two companies; North project with 2 phases (3 + 2
material lines) shows the nested sum; archiving a material line and archiving a phase each drop it on the next read;
editing a cost changes it; South's phase never counts; a viewer without the materials list gets the total withheld.

Expected reds (`test/evidence/ROLLUPS-S1.expected-red.json`): (1) inner subquery not correlated to the child row
(sums every phase's materials into every phase) → nested PG value wrong; (2) inner archive filter dropped → archived
material counted; (3) inner list authorization skipped → withheld total read; (4) nested validation admitted;
(5) floor not raised → older reader not refused.

## 7. Slices

| Slice | What | Migration / Critical | Test it yourself |
| --- | --- | --- | --- |
| **1** | Total of totals (one level), fixed currency, withheld unless both lists are readable, nested line table refused in words, approval text, drafter guidance | none / none (rung only) | below |
| 1b | Validation on a nested total (grandparent lock) | none / lock path | — |
| 2 | `divide` in derived totals at a declared scale, absent on a zero divisor (percent complete = done hours ÷ planned hours × 100) | none | Project shows "62.5 %" |
| 3 | Time-entry source (closed entries, seconds summed, rounded once) | **migration** / Critical | Phase "Actual hours" after two clock-outs; Project rolls it up |
| 4 | Stock-slip source: quantity taken; cost after Q3 | **migration** / Critical | Project "Material taken" after a slip is taken |
| 5 | Stored totals for lists and sorting (only if Q1 says so) | migration / Critical | — |

**Slice 1 · Test it yourself (under ten minutes).** `corepack pnpm dev`, sign in as manager, **Customize**:
1. Add record type **Project** (Name). Add record type **Phase** (Name, Planned hours: decimal 2, required) with a
   link to Project. Add a line table **Materials** on Phase (Item, Cost: money CAD, required).
2. Add to Phase a total "Material cost" = sum of Cost over Materials. Add to Project a total "Material cost" = sum of
   the Phase's "Material cost" over Phases, and "Planned hours" = sum of Planned hours.
3. Approve and activate. Make a project, two phases, materials 100 + 50 and 25. The project shows **175.00 CAD**.
4. Archive the 25 line: the project shows **150.00 CAD**.

## 8. One-way doors

None in slice 1: computed on read, no storage, no posting, the rung is renumbered at merge, and pre-tenant mode
re-baselines. Doors later: stored totals (G5, slice 5) are storage; showing stock **cost** to record readers (slice 4)
is a permission ruling on money.

## 9. Owner questions (recommended answers)

1. **Stored or on read?** Recommend on read. Stored only when a list must sort or filter by a total; then a separate
   design with recompute on repoint.
2. **Open time entries in "actual hours"?** Recommend no (TIME-CLOCK Q12); show "open entries are not in the total".
3. **Who sees material cost from stock?** Recommend whoever may read the inventory valuation report, not every reader
   of the project; others see quantity only.
4. **Percent complete — by hours or by phases done?** Recommend both expressible: hours (done ÷ planned) and
   count-of-done ÷ count via slice 2's divide; the owner picks per type.
5. **More than two levels (Program → Project → Phase)?** Recommend wait; slice 1 is one level, the shape allows depth.
