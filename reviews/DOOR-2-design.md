Verdict: REVISE
76c1495d3f958550a691d50ca3a1a042bf96e115

Design of slice 2 of the door: an app does small things alone and asks for the rest. The shape is right: closed unless listed, the database holds each act, the review is ours. Build it with these rulings; no second read of the design. Each part has its own read of the code.

## What an app may do alone (2a)
1. **Do not narrow the owner's yes of 28 December.** They allowed drafts AND ordinary fields. The design asks for everything on a type without stages, so an app could not even change a telephone number. Keep DOOR-1, section 3: such a type may be Do for a field that no gate, rule or starting value reads, and for a new record when that is true of each field it fills. After the first stage it stays Ask. Count on the real design which acts come out as Do, and put that list in the record for the owner.
2. **What a record sets off counts too.** A workflow that starts when a draft is made may send, move or book by itself; then the app did it without a yes. `alone` is absent while a live workflow, rule or schedule starting on that event does anything but ask, remind, or an act that is itself `alone`. A workflow added later turns Do into Ask at its go-live.
3. **Who said yes:** the owner's seat, with the passkey. The page names each act that needs nobody, its fields, and what it sets off. Kept are act, fields and also any restriction of the role on that act; taking a restriction off waits for a new yes.
4. **A draft made by an app says so** where a person releases, sends or books it: "Made by the app Yard Planner. Nobody has checked it."

## How the database holds it (2a)
5. **The rule names the record, not only the company.** `program_act` gives the record's ID as well. Then "only this record" costs staff nothing.
6. **Question 1 of the design: on every record table, alike.** The tables are shared by all customers, so what one design allows cannot decide. But no trigger for each statement that collects the rows before and after: PostgreSQL collects them for staff too, whatever the condition says. Use a trigger for each row whose condition is the login's name, for fields and stage. Measure 10,000 staff changes; above 5% more, stop and ask.
7. **Fields that the platform fills** (number, maker, times, revision, worked-out values): the trigger checks each or refuses the act. What it cannot check stands in the owner's sentence as something a taken-over part can falsify. A line that moves a total of its parent changes a second record: Ask.
8. **The six tables beside the record need rules of their own, not only an open act.** The outbox starts workflows by its event type, and a receipt under a stranger's key would block a person's act. Each row must name this act's customer, environment, app, act and record; the event type is the one the catalogue gives this act; the receipt carries this app's digest. The login reads only its own receipts.
9. **Last write closes the act.** A check put off to the commit can be called early, after which the login could write on. So the final step marks the act as over, and every write after that is refused. At the commit ask also: is the call still live, its key and app on; exactly one trail row, one document, one event.
10. **"Nor hide a change" is not yet true:** the login writes the old and new values of the history itself. The database compares them with the row, or writes them itself. Else the owner reads that a taken-over part can write false history of its own drafts.
11. `hold_business_write_fence` believes a setting. For this login it asks the live call first. A held lock there stops a go-live: say it, with the way to stop it.
12. No right to delete, no other table, no act on a type that all companies share. The exact list of rights stays in the test, both ways.

## Once, and "unknown" (2a and 2b)
13. A call that ends without an answer is "unknown". The app reads: "We do not know whether this was done. Send the same again with the same key." The same key then gives the first answer or does it now, also after a go-live, a new key of the app or a restart. An act without a key is refused.
14. A refusal is not kept as the answer. A first answer that is told again passes today's rights and hidden fields first. `/ask` and `/withdraw` take a key too: one ask, however often it is sent.

## Asking (2b)
15. **Whom:** everybody whose own right lets them do this act in this company sees it; no name is asked for by the app. If nobody has the right, the app reads that at once.
16. **What the person reads:** the act in the company's words, each value that would be written and what stands there now, our own figures, which app, who made it, since when, and that 2rain does not look after it. The app's words stand apart and last. A name that the app typed is never shown as a sender.
17. **The yes is to what was read.** There is no stored plan, so the press carries a digest of the review as it was shown. If anything in it moved, the page is shown again and nothing is done.
18. **Only a person presses.** No app, workflow, scheduled run or AI answers an app's ask, also not an assistant with full rights: it may show it, the person presses. Asked in the database, as today.
19. **The guard must know asks.** `program_never_writes` refuses `workflow_proposals` today. An ask opens an act of the kind "ask" that lets this login write that one table and nothing else.
20. **Shape:** `WHEN 'app'` names connection, act, type, input, revisions, digest of the contract, digest of the key, `until_at`; record null for a new one; all columns of workflow and agent null, `asked_of`, `ask_body`, `answer` null, status never 'answered'. It keeps `ELSE false` and both older kinds. New reasons: app off, right lost, contract changed, too old. At the join with ASK-PERSON-1 (0405) one CHECK carries all three, with a test for each.
21. Input that names a list the app may not read gets the one answer "Nothing here that this app may use."

## Standing in, two at once, stopping
22. **An app stands in for nobody in this slice.** A person named in a call is refused as "malformed", not ignored. Acting for a signed-in person is slice 7: both must have the right, and it needs its own read.
23. Two apps, or an app and a person, on one record: the revision decides; the second reads "Somebody changed this record." Two asks on one record: the second page shows what the first did.
24. **A run-away app:** 120 calls a minute are 170,000 drafts a day. The owner sees and sets on the page of the yes how many records a day the app may make or change alone; begin with 2,000, no highest number. Beyond it: "Too many today", counted in the list of refusals.
25. **The stop:** "Turn off" and "End its keys" stop Do as they stop reading, asks lapse, an act under way ends whole or not at all. Beside them stands a list "What this app did", with the ordinary Undo for one or for many, after the app has ended too.
26. **History:** done alone: the app's name as it was then. Done after a yes: the person did it, "asked by the app Yard Planner". The trail row names the person; the app stands in the linked ask, so that the guard "no app as the person behind" stays as it is.

## The rest
27. Question 2, named locks: a packet of its own, before the door faces the internet. Not in 2a.
28. RULE ZERO holds: role block, one list, the acts of the design. The daily number, the list "What this app did" and the word on a draft are general too, for every type.
29. The owner reads one table for 2a before it lands and another for 2b. Section 7 is right: a longer list of rights, not a wider login.
