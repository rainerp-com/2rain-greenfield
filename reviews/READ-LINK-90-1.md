Verdict: ACCEPT
169f1957d95afd7a43b7355174c289e005862588

Independent design read of READ-LINK-90-1. By reading only: nothing was run, no case below was reproduced. M = `db/migrations`. **The design is accepted with the eight rulings below. They bind before "code final"; R1 and R2 are holes if built as the record says.** The code review follows later.

## In short
The base is right: one end of reading, a second end for the answer, both written by the database, the answer refused where its proof is stored and where it is used, the bytes frozen, the passkey at every opening. The owner's sentence covers all of it. D3 stays as the lane kept it (R8).

## Rulings

**R1. The closed door: the row is in the wrong function.** The record closes the part in the real sign-in with a row in `staff_member_closed_part`. For customer links that function is not asked. `declareCustomerLink` is a member the ready forms may write in a set (M/0348:1313, `STAFF_FORM_KINDS` in staff-review-kinds.ts), and `staff_change_admitted` (M/0289:46) lets such a set through on `staff_form_set_member` alone. What holds a link of days today is the clause in `staff_part_waits`, `maximumLifetimeHours > 24` (last text M/0352:1815), and its twin `onNoForm` (staff-review-kinds.ts:437).
*Scenario:* a set with one link to look, 8 hours, readable for 90 days. 8 is not above 24, so nothing holds it, and a link of 90 days goes through the real sign-in that should be closed.
*Do:* one more clause for `readableDays` in `staff_part_waits`, stated again from 0352, and in `onNoForm`. The row in `staff_member_closed_part` may stand as well; it is not the wall. Test in SQL and in the worker: a set with 8 hours and 90 days waits; the same set without the 90 days is judged as before. A control for each of the two.

**R2. Lines no longer asked for: only for a link that is already sent, and only their rows.** `contact_version_allowed` is also asked when a link is SENT (M/0130:691 in `contact_staff_terms`, and :516 and M/0138:169 for a signature). There `g` is half filled and has no `grant_id`.
*Scenario:* a line of 40.00 was taken off the quote. The paper that still shows it may not go out by a new link today; with the check loosened in general it does, and for a signature too.
*Do:* loosen only when `g.grant_id` and `g.readable_days` both stand, never for a signature or files. Leave out only the ROWS of the record's own lines. Everything else is still asked: template and revision, header record, each query with its right, each field with its class and its `customer_disclose` right, `linkedNames`, worked figures, `leftOut`, the company. Tests: line removed, link still reads; the same paper cannot be sent anew; the right to show one LINE field to customers is taken away, nothing is read any more. Controls for the last two.

**R3. One order of what the page says, decided by the server, and nothing about today's record once the answer is closed.** `contact_task` (M/0295:146) asks `contact_version_stands`, which reads the record as it is now. And `contact_decision_open` returns true although the trigger stored no proof (M/0127:166); contact-http.ts `/read` then hands out both answers unless `asks` is set, so the buttons show and fail without a reason.
*Scenario:* 14 and 90 days, sent 1 June at 102.00. On 20 June the office works the quote over to 108.00 and sends nothing. On 25 June the old link would say "This has changed ... a new link follows": today's record, told to an outsider, long after his time to answer.
*Do:* the first that fits, and for 1 to 4 `contact_version_stands` is not called at all:
1. answered through this link: the answer and its day (and that a newer one was sent, if so);
2. this same version answered through another link: to the same person the answer and its day, to another person only "This has already been answered", never who or what;
3. overtaken: a newer one was sent to you, and its day;
4. time to answer over: "You could answer until ... Ask for a new one.";
5. only inside the time to answer: changed; then today's passkey, as now.
The two buttons and their proofs are given only when the record waits for this answer, none of 1 to 5 stands and the proof was really stored. In every other case the paper alone, with no buttons. Tests for each, by the page AND by calling `/decide` directly with a proof taken before the end; 20 June is refused by the server with the page of 14 June still open.

**R4. The two ends in the table itself.** The record names no check of the table; M/0295:5 allows 336 hours to any link with a paper.
*Do:* (a) `expires_at` above 336 hours only with `readable_days`, at most `readable_days` x 24 hours and 2160; above 24 hours never for files or a signature; `answers_until` never after `expires_at` nor beyond 336 hours from the sending. (b) Count `answers_until` back from `expires_at` (less the days between the two), not from `issued_at`: the sender reviewed a deadline some minutes before the link is written (contact-identity.ts `review`), and the day he reviewed must be the day that holds; with 14 and 14 the other way gives an answer that outlives its link. (c) The trigger may not touch `expires_at`: the token carries it and `contact_redeem` wants the same (M/0130:293). (d) Links already open when this goes live have none of the new columns: NULL means "as before", end of answer = end of link, a link of 14 days stays one of days, answered ones stay closed. Test with links written before the migration. (e) 8 hours to answer and 90 days to read is a link of days everywhere: `staysOpenForDays` looks at the hours alone (documents.ts:41) and is asked by compiler, page reader, approver's text and the list. (f) `readableDays` on files or a signature is refused by builder, apply, compiler and database.

