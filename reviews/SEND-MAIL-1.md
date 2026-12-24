Verdict: REVISE
872071dde7ac56d7e367105222518fa2dd28926a

Code review, round 2: only `980500e0c..872071dde`, against round 1 and the ruling. By reading; nothing was run. `M` = db/migrations/0272_document_emails.sql.
The three blockers of round 1 are repaired. The question asked of this round has one gap left, and it is small.

## Can an email with an unknown outcome go out twice?
**By itself: no.** Event 1 stays and exists once; the next step writes `unknown`, puts the queue at `infinity` and returns no message. An error inside a step undoes that step with its "handing over", and the sender was not called; an error after it finds event 1 and can only end as unknown. An answer that cannot be written leaves it unknown. A late answer writes the outcome, never a new mail.
**As a reminder: no.** Unknown uses up its day; the list does not offer it and M refuses it. On the next chosen day it is a new reminder, and both pages say "An earlier email of this document may have gone".
**By the ordinary "Send by email": the person is told, except in this case.**

## Must be repaired
**A second yes on a page read before the first email went (where people sign in).**
An email that waits for its passkey is not in the queue, so a second person may open the review; that page says nothing about it. The yes then binds only HOW MANY emails there were (`earlier`), not what became of them.
Example, a quote: Ann says yes (email 1, not signed). Bob opens the review: `earlier` = 1, no notice. Ann signs, the worker hands it over and dies: unknown. Bob presses "Yes, send it" on his open page: the count is still 1, nothing is waiting, no send is recorded, so M accepts email 2. He signs it (the terms he signs do not name email 1 either) and the customer may get the quote twice. Nobody told Bob. For a quote or a statement the same happens when email 1 was plainly `sent`, because those have no "marked as sent" row; an invoice is saved by `standingSend` only when it was `sent`, not when it is unknown. One person with two tabs can do it too. This hole was there in round 1 and I missed it.
Repair: let the yes also bind how many earlier emails went or may have gone (last event `handing`, `sent` or `unknown`), compare it in `document_email_apply` behind the document's lock, and refuse with the existing `openItem.emailEarlier`. On both pages also say that an earlier one waits for a passkey (this yes replaces it) and, for a document without a "sent" row, that an earlier one was sent. Test: two reviews open in signed-in mode, first signed and lost, second yes refused; the same with `sent` on a quote. One control.

## Round 1, looked at again
- **B1 repaired.** Counts only handing, sent, unknown, waiting or still signable. Stopped, refused and not signed in time come back with the true reason on the list. The signature is now taken behind the document's lock and checks again that it was not replaced; that also closes a race between two yeses.
- **B2 repaired.** Same exclusion as "Mark as sent"; tests on draft, issued, voided, quote, customer and account page.
- **B3 repaired.** Any yes whose starting words name `{owed}` binds the amount, M refuses one that leaves it out, and the handing over compares it. 500.00 approved, 500.00 paid: `amountChanged`, nothing goes. A plain invoice email still goes after a payment.
- **Small points repaired:** no total, only what this person may read; an error puts one message off five minutes and logs a code only; a test holds the one sender; the comment at the top of M is true.
- The three new controls are genuine, each kill is the right one, and each mutated text I counted in M stands there once.

## Open, no code
- `@@GATES@@` and `@@CONTROLS@@` still stand in the packet record. The ruling asked for real results; they have to be there before the join.
- Smaller: a reminder refused because an earlier one is unknown says "paid, reminded or changed". Say that it may have gone, and that "Send by email" on the document is the way to decide.

Join notes as in round 1 (`CLASSIFIED` is now 1829; the last tree I read has reader 203 and migration 0272).
