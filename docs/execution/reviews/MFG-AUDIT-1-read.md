GO
(GO with amendments. MFG-AUDIT-1 is an audit, not a design: it has no invariants, migrations, packet split or owner
decisions of its own. Build may start on the blocks whose owning design already has a ruled read; blocks owned by
BOM-PLANNING and INV-VALUATION start when those two notes get their own reads, which are still owed.)

Read of origin/packet/MFG-AUDIT-1 cc55d8d02 (one commit on TRAIN-3 c3910fd26; main aae9fe1a0). Read: the record,
MFG-GAPS.md, mfg-discovery.test.ts (all 52 steps), AGENTS.md, plan 2.3 / 12.7 / 12.9, and the designs BOM-PLANNING
dcee481d1, INV-VALUATION 2dd62ca90, FAB-GAPS-3 a38a45fd6, SERVICE-DIST-GAPS 6883beebe, ACCT-DOC-POSTING 0b4f6f3ff,
the ACCOUNTING-STATUS read and stop ruling 8e4da021c, TRAIN-3.md, capability-inserts.ts on FAB-GAPS-3-S1 and the
CUSTOMIZE-FORMS-1 record. Packet records only (not the notes) for GL-CLOSE-FX, REVREC-ASSETS and MULTI-ENTITY.
NOT read: CROSS-RECORD-RULES-DESIGN, PORTAL-KIOSK, AI-EMPLOYEE, LEARN-1, FILL-FROM-FILE designs. Nothing was run
(no pnpm, no checkout): the "54/54, 15 s" claim is unverified.

ANSWERS
1. Generic and reusing: yes. All twelve blocks are generic members, none a manufacturing screen. Cited files exist and
   say what is claimed: X29-S1-LINE-FILL.md (main; engine + claims 0089, JSON-only), G16-LINKED-READS.md (slice 1 rules
   only; s2 derived, s3 built-ins owed), X22-S1A-GATES.md line 2 ("no issuer"), PARTS-FROM-STOCK.md, DIST blocks 2/4/7,
   FAB-GAPS-3-S1 capability-inserts.ts, stop ruling item 4, ACCT-DOC-POSTING section 0 and Q5. Table rows match the
   test's pinned texts and keep flags. Defects: the two review paths are wrong (real path docs/execution/reviews/...);
   the audit never cites the plan. Duplication: block 7 is designed four times and block 6-cost three times (amendments
   3, 4); blocks 1, 7, 10, 11 are already designed elsewhere under different member names.
2. Invariants: none in this packet. The owning designs carry them; gaps found are amendments 5, 6, 8, 9.
3. Migrations: none here (test + docs). Pre-tenant (ADR-0066). Two closing changes alter behaviour by default and must
   say so: block 9 (a stock+approval release may refuse at next publish) and block 8 (narrows a fail-closed gate).
4. Parallel: not as written. The "order of attack" is a priority list, not a split. Sizes are S/M/L; the six L blocks
   (3, 5, 6-cost, 7, 11, 12) are not one day. Must serialise:
   - 9 -> PARTS-FROM-STOCK slice 2 (take on Start) -> FAB F5 (with cost) -> put-in (BOM-8 / INV P9 / SERVICE-DIST S12b):
     all edit customization/src/apply/line-stock.ts and canonical-model line-stock / document-posting-schema.
   - FAB F1 -> F2 -> F4, and G16 slice 2 with them: filtered-aggregates.ts and the derived-value apply.
   - BOM-1 -> BOM-2 -> BOM-4 (line-fill files, interpreter line-fill block); BOM-5 -> BOM-6 (list-declarations.ts).
   - Blocks 3, 4, 5 (S13a/S13b, S8d, S8c): materializer + first-party-names baseline (Critical); also serial with
     INV P7 and BOM-6 (catalog definition, mount chain) and ACCT-DOC-POSTING slices (builder / release lineage).
   - Block 7 valued, block 12 and INV P3->P4->P5->P9->P7->P11->P6: posting kernel, one chain. INV P14 and
     ACCT-DOC-POSTING slice 1 both change the payable planner.
   - The ledger writer and role list are shared with three more designs written tonight: GL-CLOSE-FX FX-1 (home
     amounts on every entry) and REVERSE-1, REVREC SCHED-CORE-1 (a new writer branch; three new roles), MULTI-ENTITY
     ME-3/ME-5 (ledger line columns). INV P2 (five new roles, starter chart v3) and REVREC's roles need one chart
     version, not two. The orchestrator must put all of these on one writer chain.
   - Every closing packet edits the one chained mfg-discovery.test.ts and MFG-GAPS.md.
