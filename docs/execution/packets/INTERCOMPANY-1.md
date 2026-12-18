# INTERCOMPANY-1 — One step books both companies; a consolidated trial balance that shows mismatches

Status: Built (merged at 01f594db9); integrated batch-242 verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50264877820
Merge: only after owner approves the rulings below
Branch `packet/INTERCOMPANY-1` from `claude/batch-240` at `3071170a5`. Critical paths: `db/migrations/**` (new migration **0185**; 0184 on its base, renumbered at the batch-242 merge after JOB-PROFITABILITY-1's 0184; unavoidable: the ledger lives in definer SQL). No change to the ledger writer, an existing permission, grant or role.

## Today, what is missing, the slice (inventory)
- Companies are live records of the released legal-entity master (`ledger_company_live`, 0074). Every ledger table is keyed by `company_id` (0071); a person acts in a company through a policy membership that is unscoped or scoped to that legal entity (`ledger_may`, 0157; `current_policy_memberships.legal_entity_id`).
- Entry numbers, accounts, balances and closing are per company. Reads check one company at a time (`ledger_read_balances`).
- Missing: no step that books two companies, no due-to/due-from designation, no report across companies. The writer refuses a second entry in one transaction (R4 tripwire, ADR-0093 §6) because of a deadlock risk.
- Built (engine slice, migration 0185): (1) per company pair designation of a due-from and a due-to account; (2) one intercompany step = one balanced manual entry in each company, one transaction, linked both ways (both entry IDs on the step; the step ID is each entry's operation receipt), replay-safe by request key; (3) paired reversal, both or neither, once; (4) `platform.ledger_read_consolidated_trial_balance` with elimination and difference lines.
- Left as follow-ups (below): the gateway operation, Customize and drafter setup, the screen, multi-currency.

## Claims
1. A step posts in each company a balanced entry against that pair's designated accounts: from company Dr due-from / Cr chosen account; to company Dr chosen account / Cr due-to. A designated account cannot be the chosen account.
2. Both entries commit together or neither (closed day, inactive account, missing designation in either company refuses the whole). Both entry IDs are NOT NULL on the step row and on the reversal row.
3. Posting or reversing needs `northstar.ledger:permission.intercompany_post` (on `capability.journal`) in BOTH companies, through live memberships; "not yours" and "not there" are one refusal (`ledger.unavailable`). Designation needs `books_configure` in the company and journal read in the counterparty.
4. A retry with the same request key, person and input returns the stored step and writes nothing; another input under that key refuses. A second reversal returns the first.
5. Reversal writes the exact mirror of each stored entry on the chosen day, in both companies, never edits or deletes. Step, reversal and designation rows are immutable.
6. The consolidated read refuses as a whole if the reader cannot read any selected company, or a selected company holds a non-zero balance in another currency. It returns each company's account balances, an elimination line per designated balance between two selected companies, and a "difference" line per pair when the two sides do not match. Debit and credit totals agree.
7. Two entries in one transaction are safe only here: two different companies, lower ID first (header of 0185; kernel note row). The writer itself is unchanged.

## Rulings for the owner (plain language)
- R1 Accounts used for amounts owed between companies: **use the existing "other current asset" (owed to us) and "other current liability" (we owe) account kinds** (recommended). Rejected: adding two new account kinds now; that is a new core role, which needs your separate approval (ADR-0093 door 2).
- R2 **One pair of accounts per company and partner company, and an account serves one partner in one direction only** (recommended), so the report always knows what to cancel out. Rejected: one shared "intercompany" account for all partners (cheaper to set up, but a mismatch could not be traced to a partner).
- R3 **Only a person allowed to post in both companies can make or undo the step** (recommended). Rejected: each company's side confirmed separately by its own person (safer for strangers, but a half-booked step could exist in between).
- R4 **The consolidated report cancels the amounts the companies owe each other and shows any leftover as its own "unmatched difference" line** (recommended). Rejected: silently cancelling the smaller amount, or folding the leftover into another account, which would hide an error.
- R5 **Undoing a step books an exact opposite entry in both companies on a date the person picks**; neither side alone (recommended). Rejected: allowing each side to be undone separately.

## Decisions (one line each)
- Engine first: the three write definers are granted to no one (like the writer before its operations); only the read is granted to `north_star_runtime`. Reaching them through the gateway is INTERCOMPANY-2.
- Manual entry kind with reason codes `intercompany.post` / `intercompany.reversal`, ordinals 1 and 2 of the step's receipt; the journal's operation key then allows one post and one reversal per company per step.
- Company liveness (archived legal entity) is checked by the gateway wrapper in INTERCOMPANY-2; the engine checks the ledger company, permissions and accounts.
- Report period: cumulative through the end of a month, because balances are stored by month.

## Controls (`test/evidence/intercompany-1.expected-red.json`, all run red locally)
| entry | claim it kills |
|---|---|
| `intercompany-one-side-posts` (swallow the second company's refusal) | 2: kills the post and the reversal closed-day subtests |
| `intercompany-elimination-hides-difference` (difference forced to 0) | 6: unmatched difference hidden |
| `intercompany-one-company-member-posts` (check only the from company) | 3: member of one company creates the pair |
| `intercompany-consolidation-unreadable-company` (skip the per-company read check) | 6: unreadable company included |

## Gates (lane)
Typecheck exit 0; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK; the four controls red, then restored. PostgreSQL 16 (apt): `ledger-intercompany` 9/9, `ledger-journal-core` 41/41, `tenant-completeness` 8/8, `check-schema` PASS (snapshot regenerated locally). Unit: `expected-red-live-target` 13/13, `regen-shared` 18/18. `repository-hygiene` 12/13: the matrix-lock timing test also fails on the base commit in this sandbox. Three Docker-harness matrix tests in `ledger-journal-core` architecture set cannot run without Docker. Full CI not run (orchestrator batch).

## Test it yourself
With PostgreSQL available (`scripts/dev/fake-docker.sh` on PATH as `docker`):
```
node --import tsx --test test/postgres/ledger-intercompany.test.ts
```
In plain terms: two companies each mark one "owed to us" and one "we owe" account for the other. One step moves 123.45 CAD: company 1 shows the other owes it 123.45, company 2 shows it owes 123.45. Closing either company's month refuses the whole step. A person allowed in only one company is refused. The combined report cancels both 123.45 lines; adding a stray 7.00 to one side makes a 7.00 "unmatched difference" line appear. Undo books the opposite in both, or neither.

## Follow-ups (one line each)
- INTERCOMPANY-2: gateway operations (designate, post, reverse) with grant consumption and live-company check, the permission in the role catalog, a Customize change kind for the designation, the scripted drafter drafting the same, and an owner-built document action using the step.
- INTERCOMPANY-3: consolidated trial balance on the reports screen with company selection.
- INTERCOMPANY-4: multi-currency consolidation (needs a ruling on rates and translation differences).
- INTERCOMPANY-5: changing a designation once used (re-designation with an audit trail).

## Review

Review: ACCEPT. Engine only, granted to no role. Low notes: an unmatched difference nets both directions of a pair; the consolidated read skips the archived-company, release and policy-epoch checks. Follow-up INTERCOMPANY-2 is in work. Migration renumbered to 0185.
