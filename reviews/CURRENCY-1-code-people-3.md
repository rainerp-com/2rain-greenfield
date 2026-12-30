Verdict: REVISE
f8d94a7a68101fa23848188918173cb03ebe3c61

Third read, the half of what people see, press and may do: only 00b762e792..f8d94a7a68. By git only. **Nothing was run by this reader**; that a test is green is the record's word. One must, small to cure. All six earlier shoulds are cured by their cause.

## Musts
**1. Who may do the bank's work but may post no journal can no longer book a bank fee, interest, a deposit or a small difference: in no currency, and in no company, also one that has only CAD.**
- *Place:* `platform.currency_worth_read` (0416), asked by `company-act-step.ts` (`worthAtHome` for every line and deposit) and by `differenceAtHome` in `match-steps.ts` (every difference that is not 0).
- *Why:* the function lets pass who may post a journal, or who holds `o->>'permissionId'` on `coalesce(item entity, 'northstar.ledger:capability.bank')`. For the bank's operations `permissionId` is the app's own right (`northstar.app:permission.bookkeeping_bank_reconcile`, `..._bank_deposit`), and that one is granted on `northstar.app:entity.legal_entity`. The right on `capability.bank` has another name (`northstar.ledger:permission.bank_reconcile`). So the pair never exists, and the second way in opens for no act of the bank; it works only for an old bill. The right is asked before it is known whether the money is another currency at all, and both callers ask for CAD too.
- *Example:* a clerk whose role names only "Reconcile bank statements, including posting bank fees and interest of any amount" posts a fee of CAD 12.50. Before this round: booked. Now: "you do not have the right". The same for a deposit by who holds only that right, and for a match with a difference of CAD 1.50, also by who matches with the tick "May book the month's due costs and prepare the bank".
- *And the owner is told the opposite:* the record says the function "now also" answers "whoever may press that very operation there (a line of the bank, a deposit, an old bill)".
- *Why no test saw it:* the presses are made by somebody who holds every right, and the two new cases (and the control `currency-worth-asks-the-operation`) only prove a refusal, which also holds when nobody at all is let in.
- *Cure:* ask the very right the act asks when it books: the pair in `platform.capability_engine_grants` of the operation's capability (as `bank_apply_head` does), and for `bank_match` also `role_press_held('prepareMonth', company, operation, NULL)`. For an old bill the item's own type stays. Do not cure it by leaving out the right.
- *Test:* through the page, a role with only the bank's right (and one with only the deposit's, and one with only the tick): a fee, a deposit and a match with a difference, in CAD in a company without other currencies, and in USD with its sentence; the same person without the right, or with it in another company only, is refused. A control that puts the present pair back must turn the first red.

## My open points
| Point | Cured | Where, and what proves it |
|---|---|---|
| 1. A posting rule on the page of one record was not bound | yes | the sentence goes along with the yes (`ruleWorthSeen`) from page, board, ticked rows, Task, button, row of a file and assistant; compared after the entry is written, in its transaction. `currency-said`: 1.35 read, 1.25 typed, nothing booked, the new figure said; the same under a tick, on a board, through the assistant. Past a page: refused. A control |
| 2. Compare once more where the bank books | yes | `book` in `match-steps.ts`, `write` in `own-money-journal.ts`, "Move money". A rate typed between the last look and the booking books nothing. Two controls |
| 3. A small difference in USD | yes | "USD 2.00 at 1.28 ...: CAD 2.56", also with entries alone, and bound. But see the must |
| 4. "This journal is in CAD" | yes | only where a rate is said; else as before. `currency-marks` |
| 5. The owner's list | yes | both sentences are whole; one new sentence is not true, see the must |
| 6. The assistant and a use of a payment | yes | sends the person to the payment's page. `currency-settle`; nothing is booked |

