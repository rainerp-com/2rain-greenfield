# DOOR-2, slice 1: what an app may do alone, and the yes to it

Status: CODE FINAL DOOR-2 AGAIN (S1-1 of `claude/review-DOOR-2-code` cured, section 6). Before: CODE FINAL AGAIN (closed; nothing acts yet), after the read of 50c28087df (`claude/review-DOOR-2-slice-1`: REVISE, three musts, three shoulds; all cured, section 4). Branch `packet/DOOR-1`, on 1c (accepted at ee8ecdcf1) with its three small points. Migration `0404_program_door.sql`. Design: `DOOR-2.md`, sections 1 and 2; points 1, 2 and 3 of its read. Critical: rights.
CI tier: pull request

## For the owner: every new right of this slice
Nothing is open and **nothing acts**: the login that answers still can write no record. No new login, no new right on a table, no function that a login can call.

| New or changed | Who | In plain words |
|---|---|---|
| acts in a role for an app | a role you make in Customize | It may name acts now, not only lists: make a record, change its fields, move it on, of lists that belong to one company. The app only gets the mark "may ask a person for this". |
| tick `appAlone` | the same | "The app does by itself what needs no person." Off. For staff it waits for the same yes as the other two (`roleForApps`). |
| `staff_role_catalog`: body changed | as before | A role for an app brings the right to an act only with that tick, and only where the running design says the act is harmless. For all other roles nothing changes. |
| the page of the yes, and "Connected apps" | the owner | They say what the app does by itself, each act with its fields and what it sets off, and what it asks a person for. |

## RULE ZERO: which blocks make this, and can a company build the same without us?
The general role block with one more tick, and the lists and the yes of 1c. What is harmless is worked out from the design (`app-alone.ts`), for every type alike; no type is named.

## 1. What is harmless
An act is done alone only if every answer is yes; a part of the design that nobody has ruled on makes it a no.
- It makes one record or changes fields of one. No approval, confirmation, step, booking, stock, posting or second record on it. A new record can be put away again. The type belongs to one company.
- **A type with stages** (a declared lifecycle; a state that anybody can fill in is none): while the record, and the one above it, is in the first stage. A new one takes every field, amounts too.
- **On a record that is there, nothing that changes what it amounts to:** no amount, no quantity, and no field that a price, a calculation or another figure goes by. In a type that holds a figure (itself, its lines or the record above) also no choice, no yes-or-no and no text of a closed list, because a currency, a unit or a tax looks just like that. What is left there is words and dates. Of a type of ours only fields the company added.
- **Never what a move waits for**, on a new record or an old one, also on a line: what a condition of a move, a rule asked at a move, or the condition of an act or a button looks at, and what a total in it is made of. If it must be filled in, the act asks. A rule asked when a record is saved can only refuse that record, so it stays harmless; **but what it reads of another record through a link lets a colleague's next record pass, so that field asks** (not where a line reads the record it stands in).
- **A new line only under a record that this same app made and that no person changed** (`onlyOwn` beside the act; said in the yes and to the approver; held by slice 2). Not where a total is kept on the record above: that would be a second record.
- **A type without stages counts at once.** What is left is a field that nothing reads: no gate, rule, starting value or other part of the design. Of the types we ship, code of ours reads fields that the design does not say so of ("On credit hold"), so there only fields the company added count.
- Never: the number, the stage, an amount of an existing record, and the proof of a price (who chose another one, from which list).
- A link only to the record above, or one that is only a name (the list of LINK-START-1).
- **What it sets off counts as done by the app.** A workflow that starts by it and does anything itself that is not in this list turns it into Ask.

## 2. What comes out on the application as we ship it
**Alone:** a new sales order, purchase order and bookkeeping draft, and their lines (a line only while its order is a draft). On one that is there: only what the company added. **Everything else asks.** On a type a company makes: drafts, or without stages its texts, dates, choices and yes-or-no fields.
**Ruled:** contacts, items and locations never alone. Asking for them opens in slice 4: a person who may do it says yes, by their own right; an app that brings a new customer needs it.

## 3. The yes
- The database keeps with the yes, for each act, the fields and links it named. **A field or an act that comes later, and one that was not harmless for a while, waits for a new yes**: at each go-live the yes loses what the design no longer allows. The act itself turns into Ask at that same go-live, by the narrowing that every role has.
- Without the tick, and for every act not in section 1, the app holds only the mark "may ask", so the gateway will refuse the act whatever goes wrong in the door.

## Gates, with counts (Node 22.22.2, PostgreSQL 16 in the sandbox)
- On PostgreSQL: `program-app-acts` 4 steps (new, with 6 real go-lives), `program-app-fields` 7, `program-apps` 10, `program-door` 24, `role-choices-role` 1: all pass.
- Units: `app-alone` 7 (new), `role-choices` 7, `role-shared` 7, `company-rule` 18, `step-buttons`, `line-host`, `staff-role-selection`, `ai-builder-parity`, `reader-rung-registry`, `role-reads`: pass. The pins of what the assistant and the approver read moved by the new tick and its words.
- Controls run red and restored: the 8 of this slice, and of the small points of 1c `door-1c-yes-waits-for-a-go-live` and `door-1c-hidden-leaves-the-yes` (a design that is brought back is in it now).
- Architecture on the files touched, types, eslint, prettier, `regen-shared --check`, schema check, `check-expected-red`: green.
- **Not tried:** an app role on a customer's real design; how the owner reads a yes with 30 acts.

