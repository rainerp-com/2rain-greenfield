GO
(GO with 27 amendments. P2P-0, P2P-1 and P2P-2 may start now. Later packets wait on named work in other designs; see WAVES.)

Read of origin/packet/PROCURE-TO-PAY-DESIGN @ c142333af (packet record + docs/design-notes/PROCURE-TO-PAY.md, docs only)
against origin/packet/TRAIN-3 @ c3910fd26. Read in full: the packet, its note, the ACCT-DOC-POSTING packet record, its
design read and orchestrator ruling @ ec3ea7902, the INV-VALUATION packet record and its blocks/packets/decisions sections
@ 2dd62ca90. Keyword-searched only (matching passages read): AGENTS.md, the plan, ACCT-DOC-POSTING note, ACCOUNTING-STATUS
audit @ 8e4da021c, GL-CLOSE-FX @ 43255970e, MULTI-ENTITY @ 721e1b052, SERVICE-DIST-GAPS @ 6883beebe, INTEGRATIONS
@ 936b01f8f, BOM-PLANNING @ 9a5677ff8, X22, X30, X5-DOCGEN-1. Read-only; nothing run, nothing edited.

TWO INPUTS OF THE NOTE ARE STALE
- INV-VALUATION is now pushed (2dd62ca90). The note says it was not, and its four "seams" now collide with real packets.
- ACCT-DOC-POSTING was ruled after the note was written: issue-with-application moved to a new packet ACCT-DOC-CORE
  (launched), with 22 amendments. Several bind P2P (below).

1. GENERIC BLOCKS AND REUSE: mostly yes; six places are not
Cited files all exist on TRAIN-3 (about 30 paths checked). Opened and confirmed:
- goods-receipt.ts:493-510 refuses RECEIPT_QUANTITY_OUT_OF_BOUNDS outside [0, ordered]; no tolerance. As cited.
- commercial-amounts.ts:143-163 threeWayMatch compares quantity only; its comment says "shown, never enforced". As cited.
- progress-schema.ts:10-33: cap is the strict literal kind 'storedField'; lineClass is z.never(). As cited.
- open-item-schema.ts: five fixed states; direction receivable/payable, side debit/credit. As cited.
- 0103:36-38: one ledger writer call per transaction (ledger.oneEntryPerTransaction). As cited.
- open-item-capability-executor.ts:530-533 refuses openItem.approvalRequired without grant and human. As cited.
- inventory-document-posting.ts: readers 26/27/28 for issue/return/valued; no declared receive. As cited.
- move-approval.ts and X30 note: a decision is bound to the move, its arguments digest, release and revision image;
  requesterMayDecide defaults to false.
- 0089_line_fill_claims.sql is immutable membership of lines a fill created (no live/released state). It is not a
  fit for run claims; a new claims table is justified.
Not generic or duplicated:
a. Declared stock receive is designed twice. INV-VALUATION B2 takes `documentStock/v4` (costing valued) and B3 is
   `declareStockReceive` (X9 slice 4). P2P-5 takes the same rung for the same block.
b. `purchase_price_variance` role: INV-VALUATION P2 (LEDGER-STARTER-3) creates it. P2P must not mint a second (ADP amd 19).
c. Bill <= received and credit <= original line are also ADP amendments 11 and 12 on ACCT-DOC-PAYABLES. Two mechanisms for
   one bound if both are built.
d. `paymentRuns` is payable-only by wording ("per supplier", payable open item). The same engine is a customer refund run
   and a pre-authorised debit collection run. It should take direction from the item type.
e. One-off screens: "apps/web run page" and "bill preview block" are hand-built pages. Owner direction forbids them.
f. Domain names in generic code: `platform.procurement_tolerances`, `P/supplier-return-*.ts`, both test fixtures are
   purchasing-shaped. No sales-side fixture proves the match, return and run blocks are direction-neutral.
Also: the landed-cost allocator duplicates INV-VALUATION P1's "rounding allocator".

