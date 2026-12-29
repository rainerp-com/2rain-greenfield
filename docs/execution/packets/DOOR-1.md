# DOOR-1 — One door for programs

Status: DESIGN (waits for its read; no code, nothing opened)
CI tier: pull request
Branch `packet/DOOR-1` from `origin/packet/BATCH-286` d138775116. Critical: rights, company separation, keys, once only. Migration 0450 (provisional).

## For the owner: new logins and grants (nothing is written yet)
No person or existing role gains a right. One new login. Names are provisional; each comes back in one exact list before its slice merges.

| Slice | Function or login | Who runs it | Does | Asks inside | In plain words |
|---|---|---|---|---|---|
| 1 | login `north_star_door`, no table right, at most 5 connections | the door | | | The process that faces the internet can do the first four lines below and nothing else. |
| 1 | `connection_call_open(address, key hash, request hash)` | door | writes a pass | hash is a live key of that one connection, it is on, limits | A right key gives one pass, for this one call, for 30 seconds. |
| 1 | `connection_call_refused(address, code)` | door | writes a count | address exists | Refused calls are counted, so the company sees them. |
| 5 | `connection_incoming_key(address)` | door | reads | connection is on and signs its messages | The door reads the sealed key of the one sender that knocks. |
| 5 | `connection_message_leave(address, key, event, body…)` | door | writes | on; key of this connection; size, rate, room | A message is kept once, to be handled later. |
| 1 | `connection_pass_principal(pass, request hash, write)` | `north_star_runtime` | reads, uses up | pass is fresh, for this request; app on; key live | The part that answers learns from the database who calls, never from the door. |
| 1 | `connection_key_put`, `connection_key_end`, `connection_calls_list` | runtime | writes, reads | the owner's seat, in that company | The owner makes and ends a key and sees failed calls. |
| 2 | `connection_ask_open`, `connection_ask_state` | runtime | writes, reads | a live pass, a ticked "may ask", own asks only | An app puts a request in the list and learns how it stands. |
| 3 | `connection_changes(after, types, most)` | runtime | reads type, record, revision, time | a live pass, or the sender's claim; its company; ticked types | An app learns which records changed, never the values. |
| 3 | `webhook_due`, `webhook_settle` | `north_star_connector_worker` | reads, writes | an active address of an active app | The sender takes the next notice and writes down whether it arrived. |
| 5 | `connection_message_claim`, `_settle`, `connection_message_pass`, `connection_bodies_erase` | connector worker | reads, writes, erases | its own claim; age for erasing | Kept messages are handled one at a time and their text is erased in time. |

**Narrower than today:** `connection_secret_read` and `connection_secret_put` for the worker need a claim (section 7).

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
- **Half 2.** The front hashes the key and asks the database for a pass. The database compares, so a taken-over front can use only keys that people send it. The answering process redeems the pass at the start of every transaction, as `staff_session_principal` does for a person: a third kind beside the staff session and the AI employee in `request-context.ts`. The pass is bound to method, path and body.
- **Half 1.** A sender that signs needs a secret that can be opened: sealed under a key file of the door's own. The file for outgoing keys is not on that machine.
- **An app is a row of `platform.connections`** that exists: one company, status, history, keys, plus a principal minted for it alone. No second table of accounts. `is_not_a_person` and the trigger `standing_never_a_person` (0245) both learn it, so the walls against robots hold for it: no approval, no signature, no grant of a person.
- **Kind `SERVICE`, channel `API`** in every trail. New: a guard on the audit row, like 0245's: a `SERVICE` row must be this app, in its company, app on, no approving person; an accepted one also needs its pass.
- **Key:** 256 random bits, shown once, only its hash kept (half 2). Change-over: the new and the old work together until a time the owner sets, at most 30 days; "end now" is there. Never in an address. A call with an `Origin` header is refused: no browser until signing in (slice 7).
- **Off:** read again in each transaction, under a lock where it writes. The next call is refused, open asks lapse, notices stop. A write that already holds the lock finishes.

| Limit (first figures, measured in slice 1) | Half 1 | Half 2 |
|---|---|---|
| Size of a call | 64 KB | 256 KB; answer 2 MB |
| One connection | 600 a minute | 120 a minute, 2 at a time |
| One company | 1,200 a minute; 10,000 unhandled or 100 MB | 600 a minute, 4 at a time |
| Unknown address or wrong key | 30 a minute from one source, counted before the database | the same |
| Database connections | 5, the front's own | 4, the answering process's own; staff pages keep theirs |

**List of failed calls:** an engine source (`engine-sources.ts`), so a company puts it in any list: which app, when, what it asked for, why refused. No body, no key. One row per app, reason and hour, with a number; kept 90 days.

## 2. Ticks are an ordinary role
**Yes: one system of rights.** `saveStaffRole` gets one more part, `program`. Its grants are ordinary grants, in one company, asked live by the same gateway. The approver reads it as any role; Customize knows what uses a field.

