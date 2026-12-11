VERDICT: BUILD WITH AMENDMENTS (A1-A21 below). No slice is built before its amendments are applied to the note.
- Build after small amendments: S3, S4, S13(c), S14, S19, S10 (once its dependencies are on main).
- Build only after their section is rewritten: S2, S16, S6, S8, S13(a,b), S1, S5, S17, S11.
- Slice-level REDESIGN: S12(a) unless A1's interlock exists, S9 (needs its own design note).
- Not slices of this packet (already designed elsewhere, reference only): S15 = X15 slice 3, S18 = X16, S7 = X39.

PLAIN-LANGUAGE SUMMARY (owner)
The list of building blocks is the right list and the blocks are generic, but the note is not yet safe to build from.
Three "new" blocks are already designed elsewhere (card payment, customer messages, units) and one is a bug fix, so the
real count is about 15, not 19. Two blocks loosen an existing safety check without a replacement (van parts beside an
approval; the public web form), several need a database change or more slices than stated, and the AI rules are missing.

READ: design note + packet record at origin/packet/SERVICE-DIST-GAPS-DESIGN 89b7e7e28 (one docs commit on main
aae9fe1a0, which is still origin/main; migration top 0137 confirmed). AGENTS.md on origin/main. No subagents.
Also opened, on their branches: PORTAL-KIOSK.md, X16-OUTWARD-MESSAGES.md, CROSS-RECORD-RULES.md, BILLING-RULES.md,
FAB-GAPS-3.md, ROLLUPS.md (headings and member shapes), X5-DOCGEN-2 packet record, ROUTES-1 ADR (sections 1-2).
NOT read: the three audit docs and discovery tests (step IDs H../L../M.. and every "Flips" line are taken on trust),
PR #155, SHIFTS, TIMELINE-VIEW, LINKED-STEP-MOVE, LIST-SEARCH, X14 bodies.

=====================================================================================================================
1. CITATION SPOT-CHECK AGAINST origin/main (about 40 file:line citations checked; 7 wrong or misleading)
=====================================================================================================================
RIGHT (line content matches the claim):
 1 receivables-capability-executor.ts:103-112 hold/limit refusal words (codes at :68-69); :121-122 party_credit_limit/hold
 2 booking-binding-schema.ts:18-31 one eligibility union; the binding carries one optional resourceEligibility (:52)
 3 booking.ts:430 singular read; :277 joinEligibility 'query'; :61-62 eligibility reader rungs 23 / 12
 4 booking.ts:318-323 candidate field must be textFieldType or enumFieldType (actual :317-322)
 5 booking-rules.ts:521-522 second declare refused while t.current is set
 6 apply/shared.ts:71 LIST_COLUMN_DISPLAY_LIMIT = 16; :94-106 tierBoundary / TIER_B refusal
 7 apply/list-view.ts:447-452 worker-link rule; :453-459 "Show the link as a column first"
 8 patch.ts:103-114 CUSTOM_FIELD_TYPES (no time of day)
 9 schemas.ts:3622 scheduledOnField, :3705 conditionOnRecord (on main, with migrations 0097/0098)
