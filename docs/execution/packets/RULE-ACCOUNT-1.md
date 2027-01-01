# RULE-ACCOUNT-1 lets a company's posting rule find its account

Status: READY FOR JOIN
CI tier: pull request
- A posting rule uses the account named for the role and currency, then the name for all currencies. Without a name it uses the only eligible active account. If several qualify it lists up to five, says how many more there are and books nothing.
- For example, a toll of CAD 40.00 goes to cost account 6000. Add 6010 and the same rule waits for a choice. Use “Say which account is used” to name 6010 and the waiting toll goes there. A bill finds the same account.
- The person confirming the step on the record sees the date, accounts and sides. People with permission to read the amounts see them too. Posting checks the confirmation against the actual entry in the same transaction.
- An existing rule stays off until someone switches it on in Customize and the change goes live. It can then book records dated on or after that day. Publishing unrelated changes leaves it off.
- An account cannot be named for a currency it cannot take. For an account that settles papers, an *empty* account cannot take over a currency while another account of the same kind holds a balance or an open paper in it. Limits of this protection are below.
- Making or switching on rules and the account choice button stay closed in the real sign-in. No new permission or login.

**General blocks.** A company can put the button on any page, name or remove it and set up a posting rule in Customize. Tests use invented record types for canal tolls, bridge fees and harbour logs.
**Branch.** `packet/RULE-ACCOUNT-1` includes `packet/BATCH-307` at `955b5576ec`. Critical work on the books and migration `0512_rule_account.sql`. Batch 310 places it at 0524 after the change for older papers.

## How it works
- A stored rule without `switchedOn` stays off through upgrade or copy. New rules say `made`, an older rule explicitly switched on says `later`. Rollback to a version without that mark switches it off. A later approval starts a new day.
- `posting_rule_switched` records when the live release switches a rule on or off in `posting_rule_switches`. The table refers only to the release and rule, so merging business records leaves it alone. No login can read or write it.
- The application can call one new read, `ledger_account_name_read`. It shows the current choices and, on a refusal, the amount and count of open papers on another account. Only people who can set up that company's books get an answer.
- The existing `posting_rule_worth_read` reads one entry at a time for whoever may take the step. `ledger_account_open` keeps balances and paper counts separate for each currency.
- Other internal routines are `ledger_account_for`, `posting_rule_account`, `posting_rule_awake`, `ledger_account_name_problem` and `ledger_company_currencies`. The account choice uses `ledger_map_put` under the same right as “Put account”.
- At integration, keep the edits in `open_item_post_account_plan`, `posting_rule_step` and `ledger_apply_map_put` and the complete definition of `posting_rule_worth_read`. A later definition of any of them could undo the changes.
- In home currency, existing paths without a review of individual lines, including bulk actions, still work as before. In another currency the review remains mandatory.

## Tests and review
- The second independent review accepted the code at `f5607e79a5` with no required changes. See `reviews/RULE-ACCOUNT-1-2.md` at `cbd293dad2`. Subsequent changes cover tests, helpers, the CI matrix and this record.
- Prior evidence includes 20 PostgreSQL files in run 53099073705 and 13 controls that failed as expected and were restored. The plan for a paper was compared with the previous implementation in 387 states.
- Run 53103837201 passed eight files. Four archived binaries refused the current operation catalog at version 24 while the tests expected version 11. The fifth failure was a missing production build in the selected-files workflow.
- The four reader tests now assert the exact account-map requirement and the old binary's supported version. The shard packer reassigned two files to keep all four affected shards at 475 seconds within the 480 second budget, with all estimates unchanged.
- An independent review accepted the repair at `0d4d58e1d6`. The production build, all 21 cases in `merge-points-at`, `books-readers` and `expected-red-live-target`, and all 27 in `test-reachability` passed. All 10,415 controls still name live text.
- Run 53109251957 verified `currency-rule-worth-asks-the-step` in the original 0512 (now 0524), including restoration. Both reassigned PostgreSQL files passed in 53109301328. Run 53109734141 passed the four archived readers and all 10 document-template cases with a build.
- A local `line-logical-fields` run failed. Its detailed error was unavailable when the shared runner stopped. GitHub passed the same revision. At the join run both type checks, the combined build and the currency control against the final migration number.
- The record check resolved 71 paths and three symbols. It also reported an existing duplicate `BILLING-RULES-REDO-1` in the ledger.

## Before the account choice is opened
- When both accounts already hold amounts, the review is silent about what the other account holds.
- A payment undone after a change and then paid again can leave the debt on the old account. Switching off an account with outstanding papers also does this on the base. A separate repair would have payments follow the account on the paper.
- An account name can be reassigned but cannot be cleared. The assistant cannot plan this choice. Resubmitting the same posting after another account appears may report the ambiguity before it reports that the entry exists. Neither outcome writes a second entry.