2. INVARIANTS: I1-I10 are right as stated; these are missing or wrong
- Locks: nothing says a run, return, landed claim, short close or void refuses in closed books or a closed stock period
  (separate locks, ACCOUNTING-STATUS ruling). A run dated in closed books fails supplier by supplier instead of at approval.
- Tolerance meaning is ambiguous: zero is both "zero tolerance" and (for absolutes) "off". With 2% and absolute 0, does
  every bill hold? It must be stated: null = off, 0 = any difference holds, held if ANY enabled limit is exceeded.
- expectedUnit = 0 (free goods): pricePct divides by zero. Favourable variances (bill below expected): hold or pass unstated.
- Currency: bill currency different from order/receipt currency has no refusal. Unit: no stated rule beyond X31's unit field.
- Tax: I5's expected credit is qty x billed unit only. A credit must mirror the bill line net of discount with its tax
  through the original line (ADP ruling Q4, amendment 12). Landed shares must state net of recoverable tax.
- Run resume: no control for a crash after a payment commits and before its result row. (run, counterparty) must be unique
  in the same transaction as the payment.
- I6 has no red for the sum identity, for credits used above bills, or for a credit-expected bill entering a run.
- I7 (supplier net owed = payable control balance) has a worked example but no expected-red.
- Landed cost: a receipt reversal or return under a live claim is unstated; zero-value basis (all lines 0) divides by zero.
- I9 on the built-in receipt reads "links that name the order line", but built-in bills are not links until P2P-11. As
  written the PAYABLES claim-6 hole stays open until then.
- Short close and over-receipt on the built-in order: order auto-close/reopen (definition.ts:68-131, moved only by
  receiving) must use the effective cap; unstated.
- I10 (company walls) has a red only for the decision lookup, not for claims, run lines or landed claims.
- ADP specifies issue-with-application only one-to-one (its replay red says "one receipt, one entry, one application").
  A run payment needs one payment applied to many bills plus credits in one transaction. Not confirmed available.
Every invariant in the note has an oracle or scenario; reds exist for I1, I3, I4, I5, I8, I9 and parts of I2/I6. None for
I7, I10 beyond decisions, or the gaps above.

3. MIGRATIONS AND EXISTING TENANTS: safe if four things are proven
No production tenant (ADR-0066). All new tables are additive; every block is opt-in by declaration; defaults zero.
Behaviour changes by default that the note does not call out:
- P2P-2 rewrites the allocation check existing progress links use. Must be byte-identical for storedField caps, with a
  reader rung so an older reader refuses the new cap kinds by name.
- P2P-3 hooks the issue path of every open-item type. Must be a no-op for a type with no documentMatches (same rule as
  ADP amendment 7).
- P2P-9 turns inventory-landed-cost.ts into a claims reader: bills with no claims would lose today's displayed landed
  cost, and INV-VALUATION D12 says non-enrolled companies keep today's estimate.
- P2P-4 adds a refusal on built-in receipt corrections (intended; say so in the record).

4. PARALLEL SPLIT: not as parallel as drawn
Pairs that touch the same files and must be serialised:
- P2P-2 x P2P-4 x P2P-6: progress SQL (0114/0115 successors). Noted in the design; 4 and 6 parallel only if 6 adds no SQL.
- P2P-3 x P2P-4: the note puts both in day 2 but 4 needs 3's settings table. (Fixed by P2P-0 below.)
- P2P-3 x P2P-9 x P2P-8 x ACCT-DOC-CORE x ACCT-DOC-RECEIVABLES/PAYABLES x GL-CLOSE-FX FX-3 x INV-VALUATION P14 x
  MULTI-ENTITY ME-6: open-item issue/void path (open-item-capability-executor.ts, open_item_* SQL, open_item_post_plan).
  P2P-9 writes claims at issue and void but the note leaves it out of the chain and runs it beside P2P-8.
- P2P-4 x P2P-5 x INV-VALUATION P3, P4, P5, P9, P7, P11, P6 x PARTS-FROM-STOCK: goods-receipt.ts /
  inventory-posting-service.ts. INV's kernel chain alone is seven lane-days and starts in its wave 1.
