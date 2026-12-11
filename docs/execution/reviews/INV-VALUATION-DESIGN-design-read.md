GO
Build may start now on wave 1 only (P1, P3, P8, and P2 with its merge gated). 37 amendments below; the kernel chain is about 12 lane-days, not 7.

Read of origin/packet/INV-VALUATION-DESIGN @ 2dd62ca90 (two docs files, 449 lines) on base TRAIN-3 c3910fd26. Read-only; nothing run.

------------------------------------------------------------------
ANSWERS
------------------------------------------------------------------
Q1 Generic blocks and reuse: YES, with three gaps.
- B1-B9 name no first-party entity and reuse what exists: X22 rails, X9 facts, locations for bins (ADR-0069 confirms bins are location attributes, no new dimension), addTimeEntries, the documentStock binding, the five agent tools.
- Gap: B3 declareStockReceive has no packet. B2's documentStock/v4 binding and its reader rung have no named owner.
- Gap: P1 would be a third moving-average implementation beside replayInventoryValue (inventory-valuation.ts) and freezeStockCosts (document-stock-cost.ts).
- Gap: the note never mentions X22's cross-lane ruling (X29 PRODUCTION, 2026-11-29) that a build is a neutral convertOut/convertIn with no P&L leg. P9/P11 book labour applied and variance. No convert effect exists in the kernel today.
- Note §6 last row overstates: `openItemPost.directStockCounter` (M/0103:222) refuses a payable bill line on the inventory-asset or cost-of-sales role only. Manual journals are gated only on designated accounts of enrolled companies (M/0103:120-123), and ADR-0093:101 allows a manual journal to cost of sales. WIP is in neither gate.
- Cited files: every one I looked up exists (M/0071 is `0071_ledger_journal_core.sql`; its line cites were not read). Checked and correct: M/0103 (:4, :15 empty view, :21, :36-38 one call, :73, :221, :279), M/0104 (:2, :24-33 only neutralTransfer, :54-58, :72 enrolment, stock_check_fresh valuedRefused, :152), document-stock-cost.ts (:82 mirror, :119-141 allocator, :143, :155 order refusal), stock-serializer.ts:30-36, document-posting-schema.ts:62-71, patch.ts:746-805 kinds, M/0133 has no rate or cost, inventory-posting-service.ts is 10 820 lines, plan :3446 and :3861-3862, TIME-CLOCK §9 half-even, sandbox limit 90 000 ms.
- Not verified: line numbers inside inventory-posting-service.ts, M/0071, M/0099, M/0101, M/0102, M/0015, tools.ts:1-108, location/definition.ts lines, whether an item-master (pool) lock exists in the kernel.

Q2 Invariants: right in shape, not complete.
- I4 is written with the sign reversed against X22:108 (pools = booked balance + known deltas on held documents).
- Missing: WIP pool never negative; completion at zero WIP; receipt reversal of a part-consumed FIFO layer; negative-stock policy changed after enrolment; the A11 hold chain; a pool lock (the identity lock includes location, the pool does not); I7 has no held term.
- I12 (append-only) is in neither oracle. I8 (each line traces to its facts) and the lot half of I10 (a lot never negative) have no control. Controls are also missing for: replay / second outcome, a receipt claimed twice, variance clearing GRNI exactly, a closed ledger period, the two-location serial race, and non-enrolled output staying identical after the engine swap.