**R5. The sender must read that the earlier paper stays open.** Today a newer link ends the earlier one. Now only its answer ends.
*Scenario:* Ann sends Maple Farm a quote with somebody else's price on it, 102.00, sees it, and sends the right one, 108.00. Until now the wrong one was gone at that moment. From now on it can be read until 30 August and nobody tells her.
*Do:* the review before sending says it: "The one sent on 1 June can still be read until 30 August. Withdraw it if it should not be read." It also gives both days of the new link: until when it can be answered, until when read. The list of open invitations (`contact_outstanding_grants`) shows for each the day it was sent and "can be answered until" or "only to read"; overtaken, answered and lapsed ones stand there and can be withdrawn. "Send again" with a predecessor ends that one wholly, as today.

**R6. "Links to send again" for 90 days: not on every list, and not a silent second chance.** `contactLinksEnded` runs whenever somebody opens the list of that record type (surface-runtime.ts:3220), for each link of the window asks the rights, and `contact_version_stands` takes share locks on the record and all its lines (M/0295:183). 14 days were bearable; 90 days and one publication make it every quote of three months at each opening of the list, waiting for whoever saves a line.
*Do:* on the list only a count that takes no lock and calls nothing per record beyond what the right needs; the rows on their own page, a limited number at a time; a link that was only to read is never judged by `contact_version_stands`. "Send a new link" is offered only when `contact_staff_terms` would take that paper (R2: unloosened), otherwise "make the document again".
*And:* a link sent again gives a full new time to answer. Sent 1 June with 14 days, change published 10 June, sent again 20 June: 102.00 can be accepted until 4 July, though it had lapsed on 15 June. That is the sender's right, but he thinks he restores the reading. The row says "The time to answer was over on 15 June; sending it again lets the customer answer until ...", and the review says the day. An answered one is either not listed or shows its answer when opened (R3, 2).

**R7. What ends it and what only stops it, in the approver's words.** 24 hours forgave what 90 days do not. The approver reads, beside the days: *ends for good:* withdrawn; a change published in Customize (also a roll back); a new passkey for that contact; the customer of the record changed (from 278 on). *Stops, and works again when undone within the 90 days:* the record or the contact put in the archive; the sender's account closed or his right to send taken away. And one risk: **whoever holds the passkey of that contact can read for up to 90 days, also after he has left the customer**; a new passkey or the archive ends that. *Scenario:* Bob leaves Maple Farm on 10 June, nobody tells the office; his phone opens the quote until 30 August. Existing rule, no new part to build; it has to be said. Test: archive and restore, new passkey, sender closed.

**R8. D3 is KEPT: a published change ends reading too.** The approver's sentence, the withdraw list, the counts of LINK-SET-LATER and of a merge all look only at links of the live release, and the disclosed fields are read from it. A link they do not see is one nobody can withdraw. The owner's sentence is not broken ("up to 90 days"), but he must be told plainly, in the report and on the Customize form beside the field: "A change you publish ends it earlier; you can send it again." The customer's page says "at the latest". Letting reading links live on is a piece of its own, if he asks.

## Checked and right
- Somebody who found or stole the link sees a passkey prompt and nothing else, for as long as it lives; the eight attempts in 15 minutes are counted per link as before. After the last day `contact_ceremony_of_days` stores no prompt and the answer is the invented address's.
- Every use asks the live link again (`contact_live_grant`, M/0130:266), also a page that is already open: withdrawn or past its last hour, the next press shows nothing. Page 24 hours, one at a time.
- Another contact now on the record: the old one's link is dead at the next press (`contact_recipient`, M/0130:229). Two companies: person, link and paper carry the company.
- The stored paper cannot be deleted or replaced: `document_versions` refuses it (M/0048:32), no login may delete the bytes (M/0044:89), and the link names the digest.
- `make_interval(hours=>...)`: a clock change moves nothing. Clock set back: refused.
- Overtaking and answering are in one order by the lock on the contact's account.
- Typed name: a test only is right; the passkey stays.

## Filed (no round)
- A prompt still starts for a link that is dead by another reason (new passkey, contact changed, archived) and is refused afterwards, as LINK-DAYS-1 said. The record should claim "like an invented address" only for withdrawn, past its time and older release. The account's generation could be compared in that trigger with one line.
- There is one signing key for invitations (contact-identity.ts:107): replacing it, or a restore, ends every link at once and no list shows them. Say it in the record.
- The sentence "N open links to customers end" will count three months of read-only links. Say how many still wait for an answer.
- A merge of two customers is refused while such a link is open (M/0257:40), now for up to 90 days; each must be withdrawn first.
- `contact_open_link_count` (M/0140) says a link stops with every changed link of the record, also when its time to answer is over and it only reads. Says too much, never too little.
- An existing link cannot be given the days; a new one with a new name is needed, as with LINK-DAYS-1.
- Name the staff who may withdraw only while the record is not archived: a link that merely stopped cannot be withdrawn then.

## Join notes
- **277:** last texts are in 0352: `staff_member_closed_part` and `staff_part_waits`; `contact_version_allowed` is 0349's (linked names). `contact_staff_terms` starts from 0130, the rest from 0295. The reader number must be above all of 277 and 278.
- **278:** its head already has a 0353 (`link_rests`), so this one is renumbered behind it. `contact_version_allowed` then starts from 278's text and keeps three things: 0349's `linkedNames`, `NOT contact_paper_ended(v)`, and R2. The last whole text wins without a conflict, so test all three at once: an undisclosed linked name refuses; a line removed still reads; the quote of 1 June goes from Maple Farm to Oak Hill on 20 June and Maple Farm's link is dead at the next press, also with its page open, and stays dead when the customer is changed back.
- **278:** `contact_change_stops` counts by `expires_at` and so counts reading links. Right: the change ends them.