## Test it yourself
In a test company start the books with cost account 6000 and other debt account 2300. Make a record type with an amount, date and currency. Add a posting rule and confirm a CAD 40.00 record. Check the debit to 6000 and credit to 2300. Add cost account 6010. A second record waits and names both accounts. Add the account choice button to a page, choose 6010 and retry. Only the second record should now debit 6010.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "RULE-ACCOUNT-1", "base": "955b5576ec2e9ae949fc7033c39dcf6bdad38011", "head": "0d4d58e1d6af6979585fe23730afc621d2dc02f4",
 "changedPaths": [
  ".github/workflows/ci.yml", "apps/web/release/app.authored.json", "apps/web/release/app.compiled/5ecc40dce74dd6cbcc9b219b76ee40bdbf7d00e6b7914155ac885f2342036ab7.json", "apps/web/release/app.compiled/index.json", "apps/web/src/customize-posting-rule.ts", "apps/web/src/customize-screen.ts", "apps/web/src/refusal-words.ts", "db/migrations/0512_rule_account.sql",
  "db/schema.snapshot.json", "packages/canonical-model/src/books-acts.ts", "packages/canonical-model/src/currency-words.ts", "packages/canonical-model/src/posting-rule-schema.ts", "packages/canonical-model/src/posting-rule.ts", "packages/customization/src/apply/posting-rule.ts", "packages/customization/src/index.ts", "packages/customization/src/patch.ts",
  "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/domain/src/bookkeeping/definition.ts", "packages/operations-agent/src/session.ts", "packages/postgres-provider/src/account-name-review.ts", "packages/postgres-provider/src/account-name-words.ts", "packages/postgres-provider/src/books-refused.ts", "packages/postgres-provider/src/bulk-jobs.ts",
  "packages/postgres-provider/src/company-act-step.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/posting-rule-step.ts", "packages/postgres-provider/src/row-make.ts", "packages/postgres-provider/src/staff-review-kinds.ts", "packages/runtime/src/semantic-operation-gateway.ts", "test/architecture/books-readers.test.ts",
  "test/architecture/expected-red-live-target.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/evidence/BATCH-301.expected-red.json", "test/evidence/CURRENCY-1.expected-red.json", "test/evidence/G12-S2-TAXED-POST.expected-red.json", "test/evidence/G12-S3-PAYABLES.expected-red.json", "test/evidence/POSTING-RULES-1.expected-red.json", "test/evidence/RULE-ACCOUNT-1.expected-red.json",
  "test/fixtures/company-rule-pins.json", "test/fixtures/g2/language-conformance/decisions/RULE-ACCOUNT-1.json", "test/helpers/bank-known-design.ts", "test/helpers/billing-drafts-fixture.ts", "test/helpers/books-design.ts", "test/helpers/books-hands-answers.ts", "test/helpers/card-posting-types.ts", "test/helpers/part-pairs-parts.ts",
  "test/helpers/posting-rule-fixture.ts", "test/helpers/rule-account-world.ts", "test/helpers/without-capability-moves.ts", "test/postgres/agent-limits-amount.test.ts", "test/postgres/books-hands-walk.test.ts", "test/postgres/books-parts-older.test.ts", "test/postgres/currency-said.test.ts", "test/postgres/line-logical-fields.test.ts",
  "test/postgres/logical-fields.test.ts", "test/postgres/open-item-issue-confirmation.test.ts", "test/postgres/open-item-taxed-posting.test.ts", "test/postgres/posting-rule-customize-form.test.ts", "test/postgres/posting-rule-step.test.ts", "test/postgres/presentation-list.test.ts", "test/postgres/report-company-reader-bytes.test.ts", "test/postgres/rule-account-named.test.ts",
  "test/postgres/rule-account-still.test.ts", "test/postgres/rule-account-takes.test.ts", "test/postgres/rule-account.test.ts", "test/unit/customize-posting-rule.test.ts", "test/unit/merge-points-at.test.ts", "test/unit/posting-rule.test.ts", "test/unit/rows-pages-replay.test.ts"
 ],
 "symbols": [
  {"path": "packages/postgres-provider/src/account-name-review.ts", "name": "accountNameReview"},
  {"path": "packages/canonical-model/src/posting-rule.ts", "name": "postingRuleAccountsSentence"},
  {"path": "test/helpers/rule-account-world.ts", "name": "ruleAccountWorld"}
 ]}
```
