Verdict: REVISE
f58fdf63429d4dbeacb981f36753b73a191f0d07

Read by git at that commit; nothing was run. The shape is right: two halves, a front that holds almost nothing, one system of rights, Ask without the act's permission, our own figures. What follows is where a sentence of the design cannot work on the code that stands, or lets something through. Short names: PG = packages/postgres-provider/src, M = db/migrations.

## Faults, by weight

**1. The pass cannot be "used up at the start of every transaction".**
- One call makes many transactions: a read snapshot, its closing policy check, each live decision, the write, its receipt. "Once" refuses the second one. If "once" is loosened to make that work, it no longer stops a second process.
- A page read of anybody without a staff session opens `REPEATABLE READ READ ONLY` (PG/request-context.ts, `#open`, about line 1050) and closes in `BEGIN READ ONLY`. Writing "used" there fails.
- If the first transaction rolls back, "used" rolls back with it and the pass is fresh again.
- A report that runs longer than 30 seconds loses its pass half way.

Cure: two steps. `connection_pass_take(pass, request hash)` in a transaction of its own that commits before any work, once, within 30 s; it gives a call handle that only the taker knows. Every later transaction checks that handle, only reading (app on, key live, same request), until the call's own deadline; a write takes the connection's row lock as well. Two rows in the owner's table instead of one. Controls: taken twice at once; first transaction rolled back; the handle used by another process.

**2. An app in one company cannot read customers, items or any shared type; the way round it opens all companies.**
`current-policy.ts` (about line 727): a question that names no company is allowed only for a membership over ALL companies (`global`). Customers, addresses, items, locations, tax codes and price lists are shared by all companies (`compiler/src/conformance.ts` 41-51), and so is a type made in Customize unless the company says otherwise (`declaredTenantOwnership`).
Case: a web shop connected to company A asks for its customers and reads "Nothing here that this app may use". Whoever builds it then gives the app a membership without a company, and it reads and changes company B.
The design says "in one company" and does not mention this. Section 4 has the same hole: a change document carries no company (0097), and a shared record has none either, so "its company" leaves out every change of a customer in silence.
Cure: (a) a database check: an app's membership always names its connection's company, never none. (b) Reading a shared type is a tick of its own, read only (the mark of ROLE-CHOICES-1, `recordMarkOf`, is the nearest part); the owner's yes says "customers and items of all your companies". (c) A shared type is never Do. (d) `connection_changes` tells shared types by that tick. The proof needs one shared and one company-owned type.

**3. "Is this a person?": the design's two places are not enough, and one of them would lock the app out.**
- `standing_never_a_person` also stands on `current_policy_memberships.principal_id` (0245, line 105). If it "learns" apps, the app can never be given its role. It must learn them on every other table and not on this one; there the check of 2(a) stands.
- In TypeScript whoever is neither an AI employee nor a scheduled run IS a person. `humanActorIssuer` ends in `kind: 'HUMAN'` and names the caller as initiating human (PG/serving-gateways.ts, about 2045). The same in `whoMayAsk` (company-query-read.ts 413), `requirePerson` (tax-settings-page.ts 130), `document-stock-executor.ts` 288, the reuse of a decision and the shared grants in `current-policy.ts` 366-390, and `runWriteCheck` (request-context.ts 303), which refuses a write without an audit row for scheduled runs only. `callTrustedDefiner` (1247) refuses the other two and would take an app's name without asking its pass.
- In SQL, `is_not_a_person` is newer than many questions that ask only `is_ai_employee`: 0192, 0200, 0207, 0208, 0209 (the seat, approvers, sole owner), 0193 (stock account setup, "a person's permanent choice"), 0198, 0199, 0296, 0378, 0399. Most also want a staff account, which stops an app today by luck; 0193 does not.

Cure: one closed answer "who acts" (person, AI employee, scheduled run, app) that every one of these switches over, so that a fifth kind does not compile until it is ruled on. An architecture test lists every SQL place that asks `is_ai_employee` or `is_standing_robot` alone, each with a reason or moved to `is_not_a_person`. That function knows an app by its principal for ever, also after the connection has ended.