| Tick | What the role gets | Why |
|---|---|---|
| Read | the type's own read, fields hidden as for any role | the same as for a person |
| Do | the act's own permission | only where section 3 allows it |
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
| For a new record: its type has stages and starts in the first, or belongs to no module of ours | state machine; `ImmediateEditDeclaration`, widened by one word: "a new one is only a draft" |

- The last line matters: a new price or tax code works at once although "making a record" looks harmless. A type our modules own asks until its module says otherwise. A draft may hold amounts; a person's yes comes before they count.
- What a new record sets off (a workflow, a reminder) has its own limits and is named in the owner's yes.
- A change in Customize can turn Do into Ask. The app is told `needs a yes`, the owner sees it before going live. It never turns silently into more.
- **Reading** has one check: the gateway, with the app's role.

**The one list.** `workflow_proposals` is widened, not copied: `asked_by` is a run or an app; the run becomes optional, and the check "does the run still stand" becomes "is the app still on, its mark still held". Same source `workflow.open`, renamed "Waits for a yes", with a column "Asked by". Same review, press, lock order, "changed since" and once-only mark (0394). At most 100 open asks for an app; one lapses after 30 days.
- **The review is ours.** Figures come from our own calculation of the act, never from the app. Its words stand apart, at most 300 characters, no links, under "Yard Planner writes:".
- The yes uses the person's right alone. The app learns: waits, done and what was made (if it may read that), declined, lapsed. Not who, nor why.

**Once:** the app gives a key. The stored key is a digest of connection, key and act, since receipts are unique for the whole customer (0010) and two apps may choose the same. Same key and content: the first answer. Other content: refused. **Two at once:** a change names the revision it read.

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
- **None is skipped.** The mark follows the writing transaction (`writer_xid`, its index stands since 0340) and stops before the oldest one still open. A long transaction makes notices late, never lost. After a restore from a backup a mark is refused: "Read everything again."
- **Only what it may read.** No value is ever in a notice. Its right to each record is asked when the page is made; a record it may not read is left out, without a word. The app's own changes are marked "by you".
- **Promised:** every change that leaves a change document, at least once, order not promised (the revision says which is newer). **Not promised:** totals that follow a line, values an engine keeps. The kit (APPS-1, 6) names them for each type ("told by its lines", "read it when you need it"). Slice 3 begins by counting the writers without a document.
- **Signed:** HMAC-SHA256 over ID, time and body, with both keys during a change-over. Repeated after 1, 5, 30 minutes, then hourly for three days; then it rests, shown to the company. "Since" closes the gap.
- **Where it goes is typed by a person**, so it gets a transport file of its own beside `connector-transport.ts`: HTTPS on 443, the name looked up once and connected to that very address, private and local addresses refused, no redirect, 10 seconds, answer thrown away. Until the owner opens it: a recorded stand-in only.

## 5. Reading for a report tool
- **Whole lists:** the list query of the type, page by page (`afterRecordId`), JSON or CSV, amounts as exact text with the currency beside them. Take the mark first, read, then ask "since": so nothing that moved meanwhile is missed. Never said to be one moment.
- **Reports:** the released ones, with their own limit (10,000 facts) and refusal; a part is never given as the whole.
- **The company's own queries:** this is the joining and adding up a tool would want SQL for. No SQL, no database login, ever.
- **The line for ADR-0096, point 8:** "A second reader is open (DOOR-1): an app of the company, through the door for programs, whose role ticks the query. Every list beneath it is asked whole at each call, as the app and, where a person is signed in to it, as that person; one that is not whole for each stops the call in words, also with `onlyOwn`. The answer goes to that app alone and nothing keeps it. It runs in the places of queries, counts against the app's limits, and point 10 holds."

## 6. MCP, for outside AIs
- Over half 2, same key, ticks, limits. **The five tools as they are** (`tools.ts`), three with other words: `erp_plan` says of each step "done at once", "will be asked" or "not possible"; `erp_execute` does or asks; the customization step is taken out. ADR-0009 speaks of our own assistant; it gets a line for this second user.
- **Written by ourselves, no package.** The version of 28 July 2026 has no sessions: each call is one POST. We need the list of tools, a tool call, the version answer and a check of headers and `Origin`: a few hundred lines, estimated. No prompts, no files, no streaming.
- **Signing in.** (a) A client that can send a fixed header uses the app's key and acts as the app; Claude's documentation lists this. (b) Otherwise the protocol asks for OAuth 2.1: a page that says which sign-in service belongs to us, tokens made for this address only, PKCE. Our identity service knows only its own pages (ADR-0081). That is slice 7, which their own app needs too; not built twice.

