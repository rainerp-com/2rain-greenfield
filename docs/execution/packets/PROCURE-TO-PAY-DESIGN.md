# PROCURE-TO-PAY-DESIGN — receive against lines, match bills with tolerances, return to suppliers, pay in runs, land cost

Status: DRAFT (design; design read owed)
CI tier: docs
Design only, no product code, no migration, no tests · Critical paths touched: none · stops: none taken (five named, note §11).
Base `origin/packet/TRAIN-3` `c3910fd2` (migration top 0140, reader rung top 108). Note: `docs/design-notes/PROCURE-TO-PAY.md`.
Read alongside: `origin/packet/ACCOUNTING-STATUS-1` `8e4da021`, `origin/packet/ACCT-DOC-POSTING-DESIGN` `0b4f6f3f`,
`origin/packet/ACCT-AP-AGING-1` `19af9717`. `INV-VALUATION-DESIGN` was not pushed: four seams named (note §7), none designed.

## Summary
Five building blocks, each a declaration any Customize document type can take, adopted by built-in Purchasing once
ACCT-DOC-POSTING S2 makes its bills declared open items: (1) receive against lines with an owner over-receipt
allowance and short close (extends X31 progress with chained caps); (2) a `documentMatches` rule that computes price
and quantity variance to the cent and holds a bill beyond tolerance until a decider approves that exact variance
(X30 decision bound to a digest); (3) supplier returns on receipt lines that lower what can be billed and draft the
owed credit; (4) payment runs, one approval, one payment per supplier, remittance; (5) landed cost by largest
remainder with one claim per bill line and receipt movement. AI drafts bills from supplier files and proposes runs;
a person confirms money.

## Claims (for the design read)
1. No P2P packet touches the settlement engine; built-in receiving is the one first-party code path changed (note §2).
2. Variance is computed from line amounts; Σ line variances equals the subtotal difference exactly (I1).
3. A bill beyond tolerance cannot issue without an unconsumed approved decision on its current digest (I3).
4. Returned goods are never billable; a correction never takes received below billed + returned (I4, I9).
5. A payment run cannot pay one bill twice or more than its balance at the bill's lock (I6).
6. Landed shares sum to the charge; each share is claimed once while live (I8).
7. Every generic path is proven on two unrelated declared fixtures and names no first-party entity (note §2).

## Packet split (note §9)
| Packet | Size | Critical | Depends on |
| --- | --- | --- | --- |
| P2P-1 MATCH-DECL | M | No | — |
| P2P-2 PROGRESS-CHAIN | M | Yes | — |
| P2P-3 MATCH-HOLD | M | Yes | 1, 2 |
| P2P-4 RECEIVE-TOLERANCE | M | Yes (kernel) | 2, 3 |
| P2P-5 DECLARED-RECEIVE | M–L | Yes (kernel) | 2; serial with kernel lanes |
| P2P-6 SUPPLIER-RETURN | M | Yes | 1, 2 (AP-AGING-1 for the column) |
| P2P-7 CREDIT-MATCH | S | Yes | 3, 6 |
| P2P-8 PAYMENT-RUN | M | Yes | ADP S1, AP-AGING-1, (6) |
| P2P-9 LANDED-COST | M | Yes | 1, 2; V3 for enrolled companies |
| P2P-10 AI-BILL | M | No | FILL-FROM-FILE s1, 1, 2, (8) |
| P2P-11 BUILT-IN-ADOPT | M | Yes | ADP S2, 3, 6, 8, 9 |
| P2P-12 REMITTANCE | S | No | 8 |
Waves: day 1 {1, 2, 5?} · day 2 {3, 4, 6} · day 3 {7, 8, 9, 5} · day 4 {10, 11, 12}. Kernel lanes (4, 5) serial;
open-item issue path (3, ADP S1, 8, ADP S2, 11) serial.

## Owner decisions (Recommended choice; note §10)
D1 declared only, built-in adopts after ADP S2 · D2 expected price = receipt cost else order net · D3 tolerances
default zero · D4 hold is a fact + X30 decision on the digest · D5 decider permission, no self-approval · D6
over-receipt beyond allowance refused · D7 returns refused in stock-valuing companies until V2 · D8 return drafts the
credit; affected bills out of runs until issued · D9 return before billing lowers billable only · D10 one payment per
supplier per run · D11 CSV bank file v1 · D12 run approval required · D13 landed by value, any supplier's receipts ·
D14 variance to PPV role (V4) · D15 no debit memo v1 · D16 AI drafts, people confirm money · D17 no stock prepayment bills.

## Decisions (this packet)
- Hold as a fact, not an open-item state: keeps the five-state machine shared by every open-item type.
- Payment run issues per-supplier transactions: the ledger writer takes one call per transaction (`M/0103:36-38`).
- Landed cost in a stock-valuing company stays a draft until INV-VALUATION's V3; no silent expense.

## Gates
Docs only: `scripts/check-records.sh`. No CI dispatched, no PR.

## Test it yourself
Read note §0, then §5's table: each row is a number you can check by hand. Check D1-D17 in §10.