**4. The guard on `SERVICE` rows would stop card payments.**
The hosted card settlement already writes accepted audit rows as `SERVICE`, with a fixed principal and an approving person (0117, `card_evidence`, lines 506 and 550). "A SERVICE row must be this app, no approving person, with its pass" refuses each of them.
Cure: key the guard on WHO, as 0245 does ("is this principal an app"), not on the kind. An app's row must be SERVICE, API, its company, no approving and no initiating person, its call handle; and no other row may name an app anywhere. Test: a card settlement still lands.

**5. Do: a NEW record passes where a CHANGED one would not.**
`compiler/src/reversibility.ts` works out gates, consumers and `holdsWhile` only for `updateRecordEffect`. A create is always `residue, record` when the type can be archived. So two lines of the table answer "yes" without knowing:
- **A line under a confirmed parent.** `holdsWhile` does not exist for a create. A line table made in Customize has no stages and belongs to no module of ours: the app adds a line to a confirmed order of the company's own type at once.
- **A row that others act on.** A company's own type without stages that a starting value, a rule, a price, a total or a due rule reads ("Site rate"). Changing its field asks, because a consumer reads it; adding a new row with another rate is done at once, and the next draft starts from it. "Belongs to no module of ours" is the wrong question.
- **Links.** The table forbids changing a link, but a new record brings its links. A link may decide who sees the record, who is billed, what is booked; `canonical-model/src/link-start.ts` says so and holds the closed list of harmless ones (`LINK_ONLY_A_NAME`).

Cure: derive for a create what is derived for a change: the parents' `holdsWhile`; each field it fills not a gate and not consumed, unless the type has stages and what reads it reads only later ones; each link on the list of LINK-START-1 or the parent. Absent means Ask, written as such in the compiler. What it sets off at once (a workflow, records that follow) is named in the owner's yes, as the design says. The owner's words were "drafts and ordinary fields"; this keeps to them. Named tests, on made-up types: a line under a confirmed parent; a stageless type that a starting value reads; a link that decides who sees it.

**6. Ask: three guarantees of the present list rest on the run and are lost with it.**
- **The design it was prepared under.** For a run, `workflow_answerable` (0394) wants the same release and fence. "Is the app still on, its mark still held" does not. Case: an ask waits 20 days; meanwhile a go-live makes the act need an approval, or gives a field another meaning; the yes carries out the old plan. Cure: the ask keeps release and root. Another live design: it lapses with "The design changed. Ask again.", or it is kept only if the act's own contract has the same digest.
- **"Changed since".** `seen` holds every record the run had read. For an app nobody knows what it read. Cure: the app sends the revision of the record it acts on; we add every record the ask names (customer, item, parent) at its revision now. Without the first the ask is refused.
- **Who may read it.** A row is told only to who may read all that the run had read (`reads`, from the journal). Without a run that is empty, so nothing is asked, and the app's 300 characters can tell a yard hand a cost price. Cure: the app's words are shown only to who may read every field the app's role reads on the types it names; others see act, record and our figures.

Beside these: the primary key is (run, cursor), so a new key is needed; a CHECK that exactly one of run and app is there; no path that treats "no run" as "stands".

**7. Asks of apps can close the list for everybody.**
`workflow_proposal_rows` reads at most 501, and above 500 the source refuses as a whole (`WORKFLOW_ROWS_LIMIT`). 100 open for each app: five apps and one workflow, and nobody in the company sees any request, the workflows' included.
Cure: a limit for all apps of a company together (200), a limit of new asks for each day, narrowing by "asked by" and company in the database before the limit; too many of one app are told as that app's, never as the whole list's failure.

