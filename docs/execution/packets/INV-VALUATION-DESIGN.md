# INV-VALUATION-DESIGN — the stock valuation engine: moving average and FIFO, lots, serials, bins, production, and the books

Status: DRAFT (design; design read owed)
CI tier: docs
Design only, no product code, no migration, no tests · Critical paths touched: none · stops: none taken (three named, note §10).
Base `origin/packet/TRAIN-3` `c3910fd2` (migration top 0140). Note: `docs/design-notes/INV-VALUATION.md`.
Inputs: X22 (adopted, lanes 1-3 re-grounded), X9-S3 frozen facts, X21, ADR-0016/0017/0067/0069/0093,
`ACCOUNTING-STATUS.md` on `origin/packet/ACCOUNTING-STATUS-1` `8e4da021c`, `ACCT-DOC-POSTING.md` on
`origin/packet/ACCT-DOC-POSTING-DESIGN` `0b4f6f3ff`. Owner direction 2026-12-11 (NetSuite level for small and
mid businesses in about a week; building blocks; AI first).

## Claims

1. Today stock is quantity-exact; value is an operational moving-average estimate plus frozen cost facts for
   declared document issues only; no stock, cost-of-sales or WIP journal is written (note §1, cited).
2. One pure engine serves moving average and FIFO over one fact shape; FIFO layers are inflow movements and
   consumptions are stored, so mirrors restore the exact layers and cents (§2.1).
3. WIP is a pool of the same engine keyed by the production record; completion moves exactly the relieved minor
   units into finished stock (§2.2).
4. Nine generic blocks (B1-B9) cover the scope with Customize patch kinds, declared queries and released operations,
   usable by the drafter and the agent's five tools; none names a first-party entity (§3).
5. Twelve invariants to the cent and the unit, each checked in-transaction and by an independent reconcile (§4).
6. Fourteen build packets, a seven-lane-day kernel chain and six parallel lanes (§8).

## Decisions (owner; each has a Recommended choice in note §9)

D1 method per company, locked after first valued fact · D2 company-wide pool · D3 FIFO lot-aware, serial = layer ·
D4 gains at current cost or entered cost · D5 purchase price variance on bill match · D6 freight expensed in v1 ·
D7 proportional WIP relief, residual to variance · D8 labour applied, no overhead · D9 enrolment needs `reject` ·
D10 serials per company/item · D11 separate cost-read permission · D12 non-enrolled companies keep the estimate.

## Packet split

P1 INV-ENGINE-1 (1 d, parallel) · P2 LEDGER-STARTER-3 (0.5 d, parallel) · P3 INV-BOOKS-RECEIVE (1-1.5 d, kernel #1, P2)
· P4 INV-BOOKS-RELIEVE (1-1.5 d, kernel #2, P1 P3) · P5 INV-FIFO-1 (1 d, kernel #3, P1 P4) · P6 INV-GAINS-1 (1 d,
kernel last, P4/P5) · P7 INV-TRACKING-1 (1 d, kernel #5) · P8 INV-BINS-1 (1 d, parallel) · P9 INV-PRODUCE-1
(1-1.5 d, kernel #4, P1 P2 P4) · P10 TIME-COST-1 (1 d, parallel) · P11 INV-LABOUR-WIP-1 (0.5-1 d, kernel #6, P9 P10)
· P12 INV-READS-1 (1 d, parallel after P4) · P13 INV-TRACKING-UI-1 (1 d, parallel after P7) · P14 INV-BOOKS-BILL
(1 d, after P4, P2 P3).

## Gates

`scripts/check-records.sh` (docs-only). No CI dispatched, no PR (routine instruction).

## Filed

- Ledger rows are missing for X22-S1A/S1B, X21-S1 and X9 slices (already listed in ACCOUNTING-STATUS discrepancies).
