YOUR ID: DOOR-1
ONE DOOR FOR PROGRAMS. CRITICAL. DESIGN ONLY for now. Migration 0450.

Read lane-briefs/BLOCKS-ROUND.md first; it holds for you whole.

Four designs each need a way in for something that is not a person: devices (lane-briefs/READINGS-1-design.md, section 3), webhooks of outside systems (ADR-0080), a workflow another system starts, and a company's own programs (lane-briefs/APPS-1-design.md, sections 2 to 6; slices 1 to 3 are approved by the owner). They share ONE program door. The door for people from outside (packet/OUTSIDE-1, slice 5) stays apart.
STANDS TODAY: tables for connections, sealed keys, links, inbox and webhooks (0150, 0151), used by no product code; the one way out (packages/postgres-provider/src/connector-transport.ts); the two gateways with channel API and actor kind SERVICE; an adapter over them (packages/runtime/src/semantic-gateway-api-adapters.ts); five general tools of the assistant with fixed forms (packages/operations-agent/src/tools.ts), which an outside AI could use over the same door (MCP); what workflows ask of a person is stored and listed (0394, workflow-sources.ts).
DESIGN, at most 200 lines:
1. **Two halves, one front.** Half 1: leave a message (checked, stored once, answered 202, handled later); its login can find a connection and store, nothing else. Half 2: ask and get an answer, through the gateways with the app's ticks, and that person's rights where a person is there. Shared: company, key and its change-over, limits, off switch, list of failed calls. An address and a process of its own.
2. **Ticks as an ordinary role** given to the app's account, so that there is one system of rights; or say why not.
3. **Read, Ask, Do** (APPS-1 section 3): which acts ask no yes of a person, decided from what the platform already knows of each act (reversibility.ts), the worst case where it is not known. What is asked stands in the ONE list where workflows ask.
4. **Told of changes**, signed, repeated until received, only what the app may read; "what changed since".
5. **Reading for a report tool:** whole lists and the company's own reports and queries, never SQL on the database. ADR-0096 point 8 needs one more reader: write the line.
6. **MCP** over half 2 with the same ticks, written by ourselves if it is small; say what outside AIs need for signing in.
7. What 0150 must change: the inbox keeps bodies for ever, a link cannot end, a worker may read every key.
8. Threats line by line: stolen key, replay, a flood, one company's app at another company's door, an app that shows 100.00 and books 1,000.00, a message that steers an AI.
9. The slices, smallest useful first, what each opens, all new logins and grants with one plain sentence each.
Push "DESIGN READY DOOR-1" and stop there: the read comes before code. Everything in tests and the local demo only.

Names: do not call tables `outside_doors`, `outside_notes` or `outside_plans`; packet/OUTSIDE-1 has them for its door for people.

THE READ OF THE DESIGN: REVISE at f58fdf634 (29 December, 02:25Z). Full text: `git show origin/claude/review-DOOR-1-design`. The shape is right: two halves, a front that holds almost nothing, one system of rights, asking without the act's right. Take all 13 cures and every "take along" with its named test. RULINGS:
- FIRST the design again, at most 60 lines of changes, whole for slice 1a and short for the rest: the pass taken once and then a call handle (1), an app's membership always names its company and shared types are a tick of their own, read only, never "do" (2), one closed answer "who acts" (3), the guard on who and not on the kind (4), the smaller login for the answering process (8). Push it as "DESIGN READY AGAIN DOOR-1". The same reader reads only the difference. Build meanwhile what it cannot change: (3) with its architecture test, and the tests of 1a, red.
- THEN slice 1a, closed: no new grant is open, nothing listens outside a test. The owner has said yes to building it, not to opening it. "CODE FINAL DOOR-1A" at its end; 1b, 2 and 3 are later packets on top of it.
- Slice 5 is 5a (a message kept, shown, erased, handed to readings) after 1a, and 5b (a message becomes a record) after 2.
- Who may connect: one ruling for every connection of any kind. Build: the owner's seat alone, with the owner's yes for each connection. Naming further people is written on the owner's list as a question for later, not built.
- An app reading types shared by all companies: built as a tick of its own, off; the sentence of the yes says "customers and items of all your companies". On the owner's list.
- 13. CHANGED at 02:35Z: MAIL-1 builds first and so owns the narrowed reading of sealed keys of 0150 and the one guarded outgoing connection; you use both later (slices 3 and 5) and touch neither in 1a. Your other changes of 0150 stay yours. The one list "Waits for a yes" is widened here, "asked by" an open kind.
- The plan of an outside AI is a row, not memory; a yes of a person or a change of the design is refused by the server on this way, not only left out of the words.