10 billing-binding.ts:76-93 source = agreedInterval | bookingPossession; apply/billing-binding.ts:245-248 one plan per type
11 layout.ts:14-20 CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS = item, location, party, purchase_order, sales_order
12 apply/link.ts:53 links on built-in types refused
13 apply/line-stock.ts:262-264 foreignMover returns 'an approval'; sentence at :82-83
14 document-generation.ts:323-331 custom_ only; :338-339 "cannot raise itself"
15 document-template-schema.ts:18-25 documentKind enum, no 'receipt'
16 conformance.ts:2163 COMPILER_PERMISSION_EVALUATOR_UNBOUND
17 address-storage.ts:91-92 stored latitude/longitude pin
18 0117_hosted_card_collection.sql card_collections (:47-68) and the binding read in card_readable (:158-164)
19 X39-UNITS.md:148-160 slice table; current-plan.md:6 is R2; PORTAL-KIOSK.md:904-906 door D3 (its branch)
20 derived-value.ts:63-90 expressions are arithmetic / duration / shift only (S16's gap is real)

WRONG OR MISLEADING:
W1 S2 "Migration: none". Eligibility is evaluated in SQL on ONE condition: 0091_booking_resource_eligibility.sql
   booking_eligible (:36-57, `cond jsonb := b->'resourceEligibility'`), the commitment trigger
   booking_check_eligibility (:124-148), booking_solve_eligible (:161+) and the offers read (:339-394). Several
   conditions, anyOf over child rows and numeric compares need a numbered migration (db/migrations/** is Critical).
   S2 is therefore not "parallel = own files and no migration" by the note's own definition.
W2 S4 "stored as smallint ... materializer, no logic change". module-storage-materializer.ts:69-81 allowedTypes has no
   smallint (it has integer and `time(0|3) without time zone`). smallint means editing the allow-list in a Critical file.
W3 S10 cites formula-validation-bindings.ts:744 as "a rule must bind create and update". The same block (:733-746)
   already binds transition guards to moves (X3-GUARDED-MOVES, on main). Move-bound rules exist; what is missing is a
   guard that reads a linked or party total under a lock. The CROSS-RECORD-RULES-S1 dependency is mis-described.
W4 S12(a) presents the approval refusal as a drafter restriction. It is PARTS-FROM-STOCK rule L11 / amendment A4 with
   its own must-stay-red control C16 ("Admit the block on an unguardable machine", PARTS-FROM-STOCK.md:390, :417, :605,
   :632), backed by compiler guardability (packages/compiler/src/workflows.ts:204-234). Lifting it removes a gate.
W5 S1 "Depends: PORTAL-KIOSK G0 + P4". PORTAL-KIOSK.md:820 makes P4 depend on P2 and FILES-STAGING-1 (so G0, P1, P2,
   P4). Every P4 check is keyed on account + access (caps per account :594, upload stages :376, create chain :480); an
   anonymous visitor has neither, so "all P4 refusals" do not carry over as written.
W6 S3 "through reuses G16-LINKED-READS (built)". G16 is "BUILT slice 1 (one consumer: validation rules)". A list-query
   filter through a hop is a new consumer. Also list-view.ts:213-214 says why the column rule exists ("the reader
   floor is judged from it") and :213-228 is a second guard (removing the column) that the note does not mention.
W7 S15 "New member declareCardCollection". X15-CARD-PAYMENTS.md:17-32 already designs that member and :102-112 makes
   it X15's own slice 3 ("An owner adds collection in Customize"). 0117:56 also pins currency='CAD' (unstated).
Minor: X42-RUNNER-ON.md still says X4 is "not on main" (it is); receivables ":118-123" names the fields, it is not
   the read itself.

DEPENDENCIES ON MAIN (git branch -r --merged origin/main): merged = X15-CARD-PAYMENTS-S1, X5-DOCGEN-1, G16, X31,
PARTS-FROM-STOCK-1, X39-UNITS-S1, X42-S0, X42-S2, G15-PRICE-SELECTION (design), LIST-SEARCH-1. NOT merged = FAB-GAPS-3,
ROLLUPS-S1, BILLING-RULES-S1, CROSS-RECORD-RULES-S1, X5-DOCGEN-2 (holds migration 0138), CUSTOMIZE-FORMS-1/2,
PORTAL-KIOSK, X16, X42-S4 (so S5 "runner on" is not near), SHIFTS-S1, TIMELINE-VIEW-S1, LINKED-STEP-MOVE-S1, G4-S1/S2.

=====================================================================================================================
2. PER SLICE: BUILDABLE AS WRITTEN?
=====================================================================================================================
S3 mine          YES with A5. Size S-M, Critical (isolation) right. Parallel: true.
S2 match rules   NO as written (W1): one migration, M-L, and a rule for holds already placed when a rule changes.
S4 time of day   YES with A6. Size S right.
S16 conditions   NO as written: it adds a second condition language (A7). Smaller once it reuses the existing one.
S12 line stock   (a) NO (W4, gate). (b) unproven: "one posting, no kernel change, no migration" has no code citation;
                 PARTS-FROM-STOCK.md:80 says a source record posts once. Depends on CUSTOMIZE-FORMS-1, not on main.
S15 card member  Not a slice of this packet (W7).
S13 raise        Three slices in one. (c) same type is small and has no built-in dependency. No overlap with
                 X5-DOCGEN-2 (that is the `bill` target; this is `create`), but the same files: serial after it.
S8 side fields   Too big for one slice: G4 re-cut + six side entities + PO/SO lines + cross links, touching the
                 materializer and first-party-names.baseline.json (both Critical pathspecs).
S6 lookup+usage  Three slices in one. Lookup is not reconciled with G15 (A9). Shares apply/billing-binding.ts with
                 both BILLING-RULES-S1 and X5-DOCGEN-2 (relaxDraftedDocumentFields): serial after both.
S10 limit rules  Buildable after S8 and its dependencies; tier and migration right. "ROLLUPS-S1" may not be enough:
                 ROLLUPS refuses a validation rule on a nested total until its slice 1b (ROLLUPS.md:109-111, :167).
S1 public form   NO as written (W5, A3). Tier right; owner question Q2 is correctly raised.
S5 day route     NO as written: not reconciled with ROUTES-1 (A10); "parallel" contradicts "Depends: S3, S4".
S17 repeat/due   Probably over-built (A11); tier "yes" has no reason stated.
S18 messages     Duplicate of X16-OUTWARD-MESSAGES, which already designs a Customize + AI-drafted message type,
                 triggers (move, date offset), recipient rules, consent and opt-out, and slices M1-M6.
S19 SO approval  A defect fix, not a block. S, Critical (permissions). Should not wait for Q1.
S14 receipt kind YES for the enum. "Printable from a payment" needs S8 (payment is tier B): state the dependency.
S11 back orders  Not reconciled with X31-PROGRESS-QTY on main (platform.progress_remaining, migration 0115).
S7 units         Reference to X39 only; three X39 slices shown as one row.
S9 lot/serial    Not one slice: dimension set v2 across postings, balances, reservations, counts, receipts, shipments
                 and line stock, with "Migration: 1". Needs its own design note and read.

Focus checks
- Duplicates merged: inside the note, yes (order-to-contract = S8+S6+S10; S12; S17). Against existing designs, no:
  S15 = X15 slice 3 and S18 = X16 are duplicates; S6-A / G15, S5 / ROUTES-1, S11 / X31 are not reconciled.
- Overlap with the excluded ten: one real overlap. BILLING-RULES already covers "warranty by a record condition" and
  lists "callback within 30 days" for the handyman (BILLING-RULES.md:12, :69, :135, :361-371) using the existing
  validation predicate; S16's examples and H30 are its gap (d). S16 must be the yes/no value only, in that grammar.
  Edges to state, not overlaps: S6-B usage vs FAB-GAPS-3 F7 time-and-materials (different source, same Bill path);
  S10 `remaining` vs ROLLUPS totals and CROSS-RECORD-RULES `guardMove` (state-based only, so no overlap, but share its
  linked read and lock); S13 vs X5-DOCGEN-2 (none). SHIFTS, TIMELINE, LINKED-STEP-MOVE, LIST-SEARCH, X14: not opened;
  nothing in the block bodies touches them.
- Order by businesses unblocked: roughly right. Wrong spots: S4 and S13(c) (small, three businesses) sit behind S3/S2
  (two businesses); S19 is parked behind Q1.
- Stock and money tiered Critical: S12, S7, S9 (stock) and S6, S10, S13, S15 (money) yes. Gaps: S16 "no" although its
  stated purpose is a no-charge bill; S17 "yes" without a reason; S11 "no" holds only while nothing guards on it.
- Parallel claims: "Rows 1, 2, 6, 12, 15, 16 can start at once" is false for 2 (migration), 12 (depends on S3, S4),
  15 and 16 (gated on Q1), 6 (X15's slice). S3, S4 and S13(c) are the slices that can truly start together.

=====================================================================================================================
3. AMENDMENTS (apply to the note before any lane builds)
=====================================================================================================================
Gates (never weaken a gate)
A1  S12(a): do not lift L11. First design the interlock: how an approval-executed move runs the line-stock reopen
    guard and line-edit rule (cite workflows.ts:204-234 and what changes there). Keep C16 for every other foreign
    mover and add one red for the approval case (approve a Reopen while a slip is Ready: refused, slip still equals the
    lines). If no interlock exists, S12(a) is REDESIGN and H25 stays refused.
A2  S12(b): cite the kernel path that posts a take and a put-in from one source in one posting, or declare the
    migration. State valuation at the destination and what R2 (LOCATIONS-2 parked) allows. Split into S12a, S12b.
A3  S1: do not put an anonymous writer on north_star_portal. PORTAL-KIOSK's rule is one role, origin and cookie per
    audience (its A1/A3): add a `public` audience with its own role and purpose-built writer, listed in the S-C1
    effective-privilege allowlist. Re-key the P4 controls (per form and per IP, there is no account), give the numbers
    (rate, daily cap, body size, files) and the reds. Say that D3 ("no anonymous intake") is reopened, by the owner.
    Dependency: G0, P1, P2, P4, FILES-STAGING-1 on main.
A4  S6: lifting "one plan per record type" (apply/billing-binding.ts:245-248) needs a control that two plans cannot
    bill the same quantity twice. S13(c): lifting "cannot raise itself" needs a bound (one raise per source and
    declaration; no chain through S17) and its red.
A5  S3: replace the column rule, do not drop it. Say what now sets the reader floor (list-view.ts:213-214), update the
    remove-column guard (:213-228), and treat `through` as a new G16 consumer with its own reds (hop target not
    readable by the viewer => empty; another company's Trip => empty).
Grounding
A6  S4: store as `integer` with a 0-1439 check, or the already-allowed `time(0) without time zone`; either avoids the
    allow-list edit. State how it sits beside addDateTimeField (patch.ts:460) so there are not two time types.
A7  S16: the `if` is the existing ValidationPredicate / ConditionPredicateSchema (schemas.ts:3700-3703; comparison,
    not/all/any, literal|field|path, three-valued), the same one BILLING-RULES `when` and CROSS-RECORD-RULES
    `showFieldWhen` use. No new compare grammar. State what remains after BILLING-RULES (a stored yes/no value others
    can read). Tier Critical (money) for the slice in which a billing rule, guard or S17 trigger reads it, with one red
    (warranty ended the day before Opened => charged; blank warranty date => charged).
A8  S2: declare the migration (0091 functions replaced), size M-L, serial with other migration slices. State the rule
    for live holds when a rule gains a condition, `required` per condition, and keep the one-rule-set-per-slot check
    (booking.ts:450-453).
Duplicates and unreconciled designs
A9  S6-A: reconcile with G15-PRICE-SELECTION, which already names "a logistics lane rate" and agreement prices as
    rows, refuses ambiguous rows (PRICE_ROW_AMBIGUOUS) and freezes price + winning row + basis. Either S6-A is G15's
    selector offered on owner-built types plus band keys, or the note says why a third selector with a different tie
    rule ("highest priority") is right. Then split: S6a lookup, S6b usage source, S6c several plans.
A10 S5: reconcile with packet/ROUTES-1 (ADR-XXXX-route-optimisation.md, 2026-11-21, "owner approved the capability").
    That design is a first-party Dispatch pack (Truck, Driver, Shift, Job, Route records, road times, a solver, a
    published manifest); S5 is a generic Customize block with straight-line distance. Both answer the same owner need.
    Say which stands (S5 fits the building-block rule better) and carry over ROUTES-1's finding that route order needs
    one atomic writer, which S5's "generic update, stale stop refuses the batch" must be shown to satisfy. Mark S5
    serial after S3 and S4, and fix "L H D" (no distributor step is flipped).
A11 S17: show why a new member and table are needed over saveWorkflow with the existing scheduledOnField /
    conditionOnRecord triggers (0097/0098) plus an S13 raise step. Check whether an existing once-only key serves
    (0060 generated_document_sources was not read; 0070 is keyed per writer transaction, so it does not) before adding
    `recurrence_occurrences`. Prefer one form + drafter that writes a workflow. Give the tier reason and a double-fire red.
A12 S18: delete the block body; reference X16 slices M1-M5 (delivery, consent, opt-out, standing approval). Keep only
    what X16 lacks, if anything (quiet hours), as an amendment to X16.
A13 S11: build `remaining` on X31 progress (0114/0115) and say what X31 lacks; no new derived kind unless shown.
A14 Re-number the plan: S15 -> "X15 slice 3", S18 -> "X16", S7 -> "X39 slices 1-3", S19 -> a defect packet that runs
    now (a fix is not a new distributor feature under R2). State the true count of new blocks (about 15).
Size, order, parallelism
A15 Split S8: (a) PR #155 re-cut as it is; (b) side record on the document headers; (c) PO/SO lines; (d) links from
    built-ins to owner-built types. Name the first-party-names baseline edit and the RLS red (a side row is readable
    only where its parent is). Split S13: (c) same type, (a) built-in targets, (b) built-in sources (R2). S9 leaves
    this plan for its own design note.
A16 Reorder: S3, S4, S13(c), S19 first; then S16, S2, S12, S8a.., S6a.., S10; then the externally gated ones (S1, S5,
    S17). Rewrite the "can start at once" sentence to match.
A17 State the shared-file rule once: every slice adds to patch.ts, ai-draft-kinds.ts and reader-rungs.ts (add-only,
    renumbered at merge), and name slices that share a rung family (S2 and S3 both take a query rung).
A18 Every dependency reads "merged on main", with today's state from the list in section 1. S10 names the ROLLUPS
    slice it needs (1 or 1b). S17 and X16 M5 wait for X42 S3-S5, of which S4 is not merged.
A19 One migration per slice: add the column to every split slice; S2 gains one; S6 and S12b state none or one with a
    citation.
Owner rules not yet met
A20 In-app AI: one line per block for (i) the drafter (the AI proposes the block, a person approves the diff) and
    (ii) the assistant at run time: what it may do by default and which owner settings restrict it, with a
    Recommended preset. At least: S5 propose yes, apply = setting (Recommended: a person applies); S13 raise a Draft
    yes; S10 no override of a limit; S17 pause/resume a plan = setting; S1 Accept = a person, and text typed by the
    public is untrusted data to the assistant, never instructions. Today the note says "humanRequired" once (S5) and
    nothing else. Add the missing form + drafter lines (S9, S11, S14), which packet claim 2 says exist.
A21 Each Critical slice names its silent harm and one discriminating red (AGENTS.md section 5): S2 an ineligible
    resource booked; S3 / S8 a row read across companies; S6 a price re-read after the freeze; S10 two releases both
    pass; S12 stock taken twice or not put in; S13 a raised PO without create permission; S1 a record past the cap.

PACKET RECORD: fix claim 2 (not every block states form + drafter), claim 5 (parallel marks), slice-table rows 2, 6,
12, 14, 15-19, the "19 blocks" title, and the Decisions line on S5 once A10 is settled. The note's own "design read
owed before every Critical slice" stays.

## Orchestrator ruling (2026-12-11)

BUILD WITH AMENDMENTS. Apply A1-A21 to the note. First build wave (after their amendments): S3, S4, S13(c), S14, S19; S10 once its dependencies are on main. Rewrite sections for S2, S16, S6, S8, S13(a,b), S1, S5, S17, S11 before building them. S12(a) and S9 need their own design (S9 gets its own note). S15, S18, S7 are references to X15 slice 3, X16 and X39, not slices of this packet. The two blocks that loosen a safety check (van parts beside an approval; public web form) keep the check until A1's interlock exists.
