# MONEY-TO-BANK-1 — Customers' money reaches the bank, and a person picks the account money moves through

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51199509367
Branch `packet/MONEY-TO-BANK-1` from `packet/BATCH-253` 3fe4ec9f6 with `claude/older-controls-254` and `packet/THREE-IN-ONE-1` daac0dec8. Migration **0238** (number of BATCH-255). No permission, role grant, change kind, dependency or limit added.

## Start
- **Exists already:** the bank deposit itself (BANK-RECONCILIATION-1, `packages/domain/src/bookkeeping/bank.ts`, migrations 0199, 0204, 0211). "Deposit receipts" on the company page posts one entry, Dr bank / Cr undeposited funds, reviewed and confirmed. "Void deposit" writes its exact opposite. A payment is in one live deposit at most, one currency per deposit. Statement import, matching and month-end (reconciliation) are there too. There is no bank feed and no form for a transfer between two bank accounts (a hand-made journal does it).
- **So why did money stay in 1050?** Nobody had pressed it: the form asked for journal entry numbers typed from memory, and nothing listed what waits.
- **How accounts are chosen:** a receipt type posts to `undeposited_funds`, a refund or supplier payment to `cash` (`linked-document-draft.ts`, `customer-credit-refund.ts`). The starter chart has two cash accounts, 1000 and 1010. With both active a refund was refused, so every older journey switched 1000 off.
- **Missing, built here:** the list to tick with a check against the books; the account a person picks; a payment type that goes straight to the bank; the supplier side run in the same configured company.
- **Left as follow-ups:** listed at the end.

## Claims
1. **Deposit from a list.** "Deposit receipts" offers each payment not yet banked (number, date, amount) as a box to tick and the cash accounts as a list. It says "Waiting to be banked: 2 payments, CAD 75.00. Undeposited funds in the books is the same.", or by how much they differ. The person types the total of the deposit slip; a different total, a second currency, a payment already banked or another company's payment is refused in words, and the ledger checks again at Confirm.
   The review of a deposit also says when it would take undeposited funds below zero, with both figures ("undeposited funds holds CAD 0.00 in the books, and this deposit would leave it at CAD -75.00"): a journal may have moved that money already. It warns, it does not refuse.
   Two deposits of one payment at the same moment: one stands, the other person reads "A chosen payment no longer waits to be banked".
2. **Undo from a list.** "Void deposit" offers the last 50 standing deposits; an older one is typed by its entry number. A number that is no deposit here, or one already undone, is refused in words. Its payments wait again.
3. **The account is picked, never assumed.** Issuing any document that posts to cash (refund, supplier payment, straight-to-bank receipt) asks "Choose the account" when several could take it. None is preselected. The review names the picked account and the confirmation binds it. With one possible account nothing changes, and the review names that one.
4. **Straight to the bank.** The receipt form in Customize has "Money received": waits for a deposit (as before, the default) or goes straight to the bank account. The AI drafter can say the same (`goesTo: "bank"`); both make the same change, of an existing kind. Existing designs do not change. Approval rebuilds the saved change with that choice and compares the whole of it; other accounts, or both, are never approved.
5. **Customers, clicked.** `three-in-one-money-in`: cheques of 35 and 40 banked as 75, undone, then banked again by two people at once (one is told so); the first invoice voided and 35 refunded from 1010. Trial balance: Bank 40.00, Revenue 40.00. `owner-clicks-bank-receipt`, from a blank company: the owner makes "Bank transfers" in Customize, "Goes straight to the bank account", sends, approves and sees it live; a transfer of 15 lands in 1010 and never waits.
6. **Suppliers, clicked** (`three-in-one-money-out`): the two lots that stayed accrued (17.50 and 15.50) are billed against their receipts and paid with one payment from 1010. Trial balance: Bank -33.00, Inventory 33.00. Nothing accrued, nothing owed.

The two `three-in-one` journeys are the THREE-IN-ONE-1 configuration, each in its own fresh company, pressed by the owner, with both cash accounts active.