- P2P-5 x P2P-6: the return's stock issue and its `reduce` allocation must commit together. If that needs the kernel
  document-stock route, P2P-6 is a kernel lane.
- P2P-11 x ACCT-DOC-PAYABLES x any lane editing purchasing/definition.ts, app.authored.json, release goldens, seeds.
- P2P-6 x ACCT-AP-AGING-1: open-item-detail.ts. P2P-10 x INV-VALUATION P12 x AI-EMPLOYEE x FILL-FROM-FILE: agent catalog.
- P2P-1 x P2P-2 x every block lane: schemas.ts key list, apply.ts, reader-rung registry (hot files; regen script exists).
Size: P2P-1, 2, 4, 7, 9, 12 about a day. P2P-3 (settings, table, issue hook, decisions, badge, preview) and P2P-8 (block,
selection, claims, approval, processing, resume, page) are each nearer two: split engine from surface. P2P-5 is 1.5.
P2P-11 is two days (four adoptions on the shipped release plus goldens and the compile measurement): split in two.

5. OWNER DECISIONS
Sensible as recommended: D1, D4, D6, D9, D10, D11, D12, D16.
- D3 (all zero): right as the stored default (no change for anyone). Add a one-click Recommended preset beside it
  (for example 1% and CAD 5.00 per line, 0% over-receipt), or every one-cent rounding difference holds a bill.
- D5/D12 (no self-approval): right as Recommended, but a one-person company can then never approve. Make it an owner
  setting (X30 already has requesterMayDecide), Recommended off.
- D16: keep "a person confirms" (kernel rule 0083:158, ADP ruling). Do not hard-code extra AI refusals beyond the kernel;
  phrase the rest as owner settings with Recommended preset (ADP amendment 15).
- Missing decision: does a supplier return reopen the order line for a replacement delivery? Recommended: yes for
  "return for replacement", no for "return for credit", chosen on the return.
- Missing decision: favourable variances. Recommended: hold both directions by default; owner may pass favourable ones.
ACCOUNTANT:
- D2 expected price = receipt cost else order price (what variance means in the books).
- D13 + landed cost: freight into item cost or expensed. INV-VALUATION D6 says expense in v1; X22 ruling Q3 and this note
  say a stock bill with freight stays unissued until capitalisation exists. One answer is needed.
