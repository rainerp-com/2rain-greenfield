# BANK-RECONCILIATION-1 — Bank deposits and bank reconciliation on the ledger

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Merge: only after owner approves the rulings below
Branch `packet/BANK-RECONCILIATION-1` from `claude/batch-240` at `3071170a5`. Migration 0184 (next free; Critical `db/migrations/**`). The writer `ledger_write_entry` is not edited. Stops: none.

## Starting point (what exists, what is missing, this slice)
- Exists: receipts post Dr `undeposited_funds` through the open-item engine (`customization/src/open-item-posting.ts:19`, role in `0071`); one writer with closed-day, balance, company and one-entry-per-transaction guards (`0155` `ledger_write_entry`); the confirmation-class apply pattern with its own permission (`0152` close/reopen, `0074` grants).
- Missing: no deposit, no statement, no match, no reconciliation state anywhere in the tree.
- Built: six SQL operations and two reads on the ledger, each under an explicit ledger permission on `northstar.ledger:capability.bank`; a CSV statement parser; tests and controls.
- Not built (follow-ups below): the operations are not yet registered in the ledger executor, screens, Customize or the AI drafter.

## Claims
1. A deposit names receipt lines (debits of an undeposited-funds account by a posted document, not voided, one currency, this company) and posts one `manual` entry: Dr the chosen bank (cash-role) account for the total, Cr each undeposited account for its share.
2. A receipt line is in at most one live deposit (named refusal `bank.receiptAlreadyDeposited`; store backstop `bank_deposit_items_once`).
3. Voiding a deposit posts the exact mirror entry on the void date with a typed reason; its receipts can be deposited again. Refused while the deposit is matched in a reconciliation.
4. A statement (account, currency, period, opening, closing, lines) starts a reconciliation; after a completed one it must start later and open at its closing balance.
5. The review proposes, per unmatched line, journal lines on the account with the exact signed amount within a date window (0-31 days, nearest first, at most 5).
6. A person confirms matches; a journal line is matched once (`bank_matches_entry_once`), only in the same company and on the same account, amount equal, dated on or before the period end.
7. Completion requires every line matched and difference = closing - opening - cleared = 0. A completed reconciliation refuses every match change.
8. Reopen is a separate permission (`bank_unreconcile`), needs a reason, only for the latest one, and is an audit row like every other step.
9. The reconciliation never writes a journal entry; a fee or interest line is posted through an existing document (today a manual journal) and then matched.

## Rulings for the owner (recommended first; rejected after "not")
1. A "receipt waiting for deposit" is money debited to an undeposited-funds account by a posted document; not also by hand-made journal entries.
2. A voided deposit is reversed by a new entry dated the day you void it; not by an entry back-dated to the deposit day.
3. Voiding a receipt that is already in a deposit should be refused until the deposit is voided (follow-up below, the receipt engine's code); not undo the deposit automatically.
4. A reconciliation completes only when every statement line is matched and the difference is zero; not "difference zero" alone.
5. One statement line matches one ledger line, exact amount; not partial or grouped matches in this slice.
6. The first reconciliation's opening balance is what you type; later ones must start from the last completed closing balance; not derived from the books.
7. An imported statement need not add up to its closing balance; any gap shows as the difference; not refused at import.
8. A ledger line dated before the statement period (an old uncleared cheque) may be matched; one dated after the period end may not.
9. Only the latest completed reconciliation can be reopened, and its matches are kept; not reopening an older one.
10. Three new permissions: deposit (post and void), reconcile (statement, match, complete), un-reconcile (reopen). No role receives them here.
No variance or tax role is chosen (ADR-0093 lines 431-451 untouched).

## Decisions
- Deposit and void are `manual` entries with reasons `bank.deposit`/`bank.depositVoid`, so the writer stays unedited; the writer refuses a closed day.
- Company target and record revision as in close/reopen, so the existing ledger executor can host the operations unchanged in shape.
- A receipt is voided when its record has an `openItem.void` entry (the ledger's own reason code); no record type is named.
- Statement line amounts are signed minor units; the CSV parser refuses rather than guesses (no thousands separators, symbols or extra decimals).
- Tests call the applies in rolled-back transactions; several steps share one, clearing the one-writer tripwire between them.
- The schema snapshot was regenerated locally; two lines that only changed order under the local collation were restored.

## Controls (test/evidence/BANK-RECONCILIATION-1.expected-red.json; 6/6 MUTATION_RED, restored, on `c91e69a5`)
bank-deposit-once -> claim 2 · bank-match-entry-once -> 6 · bank-complete-difference -> 7 · bank-match-company -> 6 · bank-reopen-permission -> 8 · bank-completed-locked -> 7

## Gates
typecheck clean; eslint and prettier clean on touched files; `test/postgres/bank-reconciliation.test.ts` 12/12 pass; `test/unit/bank-statement-csv.test.ts` 2/2; tenant-completeness 8/8; `regen-shared --check` current. Not run: full CI, the whole architecture suite (too slow here).

## Test it yourself
1. Install PostgreSQL as in the brief, then: `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/bank-reconciliation.test.ts` — 11 named checks: deposit, deposit once, void and redeposit, refusals, closed day, proposals and completion, one-cent difference refused, matched once, other company refused, reopen, next statement.
2. `node --import tsx --test test/unit/bank-statement-csv.test.ts` — a bank CSV becomes lines; bad dates, amounts and quotes are refused.
There is no screen yet; follow-up 1 adds it.

## Filed (follow-ups, one line each)
1. BANK-RECONCILIATION-2: register the six operations in the ledger executor and bookkeeping module (forms, review cards, CSV upload), engine grants, learn tour.
2. BANK-RECONCILIATION-3: Customize change kind for a deposit document on an owner-built receipt type, and the scripted AI drafter drafting it.
3. BANK-RECEIPT-VOID-GUARD: refuse a receipt void while its line is in a live deposit (open-item engine, ruling 3).
4. BANK-MATCH-MANY: grouped and partial matches, tolerance, confirm-all of proposals.
5. BANK-FEE-PREFILL: open a prefilled fee or interest document from an unmatched statement line.
6. BANK-IMPORT-FORMATS: OFX/CAMT; duplicate-line detection across statements.
7. BANK-CLOSE-CHECK: a books-close finding for unreconciled bank activity in the period.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BANK-RECONCILIATION-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"3aeef17189ae45d354d0bd4cc1bab6272ac9a23a","changedPaths":["db/migrations/0184_bank_reconciliation.sql","db/schema.snapshot.json","package.json","packages/domain/src/bookkeeping/bank-statement.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/BANK-RECONCILIATION-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/bank-reconciliation.test.ts","test/unit/bank-statement-csv.test.ts"],"symbols":[{"path":"packages/domain/src/bookkeeping/bank-statement.ts","name":"parseBankStatementCsv"}]}
```