## What was asked besides
- **Read is booked:** fee, interest, deposit and an old bill said nothing before; now they say rate and home amount and are bound (`pressAtWorth`), each with a rate changed in between. An automation is the one way nobody reads; it takes the rate of the day, as decided.
- **Who may not see the amount** of a rule reads the rate alone, also in the refusal. No sum, count or refusal that tells more was found.
- **Who types a rate:** unchanged. A named right, in no role's "all"; not the assistant, not an automation.
- **Closed in the real sign-in.** *Program:* `STAFF_PARTS_CLOSED` names `engineAction`, `tickedRows`, `byItself`, `bankMatched`, the source of a report, conditions, placed parts; `STAFF_KINDS_AFTER_OWN_REVIEW` names `declareEnginePart` and `declareMatching`. *Database:* `staff_member_closed_part` (0415) names the same parts. `declareEnginePart` is not named there: alone and in a set it is refused because it stands on no open list and is no member of a ready form (0277, 0289, 0348). `onNoForm` and `staff_part_waits` name nothing of this part and need not. This round adds no kind and no field to Customize.
- **Rule Zero:** nothing knows a page, a bank, a type or one currency. **Tests:** none was made weaker; every changed line is an addition or a helper moved. Five of the six new controls are red for their own reason; the sixth proves half (the must).
- **The words** are plain: "What this is worth in the currency of the books changed since you read it, so nothing was booked. It is now: ..."

## Shoulds
1. **A workflow that proposes a posting step on a USD record** can never get its yes: `workflow-answers.ts` presses without `ruleWorthSeen`, so its page shows "nobody read its rate ... Open the record, press the step there". Safe and said, but the proposal stays open for good. *Cure:* show the sentence there and send it along (the act is rehearsed there already), or refuse such a proposal when it is drafted. Name it in the record's table.
2. **A fee whose reading fails is booked unread.** `bankLinePostTaskInputReview` answers nothing when `bank_match_review` cannot be read (every error is swallowed), and the page then offers a yes without a rate. *Cure:* where the line cannot be read, say "The statement line could not be read. Try again.", as the match does.
3. **The page of a matched line shows two currencies now**, but "A payment of 1000.00", "The difference of 2.00", "Matched" and "Left after it" carry no currency; only the line's own amount above says USD. Put the code on them where the line is not in the money of the books.
4. **Still not bound:** the gain or loss of a single use if somebody pays a part in between. Told by the record; compare it like the others when a round comes by.

## For the joiner
Base packet/BATCH-295 at 661580339f; 294 (e57bcda86d) is in it.
- **Cure the must first.** Every company of the batch meets it, not only one with a second currency.
- **Migrations:** 295 goes to 0437 and has the bank's as 0426 to 0429; the bank's copies here (0412 to 0415) fall away, 0416 to 0420 come after 0437.
- **Written there since, so state each once with both sides:** `ledger_source_lines` (0417 there with `marks`; here five home columns, `currency.exchangeVoid`, one grant); `ledger_entry_planned` (0428); `bank_match_undo`, `bank_receipt_void_guard`, `bank_undone_pairs`, `bank_apply_deposit_void`, `bank_source_not_matched` (0427). `staff_member_closed_part` (0432 there) names everything 0415 here names: keep that one. `staff_part_waits` stands at 0416 there; nothing here touches it.
- **`company-act-step.ts` conflicts:** the reviews are the sum: `bankLinePostTaskInputReview` and `currencyTaskInputReview` from here, `bankDiscardTaskInputReview` from there. Without the first a USD fee is booked unread and nothing turns red by itself. What a close waits for (`readyBefore`) and the comparison of the rate (`pressAtWorth`) both have to hold for one press.
- **By text also:** `match-steps.ts`, `money-move-step.ts`, `serving-gateways.ts`, `surface-runtime.ts`, `surface-composition.ts`, `session.ts`, `step-button.ts`. Afterwards look for every place that sends `ruleWorthSeen` (page, board, ticked rows, Task, moves by button and row, assistant).
- **Whoever opens a new way to press a step** asks `previewRuleWorth` and sends the sentence along, or the step is refused in another currency. **Whoever books an amount of a day** uses `pressAtWorth` or `requireWorthRead` inside the transaction. `currency_worth_read` has five arguments; `currency_source_papers` six.
- **`general-block` is red:** the names `currency_account`, `_exchange`, `_exchange_void`, `_month_end`, `_rate`, `_setup` are the ledger's own operations, as the bank's are: into `externalNames` with that reason. `party_name` in `match-papers.ts` is the bank's; answer it there.
- **From the reads before, still true:** use of a payment asks `reviewUse` first (PAY-ONLINE-1, CARD-1); `open_item_post_account_plan` with TAX-BOXES-1, one currency to a box; `ledger_together_goods` (TOGETHER-1) reads the home amount; a journal from code takes its digest from `ledger_manual_review`; new readers go into `books-readers.test.ts`, new reasons on `currency_may_enter`; pack `ci.yml`.
- **Worth one walk at the join** (the record says they were not walked): several USD papers on one line, and a supplier's USD bill from a line.
