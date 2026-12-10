# ACCOUNTING-STATUS-1 · Accounting status audit and next-slice plan

Status: DRAFT (audit; docs only)
CI tier: none (docs only)
Packet: docs only; no product code, no migration, no CI dispatched. Base `origin/main` `aae9fe1a`; branch `packet/ACCOUNTING-STATUS-1`. Answers the owner's "what about accounting?".

## Claims
1. `docs/execution/audits/ACCOUNTING-STATUS.md` maps every ACCOUNTING-1 slice (1a-i to 6) and every dependency row to `origin/main` as done / partly / not started, each with file:line and the ledger row.
2. It confirms, for a small Canadian business, the state of: trial balance, GL detail, P&L, balance sheet, close/reopen, AR and AP aging, GST/HST/PST summary, bank, deposits, refunds, credit notes, deferral, payroll (out of scope), QBO, multi-company, multi-currency, and first-party Sales/Purchasing posting.
3. It proposes five next slices in owner order (statements, tax return summary, close/reopen, AP aging, bank) with size, Critical tier, migration, dependencies, serial/parallel and a build brief.

## Gates
- `scripts/check-records.sh` only (docs-only, AGENTS §5). Build mode reports the `none` tier line without failing.

## Test it yourself
1. Read the plain-language section at the top of the audit (two minutes).
2. Spot-check any row: open the cited file at the cited line on `origin/main`.

## Decisions
- Merged work with no ledger row (G12-S2/S3/S4, LEDGER-REPORTS-1-s1, X21-S1, X22-S1A/B, X38-S1/S2) is recorded as done with "no row"; writing those rows is the orchestrator's batch, not this packet's.
- OPEN-ITEM-1-s2 is integrated (`ledger.md:376`), contrary to the routine prompt.
- First-party Sales/Purchasing posting is left out of the five and flagged as a design fork (AGENTS §3 STOP d) for the orchestrator.