THE SECOND READ OF THE DESIGN: ACCEPT at 4220e59b2 (29 December, 02:35Z), with five changes and small additions, taken by you without another read. Full text: `git show origin/claude/review-DOOR-1-design-2`. All go into the design and the owner's table before the code they touch: 1 the login takes the runtime role by inheritance and the three checks accept one of two names from one shared constant (the list test connects as the real login); 2 closing a page asks in 'read' for a program; 3 such a login can never act in a person's name, also with the owner's own ID, and the owner's sentence is softened; 4 the table whole; 5 the shared-types tick counted only for a program, only for reading, both rights in one live role. Build slice 1a: "CODE FINAL DOOR-1A". Its read starts with 1 and 3 and holds the table against the migration.

FROM THE READ OF THE OUTSIDE PAGES' DOOR (another packet): an app's account counts as "not a person" on every path that asks for the owner there too (opening, closing, being named as a holder: the functions outside_door_*). If that packet is under you when you are final, one test of yours proves it; if not, write it in the record as owed at the join.

FOR SLICE 2, FROM ASK-PERSON-1 (packet/ASK-PERSON-1; it lands first): it widens `workflow_proposals` with `asked_by` (open kind; you add `app` to the CHECK that names the columns of each kind, and keep "exactly one asker"), `proposal_id` as the key ((run, cursor) stays unique), and rows that want an ANSWER instead of a yes, never both. Yours: the list's new name "Waits for a yes" must also fit rows that want an answer, your reasons for a lapse, and your list of kinds. Take the shape as it stands there; do not make a second one.


## FROM THE READ OF MAIL-1, 29 December (take along)
- `north_star_program` inherits the rights of the page login under another name: look for every guard and function that asks "is it `north_star_runtime`" (by name, `session_user` or `current_user`) and would ask your login NOTHING; the program is asked at least as much as a person. List them in your record, a test of each kind. MAIL-1 turns its own guard round.
- `connection_key_put` refuses connections whose kind belongs to another login (mail).
- For the join: `INT-1a.expected-red.json` is changed by both of you: keep both.


## THE CODE OF 1a IS READ, 29 December: REVISE at 04997dfca (claude/review-DOOR-1A-code). One small round
1. B1: `north_star_program` can post in the books in a person's name (`fixed_asset_depreciate`, `_reverse_depreciation`, `_dispose`, `_run_post`; `posting_rule_step` asks for no right). Cure as the read says: `ledger_entries`, `fixed_assets` and `fixed_asset_depreciations` get `program_never_decides`, one test, one control.
   And so that it cannot come back: one test that goes over EVERY definer function this login may run, reads from the catalogue which tables it writes, and holds that each one either writes a trail row in the same transaction (so your guard meets it) or writes only tables that carry the guard; the exceptions stand in the test, each with its reason. A new function without either is red.
2. B2: the sentences on "what remains" as the read has them: true, plain, whole.
   RULING for 1b, its FIRST part, before anything can be opened: the login is tied to the customer AND the company of its live call by the database itself, not by a setting of the transaction. Say what it costs on a list of 10,000 and on a report; if a check for each row is too dear, find the place where it is asked once for each transaction and cannot be passed. A database for each customer is no answer.
3. The small ones of the read: the two log settings for both logins; `connection_key_put` refuses mail kinds; 0403 stops with an error when a text it exchanges is not found; a control for "closing a page only looks"; the sentence of the yes in 1b (a shared type shows every field, also those the company added; what an app read leaves no trace).
Push CODE FINAL AGAIN DOOR-1A; the same reader reads that difference alone. Then go on with 1b.


