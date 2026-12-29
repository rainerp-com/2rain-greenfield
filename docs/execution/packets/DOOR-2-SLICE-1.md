# DOOR-2, slice 1: what an app may do alone, and the yes to it

Status: CODE FINAL (closed; nothing acts yet). Branch `packet/DOOR-1`, on 1c (accepted at ee8ecdcf1) with its three small points. Migration `0404_program_door.sql`. Design: `DOOR-2.md`, sections 1 and 2; points 1, 2 and 3 of its read. Critical: rights.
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
- **A type with stages** (a declared lifecycle; a state that anybody can fill in is none): while the record, and the one above it, is in the first stage. A new one takes every field, amounts too; on one that is there, no amount and no quantity.
- **A type without stages counts at once.** What is left is a field that nothing reads: no gate, rule, starting value or other part of the design. Of the types we ship, code of ours reads fields that the design does not say so of ("On credit hold"), so there only fields the company added count.
- Never: the number, the stage, an amount of an existing record, and the proof of a price (who chose another one, from which list).
- A link only to the record above, or one that is only a name (the list of LINK-START-1).
- **What it sets off counts as done by the app.** A workflow that starts by it and does anything itself that is not in this list turns it into Ask.

## 2. What comes out on the application as we ship it
**Alone:** a new sales order, purchase order and bookkeeping draft, and their lines (a line only while its order is a draft); on a draft sales order the notes, terms, counter sale, currency and where it ships to; on a draft purchase order the notes, terms, currency and supplier reference; on a line of a draft sales order the unit. **Everything else asks.** On a type a company makes: drafts, or without stages its texts, dates, choices and yes-or-no fields.
**For the reader (point 1, "a telephone number"):** the shipped contact has no such field; one a company adds to a list of its own is done alone. The contacts, items and locations are shared by all companies, so an app changes them neither alone nor by asking. Is that what is meant? The other way would be a word of ours on a single field, in a next release.

## 3. The yes
- The database keeps with the yes, for each act, the fields and links it named. **A field or an act that comes later, and one that was not harmless for a while, waits for a new yes**: at each go-live the yes loses what the design no longer allows. The act itself turns into Ask at that same go-live, by the narrowing that every role has.
- Without the tick, and for every act not in section 1, the app holds only the mark "may ask", so the gateway will refuse the act whatever goes wrong in the door.

## Gates, with counts (Node 22.22.2, PostgreSQL 16 in the sandbox)
GATES