## 7. What 0150 and 0151 must change (no product code uses them; ADR-0066 allows a new baseline)
| Today | Becomes |
|---|---|
| `connection_inbox.body` is kept for ever | text in a table of its own, as raw bytes (the signature is over bytes; `jsonb` changes them): erased a day after handling, 7 days if refused, 30 days if nobody handled it, shown before. ID, time and outcome stay |
| The body's digest stays for ever, and a position can be guessed from it | emptied after 90 days. A later repeat still changes nothing: the receipt of its act has the same key |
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
| The answering process taken over | not on the internet; takes only calls with a pass | it holds the runtime login, as the application does today |
| Replay | half 1: time in the signature (5 minutes), event ID. Half 2: TLS, pass once, key of the change | a repeated read |
| Flood | size, source and connection limits before any work; own processes and connections | the door may be full; staff pages are not |
| A's app at B's door | the connection decides customer and company, never the call; both in every row asked; same answer as "not there" | none known |
| Shows 100.00, books 1,000.00 | our review with our figures; confirmations never leave through the door; no act permission for Ask | a person who does not read |
| A message that steers an AI | text from outside is data; the AI has the app's ticks, can say yes to nothing and send nothing; our own assistant never reads message texts | an AI may read ticked data and pass it on at its own place. Said in the owner's yes |
| A webhook aimed at our own network | section 4 | none known |
| An app and its own notices in a loop | own changes marked; limits | its own calls used up |

## 9. Slices
| # | What works at the end | Opens | New grants |
|---|---|---|---|
| 1 | **An app reads.** Role with Read, connecting with the owner's yes, key and change-over, both processes, limits, off, failed calls, lists and reports page by page, the kit for ticked parts | reading, demo only | the login; the lines of slice 1 |
| 2 | **It acts and asks.** Do, Ask in the one list, once only. The practice copy is a packet beside it | writing of drafts, demo only | slice 2 |
| 3 | **It is told.** "Since", then the webhook on a stand-in | nothing outside until the owner says so | slice 3 |
| 4 | **An outside AI** by MCP with a key; the company's own queries | the same ticks | none |
| 5 | **Messages.** Half 1, section 7's inbox, message to record; what READINGS-1 slice 1 stands on | receiving, demo only | slice 5 |
| 6 | More acts that may be asked, one engine at a time | each by its own read | none expected |
| 7 | **Signing in with 2rain** (APPS-1 slice 4), then MCP with OAuth | people in outside apps | its own design |

5 needs only 1; it can go before 2 if READINGS-1 comes first. Slices 1, 2, 3, 5 and 7 are Critical: a read before the code, one full run, one read after. Real use waits for sign-in item 1, a store for keys, and the owner.

**When the design changes:** a type or field an app uses is named before going live ("Yard Planner uses Bay"). It blocks nothing; that part answers 410, the rest goes on. `/v1` stays 12 months after a `/v2`. **Undo:** what an app did is put back by the ordinary Undo or archived; its history stays.
**Stored:** the connection and its history, key hashes, sealed keys, passes (a day), asks, message texts (section 7), one mark for each subscription, counts of refusals.
**Cost on 10,000 records, counted, not measured:** at 200 a page 50 calls, each with two small extra transactions (pass, redeem); at 120 a minute under half a minute. A company without apps pays nothing: no trigger on its writes but one test of the row's kind in the audit guard.

## 10. Proof ("done when")
On types no code names (Zibbet with stages, Quillon without), all through Customize, by hand and by the assistant:
- **1** App of A reads Zibbets page by page and equals the staff list. A hidden field is absent. App of B: nothing, in the same words. Off: the next call refused. Old and new key work, then only the new. 10,000 calls in a minute: a staff page is as fast as before.
- **2** A draft Zibbet at once; a new Quillon, a type without stages that a module made up in the test owns: asked. An amount on an existing record: asked. The same call three times, and two at once: one record. An ask whose words say 100.00 while the act makes 1,000.00: the page shows 1,000.00. The app tries to confirm: refused by the gateway and, with that check taken out, by the database.
- **3** Three changes with the oldest transaction still open: told after it, none missed. A record it may not read: no line.
- **5** One event three times: one record. The same ID with other text: set aside. Erased text: no copy in any table.
- **Controls:** crossed company, key not checked, pass used twice or for another request, Ask that does, `holdsWhile` left out, a person's ID as an app's principal, a mark that skips an open transaction.

## 11. Left out
Apps on our pages or run by us; files through the door; sending to devices; fetching from others; live streams; OData; a shop of apps; people from outside (OUTSIDE-1).

## 12. Not verified
- The texts of the MCP specification could not be opened from here; section 6 rests on search summaries of its pages and of Claude's documentation. What ChatGPT asks for was not found. To be read before slice 4.
- How many writers leave no change document; the largest page the list query takes; the speed of a call: first tasks of slices 3 and 1.
- That report tools read paged JSON or CSV with a key in a header; not tried with one.
- Whether every module type can truthfully say "a new one is only a draft"; asked module by module in slice 2.
