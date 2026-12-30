# DOOR-1 — One door for programs

Status: CODE FINAL (slice 1a only, closed; its record is DOOR-1A.md; design accepted at 4220e59b2 with five changes, taken here)
CI tier: pull request
**For the join:** batch 289 (0408 to 0412) lands first and does not call `program_guard_tables()`, which only this branch has. This branch's own call has to run after those tables are there and cover them: `outside_doors`, `outside_notes`, `outside_plans`, `outside_pictures`, `outside_accesses`, `outside_sessions`.
Branch `packet/DOOR-1` from `origin/packet/BATCH-286` d138775116. Critical: rights, company separation, keys, once only. Migration 0450 (provisional).

## For the owner: new logins and grants (the lines of 1a are in migration 0404, closed; the rest is not written)
No person or existing role gains a right. Two new logins, both closed: no password, nothing starts them but a test. Names are provisional; each comes back in one exact list before its slice merges.

| Slice | Function or login | Who runs it | Does | Asks inside | In plain words |
|---|---|---|---|---|---|
| 1a | login `north_star_door`, no table right, at most 5 connections | the door | | | The process that faces the internet can do the two lines below and nothing else. |
| 1a | login `north_star_program`, at most 10 connections | the part that answers | see the next line | every trail row it writes is an app's, with a live call | The part that answers apps gets its own name, so that it can never leave a trail row, a yes or an approval in a person's name. |
| 1a, changed in 1b | `north_star_program` was a member of `north_star_runtime`; since 1b it is a member of nothing | the same | see the one table in `DOOR-1B.md` | | It has a short list of its own, held to its live call. |
| 1a | `connection_call_open(address, key hash, request hash)` | door | writes a pass, or a count | hash is a live key of that one connection, it is on, limits | A right key gives one pass, for this one call, for 30 seconds. |
| 1a | `connection_call_refused(address, code)` | door | writes a count | address exists, code is on a closed list | Refused calls are counted, so the company sees them. |
| 1a | `connection_pass_take(pass, request hash)` | `north_star_program` | uses up the pass, writes a call | pass fresh and never taken; app on; key live | One process takes the call, once, and learns from the database who calls. |
| 1a | `connection_call_principal(handle, request hash, write)` | `north_star_program` | reads; for a write locks the connection | the call is open and in time; same request; app on; key live | Asked again at the start of every step of that call. |
| 1a | `connection_call_close(handle, code)` | `north_star_program` | writes | the call is its own | The call ends; a refusal is counted. |
| 1a | `connection_key_put`, `connection_key_end`, `connection_calls_list` | `north_star_runtime` | writes, reads | the owner's seat, in that company, a person | The owner makes and ends a key and sees failed calls. |
| 1a | the tick `program_shared_read` (`northstar.programs:permission.shared_read_<type>`), one for each record type | a role of an app | reads | the type's read in the same role; the asker is an app | An app may read a type that all your companies share. Off; nothing sets it but a test. |
| 1b | the decision `connectionActivate` and `connection_set_status`, bodies changed | staff verifier; runtime | writes | the owner's seat, no longer `connector_configure`; for every kind of connection | Only the owner connects something, turns it off and on, and gives it its rights. |
| 2 | bodies changed: `workflow_take_proposal`, `workflow_decline_proposal`, `workflow_proposal_rows`, `workflow_waiting_rows` | as today | as today | also: the app is on, its mark held, the design the same | The one list learns that an app can ask. |
| 2 | `connection_ask_withdraw` | `north_star_program` | writes | its own open ask | An app takes back what it asked. |
| 3 | `webhook_subscription_put`, body changed | runtime | writes | the owner's seat | Only the owner says where notices go. |
| 5a | `connection_message_text(message)` | runtime | reads, writes who read it | the owner's seat, in that company | The owner reads a kept message before it is erased. |
| 5 | `connection_incoming_key(address)` | door | reads | connection is on and signs its messages | The door reads the sealed key of the one sender that knocks. |
| 5 | `connection_message_leave(address, key, event, body…)` | door | writes | on; key of this connection; size, rate, room | A message is kept once, to be handled later. |
| 2 | `connection_ask_open`, `connection_ask_state` | `north_star_program` | writes, reads | a live pass, a ticked "may ask", own asks only | An app puts a request in the list and learns how it stands. |
| 3 | `connection_changes(after, types, most)` | `north_star_program`, `north_star_connector_worker` | reads type, record, revision, time | a live pass, or the sender's claim; its company; ticked types | An app learns which records changed, never the values. |
| 3 | `webhook_due`, `webhook_settle` | `north_star_connector_worker` | reads, writes | an active address of an active app | The sender takes the next notice and writes down whether it arrived. |
| 5 | `connection_message_claim`, `_settle`, `connection_message_pass`, `connection_bodies_erase` | connector worker | reads, writes, erases | its own claim; age for erasing | Kept messages are handled one at a time and their text is erased in time. |

