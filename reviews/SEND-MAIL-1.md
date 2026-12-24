Verdict: ACCEPT
054b45217c8bef9260fdd89a5fd5331385d72df2

Code review, round 3: only `872071dde..054b45217` (code final is `64bfcd11a`; after it only the record changed), against the one repair left open. By reading; nothing was run. The earlier rounds are in this branch's history.

## The repair
**Closed.** The yes now also binds how many earlier emails went or may have gone (`handing`, `sent`, `unknown`). It is compared on the review page, in `document_email_apply` behind the document's lock, and once more at the handing over (`earlierWent`).
By hand, a quote: Ann's email 1 is not signed. Bob's review: `earlier` 1, `earlierGone` 0, and the page says an earlier one waits for a passkey and his yes replaces it. Ann signs; her mail is sent or unknown: gone = 1. Bob's yes: 1 <> 0, refused with `openItem.emailEarlier`, no second row. He reads again, is told, and may then decide.
Both pages name an earlier email that was sent, may have gone or waits for a passkey. A reminder refused because an earlier one is unknown says so.

## Did it open anything new? No.
- **Twice:** an email never counts itself, because it has no event before its own handing over. Two emails of one document are handed over behind the same document lock, so the second sees the first. A late "sent" after unknown leaves the count as it was, and the person had been told it may have gone. A late "not sent" lowers it, which refuses an open page or changes nothing at the handing over.
- **Without a yes:** no new way into the outbox or the queue; the new functions only read and have no EXECUTE for a login.
- **An address nobody read:** address, subject, words and their digest are untouched. The new notice shows an earlier address only to somebody who may see the customer.
- One more reason to stop, none to send. A next chosen reminder day after an unknown one is still allowed, with the notice.

## Tests and control
Sent, unknown and the handing over are each tested. The new control removes exactly the comparison, and its kill is the right one. The kill taken out of `one reminder for each day` belonged to another protection, which keeps its own control.

## Condition before the join, no code
`@@GATES@@` and `@@CONTROLS@@` still stand in the packet record ("results still running"). Real results have to replace them, and every control has to be red for its named reason. If one is not, this verdict does not cover the repair.

Join notes: migration 0272 and reader 203 are provisional; `CLASSIFIED` is now 1830; the others are as in round 1. Open for the owner: which mail service, and several reminders on one yes.
