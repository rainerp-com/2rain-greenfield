Verdict: ACCEPT
5fe342ca631d7c4e83fc8185b5de3a1477bb79b3

Git only. I checked the already accepted join against BATCH-309 through c7e68eac5f4b4d582e0c27a4d0190af6b00ac6dd and the named candidates for its join. This accepts it for integration in BATCH-310 while the button stays closed. A merged commit was not available for this read.

## Musts

None new for that integration. Keep the earlier read's condition before opening the button. At older-papers-step.ts lines 654–696 a person can say that balances A do not cover the older bills. A second person can add balances B while that page is open. The first person's yes still compares only the company, first day, accounts and groups of bills. It misses B because the new plan already includes B. That can count a debt twice. Include the displayed balances in what is agreed, retain that set for each retry and require a fresh answer when it changes. Test the second page and a retry of the same form.

## At the join

- Put papers_without_books before bring_older_papers after the last migration of the joined batch. Their original numbers are occupied. Regenerate the schema and shared lists.
- RULE-ACCOUNT and ADOPT both change open_item_post_account_plan. They replace different passages. Keep both the account choice and the first-day guard. No later full replacement was apparent in the candidates checked.
- The new void check in BILL-TWICE treats an issue outside the books as outstanding only until another disposition exists. ADOPT writes an issue for an older bill kept without an entry and a carry-in when it is brought in. Check a void before adoption, a void after adoption, and an older bill with tax or payments, plus the warnings on an outside-books bill and the standing payment's full-balance check. Run bill-twice-older, adopt-whole-story, old-bills-without-books, open-item-posting and the rule-account and standing payment tests on the joined tree.
- Keep both catalogues of acts and both sets of words when resolving shared files. The new default openings in 309 cover other names, links, history and trees. I found no opening of this button through them.

## For the owner

Once the books begin, unpaid older papers cannot take more money until brought in. In the real sign-in the button that brings them in remains closed. A setup reader can learn whether older papers exist without learning their count or names. The database keeps old numbers and adds internal checks. The application can read plans, give and resume a yes and bring in groups. Only the person who gave that yes and may still set up the books sees typed amounts and accounts beside it. No new login or personal right.
