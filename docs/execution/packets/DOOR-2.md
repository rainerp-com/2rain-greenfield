# DOOR-2: a company's own app makes drafts itself, and asks a person for the rest

## Where this stands: the fourth round, 30 December 2026
The read of a64f8f412d (`claude/review-DOOR-2-code-r3`) asked for two small musts. Both are cured. **No new function, login, right, table or migration; everything stays closed.**
1. **S1-1c, a starting value, in every place it is asked** (`DOOR-2-SLICE-1.md`, at its end). `gateIds` in `app-alone.ts` is exported now; the webstore asks it for each field and each link of a form.
2. **T-1.** `test/unit/named-records.test.ts` is SCAN-1's again, byte for byte as on main. Ours is `test/unit/fields-naming-records.test.ts`, in the three lists. **For the join:** nothing left to choose in that file.
3. **The cheap tests of its shoulds:** two links to records that the person may not open, both told and neither by its name; a move that got steps later; the control on a link that is not told names the sentence that is missing.
4. **Written down, not built** (shoulds 1 to 3 of that read): a link that moves from one hidden record to another shows no change; a read of the links that fails counts as "no links"; the design does not say what the place of a goods receipt names.

**Run for this round** (Node 22.22.2, PostgreSQL 16): `program-app-ask` 16 steps, `-acts` 4, `-do` 13; units `app-alone` 13 (one new), `named-records` 1, `fields-naming-records` 1; the five architecture files that what changed touches (hygiene, reachability, boundaries, purity, live controls) and `general-blocks`, but for the nine tests in the first and third that ask for Docker, which is not on this machine; types, eslint, prettier, `regen-shared --check`: green. What comes out on the application as we ship it is the same, byte for byte.
Controls, each red and restored: new `door-2-a-start-lets-it-through`; `a-link-that-is-not-told`; the nine others on `app-alone.ts`. One of those, `an-app-opens-the-gate`, had not named two tests that came after it, and would have failed at the join; it names them now.

## The third round, 30 December 2026
The read of bccdf71e3a (`claude/review-DOOR-2-code-r2`) asked for two musts and six small things. They are built, here in short, each at length in the record of its slice.
1. **S4-1, the yes shows what a new record is linked to** (`DOOR-2-SLICE-4.md`, section 7).
2. **S1-1b, a total or a count over linked records** (`DOOR-2-SLICE-1.md`, at its end). Customize allows such a rule, so the must stands.
3. **With them:** a key ended at once takes its asks along; an ID in a field is looked up when asked; a move that got an approval later; closed asks and shared records (all slice 4). A colleague's line, the sentence in the yes and the index (`DOOR-2-SLICE-3.md`).
4. **Written down, not built:** an ask that nobody can answer any more is not told to the owner; the order of locks in `program_ask_open` (at worst one of two tries again); Undo of a change takes the first change action of a type that has two; "50 at a time" is not said in the list; the sentence where somebody changed the same field.
5. **After that:** slice 3 of `DOOR-1.md` ("It is told"), which wants a design read first. DOOR-LOCKS-1 before the door faces the internet.

**Run for that round:** 16 PostgreSQL files, five unit files, the architecture tests but for three, types and lint, and ten controls red and restored; each with its counts in this file as it stood at a64f8f412d.

Status: CODE FINAL in four slices, each with its own record; read three times; the difference of `app-alone.ts`, its test and the file names from a64f8f412d (CODE FINAL DOOR-2 FOURTH) is still to be read. Branch `packet/DOOR-1`, on 1c (accepted at ee8ecdcf1). The design was read (`claude/review-DOOR-2-design`, 29 points; no second read) and is built with them. Critical: rights, company separation, once only. CI tier: pull request.
In slices, each closed and read by itself: **1 what an app may do alone, and the yes to it** (`DOOR-2-SLICE-1.md`); **2 Do** (`DOOR-2-SLICE-2.md`); **3 the stop, what this app did, the word on a draft** (`DOOR-2-SLICE-3.md`); **4 Ask** (`DOOR-2-SLICE-4.md`).

## For the owner: what would be new (nothing lands before your yes)
| New or changed | Who | In plain words |
|---|---|---|
| acts in a role for an app, and one more tick, `appAlone` | a role you make in Customize | The app asks a person of yours for each act the role names. With the tick it does alone what needs no person (section 1), and asks for the rest, as you said on 28 December. |
| `program_act_begin` (2a) | the part that answers | It opens one act of the app that is calling, on one record. Without it the database takes no change from this login. |
| it may write the record tables, and six tables beside them (section 2) (2a) | the same | Only inside such an act, only that one record, only the fields of that act. |
| `connection_ask_open`, `_state`, `_withdraw` (2b) | the same | An app puts a request in your list, sees how its own stand, takes one back. |
| `workflow_proposals` and its functions learn the asker `app` (2b) | as today | The one list shows what an app asks. The yes is yours, by your own right, on our page. |

No new login. The part that answers still can say no yes, book nothing, give no right. Money, stock, bookings, moves and sending always ask.

## RULE ZERO: which blocks make this, and can a company build the same without us?
The role block with one more tick, the one list that waits for a yes, the acts the design has. No type is named. A company makes, moves and takes off each in Customize.