- D14 whole price variance to a purchase-price-variance expense.
- D15 no debit memo; uncredited returns written off by manual journal, including what happens to the input tax claimed.
- D7 return relieved at receipt cost. D17 deposits shown as unapplied payments (prepayment presentation).
- Tax on supplier credits and returns (which return period; ADP Q4 is already with the accountant).
LAWYER:
- D8 holding back payment on a bill while a credit is expected (set-off against the supplier's terms).
- Bank file and remittance: storing supplier bank details, and who may change them (privacy and payment-fraud duty).
Owner to confirm: supplier returns are plan stage N3-03 and sit under the distributor freeze (R2) that
SERVICE-DIST-GAPS still lists as an open owner question. P2P-6 assumes tonight's direction lifts it.

6. CONTRADICTIONS
- INV-VALUATION B2/B3 vs P2P-5 (same rung, same block). INV D6 vs P2P-9/X22 Q3 (freight). INV P14 vs P2P-3/BILL-CLAIM
  design (three owners of "which receipt a bill line clears").
- ADP amendment 8: no second writer call per transaction. P2P-8's one-transaction-per-supplier respects it. Good.
- ADP amendment 14: no Purchasing-only code; X26 supplier-total check moves to declared move guards. P2P-11 must not
  re-implement it. ADP amendment 16: the shipped release compiles in 47-52 s locally and 88-109 s on CI against the 90 s
  limit; P2P-11 adds four declarations to it and no P2P packet measures compile.
- X30 binds a decision to the move, its arguments digest and the revision image (0119). A new decision kind bound to a
  variance digest is a second binding. The existing arguments digest can carry it.
- X22 A12 ("define the variance exit before matching ships; keep the exact match tolerance") is met by D14 + D3.
- GL-CLOSE-FX FX-3 adds a realised-exchange entry at settlement. A foreign-currency run payment would then need two
  entries in one transaction. FX-3's to solve; it joins the issue-path queue and must test against a run payment.
- Records: packet record is inside 80 lines. No conflict with AGENTS rule 17/19 once 1e and 1f are fixed.

AMENDMENTS (each build packet carries the ones that name it)
All packets
1. Re-ground on INV-VALUATION 2dd62ca90 and the ADP ruling at ec3ea7902. "ADP S1" becomes ACCT-DOC-CORE everywhere.
2. No domain names in generic code: `document_tolerances` not `procurement_tolerances`; `counterparty` not `supplier`;
   no `supplier-return-*` engine files. One of the two fixtures is sales-side (order / shipment / customer invoice,
   customer return, refund run). PRESS011 stays the gate.
3. No hand-built pages. Preview, held badge, run selection and remittance are declared panels, lists and docgen on the
   generic record page, installable from Customize. A packet that needs apps/web page code stops.
4. Every packet adds: closed books refuses, closed stock period refuses (where stock moves), and a company-wall red on
   each new table (decisions, claims, run lines, landed claims, closures). PostgreSQL files are registered inside the
   shard time budget. P2P-8a carries a red for I7: a run that leaves supplier net owed != control balance.
P2P-0 TOLERANCE-SETTINGS (new, S, wave 1; carved out of P2P-3)
5. Settings table and governed put only. null = check off, 0 = any difference holds; held if any enabled limit is
   exceeded. Stored default: price percent 0, over-receipt 0, absolute limits null (D3: any difference holds; the block
   is opt-in and zero equals today's built-in behaviour). Ships a one-click Recommended preset and the "hold favourable
   variances" setting (Recommended on). Use an existing company-settings block if one exists; else this is the generic
   one, keyed by setting ID, not a procurement table.
P2P-1 MATCH-DECL
6. Engine rules stated and tested: expected unit 0 always holds (absolute limits only); bill, order and receipt currency
   must match or MATCH_CURRENCY_MISMATCH; expected price is net of line discount; variance is on the pre-tax line amount.
7. P2P-1 builds match-variance and receiptCap only. The landed-cost allocator and the run arithmetic, which the note's
   test section groups with them, belong to P2P-9 and P2P-8 (amendment 23).
P2P-2 PROGRESS-CHAIN
8. Byte-identical receipts and refusals for existing storedField links (proof in the record); reader rung so an older
   reader refuses `cap.kind='link'` and `reduce` by name. This packet is the single quantity bound for ADP amendment 11
   (bill <= received): ACCT-DOC-PAYABLES uses it and builds no second check. Land it before ACCT-DOC-PAYABLES.
P2P-3 MATCH-HOLD (split: 3a engine and SQL, 3b declared surface)
9. No-op for an open-item type with no documentMatches, proven on an existing declared type.
10. Prefer X30 as it is: 0119 already binds a decision to the move's arguments digest, so the variance digest can travel
    as a declared move argument on the issue transition with no new table. If X30 cannot make approval conditional on
    "held", fall back to the note's `matchVariance` kind on X30's row and worklist. Never a separate decision table.
11. The match records which receipt movement each bill line clears, once. INV-VALUATION P14 and the bill-claim issuer
    read that row; neither re-derives it. No new ledger role.
12. Reds added: tolerance off vs zero; favourable variance; expected 0; a source price edit after approval is stale.
P2P-4 RECEIVE-TOLERANCE (split: 4a declared progress SQL; 4b built-in bounds in goods-receipt.ts, kernel slot)
13. 4b: order auto-close and reopen use the effective cap (ordered + allowance - closed). The built-in floor (I9) reads
    today's billed quantity through an existing read, or is moved by name to P2P-11 and the record says the hole stays
    open until then. Record the new correction refusal as an intended behaviour change.
P2P-5 DECLARED-RECEIVE
14. One declared receive. Merge with INV-VALUATION B3; one owner, one rung, in INV's kernel chain after INV P3. Quantity
    plus captured cost here; B2's `valued` costing is a later rung. Waits until the two designs name the owner.
P2P-6 SUPPLIER-RETURN
15. Confirm with the owner that R2 is lifted for returns. The draft credit uses X5 docgen's `create` target (built,
    X5-DOCGEN-1 claim 1); if the credit needs the `bill` target (refused by name in slice 1), wait for X5-DOCGEN-2.
    Prove the stock issue and the `reduce` allocation commit or roll back together; if that needs kernel code, this is
    a kernel lane.
16. Expected credit = the original bill lines' net and tax (ADP Q4), not qty x unit. Carry the "reopen for replacement"
    choice. Reds: return in a closed stock period; credit-expected bill offered to a run.
P2P-7 CREDIT-MATCH
17. Over-credit, two bounds under the original line's lock: quantity (returned - credited, through amendment 8) and
    amount (sum of credits never exceeds the line's net and its tax; this is ADP amendment 12, built once, here or in
    ACCT-DOC-PAYABLES, whichever lands first). A price-only credit has only the amount bound. Red: two credits of one
    line both issue.
P2P-8 PAYMENT-RUN (rename the block `settlementRuns`; split: 8a engine, 8b declared surface)
18. Depends on ACCT-DOC-CORE taking one payment with N applications (and credits) in one transaction. ADP specifies it
    only one-to-one; confirm with the CORE lane now while it is in flight. If it stays 1:1, P2P-8 stops. Never loop
    writer calls.
19. Direction comes from the item type; one counterparty per payment.
20. Refuse at approval when the pay date is in closed books. Runs stay single-currency as designed.
21. Reds added: resume after a committed payment issues a second one; sum identity (payments = applications = selected
    - credits); credits used above the bills; item of company B in company A's run. requesterMayDecide is an owner
    setting, Recommended off.
P2P-9 LANDED-COST
22. Joins the open-item issue chain after P2P-3. Keep today's display for bills with no claims (no change for existing
    data, INV D12). The charge carries a declared choice `expense | capitalize`; `capitalize` in an enrolled company
    stays a draft until INV's V3 (X22 Q3). Which is Recommended waits for the accountant; either answer fits the code.