5. Owner decisions: the audit offers none. Those it implies are in "FOR THE OWNER'S ACCOUNTANT" below. No lawyer item.
6. Contradictions: plan 12.7 (amendment 2); block 7 and 6 multiple owners (3, 4); "who sees cost" answered three ways
   (4); block 8 against block 3 (7); block 11 against BOM-5 (10); ACCT-DOC-POSTING Q5 periodic "Purchases" against
   INV-VALUATION perpetual GRNI (accountant); block 3 says the Raise form and drafter are in CUSTOMIZE-FORMS-1, but
   that record leaves declareDocumentGeneration out (owner is X5 slice 4, so F07 stays JSON-only until then); 90 s
   (12); will go red on the next train exactly as DIST-AUDIT-1 and HANDYMAN-AUDIT-1 did (1). No conflict found with
   GL-CLOSE-FX (books lock and stock lock stay separate, as INV-VALUATION assumes) beyond the shared writer chain.

AMENDMENTS (each named packet carries its own)
1. MFG-AUDIT-1: re-record on the current train tip (TRAIN-4 e8ba9d8b9 or later) before queueing. CUSTOMIZE-FORMS-1
   flips the drafter flag of every declareLineStock step (D01, D01b, D02, E03, F08); X5-DOCGEN-2 changes G04's text;
   FAB-GAPS-3-S1 is expected to flip C04 and E01 (re-run, see 7). Fix the record: CI tier is pending (ineligible,
   AGENTS 5); the test:unit result is not in the commit message as claimed; correct the two review paths; make the
   test fail if MFG_SKIP or MFG_DUMP is set under CI.
2. MFG-AUDIT-1: add a plan line. Plan 12.9 puts manufacturing in N6 and 12.7 says work-order costing and completion
   are a Tier-B capability, "not a pile of generic field rules". Cite the owner's 2026-12-11 direction (BOM-PLANNING
   D19) and mark C08/E01/E04 (cost by typed fields and derived values) as display estimates, never the posted cost.
3. MFG-AUDIT-1 + INV-PRODUCE-1 (P9) + BOM-8: one owner for "finished goods in". Valued completion = INV P9
   (declareProduction, WIP relief). BOM-8 is its quantity-only first slice using the same produce effect, on the
   kernel chain. F08 (receive a declared purchase) = INV B3 declareStockReceive. Transfer put-in stays SERVICE-DIST
   S12b. Drop the `direction` key idea, the E04 "unit cost read from the record" idea and E05 (docgen into a stock
   transaction). Re-point probes E03/E04/F08/G06 to the real members.
4. FAB F5 owns "take with cost" (D02), as already ruled; INV B2 `valued` generalises it later with the same costing
   key. "Who sees cost" is answered three ways tonight: FAB per-type readCost, INV D11 one `inventory.cost.read`,
   BOM D10 no new permission. Permissions stay exact: one owner ruling before F5, P12 or BOM-3 ships a cost figure.
5. LINE-STOCK-APPROVAL-FIX (new, S, block 9; start now): the rule is order-dependent (D01a refuses stock on a type
   with an approval; D01c accepts the approval added afterwards and it compiles). Whether stock can then leave on an
   unapproved move was not proven by this read, and line stock is JSON-only on this base. The packet first writes
   that test; if harm is shown, fail closed in both orders with a red control (remove the check -> D01c compiles).
   "Allow both together" is a separate design, not this fix.
6. BOM-1: add the missing expected-red control (BOM-PLANNING section 10 has none for BOM-1) on what only the member
   does: the translation of `scaled`, batch and the field map into the X29 binding (swap quantity and batch -> the
   filled quantity is wrong). Unit and company checks are already X29's. Re-point C06 to the real shape.
7. FAB F1 (block 8) + SERVICE-DIST S13a/S13b (block 3): capability-inserts.ts classes docgen `create` as
   `generatedTarget` (the raised type and its lines), so once an order raises a work order, the work order's own
   Materials total is refused again (FAB control C-F1a makes that deliberate). The manufacturer needs both. Add a
   walk step "raised work order with a Materials total" and either prove docgen create goes through the generic
   create that holds the header lock and line maximum (then class it `none`, as line fill already is) or stop for
   an orchestrator ruling. Do not claim C04/E01 closed before that.
8. INV-PRODUCE-1 (P9) and INV-LABOUR-WIP-1 (P11): add controls the note lacks: a replayed completion posts once;
   a completion in a closed stock period commits nothing; in a closed books period the stock commits and the journal
   is held visibly, never dropped (INV-VALUATION section 6); completing more than planned never relieves more than
   the pool; reopen mirrors the stored lines exactly.
9. PARTS-FROM-STOCK slice 2 (D01, take on a move): the move and the stock post commit together or not at all; red
   control for a move that commits with no slip.