## 1. What an app may do alone, decided once and by the design
- The compiler writes one line beside each act of the operation catalogue: `alone: { fields, whileFirstStage }`, or nothing. It is there only when every question of DOOR-1 section 3 has a yes: makes or changes one record; no approval, confirmation, booking, move, link or second record; can be undone; no amount or quantity on a record that exists; no field that a gate or a rule reads. **Nothing written means Ask.** Modules get no exception by name.
- The approver of the role, and the owner in the yes, read which acts these are, each with its fields. The gateway and the database read that same line of the running design, at each call. A change of the design can take it away: the app reads "This needs a person's yes. Ask for it instead."
- **The yes of 1c covers acts as it covers reads:** kept are the pairs and, for each act, its fields. An act or a field that came later waits for a new yes. Never on a type that all companies share.

## 2. How the database holds Do (the four additions of the read)
**Built another way, ruled after slice 1:** one function of the database writes, and the login gets no right to write at all. What follows here is the design as it was read; how it is now: `DOOR-2-SLICE-2.md`.
- **Counted first (d), with a trigger on every table:** making or changing a record writes nine tables, the same for a type a company made and for a sales order. By the login itself: the record, the trail row, `trust_business_change_documents`, `trust_domain_events`, `trust_outbox`, `semantic_operation_receipts`. By triggers with rights of their own: `workflow_event_sources`, and for a new record `record_creation_batches` and `record_creation_occurrences`. It runs one function more: `hold_business_write_fence`; an order also reads the calendar. An act that needs more is Ask until it is added here.
- **`program_act_begin(handle, request, act, record, revision, key)`** runs with rights of its own: the call is live and its connection held; the act is ticked, signed and `alone` in the running design; the record is of this company, at that revision, in its first stage, and so is its parent, each locked. It writes one row in `connection_acts` with the number of the transaction. One act for a call.
- **Every rule for writing asks for that row**, once for each statement, as reading asks for the call: `(tenant, environment, company) = (SELECT ... FROM program_act('<type>'))`. The builder writes it beside the rule for reading, also on tables that stand.
- **(a) `program_never_writes` asks the same question** for the eight tables beside the record, so that the triggers with more rights pass inside an act and are refused outside one. Every other table refuses as today.
- **Not more than the act:** one trigger for each statement of this login compares the rows before and after: exactly one row, the act's record, only the fields that the yes and the design name, still in its first stage. Staff statements meet one test of the login's name.
- **(b) and (c) at the end of the transaction:** a check that waits until the commit wants the act's own trail row to say SUCCEEDED, and its change document to name exactly that record. Otherwise all of it is undone.
- **So a taken-over part** can make and change drafts, of acts you ticked "Does", with wrong values, under the name of the app that is calling. It cannot touch another record, field, stage or company, nor hide a change.

## 3. Once
The app sends a key with each act. Kept is a digest of connection, act and key, unique by the receipts that exist. Same key and content: the first answer. Same key, other content: refused. Two at once: one waits, then reads the first answer. A change names the revision it read; somebody was faster: "Somebody changed this record. Read it again." Whether the app may do it is asked before any of these, so none tells that a record exists.

## 4. Ask, in the one list
- **The shape of ASK-PERSON-1:** one more kind in its CHECK. `WHEN 'app'`: connection, act, type, the record (none for a new one), the app's input, its revisions and the digest of the act's contract are there; run, chat, asked person, answer and **plan are not**.
- **The review is ours, and made when the person opens it.** The part that answers hands in no figure and no plan; the pages work out the act from the input, as that person. So a taken-over part cannot show 100.00 and do 1,000.00. The app's words stand apart, at most 300 characters, no links, under "Yard Planner writes:", and only for who may read all that its role reads on the types it names.
- **The yes** takes the row and runs the act in one transaction on the pages' login, by the person's right alone; the trail says who said yes and which app asked. An app holds only the mark "may ask for this act", so the gateway refuses it the act itself.
- **It lapses** when the app is off or lost the mark, the contract of the act changed, or after 30 days. A record that changed: said on the page, as for a workflow. Declined or lapsed: the app reads that, not who or why.
- **Which acts:** those a workflow may prepare today: move, set a field, make a record. Any other: "This act can only be done by a person in 2rain."
- **Limits:** 100 open for an app, 200 for all apps of a company, 100 new a day. The list narrows by who asks before its own limit, so apps never hide a workflow or a colleague.

## 5. What a programmer gets
`POST /v1/<app>/do`, `/ask`, `/asks` and `/withdraw`, with the same key, limits and refusals as `/list`. "What apps can ask" gains a row for each act: does or asks, an example with its fields, what comes back. The test sends each example through the door.

## 6. Cost, and what I would measure
Tried in 1b on this shape: 0.9 ms for each act, nothing for each row. To be measured: a draft by staff with and without the triggers (10,000 changes in one statement), one draft through the door, 200 open asks in the list. A company without apps pays the one test of the login's name.

## 7. Another way, and why not
The answering part could hand each act to a third process on the pages' login and never write itself. Fewer rules, but that login believes who a setting names, which 1b took away from this door on purpose. Rather a longer list of rights than a wider login.

## 8. Done when
On two types no code names, by Customize and HTTP: a draft is made once by three equal calls and by two at once; an amount, a move, a released record and a type without stages ask; a field and an act added later wait for a yes; the login itself, past the gateway: another record, field, stage, company, a second record, no trail row, a trail row that says refused, a document that names another record, each undone; words that say another amount than the act; two people press at once; app off, mark lost and design changed while it is asked. One control for each line of sections 2 to 4.

## 9. Questions for the reader
1. Section 2, "not more than the act": is one trigger for each statement on every record table right, or should the builder write it only for types with an act that is `alone`?
2. From 1c: PostgreSQL's named locks can be taken by this login. Taken from everybody and given to our logins by name in 2a, or in a packet of its own?
