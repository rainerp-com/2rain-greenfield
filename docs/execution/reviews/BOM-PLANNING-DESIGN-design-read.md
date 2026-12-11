GO

Build may start now, with the 24 amendments below. Three packets were too big and are each cut in two (BOM-3, BOM-6,
BOM-7): 10 packets instead of 7.

Read of origin/packet/BOM-PLANNING-DESIGN. Asked for dcee481d1; the branch tip is now 9a5677ff8 (one docs commit later:
it maps MFG-GAPS rows in note §1.1 and names the production seam with INV-VALUATION). I read both; the verdict is for
9a5677ff8. Read-only: nothing edited, no pnpm, no checkout, no subagents.
Base: the note cites origin/packet/TRAIN-3 c3910fd22. origin/main aae9fe1a0 already has everything wave 1 needs
(line-fill.ts, list-declarations.ts and catalog/definition.ts are the same blob on main, TRAIN-3 and TRAIN-4; 0089,
docgen and line-stock are on main). Only module-runtime-interpreter.ts, schemas.ts and patch.ts differ between them.
Not read or not verified: operations-agent session.ts lines, line-table.ts:54-66, the two release-lineage recursion
files, the Customize form registry, the numeric rung tops (the three rung names exist), GL-CLOSE-FX and REVREC-ASSETS
beyond a keyword scan (no shared file or concept found; none expected, since nothing here posts).

1. GENERIC BLOCKS, REUSE, CITATIONS
- Generic: yes. Three Customize members and one capability, no business word in code. Planning is a second worklist on
  the item list (like the Buying worklist), driven only by declarations, so it is not a one-off screen.
- Reuse is real. Checked on c3910fd22 and true: line-fill-schema.ts:3-21 (strict schema: scale, map, states);
  line-fill.ts (LINE_FILL_OPERATION_READER = 21; scaledLineValue exact, half-up once, nonpositiveBatch, roundsToZero);
  interpreter fill block at 1430-1715 and 3057-3191 (the file is 14,515 lines); line fill absent from patch.ts and
  ai-draft-kinds.ts (JSON-only, as claimed); docgen advisory key 'northstar.docgen:' with the revision check under it;
  purchase_order_create and purchase_order_line_create in builder.ts; figure caps sums 8 / totals 6 / choices 2 /
  bands 2 / latest 2; Buying worklist figures (usable, incoming, open_demand, projected, suggested, last_supplier) at
  list-declarations.ts:1011-1300; item fields reorder point / up to / rule / preferred location / standard cost x3 and
  no lead time or supplier; sales order requested_date :138, purchase order expected_date :193; document stock effects
  are issue and return only; MAXIMUM_LINE_RELATIONS = 4; migration top 0140.
- WRONG citation (matters): note §3.3 says the 0089 claim "records the source". It does not. The claims table holds
  target, fill id, line, release, invocation; the receipt's lineFill holds company, target, line entity and line ids.
  No source record and no source revision is stored anywhere. See amendment 6.
- MISSED plan section: plan l.1185-1210 names bills of material as the one recorded recursion limit, gives
  materialized ancestry as the intended answer, and requires a written contract first (cycle rejection, re-parenting
  cost, maximum depth, concurrent moves, archiving an interior node, existing rows). The note's "no conflict found"
  skipped it. The design does answer those questions (bounded recursion, depth 8, lock, refuse on archive, no existing
  rows), and a parts list is a many-parent graph that ancestry paths do not fit. A recorded drift, not a redesign
  (amendment 8).

2. INVARIANTS: HOLES
- H1 Item-level loop. I4 keeps list-to-list links acyclic. The planner walks item -> default list -> component items
  -> their default lists. Frame's list can hold ITEM Sub-frame and Sub-frame's list ITEM Frame with no child link at
  all. "Low-level code terminates because B2 is acyclic" is then false: the planner loops or over-plans.
- H2 I8 against I9. Drafts count as supply (I8), but the Buying worklist counts released purchase orders only (I9).
  Both cannot hold for one figure called "projected".
- H3 A forgotten draft counts as supply for ever, so the plan quietly under-buys.
- H4 Floor. D16 says "reorder point if set, else 0"; the Buying worklist uses the item's own point OR the company
  percentage rule. Two floors means Planning and Buying disagree.
- H5 Deep fill reads many lists, but X29 locks only the two headers. A sub-list changed between preview and press
  gives a torn fill with no stale refusal. A header revision is not enough: the interpreter (near :3051) says a
  restore changes a line without touching its header.
