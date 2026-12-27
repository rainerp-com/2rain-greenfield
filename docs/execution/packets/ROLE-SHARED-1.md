# ROLE-SHARED-1 — A company ticks that a role may add customers and suppliers, and may book the month's due costs and prepare the bank

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/ROLE-SHARED-1` from `packet/BATCH-277` 4b057c004. Critical: permissions, company separation, money. Migration 0353 and operation reader 261, both provisional. The owner's yes of 26 December 2026, points (2) and (3), nothing beyond. Design read by `claude/review-ROLE-SHARED-1`: ACCEPT with 14 points, answered below. Trades: a hire desk that takes a new customer, a workshop office that books its insurance and prepares the bank.

## Question for the owner (nothing waits for it)
1. The month's run is ONE entry for spread costs and for revenue recognized over time. The yes names costs. When revenue is due in the same run, the role is refused in words and the owner books it. May the role book such a mixed entry too?

## The wall
- A press that names no company stays DENIED for a role of one company. No ordinary right gets through it, ticked or not.
- One closed list, `PRESS_TICKS` in `role-choices.ts`: each door an operation with its tick. The contacts' doors are written as a shared type and what is done to it, because generic code names no module's operation (press law); a unit test pins the exact eight. There the policy still says DENY and adds `rolePress` when the press names a company and ONE live role holds the tick's mark in THAT company. A role held in every company is no such role.
- The company comes from the invocation (`issueTickPress`), never from what is posted; it is in the digest of the yes and kept with the press. Only a page that makes the press its own issues it: an import, the assistant, a program, a follower, a linked step and a press inside a press have an invocation without it.
- The database asks again in the writing transaction (`role_press_held`): live mark, role, membership in that company, live company, a person. Taken off: the next press is refused, on an open page too.
- Neither tick grants `bank_reconcile`, `recognition_run` or any right of a contact. Do not "simplify" it into that: each of those rights opens more than the owner's yes.

## Tick A, `addParties`: "May add customers and suppliers"
- Needs "Sees customers and suppliers" on the same role; without it the tick brings nothing, and the form says so.
- Adds: number, name, contact text (phone and contact person stand there), an address, Customer or Supplier. Never Worker or Salesperson: a sign-in can be linked to a worker. Every other field, the company's own ones included, is refused by the gateway and again by the database.
- Corrects name, contact text and addresses, and adds an address or a kind, only of one that no OTHER company uses and that this company uses or added. What counts as use: any record or paper that names it, archived ones too; unknown counts as used. A new address on an existing contact is a correction.
- **What a change to a shared customer means for the other company:** all companies read one record, so a new name would stand on the other company's lists and next papers at once, without its yes. So the role is refused, in the same words for every reason and without a name. The owner still can. Papers already made keep their words.
- The contact text can be the address papers are emailed to (`documentEmails.addressFieldId`). Where the design uses it so, the role fills it once, when it adds the contact, and never corrects it; the page says so.
- The same name (capitals, spaces and punctuation aside) is said before the yes with the ones the role may see; adding another is a second press.

## Tick B, `prepareMonth`: "May book the month's due costs and prepare the bank"
- The page of the role's own company shows name, code and status and three Tasks: book the months that are due, start from a statement, match (with proposals) and take back one's own match.
- Refused in the database: ending a cost early, a run with one row of revenue, taking back a run, a match somebody else made, a match whose fee is in the books, a fee, a deposit, complete, reopen, discard, close, a journal, an account. Those Tasks are not on the page. The review shows no revenue figure, also not of the last run.
- Depreciation is a run of its own, so it is not in this tick; the tick says so. No rate or bill run is in it.

## Doors and functions that changed
- **SQL again from the last text:** `staff_choice_grants` (0301), `staff_part_waits` (0352), `bank_apply_head` (0199; the tick counts only for the statement and the match), `bank_apply_match`, `bank_match_review` (0204), `ledger_apply_recognition_run` (0326), `ledger_recognition_review` (0294). `bank_may_read` and `ledger_boundary_access` are untouched; the run has a branch of its own, `ledger_month_access`, with the same epoch, company lock and revision.
- **Code:** `current-policy.ts`, `semantic-operation-gateway.ts`, `module-runtime-interpreter.ts`, `role-party-press.ts` (gateway and page, `?roleContact=new|<id>`), the company page and its Tasks, the role form with the rights that do nothing (`idle-role-rights.ts`), `staff-review-kinds.ts`. `workflow-gateway.ts` is as it was.
- Closed in the real sign-in under two names, `rolePartiesAdd` and `roleMonthPrepare`: form, worker and database.

## The review's points
1 only the page's own press, tested for UI without a tick, IMPORT, AGENT and API; inner presses have no such invocation. 2 the invocation, in the digest; a posted company changes nothing. 3 `role_press_held`. 4 a correction. 5 the lock of MERGE-RECORDS-1 and the row lock, two connections in the test; one nobody uses yet stays the owner's unless this company added it. 6 filled once. 7 one closed list, on both sides. 8 the answer carries only what the tick shows. 9 one sentence. 10 to 13 as above; every line of a take-back is asked before the first changes. 14 the tick's words name statement lines, balances and the entries of the bank account.
**Coordinator's note:** the import asks `previewTaskEligibility`, which never honours a tick: no import page and no direct post; there is no archive, so nothing imported is taken back.

## Where the neighbours meet this
- `staff_choice_grants` and `staff_part_waits`: ONE-SHOP-ROLE-1, ROLE-PDF-1 and ROLE-SEND-1 state them too, and all claim 0353 and a reader number. One last text with every tick and every row; `ticksOffered` and `ROLE_TICK_PARTS` likewise. On `packet/BATCH-281` as of today the last texts are 0365 (`staff_choice_grants`) and 0375 (`staff_part_waits`), and 261 to 269 are taken: add this packet's rows to THOSE texts, never the other way. Nobody there states the bank or recognition functions again.
- **CLOSED-WORDS-1** (menu, "not yours" page): what this role has is not among its ordinary rights. For contacts ask the mark `northstar.roles:permission.adds_parties` with the `customers` tick; for the company's own page the mark `northstar.roles:permission.prepares_month`. Else the menu hides both.
- ROLE-SEND-1: point 6 is what keeps "adds" and "sends" on one role apart.

## Gates (sandbox: Node 22.22.2, PostgreSQL 16, Chromium of the machine; on a6fbae2ec unless said)
- Types, eslint and prettier on touched files, `regen-shared --check`, boundaries, app release, schema snapshot (353 migrations), `expected-red validate` (8095 entries): clean.
- New: `role-shared-parties` 14/14, `role-shared-month` 10/10, unit `role-shared` 7/7. `role-choices-role` (the real sign-in, by clicking; the two names opened one by one) 1/1.
- All unit files ran once. Seven tests were red: six were this packet's and are cured (two pins of the assistant's role form, the reader list, a gateway method not routed by release, the page naming a record type, seen by three tests of one file), and `logistics-discovery` ran out of its 90 s on the busy machine; alone it is 90/90. The files of the cures ran again: green.
- Compiler and integration: one word in a comment, cured; two time budgets red on the busy machine, alone 7/7. Architecture: press law and page seam cured; five need Docker or a user who is not root, as before: the three of the matrix pre-lock guard, "matrix lock and legacy-process waits", "the matrix refuses to run when it cannot record its lease".
- Neighbours, 25 PostgreSQL files green, before the last two code commits (the same doors, written differently): bank-reconciliation 30, its product 6, ledger-recognition 26, prepaid-costs 16, role-choices with -stock, -figures, -links, -files, migrations, current-policy, result-marks-bill 12, record-import, staff-open-kinds, staff-finished-goods-closed, shared-names 9 and -role, role-reads, merge-records 15, owner-clicks-prepaid-costs, -approve-by-amount and -role-boxes, party-runtime, customer-link-days 10, inventory-stock-counts 6. x30-approval-block: only through its control.

## Controls (`test/evidence/ROLE-SHARED-1.expected-red.json`)
20, all red and restored with the repository's runner on the final code, each after `role-shared-`: company-of-the-press, only-the-page-presses, closed-list-of-fields, never-a-worker, reverse-stays-closed, complete-stays-closed, database-asks-the-tick, database-fields, database-kind, other-company-uses-it, nobody-uses-it-yet, one-lock, email-address-kept, bank-two-steps, own-match-only, no-month-before-its-day, no-revenue, adding-needs-seeing, waits-in-sql, waits-in-the-worker.
**Older controls that follow restated text, 27**, in 19 manifests: ACCOUNTING-WIRING-2, APPROVE-BY-AMOUNT-1, BANK-RECONCILIATION-1, BATCH-268, BATCH-272, CLOCK-FIX-1, DEFERRED-REVENUE-1, KIND-COUNT-1, LINK-DAYS-1, PREPAID-SPREAD-1, RHYTHM-CUSTOMER-1, ROLE-CHOICES-1, SEVERAL-UNITS-1, SHOP-RESULT-1A, SMALL-GAPS-275, STOCK-COUNTS-fixes, X30-APPROVAL-BLOCK, auth, scoped-create-operand-impl. Each was mutated once here and turned exactly its declared tests red for the declared reason, by a script of this lane, not the repository's runner; 17 of them before the last code commit.

## Filed
- A second address is not on the role's page: it shows and corrects the first; the owner keeps the others.
- A person who holds the tick in two companies chooses the company first; nothing is preselected.

## Not verified
- The whole matrix, `check:reachability` and `check:language-coverage` (they need a full run's token). No code review yet: only the design was read.

## Test it yourself
1. As the installer: `staff open-kinds --ruling "<whose yes, where, when>" rolePartiesAdd roleMonthPrepare`. As the owner: Customize, "Staff role", tick "Sees customers and suppliers", "May add customers and suppliers" and "May book the month's due costs and prepare the bank"; read what the form says does nothing; save, send, approve, give the role in one company.
2. As that person: open the customers, add "Ruben Oak" with a phone number and an address. Add him again: the page shows the one that is there first.
3. Open your company: book January's 120.00 of insurance, bring in a statement, match its lines. There is no button to complete it. The owner completes it.
4. As the owner write an order for Ruben Oak in the other company. The person can no longer correct his name, and is told why. Take a tick off and give the role again: a page that was still open refuses the next press.