10. BOM-5 (block 11): it is the owner of F02; re-point the probe to declareItemFlow. It does not reserve stock: say
    so in MFG-GAPS (the audit says "over the reservation engine"). F01 (short-by on the line) has no owner: either
    BOM-5 adds a read-only on-hand/short figure on the line or the row is closed as "see the Buying worklist".
11. G16 slices (block 2): A03 reads the built-in Item, which is G16 slice 3, not slice 2; A07 and A08 belong to BOM-3
    (declareStructure roll-up and explosion), not block 2; C05 is the parent hop. Apply-parity (refuse at apply what
    the compile refuses) is its own S packet and can start now: six steps today are accepted, then fail at build
    (A03, A07, C04, C05, E01, F01; the audit's prose says four).
12. Every closing packet: publish the full manufacturer chain once through the isolated worker and record the seconds
    against the 90 s limit (the walk compiles in process only, so "can be built" is unproven on the owner's real
    publish path); state the added unit-suite seconds (fab-project-discovery alone is 225 s on the train).
13. Every closing packet: re-run the whole walk after merging the train, not only its own row (the chain is
    sequential; two packets can be green alone and red together); a row is closed only with a screen form and a
    drafter kind (JSON-only is not closed).
14. BOM-7 and all stock/production members: "the assistant prepares, a person confirms" and "no unattended runs" are
    owner settings with a Recommended preset (FAB-GAPS-3 A21), not hard-coded, except where the kernel requires a
    person (stock posting, journal posting).
15. FAB F4 owns D04 (clocked hours total; re-point the probe from addActualHoursTotal). Labour cost in money is INV
    P10/P11, not hours x a typed rate.

BUILD ORDER
Wave 1 (start now, parallel): MFG-AUDIT-1 re-record (am. 1, 2) | LINE-STOCK-APPROVAL-FIX (am. 5) | integrate
  FAB-GAPS-3-S1 / F1 with am. 7 | apply-parity packet (am. 11) | SERVICE-DIST wave 1 as already ruled.
  After their own design reads return GO, also parallel: BOM-1, BOM-3, BOM-5, INV P1, P2, P8, P10.
Wave 2: FAB F2 -> F4 | BOM-2 | PARTS-FROM-STOCK slice 2 (after the fix) | G16 slice 2 (after F2) | CUSTOMIZE-FORMS-1
  and X5-DOCGEN-2 re-landed | INV P3 (kernel #1).
Wave 3: FAB F5 (after slice 2; cost-visibility ruling first) | BOM-4 | INV P4 |
  mount chain, one at a time: BOM-6 -> S8d -> S8c (blocks 4, 5).
Wave 4: BOM-7 | INV P5 | mount chain continues: S13a -> S13b (block 3) -> ACCT-DOC-POSTING slices (block 12).
Wave 5: INV P9 with BOM-8 as its first slice (block 7) -> P7 -> P11 -> P6; G16 slice 3; P14 after ACCT-DOC-POSTING 1.
Across waves 2-5 the ledger-writer packets of INV, ACCT-DOC-POSTING, GL-CLOSE-FX, REVREC and MULTI-ENTITY are one
chain, in an order the orchestrator sets.

FOR THE OWNER'S ACCOUNTANT (decide before INV P3/P9): finished goods valued at materials + labour with no overhead;
freight expensed, not added to stock cost; costing method (average recommended) locked after the first valued entry;
purchase price variance account; "Purchases" expense (periodic) versus inventory/GRNI (perpetual) for stock bills.

FOR THE OWNER
- The audit is true and useful: buying, selling and stock work today; a manufacturer still cannot fill a work order
  from its parts list, cost it, finish goods into stock, see shortages, or get any of it into the books.
- Nothing here is a manufacturing-only screen; every gap is a shared block, and most are already designed tonight
  under other names. This read maps each gap to one owner so nothing is built twice.
- One rule is inconsistent today: an approval is refused on a record that takes parts from stock, but accepted if
  added afterwards. It is tested first and closed if it can let stock out unapproved.
- Work can start now on five small pieces; the parts-list, stock-value and books pieces wait for their own design
  reads. You owe one ruling (who may see cost) and your accountant five costing choices before stock posts to the books.

## Orchestrator ruling (2026-12-11)
GO with amendments; audit rides TRAIN-5 (re-record only for named train causes). Blocks 2, 3, 6, 9, 10 launched as build lanes now; blocks 1 and 11 are BOM-1 and BOM-5; block 7 is INV-VALUATION P9; block 8 is FAB-GAPS-3-S1. Accountant points (no overhead in finished-goods cost, freight expensed, average costing locked after first valued entry, PPV account, periodic vs perpetual) taken as recommended and flagged for the accountant.
