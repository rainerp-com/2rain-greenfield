Verdict: ACCEPT
1a3cddc89ef86583e6624951323a2a065c52a030

Round 2. Read only; nothing was run. Diff d680520a4..1a3cddc89 (eight commits, no merge). Round 1 is in MONEY-TO-BANK-1.r1.md. No silent defect of medium or higher severity found, and no right is widened.

## B1: closed at the cause
- `matchesLinkedDocument` now reads the choice from the saved posting: a receivable whose allowed accounts are exactly [cash]. It is used only to rebuild; the WHOLE saved change, posting pins included, is still compared with the rebuilt one. The only change newly admitted is the one the form itself builds with "Goes straight to the bank account".
- Nothing else slips through. The unit test edits the saved posting to revenue, to both accounts in either order, and to a usual account outside the allowed one, starting from both kinds of payment type: all refused. A supplier payment (cash without the choice) is approved as before, and cannot be drafted with the choice.
- The assistant's draft goes through the same check, and the test takes it through the approval comparison too (not through a live approval).
- The clicked publish is real (`owner-clicks-bank-receipt`): from a blank company, no design installed beforehand. The owner picks the answer in Customize, reads the preview, saves and sends, approves on Decisions, waits until live, sets up the chart with both cash accounts, issues a payment of 15, picks 1010. Page and ledger both say Bank 15.00, Revenue 15.00, nothing waiting. The request log and the two hosting debts are checked.

## The other points
- **Below zero.** The balance is this company's undeposited funds in the payments' own currency, read by the function that already needs the deposit permission; without it the answer is a refusal without figures. The arithmetic is right (0.00 against 75.00 gives -75.00; 74.99 gives -0.01; exactly zero says nothing). It warns and does not refuse, as recorded. Tested with a journal that really takes the money out.
- **Older deposits.** With more than 50 standing deposits the choice becomes a box with suggestions. The number typed is looked up in this company, standing deposits only; anything else is refused in words. The ledger judges it again. The test makes 52, undoes the oldest, and tries a payment's entry, an unknown number, another company and an undone deposit.
- **Two deposits at once.** A genuine race: both sessions are held at the ledger's writer, past the checks, then let go. One stands, the bank rises by 25.00 once. The executor renames only the error of `bank_deposit_items_once` to the ledger's own refusal; every other error passes unchanged, and the transaction still rolls back. The page then starts a new review with new request keys. A retry of the same request keeps its key, so a person's own finished deposit is replayed, not reported as somebody else's.
- **SQL.** `bank_deposit_review` has a fourth argument; the only caller passes it. REVOKE and GRANT name the new form; search_path and permission check as before. The posting plan and the cash pick are unchanged since round 1.
- **Controls.** Three new ones, each `original` once, each removing what it names. `mtb-two-deposits-at-once` removes the same index as the older `bank-deposit-once`, now proven by a race. The record says the seven moved controls were run red and restored.
- **Older tests.** None weakened. `three-in-one-money-in` lost its transfer of 15 (its figures are now 40.00); the new clicked file covers it, better than before.
- **Kernel note and record.** Now two rows with narrower words; claims match what the tests show. "Not verified" is honest: typing an older number and the below-zero warning were tested at the service, not clicked.

## Not blocking, no action needed now
- `owner-clicks-bank-receipt` took 234 s alone in the sandbox, so about 400 to 470 s on GitHub: over the brief's 300 s, under the enforced 1,100 s. Its tag says 300 s.
- The `extra` option in `three-in-one.ts` and `three-in-one-setup.ts` has no user any more. Remove it at the join if THREE-IN-ONE-1 does not want it.

## Join notes
1. Migration 0231 is provisional and several lanes carry the same number. Renumbering must move nine controls: `mtb-cash-account-chosen-in-silence`, `mtb-picked-account-not-cash`, `acct-doc-core-stock-line-expense`, `g12-closed`, `g12-s2-exact-component`, `g12-s2-missing-map`, `g12-s3-payable-side`, `g12-s3-recoverable-component`, `x22-bill-counters`. The kernel note and the record name the number too.
2. 0231 replaces `open_item_post_account_plan`. If another lane replaces it as well, merge the bodies by hand; the last migration wins silently.
3. `matchesLinkedDocument`: keep the posting read and the `goesTo` rebuild when joining other Customize lanes, and run `bank-receipt-selection` after the join.
4. The receipt form counts its controls in `app-server.ts` (`previewReceiptGoesTo`): keep the extra one, or every receipt form is refused.
5. `surface-composition.ts`: the deposit sentence stands between "changed since you reviewed it" and the Take refusal; the `offers` hook and its note stand in the task form. Lanes that touch refusals or task inputs will clash.
6. `ledger-capability-executor.ts`: the `bankedTwice` catch sits on the one apply call shared by all ledger actions.
7. Shards 208 to 211, `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`, `repository-hygiene.test.ts`: regenerate, do not merge by hand.
8. The classified count is 1579 here (seven above THREE-IN-ONE-1's 1572); add the seven to the joined number. Regenerate the schema snapshot.
9. `owner-clicks-bank-receipt` pins the title "new record types and 7 more changes" and uses `SALE_DESIGNS`; a lane that changes the settlement form's change moves it.
10. THREE-IN-ONE-1 edits the same helpers, and its row "receipts stay in Undeposited funds" and "supplier bill and payment not run" follow this packet.
11. Run at the join: `money-to-bank`, `bank-reconciliation`, `bank-reconciliation-product`, `open-item-issue-apply`, the three clicked files, `owner-clicks-deposit`, and the 17 controls (ten new, seven moved).

## Not verified
Every red and green run, times, CI, page layout, a phone-sized screen.
