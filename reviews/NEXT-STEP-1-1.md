Verdict: ACCEPT
4c4437b44ab71d6da181c29017a927f6c48eaf0b

Read by git only, against 67912e75b1. Nothing was run: no test, control or browser. There was no design read; it was read against its order (`handoff-NEXT-STEP-1`).

## Musts
None.

## What was looked at
- **RULE ZERO holds.** The model, the form, the page and the guess name no type, button or trade. The choice is part of `addPresentationRevision`, which any company has. The tests use rounds and papers; the starter uses the same choice as data.
- **No right comes with it.** A named button is drawn only if the page already offers it to this person (`recordCommands`, the offered tasks and pop-ups), and not while a rule hides or greys it out. A list's button asks `tickRun.own`, which checks the right, the company and the record. Its form is the list's own press, so review and confirmation stay, and the real sign-in puts its token in that form.
- **What was made.** `madeByPressRead` reads receipts inside the tenant's row rules and by the person who pressed. IDs only. The record is then read under that person's own right; who may not open it is shown no way to it. Several made, a step run elsewhere, or a repeated press: no way is shown, nothing is done twice.
- **Money.** "Take payment" makes a draft of the open balance, in the invoice's currency and for its customer, only while the invoice is open or settled in part. It issues and applies nothing. See should 1.
- **Nothing said, nothing changed.** Without the two new keys the revision, design and reader number are as before. The guess changes for everybody, as ordered.
- **Live design.** A button or stage that went is passed over, and a stage whose every button went is worked out again, never turned into "nothing comes next". Upgrade names what is missing.
- **The opening** (427acd92ed) takes one line off the closed parts in `staff-review-kinds.ts`. That line was added in this branch and never reached the database's list, so no migration is missing. The kind still waits for the installer. In a set, the database asks that every member is opened.
- **Migration, function, login, right, table:** none in the diff, as the record says.
- **ci.yml** is only the shards dealt anew: both versions hold the same lines in another order.

## Shoulds
1. **"Take payment" stays marked after it was pressed.** With `repeat: 'eachPress'`, the invoice offers a second draft of the whole balance while the first still waits to be issued. Two people can each make one. Say on the invoice, or in the review, that a draft payment for it is waiting, or let the next step pass over the button then. The record's limits say this of taking stock, not of payments.
2. **"Go to what it made" also goes to what was only changed.** For an engine's act `made` means "made, or changed" (`step-engines.ts`): changing a link and merging records name a record that was there. In `madePage` any step that reads back another type counts, also a mere move of a linked record; the page then says "Open ..." of something nobody made. Count only records that were created, and never the record the button stood on.
3. **An engine's own sentence is lost on the way.** `submitStepButton` goes on without looking at `answer.says`, but the record promises that what a press has to tell is read first. Carry the sentence to the next page, or stay where it says more than what was made.
4. **The set's rule is wider than its sentence.** `NextStepMember` says a set holds "only what comes next", yet lets through `purpose`, `icon`, `place` and `onForm` of buttons, and a look without any next step. Refuse those too.
5. **The receipt is looked up without its action**, and the key's index has the action before the key, so the search runs over all receipts of the company. `step-draft.ts` does the same, but this one now follows every such press that does not name its records. Give the possible actions as well.
6. **Nobody clicked "Pay" or "Take payment"** in the starter (the record says so). One test through to a booked payment would prove the two buttons customers meet first.
7. **No control covers the choice itself**: none turns red if `recordNextStep` ignores what the company named, or if `listNextButtons` leaves out the right. The click tests cover the first; nothing shown covers a person without the right.

## For the join
- Surface reader 426 is provisional: the joiner deals the number. 425 is taken on this base.
- The shards in `ci.yml` and `package.json` are derived: make them again, do not merge them.
- The record says `staff-review-kinds` has one red of the base. Not checked here.

## The owner's list
- What opens: whoever may change how a page is shown can say which button comes next at each stage, and that a person goes on to what a button made, once the installer names that kind.
- The worst it could do: the page marks an unhelpful button, or leads to a record that was only changed. Nobody gets a right, and each press is reviewed and confirmed as before.
- Good to know: "Take payment" can be pressed twice and then leaves two drafts; a person has to issue each.
