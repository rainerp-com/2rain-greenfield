# DOOR-2, slice 2: Do

Status: CODE FINAL DOOR-2 AGAIN (one should of the read cured: the old value of a new record). Branch `packet/DOOR-1`, on slice 1 as cured. Migration `0404_program_door.sql`, section 8. Critical: rights, company separation, once only.
CI tier: pull request

## For the owner: every new right of this slice
Nothing is open: no command starts the door, it has no address, and in a signed-in store no role for an app can go live. **The part that answers an app still has no right to change a record.** It gets nine functions, and the database does the writing:

| New | Who may run it | In plain words |
|---|---|---|
| `program_act_stand` | the part that answers | Says how an act stands for the app that is calling: it does it, it asks, or there is no such thing. |
| `program_act_open` | the same | Opens one act of that app, after asking everything again: the call, the key, your last yes, the role, the design. |
| `program_act_number` | the same | Gives the next number of a new order, over all orders there. |
| `program_act_days` | the same | Says which day a moment is in your company, for the price of that day. Only inside an open act. |
| `program_act_write` | the same | Writes the one record of that act: only fields you signed, only in its first stage, only in your company. |
| `program_act_close` | the same | Writes the history of the act and ends it. A history that is not what happened is refused. |
| `program_act_answer` | the same | The first answer to a key, of this app alone. |
| `trusted_tenant_id`, `trusted_environment_id` | the same | Whose call it is, as its own transaction says. They read no record. |
| table `connection_acts` | nobody directly | What each app did, one row for each act. |

**What a taken-over part could do, on drafts of an app that is calling:** make and change drafts within what you signed, with wrong words and amounts; and save a draft that a rule of your company would have refused, or with a wrong price, because rules and prices are worked out outside the database. It cannot touch another record, field, stage or company, take another number, do more than one act for a call, or leave no trace or a false one. A person still takes each draft further.

## RULE ZERO: which blocks make this, and can a company build the same without us?
The role block, the acts and stages of the design, and the lists of 1b. No type is named: tried on a type a company makes and on the sales order.

## 1. One call
`POST /v1/<app>/do` with `act`, `key`, `values`, for a new line `links`, for a change `record` and `revision`. Any other name in it is refused, so an app cannot name a company, a person or a yes. It reads back `act`, `record`, `revision`, never values.
- First it is asked how the act stands, before anything of a record or a key. Not given: "Nothing here that this app may use." Asks, or one field more than signed: "This needs a person's yes. Ask for it instead."
- Then the ordinary gateway works out and checks the values as for a person: rules, numbers, prices. Then the database asks again and writes.
- **What the design says beside the act grew by three things:** the numbers and values that the platform fills in, and **the types that it reads to work the values out**. Found while building: without the price lists a line would get the price of the item, and nobody would see it. Now such an act is done alone only by a role that reads all of them; otherwise it asks, and the yes says so.
- An act of a type whose draft can come back from an approval asks too: that approval would stand on other figures.

## 2. The conditions of the read, one by one
| Condition | Where |
|---|---|
| It takes the act, the record, the revision, the key and values, never a table, column, company or event name | fields go in by their IDs; the table and columns come from the stored release, the company from the call, the event from the act |
| It asks call, connection, box, `does`, the line of the release, stage and parent under lock | `program_act_open` (call, connection, yes, role, release) and `program_act_write` (record, its stage, the record above it and its stage) |
| Any restriction of the role | a field hidden from the role is never written; a role for an app cannot be held to "only its own records" |
| It refuses a field outside `does`, a wrong type, a missing required field | tried on the login itself |
| A calculated value that is not its own | the number: only the one it gave. **A price and a calculated field it cannot work out: in the table above** |
| Old values, history, event and receipt it writes itself | the lines of the history are handed in and each is compared with the record before and after, none left out, none more, and a new record was nothing before; the rest it makes |
| One act for a call; without a key refused; the same key the first answer | by the handle of the call; a key has 8 to 200 signs; another app's same key is another key |

- **A new line only under a record that this app made and nobody else changed since**, nor a line of it. Whoever changes one now waits for the lock of that record. "Nobody" is strict: a workflow of the company that changed it counts as well.
- **That something was done is said once**, only of the act that wrote just now: a second trail row, or one without an act, is refused.
- **"Unknown" is a word of its own.** When the answer is lost after an act was handed on, the app reads: "We do not know whether this was done. Send the same again with the same key." The same key then gives the first answer, or does it now.
- **At the commit** a check wants the act closed and the key still alive. A key that ends in the middle: nothing stays.
- The reads of the writer take no row locks on this login (it has no right to); the function that writes takes them.
- An act that works with something this login may not touch is told as "needs a person's yes", not as an error.

## 3. Tried (`program-app-do.test.ts`, 13 steps, by real go-lives and HTTP)
A draft made once by three equal calls and by two at once; the same key for something else; a change at an old revision; an amount on a record that is there; another company's record, no record, an act not given: one answer; an archive; a finished record; a field that came after the yes; the example on the page for programmers, sent as it stands. An order and its lines: the number after ours, the price as a colleague gets it, a line under a colleague's order and under one that a colleague touched, a price nobody let it give. Past the gateway, on the login itself: another field, stage, column, company, revision; a second act, a second record; no history; a false value, one left out, one twice, "joined with another record", a refused trail row, a second one, another record's history; a key that ends in the middle.

Time of one call here (4 cores, 40 calls): a list 22 ms, a new draft 82, a change 92, the same key again 42. A colleague's draft without the door: 27. Asking how an act stands: 7 ms, for reading the stored release.

## 4. Not in this slice
How many changes a day, the notice with Pause, the list "What this app did", "Made by the app ... Nobody has checked it.": slice 3. Asking: slice 4.
**Not tried:** an app role on a customer's real design; a purchase order with "last paid price" (it reads histories, so it asks).

## Gates, with counts (Node 22.22.2, PostgreSQL 16 in the sandbox)
- On PostgreSQL: `program-app-do` 13 steps (new), `program-door` 24, `program-app-acts` 4, `program-app-rights` 8, `program-app-fields` 8, `program-apps` 11: all pass.
- Units: `program-door` 9, `app-alone` 10, `who-acts` 2, `record-creation-writers` 2, `write-fence-placement` 8, `expected-red-live-target` 13: pass.
- **Fourteen controls, each red and restored:** a field nobody signed; another fact told; an old revision; a price in the dark; a false value told; a finished record; a later field; a line under anyone's order; half an act stays; the first answer lost; an act told twice; no line means asks; and again the two of slice 1 of the door that this slice moved (every table refuses it, it books nothing).
- **What a control found:** "told twice" stayed green at first, because the test told the stray row only after the honest one. It is tried on both sides now. Five others were red for the right reason with a wrong text in their declaration; only the texts changed.
- Types, eslint, prettier, `regen-shared --check`, `check-expected-red`: green. The full run is GitHub's.
- **After the read of 2870fe2b82:** `program_act_close` refuses an old value in the history of a new record. `program-app-do` 13 steps, with that case; control `door-2-a-new-record-was-something`.