- H6 Edge writers. A child link can also be written by import, form fill, docgen lines, a record template, a line
  fill into the list type itself and LINK-SET-LATER. The note names a person's create/update and restore only.
- H7 Append double press: the guard has nothing to read (wrong citation above). Doubled lines = doubled material demand.
- H8 Proposal rounding is not stated (it must round up, once, per item; never under-buy).
- H9 Controls missing where harm would be silent: BOM-1 has none; snapshot (I1); no posting (I7); I9; all-or-nothing
  (I10); the states filter and double counting in BOM-5. Bounds (I5) and unit refusals (I11) announce themselves:
  a plain test each, no red control owed (AGENTS §5).
- Right as designed: exact arithmetic rounded once; "unstated, never zero"; company pinned at every hop; nothing here
  posts stock or money, so period locks, bookings and signing are untouched. Permissions matter in BOM-7 only.

3. MIGRATIONS / EXISTING TENANTS
- New fill keys (mode, round, depth) are optional and absent: no change for existing releases. Good.
- NOT safe as written: §5.2 renames Incoming to "Purchase orders" and Open demand to "Sales orders" and adds
  Committed / On order for everyone. That changes screens by default (amendment 13).
- "No SQL migration anywhere" does not survive amendment 6 unless BOM-2 finds a no-SQL way to store the source.
- Item fields (BOM-6a) go through the materializer and re-baseline the lineage (ADR-0066, pre-tenant): allowed.

4. IS THE SPLIT PARALLEL? ONE DAY EACH?
Pairs that touch the same files and must be serialised:
- BOM-2 then BOM-4: line-fill.ts and the interpreter fill block.
- BOM-3a with BOM-2 / BOM-4: module-runtime-interpreter.ts. Parallel only if BOM-3a keeps its guard in its own file
  with a one-line call (as line-stock-guard.ts does).
- BOM-5 then BOM-6b: list-declarations.ts. BOM-6b then BOM-7a then BOM-7b: planning-run.ts and the Planning list.
- BOM-5 as written edits list-declarations.ts, which rebuilds the release lineage. That is the mount chain (AGENTS §3),
  so it is not free-parallel with BOM-6a or with tonight's other lineage packets (ACCT-DOC-POSTING, INV-VALUATION P8,
  SERVICE-DIST-GAPS, MULTI-ENTITY). Amendment 13 takes it off the chain.
- BOM-4 and BOM-6b both use structure-read.ts: BOM-3a must export both entry points so neither edits it.
- Registries (patch.ts, render.ts, ai-draft-kinds.ts, apply.ts, reader-rungs.ts, operations-agent catalog.ts) are
  shared by BOM-1/3a/5 and INV-VALUATION P9/P12/P13: one-line adds that regen-shared resolves. Expect the merge.
- In flight: FILL-FROM-FILE-1-S1 does not change line-fill.ts or the interpreter against main, so BOM-1 does not wait
  for it. TRAIN-4 changes the interpreter, schemas.ts and patch.ts: BOM-2, BOM-3a and BOM-5 merge main again after it.
Too big for a day: BOM-3 (member, lock, guard, recursive query, roll-up, form, five controls); BOM-6 (item fields on
the mount chain, planner, list); BOM-7 (drafting several built-in purchase orders in one transaction has no precedent:
docgen makes one record per press and MFG-GAPS block 3 says it refuses built-in targets). Each is cut in two.
New total: 10 packets, about 9-10 lane-days; longest chain BOM-3a -> BOM-6b -> BOM-7a -> BOM-7b, about 4.5 days.

5. OWNER DECISIONS
Sensible as recommended: D1-D8, D11, D13-D16, D19, D20.
Change: D17 (an owner setting, not a fixed rule: amendment 22); D12 (keep, with the old-draft flag: amendment 17);
D10 (who sees cost must follow INV-VALUATION D11: amendment 11).
Accountant: D9 and D10 only if the rolled-up cost will be used to price quotes or to value stock (standard against
average cost). D18 (cost of a made item, work in progress) is decided in INV-VALUATION and needs the accountant there.
Lawyer: none.

6. CONTRADICTIONS
- Plan l.1185-1210 (recursion contract; "a caller waits only for provably finite work"): amendments 8 and 19.
- Owner direction "restrictions become owner settings": D17 hard-codes "no unattended runs". The AI-EMPLOYEE design
  read already ruled unattended work is by owner grant, never by default: amendment 22.
