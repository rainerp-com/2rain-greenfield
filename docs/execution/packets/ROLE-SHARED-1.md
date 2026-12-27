# ROLE-SHARED-1 — A company ticks that a role may add customers and suppliers, and may book the month's due costs and prepare the bank

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/ROLE-SHARED-1` from `packet/BATCH-277` 4b057c004. Critical: permissions, company separation, money. Migration 0353 and operation reader 261, both provisional. The owner's yes of 26 December 2026, points (2) and (3), nothing beyond. Design read by `claude/review-ROLE-SHARED-1`: ACCEPT with 14 points, answered below. Code read at 203685704 by `claude/review-ROLE-SHARED-1-code` (c970426e3): the wall is right; REVISE for two points, both cured (see "Code review"); the cures read at 815bfd2cf (3b904a166): **ACCEPT**, tick B may join batch 281. Trades: a hire desk that takes a new customer, a workshop office that books its insurance and prepares the bank. **Joined in BATCH-281: 0353 is `0378_role_shared`, operation reader 272; its rows stand in the texts of 0365 and 0375.**

**RULE ZERO:** which blocks make this, and can a company build the same in Customize? Tick B: yes, the company's own page and its Tasks; this packet adds no page. Tick A: no, not yet: the contact's ordinary form cannot be pressed by a tick, so the tick is **offered nowhere** and only its wall is here. ROLE-SHARED-2 builds the block.

## Question for the owner (nothing waits for it)
1. The month's run is ONE entry for spread costs and for revenue recognized over time. The yes names costs. When revenue is due in the same run, the role is refused in words and the owner books it. May the role book such a mixed entry too?

## The wall
- A press that names no company stays DENIED for a role of one company. No ordinary right gets through it, ticked or not.
- One closed list, `PRESS_TICKS` in `role-choices.ts`: each door an operation with its tick. The contacts' doors are written as a shared type and what is done to it, because generic code names no module's operation (press law); a unit test pins the exact eight. There the policy still says DENY and adds `rolePress` when the press names a company and ONE live role holds the tick's mark in THAT company. A role held in every company is no such role.
- The company comes from the invocation (`issueTickPress`), never from what is posted; it is in the digest of the yes and kept with the press. Only a page that makes the press its own issues it: an import, the assistant, a program, a follower, a linked step and a press inside a press have an invocation without it.
- The database asks again in the writing transaction (`role_press_held`): live mark, role, membership in that company, live company, a person. Taken off: the next press is refused, on an open page too.
- Neither tick grants `bank_reconcile`, `recognition_run` or any right of a contact. Do not "simplify" it into that: each of those rights opens more than the owner's yes.

## Tick A, `addParties`: "May add customers and suppliers": the WALL ONLY, closed
- No form, assistant or design can give it: a release that names it is refused (`ROLE_CHOICES` has it not), and `staff open-kinds` knows no name for it. The tests give the right by the database. The wall is ready for the block that comes.
- Needs "Sees customers and suppliers" on the same role; without it the tick brings nothing.
- Adds: number, name, contact text, an address, Customer or Supplier. Never Worker or Salesperson: a sign-in can be linked to a worker. Every other field, the company's own ones included, is refused by the gateway and again by the database.
- Corrects name, contact text and addresses, and adds an address or a kind, only of one that no OTHER company uses and that this company uses or added. What counts as use: any record or paper that names it, archived ones too; unknown counts as used.
- **What a change to a shared customer means for the other company:** all companies read one record, so a new name would stand on the other company's lists and next papers at once, without its yes. So the role is refused there, in the same words for every reason. Papers already made keep their words.
- The contact text can be the address papers are emailed to (`documentEmails.addressFieldId`). Where the design uses it so, the role fills it once, when it adds the contact, and never corrects it.

## Tick B, `prepareMonth`: "May book the month's due costs and prepare the bank"
- The page of the role's own company shows name, code and status and three Tasks: book the months that are due, start from a statement, match (with proposals) and take back one's own match.
- Refused in the database: ending a cost early, a run with one row of revenue, taking back a run, a match somebody else made, a match whose fee is in the books, a fee, a deposit, complete, reopen, discard, close, a journal, an account. Those Tasks are not on the page. The review shows no revenue figure, also not of the last run, and no spread cost that is not booked now: what is left of a bill is for who may end one early. Nothing due: she reads just that.
- Depreciation is a run of its own, so it is not in this tick; the tick says so. No rate or bill run is in it.

## Doors and functions that changed
- **SQL again from the last text:** `staff_choice_grants` (0301), `staff_part_waits` (0352), `bank_apply_head` (0199; the tick counts only for the statement and the match), `bank_apply_match`, `bank_match_review` (0204), `ledger_apply_recognition_run` (0326), `ledger_recognition_review` (0294). `bank_may_read` and `ledger_boundary_access` are untouched; the run has a branch of its own, `ledger_month_access`, with the same epoch, company lock and revision.
- **Code:** `current-policy.ts`, `semantic-operation-gateway.ts`, `module-runtime-interpreter.ts`, the company page and its Tasks, the role form with the rights that do nothing (`idle-role-rights.ts`), `staff-review-kinds.ts`. `workflow-gateway.ts` is as it was.
- Closed in the real sign-in: tick B until `roleMonthPrepare` is opened, in form, worker and database; tick A under `rolePartiesAdd`, a name only the database knows, so nothing opens it.

## Design review
1 only the page's own press, tested for UI without a tick, IMPORT, AGENT and API; inner presses have no such invocation. 2 the invocation, in the digest; a posted company changes nothing. 3 `role_press_held`. 4 a correction. 5 the lock of MERGE-RECORDS-1 and the row lock, two connections in the test; one nobody uses yet stays the owner's unless this company added it. 6 filled once. 7 one closed list, on both sides. 8 the answer carries only what the tick shows. 9 one sentence. 10 to 13 as above; every line of a take-back is asked before the first changes. 14 the tick's words name statement lines, balances and the entries of the bank account.
## Code review
1. The page "Add customer or supplier" / "Correct contact" was made by hand. Gone: the page, its button, its address, its gateway, its line in the list of pages, two database functions only it used, and the tests of the page itself ("the same name is said before the yes", "the contact page names its company"). The scenes it carried are now pressed at the gateway.
2. Nothing due: `ledger_recognition_review` told the role every spread cost. Now `spreads` is empty for the tick; tested at the function and on the page with a bill whose months begin later, and the owner is still asked.

**Coordinator's note:** the import asks `previewTaskEligibility`, which never honours a tick: no import page and no direct post; there is no archive, so nothing imported is taken back.

## Where the neighbours meet this
- `staff_choice_grants` and `staff_part_waits`: ONE-SHOP-ROLE-1, ROLE-PDF-1 and ROLE-SEND-1 state them too, and all claim 0353 and a reader number. One last text with every tick and every row; `ticksOffered` and `ROLE_TICK_PARTS` likewise. Keep the row `rolePartiesAdd` (it keeps tick A shut) and the `adds_parties` row (the wall's tests need it), and add `addParties` to no list of what is offered. On `packet/BATCH-281` as of today the last texts are 0365 (`staff_choice_grants`) and 0375 (`staff_part_waits`), and 261 to 269 are taken: add this packet's rows to THOSE texts, never the other way. Nobody there states the bank or recognition functions again.
- **CLOSED-WORDS-1** (menu, "not yours" page): what this role has is not among its ordinary rights. For the company's own page ask the mark `northstar.roles:permission.prepares_month`; else the menu hides it. `adds_parties` once tick A comes.
- ROLE-SEND-1: point 6 is what keeps "adds" and "sends" on one role apart.

## Gates (sandbox: Node 22.22.2, PostgreSQL 16, Chromium of the machine)
- **On the final code (815bfd2cf):** types, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (8097 entries), schema snapshot (353 migrations): clean. `role-shared-parties` 13/13, `role-shared-month` 11/11, unit `role-shared` 6/6, `role-choices-role` (the real sign-in, by clicking) 1/1, prepaid-costs 16, ledger-recognition 26, role-choices 12, staff-open-kinds, owner-clicks-prepaid-costs, staff-finished-goods-closed, bank-reconciliation-product 6; the unit files of roles, pins, readers, customization; press law, page seam, the gateway file.
- **Before the code review's cures:** every unit file once (seven red: six of this packet, cured; `logistics-discovery` out of its 90 s on the busy machine, alone 90/90); every compiler and integration file (one word in a comment, cured; two time budgets, alone 7/7); every architecture file; 18 more PostgreSQL files green: bank-reconciliation 30, role-choices-stock, -figures, -links, -files, migrations, current-policy, result-marks-bill, record-import, shared-names and -role, role-reads, merge-records, owner-clicks-approve-by-amount and -role-boxes, party-runtime, customer-link-days, inventory-stock-counts. x30-approval-block: only through its control.
- Architecture, five need Docker or a user who is not root, as before: three of the matrix pre-lock guard, "matrix lock and legacy-process waits", "the matrix refuses to run when it cannot record its lease".

## Controls (`test/evidence/ROLE-SHARED-1.expected-red.json`)
22, all red and restored with the repository's runner on the final code, each after `role-shared-`: company-of-the-press, only-the-page-presses, closed-list-of-fields, never-a-worker, reverse-stays-closed, complete-stays-closed, database-asks-the-tick, database-fields, database-kind, other-company-uses-it, nobody-uses-it-yet, one-lock, email-address-kept, bank-two-steps, own-match-only, no-month-before-its-day, no-revenue, adding-needs-seeing, waits-in-sql, waits-in-the-worker, what-is-left-unseen, adding-not-offered.
**Older controls that follow restated text, 27**, in 19 manifests: ACCOUNTING-WIRING-2, APPROVE-BY-AMOUNT-1, BANK-RECONCILIATION-1, BATCH-268, BATCH-272, CLOCK-FIX-1, DEFERRED-REVENUE-1, KIND-COUNT-1, LINK-DAYS-1, PREPAID-SPREAD-1, RHYTHM-CUSTOMER-1, ROLE-CHOICES-1, SEVERAL-UNITS-1, SHOP-RESULT-1A, SMALL-GAPS-275, STOCK-COUNTS-fixes, X30-APPROVAL-BLOCK, auth, scoped-create-operand-impl. Each was mutated once here and turned exactly its declared tests red for the declared reason, by a script of this lane, not the repository's runner; all before the code review's cures; `validate` finds each text again.

## Filed
- The Task is called "Recognize revenue" although it books costs; the company can rename it.
- A statement brought in wrongly can only be discarded by the owner.
- A mixed run is tested with a stored role altered by hand, not from a real deferred invoice (owed by the code review, not blocking).
- ROLE-SHARED-2: `askRolePress` reads `party_role_kind` and the gateway asks for `addParties` by name; both become general there.

## Not verified
- The whole matrix, `check:reachability` and `check:language-coverage` (they need a full run's token).

## Test it yourself
1. As the installer: `staff open-kinds --ruling "<whose yes, where, when>" roleMonthPrepare`. As the owner: Customize, "Staff role", tick "May book the month's due costs and prepare the bank"; read what the form says does nothing; save, send, approve, give the role in one company.
2. As that person open your company: book January's 120.00 of insurance, bring in a statement, match its lines. There is no button to complete it. The owner completes it.
3. In the other company the page is refused. Take the tick off and give the role again: a page that was still open refuses the next press.
4. "May add customers and suppliers" is not on the form.