## What comes next: slice 2, Do
**One change to `DOOR-2.md`, section 2, for the reader.** Reading the write path showed a shorter way that asks more: the answering login gets **no write right at all**, neither on records nor on the six tables beside them. The gateway works out and checks the values as for a person; then one database function asks the call, the tick, the yes, the line of the design, the stage and the revision, writes the one record and its history itself, and ends the act. So points 5 to 10 of the read are answered in one place, no rule or trigger is added to a table of staff, and staff pages pay nothing. I build it that way unless a note says otherwise.

The eight controls `door-2-*` were each red and restored, six at 26844175d9 and the last two at 7e8eafb230. Those two stayed green at first: the test also added a field, and that alone asked for the passkey. The owner signs in between now, so only the act that was lost decides.

## 4. The cures of the read
- **M1.** "Until now it did" and "It does by itself" in Connected apps come from the `does` of the last yes. The page names apart what is new (`newItDoesAlone`), also an act that was lost and is back. Test: after a new field, both places, before and after the yes; and an act lost and back.
- **M2, M3.** The three rules above. Tests with a text that a real move asks for and with the answer on the lines of a real guarded move.
- **A consequence to know:** where "Confirm" waits for the credit limit of the customer, it looks at the amounts of the lines, so there an app asks for each new line.
- **What the design cannot tell:** a plain text that people use as a currency ("CAD" typed by hand) is a word to it.
- **Shoulds.** A calculated field is not among the fields of an act. `program_app_role_put` waits for the go-live before it reads the role. The acts are worked out for their own box alone: 0.4 s on a design with 40 types and 846 fields, nothing for the other boxes.
- **Three controls more:** `door-2-today-is-signed`, `door-2-an-app-opens-the-gate`, `door-2-a-box-becomes-a-piece`. Each red and restored, and again the three that this round touched (`-unruled-part-asks`, `-proof-is-ours`, `-ours-without-stages-asks`).
- **Run again on these files:** `program-app-acts` 4 steps, `program-app-rights`, `program-app-fields`, `program-apps`, `role-choices-role`, `app-alone` 10, `role-choices`, `role-shared`, `step-buttons`, the pins, types, eslint: all pass.

## 5. For slice 2, ruled in the same read
One function of the database instead of rights to write, on these conditions, word for word: "it takes the act, the record, the revision, the key and values, never a table, column, company or event name; it asks call, connection, box, `does`, the line of the release, stage and parent under lock, and any restriction of the role; it refuses a value of a field outside `does`, a wrong type, a missing required field and a calculated value that is not its own; old values, history, event and receipt it writes itself; one act for a call; an act without a key is refused, and the same key gives the first answer. What it cannot check (a rule of the company worked out in the gateway) stands in the owner's table as what a taken-over part could get past, on drafts."

## 6. The cure of the second read
- **S1-1.** `gateIds` takes the fields that a rule on saving reads through a link, also where the rule looks at a value of its own record that is worked out from them, and what they are worked out from. Example: "A delivery is saved only when 'Checked' on its order is Yes": an app never writes "Checked" alone. A line that reads its own order is left out.
- Test in `app-alone` (11 now), with a rule as a company writes it ("When ..., then ..."): the yes-or-no field is gone from the new record, the others stay. Control `door-2-an-app-ticks-the-box`: red and restored. What comes out on the application as we ship it (section 2) did not change.

## After the read of bccdf71e3a: S1-1b
- **Customize allows it:** "An order is saved only when its floor is no more than the total of its deposits" is an ordinary rule there, over a sum and over a count. So it is cured.
- **What is kept back now** from a new record of the linked type: what the total adds up, the fields it counts by, its period, and the link itself; of a count the link alone. A period has to be filled in, so there an app makes none and asks. A total over a record's own lines keeps nothing back, nor does one that no rule reads.
- Test in `app-alone` (12 now), on two made-up types through Customize; control `door-2-a-total-lets-it-through`.

## After the read of a64f8f412d: S1-1c
- **The fault:** "Checked" on an order starts from the customer's, and where there is none from the job's. An app that may make jobs wrote "Checked: Yes" there, and a colleague's order was saved by it. Only the first place was closed.
- **The cure, in `gateIds`:** where a rule on saving, a move or a button looks at a field, asks whether a link is filled in, or reads through a link, and that field or link starts from others, all that it may start from counts too, in every place (`startingValueReads`). `proofFields` uses the same list, so an app never writes such a field, waited for or not.
- **Wider than the read asked, on the safe side:** a rule on what the platform writes beside such a value (where it came from, what was looked up) counts as one on the value.
- **For the reader:** a source on the record above a line counts here as well, though it is the same draft; an app could not write it before either. Not asked by `gateIds`: the lists behind a price from price lists (`proofFields` keeps those from an app; a form for strangers on a price list has to ask by itself), and the second link of a path of two links.
- Test in `app-alone` (13 now), through Customize: a yes-or-no field and a link, in the first, second and third place, with a rule on saving and with one at a move. Control `door-2-a-start-lets-it-through`.