23. Shares are net of recoverable tax. Zero basis refuses by name. A receipt reversal or return under a live claim
    refuses. Reds for both, plus the two already listed. One largest-remainder allocator shared with INV-VALUATION P1
    (whichever lands first owns it; the other imports it).
P2P-10 AI-BILL
24. No refusals beyond the kernel's human confirmation. Every new operation is added to capability-children.ts. The
    match proposal reads through the person's staging reader (as designed). Evals prove the kernel refusal, not a list.
P2P-11 BUILT-IN-ADOPT (split: 11a match + label retirement; 11b return, run, landed)
25. After ACCT-DOC-PAYABLES. Measure the Customize sandbox compile before and after; the 90 s and 1 GB limits do not
    move; a red is a stop. X26 supplier-total stays a declared move guard (ADP amendment 14). No new first-party page.
P2P-12 REMITTANCE
26. Docgen and the existing outbound path only. CSV through the INTEGRATIONS export if INT-4 has landed, else the
    existing list export. Sending is a person's action. Bank details shown only to holders of a declared permission.
Orchestrator
27. Rule three cross-design points before wave 3: who owns declared receive (amendment 14); freight on stock bills
    (INV D6 vs X22 Q3); one queue for the open-item issue path across P2P, ADP, FX-3, INV P14 and ME-6.

BUILD ORDER
Wave 1 (start now, in parallel, about a day each; land one at a time for migration numbers):
  - P2P-0 TOLERANCE-SETTINGS
  - P2P-1 MATCH-DECL (pure engine, declaration, oracle)
  - P2P-2 PROGRESS-CHAIN