- INV-VALUATION: D10 ("no new permission") against its D11 (inventory.cost.read). And declareProduction and
  declareItemFlow can both describe one work order (counted twice). P9 lands in its wave 4, after BOM-5 and BOM-6b,
  so the pairing check cannot live in BOM-5 alone: amendments 11, 20, 24.
- ACCOUNTING-STATUS-1 and ACCT-DOC-POSTING: no conflict (nothing here posts; purchase orders stay drafts).
  MULTI-ENTITY D7 keeps items shared across companies, so lead time and preferred supplier are shared too, while
  planning is per company. Consistent.
- 90 s compile and budgets: the note is silent. mfg-discovery has 52 steps; a PostgreSQL shard was already 20 s over
  its 480 s budget tonight: amendments 3, 10, 19.

AMENDMENTS (each build packet carries its own)
All packets
 1. Cut from origin/main (one trunk, AGENTS §3); re-check every cited interpreter line on that tree. Migration and
    rung numbers are set at merge.
 2. mfg-discovery.test.ts lives on packet/MFG-AUDIT-1. If it is on main when the packet is cut, flip its matching
    steps in the same packet with the built names (BOM-1: C05, C06; BOM-4: A08; BOM-5: F02). If not, the orchestrator
    flips them when MFG-AUDIT-1 lands.
 3. State the Customize compile cost; discovery files stay under 90 s on CI (split the file, never the limit). Every
    PostgreSQL test file carries its suite tag and estimate.
BOM-1 FILL-MEMBER
 4. Control: a member-built fill gives the same normalized lineFills bytes as the hand-written JSON (red on any
    difference).
 5. Control for I1: edit and archive the source after a fill; the filled lines do not change.
BOM-2 FILL-APPEND
 6. Store the source record id and revision with each fill, written under the target header lock, and read them for
    the same-source refusal. If that needs SQL (most likely an additive nullable change to line_fill_claims; old rows
    "unknown" refuse append while their lines are live) the packet is Critical and rides the train. Keep the red:
    double press appends twice.
 7. `up` rounds away from zero once, after the exact product; controls: 3 x 1/3, and a negative line.
BOM-3a STRUCTURE (member, child link, guard, explosion query, drafter kind, a minimal form; 1-1.5 d)
 8. Record the plan drift: one paragraph answering plan l.1185-1210's six questions and why ancestry paths do not fit
    a many-parent list. Add it as owner decision D21; the orchestrator updates the plan line.
 9. The cycle check sits on the single line-write path and on restore of a line AND of a list header. One test per
    writer (person edit, import, form fill, docgen lines, record template, line fill into the list type,
    LINK-SET-LATER repoint) and an expected-red for at least one non-person writer. The guard lives in its own file.
10. Export two reads from structure-read.ts (full explosion; one level of components). PostgreSQL property test: at
    most 40 graphs, bulk-seeded in one world; the 200-graph run stays in pure TypeScript.
BOM-3b ROLL-UP (roll-up on read, its form fields; 1 d, after BOM-3a)
11. Children are carried exact and rounded once at the top; a missing leaf is unstated (control kept). The check "may
    this viewer read the cost leaf" sits behind one function, so INV-VALUATION P12 can put inventory.cost.read behind
    it; without the permission the roll-up is withheld, never zero.
BOM-4 FILL-DEEP
12. The preview digest covers the exploded rows themselves (every line on the path), or every header on the path is
    locked in a stable order as X29 locks its two; the packet verifies which and says so. The press holds the
    structure key in shared mode. Expected-red: digest covers the top list only -> a torn fill is accepted.
BOM-5 ITEM-FLOW
13. With no flow declared, both Lists are byte-identical to today (same columns, same labels). Committed and On order
    appear only when a flow exists. Flow figures are added by apply, not by editing list-declarations.ts, so BOM-5
    stays off the mount chain. If preflight shows a tenant member cannot extend a built-in List's figures, stop and
    re-charter (BOM-5 then takes a mount-chain slot before BOM-6b). Expected-red: no-flow bytes differ.
14. Controls added: a Draft or Cancelled record is counted; one line table counted twice (two flows of one direction
    on it are refused at apply). Measure the list statement with four flows against its time budget.