## Review round 1 (REVISE d680520a4), what changed
- **B1:** `matchesLinkedDocument` left the new choice out, so the type could be saved and never approved. Red first by unit test and by clicking (with the defect put back, the request line reads "Refused: this kind of change cannot be reviewed this way yet"). No other choice of this packet is part of a saved design.
- N1 (warning), N3 (older deposits) and the simultaneous test: built as in claims 1 and 2. That test found more: the loser's reason was dropped on the way to the page; the ledger's executor now gives it the ledger's own name.
- N4 and N5: words corrected, here and in the kernel note. N2 is a follow-up. N6: times below; the seven older controls were run.

## What changed in the posting kernel (Critical read)
- 0238 replaces `open_item_post_account_plan` (0153's body): a cash leg takes the picked account; every later check (active, cash kind, this company, not an intercompany account) is the old one. Without a pick the plan is the same bytes, refusal included. In a post only the consumed grant's pick counts. `ledger_write_entry` is untouched.
- GRANT lines: `open_item_issue_posting_review` (5 arguments), `open_item_cash_choices` and `bank_deposit_review` to `north_star_runtime`. The first two check the person's own issue permission, the third the existing deposit permission. That person now also sees the balance of undeposited funds. One index on `open_item_approval_grants`.

## Controls (`test/evidence/MONEY-TO-BANK-1.expected-red.json`)
Ten, each red for its declared reason and restored here: `mtb-banked-payment-offered-again`, `mtb-deposit-without-its-payments`, `mtb-other-company-payment-offered`, `mtb-cash-account-chosen-in-silence`, `mtb-picked-account-not-cash`, `mtb-reviewed-account-swapped`, `mtb-difference-from-books-hidden`; new in round 1: `mtb-bank-choice-not-rebuilt`, `mtb-below-zero-unsaid`, `mtb-two-deposits-at-once`.
Re-pointed from 0153 to 0238 because the body moved, same text, all seven now run red and restored here: `acct-doc-core-stock-line-expense`, `g12-closed`, `g12-s2-exact-component`, `g12-s2-missing-map`, `g12-s3-payable-side`, `g12-s3-recoverable-component`, `x22-bill-counters`. A renumbering must move all of these.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- Round 1, final code, alone on the machine: `three-in-one-money-in` 1/1 (164 s), `three-in-one-money-out` 1/1 (145 s), `owner-clicks-bank-receipt` 1/1 (234 s, 169 MB). Also `money-to-bank` 1/1, `bank-reconciliation` 30/30, `bank-reconciliation-product` 6/6, `engine-grants-explicit` 6/6.
- Round 1, unit: the two touched files and the web contract 103/103, `customization` 78/78, `test/architecture/surface-data-binding` 5/5, three architecture files 33 of 34; the red one is the Docker test named below.
- Before round 1, not repeated in full since: `open-item-issue-apply` 37/37, `bank-reconciliation` 30/30, `bank-reconciliation-product` 6/6, `open-item-payable-posting` 8/8, `open-item-posting` 9/9, `open-item-taxed-posting` 10/10, `open-item-issue-confirmation` 4/4, `posting-rule-mirror-guards` 1/1, `bank-receipt-ai-provider` 1/1, and every journey the changed form or helper can reach: `owner-clicks-deposit` 1/1 (439 s), `three-in-one-distribution`, `-repair`, `-rental`, `-fleet`, `-together` 1/1 each.
- `owner-clicks-deposit` first went red and was right: the receipt form refused its own new select, so no receipt type could be made. Fixed at `c34e56e1c`; a contract test now sends both answers (red without the fix).
- `three-in-one-together` failed once and passed once, unchanged: it expects NORTH before OUT on "Stock by location", a list that declares no order. For THREE-IN-ONE-1 to sort; not edited here.
- `surface-data-binding` 172/172. Architecture (three files), web contract and touched unit files: 188 of 189 (the contract file alone, after the fix, 92/92); the red one ("matrix lock and legacy-process waits") needs a real Docker, as in earlier lanes.
- `tsc` 0 errors, eslint and prettier clean, `regen-shared --check` current, expected-red `validate` OK (5096). Schema snapshot regenerated; the two `attest_booking_approval` overloads kept in committed order.
- **Not verified:** full CI and hosted runners; the straight-to-bank type clicked in the three-in-one company (that test company is installed ready-made and cannot save a design; a blank company can); the typed number of an older deposit and the below-zero warning clicked in a browser (both are tested at the service); a phone-sized screen.

## Test it yourself
1. `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`, then `node --import tsx --test test/postgres/three-in-one-money-in.test.ts` (3 minutes) and `-money-out`.
2. By hand: Company page, "Deposit receipts". Tick the payments, choose 1010, type the total, Review, Confirm. Open it again: nothing waits.
3. Issue a refund with accounts 1000 and 1010 both active: it asks which one.

## For the owner to choose (nothing decided here)
- **Who banks the money.** Only the owner role holds the deposit permission. (a) Keep it so. (b) Give it to a bookkeeper's role; that also shows them every waiting payment and the undeposited balance.
- **A usual account.** Today: always ask when several could take it. Another way: name one usual cash account per company and ask only to change it; the ledger can store it, no page sets it yet.

## Decisions
- The slip's total stays typed, not filled in: counting the money is the check. A difference from the books is said, not a reason to refuse a deposit.
- If a company's account map names a cash account, that one is used without asking and the review shows it. A hand-made request may name another; the review shows that one.
- `three-in-one-money-out` is not split: alone it is under 200 s, and its one payment for two bills needs both.

## Follow-ups
- A payment moved to the bank by a journal leaves the waiting list only by a void; the form lists the oldest 200, so 200 such payments would hide newer ones.
- The waiting list shows number, date and amount, not the customer's name (a name needs its own read permission).
- The assistant cannot ask for the account: it refuses in words and the person issues on the page.
- A form for a transfer between two bank accounts; a bank feed; a returned cheque in one step.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "MONEY-TO-BANK-1", "base": "daac0dec852d240092fc3759bacb999340809228", "head": "abc9ec57fd5bbc6037dbf2ad3d5523417fe08627", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/pilot-composition-root.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/gateway-error-codes.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "apps/web/test/surface-runtime-contract.test.ts", "db/migrations/0238_money_to_bank.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "package.json", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/linked-document-draft.ts", "packages/postgres-provider/src/bank-completion-review.ts", "packages/postgres-provider/src/bank-deposit-review.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/ledger-capability-executor.ts", "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/postgres-provider/src/staff-field-preview.ts", "packages/runtime/src/semantic-operation-gateway.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/ACCT-DOC-CORE.expected-red.json", "test/evidence/G12-DOCUMENT-POST-s1.expected-red.json", "test/evidence/G12-S2-TAXED-POST.expected-red.json", "test/evidence/G12-S3-PAYABLES.expected-red.json", "test/evidence/MONEY-TO-BANK-1.expected-red.json", "test/evidence/X22-S1A-GATES.expected-red.json", "test/helpers/owner-clicks-designs.ts", "test/helpers/reachability-producers.ts", "test/helpers/three-in-one-money.ts", "test/helpers/three-in-one-setup.ts", "test/helpers/three-in-one.ts", "test/postgres/money-to-bank.test.ts", "test/postgres/owner-clicks-bank-receipt.test.ts", "test/postgres/three-in-one-money-in.test.ts", "test/postgres/three-in-one-money-out.test.ts", "test/unit/bank-deposit-review.test.ts", "test/unit/bank-receipt-selection.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/bank-deposit-review.ts", "name": "bankDepositTaskInputReview"}, {"path": "apps/web/src/surface-runtime.ts", "name": "renderCashAccountChoice"}, {"path": "packages/runtime/src/semantic-operation-gateway.ts", "name": "CashAccountChoiceNeeded"}, {"path": "apps/web/src/surface-composition.ts", "name": "depositChangedSentence"}]}
```
