Verdict: REVISE
6da2a60ae98702d084dd73b08ae718fe9907917d

RULE-ACCOUNT-1 after ADOPT-JOIN-1 and PUBLISH-CLEAN-1. Git read at the regenerated BATCH-310 snapshot. No tests run here.

## Must

1. Use the same company to authorize, preview, guard and verify the posting. `semantic-operation-gateway.ts` lines 3785–3824 checks the fields in the requested company but does not pass it to the reader. In 0523 lines 179–184 `platform.posting_rule_worth_read` selects a header in any company with this record identifier. Company is part of the physical key. If somebody can press in A and B but see amounts only in A, previewing A can show B's figures. The caller's A visibility decision is applied to the result. The same read after posting in `record-move-after.ts` lines 222–229 can also compare the wrong entry to the consent.

   Bind the selected company to the actual header before anything is shown. Verify the written company's entry. Keep that company on the first-day lookup, on the line and parent in the edit arm of `posting_rule_step`, and on both reads in `posting-rule-step.ts` lines 498–559. A correctly scoped write is not evidence that a separate read by bare ID will pick its row. Where a company cannot be established, refuse without details. Exercise two same-ID headers and lines with different amounts and stages, including a person who can press in both and see the figures in only one.

2. A submitted sentence must not decide permission to show a figure. `posting-rule-step.ts` lines 340–346 and 380–385 show the current amount when the old text lacks the masking suffix in `currency-words.ts` lines 158–171. An old refusal has no such suffix, even for a person barred from seeing money. Once the account problem is resolved the refusal for changed figures can tell them the amount. Earlier consent before the loss of a right is also unsafe. The gateway admits `ruleWorthSeen` and `module-runtime-interpreter.ts` line 22436 reads a string. Compare the submitted words for consent only. Recheck current trusted permission or omit the new figures from the refusal. Prove this for home and foreign money.

## Join read

The 0520 and 0523 edits of `open_item_post_account_plan` both survive, once each, in the final body. The first-day branch precedes disposition. Only the posted branch looks for accounts. The rule writer's account selection and switch check also match the 0523 change. A trial without an active release pointer cannot make a switch there. No replacement of the ledger writer.

Before opening the choice, keep the packet's separate limitations visible. The review does not show both funded accounts. A payment undone and taken again after a change can leave a balance on the former account. Those cases require their own evidence before release.

## For the owner

An incorrect choice or confirmation can misstate an account or expose another company's amount. Keep real sign-in closed for creating or activating the rules and choosing accounts.

* New table `platform.posting_rule_switches` records the start of a rule on a live release change. A trigger calls `north_star_internal.posting_rule_switched`. No new login, role or business right.
* `north_star_runtime` gains a read of the proposed choice through `platform.ledger_account_name_read`. The existing `platform.ledger_apply_map_put` checks the choice. `platform.posting_rule_worth_read` supplies the preview and comparison. `platform.posting_rule_step` makes the posting.
* The internal helpers `ledger_account_for`, `ledger_account_open`, `ledger_account_name_problem`, `ledger_company_currencies`, `posting_rule_awake` and `posting_rule_account` check eligible accounts, existing balances, currencies and the start of a rule. The revised `open_item_post_account_plan` uses the same choice for papers.