Wave 2 (after wave 1):
  - P2P-3a MATCH-HOLD engine: takes the open-item issue slot after ACCT-DOC-CORE has merged; then 3b surface.
  - P2P-4a declared over-receipt and short close (after 2); then P2P-4b in one kernel slot, agreed with INV's chain.
  - P2P-6 SUPPLIER-RETURN (after 1, 2, 4a's SQL), once the owner confirms returns are unfrozen (amendment 15).
Wave 3:
  - P2P-9 LANDED-COST (issue slot after 3a).
  - P2P-8a SETTLEMENT-RUN engine (issue slot after 9; needs CORE confirmed N-way and ACCT-AP-AGING-1 merged); then 8b.
  - P2P-7 CREDIT-MATCH (after 3, 6).
  - P2P-5 DECLARED-RECEIVE in INV's kernel chain after INV P3, once the owner of the block is named.
Wave 4:
  - P2P-12 REMITTANCE (after 8). P2P-10 AI-BILL (after FILL-FROM-FILE s1, 3, 8).
  - P2P-11a then 11b (after ACCT-DOC-PAYABLES, 3, 6, 8, 9), serial with every release-JSON lane.
Open-item issue queue, one at a time: ACCT-DOC-CORE -> P2P-3a -> P2P-9 -> P2P-8a -> ACCT-DOC-PAYABLES -> P2P-11.
(ACCT-DOC-RECEIVABLES, FX-3, INV P14 and ME-6 take slots in the same queue as the orchestrator orders them.)
Honest length: about six to seven working days, not four, because two shared queues (bill issue path, stock kernel)
are also used by the accounting and stock-valuation work.

FOR THE OWNER
The design is right: receiving, bill matching, supplier returns, payment runs and landed cost are five reusable blocks any business can switch on from Customize, and nothing changes for anyone until they do.
Three pieces can start today; the rest waits on shared parts that the accounting and stock-value work is also changing, so expect about a week, not four days.
Please confirm the freeze on returns is lifted, and decide: one person or two to approve a price difference and a payment run in a one-person company; and whether a return can reopen the order for a replacement.
Ask your accountant about freight (into item cost or expensed), price differences, returns the supplier never credits and tax on supplier credits; ask your lawyer about holding back payment while a credit is expected and about storing supplier bank details.

NOT VERIFIED: X31 note requirement 3; X26 note and its risks; PAYABLES rulings PY-G/PY-I and claim 6; X9 and
FILES-STAGING notes; 0114/0115/0119/0120/0094/0083 bodies; ACCT-AP-AGING-1 and FILL-FROM-FILE-1-DESIGN claims;
workspace.ts:897-913, definition.ts and approvals.ts line ranges; payables-capability-executor.ts:9-17 and :52-63;
inventory-landed-cost.ts body; whether X30 can be conditional; whether X5's `create` target can draft a credit with lines
linked to bill lines; whether a generic company-settings block or a second allocator already exists (repository search
was not available); the ACCT-DOC-CORE branch (not in local refs; only three branches were fetched); whether R2 has been
ruled since the SERVICE-DIST-GAPS note; REVREC-ASSETS and REPORT-BUILDER notes (not opened); HOT-FILES-1 being on main.
Day estimates are judgement. Tax and legal points are for the accountant and lawyer, not rulings.

## Orchestrator ruling (2026-12-11)
GO, 27 amendments adopted. Wave 1 (P2P-0, P2P-1, P2P-2) launched now from origin/packet/TRAIN-3; they land one at a time for migration numbers. Later waves wait on the named ACCT-DOC / INV-VALUATION work. Owner asked: returns freeze lifted; one or two approvers for a price difference and a payment run in a one-person company (recommended: one person may approve, with an audit trail); whether a return can reopen the order (recommended: yes, as an option). Accountant and lawyer questions recorded.

## Owner decision addendum (2026-12-11)
Owner reply 2026-12-11 ~03:06Z, verbatim: "Yes, as recommended" (answering: "Approve the purchasing and integrations calls as recommended?").
Approved: the freeze on supplier returns is lifted; in a one-person company one person may approve a price difference and a payment run (audited); a return may reopen the order for a replacement (an option each business turns on). Merge gates for these are released.