**8. The answering process: the threat table says too little, and there is a smaller login.**
"Takes only calls with a pass" stops nothing once the process is taken over. With `north_star_runtime` it can name any person of any company of the customer, money and approvals included, and it parses strangers' JSON. Section 1 says this of the front; section 8 must say it here.
Smaller: a login of its own, `north_star_program`, that takes on the runtime role, so that the row policies hold as they are while `session_user` tells them apart. Then in the database: an audit row written by that login must name an app with a live call handle, and it can write or spend no confirmation and no approval grant at all; `connection_pass_take` is granted to it and not to the pages' login; functions no app needs refuse it by name (0214 does the same). `assertRuntimeLoginRole` already takes the expected role; it has to learn the pair of login and role taken on. What remains, and has to be said: it could still READ other companies while it is taken over.
One more row for the owner: "The part that answers apps gets its own name, so that it can never write as a person."

**9. "Left out, without a word" becomes a trap when rights change.**
Leaving out what it may not read is right, and so is not saying so. But the mark moves past it. Case: in May the owner also ticks "Bay"; the app goes on from its mark and never hears of the bays made in April; its copy is wrong for ever and nothing says so. The other way round: a right is taken away and the app keeps a stale copy it believes is current.
Cure: the mark carries the version of the app's role. Another version: "Your rights changed. Read everything again." The same answer as after a restore.

**10. MCP: the five tools do not work "as they are" without sessions.**
- `erp_plan` keeps its plan in the memory of a session object (`operations-agent/src/session.ts` 420, `#plans = new Map`). With one POST for each call, `erp_execute` finds no plan, and with two processes never reliably. The public specification says the same: state between calls needs a handle the server makes and keeps. "Stored" does not list plans. Cure: keep the plan as a row (app, digest, release, an hour), or let one call do or ask and drop `erp_plan` outside.
- `erp_execute` takes `confirmationGrantIds`, and the plan's schema names `customization`. Both must leave the outside form AND be refused by the server; words alone do not close them.
- What public pages say, read today. Right: version 2026-07-28 has no sessions and no first handshake; each message is one POST; a plain JSON answer is allowed; a wrong `Origin` gets 403. Missing in the design's list: `server/discover` is a MUST, `resultType` on each result, `ttlMs` and `cacheScope` on lists, and headers that must match the body (400, code -32020). A client of an older version falls back to `initialize`; which version each AI speaks was not found, so that is the first task of slice 4.
- Claude: a fixed header is supported for custom connectors. On its team plans **every member's calls carry the same key**: a yes for one AI opens the app's rights to everybody in that organisation there. The owner's yes must say so.
- ChatGPT: its documentation says it cannot present custom API keys; OAuth 2.1 or nothing. So slice 4 opens Claude only, and "an outside AI" for ChatGPT begins with slice 7.

**11. Slice 5 does not "need only 1".**
Section 7 makes a record from a message "by an act the app's role allows as Do". Do is slice 2.
Cure: 5a, a message is kept, shown and erased, and handed to readings (after 1); 5b, message to record (after 2). READINGS-1 needs 5a only.

