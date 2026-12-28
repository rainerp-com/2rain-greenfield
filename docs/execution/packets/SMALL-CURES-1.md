# SMALL-CURES-1 — what a person stumbles over in the forty everyday tasks

Status: CODE FINAL
CI tier: pull request
Branch `packet/SMALL-CURES-1` from `packet/BATCH-283` 462244ce2. Critical: money (one migration, **0393**, provisional) and who is offered what. No new table, right, grant, role, account, tax rule, change kind, reader or design part.
**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** No page, list, form or button is added. The choice, the menu, the buttons of a record, the yes, the fill and the refusals are the general ones, cured in the one place that draws or decides each. The proof stands on kettle rounds, kettle checks and kettle mending, types no code names.

## Where this stands
Built and proved by clicking: 1 to 5. 6 looked at, nothing built. Finished; one independent code review is next. 283 was not on main at the end, so main is not merged in. The number 0393 is provisional.

## What was wrong, and the general cure
1. **(C) Which line.** A choice called a line by the first text on it ("EA" five times). Now "Line 3 · Copper kettle", its lot or serial number, and its own words where they say more. Two of one kind that read alike add what differs: a number, a word, a day, a choice, an amount; lines first add the record they belong to. An ID is never used for it. One rule (`choice-names.ts`) for the document form, the ordinary form, the questions of a button and the pickers. The box keeps that name after the choice.
2. **(D) A line with its account and no kind.** An account's kind never changes, so the line takes it (0393: `open_item_line_accounts`, and `open_item_credited_roles` for its credit). Only where the paper may post to that kind; every earlier check of the line runs after it. Else the refusal names the line and what to choose. With a kind, or with neither, the plan is the same as before; what was refused is all that changed.
3. **(E) Offered, then refused.** Three places decide, and each asks the right first now: the buttons of a record's page (Edit, Archive, Restore, every move, Void, Merge duplicate); Archive also asks the stage, as the moves did; the menu and the tiles of the first page ask all that the figures of a list rest on ("Stock by item"), by the same list of reads the page itself goes by. It only takes offers away; the press and the address answer as before.
4. **(F) The true reason.** Closing or reopening with "Books closed through now" empty or wrong, the first day of the books, and "Put account" on a number that is taken: which box, and the day that belongs there for who may read it. A press the stage does not allow says "“Archive” cannot be done while this is “Ready”", no longer "changed meanwhile"; three refusals of the engine that had a sentence of their own now show it. Looked through: the 118 codes that said it. Five compare what a person types (these, the total of a deposit, the outstanding items of a bank account, the missing documents at a close) and have words of their own now; the others compare what a review or the page filled in.
5. **(G) No codes.** The yes to a step without a review of its own shows the record's lines (a journal: accounts, debit, credit) and no capability; the fill names its records and writes amounts as elsewhere; a text that a form offers as a choice reads as the words of that choice on every page (a posting role), unless its own words begin with it ("CAD · Canadian dollar" stays CAD, in files too); a button's window lost its line "Operation … Record …". One test reads every page it reaches (103 in the last run) of the made-up company. "Technical details" and "Diagnostics" are folded and stay.
6. **The six ready-made steps.** The person's own part is small; the wait is the staff worker proving the new version before it goes live: every scenario one after another, then each trial record archived (47 to 83 s of steps of 80 to 130 s here, beside other runs). PUBLISH-SPEED-2-DESIGN measured the same and PUBLISH-SPEED-3 took what was plain. What is left is one release for several steps (PUBLISH-SET-1): a choice of how the starter is offered, so nothing is built and no limit raised.

## Decisions
- No expected-red control is added: no protection is. In D whatever the new lines answer is asked again by the older checks (own company, own kind, allowed kind), whose eight controls moved with their two functions from 0375 to 0393: BILL-ACCOUNT-1 four, CREDIT-LINE-ACCOUNT-1 three, CREDIT-PART-1 one.
- Whoever may write lines but not the record keeps "Edit". Where the company of a page is not known the offer stays and the press answers.
- The journeys that chose a line by its old name look for the new one (`lineOf`); no check of theirs changed. FORTY-AGAIN-1's own files do so at its join: `forty-again-making.ts`, "origin" and "finished line", and its two "TODAY WRONG" turn round.

- Existing checks changed on purpose, in `surface-data-binding.test.ts`: the yes page must NOT name its capability (it asked for the name); the menu now also asks the figure rights of the lists it offers, so one more right is named there and each ask must still be for the one company. Goldens written again: Archive gone past the stage that allows it, and the yes page of a shipment.
- A question of the page to the read gateway must also stand in `serving-gateways.ts`, or the live release never hears it; a unit test now holds this for every method.

## Gates (in this sandbox, PostgreSQL 16)
- Types: both projects, exit 0. ESLint and Prettier clean on all changed files. `regen-shared --check` current.
- Unit: UNITLINE
- `small-cures.test.ts` 7, `surface-runtime-contract` 94, `surface-data-binding` 174, architecture (6 files) 67; 0 failed.
- Clicks and PostgreSQL, 0 failed: small-cures-clicks 8, closed-words-menu 7, owner-clicks-purchase 1, totals-kept 1, starter-complete-trading 1, merge-records 15 (these on the final code). Before the last small edit of the page code: starter-install 1, line-host-clicks 1, line-accounts 13, line-accounts-credited 1, line-accounts-credit-months 12, credit-line-accounts 1, owner-clicks-part-purchase 1, ledger-close 23, bank-reconciliation 30, first-page 11, supplier-credit-clicks 1, owner-clicks-merge-part 1, owner-clicks-part-for-record 1, owner-clicks-put-back 1, three-in-one-goods-back 1, three-in-one-money-out 1.
- Expected red: validate OK (8538 entries); the 8 moved controls and BOM-5's c8 and c9 (their text moved) all went red and were restored, 10 of 10.
- small-cures-clicks failed once with a page read over 15 s while five heavy jobs shared four cores; alone it is green.

## Not verified
- Hosted CI, the browser specs in `apps/web/test/browser`, and the snapshot by a full replay in Docker. `repository-hygiene` has one red here, the matrix lock, which needs Docker.
- `company-rule.test.ts` case 2 is red here AND on the base 462244ce2 with the same case: not from this packet, not cured.
- FORTY-AGAIN-1's journeys together with this branch.

## Test it yourself
1. Buying, a purchase order with two lines of the same kind of item: receive one. The choice says "Line 1 · …", "Line 2 · …".
2. A supplier bill, a line with only an account: save and post. It books to that account. With an account that cannot stand on a bill, the refusal names the line.
3. Sign in as somebody who may not see stock: "Stock by item" is not in the menu. Open an arrival that is Ready: no "Archive".
4. Close the books again with "Books closed through now" empty: it says which box and which day.
5. A journal, "Post": the yes shows the accounts, debit and credit.
By machine: `node --import tsx --test test/postgres/small-cures-clicks.test.ts` (4 minutes, needs PostgreSQL as in CI).

## Filed
- `company-rule.test.ts` case 2: the digest of the assistant's targets differs from its pin, by the same value on the base. Cause not looked for.
- The page of steps that wait for an approval in a workflow shows an operation's ID and its input as it is kept; SOURCES-MORE-1 works on that page.
- One of two records with nothing at all that differs still reads as the other.