Q3 Migrations: safe by default (non-enrolled companies keep today's behaviour, D12), with four holes: the P4 engine swap runs for every company; P7 re-baselines every stock table; B6 must not add a field to existing releases; a company with any stock movement can never enrol (M/0104:72, X22 A1) and no opening-stock path is designed.

Q4 Parallel split: partly. Sizes: P3, P4, P7, P9 are each more than a day. The record, the §8 table and the §8 prose give three different kernel orders. Pairs that touch the same files and must be serialised:
- P3, P4, P5, P6, P7, P9: inventory-posting-service.ts, stock_check_fresh, the facts CHECK (the note says so).
- P14 with ACCT-DOC-PAYABLES (S2), FX-3 and PROCURE-TO-PAY P2P-3/P2P-9: open_item_post_plan and the bill match itself. The note waves P14 parallel against its own rule.
- Anything that replaces ledger_write_entry: P3 (if it does), P9/P11 (protected WIP claim), P14, GL FX-1, REVREC SCHED-CORE-1, MULTI-ENTITY ME-3, ACCT-DOC S1. A later CREATE OR REPLACE silently drops an earlier branch's change.
- P2 with REVREC ASSET-REGISTER-1 (both claim "starter chart v3") and GL FX roles: core role list and starter version.
- P10 with P11: time-clock.ts. P8 with P12: stock read models. P9, P11, P13 with BOM-1/3/5: patch.ts and ai-draft-kinds.ts.
- Mount chain (AGENTS §3, ACCOUNTING-STATUS amendment 16): P3, P8, P12 and P13 each add operations or queries; two that mount the same module build in parallel but merge one after the other.

Q5 Owner decisions: D2, D9, D10, D11, D12 are sensible as recommended. Accountant needed: D1 (method is an accounting policy), D3 (serialised goods under average cost), D4 and D5 (both overturn X22 rulings: unpriced gains held; exact bill match), D6 (freight-in is normally inventory cost), D7, D8 (no overhead; wage-only labour rate), where the five new roles sit on the P&L, and the credit side of opening stock. Lawyer: none.

Q6 Contradictions:
- X22 A12 and the X9-S3 carry ("ship revaluation early"; refuse cost-hold-producing events until cost resolution ships) against P6 placed last.
- ADR-0067 ("no kernel layers, no persisted value") against P5's layers and projection. ADR-0093's 2026-11-29 amendment covers inventory and cost of sales only, not WIP or labour. ADR-0093 door 2: role names are permanent and owner-ratified, yet the note does not list the five roles as a one-way door.
- humanRequired is hard-coded for postings; owner ruling 2026-12-10 05:20Z and ACCOUNTING-STATUS amendment 17 make it an owner setting with a Recommended preset.
- ACCOUNTING-STATUS amendment 5 (coverage line): stock holds are not in the shared count.
- PROCURE-TO-PAY-DESIGN (pushed tonight, written without seeing this note) designs the same bill match: a `documentMatches` rule with owner tolerances, a hold beyond tolerance, variance to a PPV role (its D14) and landed cost (P2P-9, waits on this note). That duplicates P14 and D5, and answers D6 differently (capitalise).
- SERVICE-DIST-GAPS design read (S9): lots and serials also reach reservations, counts and line stock, and need their own note and read. P7 lists none of the three.
- FAB-GAPS-3 (F5, F6) mints a cost-read permission; D11 mints `inventory.cost.read`. One permission, not two.
- GL-CLOSE-FX: pools are per cost currency; no seam for home currency is named. Rounding (half-up per document here, half-even in TIME-CLOCK and GL D5) is consistent as designed.
- TIME-CLOCK slice 5 still depends on X7 and X12; not verified as landed.
- 90 s compile: five new Customize members and no measurement owed.
- Not read: REPORT-BUILDER-DESIGN, INTEGRATIONS-DESIGN (branches exist), AI-IMPORT.

------------------------------------------------------------------
AMENDMENTS (each build packet carries its own)
------------------------------------------------------------------
All packets
1. One kernel order, stated in the corrected waves below; the record and note §8 are corrected to it.
2. Any packet that replaces ledger_write_entry, open_item_post_plan, stock_check_fresh or the facts CHECK copies the latest body on its base, names the prior packets whose expected-red manifests it re-ran, and waits its turn in the ledger-writer queue shared with FX-1, SCHED-CORE-1, ME-3 and ACCT-DOC S1/S2.
3. Confirmation of a posting by the assistant follows the AI-EMPLOYEE owner setting (Recommended preset: a person confirms). No block hard-codes humanRequired. Money exactness, company walls and locks stay always on.
4. Any packet adding a Customize member or binding (P4B, P7B, P9B, P11, P13, P15) reports the isolated-compile time before and after on the rental and mfg discovery walks and stops if a step nears 90 s. The limit is never raised. Existing releases compile byte-identical.
5. The splits named below (P4, P6, P7, P9) are proposals for the orchestrator (AGENTS §3). If not taken, the first half is a checkpoint inside one two-day lane. Either way each half ends with its own "Test it yourself". Each packet that adds operations or queries names its module; two in the same module merge one after the other.

P1 INV-ENGINE-1
6. New files only. Add a property test: engine = replayInventoryValue on known-cost sequences. P4A then deletes the duplicate fraction and allocator code in document-stock-cost.ts; folding replayInventoryValue onto the engine is filed for P12. Register in engines.manifest.json if rule 16 requires (that file is Critical).
7. The engine returns a refusal for: negative WIP, completion at zero WIP, reversal of a part-consumed layer. The oracle asserts I12 by comparing stored rows before and after every later step.
8. Property seeds bounded so the unit run stays inside its shard budget.

P2 LEDGER-STARTER-3
9. STOP (a) before merge: the owner ratifies the five role names (ADR-0093 door 2). Build may proceed.
10. One owner for the starter version: P2 takes v3; REVREC ASSET-REGISTER-1 and GL FX roles take the next numbers or join this packet. One PPV role shared with PROCURE-TO-PAY D14. State where each new role sits on the P&L (ACCT-STATEMENTS-1 subtotals by role); accountant confirms.
11. WIP protection is by designated account of an enrolled company (ledger_origin_accounts), not a wider role refusal. Control: a non-enrolled company's manual journal to cost of sales still posts.

P3 INV-BOOKS-RECEIVE
12. Does not depend on P2 (its roles exist). Until P6A lands, refuse before any write every event that would produce a cost hold: unknown receipt cost, negative coverage, mixed currencies (X22 A12). External holds (closed ledger period, missing map) and their release stay in P3 as X22 Q2 ruled, with the control "closed ledger period commits stock, holds the journal, zero writer calls". Orchestrator option, my recommendation: rule an interim refusal for those too, which keeps P3 near one day and out of ledger_write_entry; holds and release then move to P6A.
13. Controls: retry of the same receipt writes one entry and one outcome; two-company fixture; a one-cent change in a stored component is named by the reconcile. I4 stated as X22:108.
14. A company with no method row is moving average. Changing the negative-stock policy away from reject while enrolled is refused, with a control.

P4, proposed split: P4A INV-ENGINE-SWAP and P4B INV-BOOKS-RELIEVE
15. P4A: freezeStockCosts calls the engine; no new effect. The X9-S3-VALUED manifest and tests pass unedited, plus a differential test old against new on stored fixtures. Non-enrolled companies see identical facts.
16. P4B: name the lock that serialises a company-wide pool across locations and how the pool replay stays bounded as history grows (a moving-average projection or a checkpoint). Control: two concurrent issues of one item from two locations relieve the right cents.
17. P4B owns documentStock/v4 (B2) and its rung. A v3 `movingAverage` declaration in a FIFO company refuses with a typed code; it is never reinterpreted.
18. P4B: the A11 pool hold chain is an interim refusal until P6A.

P6, proposed split: P6A INV-HOLDS-REVALUE (moves to right after P4B) and P6B INV-GAINS
19. P6A: cost holds, their release, revaluation (B9), the A11 pool hold chain, and stock holds counted in the shared "missing from the books" coverage count (ACCT-DOC-COVERAGE). Revaluation is also the route PROCURE-TO-PAY P2P-9 uses to capitalise landed cost; name that seam.
20. P6B: D4 needs the owner's and accountant's yes because it overturns X22 ("an ordinary unpriced gain is held"). Until then gains with no cost are held.

P5 INV-FIFO-1
21. Carries an ADR-0067 amendment (stored layers; one-way door, owner). A receipt reversal whose layer is part-consumed refuses; control. Layer projection reconciled in-transaction with a red.

P7, proposed split: P7A INV-DIMENSION-V2 (storage only, everything `unspecified`, on-hand digests byte-identical for every existing item) and P7B INV-TRACKING-RULES
22. P7B: serial ≤ 1 is enforced by a lock or constraint keyed (company, item, serial) without location; control: two receipts of one serial at two locations at once, exactly one commits. Applies to non-enrolled companies too.
23. P7A adds one line to FIRST-TENANT-OWED: after the first tenant this is a transition, not a re-baseline.
24. P7A/P7B list every stock path the tracking member reaches, including reservations, counts and line stock (SERVICE-DIST-GAPS read, S9), and add a control that a lot cannot go negative. If the list does not fit two days, stop for the orchestrator.

P8 INV-BINS-1
25. Owns the warehouse-of read; P12 reuses it and lands after P8. No new stock dimension (ADR-0069).

P9, proposed split: P9A INV-PRODUCE-KERNEL (WIP facts, issue to WIP, completion) and P9B INV-PRODUCE-CUSTOMIZE (close and variance, declareProduction member, drafter kind)
26. P9A records a ruling line: the WIP route supersedes X22's neutral-convert contract for records with labour or partial completion; a build with no labour and one completion may still be neutral. Carries the ADR-0093 amendment for WIP, labour applied and variance. Needs P2 merged.
27. P9A invariants and controls: WIP pool ≥ 0 after every fact (return or un-approve after completion refuses); completion at zero WIP refuses unless a person confirms zero cost; I7 gains the held term; one completion retried writes one entry.
28. P9B reads the planned quantity and output item from the same fields BOM-5's `make` flow names; the owner declares them once.

P10 TIME-COST-1
29. Entry check: X7 and X12 are on the base; if not, stop before any code. Accountant confirms whether the rate is wage only or burdened.

P11 INV-LABOUR-WIP-1
30. Idempotency key is the approve revision; one WIP fact and one entry per revision. "Approve all" writes one entry per transaction or one transaction per record (one-call rule). A closed ledger period refuses the approval (labour has no stock document to hold). Control: un-approve after completion refuses.

P12 INV-READS-1
31. After P8 and P4B. Reads use projections, not a full replay per row; a 50-row page stays under 3 s. Cost columns need one cost-read permission shared with FAB-GAPS-3 F5/F6 (whichever exists on the base is reused, not a second one); BOM rolled cost follows it. Control: a posted line's stored movement IDs resolve to its facts (I8).

P13 INV-TRACKING-UI-1
32. The tracking field appears only where an item has tracking on. Serialised with P9B and P11 on patch.ts and ai-draft-kinds.ts.

P14 INV-BOOKS-BILL
33. One bill match, not two: before P14 or PROCURE-TO-PAY P2P-3 starts, the orchestrator rules the owner. Recommended: P2P owns the match rule, tolerance and hold; P14 shrinks to the stock side (the GRNI claim issuer and the variance entry).
34. Runs after ACCT-DOC-PAYABLES (S2) and P4B, in the ledger-writer queue. The match stays one bill line to one receipt entitlement, full quantity (X22 Q3). D5: the variance is shown in the issue review and confirmed; above an owner-set threshold (Recommended preset) it needs approval. Accountant rules whether a difference on stock still on hand goes to variance or to stock. Controls: a receipt claimed twice refuses; GRNI for the receipt is exactly zero after match; void then re-match restores it.

New P15 INV-RECEIVE-DECL-1 (B3 declareStockReceive)
35. Owns B3, after P6B. Opening stock and customer returns do not credit GRNI: opening stock posts as an `opening` entry against an equity role the accountant names; a customer return mirrors the original shipment.
36. Records the owed design: switching on stock accounting for a company that already has stock (today impossible).

Named seam, no packet
37. Home currency: until GL FX-1 lands, pools stay per cost currency; FX revaluation never touches inventory or WIP; GL-CLOSE-FX FX-3 and this note each add that line.

------------------------------------------------------------------
CORRECTED BUILD ORDER
------------------------------------------------------------------
Wave 1 (start now, parallel): P1 INV-ENGINE-1 · P3 INV-BOOKS-RECEIVE · P8 INV-BINS-1 · P2 LEDGER-STARTER-3
  Merge order: P3 before P8 if they mount the same module. P2 merges only after amendment 9.
Wave 2: P4A INV-ENGINE-SWAP (after P1, P3) · P10 TIME-COST-1 (after its entry check)
Wave 3: P4B INV-BOOKS-RELIEVE
Wave 4: P6A INV-HOLDS-REVALUE · parallel: P12 INV-READS-1 (after P8), P14 INV-BOOKS-BILL (after ACCT-DOC S2 and amendment 33)
Wave 5: P5 INV-FIFO-1
Wave 6: P9A INV-PRODUCE-KERNEL, then P9B INV-PRODUCE-CUSTOMIZE
Wave 7: P7A INV-DIMENSION-V2, then P7B INV-TRACKING-RULES, then P13 INV-TRACKING-UI-1
Wave 8: P11 INV-LABOUR-WIP-1, then P6B INV-GAINS, then P15 INV-RECEIVE-DECL-1
Kernel chain: P3, P4A, P4B, P6A, P5, P9A, P9B, P7A, P7B, P11, P6B, P15 (about 12 lane-days). Waves 5, 6 and 7 can be reordered freely; pick by what the owner wants first (FIFO, production, or lots and serials).

------------------------------------------------------------------
FOR THE OWNER
------------------------------------------------------------------
1. The design is sound and building starts now: stock value will reach the books to the cent, using blocks any business can add in Customize. Expect about twelve working days for the core chain, not seven.
2. Four things need your yes: the five new permanent account-role names, allowing stored FIFO layers, letting work in progress and labour enter the books, and two changes to earlier rulings (count gains valued automatically; a supplier bill that differs from the receipt posts the difference to a variance account).
3. Ask your accountant about: average cost or FIFO, serial-numbered goods under average cost, freight on purchases, no overhead in manufactured cost, the labour rate (wage only or with payroll costs), and how opening stock is entered.
4. A company that already has stock cannot switch stock accounting on today; that path is not designed yet and is needed before the first real customer.

## Orchestrator ruling (2026-12-11)
GO, 37 amendments adopted. Wave 1 launched now from origin/packet/TRAIN-3: P1 INV-ENGINE-1, P3 INV-BOOKS-RECEIVE, P8 INV-BINS-1, and P2 LEDGER-STARTER-3 (build only; merge gated on the owner's ratification of every new role name, ADR-0093 door 2). P2 adds every new role tonight's designs need, once: the five here (Purchase price variance, Work in progress, Labour applied, Production variance, Inventory adjustment) plus REVREC-ASSETS' asset roles (its amendment 2); FX roles wait for the FX D1 answer. Owner asked now, in one message: the role names; stored FIFO layers (ADR-0067 change, P5); WIP and labour entering the books (ADR-0093 extension); D4 count gains valued automatically and D5 bill-vs-receipt difference to a variance account (both overturn X22 rulings). Until the owner answers, P4A+ proceed on the recommended choices but nothing that depends on an unratified door merges. Accountant list recorded. Opening stock for a company that already has stock: a design packet is owed before the first customer (owner told).

## Owner decision addendum (2026-12-11)
Owner reply 2026-12-11 ~03:03Z, verbatim: "Yes, all as recommended" (answering: "Do you approve converting foreign-currency amounts into Canadian dollars, and the other four calls?").
Approved: stored FIFO layers (ADR-0067 amendment owed), WIP and labour entering the books (ADR-0093 extension owed), D4 count gains valued automatically and D5 bill-vs-receipt difference to a variance account (both overturn X22 rulings). NOT yet ratified: the permanent role-name list; the owner sees the LEDGER-STARTER-3 table first and the merge gate stays.