## 1a IS ACCEPTED at 45ea837ca, 29 December (claude/review-DOOR-1A-code-2). Go on with 1b, first part first
1. The login is tied to the customer AND the company of its live call by the database (the ruling above).
2. RULING, together with it: a change to ANY record by this login (tables of the modules too, not only of the platform) stands only where the same transaction holds the app's own trail row with a live call; so nothing can be changed quietly. Without a call it can change nothing at all. Say what it costs on a write and on a read of 10,000.
3. Later acts (slice 2): a table of the platform is opened to it only under that same condition, never by taking it off the list. Books, stock and approvals stay closed to it; after a person's yes the act runs on another login.
4. A table in a new schema is on the list by itself too, or the test is red.
5. The owner's table and the sentences on what remains: word for word as in the read.
Write the design of 1b in your record before you build it, at most 60 lines, with what it costs, then push DESIGN READY DOOR-1B: the same reader reads it. Go on with the parts of 1b that do not hang on it.


## THE DESIGN OF 1b IS READ at eb7611bed, 29 December: build it with these; no second read of the design (claude/review-DOOR-1B-design)
1. B1: the migration puts the new rule and the read right on the tables that EXIST, and the schema right joins the check's list; else no company with older tables could change its design. Test: a store with a type made before the upgrade goes live with a change after it.
2. B2: the sentences for the owner word for word as in the read.
3. RULING: the rule in the database also asks for the TICK of the record type (what the owner gave this app), not only for customer and company, so that a taken-over process reads no invoices or costs of a company whose app may only read items. Measure it on a list of 10,000, a list with links and a real report. If it costs an app more than about a fifth, push QUESTION FOR THE ORCHESTRATOR with the numbers and go on. Staff pages pay nothing.
4. A test that no second rule applies to this login on a table that it reads (rules add up).
5. A key can be ended at once, also one that already has an end date. A list with a column the door does not give says so and never shows blank or zero. The owner's table gets the lines on who connects. Showing a new key once is a general block ("shown once"), named in the record and usable by others.
6. Reading no longer switches roles for this login.
7. The four additions for slice 2 go into the design of slice 2.
Order: the tie first, then who connects, key and calls. CODE FINAL DOOR-1B.


## 1b IS ACCEPTED at 8002dd73b8, 29 December (claude/review-DOOR-1B-code). GO ON: 1c, then slice 2
What stands at 8002dd73b8 rests for its join; go on in the same branch.
FIRST, the four small ones of the read: (a) the database lets a manager of connections only pause one; ending it for good is the owner's; (b) two lines for the owner's table (`connection_set_service_principal` is gone; the owner's seat no longer needs "manage connections"); (c) a test that a yes is refused when the ticks changed after it was read; (d) the old comment above `program_never_writes`.
1c, what makes a door usable, still closed:
1. The part `program` of a role in Customize, by the general role block: Read, Read what all companies share, and (for slice 2) Do and Ask; the approver reads it in plain words as any role. Closed for staff until its own review.
2. **CONDITION of the read:** an app that was connected when the page said "Nothing yet" gets nothing by that yes. Ticks given or widened later work only after a new yes of the owner that names them, also at "Turn on again"; fewer hold at once. A test for each way (a new version of the role, another role, turned off and on, a type that gets a new field with a hidden or a confidential class).
3. **CONDITION:** every report that goes through a function asks for the live call and the tick before it reads anything; a list of all such functions stands in a test, and a new one makes it red. A report over a linked type that is not ticked says so, never blank or zero.
4. The kit: one page for a company's programmer (address, key, one example of each call, what is told and what not, the errors in words), made from the running design by one general source, not written by hand for a type.
5. Say in the record what a taken-over answering part can do to the pages (hold a lock, use connections) and bound it: a short lock wait and statement time for that login, measured beside staff pages.
Push CODE FINAL DOOR-1C; one security read of the difference.
THEN slice 2 (Do, Ask, once only; what an app may do alone it does alone, as the owner said on 28 December; the rest asks in the one list), its design first, at most 60 lines, with the four additions of your record and the shape of ASK-PERSON-1 (accepted b4af75048e): DESIGN READY DOOR-2. Slice 3 after it.
