Verdict: ACCEPT
f377adb4721eef927eee68094ec8113978f7e1a7
# LINK-DAYS-1: code review (Critical). Read only; nothing was run. Base 28e63b0b0. The design review with D1 to D5 is the earlier commit of this branch.

## Blocking defects
None found.

## What was checked and holds (by reading)
- Longer than 24 hours only for "decide": form/assistant builder, apply step, compiler, insert trigger `contact_grant_days` (asks the released design), table check. Sign and upload links are refused by the check itself, a read link by the trigger.
- Never above 336 elapsed hours: the token's end must equal the stored end, the stored end is checked against issue time, and nothing in the product moves it. Sending again makes a new link and ends the earlier one.
- Single redemption: the unique index still covers every link of up to 24 hours; `of_days` is set by the trigger from the link, never by the caller. For links of days the contact account row, locked in `contact_live_grant`, puts two openings in order; the second ends the first page.
- Reopening goes through the unchanged `contact_redeem`: same person, passkey, company, tenant, issuer, end and release. Answered, withdrawn, overtaken, ended: refused at the prompt and again at the redemption.
- One answer, and only to the version shown: `contact_decide` (0264) is untouched and asks revision, lines, state and earlier answers again under lock. The passkey of the day is asked when the answer is offered AND when it is taken (the trigger is also on UPDATE), so a page read at 23:55 cannot answer at 00:01.
- `contact_task`: every guard of 0116 is there, in order; only `link` is added after them. `staff_part_waits`: 0293's text plus one clause, nothing lost. A single `declareCustomerLink` is never opened (0289); a set with days waits in SQL and in the worker.
- New functions: search path set, PUBLIC revoked, only two granted. The list asks `can_issue` for each record in the company given. Nothing is sent by itself.
- Re-pointed controls (x14-one-redemption, x14-task-address, batch-268-price-kind-open-in-sql) keep their mutation.

## Not blocking, but do these before the join
1. A claim about rights has no test and no control. The record says the list "asks for each record whether this person may send that link". Delete the `can_issue` clause from `contact_links_ended` and every test stays green, while a person without the right would read record and customer names. Same for a person of another company. The code is right today; the brief asks a control for each claim about rights.
2. "The company's time zone" (D2, D5) is not proven. If `contact_zone` always returned UTC, every test would pass: the page test accepts any text in the brackets and the midnight tests jump 23.5 hours or more. Add a company with a declared zone, one answer just before and one just after its midnight, and the zone name on the page. Add a control.
3. Two moments of the day turn the PostgreSQL test red. The journey opens the page at now + 12.5 days, then moves 23.5 hours and expects a later date: false when the opening falls in the first half hour of a day in the zone used (a run between 12:00 and 12:30 there). The `now + 23.9 hours` step fails in the first six minutes after midnight. Set the clock to a fixed hour.

## Smaller points
4. A company that never chose days also reads the new sentence at every change, with "a link that was open for days then stands under Links to send again", a list it does not have. D3 asks for the count; say the second sentence only when a link of days is among them. The record's "company B: same bytes" covers the rendered change, not this line.
5. A link of up to 24 hours is not wholly unchanged: its customer now also reads "This has changed ...", its receipt call answers 409 instead of 403, and pressing the used invitation on the same device returns to the open page. No harm seen; the record should say it.
6. "This has changed ... A new link follows from the person who sent it": the check includes the company's own record. Correct the company's details on day 3 and every open link of that company reads as changed although no estimate did, and nobody in the office is told. It is refused safely, and the rule is older, but 14 days makes it likely. Name it in the approver's words and in Follow-ups.
7. The approver's words say what the customer can do, not plainly what the company risks: the amount can be accepted as it stands on the last day, and whoever holds the customer's unlocked device can answer until midnight while a page is open. The record says the second; the approver does not read it.
8. "A newer link for the same record ends the earlier one" is true only for the same link and person. With two answer links on one record (two contacts), both stay open; the first answer wins.
9. "The list then shows Links to send again" is not true after a Roll back to a design without the link, nor when the list shows more than one company.
10. A stolen invitation shows a prompt "and nothing else": it also lets its holder use up the eight completions in 15 minutes counted per link, and so keep the customer out while he goes on. Old behaviour, now for 14 days. Say it in the record.
11. A prompt still starts for a link of days that is dead for another reason (passkey recovered, contact changed on the record, sender without the right). It is refused afterwards. The record does not claim otherwise.
12. A try on an ended link of days leaves no `refuse` event any more, since no prompt starts.
13. The list page takes share locks on each listed record and its lines (`document_generated_allowed(..., true)`), so it waits for a person saving a line and makes them wait. It also reads all links ever sent for the type at every view, without an index for it. Line writers take the same share lock on the header, so I saw no deadlock there.
14. `open_customer_link_count` returns 0, so nothing is said, if the observed time is unknown (clock set back). "A count that cannot be read is said" is not true for that case. It also asks no membership, unlike `contact_open_link_count` (0140); only a number leaves.
15. `link-days-old-amount`: the first kill expects "Timeout", which any slow page gives. Its second kill is genuine.

## Join notes
- 0294 becomes 0307; three control manifests name the file (BATCH-268, LINK-DAYS-1, X14-CUSTOMER-LINKS-S1). Any other lane that replaces `staff_part_waits` or `onNoForm` must be merged clause by clause: the last whole replacement wins.
- Reader 219, shard postgres-356, CLASSIFIED 2008, snapshot, pins and pair list will clash with the other rows.

## Not verified
- No test, control or gate was run. The shard moves in ci.yml, the pair list numbers and the snapshot were not recounted. Answer time was not measured (the record says so).