**Bodies changed in 1a, nobody gains.** They know an app: `is_not_a_person` (also: on the answering login nobody is a person in their own name), the trigger `standing_never_a_person`, `billing_publish`, `ai_refuse_policy_write`. They ask `is_not_a_person` in place of "is it an AI employee": `staff_require_decision_authority`, `ai_require_owner`, `ai_employee_issue`, `open_item_receipt_cost`, `ledger_apply_stock_setup`, `ledger_stock_setup_read`, `staff_reviewer_authority`, `staff_reviewer_target`, `staff_holds_customize_author`, `staff_approver_choices`, `staff_sole_owner`, `role_press_held`. They know the new login: `advance_semantic_aggregate_generation`, `inventory_business_period`. `connection_add` is as it was; its row now mints the principal, and `connection_set_service_principal` is gone. **New guards:** on the audit row, the change document, memberships, the principal of a connection, and every table of the platform against the answering login, but for its call, its refusals and its trail row.

**Narrower, built by MAIL-1:** `connection_secret_read`, `connection_secret_put` and the one guarded way out. DOOR-1 uses both from slice 3 and touches neither before.

**Questions for the owner, later, nothing waits:** (1) may the owner name others who connect something? Built: nobody else. (2) An app that reads what all companies share (customers, items): built as a tick of its own, off; the yes says "customers and items of all your companies".

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The role block (`saveStaffRole`, widened), engine sources in ordinary lists, the step catalogue, the company's own queries. Yes, on every record type. Connecting an app is a yes of the owner, like giving a person a role; no app, trade or type is named in code.

## Read first: what this changes in the two designs
1. **"Ask: everything else" (APPS-1, 3) is not possible yet.** `workflowMayPrepare` stands on three acts only: move, set a field, make a record. An act may be prepared only if it is done whole in one transaction with the mark "done". Issue, take stock, hand over, pay and send are opened one by one, each with its own read; until then an app gets a refusal in words.
2. **"Else by a digest of the body" (READINGS-1, 3) loses real messages.** Two equal presses of a button have equal bodies. Without a sender's event ID a connection may feed readings only (there device and time decide), or the company names the field of the body that is the ID.
3. **A workflow another system starts needs no wire of its own.** The message becomes a record of a type the company chose; the trigger "a record was made" does the rest.
4. **Changes without a notice exist.** A line that refreshes the stored totals of its header moves the header with no change document (`release-verification-service.ts`, H3), and 0097 names engine writers with none. Section 4 says what an app is promised.