BOM-6a ITEM-PLAN-FIELDS (lead time, preferred supplier; 0.5 d, no dependency)
15. Takes one mount-chain slot; the orchestrator orders it among tonight's other lineage packets.
BOM-6b PLAN-READ (planner and the Planning list; 1-1.5 d, after BOM-3a, BOM-5, BOM-6a)
16. Two named figures. Projected = released supply only, all dates, no horizon cut; it equals the Buying worklist
    for every item (oracle O5 with an expected-red). Projected with drafts = what proposals are netted against.
17. Drafts are always counted (I8 and O6 must hold, also for late demand). A row that relies on a draft says so, and a
    draft older than a stated age is flagged for the person; it is never dropped silently.
18. Item-level loop guard: the walk through "makes" carries the item path, refuses by name on a repeat, depth <= 8.
    Expected-red: guard removed -> the planner loops or over-plans.
19. The floor is the same effective reorder point the Buying worklist uses (own, or the company rule). Proposals
    round UP once to the item's base-unit places. The read is bounded (a stated cap on items with events, refused by
    name beyond it; a worker run is a later packet) and timed on the composed seed.
20. The planner reads flows through one "flows of this release" function, so INV-VALUATION P9 can add production
    records without editing it. No hard dependency on P9.
BOM-7a PLAN-DRAFT BUYS (1 d, after BOM-6b)
21. Fence per pick (each row's own digest, with its reasons), so an unrelated sale does not refuse the press. One
    transaction, one receipt, all or nothing. Expected-reds: partial commit; the press releases a purchase order
    (I7); the presser lacks purchase order create. Preflight must show a capability can create built-in purchase order
    drafts with lines in one transaction; if not, stop and re-charter.
22. D17 becomes an owner setting, "The assistant may draft purchase and work orders on its own": Off is Recommended,
    and it uses the AI-EMPLOYEE autonomy grant, not a new mechanism. Releasing a document always needs a person.
    Applies to BOM-7a and BOM-7b.
BOM-7b PLAN-DRAFT MAKES (make drafts, their fill, agent tasks; 1 d, after BOM-7a and BOM-1)
23. Checks the presser's grant for each made type's create and for its fill. A deep fill follows amendment 12.
INV-VALUATION P9 (carried there)
24. P9 owns the pairing rule: a record type with declareProduction and a disagreeing declareItemFlow is refused at
    apply, and a work order is counted once in planning. Expected-red: counted twice.

CORRECTED BUILD ORDER
Wave 1 (start now, in parallel, cut from main): BOM-1 fill member · BOM-3a structure · BOM-5 item flow ·
        BOM-6a item fields (mount-chain slot).
Wave 2: BOM-2 append + round up (after BOM-1; on the train if it needs SQL) · BOM-3b roll-up (after BOM-3a) ·
        BOM-6b plan read (after BOM-3a, BOM-5, BOM-6a).
Wave 3: BOM-4 deep fill (after BOM-2, BOM-3a) · BOM-7a draft buys (after BOM-6b).
Wave 4: BOM-7b draft makes + agent tasks (after BOM-7a, BOM-1; BOM-4 for deep fills).
Outside this split: receiving a made item = INV-VALUATION P9 (its kernel wave 4).

FOR THE OWNER
1. Build can start now: parts lists, lists inside lists, the shortage list and the planner are generic blocks that
   reuse what is already proven, and nothing in them moves stock or money without a person.
2. Three gaps get fixed before they ship: two items whose lists name each other could send the planner in circles; an
   old forgotten draft order could hide a real shortage; pressing "add lines" twice could double a job's materials.
3. Your current screens stay exactly as they are until you switch a new block on. Three packets were too big for a day
   and are split: plan on about ten lane-days, four to five days elapsed.
4. Nothing needs a lawyer. Ask your accountant only if you will price quotes or value stock from the rolled-up cost.
   "The assistant may draft orders on its own" becomes your setting, with Off recommended.

## Orchestrator ruling (2026-12-11)
GO. All 24 amendments adopted, including the three splits (BOM-3a/3b, BOM-6a/6b, BOM-7a/7b). Recommended owner decisions taken (owner accepts recommendations); "assistant may draft orders on its own" is an owner setting, default Off as recommended. Wave 1 launched now as Opus cloud lanes from origin/packet/TRAIN-3: BOM-1, BOM-3a, BOM-5, BOM-6a. Later waves start as their dependencies are BUILT. Receiving a made item stays with INV-VALUATION P9.
