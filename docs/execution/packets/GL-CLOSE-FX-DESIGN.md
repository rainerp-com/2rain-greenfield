# GL-CLOSE-FX-DESIGN — month and year close, multi-currency, budgets, recurring and reversing journals, accruals, designed

Status: DRAFT (design; design read owed)
CI tier: docs
Design only, no product code, no migration written · Critical paths touched: none · stops: one (D1, a ruling on money).
Base `origin/packet/TRAIN-3` `c3910fd26` (migration top 0140). Design note: [`docs/design-notes/GL-CLOSE-FX.md`](../../design-notes/GL-CLOSE-FX.md).

## Summary

The ledger has one writer, one books lock (`closed_through`, `0071:73-85`) with a setter nobody calls (`0071:272-281`),
single-currency entries with no conversion by ruling (ADR-0093), computed prior years' earnings, and nothing for
budgets, recurring, reversing or accruals. The note adds no second writer: home amounts and a rate on every entry,
balanced in both units by the existing deferred trigger; Close/Reopen with reason and audit; four producers that
prepare drafts or obligations (recurring, reversal, revaluation, accrual) and two read blocks (readiness checklist,
plan vs actual). AI prepares every step; a person confirms anything that posts.

## Claims

1. Every new posting route reaches `ledger_write_entry`; no route bypasses `closed_through` (I6, route table).
2. Every entry balances per transaction currency and in home currency, to the minor unit (I1, I2, I4).
3. `closed_through` moves only by Close (up) and Reopen (down, reason), each with one audit row (I7).
4. A reversal mirrors the original amounts and home amounts exactly, once (I9).
5. Recurring occurrences and revaluation runs are unique by key (I10).
6. Budgets never enter the journal; plan vs actual equals home balances (I13).

## Decisions

- Multi-currency needs an ADR-0093 amendment (D1, STOP (a)); FX-1..4 wait for it, the rest do not.
- Books lock stays separate from the stock lock (orchestrator ruling 2026-12-11, ACCOUNTING-STATUS-1 design read).
- Close does not edit `ledger_write_entry` (ACCOUNTING-STATUS amendment 11); CLOSE-1 is that note's ACCT-CLOSE-1.
- Year-end retained earnings stay computed; a posted closing entry is a later country-pack option (D7).
- One-entry-per-transaction (R4) holds: revaluation runs one transaction per currency.

## Packets (≈ one Opus lane-day each)

| Packet | Depends | Wave |
| --- | --- | --- |
| CLOSE-1 close/reopen/audit/year close | — | W1 |
| FX-1 home amounts, rates, trigger, writer, readers | D1 | W1 |
| RECUR-1 recurring templates → Ready drafts | — | W1 |
| CLOSE-2 readiness checklist + AI prepare close | CLOSE-1 | W2 |
| REVERSE-1 reverse-on drafts, scheduled mirror | FX-1 (writer serial) | W2 |
| FX-2 rate ops, Bank of Canada source, account currency | FX-1 | W2 |
| BUDGET-1 budgets, plan vs actual | FX-1 | W2 |
| FX-3 foreign documents, tax home amounts, realised gain/loss | FX-2, REVERSE-1, ACCT-DOC-POSTING S1/S2 serial | W3 |
| ACCRUE-1 spread schedules, accrual proposals | REVERSE-1 | W3 |
| FX-4 revaluation + reversal, home statements | FX-3, CLOSE-2, ACCT-STATEMENTS-1 | W4 |

## Owner decisions (Recommended in bold; detail in note §11)

D1 amend ADR-0093 for conversion **yes, before first tenant** · D2 rates **Bank of Canada, agent-fetched, person-confirmed** ·
D3 **two gain/loss roles** · D4 **revalue by role** · D5 **half-even per line, residue line** · D6 **revalue + reverse next day** ·
D7 **computed retained earnings** · D8 **one closed-through date** · D9 **reversal auto on date; recurring as Ready drafts** ·
D10 **account × month (+ cost object)** · D11 **exact exception set acknowledged** · D12 **locks separate**.

## Controls

None owed for a design; nine expected-red controls are specified for the builds (note §9).

## Gates

Docs only: `scripts/check-records.sh`. No CI dispatched, no PR.

## Filed

- ACCT-AP-AGING-1 named by the task was not readable as a branch; not cited.
- BANK-1-S1 assumes two decimals for every currency; FX-1 must read `minor_unit` (BANK-1-S1 record).
