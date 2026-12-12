# BILL-CLAIM-DESIGN — a supplier bill's stock lines clear the receipt they pay for, in a stock-accounting company

Status: DRAFT (design; design read owed)
CI tier: docs
Design only. No product code, no migration, no tests, no CI. Critical paths touched: none. Stops: none taken (seven named, note §10).
Base `origin/packet/TRAIN-3` `5ea65f0fd`. Note: `docs/design-notes/BILL-CLAIM.md`. Charter: amendment 22 (with 9 and Q5) of
`reviews/ACCT-DOC-POSTING-DESIGN-design-read.md` on `origin/packet/ACCT-DOC-POSTING-DESIGN` `ec3ea7902`. Parallel designs
re-fetched before finishing: INV-VALUATION `2dd62ca90` + read/ruling `e067cad8f`, PROCURE-TO-PAY `c142333af` + read/ruling `820050a6c` (note §2.1).

## Summary
In an enrolled company, a payable line that is stock (it has a receipt link, or its item is stock-managed, failing
closed) posts Dr the receipt entitlement's stored GRNI account for its share of the remaining receipt value. The last
units take the rest. Any difference against the line's base plus frozen non-recoverable tax posts in the same entry
to purchase price variance. The posting is claimed through `ledger_claimed_origins` (today an empty stub,
`M/0103:15-18`), so the existing writer check (`M/0103:119-126`) admits it and nothing else. Void negates the stored
settlement. The writer is unchanged; there is no second writer call and no bridge.

## Claims
1. Clearing nets to 0.00 per fully billed receipt line. Worked to the cent in note §3.4, examples A-D; invariant I1.
2. Price variance is posted once: one live settlement per bill line, the entry leg equals the settlements, a void negates once, and no pool reads a bill price (I4).
3. No stock line goes to expense in an enrolled company. ACCT-DOC-CORE refuses it and BC-1 admits only through a claim (I5).
4. Clearing debits the entitlement's stored account, across remaps (I6).
5. Generic: a `stockLines` member on payable posting rules. It names no first-party entity and is proven on two tenant-named fixtures.
6. A non-enrolled company is byte-identical before and after.

## Decisions (Recommended; owner table in note §9)
- D1 Ownership: BILL-CLAIM owns bill-against-receipt posting. INV-VALUATION drops its P14. PROCURE-TO-PAY keeps matching and approval and posts nothing for stock lines.
- D2 Partial billing allowed: relief = share of the remaining amount, the last units take the rest. IV read amendment 34 says full quantity, so the orchestrator rules; until then BC-1 builds full quantity only.
- D3 Difference posts to purchase price variance at issue. Needs a dated ADR-0093 §3 amendment (STOP 1).
- D4 Non-recoverable PST/RST goes into the variance, stored separately as tax variance (accountant to confirm).
- D5 Stored clearing account; D6 one shared stock-line predicate, failing closed; D7 held receipt refuses; D8 base unit only.
- D9 P2P-3's tolerance "expected" uses this note's relief, so held amount = posted price variance before tax.
- D10 Receipt reversal refused while a bill settles it; D11 claims view is a union of per-issuer tables.
- D12 Charges follow P2P read amendment 22: a declared `expense` posts; a declared `capitalize` in an enrolled company stays a draft until IV V3.
- D13 The `purchase_price_variance` role comes from IV P2 (one-way role ID, owner).

## Seams (named; note §2)
- INV-VALUATION: receipt cost, receipt entry, entitlement creation and retirement (P3); variance role (P2); pools never read bill price.
- PROCURE-TO-PAY: the match row naming the movement a bill line clears (P2P-3, read amendment 11; read here, never re-derived), quantity caps (P2P-2), hold (P2P-3), landed cost (P2P-9), returns and credits (P2P-6/7).
- ACCT-DOC: CORE builds the refusal half and the shared predicate; PAYABLES (S2) makes the built-in bill declared.

## Packets (about one day each; note §8)
- BC-1 BILL-CLAIM-ISSUE (1-1.5 d, Critical, 1 migration). After ACCT-DOC-CORE, IV P2, IV P3, P2P-3.
- BC-2 BILL-CLAIM-VOID (1 d, Critical, 1 migration). After BC-1.
- BC-3 BILL-CLAIM-READS (1 d, read migration). After BC-1, parallel with BC-2.
- BC-4 BILL-CLAIM-BUILT-IN (0.5 d, no migration). After BC-1 and ACCT-DOC S2; fold into P2P-11 if adjacent.
- BC-5 BILL-CLAIM-RETURNS (1 d, Critical, 1 migration). After BC-2, P2P-6, P2P-7, IV P4.
BC-1/BC-2 are serial with every open-item issue-path lane (ACCT-DOC-CORE, ADP S1/S2, P2P-3, P2P-8) and after IV P3 in the kernel chain.

## Controls (named for the build; silent-harm only; note §7)
- BC-1 R1-R8:
  - relief by unit cost leaves 0.01;
  - current-map account;
  - unlocked entitlement race;
  - company predicate;
  - stocked item without a link expensed;
  - bill price fed into the pool (cost of sales 86.35, not 80.00);
  - clearing at line cost;
  - receipt reversal after a bill.
- BC-2 R9-R10: recomputed void settlement; void against receipt-reversal race.
- BC-3 R11: received-not-billed read ≠ GRNI. BC-5 R12: pre-bill return at the pool average.

## Stops named for the build (note §10)
1. ADR-0093 §3 (2026-11-29) requires an exact match. D3 needs a dated amendment, which is a money ruling; the owner was already asked via the IV ruling. Fallback: exact-match mode, `billClaim.varianceUnresolved`.
2. Price-variance role ID is permanent (IV P2's owner decision).
3. ACCT-DOC-CORE's predicate cannot see a receipt link.
4. Any second writer call in one transaction.
5. Any first-party name in generic SQL.
6. IV P3 entitlements without a stored account and amount.
7. D2 unruled: BC-1 builds full quantity only.

## Gates
`scripts/check-records.sh` (docs-only commit). Design read owed before any build.

## Test it yourself
Read note §0 (plain words) and §3.4 (examples A-D). Each build packet's checkpoint replays example A on a fixture:
receive 10 at 8.00, bill 6 at 8.15 and 4 at 7.95 (BC PST), then confirm GRNI 0.00, price variance 6.35 and payable 90.39 in the trial balance.
