Verdict: ACCEPT
f5607e79a5af95a7df2bf861cbaeb25dd906933b
Second read of RULE-ACCOUNT-1: the cure since 4e5ebd81bf, not the merges. By git only; nothing was run, so every line here is READ and not RUN.

For the owner: a company's own rule books on the account a bill would use, and never guesses between two. A rule that stood in a design before this stays still until somebody switches it on, and then never books an earlier day. Before the yes on the page of a record, the person reads the day, the accounts and the amounts. The button "Say which account is used" stays closed in the real sign-in. Two things under "Before the button is opened" have to be settled before you say yes to it.

## Musts
None.

## The musts of the first read
1. **Currencies: cured.** `ledger_account_name_problem` refuses an account for a currency it does not take, in the review and again in the act. "Used until now" tells what each currency finds today (`ledger_account_for` itself is asked), also the only one that is set aside. The three cases are in `rule-account-takes`, the review and then the act.
2. **What is owed is split: cured for the case that was pressed.** Another account of the kind that holds a balance or an unsettled paper in that currency makes the name refused, with its amount, in the review and in the act. The act asks behind the row of the account map that it locks. What is left of it is below.

Both shoulds are done: a named account that is switched off is named in the refusal, and the page of a rule says where its lines go. So is the point about rules of before (`switchedOn`, `posting_rule_awake`).

## What was asked
- **An entry that does not balance, or in the wrong account, currency, period or company:** no way found. Only the place where `posting_rule_step` finds the account changed; the balance, the currency, the closed days, the first day and the kind of the account are refused by the same writer as before. Both lookups ask for tenant, environment and company.
- **Named, renamed, taken away:** old entries hold the account itself and are taken back on it. A new name for an account between the reading and the press refuses the press, and it is read again. Switched off: refused, never another one by itself while it is the named one.
- **Who may name one:** who may set up the books of that company; asked by the reading and by the act. The part is in `PARTS_AFTER_OWN_REVIEW`, so closed.
- **Does a person see it before:** yes on the page of a record, on a board, in a button and in a plan of the assistant, and the yes holds only for the sentence that was read: it is compared with the lines of the entry just written. In the money of the books, a job over many records, and a step on a record that the same plan has just made, book without anybody having read the accounts. In another currency they stay back, as before.
- **BOOKS-WORDS-1 in `posting-rule-step.ts`:** both hold. The first day is still asked before the step, its words still go before every other refusal except a stale page, and the reading before the yes now says the same words.
- **`ci.yml`:** 1,808 changed lines, and the same 909 shards as before in another order over the four jobs. Nothing was lost.

## Before the button is opened (shoulds; nobody can meet them in the real sign-in today)
1. **When both accounts hold something, the review is silent.** `ledger_account_name_problem` lets an account through as soon as it holds anything itself in that currency. Example: 2000 owes 40.00 and 2010 owes 7.00; 2010 is named; the bill of 40.00 is paid on 2010, 2000 keeps 40.00. Either name splits something here, so do not refuse: let the review say which other account holds how much, and that its papers should be settled first while that one is named. Test: this case.
2. **A payment taken back after the change splits without the button.** Bill 40.00 on 2000, paid; 2010 is named, which is right, for nothing is open. The payment is taken back: 2000 owes 40.00 again, as it should. Paid again, it goes to 2010, and 2000 keeps 40.00 for good. The way out is to name 2000 again first, and nobody is told. The lasting cure is that a payment goes to the account its paper stands on; that is the same fault as switching 2000 off, which the record files for the base. One piece of its own cures both.
3. Until then three sentences say too much: the claim of the control `rule-account-splits-a-debt` ("No account is named that takes over the payments ..."), the remark "The one that holds the balance can always be named" in 0512, and the title of 688d0346b7 in the record, if it is taken over there ("never splits a debt").

## Shoulds for the join
- The record says STOP and its first half is of before the cure. It is rewritten before the whole run. The paragraph for the owner should say what the cure brought: a rule of before stays still, and a name that would split a debt or leave a currency without an account is refused.
- The gates that the record lists as not run are still owed, the control reds above all: the nine of this packet, the three older ones that point into 0512, and `b301-row-worth-unsaid`. This read takes the place of none of them.
- 0512 puts its words into three functions by finding the old text, and stops when it is not there. That is safe. But whoever joins a file that states `open_item_post_account_plan`, `posting_rule_step`, `ledger_apply_map_put` or `posting_rule_worth_read` whole again AFTER it loses these lines without a sound. At 955b5576ec nobody does. Look once more when the number moves.

## The owner's list, from the migration
- One function the application may call, and it only reads: `ledger_account_name_read`, for who may set up the books of that company. **The record leaves out that it also tells, when a name is refused, how much another account still holds and how many of its papers are open.** Say so.
- One table that no login reads or writes: `posting_rule_switches`, since when a rule of before books. One trigger on the release that is live, which fills it; the record does not name it.
- `posting_rule_worth_read` was there already, under the right of the step. It now tells whoever may take the step the number and name of the accounts, also in the money of the books; amounts only to who may see them.
- No new right, no new login.