## 1. Two halves, one front
```
internet → FRONT (own process, own address, login north_star_door)
             half 1  POST /in/<address>           → keep → 202 → handled later by the worker
             half 2  POST /v1/…  and  POST /mcp   → pass → ANSWER (own process, not on the internet) → gateways
```
- **The front parses strangers' bytes and holds almost nothing**: no runtime login, no list of connections, no key but the one it checks. Today any holder of `north_star_runtime` can name any person (ADR-0081 accepts this for the application); on the internet that would be the whole customer. So the runtime login stands one step back.
- **Half 2.** The front hashes the key and asks the database for a pass. The database compares, so a taken-over front can use only keys that people send it. The pass is bound to method, path and body.
- **The pass is taken once, then there is a call.** `connection_pass_take` runs in a transaction of its own that commits before any work, so a rollback later cannot make the pass fresh again. It gives a handle of 256 random bits that only the taker knows; the database keeps its hash. Every later transaction shows the handle, as `staff_session_principal` is shown a session, and only reads: call open, before its deadline (60 s), same request, app on, key live. So it works in a read-only snapshot too, and a long report ends by its deadline, never half way by the pass. A write locks the connection's row as well (FOR SHARE).
- **The answering process has a login of its own**, `north_star_program`. Since 1b it is a member of nothing: it has a short list of rights of its own, each held by the database to its live call (`DOOR-1B.md`), and it never changes its role. One shared constant names the two logins (`runtime-logins.ts`). In the database, whatever the process does: an audit row or change document it writes must name an app with a live call; it writes no other table of the platform at all, whatever function it runs: no posting, no yes, no approval, no right, no setting; on it nobody is a person in their own name, so the owner's seat, the answers in the list and stopping a run are closed to it; the pass is taken by it alone; the Task journal refuses it as it does today. The two scope checks that name logins (0033, 0073) name it too.
- **Half 1.** A sender that signs needs a secret that can be opened: sealed under a key file of the door's own. The file for outgoing keys is not on that machine.
- **An app is a row of `platform.connections`** that exists: one company, status, history, keys, plus a principal minted for it alone. No second table of accounts. The principal is minted with the row, never set, and known as an app for ever, also after the connection ended. `is_not_a_person` and the trigger `standing_never_a_person` (0245) learn it, so no approval, no signature, no grant of a person. **One table is ruled apart: memberships.** There an app may stand, and a check holds: its row names its connection's company, never none and never another.
- **Kind `SERVICE`, channel `API`** in every trail. New: a guard on the audit row and the change document, keyed on WHO, as 0245: if the one who executes is an app, the row is SERVICE, API, its company, no approving, initiating or delegating person, and its call is live; no other row names an app anywhere. A SERVICE row of somebody else (the card settlement, 0117) is left as it is.
- **Who acts: one closed answer.** `whoActs(context)` says person, AI employee, scheduled run or program, and every place that asked for two of them switches over all four, so that a fifth does not compile until it is ruled on: the actor of the trail, `whoMayAsk`, tax settings, stock documents, shared decisions, `runWriteCheck` (an app's write without an audit row is refused), `callTrustedDefiner` (refuses an app). An architecture test lets nobody ask the old way, and lists every SQL function that asks `is_ai_employee` or `is_standing_robot` alone, each with its reason or moved.
- **Key:** 256 random bits, shown once, only its hash kept (half 2). Change-over: the new and the old work together until a time the owner sets, at most 7 days; "end now" is there. Never in an address. A call with an `Origin` header is refused: no browser until signing in (slice 7).
- **Off:** read again in each transaction, under a lock where it writes. The next call is refused, open asks lapse, notices stop. A write that already holds the lock finishes.

| Limit (first figures, measured in slice 1) | Half 1 | Half 2 |
|---|---|---|
| Size of a call | 64 KB | 256 KB; answer 2 MB |
| One connection | 600 a minute | 120 a minute, 2 at a time |
| One company | 1,200 a minute; 10,000 unhandled or 100 MB | 600 a minute, 3 at a time |
| Unknown address or wrong key | 30 a minute from one source, counted by the front before the database. It never counts against the app: only a right key does | the same |
| Database connections | 5, the front's own | 10, the answering process's own (2 of them write refusals at once), for at most 4 calls at once of all companies together (some calls need a second while they hold one); staff pages keep theirs |

**List of failed calls:** kept and read in 1a, in 1b an engine source (`engine-sources.ts`), so a company puts it in any list: which app, when, what it asked for, why refused. No body, no key. One row per app, reason and hour, with a number; the last 90 days are shown.

## 2. Ticks are an ordinary role
**Yes: one system of rights.** `saveStaffRole` gets one more part, `program`. Its grants are ordinary grants, in one company, asked live by the same gateway. The approver reads it as any role; Customize knows what uses a field.

| Tick | What the role gets | Why |
|---|---|---|
| Read | the type's own read, fields hidden as for any role | the same as for a person |
| Read what all companies share | the type's read AND a mark of this type, `program_shared_read` | a type no company owns is told only to who holds both; off by default. Never Do |
| Do | the act's own permission | only where section 3 allows it, and never on a shared type |
| Ask | a mark "may ask for this act", **not the act's permission** | whatever goes wrong in the door, the gateway itself refuses the act |

- A role with `program` goes only to apps, one without it never does. "All rights", sending papers, preparing the month, "only their own records" and shared names are refused in it: an app has no records of its own.
- **More rights are a new version of the role, which nobody holds until the owner says yes again**: so it works today. Fewer: at the go-live.
- **The yes** is a staff decision of its own with the owner's passkey, by the owner's seat alone. It shows: reads, does alone, may ask, who made it, where data goes, "2rain does not look after this app".
- With a person signed in (slice 7) both must allow it: the intersection that AI employees have (`ai_employee_person_grants`), and that person's own records only.
- `saveStaffRole` is open in the real sign-in. The part `program` is refused there by its shape until its own review.

## 3. Read, Ask, Do
**Do needs a yes to every line. One "no" or "not known" makes it Ask, or nothing.** Decided from the live release at each call, never from the tick alone:

| Question | Known from |
|---|---|
| Tier `o0`, confirmation `none`, no approval on it, opens no other record, books nothing | the operation catalogue |
| It makes a record, or changes fields; nothing else (no move, archive, link, capability) | the effect |
| It can be put back or archived, and reaches only this record | `reversibility.ts`: `exact` or `residue`, inverse not `none`, reach `record`; undeclared = none, outward |
| For fields: each written field passes by itself, and none is an amount or quantity | the same, and `settableFields` |
| The record, and its parent, is still in its first stage | `holdsWhile`, read under lock in the write's transaction |
| For a new record, the same as for a changed one: every parent still in its first stage; each field it fills no gate and read by nothing, unless its type has stages and the reader reads only later ones; each link its parent or on the list of LINK-START-1 (`LINK_ONLY_A_NAME`) | derived in the compiler beside `updateRecordEffect`; what is not derived is absent, and absent means Ask |

- So asked, not done: a line under a confirmed order; a stageless "Site rate" that a starting value reads; a record whose link decides who sees it. A type our modules own asks until its module says otherwise. A draft may hold amounts; a person's yes comes before they count.
- What a new record sets off (a workflow, a reminder) has its own limits and is named in the owner's yes.
- A change in Customize can turn Do into Ask. The app is told `needs a yes`, the owner sees it before going live. It never turns silently into more.
- **Reading** has one check: the gateway, with the app's role.

**The one list.** `workflow_proposals` is widened, not copied: `asked_by` is a run or an app; the run becomes optional, and the check "does the run still stand" becomes "is the app still on, its mark still held". Same source `workflow.open`, renamed "Waits for a yes", with a column "Asked by". Same review, press, lock order, "changed since" and once-only mark (0394). At most 100 open asks for an app and 200 for all apps of a company, 100 new ones a day; the database narrows by "asked by" and company before its limit, so apps never close the list for workflows. One lapses after 30 days.
- **What a run guaranteed, an ask brings itself.** It keeps the release and its root: under another design it lapses, "The design changed. Ask again.", unless the act's own contract has the same digest. The app sends the revision of the record it acts on, else it is refused; we add every record the ask names at its revision now. Its words are shown only to who may read every field its role reads on the types it names; others see act, record and our figures. A key of its own; exactly one of run and app; nowhere does "no run" mean "stands".
- **The review is ours.** Figures come from our own calculation of the act, never from the app. Its words stand apart, at most 300 characters, no links, under "Yard Planner writes:".
- The yes uses the person's right alone. The app learns: waits, done and what was made (if it may read that), declined, lapsed. Not who, nor why.

**Once:** the app gives a key. The stored key is a digest of connection, key and act, since receipts are unique for the whole customer (0010) and two apps may choose the same. Same key and content: the first answer. Other content: refused. Company and tick are asked before 409, 410 and 422, so none of these says that a record exists. **Two at once:** a change names the revision it read.

| Refusal | What the app reads |
|---|---|
| Unknown address, wrong key, switched off | 401 "Not accepted." The same for all three |
| Too much | 429 "Too many calls. Try again in 20 seconds." |
| Not ticked, another company, not there | 404 "Nothing here that this app may use." The same for all three |
| Needs a yes, ticked as Do | 409 "This needs a person's yes. Ask for it instead." |
| Cannot be asked yet | 409 "This act can only be done by a person in 2rain." |
| Changed since | 409 "Somebody changed this record. Read it again." |
| Key used for something else | 409 "This key was used for another change." |
| Taken off in Customize | 410 "Bay is no longer in this company's design." |
| Rule of the company | 422 and the sentence a person would read |

## 4. Told of changes
- **One reader, two ways.** "What changed since <mark>" gives at most 200 lines: type, record, what happened (made, changed, moved, archived), revision, time, and the next mark. A webhook is the same page, pushed. The subscription keeps one mark and moves it only after a 2xx answer, so 10,000 imported records are 50 notices, not 10,000 waiting rows, and nothing is stored per change.
- **None is skipped.** The mark follows the writing transaction (`writer_xid`, its index stands since 0340) and stops before the oldest one still open. A long transaction makes notices late, never lost. The mark has two parts, transaction and document, so 10,000 records of one import go page by page. It also carries a store ID that the restore step changes and the version of the app's role: after a restore, for a mark that is ahead, or when its rights changed: "Read everything again." Transaction numbers are the whole server's, so another customer's long import makes notices late; the company's page says how far behind.
- **Only what it may read.** No value is ever in a notice. Its right to each record is asked when the page is made; a record it may not read is left out, without a word. A shared type is told only under its own tick. "Changed" may tell that a hidden field moved: said in the owner's yes. The app's own changes are marked "by you".
- **Promised:** every change that leaves a change document, at least once, order not promised (the revision says which is newer). **Not promised:** totals that follow a line, values an engine keeps. The kit (APPS-1, 6) names them for each type ("told by its lines", "read it when you need it"). Slice 3 begins by counting the writers without a document.
- **Signed:** HMAC-SHA256 over ID, time and body, with both keys during a change-over. Repeated after 1, 5, 30 minutes, then hourly for three days; then it rests, shown to the company. "Since" closes the gap.
- **Where it goes is typed by a person**, so it uses the one guarded way out that MAIL-1 builds: HTTPS on 443, the name looked up once and connected to that very address, private and local addresses refused, no redirect, 10 seconds, answer thrown away. Until the owner opens it: a recorded stand-in only.

## 5. Reading for a report tool
- **Whole lists:** the list query of the type, page by page (`afterRecordId`), JSON or CSV, amounts as exact text with the currency beside them. Take the mark first, read, then ask "since": so nothing that moved meanwhile is missed. Never said to be one moment.
- **Reports:** the released ones, with their own limit (10,000 facts) and refusal; a part is never given as the whole.
- **The company's own queries:** this is the joining and adding up a tool would want SQL for. No SQL, no database login, ever.
- **The line for ADR-0096, point 8:** "A second reader is open (DOOR-1): an app of the company, through the door for programs, whose role ticks the query. Every list beneath it is asked whole at each call, as the app and, where a person is signed in to it, as that person; one that is not whole for each stops the call in words, also with `onlyOwn`. The answer goes to that app alone and nothing keeps it. It runs in the places of queries, counts against the app's limits, and point 10 holds."

## 6. MCP, for outside AIs
- Over half 2, same key, ticks, limits. **Four of the five tools** (`tools.ts`), and the plan becomes a row (app, digest, release, one hour), since calls share no memory. The server itself refuses, whatever the words say: a yes of a person (`confirmationGrantIds`) and a change of the design. ADR-0009 gets a line for this second user.
- **Written by ourselves, no package.** The version of 28 July 2026 has no sessions: each call is one POST. We need `server/discover`, the list of tools, a tool call, `resultType`, `ttlMs` and `cacheScope`, headers that match the body (else 400, -32020) and `Origin` (403): a few hundred lines, estimated. No prompts, no files, no streaming.
- **Signing in.** (a) A client that can send a fixed header uses the app's key and acts as the app; Claude's documentation lists this; on its team plans every member's calls then carry the one key, said in the owner's yes. ChatGPT cannot do it: it begins with slice 7. (b) Otherwise the protocol asks for OAuth 2.1: a page that says which sign-in service belongs to us, tokens made for this address only, PKCE. Our identity service knows only its own pages (ADR-0081). That is slice 7, which their own app needs too; not built twice.

## 7. What 0150 and 0151 must change (no product code uses them; ADR-0066 allows a new baseline)
| Today | Becomes |
|---|---|
| `connection_inbox.body` is kept for ever | text in a table of its own, as raw bytes (the signature is over bytes; `jsonb` changes them): erased a day after handling, 7 days if refused, 30 days if nobody handled it, shown before. ID, time and outcome stay |
| The body's digest stays for ever, and a position can be guessed from it | a digest with a secret of ours, kept: cannot be guessed back, and an honest repeat is always known by the row of its ID |
| A message with a value that looks classified is refused by a CHECK | kept; the text is shown to nobody |
| A link cannot end; one record, one outside ID, for ever | from, until, ended by; unique only among live ones. Device ties stay READINGS-1's own |
| A worker reads every sealed key | only that of the item or notice it has claimed, never an incoming key, never of a paused connection |
| A worker sets any key anew | only a token of the connection it has claimed |
| A new key ends the old one at once | an end that lies ahead |
| `connection_set_service_principal` takes any ID, also a person's | goes; the principal is minted with the connection |
| A worker may set a paused webhook to active | it may only pause |
| `webhook_event_sources` marks each change | goes; one mark for each subscription |

Mappings (0151) stay and turn a message into a record, by an act the app's role allows as Do. Everything else is held for a person.

## 8. Threats, line by line
| Threat | What stops it | What remains |
|---|---|---|
| Key stolen | hash only, shown once; last use and source shown; end now; ticks, limits, Do can be put back | until noticed, the thief reads what was ticked. Said in the owner's yes |
| The front taken over | no runtime login, no list, no key but those that arrive | messages forged for senders that sign, and calls with keys that pass by |
| The answering process taken over (it parses strangers' JSON) | not on the internet; its own login: no trail row, change document, confirmation or approval as a person | it can still read, and change without a trail row, the records of every customer kept in the same database, as the pages' login can. It writes no other table of the platform: no posting, approval, right or setting. Before anything opens the database ties it to the customer and company of its live call (1b, first part). Said to the owner |
| Replay | half 1: time and event ID both inside the signature (5 minutes). Half 2: TLS, pass once, key of the change | a repeated read |
| Flood | size and source before the key, the app's own limit only after a right key; own processes and connections | the door may be full; staff pages are not |
| A's app at B's door | the connection decides customer and company, never the call; both in every row asked; same answer as "not there" | none known |
| Shows 100.00, books 1,000.00 | our review with our figures; confirmations never leave through the door; no act permission for Ask | a person who does not read |
| A message that steers an AI | text from outside is data; the AI has the app's ticks, can say yes to nothing and send nothing; our own assistant never reads message texts | an AI may read ticked data and pass it on at its own place. Said in the owner's yes |
| A webhook aimed at our own network | section 4 | none known |
| An app and its own notices in a loop | own changes marked; limits | its own calls used up |

## 9. Slices
| # | What works at the end | Opens | New grants |
|---|---|---|---|
| 1a | **An app reads one list**, with a role the test writes: both logins and processes, pass and call, principal, guard, key, off, limits, failed calls, the tick for shared types | nothing outside a test | the lines of 1a |
| 1b | First: the database ties the answering login to the customer and the company of its live call. Then role with Read in Customize, the owner's yes, change-over of keys, every list, reports, the list of failed calls as a source, the kit | reading, demo only | the line of 1b |
| 2 | **It acts and asks.** Do, Ask in the one list, once only. The practice copy is a packet beside it | writing of drafts, demo only | slice 2 |
| 3 | **It is told.** "Since", then the webhook on a stand-in | nothing outside until the owner says so | slice 3 |
| 4 | **An outside AI** by MCP with a key; the company's own queries | the same ticks | none |
| 5a | **A message kept**, shown, erased, handed to readings (READINGS-1 needs only this) | receiving, demo only | slice 5 |
| 5b | A message becomes a record, by an act ticked as Do | the same | none |
| 6 | More acts that may be asked, one engine at a time | each by its own read | none expected |
| 7 | **Signing in with 2rain** (APPS-1 slice 4), then MCP with OAuth | people in outside apps | its own design |

5a needs only 1a; 5b needs 2. Slices 1, 2, 3, 5 and 7 are Critical: a read before the code, one full run, one read after. Real use waits for sign-in item 1, a store for keys, and the owner.

**When the design changes:** a type or field an app uses is named before going live ("Yard Planner uses Bay"). It blocks nothing; that part answers 410, the rest goes on. `/v1` stays 12 months after a `/v2`. **Undo:** what an app did is put back by the ordinary Undo or archived; its history stays.
**Stored:** the connection and its history, key hashes, sealed keys, passes (a minute; then the row serves a later call), asks, message texts (section 7), one mark for each subscription, counts of refusals.
**Cost on 10,000 records, counted, not measured:** at 200 a page 50 calls, each with two small extra transactions (pass, redeem); at 120 a minute under half a minute. A company without apps pays nothing: no trigger on its writes but one test of the row's kind in the audit guard.

## 10. Proof ("done when")
On types no code names (Zibbet with stages, Quillon without), all through Customize, by hand and by the assistant:
- **1a** Taken twice at once: one gets it. The first transaction rolled back: the pass stays used. The handle guessed, or shown with another request: refused. A wrong key a hundred times: the app still answers. A shared made-up type: nothing without its tick, all of it with; a membership without a company: refused by the database. A card settlement still lands. The program login writes no row as a person and no yes. Off in the middle of a page: the page is not sent.
- **1** App of A reads Zibbets page by page and equals the staff list. A hidden field is absent. App of B: nothing, in the same words. Off: the next call refused. Old and new key work, then only the new. 10,000 calls in a minute: a staff page is as fast as before.
- **2** A draft Zibbet at once; a new Quillon, a type without stages that a module made up in the test owns: asked. An amount on an existing record: asked. The same call three times, and two at once: one record. An ask whose words say 100.00 while the act makes 1,000.00: the page shows 1,000.00. The app tries to confirm: refused by the gateway and, with that check taken out, by the database.
- **3** Three changes with the oldest transaction still open: told after it, none missed. A record it may not read: no line.
- **5** One event three times: one record. The same ID with other text: set aside. Erased text: no copy in any table.
- **Controls:** crossed company, key not checked, pass taken twice, call for another request, app off not asked, a shared type without its tick, the program login writing as a person, Ask that does, `holdsWhile` left out, a person's ID as an app's principal, a mark that skips an open transaction.

## 11. Left out
Apps on our pages or run by us; files through the door; sending to devices; fetching from others; live streams; OData; a shop of apps; people from outside (OUTSIDE-1).

## 12. Not verified
- The texts of the MCP specification could not be opened from here; section 6 rests on search summaries of its pages and of Claude's documentation. What ChatGPT asks for was not found. To be read before slice 4.
- How many writers leave no change document; the largest page the list query takes; the speed of a call: first tasks of slices 3 and 1.
- That report tools read paged JSON or CSV with a key in a header; not tried with one.
- Whether every module type can truthfully say "a new one is only a draft"; asked module by module in slice 2.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"DOOR-1","base":"d1387751165ec16ef169d16d72f1dc469210a96a","head":"ca4f16259df4e89f6c99234816dd2e2fee9e1ec2","changedPaths":[".github/workflows/ci.yml","apps/api/src/program-answer.ts","apps/api/src/program-door.ts","apps/web/src/refusal-words.ts","db/migrations/0404_program_door.sql","db/schema.snapshot.json","docs/execution/packets/DOOR-1.md","docs/execution/packets/DOOR-1A.md","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/program-rights.ts","packages/postgres-provider/src/billing-generate.ts","packages/postgres-provider/src/company-query-read.ts","packages/postgres-provider/src/current-policy.ts","packages/postgres-provider/src/document-stock-executor.ts","packages/postgres-provider/src/inventory-posting-service.ts","packages/postgres-provider/src/line-maker.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/repeating-journals.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/runtime-logins.ts","packages/postgres-provider/src/serving-gateways.ts","packages/postgres-provider/src/tax-settings-page.ts","packages/runtime/src/program-call.ts","packages/runtime/src/request-context.ts","packages/runtime/src/request-runtime-view.ts","packages/runtime/src/semantic-operation-gateway.ts","test/architecture/connector-egress-sites.test.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/run-commit-check.test.ts","test/architecture/tenant-completeness.manifest.json","test/architecture/who-acts.test.ts","test/evidence/AI-EMPLOYEE-S1.expected-red.json","test/evidence/CODE-READ-1.expected-red.json","test/evidence/DAILY-STEP.expected-red.json","test/evidence/DOOR-1.expected-red.json","test/evidence/INT-1a.expected-red.json","test/evidence/SALES-TAX-T2.expected-red.json","test/evidence/SCHED-3A.expected-red.json","test/evidence/STOCK-ACCOUNT-SETUP-1.expected-red.json","test/helpers/definer-writes.ts","test/helpers/member-login.ts","test/helpers/prepared-bills.ts","test/helpers/program-door-world.ts","test/helpers/reachability-producers.ts","test/postgres/application-grants.test.ts","test/postgres/business-calendar.test.ts","test/postgres/connection-core.test.ts","test/postgres/fixed-assets.test.ts","test/postgres/labour-cost.test.ts","test/postgres/ledger-books-by-hand.test.ts","test/postgres/ledger-document-post.test.ts","test/postgres/ledger-journal-core.test.ts","test/postgres/program-door.test.ts","test/postgres/signature-slot-consent-floor.test.ts","test/postgres/standing-authority.test.ts","test/postgres/tax-catalog.test.ts","test/unit/program-door.test.ts","test/unit/schedule-work.test.ts"],"symbols":[{"path":"packages/runtime/src/request-context.ts","name":"whoActs"},{"path":"packages/runtime/src/request-context.ts","name":"ruleByActor"},{"path":"packages/postgres-provider/src/serving-gateways.ts","name":"actingIssuer"},{"path":"packages/postgres-provider/src/runtime-logins.ts","name":"worksAsRuntimeLogin"},{"path":"packages/canonical-model/src/program-rights.ts","name":"PROGRAM_SHARED_READ_PERMISSION_ID"},{"path":"apps/api/src/program-door.ts","name":"createProgramDoor"},{"path":"apps/api/src/program-answer.ts","name":"createProgramAnswer"}]}
```
