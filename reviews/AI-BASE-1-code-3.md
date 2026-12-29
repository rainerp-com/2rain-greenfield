Verdict: REVISE
555236cce43354b0ca2de5217e8dde8b915b232b

Third read, 29 December 2026: the change 056a7c1d44..555236cce4 alone. Read with git; nothing was run.
The code of F1 and F2 is right and needs no change. One sentence on the form is not true, and I proposed it in that sense myself.

## The one fault: the sentence on the form (`ai-limits-action.ts` 166)
"A step that posts nothing, moves no stock and has no amount set for its approval, such as placing an order, is 'Adding and changing records'."
Not true for "Close order", "Reopen order" and "Cancel order" on a purchase order that is placed: they post nothing, move no stock and name no
amount, but they are tier `o1`, so they are "Money, stock and postings". ("Cancel order" on a draft is a change; two steps, one name.)
What happens: an owner reads the sentence and sets "Asks first, Adding and changing records, Purchase order". The AI cancels a placed order
and nobody is asked. The sentence also says nothing of confirming a sales order, which is money, while placing a purchase order is a change.
Cure, words only, the kinds stay as they are. For example: "Not every step of an order is 'Money, stock and postings': one that only changes
its stage, such as placing a purchase order, can be 'Adding and changing records'. 'Everything it does' covers every step."
Change the expected words in `ai-limits-button` with it. It needs no round of its own: I check it with part 2.

## F1, a step that posts: cured
- The added kind is read from the declaration: an amount named for the approval (also when it is empty or cannot be read), or the post or
  reverse step of a posting rule. It is asked by the same function that the write itself uses; a type has one rule at most, so none is missed.
  Also for a step that an operation carries out as one of its moves, and for the moves of a record that is opened beside.
- It goes through `kindsOf`: the plan, the check right before the deed, what is written down and the sum all have it, in a kept chat and with
  an AI employee.
- An AI employee set to "changes: ask, money: run" is still asked: its settings read `confirmationClassOf`, which did not change. By reading;
  no test names this case.
- One limit counts a deed once: a deed is taken or not for each limit, also when two of its kinds match. A limit on changes holds as before.
- Red without the cure, by reading: "never, money" on a step with a posting rule (it would run); 5,000.01 on a move that names an amount
  (nobody would be asked); "never" where the amount is empty.

## F2, the card: cured
Another currency, an earlier deed that is not known, and this one not known each have a true sentence; several currencies in one plan are
each named. The old words stand only where the amount of this plan is not known. The unit test has all of them and is red without the cure.

## Nothing new broken
Nothing in the database changed. The amount for an approval is now read on operations of tier `o1` too; an issue keeps the amount of its own review.
The record says that an order and its invoice in one chat both count.

Not read: part 2, which is not built yet. That the tests are green is the lane's word.