**12. The owner's table is not complete.** Missing, each with its sentence:
- the yes itself: the staff decision that connects an app and gives the role version (today `connectionActivate` asks `connector_configure`, not the owner's seat), and turning an app off and on;
- typing and changing a webhook's address (`webhook_subscription_put` exists; it asks another right);
- `connection_changes` is listed for the runtime, but the sender is `north_star_connector_worker`;
- who reads a kept text ("shown before" has no function and no reader named);
- existing functions whose body changes: `workflow_take_proposal`, `workflow_decline_proposal`, `workflow_proposal_rows`, `workflow_waiting_rows`, `is_not_a_person`, the audit guards;
- the new rows of 1 and 8.

**13. One part, one owner.** Four designs make the same things:

| Part | Also made by | Should be |
|---|---|---|
| Sealed keys read only for one's own work (0150) | MAIL-1: `mail_secret_read`, `mail_secret_put` | DOOR-1 owns the change of 0150: one pair of functions, narrowed by login and kind of connection. MAIL-1 uses it |
| Call a host a person typed: look up once, no private address, connect to that one, no redirect | MAIL-1: `mail-server-transport.ts` | one guarded connection, used by both; whoever builds first |
| Another system starts a workflow | START-1: "one more kind of signal" | DOOR-1's answer (a message becomes a record, "a record was made" does the rest) is simpler; START-1's line goes |
| Who may connect | MAIL-1: `connector_configure`, owner and who they name; DOOR-1: the owner's seat alone | one ruling for all connections, asked of the owner once |
| Counting for each source, connection and company | OUTSIDE-1, its door | one counter; the doors stay apart, as ordered |
| The list "Waits for a yes" | AI-BASE-1 keeps its yes in the run | DOOR-1 widens the one list; "asked by" is an open kind, so that the assistant's runs can join |

## Take along (each proven by the named test)
- `wrong key does not use up the app`: the threat table counts the connection's limit "before any work". Then anybody who knows the address, without a key, locks the app out and loses a sender's messages. Only the source is counted before the key is right.
- `import of 10,000 in one transaction`: they share one `writer_xid`. The mark needs a second part (the change document's ID), else a page of 200 repeats for ever or skips 9,800.
- `mark after a restore`: nothing in the repository says that a restore happened, and transaction numbers go on or start anew. Keep a store ID that the restore step changes, and refuse a mark that is ahead.
- `another customer's long import`: transaction numbers are the whole server's, so it makes everybody's notices late. True, as designed; the company's page says how far behind they are.
- `repeat after 90 days`: with the digest empty, `earlier.body_digest = inbox_digest` is not true and an honest repeat is set aside as "body changed" (0150, `connection_inbox_put`). "The receipt has the same key" holds only for a message that became a record: not for a reading, a refused or a held one, and receipts are keyed by act, so not after a mapping was pointed elsewhere. The row of the ID decides, and an emptied digest means "seen before". Simpler: a digest with a secret of ours, which cannot be guessed back and need not be emptied.
- `event ID outside the signature`: the ID must be part of what is signed; else the same signed body with a new ID within five minutes is a second record.
- `four calls, four connections`: some calls need a second connection while they hold one (`NoSpareConnectionError` after 5 s). At most half as many calls at once as connections, for all companies together.
- `another company, field that is gone`: company and tick are asked before 409, 410 and 422, else these say that a record exists. "Key used for something else" is asked after them too.
- `an app takes back its ask`: `connection_ask_withdraw`, one more row in the table.
- `hidden field changed`: a notice "changed" tells that something moved. Accept it and say it in the owner's yes.
- ADR-0096's line: name the app also in `whoMayAsk`, with the run's rule (whole or nothing). Point 10 holds.

## Slices
Slice 1 is too large for one read. Smallest useful: **1a** the logins, pass, principal, guard, key, off, limits, failed calls and one list, for a role written by the test; **1b** the part `program` in Customize, the owner's yes, reports, the kit, change-over of keys. All of the risk is in 1a. 2, 3 and 4 as they are, with the cures; 5 as in 11.

## What is right
- The front without tables; the database compares the key; only one sender's sealed key at a time. What remains for a taken-over front is told honestly.
- Ask holds no permission of the act. A list by the live catalogue, worst case where unknown. `workflowMayPrepare` is indeed on move, set a field and make a record only.
- More rights are a new role version nobody holds: so `saveStaffRole` works today.
- Nothing open is missed by the mark: `writer_xid` is the whole transaction's number, also inside savepoints; one prepared but not finished holds the mark back. Read it on the main server, never on a copy. Rolled back ones leave no row.
- Equal bodies are not one message. Keys of apps digested with the connection, since receipts are one space for the customer (0010).
- Headers move without a change document (H3): true, and said.
- What 0150 must change: each line checked against the SQL and true.
- RULE ZERO: no type, app or trade is named.

## Not read
The bodies of the 0151 mappings; `workflow-gateway.ts` in full; every place that sets a stage guard on a line's create (fault 5 rests on the declaration, not on a trial); the design note of OUTSIDE-1 beyond its door, its limits and its slices; the identity service for slice 7; report limits; no timing or load.
Public pages read: the MCP specification 2026-07-28 (changelog, transports), Claude's page on connector authentication, OpenAI's page on authentication.
